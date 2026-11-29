"use client";

import { useState, useCallback, useEffect } from "react";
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
import { ResumoDaAssinatura } from "@/components/assinatura/ResumoDaAssinatura";
import { useEstadoDaProp } from "@/lib/estadoDaProp";
import { createClient } from "@/lib/supabase/client";
import { comPrazo } from "@/lib/prazo";
import { mensagemDeFalha } from "@/lib/erros";
import { useSincronizacao } from "@/lib/supabase/realtime";
import type { NegocioComRelacoes, Plano, PropostaComRelacoes, SolicitacaoDesconto, Usuario } from "@/lib/types";
import { formatarMoeda, ROTULO_PAPEL_SIGNATARIO } from "@/lib/types";
import { PdfFieldEditor, type CampoAssinatura } from "@/components/PdfFieldEditor";
import type { TipoDocumento } from "@/lib/documentos/campos";
import { abrirPdf } from "@/lib/storage";
import { Botao, Confirmar, Selo, type Tom } from "@/components/ui";

/**
 * Remove propostas repetidas mantendo a primeira ocorrência (a mais recente).
 * O Realtime pode entregar a proposta recém-criada antes do `fetch` de geração
 * responder — sem isso, a mesma proposta aparecia duas vezes na lista.
 */
function semDuplicadas<T extends { id: string }>(lista: T[]): T[] {
  const vistos = new Set<string>();
  return lista.filter((p) => (vistos.has(p.id) ? false : (vistos.add(p.id), true)));
}

// Era um mapa de CLASSES, que e uma segunda escala de cor concorrendo com a do
// <Selo>. Aqui mora so o significado (status -> tom); a cor e o raio saem do
// primitivo, como na aba E-mail do mesmo card.
const STATUS_TOM: Record<string, Tom> = {
  rascunho: "neutro",
  enviada: "info",
  aceita: "ok",
  recusada: "risco",
  assinada: "ok",
  cancelada: "risco",
};

// A proposta vale 30 dias para aceite (a partir da emissão). Passado esse prazo,
// e ainda não assinada, sinaliza que é preciso gerar uma nova.
/** A situação como a pessoa fala: "rascunho" é a proposta gerada que ainda não saiu. */
const ROTULO_STATUS: Record<string, string> = {
  rascunho: "Gerada",
  enviada: "Enviada",
  aceita: "Aceita",
  recusada: "Recusada",
  assinada: "Assinada",
  cancelada: "Cancelada",
};

/** O contrato fala de assinatura, não de envio. */
const ROTULO_CONTRATO: Record<string, string> = {
  rascunho: "Pronto para enviar",
  enviada: "Aguardando assinatura",
  assinada: "Assinado",
  cancelada: "Cancelado",
};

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
  propostasIniciais,
  usuarioAtual,
  aoAbrirDocumento,
  abrirEnvioDe,
}: {
  negocio: NegocioComRelacoes;
  planos: Plano[];
  propostasIniciais: PropostaComRelacoes[];
  usuarioAtual: Usuario;
  /** Abre o formulario de um documento (o modal mora na ficha). */
  aoAbrirDocumento?: (tipo: TipoDocumento, assinatura?: boolean) => void;
  /** Contrato recem-criado: abre direto o passo "quem vai assinar". */
  abrirEnvioDe?: string | null;
}) {
  const isAdmin = usuarioAtual.role === "admin";
  const [propostas, setPropostas] = useEstadoDaProp(propostasIniciais, semDuplicadas);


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


  const temCnpj = !!negocio.contato?.cnpj?.trim();

  // Solicitação de desconto (vendedor pede abaixo do plano; admin aprova)
  const [solicitacao, setSolicitacao] = useState<SolicitacaoDesconto | null>(null);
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

  const solicPendente = solicitacao?.status === "pendente";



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
  // Contrato recem-criado nas Acoes rapidas: abre direto "quem vai assinar",
  // sem a pessoa ter de achar o botao na lista. Uma vez por contrato.
  const [envioAberto, setEnvioAberto] = useState<string | null>(null);
  useEffect(() => {
    if (!abrirEnvioDe || envioAberto === abrirEnvioDe) return;
    if (!propostas.some((p) => p.id === abrirEnvioDe)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- abre o passo uma vez, quando o contrato chega
    setEnvioAberto(abrirEnvioDe);
    abrirEnvio(abrirEnvioDe);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- abrirEnvio so le estado atual do formulario
  }, [abrirEnvioDe, envioAberto, propostas]);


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
        <div className="flex items-start gap-3 rounded-2xl border border-alerta/40 bg-alerta-fraco p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-alerta" />
          <div>
            <p className="text-corpo font-medium text-alerta">Falta o CNPJ do cliente</p>
            <p className="text-rotulo text-alerta">
              Preencha o CNPJ em Dados do cliente: ele vai na proposta e no contrato.
            </p>
          </div>
        </div>
      )}

      {/* Os quatro documentos do Softeum Flow. Cada um abre o formulario ja
          preenchido; a Proposta Comercial aplica o plano e a regra de
          desconto, e o Contrato sai da ultima Proposta Comercial. */}
      <section className="overflow-hidden rounded-2xl border border-fio bg-superficie">
        <div className="border-b border-fio px-5 py-4">
          <h3 className="text-corpo-lg font-semibold text-tinta">Documentos</h3>
          <p className="text-rotulo text-tinta-suave">
            Gere, baixe ou anexe ao e-mail. Só o contrato vai para assinatura eletrônica.
          </p>
        </div>
        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
          {(
            [
              { tipo: "comercial", titulo: "Proposta Comercial", texto: "Módulos, valores e condições deste cliente.", tom: "bg-alerta-fraco text-alerta" },
              { tipo: "tecnica", titulo: "Proposta Técnica", texto: "Softeum Pedidos, preparada para esta empresa.", tom: "bg-info-fraco text-info" },
              { tipo: "apresentacao", titulo: "Apresentação", texto: "Apresentação do Softeum Flow.", tom: "bg-acento-fraco text-acento" },
              { tipo: "contrato", titulo: "Contrato", texto: "Sai da última Proposta Comercial aceita.", tom: "bg-ok-fraco text-ok" },
            ] as const
          ).map((d) => (
            <div key={d.tipo} className="flex flex-col gap-3 rounded-2xl border border-fio p-4">
              <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${d.tom}`}>
                {d.tipo === "contrato" ? <FileSignature className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
              </span>
              <div className="flex-1">
                <p className="text-corpo font-semibold text-tinta">{d.titulo}</p>
                <p className="text-rotulo text-tinta-suave">{d.texto}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Botao tamanho="sm" variante={d.tipo === "contrato" ? "secundario" : "primario"} onClick={() => aoAbrirDocumento?.(d.tipo)}>
                  Gerar
                </Botao>
                {d.tipo === "contrato" && (
                  <Botao tamanho="sm" variante="primario" icone={Send} onClick={() => aoAbrirDocumento?.("contrato", true)}>
                    Enviar para assinatura
                  </Botao>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {isAdmin && solicPendente && solicitacao && (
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
                      {!ehContrato && p.status !== "assinada" ? (
                        // A situação da proposta se muda à mão, como no Softeum
                        // CRM: o cliente respondeu "aceito" ou "não vamos seguir".
                        <select
                          value={p.status}
                          aria-label={`Situação da proposta ${p.numero}`}
                          onChange={async (e) => {
                            const status = e.target.value;
                            const antes = p.status;
                            setPropostas((prev) => prev.map((x) => (x.id === p.id ? { ...x, status } : x)));
                            const { error } = await createClient().from("propostas").update({ status }).eq("id", p.id);
                            if (error) {
                              setPropostas((prev) => prev.map((x) => (x.id === p.id ? { ...x, status: antes } : x)));
                              setErro(`Não foi possível mudar a situação: ${error.message}`);
                            }
                          }}
                          className="foco rounded-full border border-fio bg-superficie px-2.5 py-1 text-rotulo font-semibold text-tinta"
                        >
                          {["rascunho", "enviada", "aceita", "recusada", "cancelada"].map((st) => (
                            <option key={st} value={st}>
                              {ROTULO_STATUS[st]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Selo tom={STATUS_TOM[p.status] ?? "neutro"}>
                          {ehContrato ? ROTULO_CONTRATO[p.status] ?? p.status : ROTULO_STATUS[p.status] ?? p.status}
                        </Selo>
                      )}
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
                    <div className="bg-recuo rounded-xl p-3 space-y-2">
                      <ResumoDaAssinatura status={envelope.status} signatarios={envelope.signatarios || []} />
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
