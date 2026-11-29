"use client";

import { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import ExcelJS from "exceljs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bot,
  CalendarDays,
  CircleAlert,
  Clock,
  Trash2,
  Columns3,
  List,

  MessageCircle,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Upload,
} from "lucide-react";
import type { EtapaPipeline, NegocioComRelacoes, Usuario } from "@/lib/types";
import { temPendencia, type CotaDeEmail, type ResumoDeAprovacao } from "@/lib/board";
import {
  inscrever,
  mudarStatusDaInscricao,
  ROTULO_CANAL,
  type CadenciaComPassos,
} from "@/lib/cadencia";
import { linkDoWhatsapp } from "@/lib/contato";
import { diasSemContato, formatarDataHora, temAtividadeHoje } from "@/lib/atividades";
import { createClient } from "@/lib/supabase/client";
import { useSincronizacao } from "@/lib/supabase/realtime";
import { NewLeadModal } from "@/components/NewLeadModal";
import { Botao, Confirmar, Modal, Selecao, Selo, type Tom } from "@/components/ui";
import { transferirDeFunil } from "@/lib/negocios";
import { emailValido, mapearLinha, normalizarEmail } from "@/lib/importarLeads";

/**
 * A Prospecção no fluxo do Softeum CRM.
 *
 * O Softeum local organizava a prospecção em quatro blocos, de cima para
 * baixo, e e essa ordem que esta tela repete:
 *
 * 1. O ROBO: ligado ou desligado, quando ele envia e quanto ja enviou hoje.
 * 2. Os PASSOS da cadencia, um cartao por toque, para saber o que o lead vai
 *    receber sem abrir o admin.
 * 3. Os FILTROS por status, cada um com a contagem.
 * 4. A TABELA, com selecao em massa (iniciar, pausar) e acao por linha.
 *
 * Adaptado ao CRM-Saas: o "robo" e a fila de e-mail do tenant
 * (`email_config.pausado`, cota diaria, expediente da agenda), a cadencia e a
 * que o funil do SDR ja tem, e "converter em negocio" e a entrega ao vendedor
 * — que continua na ficha, porque pede escolher quem assume.
 */

type InscricaoDaLista = {
  id: string;
  negocio_id: string;
  cadencia_id: string;
  passo_atual: number;
  status: string;
  proximo_envio_em: string | null;
};

type TemplateDaLista = {
  id: string;
  nome: string;
  assunto: string | null;
  corpo: string;
  canal: string;
};

export type DadosDaProspeccao = {
  pipelineId: string | null;
  etapas: EtapaPipeline[];
  negocios: NegocioComRelacoes[];
  inscricoes: InscricaoDaLista[];
  aprovacoes: Record<string, ResumoDeAprovacao>;
  cadencias: CadenciaComPassos[];
  templates: TemplateDaLista[];
  responsaveis: Usuario[];
  usuarioAtual: Usuario;
  emailConfig: { id: string; pausado: boolean; limite_por_dia: number } | null;
  expediente: { hora_inicio: string; hora_fim: string; dias_semana: number[] } | null;
  cota: CotaDeEmail | null;
  /** Para onde "Converter em negocio" leva o lead (o funil de vendas). */
  conversao: { etapa: EtapaPipeline; funil: string } | null;
};

type Status =
  | "respondeu"
  | "toque_pronto"
  | "em_cadencia"
  | "pausada"
  | "concluida"
  | "nutricao"
  | "sem_cadencia";

const STATUS: Record<Status, { rotulo: string; tom: Tom }> = {
  respondeu: { rotulo: "Respondeu", tom: "ok" },
  toque_pronto: { rotulo: "Toque pronto", tom: "alerta" },
  em_cadencia: { rotulo: "Em cadência", tom: "acento" },
  pausada: { rotulo: "Pausada", tom: "neutro" },
  concluida: { rotulo: "Concluída", tom: "neutro" },
  nutricao: { rotulo: "Retomar depois", tom: "info" },
  sem_cadencia: { rotulo: "Novo", tom: "neutro" },
};

/** Os nomes dos filtros, como no Softeum CRM ("Todos · 4"). */
const ROTULO_DO_FILTRO: Record<Filtro, string> = {
  todos: "Todos",
  sem_cadencia: "Novos",
  em_cadencia: "Em cadência",
  toque_pronto: "Toque pronto",
  respondeu: "Responderam",
  concluida: "Concluídos",
  nutricao: "Retomar depois",
  pausada: "Pausados",
};

type Filtro = "todos" | Status;
const FILTROS: Filtro[] = [
  "todos",
  "sem_cadencia",
  "em_cadencia",
  "toque_pronto",
  "respondeu",
  "concluida",
  "nutricao",
  "pausada",
];

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** A ordem decide qual status um lead mostra quando dois valem ao mesmo tempo. */
function statusDoLead(
  n: NegocioComRelacoes,
  inscricao: InscricaoDaLista | undefined,
  aprovacao: ResumoDeAprovacao | undefined,
): Status {
  if ((n.respostas_nao_lidas ?? 0) > 0 || inscricao?.status === "respondeu") return "respondeu";
  if (temPendencia(aprovacao)) return "toque_pronto";
  if (n.etapa?.funcao === "nutricao") return "nutricao";
  if (!inscricao) return "sem_cadencia";
  if (inscricao.status === "ativa") return "em_cadencia";
  if (inscricao.status === "pausada") return "pausada";
  return "concluida";
}

function semHtml(t: string) {
  return t.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function ProspeccaoClient(dados: DadosDaProspeccao) {
  const router = useRouter();
  const { negocios, inscricoes, aprovacoes, cadencias, templates, usuarioAtual, cota } = dados;
  const ehAdmin = usuarioAtual.role === "admin";

  // Tempo real: um toque que sai, uma resposta que chega ou um lead novo
  // atualizam a lista sem F5 — o mesmo canal que o board usa.
  useSincronizacao(async () => router.refresh(), {
    canal: "prospeccao-lista",
    tabelas: [{ tabela: "negocios" }, { tabela: "cadencia_inscricoes" }, { tabela: "mensagens" }],
    intervaloMs: 60_000,
  });

  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busca, setBusca] = useState("");
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [trabalhando, setTrabalhando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tom: "ok" | "risco"; texto: string } | null>(null);
  const [novoLead, setNovoLead] = useState(false);

  const padrao =
    cadencias.find((c) => c.proposito === "primeiro_contato") || cadencias[0] || null;
  const [cadenciaId, setCadenciaId] = useState(padrao?.id ?? "");
  const cadenciaEscolhida = cadencias.find((c) => c.id === cadenciaId) || padrao;

  // A inscricao que vale e a mais recente (a lista vem em ordem de criacao).
  const inscricaoPorNegocio = useMemo(() => {
    const m = new Map<string, InscricaoDaLista>();
    for (const i of inscricoes) m.set(i.negocio_id, i);
    return m;
  }, [inscricoes]);

  const linhas = useMemo(
    () =>
      negocios.map((n) => {
        const inscricao = inscricaoPorNegocio.get(n.id);
        const cad = inscricao ? cadencias.find((c) => c.id === inscricao.cadencia_id) : undefined;
        return {
          n,
          inscricao,
          total: Math.max(cad?.passos.length ?? 0, inscricao?.passo_atual ?? 0),
          status: statusDoLead(n, inscricao, aprovacoes[n.id]),
        };
      }),
    [negocios, inscricaoPorNegocio, cadencias, aprovacoes],
  );

  const contagem = useMemo(() => {
    const c = { todos: linhas.length } as Record<Filtro, number>;
    for (const f of FILTROS) if (f !== "todos") c[f] = 0;
    for (const l of linhas) c[l.status] += 1;
    return c;
  }, [linhas]);

  const termo = busca.trim().toLowerCase();
  const visiveis = linhas.filter(
    (l) =>
      (filtro === "todos" || l.status === filtro) &&
      (!termo ||
        [l.n.contato?.empresa, l.n.contato?.nome, l.n.contato?.email, l.n.titulo]
          .join(" ")
          .toLowerCase()
          .includes(termo)),
  );

  const todosMarcados = visiveis.length > 0 && visiveis.every((l) => selecionados.has(l.n.id));
  const alternarTodos = () =>
    setSelecionados((prev) => {
      const s = new Set(prev);
      for (const l of visiveis) {
        if (todosMarcados) s.delete(l.n.id);
        else s.add(l.n.id);
      }
      return s;
    });
  const alternar = (id: string) =>
    setSelecionados((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });

  /**
   * Iniciar: quem nunca entrou (ou ja terminou) e inscrito na cadencia
   * escolhida; quem esta pausado e retomado. Quem ja esta em cadencia fica
   * como esta — inscrever de novo duplicaria os toques.
   */
  const iniciar = async (ids: string[]) => {
    if (!cadenciaEscolhida) {
      setAviso({ tom: "risco", texto: "Nenhuma cadência ativa neste funil. Configure uma em Admin › Cadências." });
      return;
    }
    setTrabalhando("iniciar");
    let feitos = 0;
    const erros: string[] = [];
    for (const id of ids) {
      const l = linhas.find((x) => x.n.id === id);
      if (!l) continue;
      const r =
        l.inscricao?.status === "pausada"
          ? await mudarStatusDaInscricao(l.inscricao.id, "ativa")
          : l.inscricao?.status === "ativa"
            ? null
            : await inscrever(l.n.id, cadenciaEscolhida, usuarioAtual.id, l.n.tenant_id);
      if (!r) continue;
      if (r.ok) feitos += 1;
      else erros.push(`${l.n.contato?.empresa || l.n.titulo}: ${r.erro}`);
    }
    terminar(feitos, erros, feitos === 1 ? "lead entrou na cadência" : "leads entraram na cadência");
  };

  const pausar = async (ids: string[]) => {
    setTrabalhando("pausar");
    let feitos = 0;
    const erros: string[] = [];
    for (const id of ids) {
      const l = linhas.find((x) => x.n.id === id);
      if (!l?.inscricao || l.inscricao.status !== "ativa") continue;
      const r = await mudarStatusDaInscricao(l.inscricao.id, "pausada");
      if (r.ok) feitos += 1;
      else erros.push(`${l.n.contato?.empresa || l.n.titulo}: ${r.erro}`);
    }
    terminar(feitos, erros, feitos === 1 ? "cadência pausada" : "cadências pausadas");
  };

  const terminar = (feitos: number, erros: string[], oque: string) => {
    setTrabalhando(null);
    setSelecionados(new Set());
    if (erros.length) setAviso({ tom: "risco", texto: `Falhou em ${erros.length}: ${erros.slice(0, 3).join(" · ")}` });
    else if (feitos === 0) setAviso({ tom: "risco", texto: "Nada a fazer nos leads selecionados." });
    else setAviso({ tom: "ok", texto: `${feitos} ${oque}.` });
    router.refresh();
  };

  // ---------- o robo
  const robôLigado = !!dados.emailConfig && !dados.emailConfig.pausado;
  const [salvandoRobo, setSalvandoRobo] = useState(false);
  const alternarRobo = async () => {
    if (!dados.emailConfig) return;
    setSalvandoRobo(true);
    const { error } = await createClient()
      .from("email_config")
      .update({ pausado: robôLigado })
      .eq("id", dados.emailConfig.id);
    setSalvandoRobo(false);
    if (error) setAviso({ tom: "risco", texto: `Não consegui mudar o robô: ${error.message}` });
    else router.refresh();
  };

  const ex = dados.expediente;
  const descricaoDoRobo = [
    ex
      ? `Envia de ${ex.hora_inicio.slice(0, 5)} às ${ex.hora_fim.slice(0, 5)}, ${
          ex.dias_semana.length === 5 && [1, 2, 3, 4, 5].every((d) => ex.dias_semana.includes(d))
            ? "em dias úteis"
            : ex.dias_semana.map((d) => DIAS[d % 7]).join(", ")
        }`
      : "Envia no horário comercial",
    `até ${dados.emailConfig?.limite_por_dia ?? cota?.limite ?? 50} e-mails/dia`,
    cota ? `${cota.enviados} enviados hoje` : null,
    cota && !cota.dentro_do_expediente ? "fora do expediente agora" : null,
    "para sozinho quando o lead responde",
  ]
    .filter(Boolean)
    .join(" · ");

  // ---------- os passos da cadencia escolhida, em dias corridos
  const passos = useMemo(() => {
    const ordenados = [...(cadenciaEscolhida?.passos ?? [])].sort((a, b) => a.ordem - b.ordem);
    return ordenados.map((p, i) => {
      const horas = ordenados.slice(0, i + 1).reduce((s, x) => s + x.atraso_horas, 0);
      return { passo: p, dia: Math.round(horas / 24), template: templates.find((t) => t.id === p.template_id) };
    });
  }, [cadenciaEscolhida, templates]);

  const entrada = dados.etapas.find((e) => e.funcao === "entrada") ?? dados.etapas[0];

  // ---------- converter em negocio: o lead sai da prospeccao e entra no funil
  // de vendas, sem dono, para o proximo vendedor livre assumir (a mesma
  // entrega da ficha).
  const converter = async (ids: string[]) => {
    if (!dados.conversao) {
      setAviso({ tom: "risco", texto: "Este funil não tem para onde entregar o lead." });
      return;
    }
    const destino = dados.conversao;
    setTrabalhando("converter");
    let feitos = 0;
    const erros: string[] = [];
    for (const id of ids) {
      const l = linhas.find((x) => x.n.id === id);
      if (!l) continue;
      const r = await transferirDeFunil({
        negocioId: id,
        etapaDestino: destino.etapa,
        responsavelId: null,
        titulo: `Convertido em negócio: entregue para ${destino.funil}`,
        descricao: `Convertido na Prospecção: passou de "${l.n.etapa?.nome ?? "—"}" para "${destino.etapa.nome}" em ${destino.funil}, sem dono, para o próximo vendedor livre assumir.`,
      });
      if (r.ok) feitos += 1;
      else erros.push(`${l.n.contato?.empresa || l.n.titulo}: ${r.erro}`);
    }
    terminar(feitos, erros, feitos === 1 ? "lead convertido em negócio" : "leads convertidos em negócio");
  };

  // ---------- excluir (com confirmacao: apaga o negocio e o historico dele)
  const [excluindo, setExcluindo] = useState<string[] | null>(null);
  const excluir = async (): Promise<string | void> => {
    if (!excluindo) return;
    const { error } = await createClient().from("negocios").delete().in("id", excluindo);
    if (error) return `Não foi possível excluir: ${error.message}`;
    terminar(excluindo.length, [], excluindo.length === 1 ? "lead excluído" : "leads excluídos");
    setExcluindo(null);
  };

  // ---------- historico de um lead (o relogio no fim da linha)
  const [historico, setHistorico] = useState<{
    titulo: string;
    itens: { id: string; titulo: string | null; descricao: string | null; criado_em: string | null }[] | null;
  } | null>(null);
  const abrirHistorico = async (n: NegocioComRelacoes) => {
    setHistorico({ titulo: n.contato?.empresa || n.titulo, itens: null });
    const { data } = await createClient()
      .from("atividades")
      .select("id, titulo, descricao, criado_em")
      .eq("negocio_id", n.id)
      .order("criado_em", { ascending: false })
      .limit(50);
    setHistorico({ titulo: n.contato?.empresa || n.titulo, itens: data || [] });
  };

  // ---------- enviar agora: roda a cadencia e o despacho sem esperar o minuto
  const enviarAgora = async () => {
    setTrabalhando("enviar");
    try {
      const r = await fetch("/api/prospeccao/enviar-agora", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setAviso({ tom: "risco", texto: d.error || "Não foi possível enviar agora." });
      else
        setAviso({
          tom: "ok",
          texto: d.enviados
            ? `${d.enviados} ${d.enviados === 1 ? "mensagem enviada" : "mensagens enviadas"}.`
            : "Nenhum envio pendente agora (inicie a cadência dos leads).",
        });
      router.refresh();
    } finally {
      setTrabalhando(null);
    }
  };

  // ---------- importar CSV/planilha: cada linha vira contato + lead em Novos
  const entradaDoArquivo = useRef<HTMLInputElement>(null);
  const importar = async (arquivo: File) => {
    if (!entrada || !dados.pipelineId) {
      setAviso({ tom: "risco", texto: "O funil de prospecção não tem etapa de entrada." });
      return;
    }
    setTrabalhando("importar");
    setAviso(null);
    try {
      let linhasDoArquivo: Record<string, unknown>[] = [];
      if (/\.(csv|txt)$/i.test(arquivo.name)) {
        // O CSV do Softeum CRM vinha com ";" (Excel em portugues); o Papa
        // detecta o separador sozinho.
        const parsed = Papa.parse(await arquivo.text(), { header: true, skipEmptyLines: true });
        linhasDoArquivo = parsed.data as Record<string, unknown>[];
      } else {
        const livro = new ExcelJS.Workbook();
        await livro.xlsx.load(await arquivo.arrayBuffer());
        const folha = livro.worksheets[0];
        const cab: string[] = [];
        folha.getRow(1).eachCell((c, i) => (cab[i] = String(c.value ?? "")));
        folha.eachRow((row, n) => {
          if (n === 1) return;
          const o: Record<string, unknown> = {};
          row.eachCell((c, i) => (o[cab[i]] = c.value));
          linhasDoArquivo.push(o);
        });
      }
      const validas = linhasDoArquivo
        .map(mapearLinha)
        .filter((l) => (l.nome || l.empresa) && emailValido(normalizarEmail(l.email)));
      if (validas.length === 0) {
        setAviso({ tom: "risco", texto: "Nenhuma linha com nome e e-mail válido. Colunas: nome; empresa; email; telefone." });
        return;
      }
      const supabase = createClient();
      const { data: criados, error } = await supabase
        .from("contatos")
        .upsert(
          validas.map((l) => ({
            ...l,
            nome: l.nome || l.empresa || "",
            email: normalizarEmail(l.email),
            tenant_id: usuarioAtual.tenant_id,
            origem: "importacao",
          })),
          { onConflict: "tenant_id,email", ignoreDuplicates: true },
        )
        .select("id, nome, empresa");
      if (error) throw error;
      let novos = 0;
      if (criados?.length) {
        const { error: erroNeg, count } = await supabase.from("negocios").insert(
          criados.map((c) => ({
            tenant_id: usuarioAtual.tenant_id,
            titulo: c.empresa || c.nome,
            valor: 0,
            contato_id: c.id,
            responsavel_id: usuarioAtual.role === "sdr" ? usuarioAtual.id : null,
            etapa_id: entrada.id,
            pipeline_id: entrada.pipeline_id ?? dados.pipelineId,
            probabilidade: entrada.probabilidade ?? 10,
          })),
          { count: "exact" },
        );
        if (erroNeg) throw erroNeg;
        novos = count ?? criados.length;
      }
      const repetidos = validas.length - (criados?.length ?? 0);
      setAviso({
        tom: "ok",
        texto: `${novos} ${novos === 1 ? "lead importado" : "leads importados"}${repetidos ? ` · ${repetidos} já existiam e ficaram de fora` : ""}.`,
      });
      router.refresh();
    } catch (e) {
      setAviso({ tom: "risco", texto: e instanceof Error ? e.message : "Falha ao importar o arquivo." });
    } finally {
      setTrabalhando(null);
    }
  };

  const botaoContorno =
    "foco inline-flex items-center gap-2 rounded-lg border border-fio bg-superficie px-3.5 py-2 text-rotulo font-semibold text-tinta transition-colors duration-150 ease-out hover:bg-recuo disabled:opacity-60 pointer-coarse:min-h-11";

  return (
    <div className="flex flex-1 flex-col">
      {/* A barra do topo do Softeum CRM: titulo da tela, busca e acoes. */}
      <div className="flex flex-wrap items-center gap-3 border-b border-fio bg-superficie px-4 py-3 sm:px-6">
        <h1 className="min-w-36 text-corpo-lg font-semibold text-tinta">Prospecção</h1>
        <label className="relative min-w-60 max-w-[420px] flex-1">
          <span className="sr-only">Buscar lead</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-fraca" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar empresa, contato ou e-mail"
            className="foco w-full rounded-lg border border-transparent bg-recuo py-2 pl-9 pr-3 text-corpo text-tinta transition-colors duration-150 ease-out placeholder:text-tinta-fraca focus:border-acento focus:bg-superficie"
          />
        </label>
        <div className="ml-auto flex items-center gap-2">
          <TrocaDeVisao visao="lista" embutida />
          <Link
            href="/agenda"
            title="Agenda"
            aria-label="Agenda"
            className="foco inline-flex h-9 w-9 items-center justify-center rounded-lg text-tinta-suave hover:bg-recuo hover:text-tinta pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          >
            <CalendarDays className="h-4.5 w-4.5" />
          </Link>
          <Botao variante="primario" icone={Plus} onClick={() => setNovoLead(true)}>
            Novo lead
          </Botao>
        </div>
      </div>

      <div className="mx-auto w-full max-w-pagina space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-titulo font-semibold text-tinta">Prospecção</h2>
            <p className="mt-1 max-w-[72ch] text-corpo text-tinta-suave">
              Robô de cadência de e-mails e WhatsApp sobre a automação de pedidos da Softeum. Para sozinho quando o
              lead responde.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={entradaDoArquivo}
              type="file"
              accept=".csv,.txt,.xlsx"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void importar(f);
              }}
            />
            <button
              type="button"
              className={botaoContorno}
              disabled={trabalhando === "importar"}
              onClick={() => entradaDoArquivo.current?.click()}
              title="Colunas: nome; empresa; email; telefone; segmento"
            >
              <Upload className="h-4 w-4" aria-hidden /> {trabalhando === "importar" ? "Importando…" : "Importar CSV"}
            </button>
            <Botao variante="primario" icone={Plus} onClick={() => setNovoLead(true)}>
              Novo lead
            </Botao>
          </div>
        </div>

        {/* ---------- o robo e os passos */}
        <section className="overflow-hidden rounded-xl border border-fio bg-superficie">
          <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-acento-solido text-acento-tinta">
              <Bot className="h-6 w-6" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-corpo-lg font-semibold text-tinta">
                Robô de cadência
                <Selo tom={robôLigado ? "ok" : "neutro"}>{robôLigado ? "Ligado" : "Desligado"}</Selo>
              </p>
              <p className="mt-0.5 text-rotulo text-tinta-suave">{descricaoDoRobo}</p>
            </div>
            {cadencias.length > 1 && (
              <div className="w-full sm:w-56">
                <Selecao aria-label="Cadência" value={cadenciaEscolhida?.id ?? ""} onChange={(e) => setCadenciaId(e.target.value)}>
                  {cadencias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </Selecao>
              </div>
            )}
            {ehAdmin && (
              <Link href="/admin?tab=cadencias" className={botaoContorno}>
                <Pencil className="h-4 w-4" aria-hidden /> Editar e-mails
              </Link>
            )}
            <button type="button" className={botaoContorno} disabled={!!trabalhando} onClick={() => void enviarAgora()}>
              <Play className="h-4 w-4" aria-hidden /> {trabalhando === "enviar" ? "Enviando…" : "Enviar agora"}
            </button>
            {ehAdmin && dados.emailConfig && (
              <button
                type="button"
                role="switch"
                aria-checked={robôLigado}
                aria-label={robôLigado ? "Desligar o robô" : "Ligar o robô"}
                title={robôLigado ? "Desligar o robô" : "Ligar o robô"}
                disabled={salvandoRobo}
                onClick={() => void alternarRobo()}
                className={`foco relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150 ease-out disabled:opacity-60 ${
                  robôLigado ? "bg-ok-solido" : "bg-fio-forte"
                }`}
              >
                <span
                  className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-cartao transition-transform duration-150 ease-out ${
                    robôLigado ? "translate-x-5" : ""
                  }`}
                />
              </button>
            )}
          </div>

          {passos.length > 0 ? (
            <ol className="grid border-t border-fio sm:grid-cols-2 lg:grid-cols-4">
              {passos.map(({ passo, dia, template }, i) => {
                const mesmaConversa = i > 0 && !template?.assunto;
                return (
                  <li key={passo.id} className="border-b border-fio p-4 sm:border-r">
                    <p className="flex flex-wrap items-center gap-2 text-rotulo">
                      <span className="flex h-5.5 w-5.5 items-center justify-center rounded-md bg-acento-fraco font-semibold text-acento tabular">
                        {passo.ordem}
                      </span>
                      <b className="font-semibold text-tinta">Dia {dia}</b>
                      <span className="text-tinta-suave">
                        · {passo.canal === "whatsapp" ? "WhatsApp" : mesmaConversa ? "resposta na mesma conversa" : ROTULO_CANAL[passo.canal] || "E-mail"}
                      </span>
                    </p>
                    <p className="mt-2 line-clamp-2 text-rotulo font-semibold text-tinta">
                      {template?.assunto || (mesmaConversa ? `Re: ${passos[0].template?.assunto ?? ""}` : template?.nome) || "Mensagem sem modelo"}
                    </p>
                    {template?.corpo ? (
                      <p className="mt-1 line-clamp-2 text-rotulo text-tinta-suave">{semHtml(template.corpo)}</p>
                    ) : null}
                  </li>
                );
              })}
              <li className="border-b border-fio p-4">
                <p className="flex items-center gap-2 text-rotulo font-semibold text-tinta">
                  <span className="flex h-5.5 w-5.5 items-center justify-center rounded-md bg-info-fraco text-info">
                    <RotateCcw className="h-3 w-3" aria-hidden />
                  </span>
                  Sem resposta
                </p>
                <p className="mt-2 text-rotulo font-semibold text-tinta">Vai para Retomar depois</p>
                <p className="mt-1 text-rotulo text-tinta-suave">
                  O lead espera na nutrição e volta para a prospecção na data de retomada, com a cadência reiniciada.
                </p>
              </li>
            </ol>
          ) : (
            <p className="border-t border-fio p-4 text-rotulo text-tinta-suave">
              Nenhuma cadência ativa neste funil.{" "}
              {ehAdmin ? (
                <Link href="/admin?tab=cadencias" className="font-semibold text-acento hover:underline">
                  Configurar em Admin › Cadências
                </Link>
              ) : (
                "Peça ao administrador para configurar uma."
              )}
            </p>
          )}
        </section>

        {/* ---------- filtros: "Todos · 4" */}
        <div className="inline-flex max-w-full flex-wrap gap-0.5 rounded-lg border border-fio bg-recuo p-0.5" role="group" aria-label="Filtrar por status">
          {FILTROS.map((f) => {
            const on = filtro === f;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                onClick={() => setFiltro(f)}
                className={`foco rounded-md px-3 py-1.5 text-rotulo font-semibold transition-[background-color,color] duration-150 ease-out pointer-coarse:min-h-11 ${
                  on ? "bg-superficie text-tinta shadow-cartao" : "text-tinta-suave hover:text-tinta"
                }`}
              >
                {ROTULO_DO_FILTRO[f]} · <span className="tabular">{contagem[f]}</span>
              </button>
            );
          })}
        </div>

        {aviso && (
          <p
            role="status"
            className={`rounded-lg px-4 py-2.5 text-corpo font-medium ${aviso.tom === "ok" ? "bg-ok-fraco text-ok" : "bg-risco-fraco text-risco"}`}
          >
            {aviso.texto}
          </p>
        )}

        {/* ---------- a tabela */}
        <section className="overflow-hidden rounded-xl border border-fio bg-superficie">
          <div className="flex flex-wrap items-center gap-2 border-b border-fio px-4 py-3">
            <span className="mr-1 text-rotulo text-tinta-suave tabular">{selecionados.size} selecionado(s)</span>
            <button type="button" className={botaoContorno} disabled={selecionados.size === 0 || !!trabalhando} onClick={() => void iniciar([...selecionados])}>
              <Play className="h-4 w-4" aria-hidden /> Iniciar cadência
            </button>
            <button type="button" className={botaoContorno} disabled={selecionados.size === 0 || !!trabalhando} onClick={() => void pausar([...selecionados])}>
              <Pause className="h-4 w-4" aria-hidden /> Pausar
            </button>
            <button type="button" className={botaoContorno} disabled={selecionados.size === 0 || !!trabalhando || !dados.conversao} onClick={() => void converter([...selecionados])}>
              <ArrowRight className="h-4 w-4" aria-hidden /> Converter em negócio
            </button>
            <button
              type="button"
              className={botaoContorno.replace("text-tinta", "text-risco").replace("hover:bg-recuo", "hover:bg-risco-fraco")}
              disabled={selecionados.size === 0 || !!trabalhando}
              onClick={() => setExcluindo([...selecionados])}
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Excluir
            </button>
            {!robôLigado && dados.emailConfig && (
              <span className="ml-auto inline-flex items-center gap-1 text-rotulo font-medium text-alerta">
                <CircleAlert className="h-3.5 w-3.5" aria-hidden /> Robô desligado: os e-mails ficam parados.
              </span>
            )}
          </div>

          {visiveis.length === 0 ? (
            <div className="mx-auto max-w-[60ch] px-5 py-12 text-center">
              <Bot className="mx-auto mb-2 h-8 w-8 text-tinta-fraca" aria-hidden />
              <p className="text-corpo text-tinta-suave">
                {linhas.length === 0
                  ? "Nenhum lead aqui. Importe uma planilha CSV (nome, empresa, e-mail, telefone, segmento) ou adicione manualmente."
                  : "Nenhum lead neste filtro."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] border-collapse text-corpo">
                <thead>
                  <tr className="border-b border-fio text-left text-rotulo text-tinta-suave">
                    <th className="w-10 px-4 py-3">
                      <input type="checkbox" aria-label="Selecionar todos" checked={todosMarcados} onChange={alternarTodos} className="foco h-4 w-4 accent-acento" />
                    </th>
                    <th className="px-4 py-3 font-semibold">Lead</th>
                    <th className="px-4 py-3 font-semibold">E-mail</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Cadência</th>
                    <th className="px-4 py-3 font-semibold">Próximo envio</th>
                    <th className="px-4 py-3 font-semibold">Sem atividade</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map(({ n, inscricao, total, status }) => {
                    const dias = temAtividadeHoje(n) ? 0 : diasSemContato(n);
                    const whats = linkDoWhatsapp(n.contato?.whatsapp || n.contato?.telefone);
                    const marcado = selecionados.has(n.id);
                    const enviados = inscricao ? Math.max(0, Math.min(inscricao.passo_atual - 1, total)) : 0;
                    const totalPassos = Math.max(total, cadenciaEscolhida?.passos.length ?? 0, 1);
                    return (
                      <tr
                        key={n.id}
                        className={`border-b border-fio transition-colors duration-150 ease-out last:border-b-0 hover:bg-recuo ${marcado ? "bg-acento-fraco" : ""}`}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Selecionar ${n.contato?.empresa || n.titulo}`}
                            checked={marcado}
                            onChange={() => alternar(n.id)}
                            className="foco h-4 w-4 accent-acento"
                          />
                        </td>
                        <td className="max-w-64 px-4 py-3">
                          <Link href={`/negocios/${n.id}`} prefetch={false} className="foco block truncate font-semibold text-tinta hover:text-acento">
                            {n.contato?.nome || n.contato?.empresa || n.titulo}
                          </Link>
                          <p className="truncate text-rotulo text-tinta-suave">
                            {[n.contato?.empresa, n.contato?.area || n.etapa?.nome].filter(Boolean).join(" · ")}
                          </p>
                        </td>
                        <td className="max-w-64 px-4 py-3">
                          <span className="inline-flex max-w-full items-center gap-1.5">
                            <span className="truncate">{n.contato?.email || <span className="text-tinta-fraca">Sem e-mail</span>}</span>
                            {whats && (
                              <a href={whats} target="_blank" rel="noopener noreferrer" title="WhatsApp" aria-label="Abrir WhatsApp" className="foco shrink-0 rounded-md p-0.5 text-ok hover:bg-ok-fraco">
                                <MessageCircle className="h-4.5 w-4.5" aria-hidden />
                              </a>
                            )}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <Selo tom={STATUS[status].tom}>{STATUS[status].rotulo}</Selo>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-0.5" aria-hidden>
                            {Array.from({ length: totalPassos }, (_, i) => (
                              <span key={i} className={`h-1.5 w-4 rounded-full ${i < enviados || status === "concluida" ? "bg-acento" : "bg-fio"}`} />
                            ))}
                          </div>
                          <p className="mt-1 text-rotulo text-tinta-suave tabular">
                            {status === "concluida" ? totalPassos : enviados} de {totalPassos} enviados
                          </p>
                        </td>
                        <td className="px-4 py-3 text-rotulo text-tinta">
                          {status === "nutricao" && n.retomar_em
                            ? `Retoma em ${formatarDataHora(n.retomar_em)}`
                            : inscricao?.status === "ativa" && inscricao.proximo_envio_em
                              ? formatarDataHora(inscricao.proximo_envio_em)
                              : "—"}
                        </td>
                        <td className="px-4 py-3 text-rotulo">
                          <span
                            className={
                              dias === null || dias >= 8
                                ? "font-semibold text-risco"
                                : dias >= 4
                                  ? "font-semibold text-alerta"
                                  : "text-tinta-fraca"
                            }
                          >
                            {dias === 0 ? "hoje" : dias === null ? "nunca" : `${dias} ${dias === 1 ? "dia" : "dias"}`}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {inscricao?.status === "ativa" ? (
                              <button type="button" className={botaoContorno} disabled={!!trabalhando} onClick={() => void pausar([n.id])}>
                                <Pause className="h-4 w-4" aria-hidden /> Pausar
                              </button>
                            ) : status !== "respondeu" && status !== "nutricao" ? (
                              <button type="button" className={botaoContorno} disabled={!!trabalhando} onClick={() => void iniciar([n.id])}>
                                <Play className="h-4 w-4" aria-hidden /> Iniciar
                              </button>
                            ) : (
                              <Link
                                href={`/negocios/${n.id}${status === "respondeu" ? "?tab=email" : ""}`}
                                prefetch={false}
                                className={botaoContorno}
                              >
                                {status === "respondeu" ? "Ver resposta" : "Abrir"}
                              </Link>
                            )}
                            {status === "toque_pronto" ? (
                              <Link href={`/negocios/${n.id}?tab=cadencia&cadencia=1`} prefetch={false} className={botaoContorno}>
                                Enviar toque
                              </Link>
                            ) : (
                              <button
                                type="button"
                                className={botaoContorno}
                                disabled={!!trabalhando || !dados.conversao}
                                onClick={() => void converter([n.id])}
                                title={dados.conversao ? `Entregar para ${dados.conversao.funil}` : undefined}
                              >
                                Converter
                              </button>
                            )}
                            <button
                              type="button"
                              title="Histórico"
                              aria-label="Histórico"
                              onClick={() => void abrirHistorico(n)}
                              className="foco inline-flex h-9 w-9 items-center justify-center rounded-lg text-tinta-suave hover:bg-recuo hover:text-tinta"
                            >
                              <Clock className="h-4.5 w-4.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {novoLead && (
        <NewLeadModal
          pipelineId={dados.pipelineId}
          etapas={dados.etapas}
          etapaInicial={entrada?.id ?? null}
          responsaveis={dados.responsaveis}
          usuarioAtual={usuarioAtual}
          ehSdr
          onClose={() => {
            setNovoLead(false);
            router.refresh();
          }}
        />
      )}

      <Confirmar
        aberto={!!excluindo}
        aoFechar={() => setExcluindo(null)}
        titulo={excluindo?.length === 1 ? "Excluir lead" : `Excluir ${excluindo?.length ?? 0} leads`}
        descricao="O negócio e todo o histórico dele são apagados. Não dá para desfazer."
        rotuloConfirmar="Excluir"
        aoConfirmar={excluir}
      />

      <Modal aberto={!!historico} aoFechar={() => setHistorico(null)} titulo={`Histórico · ${historico?.titulo ?? ""}`}>
        {historico?.itens === null ? (
          <p className="text-corpo text-tinta-suave">Carregando…</p>
        ) : historico?.itens?.length ? (
          <ul className="space-y-3">
            {historico.itens.map((it) => (
              <li key={it.id} className="flex gap-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-recuo text-tinta-suave">
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-corpo text-tinta">{it.titulo}</p>
                  {it.descricao && <p className="text-rotulo text-tinta-suave">{it.descricao}</p>}
                  <p className="text-rotulo text-tinta-fraca">{formatarDataHora(it.criado_em)}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-corpo text-tinta-suave">Sem eventos.</p>
        )}
      </Modal>
    </div>
  );
}

/**
 * Lista | Quadro. A lista e o fluxo do Softeum; o quadro e o kanban, para quem
 * prefere arrastar. Os dois mostram os mesmos leads.
 */
export function TrocaDeVisao({ visao, embutida = false }: { visao: "lista" | "quadro"; embutida?: boolean }) {
  const item = (chave: "lista" | "quadro", rotulo: string, Icone: typeof List) => (
    <Link
      href={chave === "lista" ? "/sdr" : "/sdr?ver=quadro"}
      aria-current={visao === chave ? "page" : undefined}
      className={`foco inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-rotulo font-semibold transition-[background-color,color] duration-150 ease-out pointer-coarse:min-h-11 ${
        visao === chave ? "bg-superficie text-tinta shadow-cartao" : "text-tinta-suave hover:text-tinta"
      }`}
    >
      <Icone className="h-3.5 w-3.5" aria-hidden /> {rotulo}
    </Link>
  );
  const grupo = (
    <div className="inline-flex gap-0.5 rounded-xl border border-fio bg-recuo p-1" role="group" aria-label="Visão">
      {item("lista", "Lista", List)}
      {item("quadro", "Quadro", Columns3)}
    </div>
  );
  if (embutida) return grupo;
  return <div className="mx-auto flex w-full max-w-pagina justify-end px-4 pt-4 sm:px-6">{grupo}</div>;
}
