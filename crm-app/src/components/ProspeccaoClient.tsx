"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bot,
  CircleAlert,
  Columns3,
  List,
  Mail,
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
import { descreverPrazo, diasSemContato, formatarDataHora, temAtividadeHoje } from "@/lib/atividades";
import { createClient } from "@/lib/supabase/client";
import { useSincronizacao } from "@/lib/supabase/realtime";
import { NewLeadModal } from "@/components/NewLeadModal";
import { Botao, Selecao, Selo, type Tom } from "@/components/ui";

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
  sem_cadencia: { rotulo: "Sem cadência", tom: "risco" },
};

type Filtro = "todos" | Status;
const FILTROS: Filtro[] = [
  "todos",
  "sem_cadencia",
  "em_cadencia",
  "toque_pronto",
  "respondeu",
  "pausada",
  "concluida",
  "nutricao",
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

  return (
    <div className="mx-auto w-full max-w-pagina space-y-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-titulo font-semibold text-tinta">Prospecção</h1>
          <p className="mt-1 max-w-[56ch] text-corpo text-tinta-suave">
            Robô de cadência de e-mail e WhatsApp. O e-mail sai sozinho no expediente; o WhatsApp fica na fila
            para você mandar. Para sozinho quando o lead responde.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TrocaDeVisao visao="lista" embutida />
          {ehAdmin && (
            <Link
              href="/admin?tab=leads"
              className="foco inline-flex items-center gap-2 rounded-xl bg-recuo px-4 py-2.5 text-rotulo font-semibold text-tinta transition-colors duration-150 ease-out hover:bg-fio pointer-coarse:min-h-11"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden /> Importar planilha
            </Link>
          )}
          <Botao variante="primario" icone={Plus} onClick={() => setNovoLead(true)}>
            Novo lead
          </Botao>
        </div>
      </div>

      {/* ---------- 1. o robo e 2. os passos */}
      <section className="overflow-hidden rounded-2xl border border-fio bg-superficie shadow-cartao">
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
            <div className="w-full sm:w-64">
              <Selecao
                aria-label="Cadência"
                value={cadenciaEscolhida?.id ?? ""}
                onChange={(e) => setCadenciaId(e.target.value)}
              >
                {cadencias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Selecao>
            </div>
          )}
          {ehAdmin && (
            <Link
              href="/admin?tab=cadencias"
              className="foco inline-flex items-center gap-2 rounded-xl bg-recuo px-4 py-2.5 text-rotulo font-semibold text-tinta transition-colors duration-150 ease-out hover:bg-fio pointer-coarse:min-h-11"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden /> Editar mensagens
            </Link>
          )}
          {ehAdmin && dados.emailConfig && (
            <button
              type="button"
              role="switch"
              aria-checked={robôLigado}
              aria-label={robôLigado ? "Desligar o robô" : "Ligar o robô"}
              disabled={salvandoRobo}
              onClick={() => void alternarRobo()}
              className={`foco relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150 ease-out disabled:opacity-60 ${
                robôLigado ? "bg-ok-solido" : "bg-fio-forte"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-cartao transition-transform duration-150 ease-out ${
                  robôLigado ? "translate-x-5" : ""
                }`}
              />
            </button>
          )}
        </div>

        {passos.length > 0 ? (
          <ol className="grid border-t border-fio sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            {passos.map(({ passo, dia, template }) => {
              const Icone = passo.canal === "whatsapp" ? MessageCircle : Mail;
              return (
                <li key={passo.id} className="border-b border-fio p-4 sm:border-r">
                  <p className="flex items-center gap-2 text-rotulo">
                    <span className="flex h-5.5 w-5.5 items-center justify-center rounded-md bg-acento-fraco font-semibold text-acento tabular">
                      {passo.ordem}
                    </span>
                    <span className="font-semibold text-tinta">Dia {dia}</span>
                    <span className="inline-flex items-center gap-1 text-tinta-suave">
                      <Icone className="h-3 w-3" aria-hidden /> {ROTULO_CANAL[passo.canal] || passo.canal}
                    </span>
                  </p>
                  <p className="mt-2 line-clamp-1 text-rotulo font-semibold text-tinta">
                    {template?.assunto || template?.nome || "Mensagem sem modelo"}
                  </p>
                  {template?.corpo ? (
                    <p className="mt-1 line-clamp-2 text-rotulo text-tinta-suave">{semHtml(template.corpo)}</p>
                  ) : null}
                </li>
              );
            })}
            <li className="border-b border-fio bg-info-fraco p-4">
              <p className="flex items-center gap-2 text-rotulo font-semibold text-info">
                <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Sem resposta
              </p>
              <p className="mt-2 text-rotulo font-semibold text-tinta">Vai para Retomar depois</p>
              <p className="mt-1 text-rotulo text-tinta-suave">
                O lead espera na nutrição e volta para a prospecção na data de retomada.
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

      {/* ---------- 3. filtros por status */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex max-w-full flex-wrap gap-0.5 rounded-xl border border-fio bg-recuo p-1" role="group" aria-label="Filtrar por status">
          {FILTROS.map((f) => {
            const on = filtro === f;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                onClick={() => setFiltro(f)}
                className={`foco inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-rotulo font-semibold transition-[background-color,color] duration-150 ease-out pointer-coarse:min-h-11 ${
                  on ? "bg-superficie text-tinta shadow-cartao" : "text-tinta-suave hover:text-tinta"
                }`}
              >
                {f === "todos" ? "Todos" : STATUS[f].rotulo}
                <span
                  className={`rounded-md px-1.5 tabular ${on ? "bg-acento-fraco text-acento" : "bg-fio text-tinta-suave"}`}
                >
                  {contagem[f]}
                </span>
              </button>
            );
          })}
        </div>
        <label className="relative ml-auto w-full sm:w-72">
          <span className="sr-only">Buscar lead</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-tinta-fraca" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar empresa, contato ou e-mail"
            className="foco w-full rounded-xl border border-fio bg-superficie py-2 pl-9 pr-3 text-corpo text-tinta placeholder:text-tinta-fraca"
          />
        </label>
      </div>

      {aviso && (
        <p
          role="status"
          className={`rounded-xl px-4 py-2.5 text-corpo font-medium ${
            aviso.tom === "ok" ? "bg-ok-fraco text-ok" : "bg-risco-fraco text-risco"
          }`}
        >
          {aviso.texto}
        </p>
      )}

      {/* ---------- 4. a tabela */}
      <section className="overflow-hidden rounded-2xl border border-fio bg-superficie shadow-cartao">
        <div className="flex flex-wrap items-center gap-2 border-b border-fio px-4 py-3">
          <span className="mr-1 text-rotulo text-tinta-suave tabular">{selecionados.size} selecionado(s)</span>
          <Botao
            tamanho="sm"
            icone={Play}
            carregando={trabalhando === "iniciar"}
            disabled={selecionados.size === 0 || !!trabalhando}
            onClick={() => void iniciar([...selecionados])}
          >
            Iniciar cadência
          </Botao>
          <Botao
            tamanho="sm"
            icone={Pause}
            carregando={trabalhando === "pausar"}
            disabled={selecionados.size === 0 || !!trabalhando}
            onClick={() => void pausar([...selecionados])}
          >
            Pausar
          </Botao>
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
                ? "Nenhum lead na prospecção ainda. Adicione um lead ou importe uma planilha."
                : "Nenhum lead neste filtro."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-corpo">
              <thead>
                <tr className="border-b border-fio text-left text-rotulo font-semibold text-tinta-suave">
                  <th className="w-10 px-4 py-2.5">
                    <input
                      type="checkbox"
                      aria-label="Selecionar todos"
                      checked={todosMarcados}
                      onChange={alternarTodos}
                      className="foco h-4 w-4 accent-acento"
                    />
                  </th>
                  <th className="px-4 py-2.5 font-semibold">Lead</th>
                  <th className="px-4 py-2.5 font-semibold">Contato</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold">Cadência</th>
                  <th className="px-4 py-2.5 font-semibold">Próximo envio</th>
                  <th className="px-4 py-2.5 font-semibold">Sem atividade</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {visiveis.map(({ n, inscricao, total, status }) => {
                  const dias = temAtividadeHoje(n) ? 0 : diasSemContato(n);
                  const whats = linkDoWhatsapp(n.contato?.whatsapp || n.contato?.telefone);
                  const marcado = selecionados.has(n.id);
                  return (
                    <tr
                      key={n.id}
                      className={`border-b border-fio last:border-b-0 transition-colors duration-150 ease-out hover:bg-recuo ${
                        marcado ? "bg-acento-fraco" : ""
                      }`}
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
                        <Link
                          href={`/negocios/${n.id}`}
                          prefetch={false}
                          className="foco block truncate font-semibold text-tinta hover:text-acento"
                        >
                          {n.contato?.empresa || n.titulo}
                        </Link>
                        <p className="truncate text-rotulo text-tinta-suave">
                          {[n.contato?.nome, n.etapa?.nome].filter(Boolean).join(" · ")}
                        </p>
                      </td>
                      <td className="max-w-56 px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-rotulo text-tinta">
                            {n.contato?.email || <span className="text-tinta-fraca">Sem e-mail</span>}
                          </span>
                          {whats && (
                            <a
                              href={whats}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Abrir WhatsApp"
                              className="foco shrink-0 rounded-md p-1 text-ok hover:bg-ok-fraco"
                            >
                              <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Selo tom={STATUS[status].tom}>{STATUS[status].rotulo}</Selo>
                      </td>
                      <td className="px-4 py-3">
                        {inscricao ? (
                          <>
                            <div className="flex gap-0.5" aria-hidden>
                              {Array.from({ length: Math.max(total, 1) }, (_, i) => (
                                <span
                                  key={i}
                                  className={`h-1.5 w-4 rounded-full ${i < inscricao.passo_atual - 1 || status === "concluida" ? "bg-acento" : "bg-fio-forte"}`}
                                />
                              ))}
                            </div>
                            <p className="mt-1 text-rotulo text-tinta-suave tabular">
                              Passo {Math.min(inscricao.passo_atual, Math.max(total, 1))} de {Math.max(total, 1)}
                            </p>
                          </>
                        ) : (
                          <span className="text-rotulo text-tinta-fraca">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-rotulo text-tinta-suave">
                        {status === "nutricao" && n.retomar_em
                          ? `Retoma em ${formatarDataHora(n.retomar_em)}`
                          : inscricao?.status === "ativa" && inscricao.proximo_envio_em
                            ? `${formatarDataHora(inscricao.proximo_envio_em)} (${descreverPrazo(inscricao.proximo_envio_em)})`
                            : "—"}
                      </td>
                      <td className="px-4 py-3 text-rotulo">
                        <span
                          className={
                            dias === 0
                              ? "font-medium text-ok"
                              : dias === null || dias >= 7
                                ? "font-medium text-alerta"
                                : "text-tinta-suave"
                          }
                        >
                          {dias === 0 ? "hoje" : dias === null ? "nunca" : `${dias} ${dias === 1 ? "dia" : "dias"}`}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {inscricao?.status === "ativa" ? (
                            <Botao tamanho="sm" variante="sutil" icone={Pause} disabled={!!trabalhando} onClick={() => void pausar([n.id])}>
                              Pausar
                            </Botao>
                          ) : status !== "respondeu" && status !== "nutricao" ? (
                            <Botao tamanho="sm" variante="sutil" icone={Play} disabled={!!trabalhando} onClick={() => void iniciar([n.id])}>
                              Iniciar
                            </Botao>
                          ) : null}
                          <Link
                            href={`/negocios/${n.id}${status === "respondeu" ? "?tab=email" : status === "toque_pronto" ? "?tab=sequencia" : ""}`}
                            prefetch={false}
                            className="foco inline-flex items-center rounded-lg bg-recuo px-2.5 py-1.5 text-rotulo font-semibold text-tinta transition-colors duration-150 ease-out hover:bg-fio pointer-coarse:min-h-11"
                          >
                            {status === "toque_pronto" ? "Enviar toque" : status === "respondeu" ? "Ver resposta" : "Abrir"}
                          </Link>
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
