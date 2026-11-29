"use client";

import { useState, useCallback } from "react";
import {
  AlertTriangle,
  FileText,
  Loader2,
  Send,
  CheckCircle2,
  Clock,
  Download,
  Plus,
  X,
  Eye,
  FileSignature,
  Trash2,
  BadgePercent,
  ThumbsUp,
  ThumbsDown,
} from "lucide-react";
import { useEstadoDaProp } from "@/lib/estadoDaProp";
import { createClient } from "@/lib/supabase/client";
import { comPrazo } from "@/lib/prazo";
import { mensagemDeFalha } from "@/lib/erros";
import { useSincronizacao } from "@/lib/supabase/realtime";
import type { NegocioComRelacoes, Plano, PropostaComRelacoes, SolicitacaoDesconto, Usuario } from "@/lib/types";
import { AVISOS_PREVIOS_DIAS, formatarMoeda, ROTULO_PAPEL_SIGNATARIO } from "@/lib/types";
import { PdfFieldEditor, type CampoAssinatura } from "@/components/PdfFieldEditor";
import { abrirPdf } from "@/lib/storage";
import { Botao, Confirmar, Ponto, Selo, type Tom } from "@/components/ui";

/**
 * Remove propostas repetidas mantendo a primeira ocorrência (a mais recente).
 * O Realtime pode entregar a proposta recém-criada antes do `fetch` de geração
 * responder — sem isso, a mesma proposta aparecia duas vezes na lista.
 */
function semDuplicadas<T extends { id: string }>(lista: T[]): T[] {
  const vistos = new Set<string>();
  return lista.filter((p) => (vistos.has(p.id) ? false : (vistos.add(p.id), true)));
}

function parseMoeda(texto: string): number {
  const limpo = texto.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  return parseFloat(limpo) || 0;
}

function exibirMoeda(valor: number): string {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Era um mapa de CLASSES, que e uma segunda escala de cor concorrendo com a do
// <Selo>. Aqui mora so o significado (status -> tom); a cor e o raio saem do
// primitivo, como na aba E-mail do mesmo card.
const STATUS_TOM: Record<string, Tom> = {
  rascunho: "neutro",
  enviada: "alerta",
  assinada: "ok",
  cancelada: "risco",
};

// A proposta vale 30 dias para aceite (a partir da emissão). Passado esse prazo,
// e ainda não assinada, sinaliza que é preciso gerar uma nova.
const VALIDADE_PROPOSTA_DIAS = 30;
function diasDesde(iso?: string | null): number | null {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}
function propostaVencida(p: { status?: string; criado_em?: string | null }): boolean {
  if (!p || !["rascunho", "enviada"].includes(p.status || "")) return false;
  const dias = diasDesde(p.criado_em);
  return dias != null && dias > VALIDADE_PROPOSTA_DIAS;
}

/**
 * Um signatario NO FORMULARIO. A `chave` e so da tela: ela e o `key` do React e
 * o identificador das edicoes, e e removida antes de a lista virar payload.
 *
 * Existe porque as duas listas usavam `key={i}` com botao de remover. Com o
 * indice como chave, o React casa as linhas por posicao: ao apagar a linha do
 * meio, ele reaproveita o DOM da linha seguinte em vez de descartar a certa.
 * Com input controlado o TEXTO exibido continua certo — o que se perde e o
 * foco, a posicao do cursor e a selecao, que ficam na linha errada. Num
 * formulario que dispara contrato para cliente, "quase certo" nao serve.
 */
interface Signatario {
  chave: string;
  nome: string;
  email: string;
}

/** Idem para a copia, que era um `string` cru e por isso nem chave tinha. */
interface Copia {
  chave: string;
  valor: string;
}

/** `crypto.randomUUID` e o que o resto do projeto ja usa; roda so em handler. */
const novoSignatario = (nome = "", email = ""): Signatario => ({
  chave: crypto.randomUUID(),
  nome,
  email,
});

const novaCopia = (valor = ""): Copia => ({ chave: crypto.randomUUID(), valor });

type EtapaEnvio = "signatarios" | "editor" | null;

export function PropostaTab({
  negocio,
  planos,
  propostasIniciais,
  usuarioAtual,
}: {
  negocio: NegocioComRelacoes;
  planos: Plano[];
  propostasIniciais: PropostaComRelacoes[];
  usuarioAtual: Usuario;
}) {
  const isAdmin = usuarioAtual.role === "admin";
  const [propostas, setPropostas] = useEstadoDaProp(propostasIniciais, semDuplicadas);
  const [planoId, setPlanoId] = useState(planos[0]?.id || "");

  // O pai assina o Realtime de propostas/envelopes/signatários e repassa a
  // lista viva por props — o status de assinatura abaixo atualiza sozinho.
  const plano = planos.find((p) => p.id === planoId);

  const [avisoPrevioDias, setAvisoPrevioDias] = useState(180);
  const [prazoContratoMeses, setPrazoContratoMeses] = useState(12);

  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviandoId, setEnviandoId] = useState<string | null>(null);
  const [ultimoResultado, setUltimoResultado] = useState<{
    propostaId: string;
    emailEnviado: boolean;
    emailErro: string | null;
  } | null>(null);
  const [reenviandoId, setReenviandoId] = useState<string | null>(null);
  const [reenvio, setReenvio] = useState<{ ok: boolean; texto: string } | null>(null);

  const [editandoEnvioId, setEditandoEnvioId] = useState<string | null>(null);
  const [etapaEnvio, setEtapaEnvio] = useState<EtapaEnvio>(null);
  const [signatarios, setSignatarios] = useState<Signatario[]>([]);
  const [copias, setCopias] = useState<Copia[]>([]);
  const [pdfComercialUrl, setPdfComercialUrl] = useState<string | null>(null);
  const [camposAssinatura, setCamposAssinatura] = useState<CampoAssinatura[]>([]);
  const [documentoEditor, setDocumentoEditor] = useState<"comercial" | "tecnica">("comercial");

  const setupPlano = (plano?.valor_setup_plataforma || 0) + (plano?.valor_setup_erp || 0) + (plano?.valor_setup_catalogo || 0);

  const temCnpj = !!negocio.contato?.cnpj?.trim();
  const valorMensalBase = (plano?.valor_plataforma_base || 0) + (plano?.valor_uso_base || 0);

  // Solicitação de desconto (vendedor pede abaixo do plano; admin aprova)
  const [solicitacao, setSolicitacao] = useState<SolicitacaoDesconto | null>(null);
  const [motivoDesconto, setMotivoDesconto] = useState("");
  const [enviandoSolic, setEnviandoSolic] = useState(false);
  const [decidindo, setDecidindo] = useState(false);
  const [respostaAdmin, setRespostaAdmin] = useState("");

  // Vendedor vê a decisão do admin (aprovado/recusado) na hora, sem recarregar.
  const carregarSolicitacao = useCallback(async () => {
    const { data } = await createClient()
      .from("solicitacoes_desconto")
      .select("*")
      .eq("negocio_id", negocio.id)
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle();
    setSolicitacao(data);
  }, [negocio.id]);

  useSincronizacao(carregarSolicitacao, {
    canal: `descontos-negocio-${negocio.id}`,
    tabelas: [{ tabela: "solicitacoes_desconto", filtro: `negocio_id=eq.${negocio.id}` }],
    carregarAoMontar: true,
  });

  const descontoAprovado = solicitacao?.status === "aprovado" ? solicitacao : null;
  // Piso do vendedor: base do plano, rebaixado pelo desconto aprovado (se houver).
  const minMensal = isAdmin
    ? 0
    : descontoAprovado
      ? Math.min(valorMensalBase, Number(descontoAprovado.valor_mensal_solicitado))
      : valorMensalBase;
  const minSetup = isAdmin
    ? 0
    : descontoAprovado
      ? Math.min(500, Number(descontoAprovado.valor_setup_solicitado))
      : 500;

  const [valorSetupTexto, setValorSetupTexto] = useState(exibirMoeda(Math.max(setupPlano, isAdmin ? 0 : 500)));
  const [valorMensalTexto, setValorMensalTexto] = useState(exibirMoeda(valorMensalBase));

  const valorMensal = parseMoeda(valorMensalTexto);
  const valorSetup = parseMoeda(valorSetupTexto);

  // Vendedor abaixo do piso permitido → precisa de aprovação antes de gerar
  const abaixoDoMinimo = !isAdmin && (valorMensal < minMensal - 0.001 || valorSetup < minSetup - 0.001);
  const solicPendente = solicitacao?.status === "pendente";

  const solicitarDesconto = async () => {
    setEnviandoSolic(true);
    setErro(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("solicitar_desconto", {
      p_negocio_id: negocio.id,
      p_plano_id: planoId,
      p_valor_mensal: valorMensal,
      p_valor_setup: valorSetup,
      // O gerador de tipos declara todo parametro `text` como `string`, mesmo
      // quando a funcao aceita NULL — e esta aceita: `p_motivo` NAO tem DEFAULT,
      // entao a chave precisa ir, e vai nula quando ninguem escreveu motivo.
      // O cast e so nesta expressao: nos outros quatro parametros a conferencia
      // de nome e tipo continua de pe, que era o que o `as any` no objeto
      // inteiro desligava.
      p_motivo: (motivoDesconto.trim() || null) as unknown as string,
    });
    setEnviandoSolic(false);
    if (error) {
      setErro("Falha ao solicitar desconto: " + error.message);
      return;
    }
    setSolicitacao(data);
    setMotivoDesconto("");
  };

  const decidirDesconto = async (aprovar: boolean) => {
    if (!solicitacao) return;
    setDecidindo(true);
    setErro(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("decidir_desconto", {
      p_solicitacao_id: solicitacao.id,
      p_aprovar: aprovar,
      // `undefined` e nao `null`: o `supabase-js` omite a chave e
      // `decidir_desconto(..., p_resposta text DEFAULT NULL)` cai no proprio
      // default — mesmo resultado no banco, sem cast nenhum.
      p_resposta: respostaAdmin.trim() || undefined,
    });
    setDecidindo(false);
    if (error) {
      setErro("Falha ao decidir: " + error.message);
      return;
    }
    setSolicitacao(data);
    setRespostaAdmin("");
  };

  /**
   * ESTE BOTÃO FICAVA GIRANDO PARA SEMPRE.
   *
   * O corpo era `await fetch` → `await resp.json()` → `setGerando(false)`, sem
   * `try`. As duas promessas rejeitam de verdade: o `fetch` quando a rede cai,
   * e o `.json()` quando a resposta não é JSON — que é justamente o 504/500 em
   * HTML que esta rota tende a devolver, porque ela gera DOIS PDFs no servidor.
   * Rejeitando qualquer uma, o `setGerando(false)` nunca rodava: o botão ficava
   * `disabled` com o spinner girando, sem mensagem nenhuma, e a única saída era
   * recarregar a página. O vendedor não tinha como saber se a proposta saiu.
   *
   * `comPrazo` com 60s e não o padrão de 12: dois PDFs demoram. O prazo existe
   * porque rede bloqueada (proxy, portal cativo, VPN caindo) PENDURA em vez de
   * rejeitar — está escrito em `lib/prazo.ts`, e sem ele o `try` não salva.
   */
  const handleGerar = async () => {
    setErro(null);
    setGerando(true);
    try {
      const resp = await comPrazo(
        fetch("/api/propostas/gerar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            negocioId: negocio.id,
            planoId,
            avisoPrevioDias,
            valorPlataforma: valorMensal,
            valorUso: 0,
            qtdCaixasEmail: 0,
            qtdNumerosWhatsapp: 0,
            prazoContratoMeses,
            valorSetup,
          }),
        }),
        60_000,
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErro(data.error || "Erro ao gerar proposta.");
        return;
      }
      setPropostas((prev) => semDuplicadas([{ ...data.proposta, plano, envelopes: [] }, ...prev]));
      const supabaseClient = createClient();
      await supabaseClient.from("negocios").update({ valor: valorMensal }).eq("id", negocio.id);
      if (data.urlComercial) window.open(data.urlComercial, "_blank");
    } catch (e) {
      setErro(mensagemDeFalha(e, "Não foi possível gerar a proposta. Tente de novo."));
    } finally {
      setGerando(false);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [excluindoProposta, setExcluindoProposta] = useState<any>(null);

  const handleExcluir = async (): Promise<string | void> => {
    if (!excluindoProposta) return;
    const propostaId = excluindoProposta.id;
    const supabase = createClient();
    const proposta = propostas.find((p) => p.id === propostaId);
    const paths = [proposta?.pdf_comercial_path, proposta?.pdf_tecnica_path].filter((c): c is string => !!c);
    if (paths.length > 0) {
      await supabase.storage.from("documentos").remove(paths);
    }
    const { error } = await supabase.from("propostas").delete().eq("id", propostaId);
    if (error) return `Falha ao excluir: ${error.message}`;
    setPropostas((prev) => prev.filter((p) => p.id !== propostaId));
  };

  const abrirEnvio = (propostaId: string) => {
    setEditandoEnvioId(propostaId);
    setEtapaEnvio("signatarios");
    setSignatarios([novoSignatario(negocio.contato?.nome || "", negocio.contato?.email || "")]);
    setCopias([]);
    setCamposAssinatura([]);
    setErro(null);
  };

  const avancarParaEditor = async () => {
    const signatariosValidos = signatarios.filter((s) => s.nome.trim() && s.email.trim());
    if (signatariosValidos.length === 0) {
      setErro("Adicione pelo menos um signatário com nome e e-mail.");
      return;
    }
    setErro(null);

    const proposta = propostas.find((p) => p.id === editandoEnvioId);
    if (!proposta?.pdf_comercial_path) {
      setErro("PDF não encontrado.");
      return;
    }

    const supabase = createClient();
    const { data } = await supabase.storage.from("documentos").createSignedUrl(proposta.pdf_comercial_path, 60 * 30);
    if (!data?.signedUrl) {
      setErro("Falha ao carregar PDF.");
      return;
    }
    setPdfComercialUrl(data.signedUrl);
    setDocumentoEditor("comercial");
    setEtapaEnvio("editor");
  };

  /**
   * O MESMO TRAVAMENTO DO `handleGerar`, e aqui é pior: a ação é IRREVERSÍVEL.
   *
   * Sem `try/finally`, uma rejeição deixava `enviandoId` preso — o passo ficava
   * "enviando" para sempre, sem erro e sem confirmação. E o envio pode ter
   * acontecido no servidor: a pessoa não sabe se o cliente recebeu o link, e o
   * instinto é clicar de novo, o que manda um SEGUNDO envelope para o mesmo
   * cliente.
   *
   * Por isso o retry precisa ser seguro, e não só possível. A rota recusa
   * proposta que não esteja em `rascunho` (`enviar/route.ts:38`), então o
   * segundo clique depois de um envio que deu certo volta 422 com mensagem em
   * vez de duplicar. O que o `catch` acrescenta é dizer isso à pessoa em vez de
   * deixá-la no escuro.
   */
  const handleEnviarComCampos = async (campos: CampoAssinatura[]) => {
    if (!editandoEnvioId) return;
    const signatariosValidos = signatarios.filter((s) => s.nome.trim() && s.email.trim());

    setEnviandoId(editandoEnvioId);
    setErro(null);
    try {
      const resp = await comPrazo(
        fetch(`/api/propostas/${editandoEnvioId}/enviar`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            // `chave` e estado de tela e nao pode atravessar a fronteira. A rota
            // hoje le so `nome` e `email`, entao mandar a mais seria inerte — mas
            // depender disso e apostar que ninguem vai escrever um `...s` ali
            // depois. Aqui a forma do que sai fica explicita.
            signatarios: signatariosValidos.map(({ nome, email }) => ({ nome, email })),
            copias: copias.map((c) => c.valor).filter((v) => v.trim()),
            campos_assinatura: campos,
          }),
        }),
        30_000,
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErro(data.error || "Erro ao enviar proposta.");
        return;
      }
      setEditandoEnvioId(null);
      setEtapaEnvio(null);
      setUltimoResultado({
        propostaId: editandoEnvioId,
        emailEnviado: data.emailEnviado,
        emailErro: data.emailErro || null,
      });
      const supabase = createClient();
      const { data: propostaAtualizada } = await supabase
        .from("propostas")
        .select("*, plano:planos(*), envelopes(*, signatarios(id, envelope_id, nome, email, papel, ordem, status, assinado_em, visualizado_em))")
        .eq("id", editandoEnvioId)
        .single();
      if (propostaAtualizada) {
        setPropostas((prev) => prev.map((p) => (p.id === editandoEnvioId ? propostaAtualizada : p)));
      }
    } catch (e) {
      setErro(
        mensagemDeFalha(
          e,
          "Não foi possível confirmar o envio. Recarregue a página antes de tentar de novo — a proposta pode já ter sido enviada.",
        ),
      );
    } finally {
      setEnviandoId(null);
    }
  };

  // A logica de assinar a URL vive em lib/storage: a tela de Assinaturas
  // precisa da mesma coisa, e la ela estava faltando (os links davam 404).
  // Aceita nulo porque as colunas de caminho SAO anulaveis (proposta sem PDF
  // assinado ainda nao tem os dois ultimos). `abrirPdf` ja devolve `false` sem
  // fazer nada nesse caso — quem estreitava era este embrulho.
  const baixarPdf = (path: string | null | undefined) => void abrirPdf(path);

  /**
   * O ASSINADO mora no outro bucket.
   *
   * `pdf_assinado_*_path` aponta para `assinatura-publica`, não para
   * `documentos`. Enquanto a coluna guardava URL absoluta isso não aparecia;
   * agora guarda caminho, e assinar no bucket errado devolveria 404.
   */
  const baixarAssinado = (path: string | null | undefined) => void abrirPdf(path, "assinatura-publica");

  /**
   * Reenvia o link de assinatura para UM signatário.
   *
   * O `email` chega por parâmetro só para o texto do aviso — quem decide para
   * onde o e-mail vai é a rota, que lê o endereço cadastrado no banco. Se a
   * tela mandasse o destinatário, o reenvio viraria um jeito de despachar o
   * link para um endereço qualquer, que é exatamente o que a Etapa 2 fechou.
   */
  const reenviar = async (envelopeId: string, signatarioId: string, email: string) => {
    setReenviandoId(signatarioId);
    setReenvio(null);
    try {
      const resp = await fetch(`/api/envelopes/${envelopeId}/reenviar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signatario_id: signatarioId }),
      });
      const data = await resp.json().catch(() => ({}));
      setReenvio(
        resp.ok
          ? { ok: true, texto: `Link reenviado para ${email}.` }
          : { ok: false, texto: data.error || "Falha ao reenviar o link." },
      );
    } catch (e) {
      setReenvio({ ok: false, texto: mensagemDeFalha(e, "Não foi possível reenviar o link. Tente de novo.") });
    } finally {
      setReenviandoId(null);
    }
  };

  return (
    <div className="space-y-5">
      {!temCnpj && (
        <div className="p-4 bg-alerta-fraco border border-alerta/40 rounded-2xl flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-alerta shrink-0 mt-0.5" />
          <div>
            <p className="text-corpo font-medium text-alerta">CNPJ obrigatório</p>
            <p className="text-rotulo text-alerta">
              Este contato ainda não tem CNPJ cadastrado. Preencha o CNPJ na aba &quot;Visão Geral&quot; antes de gerar a proposta.
            </p>
          </div>
        </div>
      )}

      <div className={`bg-superficie rounded-2xl border border-fio shadow-cartao p-5 space-y-4 ${!temCnpj ? "opacity-50 pointer-events-none" : ""}`}>
        <h3 className="font-medium text-corpo text-tinta">Gerar nova proposta</h3>

        <div>
          {/* Caixa normal em `text-tinta-suave`: e a tipografia do rotulo do
              `Campo` (ui/Campo.tsx). O htmlFor/id fica como esta — ja liga
              rotulo e controle, que era o outro motivo de existir o Campo. */}
          <label htmlFor="propostata-1" className="text-rotulo font-medium text-tinta-suave block mb-1">Plano</label>
          <select id="propostata-1" value={planoId} onChange={(e) => {
            setPlanoId(e.target.value);
            const p = planos.find((x) => x.id === e.target.value);
            const newSetup = (p?.valor_setup_plataforma || 0) + (p?.valor_setup_erp || 0) + (p?.valor_setup_catalogo || 0);
            setValorSetupTexto(exibirMoeda(Math.max(newSetup, minSetup)));
            const newMensal = (p?.valor_plataforma_base || 0) + (p?.valor_uso_base || 0);
            setValorMensalTexto(exibirMoeda(newMensal));
          }} className="foco w-full px-3 py-2 text-corpo bg-recuo border border-fio rounded-xl font-medium">
            {planos.map((p) => (
              <option key={p.id} value={p.id}>{p.nome} — até {p.franquia_pedidos.toLocaleString("pt-BR")} pedidos/mês</option>
            ))}
          </select>
        </div>

        <div className="bg-acento-fraco border border-fio rounded-xl p-4">
          <label htmlFor="propostata-2" className="text-rotulo font-medium text-acento block mb-1">Mensalidade do plano</label>
          <div className="flex items-center gap-2">
            <span className="text-corpo text-acento">R$</span>
            <input id="propostata-2"
              type="text"
              inputMode="decimal"
              value={valorMensalTexto}
              onChange={(e) => setValorMensalTexto(e.target.value)}
              onBlur={() => setValorMensalTexto(exibirMoeda(parseMoeda(valorMensalTexto)))}
              className="foco flex-1 px-3 py-2 text-titulo font-medium text-acento bg-superficie border border-fio rounded-xl"
            />
            <span className="text-corpo font-medium text-tinta-suave">/mês</span>
          </div>
          {!isAdmin && (
            <p className="text-rotulo text-tinta-suave mt-1">
              {descontoAprovado
                ? `Desconto aprovado: pode cobrar a partir de ${formatarMoeda(minMensal)}.`
                : `Valor mínimo do plano: ${formatarMoeda(valorMensalBase)}.`}{" "}
              Excedente de {formatarMoeda(plano?.valor_excedente_pedido)} por pedido acima da franquia.
            </p>
          )}
          {isAdmin && (
            <p className="text-rotulo text-tinta-suave mt-1">
              Valor base do plano: {formatarMoeda(valorMensalBase)}. Admin pode definir qualquer valor. Excedente de {formatarMoeda(plano?.valor_excedente_pedido)}/pedido.
            </p>
          )}
        </div>

        <div className="bg-recuo border border-fio rounded-xl p-4">
          <label htmlFor="propostata-3" className="text-rotulo font-medium text-tinta-suave block mb-1">Setup (cobrança única)</label>
          <div className="flex items-center gap-2">
            <span className="text-corpo text-tinta-suave">R$</span>
            <input id="propostata-3"
              type="text"
              inputMode="decimal"
              value={valorSetupTexto}
              onChange={(e) => setValorSetupTexto(e.target.value)}
              onBlur={() => setValorSetupTexto(exibirMoeda(parseMoeda(valorSetupTexto)))}
              className="foco flex-1 px-3 py-2 text-titulo font-medium bg-superficie border border-fio rounded-xl"
            />
          </div>
          <p className="text-rotulo text-tinta-suave mt-1">
            Valor padrão do plano: {formatarMoeda(setupPlano)}.{" "}
            {isAdmin ? "Admin pode definir qualquer valor, inclusive R$ 0." : "Mínimo para vendedor: R$ 500,00."}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="propostata-4" className="text-rotulo font-medium text-tinta-suave block mb-1">Prazo contrato (meses)</label>
            <input id="propostata-4" type="number" min={1} value={prazoContratoMeses} onChange={(e) => setPrazoContratoMeses(parseInt(e.target.value) || 12)} className="foco w-full px-3 py-2 text-corpo bg-recuo border border-fio rounded-xl" />
          </div>
          <div>
            <label htmlFor="propostata-5" className="text-rotulo font-medium text-tinta-suave block mb-1">Aviso prévio de rescisão</label>
            <select id="propostata-5" value={avisoPrevioDias} onChange={(e) => setAvisoPrevioDias(parseInt(e.target.value))} className="foco w-full px-3 py-2 text-corpo bg-recuo border border-fio rounded-xl font-medium">
              {AVISOS_PREVIOS_DIAS.map((d) => (
                <option key={d} value={d}>{d} dias {d === 180 ? "(padrão)" : ""}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Aprovação de desconto */}
        {isAdmin && solicPendente && (
          <div className="bg-alerta-fraco border border-alerta/40 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2">
              <BadgePercent className="h-4 w-4 text-alerta" />
              <p className="text-rotulo font-medium text-alerta">Pedido de desconto aguardando sua aprovação</p>
            </div>
            <p className="text-rotulo text-alerta">
              Mensalidade pedida: <strong>{formatarMoeda(Number(solicitacao.valor_mensal_solicitado))}</strong> (base do plano {formatarMoeda(Number(solicitacao.valor_mensal_base))})
              {Number(solicitacao.valor_setup_solicitado) > 0 && <> · Setup: <strong>{formatarMoeda(Number(solicitacao.valor_setup_solicitado))}</strong></>}
            </p>
            {solicitacao.motivo && <p className="text-rotulo text-alerta">Motivo: {solicitacao.motivo}</p>}
            <input
              value={respostaAdmin}
              onChange={(e) => setRespostaAdmin(e.target.value)}
              placeholder="Resposta ao vendedor (opcional)"
              className="foco w-full px-3 py-2 text-rotulo bg-superficie border border-alerta/40 rounded-lg"
            />
            {/* Eram dois botoes crus de ~30px, colados, decidindo dinheiro. O
                `Botao` ja da o alvo de 44px em ponteiro grosso
                (`pointer-coarse:min-h-11`) e a geometria unica do app.

                NAO foi criada variante `ok`: aprovar E a acao do bloco, e acao
                no sistema e o indigo solido. Um verde solido seria um segundo
                "solido = acao", e nao ha outro botao no projeto usando
                `bg-ok-solido` que justificasse a variante. O vermelho de
                Recusar fica: ele ja existe como `perigo`.

                `gap-3` e `flex-wrap` para os dois pararem de encostar quando o
                alvo cresce para 44px — errar o dedo aqui decide o desconto no
                sentido errado. */}
            <div className="flex flex-wrap items-center gap-3">
              <Botao
                variante="primario"
                tamanho="sm"
                icone={ThumbsUp}
                carregando={decidindo}
                onClick={() => decidirDesconto(true)}
              >
                Aprovar
              </Botao>
              <Botao
                variante="perigo"
                tamanho="sm"
                icone={ThumbsDown}
                disabled={decidindo}
                onClick={() => decidirDesconto(false)}
              >
                Recusar
              </Botao>
            </div>
          </div>
        )}

        {!isAdmin && solicPendente && (
          <div className="bg-alerta-fraco border border-alerta/40 rounded-xl p-3 flex items-center gap-2">
            <Clock className="h-4 w-4 text-alerta shrink-0" />
            <p className="text-rotulo text-alerta">
              Desconto de <strong>{formatarMoeda(Number(solicitacao.valor_mensal_solicitado))}</strong> aguardando aprovação do admin. Você será notificado da decisão.
            </p>
          </div>
        )}

        {!isAdmin && solicitacao?.status === "recusado" && (
          <div className="bg-risco-fraco border border-risco/40 rounded-xl p-3">
            <p className="text-rotulo text-risco">
              Último pedido de desconto foi recusado{solicitacao.resposta_admin ? ` — ${solicitacao.resposta_admin}` : ""}. Ajuste o valor ou solicite novamente.
            </p>
          </div>
        )}

        {!isAdmin && descontoAprovado && (
          <div className="bg-ok-fraco border border-ok/40 rounded-xl p-3 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-ok shrink-0" />
            <p className="text-rotulo text-ok">
              Desconto aprovado: mensalidade a partir de <strong>{formatarMoeda(minMensal)}</strong>
              {Number(descontoAprovado.valor_setup_solicitado) < 500 && <> e setup a partir de <strong>{formatarMoeda(minSetup)}</strong></>}.
            </p>
          </div>
        )}

        {abaixoDoMinimo && !solicPendente && (
          <div className="bg-acento-fraco border border-fio-forte rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2">
              <BadgePercent className="h-4 w-4 text-acento" />
              <p className="text-rotulo font-medium text-acento">Valor abaixo do mínimo do plano</p>
            </div>
            <p className="text-rotulo text-acento">
              Para cobrar {formatarMoeda(valorMensal)}/mês{valorSetup < 500 ? ` e setup de ${formatarMoeda(valorSetup)}` : ""} você precisa de aprovação do admin.
            </p>
            <textarea
              value={motivoDesconto}
              onChange={(e) => setMotivoDesconto(e.target.value)}
              placeholder="Justifique o desconto para o admin (ex.: concorrência, volume, relacionamento)"
              rows={2}
              className="foco w-full px-3 py-2 text-rotulo bg-superficie border border-fio rounded-lg"
            />
            <button
              onClick={solicitarDesconto}
              disabled={enviandoSolic}
              className="foco flex items-center gap-1.5 px-4 py-2 text-rotulo font-medium text-acento-tinta bg-acento-solido hover:bg-acento-solido-hover rounded-lg disabled:opacity-60"
            >
              {enviandoSolic ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BadgePercent className="h-3.5 w-3.5" />}
              Solicitar aprovação de desconto
            </button>
          </div>
        )}

        {erro && !editandoEnvioId && <p className="text-rotulo font-medium text-risco bg-risco-fraco rounded-lg px-3 py-2">{erro}</p>}

        <button
          onClick={handleGerar}
          disabled={gerando || !temCnpj || abaixoDoMinimo}
          title={abaixoDoMinimo ? "Valor abaixo do mínimo — solicite aprovação de desconto." : undefined}
          className="foco w-full py-2.5 text-corpo font-medium text-acento-tinta bg-acento-solido hover:bg-acento-solido-hover rounded-xl flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {gerando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
          Gerar proposta (Comercial + Técnica)
        </button>
      </div>

      <div className="bg-superficie rounded-2xl border border-fio shadow-cartao overflow-hidden">
        <div className="p-5 border-b border-fio">
          <h3 className="font-medium text-corpo text-tinta">Propostas e contratos ({propostas.length})</h3>
          <p className="text-rotulo text-tinta-suave mt-0.5">
            As propostas (Comercial e Técnica) vão por e-mail. Só o contrato vai para assinatura eletrônica —
            gere-o em Ações rápidas › Enviar para assinatura.
          </p>
        </div>
        {propostas.length === 0 ? (
          <p className="p-5 text-rotulo text-tinta-fraca">Nenhuma proposta gerada ainda.</p>
        ) : (
          <div className="divide-y divide-fio">
            {propostas.map((p) => {
              const envelope = p.envelopes?.[0];
              const ehContrato = p.documento === "contrato";
              return (
                <div key={p.id} className="p-5 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <p className="font-medium text-corpo text-tinta">
                        {ehContrato ? `Contrato ${p.numero}` : `Proposta ${p.numero} v${p.versao} — ${p.plano?.nome ?? ""}`}
                      </p>
                      {ehContrato ? (
                        <p className="text-rotulo text-tinta-suave">
                          Contrato de Licenciamento Softeum Flow
                          {(() => {
                            const c = (p.campos_documento || {}) as Record<string, unknown>;
                            return c.mensalidade_valor ? ` · R$ ${String(c.mensalidade_valor)}/mês` : "";
                          })()}
                        </p>
                      ) : (
                      <p className="text-rotulo text-tinta-suave">
                        {formatarMoeda((p.valor_plataforma || 0) + (p.valor_uso || 0))}/mês
                        {(p.valor_setup_plataforma || 0) + (p.valor_setup_erp || 0) + (p.valor_setup_catalogo || 0) > 0 && ` + ${formatarMoeda((p.valor_setup_plataforma || 0) + (p.valor_setup_erp || 0) + (p.valor_setup_catalogo || 0))} setup`}
                        {" "}· aviso prévio {p.aviso_previo_dias} dias
                      </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {!ehContrato && propostaVencida(p) && (
                        // O `title` vai no embrulho porque o <Selo> nao repassa
                        // atributo solto — e a conta dos dias NAO pode sumir da
                        // tela. `inline-flex` para o embrulho nao esticar a linha.
                        <span className="inline-flex" title={`Emitida há ${diasDesde(p.criado_em)} dias — validade de ${VALIDADE_PROPOSTA_DIAS} dias expirada.`}>
                          <Selo tom="risco" icone={AlertTriangle}>Vencida · gere nova</Selo>
                        </span>
                      )}
                      <Selo tom={STATUS_TOM[p.status] ?? "neutro"} className="capitalize">
                        {p.status}
                      </Selo>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-rotulo font-medium uppercase tracking-wider text-tinta-fraca">Arquivos:</span>
                    {p.pdf_comercial_path && (
                      <button onClick={() => baixarPdf(p.pdf_comercial_path)} className="foco text-rotulo flex items-center gap-1 text-tinta-suave hover:text-acento font-medium">
                        <Eye className="h-3 w-3" /> {ehContrato ? "Contrato" : "Comercial"}
                      </button>
                    )}
                    {p.pdf_tecnica_path && (
                      <button onClick={() => baixarPdf(p.pdf_tecnica_path)} className="foco text-rotulo flex items-center gap-1 text-tinta-suave hover:text-acento font-medium">
                        <Eye className="h-3 w-3" /> Técnica
                      </button>
                    )}
                    {p.pdf_assinado_comercial_path && (
                      <button onClick={() => baixarAssinado(p.pdf_assinado_comercial_path)} className="foco text-rotulo flex items-center gap-1 text-ok hover:text-ok font-medium">
                        <Download className="h-3 w-3" /> {ehContrato ? "Contrato assinado" : "Assinado (comercial)"}
                      </button>
                    )}
                    {p.pdf_assinado_tecnica_path && (
                      <button onClick={() => baixarAssinado(p.pdf_assinado_tecnica_path)} className="foco text-rotulo flex items-center gap-1 text-ok hover:text-ok font-medium">
                        <Download className="h-3 w-3" /> Assinado (técnica)
                      </button>
                    )}
                    {p.status === "rascunho" && editandoEnvioId !== p.id && (
                      <>
                        {/* So o CONTRATO vai para assinatura; a proposta vai por e-mail. */}
                        {ehContrato && (
                          <button
                            onClick={() => abrirEnvio(p.id)}
                            className="foco flex items-center gap-1.5 px-3 py-1.5 text-rotulo font-medium text-acento-tinta bg-acento-solido hover:bg-acento-solido-hover rounded-lg"
                          >
                            <Send className="h-3.5 w-3.5" /> Enviar para assinatura
                          </button>
                        )}
                        <button
                          onClick={() => setExcluindoProposta(p)}
                          className="foco flex items-center gap-1 px-2 py-1.5 text-rotulo font-medium text-tinta-fraca hover:text-risco"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>

                  {editandoEnvioId === p.id && etapaEnvio === "signatarios" && (
                    <div className="bg-recuo rounded-xl p-4 space-y-3 border border-fio">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-acento-solido text-acento-tinta text-rotulo font-medium flex items-center justify-center">1</span>
                        <p className="text-rotulo font-medium text-tinta-suave">Quem vai assinar?</p>
                      </div>
                      {/* Editado e removido POR CHAVE, nao por indice: com o
                          indice, remover uma linha faz as de baixo mudarem de
                          numero, e um handler que ainda carregue o indice
                          antigo passa a escrever na linha errada.

                          O `flex-wrap` aqui e a largura minima nos dois campos
                          sao da mesma familia de problema: a 390px os dois
                          `flex-1` davam ~125px cada, e nao dava para CONFERIR o
                          e-mail antes de disparar o contrato. Com o minimo, a
                          linha quebra em vez de espremer; no mouse nada muda,
                          porque ai sobra largura e o wrap nunca dispara. */}
                      {signatarios.map((s) => (
                        <div key={s.chave} className="flex flex-wrap items-center gap-2">
                          <input
                            value={s.nome}
                            onChange={(e) =>
                              setSignatarios((prev) =>
                                prev.map((x) => (x.chave === s.chave ? { ...x, nome: e.target.value } : x)),
                              )
                            }
                            placeholder="Nome completo"
                            aria-label="Nome do signatário"
                            className="foco min-w-[10rem] flex-1 px-3 py-2 text-rotulo bg-superficie border border-fio rounded-lg"
                          />
                          <input
                            value={s.email}
                            onChange={(e) =>
                              setSignatarios((prev) =>
                                prev.map((x) => (x.chave === s.chave ? { ...x, email: e.target.value } : x)),
                              )
                            }
                            placeholder="email@empresa.com"
                            aria-label="E-mail do signatário"
                            className="foco min-w-[10rem] flex-1 px-3 py-2 text-rotulo bg-superficie border border-fio rounded-lg"
                          />
                          {/* O `x` media 16px — o proprio icone era a caixa
                              clicavel. Aqui apagar linha de signatario e acao
                              destrutiva na tela que decide quem assina o
                              contrato. Mesma solucao ja usada no chip de anexo
                              (CompositorDeEmail): `p-1` sobe a caixa visivel
                              para 24px e o `::after` estende o ALVO para 44x44
                              so em ponteiro grosso, sem mexer no layout da
                              linha no mouse. */}
                          {signatarios.length > 1 && (
                            <button
                              onClick={() => setSignatarios((prev) => prev.filter((x) => x.chave !== s.chave))}
                              aria-label={`Remover signatário ${s.nome || "sem nome"}`}
                              className="foco relative shrink-0 rounded-lg p-1 text-tinta-fraca transition-colors duration-150 ease-out hover:text-risco pointer-coarse:after:absolute pointer-coarse:after:left-1/2 pointer-coarse:after:top-1/2 pointer-coarse:after:h-11 pointer-coarse:after:w-11 pointer-coarse:after:-translate-x-1/2 pointer-coarse:after:-translate-y-1/2 pointer-coarse:after:content-['']"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}
                      <button
                        onClick={() => setSignatarios((prev) => [...prev, novoSignatario()])}
                        className="foco text-rotulo font-medium text-acento flex items-center gap-1"
                      >
                        <Plus className="h-3 w-3" /> Adicionar signatário
                      </button>

                      <div className="pt-2 border-t border-fio">
                        <p className="text-rotulo font-medium text-tinta-suave">Enviar cópia para (opcional)</p>
                        {/* A tela nunca disse a diferença, e o vendedor não
                            tinha como adivinhar: os dois campos pedem nome e
                            e-mail e ficam um embaixo do outro. Quem lia "cópia"
                            como "também assina" colocava o cliente aqui, e o
                            documento ficava esperando uma assinatura que nunca
                            ia chegar. Uma linha resolve. */}
                        <p className="text-rotulo text-tinta-fraca mb-2">
                          Quem está em cópia não assina. Recebe o aviso agora e os documentos assinados quando
                          todos os signatários concluírem.
                        </p>
                        {copias.map((c) => (
                          <div key={c.chave} className="flex items-center gap-2 mb-2">
                            <input
                              value={c.valor}
                              onChange={(e) =>
                                setCopias((prev) =>
                                  prev.map((x) => (x.chave === c.chave ? { ...x, valor: e.target.value } : x)),
                                )
                              }
                              placeholder="email@empresa.com"
                              aria-label="E-mail para cópia"
                              className="foco flex-1 px-3 py-2 text-rotulo bg-superficie border border-fio rounded-lg"
                            />
                            {/* Mesmo alvo de 44x44 do remover signatario: os
                                dois botoes sao a mesma acao e nao podem ter
                                tamanhos de toque diferentes. */}
                            <button
                              onClick={() => setCopias((prev) => prev.filter((x) => x.chave !== c.chave))}
                              aria-label={`Remover cópia ${c.valor || "sem e-mail"}`}
                              className="foco relative shrink-0 rounded-lg p-1 text-tinta-fraca transition-colors duration-150 ease-out hover:text-risco pointer-coarse:after:absolute pointer-coarse:after:left-1/2 pointer-coarse:after:top-1/2 pointer-coarse:after:h-11 pointer-coarse:after:w-11 pointer-coarse:after:-translate-x-1/2 pointer-coarse:after:-translate-y-1/2 pointer-coarse:after:content-['']"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                        <button
                          onClick={() => setCopias((prev) => [...prev, novaCopia()])}
                          className="foco text-rotulo font-medium text-acento flex items-center gap-1"
                        >
                          <Plus className="h-3 w-3" /> Adicionar cópia
                        </button>
                      </div>

                      {erro && <p className="text-rotulo font-medium text-risco bg-risco-fraco rounded-lg px-3 py-2">{erro}</p>}

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          onClick={avancarParaEditor}
                          className="foco flex items-center gap-1.5 px-4 py-2 text-rotulo font-medium text-acento-tinta bg-acento-solido hover:bg-acento-solido-hover rounded-lg"
                        >
                          <FileSignature className="h-3.5 w-3.5" /> Preparar documento
                        </button>
                        <button onClick={() => { setEditandoEnvioId(null); setEtapaEnvio(null); }} className="foco px-3 py-2 text-rotulo font-medium text-tinta-suave hover:bg-recuo rounded-lg">
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}

                  {editandoEnvioId === p.id && etapaEnvio === "editor" && pdfComercialUrl && (
                    <div className="bg-recuo rounded-xl p-4 border border-fio space-y-3">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="w-6 h-6 rounded-full bg-acento-solido text-acento-tinta text-rotulo font-medium flex items-center justify-center">2</span>
                        <p className="text-rotulo font-medium text-tinta-suave">Posicione os campos de assinatura no documento</p>
                        <button
                          onClick={() => setEtapaEnvio("signatarios")}
                          className="foco ml-auto text-rotulo text-tinta-suave hover:text-acento font-medium"
                        >
                          Voltar
                        </button>
                      </div>

                      {erro && <p className="text-rotulo font-medium text-risco bg-risco-fraco rounded-lg px-3 py-2">{erro}</p>}

                      <PdfFieldEditor
                        pdfUrl={pdfComercialUrl}
                        documento={documentoEditor}
                        signatarios={signatarios
                          .filter((s) => s.nome.trim() && s.email.trim())
                          .map((s, i) => ({ nome: s.nome, email: s.email, ordem: i + 2 }))}
                        camposIniciais={camposAssinatura}
                        onSalvar={(campos) => {
                          setCamposAssinatura(campos);
                          handleEnviarComCampos(campos);
                        }}
                        onCancelar={() => setEtapaEnvio("signatarios")}
                        enviando={!!enviandoId}
                      />
                    </div>
                  )}

                  {envelope && (
                    <div className="bg-recuo rounded-xl p-3 space-y-1.5">
                      <p className="text-rotulo font-medium uppercase text-tinta-fraca flex items-center gap-1.5">
                        {/* Era um `animate-ping`: laco infinito, proibido pelo
                            DESIGN.md — num CRM aberto o dia todo o pisca-pisca
                            para de significar qualquer coisa depois do primeiro
                            minuto. O <Ponto> do sistema diz "ao vivo" parado, e
                            a frase ao lado continua dizendo em palavras (o ponto
                            e `aria-hidden`, entao nada se perde no leitor de
                            tela). */}
                        <Ponto tom="ok" />
                        Status da assinatura (tempo real)
                      </p>
                      {/* QUEM ESTÁ NA VEZ. A assinatura passou a ser em
                          sequência: só o primeiro cliente recebe o link no
                          envio, e cada um seguinte só recebe quando o anterior
                          assina. Sem isto a tela diria "Enviado" para quem
                          ainda não recebeu e-mail nenhum — e "Reenviar" ali em
                          cima furaria a fila, mandando o link antes da vez. */}
                      {[...(envelope.signatarios || [])]
                        .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
                        .map((s, _i, fila) => {
                          // Espera alguém à frente? Então este ainda não recebeu
                          // link nenhum.
                          const naFila = fila.some(
                            (o) => (o.ordem ?? 0) < (s.ordem ?? 0) && o.status !== "assinado",
                          );
                          return (
                          <div key={s.id} className="flex items-center justify-between text-rotulo gap-2 flex-wrap">
                            {/* O `papel` saia cru do banco: a tela mostrava
                                "(softeum)", que e enum, nao palavra de gente. A
                                forma e a MESMA da tela de Assinaturas: o papel
                                vira rotulo a frente, capitalizado, e o nome vem
                                depois. As DUAS informacoes ficam (regra 14) — o
                                status continua no span ao lado. */}
                            <span className="font-medium text-tinta-suave">
                              <span className="text-tinta-fraca">{ROTULO_PAPEL_SIGNATARIO[s.papel ?? ""] ?? "Signatário"}</span>
                              {" · "}
                              {s.nome}
                            </span>
                            {s.status === "assinado" ? (
                              <span className="flex items-center gap-1 font-medium text-ok">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Assinado em {s.assinado_em ? new Date(s.assinado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}
                              </span>
                            ) : s.status === "visualizado" ? (
                              <span className="flex items-center gap-1 font-medium text-info">
                                <Eye className="h-3.5 w-3.5" />
                                Visualizou{s.visualizado_em ? ` em ${new Date(s.visualizado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""} · aguardando assinatura
                              </span>
                            ) : naFila ? (
                              <span className="flex items-center gap-1 font-medium text-tinta-fraca">
                                <Clock className="h-3.5 w-3.5" />
                                Na fila · recebe o link quando chegar a vez
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 font-medium text-alerta">
                                <Clock className="h-3.5 w-3.5" />
                                Aguardando assinatura · ainda não visualizou
                              </span>
                            )}
                            {/* O reenvio é a saída que não existia. O link saiu
                                da tela, então quando o e-mail falha (caixa
                                desconectada no minuto do envio, endereço que
                                devolveu bounce) este botão é o único caminho —
                                e ele manda para o endereço CADASTRADO, que é a
                                única entrega que o envelope consegue registrar.

                                Não aparece para quem já assinou (não há o que
                                reenviar) nem para o signatário interno da
                                Softeum, que nasce assinado e nunca recebeu
                                e-mail nenhum. */}
                            {s.status !== "assinado" && s.papel !== "softeum" && !naFila && (
                              <button
                                onClick={() => reenviar(envelope.id, s.id, s.email)}
                                disabled={reenviandoId === s.id}
                                className="foco text-rotulo font-medium text-acento disabled:text-tinta-fraca flex items-center gap-1 shrink-0"
                              >
                                {reenviandoId === s.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Send className="h-3.5 w-3.5" />
                                )}
                                {reenviandoId === s.id ? "Reenviando…" : "Reenviar"}
                              </button>
                            )}
                          </div>
                          );
                        })}
                      {/* O aviso fica FORA do laço, com o nome do destinatário
                          dentro do texto: uma linha por signatário multiplicaria
                          o mesmo recado por três num envelope de três. */}
                      {reenvio && (
                        <p
                          role="status"
                          className={`text-rotulo font-medium pt-1 ${reenvio.ok ? "text-ok" : "text-risco"}`}
                        >
                          {reenvio.texto}
                        </p>
                      )}
                    </div>
                  )}

                  {ultimoResultado && ultimoResultado.propostaId === p.id && (
                    <div className={`rounded-xl p-3 text-rotulo ${ultimoResultado.emailEnviado ? "bg-acento-fraco border border-fio" : "bg-alerta-fraco border border-alerta/40"}`}>
                      <p className={`font-medium ${ultimoResultado.emailEnviado ? "text-acento" : "text-alerta"}`}>
                        {ultimoResultado.emailEnviado
                          ? "E-mail de assinatura enviado aos envolvidos, pela caixa comercial."
                          : ultimoResultado.emailErro
                            ? `Falha ao enviar e-mail: ${ultimoResultado.emailErro}`
                            : "E-mail não enviado."}
                      </p>
                      {/* O envio agora sai da caixa comercial pelo Gmail, não do
                          Resend. Mandar a pessoa configurar RESEND_FROM_EMAIL
                          aqui seria mandá-la mexer no lugar errado.

                          Aqui ficava a URL de assinatura num `<code>` com botão
                          de copiar. Ela saiu: o link é uma CREDENCIAL — quem o
                          tem assina no lugar do cliente, porque o banco confere
                          o token, nunca quem está do outro lado. */}
                      {!ultimoResultado.emailEnviado && (
                        <p className="text-alerta mt-1">
                          Conecte a conta comercial em Admin → Integrações e escolha-a como caixa de envio.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Confirmar
        aberto={!!excluindoProposta}
        titulo="Excluir proposta"
        rotuloConfirmar="Excluir proposta"
        aoFechar={() => setExcluindoProposta(null)}
        aoConfirmar={handleExcluir}
        descricao={
          <>
            A proposta{" "}
            <strong className="font-medium text-tinta">
              {excluindoProposta?.numero}
            </strong>{" "}
            e os PDFs dela no Storage são apagados. Não dá para desfazer.
          </>
        }
      />
    </div>
  );
}
