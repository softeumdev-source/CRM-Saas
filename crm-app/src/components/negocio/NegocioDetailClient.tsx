"use client";

import { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, CalendarClock, CalendarPlus, ChevronRight, FileSignature, FileText, Mail, MessageCircle, Pencil, Phone, Presentation, RotateCcw, ScrollText, Send, Trophy, User, X, XCircle, ChevronDown, Trash2 } from "lucide-react";
import { DocumentoModal } from "@/components/negocio/DocumentoModal";
import type { TipoDocumento } from "@/lib/documentos/campos";
import type { Anexo } from "@/lib/anexosUpload";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useSincronizacao } from "@/lib/supabase/realtime";
import type { EtapaPipeline, NegocioComRelacoes, Plano, PropostaComRelacoes, Usuario } from "@/lib/types";
import { MOTIVOS_DE_PERDA, SELECT_NEGOCIO_COMPLETO, formatarMoeda, iniciais, resultadoDaEtapa, rotuloDaOrigem, type Aba } from "@/lib/types";
import { linkDeEmail, linkDeTelefone, linkDoWhatsapp } from "@/lib/contato";
import {
  descreverPrazo,
  diasSemContato,
  estaAtrasada,
  formatarDataHora,
  proximaAtividade,
  temAtividadeHoje,
  type AtividadeComUsuario,
} from "@/lib/atividades";
import { VisaoGeralTab } from "@/components/negocio/VisaoGeralTab";
import { CadenciaTab } from "@/components/negocio/CadenciaTab";
import { etapasParaEscolher } from "@/lib/pipelines";
import { PropostaTab } from "@/components/negocio/PropostaTab";
import { MensagensTab } from "@/components/negocio/MensagensTab";
import { useRespostasLidas } from "@/components/negocio/useRespostasLidas";
import { EmailTab } from "@/components/negocio/EmailTab";
import { RegistroDeResposta } from "@/components/negocio/RegistroDeResposta";
import {
  encerrarCadenciaPorReuniao,
  fecharNegocio,
  moverEtapa,
  transferirDeFunil,
} from "@/lib/negocios";
import type { Pipeline } from "@/lib/pipelines";
import {
  Abas,
  Botao,
  Confirmar,
  Campo,
  Modal,
  Selecao,
  useAbaNaUrl,
  useIdDeAbas,
  type Aba as ItemDeAba,
} from "@/components/ui";
import { MoverDeFunil } from "@/components/negocio/MoverDeFunil";
import { RetomarDepois } from "@/components/negocio/RetomarDepois";
import { MotivoDaPerda } from "@/components/negocio/MotivoDaPerda";
import { marcarRetomada, registrarWhatsappAberto } from "@/lib/negocios";
import { AgendarReuniao } from "@/components/agenda/AgendarReuniao";

// A ordem e os nomes do Softeum CRM: a ficha abre no e-mail, que e onde o
// trabalho com o cliente acontece; os dados cadastrais ficam por ultimo.
// As CHAVES nao mudaram, entao todo link `?tab=` antigo continua valendo.
const ABAS: readonly ItemDeAba<Aba>[] = [
  { chave: "email", rotulo: "E-mail e proposta", icone: Mail },
  { chave: "cadencia", rotulo: "Reuniões e atividades", icone: CalendarClock },
  { chave: "proposta", rotulo: "Documentos e assinatura", icone: FileSignature },
  { chave: "geral", rotulo: "Dados do cliente", icone: User },
];

/** Para onde este negócio pode ser entregue (SDR → vendedor). */
type Entrega = { funil: Pipeline; etapa: EtapaPipeline; responsaveis: Usuario[] };
/** De onde ele veio — para onde um no-show volta (vendedor → SDR). */
type Devolucao = { funil: Pipeline; etapa: EtapaPipeline };

export function NegocioDetailClient({
  negocioInicial,
  pipeline,
  etapas,
  entrega,
  devolucao,
  responsaveis,
  planos,
  atividadesIniciais,
  propostasIniciais,
  usuarioAtual,
  vendedor,
  abaInicial = "email",
  abrirCadencia = false,
}: {
  negocioInicial: NegocioComRelacoes;
  pipeline: Pipeline | null;
  etapas: EtapaPipeline[];
  entrega: Entrega | null;
  devolucao: Devolucao | null;
  responsaveis: Usuario[];
  planos: Plano[];
  atividadesIniciais: AtividadeComUsuario[];
  propostasIniciais: PropostaComRelacoes[];
  usuarioAtual: Usuario;
  /**
   * Quem assina o convite de reunião — o nome da caixa comercial
   * (`tenants.caixa_email_nome`), e não o de quem clicou em agendar. Mesma
   * fonte do `From:` do e-mail: o cliente conhece uma pessoa só.
   */
  vendedor: string;
  /** Vem de `?tab=` — as notificações do sino abrem direto na cadência. */
  abaInicial?: Aba;
  /** Chegou pelo "Enviar toque": abre a seção da cadência. */
  abrirCadencia?: boolean;
}) {
  const router = useRouter();
  const [negocio, setNegocio] = useState(negocioInicial);

  /**
   * ABRIR O NEGÓCIO conta como ler a resposta. Aqui, e não dentro da aba de
   * e-mail.
   *
   * O critério anterior era mais estrito — só a aba de e-mail apagava o sinal —
   * e na prática ele nunca apagava nada: medido na produção, um negócio com
   * duas respostas estava com `respostas_lidas_em` NULO. A pessoa clicava no
   * card, caía na Visão Geral, olhava o lead e voltava; o aviso continuava
   * aceso e ela reportava "eu olhei e continua dizendo que tem mensagem nova".
   * Duas vezes.
   *
   * Quem estava errado era o critério. Abrir o card É o reconhecimento: a
   * resposta está a uma aba de distância, com a contagem no próprio rótulo
   * dela. Um aviso que não some depois de a pessoa fazer a única coisa que
   * podia fazer deixa de ser aviso e vira ruído — e o próximo, que importa,
   * também é ignorado.
   *
   * A trava contra apagar sem ninguém ver continua, e é a certa: a aba do
   * navegador precisa estar VISÍVEL (ver `useRespostasLidas`).
   */
  useRespostasLidas(negocioInicial.id, negocio.respostas_nao_lidas);
  const [atividades, setAtividades] = useState(atividadesIniciais);
  const [propostas, setPropostas] = useState(propostasIniciais);
  // A troca de aba agora vai para a URL: F5 e link compartilhado caem na mesma
  // aba. Antes so `?tab=` da entrada era respeitado, e clicar numa aba nao
  // mudava o endereco.
  const [aba, setAba] = useAbaNaUrl<Aba>(abaInicial);
  const idDasAbas = useIdDeAbas("negocio");
  const [erro, setErro] = useState<string | null>(null);

  const negocioId = negocioInicial.id;
  const idRetomada = useId();

  // Tudo desta tela se mantém vivo: o negócio, a cadência de atividades e as
  // propostas com envelopes/signatários (visualização e assinatura do cliente).
  const recarregar = useCallback(async () => {
    const supabase = createClient();
    const [neg, ativ, props] = await Promise.all([
      supabase.from("negocios").select(SELECT_NEGOCIO_COMPLETO).eq("id", negocioId).single(),
      supabase.from("atividades").select("*, usuario:usuarios(*)").eq("negocio_id", negocioId).order("criado_em", { ascending: false }),
      supabase.from("propostas").select("*, plano:planos(*), envelopes(*, signatarios(id, envelope_id, nome, email, papel, ordem, status, assinado_em, visualizado_em))").eq("negocio_id", negocioId).order("criado_em", { ascending: false }),
    ]);
    if (neg.data) setNegocio(neg.data as unknown as NegocioComRelacoes);
    if (ativ.data) setAtividades(ativ.data as unknown as AtividadeComUsuario[]);
    if (props.data) setPropostas(props.data as PropostaComRelacoes[]);
  }, [negocioId]);

  useSincronizacao(recarregar, {
    canal: `negocio-${negocioId}`,
    tabelas: [
      { tabela: "negocios", filtro: `id=eq.${negocioId}` },
      { tabela: "contatos" },
      { tabela: "atividades", filtro: `negocio_id=eq.${negocioId}` },
      { tabela: "propostas", filtro: `negocio_id=eq.${negocioId}` },
      { tabela: "envelopes" },
      { tabela: "signatarios" },
    ],
  });

  const atualizarNegocio = async (campos: Partial<NegocioComRelacoes>) => {
    setNegocio((prev) => ({ ...prev, ...campos }));
    const supabase = createClient();
    const { etapa, contato, responsavel, atividades_pendentes, ...camposDb } = campos as Record<string, unknown> & {
      etapa?: unknown;
      contato?: unknown;
      responsavel?: unknown;
      atividades_pendentes?: unknown;
    };
    const { error } = await supabase
      .from("negocios")
      .update({ ...camposDb, atualizado_em: new Date().toISOString() })
      .eq("id", negocio.id);
    if (error) setErro(`Não foi possível salvar: ${error.message}`);
  };

  /** Move o negócio de etapa e registra na cadência (mantém o histórico coerente). */
  const mudarEtapa = async (etapaId: string) => {
    const nova = etapas.find((et) => et.id === etapaId);
    if (!nova || etapaId === negocio.etapa_id) return;
    const anterior = negocio.etapa;
    // Otimista; o caminho de escrita e o mesmo do board (lib/negocios).
    setNegocio((prev) => ({
      ...prev,
      etapa_id: etapaId,
      etapa: nova,
      probabilidade: nova.probabilidade ?? prev.probabilidade,
      ganho: resultadoDaEtapa(nova),
    }));
    const r = await moverEtapa({
      negocioId: negocio.id,
      etapa: nova,
      nomeEtapaAnterior: anterior?.nome,
      probabilidadeAtual: negocio.probabilidade,
      usuarioId: usuarioAtual.id,
    });
    if (!r.ok) {
      setErro(`Não foi possível mover o negócio: ${r.erro}`);
      return;
    }
    void recarregar();
  };

  // Era confirm() seguido de window.prompt(): dois dialogos nativos em
  // sequencia, sem como voltar atras no meio e com o motivo da perda digitado
  // numa caixa de sistema. Agora e uma decisao so, dentro do app.
  const [encerrando, setEncerrando] = useState<boolean | null>(null);
  const [motivoPerda, setMotivoPerda] = useState<string>(MOTIVOS_DE_PERDA[0]);
  const [retomando, setRetomando] = useState(false);
  const [excluindoNegocio, setExcluindoNegocio] = useState(false);
  // "Na etapa há X dias": a última entrada do negócio na etapa atual.
  const [diasNaEtapa, setDiasNaEtapa] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    void createClient()
      .from("negocio_etapa_historico")
      .select("entrou_em")
      .eq("negocio_id", negocio.id)
      .order("entrou_em", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (!vivo) return;
        setDiasNaEtapa(
          data?.entrou_em
            ? Math.max(0, Math.floor((Date.now() - new Date(data.entrou_em).getTime()) / 86_400_000))
            : null,
        );
      });
    return () => {
      vivo = false;
    };
  }, [negocio.id, negocio.etapa_id]);

  const encerrarNegocio = async (ganho: boolean, motivo: string | null) => {
    const etapaAlvo = etapas.find((e) => resultadoDaEtapa(e) === ganho);
    if (!etapaAlvo) {
      setErro(`Não encontrei a etapa de ${ganho ? "ganho" : "perda"} no funil.`);
      return;
    }
    const r = await fecharNegocio({
      negocioId: negocio.id,
      etapaAlvo,
      ganho,
      motivo,
      usuarioId: usuarioAtual.id,
    });
    if (!r.ok) {
      setErro(`Não foi possível fechar o negócio: ${r.erro}`);
      return;
    }
    router.push(voltarPara);
    router.refresh();
  };

  // O board de onde este negócio veio — para onde voltar depois de fechar ou
  // de entregar. Um SDR que entrega um lead não pode cair no board do vendedor.
  const voltarPara = pipeline?.chave === "sdr" ? "/sdr" : "/";

  // Esc fecha a ficha e volta ao funil, como no Softeum CRM — mas so quando
  // nenhum dialogo esta aberto (o Esc de um modal e do modal) e o foco nao
  // esta num campo, onde Esc e desfazer, nao sair.
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest("input, textarea, select, [contenteditable='true']")) return;
      router.push(voltarPara);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [router, voltarPara]);

  // O outro lado do corredor: para quem este funil entrega, ou de quem ele
  // recebe. Os dois já vêm do servidor, então mover nos dois sentidos não
  // custa consulta nenhuma a mais.
  const outroFunil = entrega?.funil ?? devolucao?.funil ?? null;

  // Ganhei/Perdi só existem em funil que tenha etapa de fechamento. O funil do
  // SDR não tem etapa de ganho de propósito: entregar o lead não é vender.
  const podeFechar = {
    ganho: etapas.some((e) => resultadoDaEtapa(e) === true),
    perda: etapas.some((e) => resultadoDaEtapa(e) === false),
  };

  // Entrega MANUAL, com dono escolhido na hora. O caminho normal é
  // `entregarComReuniao`, disparado pelo agendamento; este continua existindo
  // para quando alguém precisa nomear quem assume, e para retomar uma entrega
  // que ficou pela metade.
  //
  // A descrição não fala mais em "reunião aceita": este caminho não confere
  // reunião nenhuma, e dizer que houve uma era mentira registrada no
  // histórico do negócio.
  const [agendando, setAgendando] = useState(false);
  // O documento aberto nas Acoes rapidas, e os ja gerados que entram como
  // anexo no e-mail.
  const [documentoAberto, setDocumentoAberto] = useState<{ tipo: TipoDocumento; assinatura?: boolean } | null>(null);
  const [anexosGerados, setAnexosGerados] = useState<Anexo[]>([]);
  // Contrato recem-criado: a aba Documentos abre direto o envio dele.
  const [contratoNovo, setContratoNovo] = useState<string | null>(null);
  /** A reunião aberta para correção, ou nada. Ver `aoEditarReuniao`. */
  const [editandoReuniao, setEditandoReuniao] = useState<AtividadeComUsuario | null>(null);
  const [entregando, setEntregando] = useState(false);
  const [destinatario, setDestinatario] = useState("");
  const [entregandoAgora, setEntregandoAgora] = useState(false);

  const entregarAoVendedor = async () => {
    if (!entrega) return;
    setEntregandoAgora(true);
    const dono = entrega.responsaveis.find((v) => v.id === destinatario);
    const r = await transferirDeFunil({
      negocioId: negocio.id,
      etapaDestino: entrega.etapa,
      responsavelId: destinatario || null,
      titulo: `Lead entregue ao funil ${entrega.funil.nome}`,
      descricao: dono
        ? `Entrega manual: passado de "${negocio.etapa?.nome ?? "—"}" para ${dono.nome}, em "${entrega.etapa.nome}".`
        : `Entrega manual: passado de "${negocio.etapa?.nome ?? "—"}" para o pool de "${entrega.etapa.nome}".`,
    });
    setEntregandoAgora(false);
    if (!r.ok) {
      setEntregando(false);
      setErro(`Não foi possível entregar o lead: ${r.erro}`);
      return;
    }
    router.push(voltarPara);
    router.refresh();
  };

  /**
   * A entrega ao vendedor disparada pelo AGENDAMENTO — o "o fluxo do SDR vai
   * até agendar o cliente no card do vendedor".
   *
   * A diferença para `entregarAoVendedor` abaixo não é cosmética: aqui o lead
   * cai no POOL do funil de destino, sem dono, porque quem assume é o próximo
   * vendedor livre; lá alguém escolhe uma pessoa. E aqui a descrição diz a
   * data da reunião porque, pela primeira vez, existe uma reunião de verdade
   * para citar — as duas descrições antigas diziam "Reunião agendada" sem
   * nunca terem conferido nada.
   */
  const entregarComReuniao = async ({
    quando,
    comMeet,
  }: {
    quando: string | null;
    comMeet: boolean;
  }): Promise<string | void> => {
    // A CADÊNCIA MORRE ANTES DA TRANSFERÊNCIA, e a ordem é deliberada.
    //
    // `processar_cadencias()` seleciona por `status = 'ativa'` e mais nada —
    // não há recorte de funil. Uma inscrição viva sobrevive à mudança de funil
    // e o cron continua mandando toque de prospecção em quem já tem hora
    // marcada. Encerrar primeiro significa que, se a transferência falhar, o
    // pior caso é um lead parado no funil do SDR sem cadência — e não um lead
    // no vendedor sendo prospectado.
    const fim = await encerrarCadenciaPorReuniao(negocio.id);
    if (!fim.ok) return `A reunião foi criada, mas não consegui encerrar a cadência: ${fim.erro}`;

    // Sem funil de destino não há o que entregar (é o caso do board de vendas,
    // onde `pipelines.pipeline_destino_id` é nulo). A cadência acima já parou,
    // que é o certo nos dois casos.
    if (!entrega) {
      void recarregar();
      return;
    }

    const r = await transferirDeFunil({
      negocioId: negocio.id,
      etapaDestino: entrega.etapa,
      responsavelId: null,
      titulo: `Entregue para ${entrega.funil.nome}`,
      descricao:
        `Reunião agendada para ${formatarDataHora(quando)}${comMeet ? ", com Meet" : ""}. ` +
        `A cadência de prospecção foi encerrada e o lead passou de ` +
        `"${negocio.etapa?.nome ?? "—"}" para "${entrega.etapa.nome}" em ` +
        `${entrega.funil.nome}, sem dono, para o próximo vendedor livre assumir.`,
    });
    if (!r.ok) return r.erro;

    // O negócio saiu do funil deste usuário: continuar nesta página daria 404
    // na próxima leitura, porque a RLS já não o alcança.
    router.push(voltarPara);
    router.refresh();
  };

  /**
   * Resposta do vendedor a "o cliente compareceu?".
   *
   * `compareceu = false` não é só um registro: o lead volta para a fila de
   * reagendamento do SDR, sem dono, porque quem reagenda é quem estiver livre.
   * O pool é do funil (RLS), então ele aparece para os SDRs e para mais
   * ninguém.
   */
  const responderComparecimento = async (
    atividadeId: string,
    compareceu: boolean,
  ): Promise<string | void> => {
    const { error } = await createClient()
      .from("atividades")
      .update({ compareceu, concluida: true })
      .eq("id", atividadeId);
    if (error) return error.message;

    if (compareceu || !devolucao) {
      void recarregar();
      return;
    }

    const r = await transferirDeFunil({
      negocioId: negocio.id,
      etapaDestino: devolucao.etapa,
      responsavelId: null,
      titulo: "No-show: devolvido para reagendamento",
      descricao: `O cliente não compareceu à reunião. Voltou para "${devolucao.etapa.nome}" em ${devolucao.funil.nome}, sem dono, para o próximo SDR livre reagendar.`,
    });
    if (!r.ok) return r.erro;

    // O negócio saiu do funil deste usuário: continuar nesta página daria 404
    // na próxima leitura, porque a RLS já não o alcança.
    router.push(voltarPara);
    router.refresh();
  };

  const comAtividadeHoje = temAtividadeHoje(negocio);
  const dias = diasSemContato(negocio);
  const proxima = proximaAtividade(negocio.atividades_pendentes);
  const proximaAtrasada = estaAtrasada(proxima?.data_agendada);
  const fechado = negocio.ganho !== null && negocio.ganho !== undefined;

  /**
   * O `titulo` do negócio quase sempre É o nome da empresa.
   *
   * Medido nos dez negócios mais recentes: NOVE têm os dois iguais, ou um
   * contido no outro — "Grupo ALAP" / "Grupo ALAP", "Sylvamo" / "Sylvamo do
   * Brasil Ltda.", "Irani Pape e Embalagem" / "Irani Papel e Embalagem". O
   * cabeçalho mostrava os dois em linhas seguidas, ou seja, escrevia a mesma
   * palavra duas vezes.
   *
   * A comparação normaliza acento, caixa, pontuação e os sufixos societários,
   * e depois pergunta se um contém o outro — é o que faz "Sylvamo" casar com
   * "Sylvamo do Brasil Ltda." sem casar com um título de verdade como
   * "Renovação anual 2027".
   */
  const tituloDiferenteDaEmpresa = (() => {
    const limpar = (t: string) =>
      t
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/\b(ltda|me|epp|eireli|s\/?a|sa|cia|comercio|industria)\b/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    const titulo = limpar(negocio.titulo || "");
    const empresa = limpar(negocio.contato?.empresa || negocio.contato?.nome || "");
    if (!titulo) return false;
    if (!empresa) return true;
    return !titulo.includes(empresa) && !empresa.includes(titulo);
  })();

  const empresa = negocio.contato?.empresa || negocio.contato?.nome || negocio.titulo;
  const etapasDaBarra = etapasParaEscolher(etapas, negocio.etapa_id);
  const indiceAtual = etapasDaBarra.findIndex((e) => e.id === negocio.etapa_id);
  const etapaAberta = resultadoDaEtapa(negocio.etapa) === null && negocio.etapa?.funcao !== "nutricao";
  const naoLidas = negocio.respostas_nao_lidas ?? 0;
  const emNutricao = negocio.etapa?.funcao === "nutricao";
  const etapaDeNutricao = etapas.find((e) => e.funcao === "nutricao");

  /**
   * O clique numa seta da barra de etapas.
   *
   * Ganho e perda NAO sao uma troca de etapa qualquer: passam pelo mesmo
   * dialogo dos botoes "Ganho"/"Perdido" (que grava o motivo e fecha o
   * negocio). No Softeum CRM era igual — a seta de "Perdido" pedia o motivo.
   */
  const escolherEtapa = (etapa: EtapaPipeline) => {
    if (etapa.id === negocio.etapa_id) return;
    const resultado = resultadoDaEtapa(etapa);
    if (resultado !== null) {
      setMotivoPerda(MOTIVOS_DE_PERDA[0]);
      setEncerrando(resultado);
      return;
    }
    void mudarEtapa(etapa.id);
  };

  return (
    // A FICHA DO NEGOCIO no fluxo do Softeum CRM: barra de cima com fechar e o
    // caminho, a barra de etapas em setas, o painel lateral com quem e o
    // cliente e como anda o negocio, e as abas de trabalho a direita.
    // No desktop cada coluna rola sozinha; abaixo de `lg` a pagina rola inteira.
    // Abre POR CIMA de tudo, como o overlay do Softeum CRM: cobre o menu, deixa
    // so a moldura marinho de 8px em volta e entra subindo. Fechar (X ou Esc)
    // volta ao funil. Os dialogos (z-50) continuam acima dela.
    <div className="fixed inset-0 z-40 bg-moldura lg:p-2">
    <div className="surge flex h-full flex-col overflow-y-auto bg-fundo lg:overflow-hidden lg:rounded-2xl">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-fio bg-superficie px-4 py-3 sm:px-5">
        <Link
          href={voltarPara}
          title="Fechar (Esc)"
          aria-label="Fechar e voltar ao funil"
          className="foco inline-flex items-center justify-center rounded-lg p-2 text-tinta-suave transition-colors duration-150 ease-out hover:bg-recuo hover:text-tinta pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        >
          <X className="h-4.5 w-4.5" />
        </Link>
        <nav aria-label="Caminho" className="flex min-w-0 items-center gap-1.5 text-rotulo text-tinta-suave">
          <Link href={voltarPara} className="foco shrink-0 rounded hover:text-acento">
            {pipeline?.nome || "Funil"}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="shrink-0">{negocio.etapa?.nome || "Sem etapa"}</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate font-semibold text-tinta">{empresa}</span>
        </nav>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {/* Agendar e a acao principal da ficha, como no Softeum: e o que
              move um negocio adiante. Agendar tambem entrega (ver aoAgendado). */}
          <Botao variante="primario" tamanho="sm" icone={CalendarPlus} onClick={() => setAgendando(true)}>
            Agendar reunião
          </Botao>
          {/* "Retomar depois" do Softeum: leva o lead para a etapa de nutricao,
              onde o painel lateral pede a data em que ele volta. */}
          {etapaDeNutricao && !emNutricao && (
            <Botao tamanho="sm" icone={RotateCcw} onClick={() => setRetomando(true)}>
              Retomar depois
            </Botao>
          )}
          {outroFunil && (
            <MoverDeFunil
              negocio={negocio}
              outroFunil={outroFunil}
              aoMover={() => {
                router.push(voltarPara);
                router.refresh();
              }}
            />
          )}
          {/* O SDR nao fecha venda: o que ele faz com um lead pronto e entregar. */}
          {entrega && (
            <Botao
              tamanho="sm"
              icone={ArrowRightLeft}
              onClick={() => {
                // Pre-seleciona quem era o dono ANTES de o lead ir para o SDR,
                // se essa pessoa ainda pode receber.
                const origem = negocio.vendedor_origem_id;
                setDestinatario(origem && entrega.responsaveis.some((v) => v.id === origem) ? origem : "");
                setEntregando(true);
              }}
            >
              Entregar ao vendedor
            </Botao>
          )}
          {podeFechar.ganho && (
            <button
              onClick={() => {
                setMotivoPerda(MOTIVOS_DE_PERDA[0]);
                setEncerrando(true);
              }}
              className="foco inline-flex items-center gap-1.5 rounded-lg bg-ok-solido px-2.5 py-1.5 text-rotulo font-semibold text-ok-tinta transition-[background-color,scale] duration-150 ease-out hover:bg-ok-solido-hover active:scale-98 pointer-coarse:min-h-11"
            >
              <Trophy className="h-3.5 w-3.5" aria-hidden /> Ganho
            </button>
          )}
          {podeFechar.perda && (
            <button
              onClick={() => {
                setMotivoPerda(MOTIVOS_DE_PERDA[0]);
                setEncerrando(false);
              }}
              className="foco inline-flex items-center gap-1.5 rounded-lg border border-fio bg-superficie px-2.5 py-1.5 text-rotulo font-semibold text-risco transition-[background-color,scale] duration-150 ease-out hover:bg-risco-fraco active:scale-98 pointer-coarse:min-h-11"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden /> {entrega ? "Descartar" : "Perdido"}
            </button>
          )}
          {usuarioAtual.role === "admin" && (
            <button
              type="button"
              onClick={() => setExcluindoNegocio(true)}
              title="Excluir negócio"
              aria-label="Excluir negócio"
              className="foco inline-flex items-center justify-center rounded-lg p-2 text-tinta-fraca transition-colors duration-150 ease-out hover:bg-risco-fraco hover:text-risco pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      </div>

      {/* A barra de etapas: o funil inteiro numa linha, cada etapa um botao.
          Substitui o <select> de etapa — mover continua a um clique, mas agora
          a pessoa ve onde o negocio esta e o que vem depois. */}
      <div className="border-b border-fio bg-superficie px-4 py-3 sm:px-5">
        <div className="flex gap-0.5 overflow-x-auto" role="group" aria-label="Etapas do funil">
          {etapasDaBarra.map((et, i) => {
            const atual = et.id === negocio.etapa_id;
            const resultado = resultadoDaEtapa(et);
            const feita = etapaAberta && indiceAtual >= 0 && i < indiceAtual;
            const cor = atual
              ? resultado === true
                ? "bg-ok-solido text-ok-tinta"
                : resultado === false
                  ? "bg-risco-solido text-risco-tinta"
                  : et.funcao === "nutricao"
                    ? "bg-info text-superficie"
                    : "bg-acento-solido text-acento-tinta"
              : feita
                ? "bg-acento-fraco text-acento hover:text-tinta"
                : "bg-recuo text-tinta-suave hover:text-tinta";
            return (
              <button
                key={et.id}
                type="button"
                onClick={() => escolherEtapa(et)}
                aria-current={atual ? "step" : undefined}
                title={et.nome}
                className={`seta-de-etapa foco min-w-24 flex-1 truncate px-3 py-2 text-rotulo font-semibold transition-[background-color,color] duration-150 ease-out pointer-coarse:min-h-11 ${cor}`}
              >
                {et.nome}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 lg:grid lg:min-h-0 lg:grid-cols-[330px_minmax(0,1fr)]">
        {/* ---------- painel lateral: quem e o cliente e como anda o negocio */}
        <aside className="border-b border-fio bg-superficie p-5 lg:overflow-y-auto lg:border-b-0 lg:border-r">
          <div className="mb-4 flex items-center gap-3">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-corpo-lg font-semibold text-white"
              style={{ background: negocio.etapa?.cor || "var(--cor-acento-solido)" }}
              aria-hidden
            >
              {iniciais(empresa || "?")}
            </div>
            <div className="min-w-0">
              <h1 className="text-titulo font-semibold text-tinta">{empresa}</h1>
              <p className="truncate text-rotulo text-tinta-suave">
                {tituloDiferenteDaEmpresa ? negocio.titulo : negocio.contato?.area || pipeline?.nome || "Cliente"}
              </p>
            </div>
          </div>

          {(fechado || (negocio.vendedor_origem_id && entrega)) && (
            <div className="mb-4 flex flex-wrap gap-2">
              {fechado && (
                <span
                  className={`rounded-full px-2.5 py-1 text-rotulo font-medium ${
                    negocio.ganho ? "bg-ok-fraco text-ok" : "bg-risco-fraco text-risco"
                  }`}
                >
                  {negocio.ganho ? "Ganho" : "Perdido"}
                </span>
              )}
              {/* Lead que ja falou com um vendedor e voltou: nao e frio. */}
              {negocio.vendedor_origem_id && entrega && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-info-fraco px-2.5 py-1 text-rotulo font-medium text-info"
                  title="Voltou da nutrição para o SDR reaquecer. Já teve contato com um vendedor."
                >
                  <RotateCcw className="h-3 w-3" aria-hidden /> Em reaquecimento
                </span>
              )}
            </div>
          )}

          <div className="mb-4 rounded-xl bg-ok-fraco px-3.5 py-3">
            <p className="text-rotulo text-tinta-suave">Valor mensal do negócio</p>
            {(negocio.valor ?? 0) > 0 ? (
              <p className="text-titulo font-semibold text-ok tabular">{formatarMoeda(negocio.valor)}</p>
            ) : (
              <p className="text-corpo-lg font-medium text-tinta-suave">A definir</p>
            )}
            <p className="text-rotulo text-tinta-suave tabular">{negocio.probabilidade ?? 0}% de chance</p>
          </div>

          <SecaoLateral titulo="Contato">
            <LinhaLateral icone={User}>
              {negocio.contato?.nome ? (
                <>
                  {negocio.contato.nome}
                  {negocio.contato.cargo ? <span className="text-tinta-suave"> · {negocio.contato.cargo}</span> : null}
                </>
              ) : (
                <span className="text-tinta-fraca">Sem contato</span>
              )}
            </LinhaLateral>
            <LinhaLateral icone={Mail} href={linkDeEmail(negocio.contato?.email)} titulo="Escrever para este e-mail">
              {negocio.contato?.email || <span className="text-tinta-fraca">Sem e-mail</span>}
            </LinhaLateral>
            <LinhaLateral
              icone={MessageCircle}
              href={linkDoWhatsapp(negocio.contato?.whatsapp || negocio.contato?.telefone)}
              titulo="Abrir conversa no WhatsApp"
              externo
              aoClicar={() => void registrarWhatsappAberto(negocio.id, usuarioAtual.id)}
            >
              {negocio.contato?.whatsapp || negocio.contato?.telefone || (
                <span className="text-tinta-fraca">Sem WhatsApp</span>
              )}
            </LinhaLateral>
            {negocio.contato?.telefone && negocio.contato.telefone !== negocio.contato?.whatsapp && (
              <LinhaLateral icone={Phone} href={linkDeTelefone(negocio.contato.telefone)} titulo="Ligar">
                {negocio.contato.telefone}
              </LinhaLateral>
            )}
          </SecaoLateral>

          <SecaoLateral titulo="Acompanhamento">
            <LinhaLateral rotulo="Etapa">
              <span
                className="inline-flex max-w-full items-center rounded-md px-2 py-0.5 text-rotulo font-semibold"
                style={{
                  background: `color-mix(in srgb, ${negocio.etapa?.cor || "var(--cor-acento)"} 14%, transparent)`,
                  color: negocio.etapa?.cor || "var(--cor-acento)",
                }}
              >
                <span className="truncate">{negocio.etapa?.nome || "—"}</span>
              </span>
            </LinhaLateral>
            {diasNaEtapa !== null && (
              <LinhaLateral rotulo="Na etapa há">
                {diasNaEtapa === 0 ? "hoje" : `${diasNaEtapa} ${diasNaEtapa === 1 ? "dia" : "dias"}`}
              </LinhaLateral>
            )}
            <LinhaLateral rotulo="Sem atividade">
              <span
                className={
                  comAtividadeHoje ? "text-ok" : dias === null || dias >= 7 ? "font-medium text-alerta" : undefined
                }
              >
                {comAtividadeHoje
                  ? "atividade hoje"
                  : dias === null
                    ? "nenhuma registrada"
                    : `${dias} ${dias === 1 ? "dia" : "dias"}`}
              </span>
            </LinhaLateral>
            <LinhaLateral rotulo="Próximo passo">
              {proxima ? (
                <button
                  type="button"
                  onClick={() => setAba("cadencia")}
                  className={`foco truncate text-left hover:underline ${proximaAtrasada ? "font-medium text-risco" : "text-acento"}`}
                  title={proxima.titulo || undefined}
                >
                  {proximaAtrasada ? "Atrasado: " : ""}
                  {formatarDataHora(proxima.data_agendada)} ({descreverPrazo(proxima.data_agendada)})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAba("cadencia")}
                  className="foco font-medium text-alerta hover:underline"
                >
                  Agendar
                </button>
              )}
            </LinhaLateral>
            {negocio.ultima_atividade_em && (
              <LinhaLateral rotulo="Último contato">{formatarDataHora(negocio.ultima_atividade_em)}</LinhaLateral>
            )}
            <div className="pt-2">
              <Campo rotulo="Responsável">
                {(p) => (
                  <Selecao
                    {...p}
                    value={negocio.responsavel_id || ""}
                    onChange={(e) => {
                      const resp = responsaveis.find((v) => v.id === e.target.value) || null;
                      atualizarNegocio({ responsavel_id: e.target.value || null, responsavel: resp });
                    }}
                  >
                    <option value="">Sem dono (pool)</option>
                    {responsaveis.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.nome}
                      </option>
                    ))}
                  </Selecao>
                )}
              </Campo>
            </div>
            {/* Nutricao: sem data o lead fica parado para sempre — por isso o
                campo avisa quando esta vazio. */}
            {emNutricao && (
              <div className="mt-3 rounded-xl bg-info-fraco p-3">
                <label htmlFor={idRetomada} className="text-rotulo font-medium text-info">
                  Voltar a procurar em
                </label>
                <input
                  id={idRetomada}
                  type="date"
                  value={negocio.retomar_em ? negocio.retomar_em.slice(0, 10) : ""}
                  onChange={(e) =>
                    atualizarNegocio({
                      retomar_em: e.target.value ? new Date(`${e.target.value}T09:00`).toISOString() : null,
                    })
                  }
                  className="foco mt-1 w-full rounded-xl border border-info/40 bg-superficie px-3 py-2 text-corpo font-medium"
                />
              </div>
            )}
          </SecaoLateral>

          <SecaoLateral titulo="Empresa">
            <LinhaLateral rotulo="CNPJ">
              {negocio.contato?.cnpj || <span className="font-medium text-alerta">Falta CNPJ</span>}
            </LinhaLateral>
            <LinhaLateral rotulo="Cidade">
              {[negocio.contato?.cidade, negocio.contato?.estado].filter(Boolean).join(" / ") || "—"}
            </LinhaLateral>
            <LinhaLateral rotulo="Origem">{rotuloDaOrigem(negocio.contato?.origem)}</LinhaLateral>
            <LinhaLateral rotulo="Criado em">{formatarDataHora(negocio.criado_em)}</LinhaLateral>
            <button
              type="button"
              onClick={() => setAba("geral")}
              className="foco mt-2 inline-flex items-center gap-1.5 rounded-lg py-1 text-rotulo font-semibold text-acento hover:underline"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden /> Editar dados
            </button>
          </SecaoLateral>
        </aside>

        {/* ---------- area de trabalho: abas */}
        <section className="flex min-w-0 flex-col lg:min-h-0">
          <div className="border-b border-fio bg-superficie px-4 sm:px-5">
            <Abas
              variante="sublinhado"
              abas={ABAS.map((t) =>
                t.chave === "cadencia"
                  ? { ...t, alerta: proximaAtrasada }
                  : t.chave === "email" && naoLidas > 0
                    ? { ...t, contagem: naoLidas }
                    : t,
              )}
              valor={aba}
              aoTrocar={setAba}
              idBase={idDasAbas}
            />
          </div>

          <div className="flex-1 space-y-5 p-4 sm:p-5 lg:overflow-y-auto">
            {erro && (
              <p className="rounded-lg bg-risco-fraco px-3 py-2 text-rotulo font-medium text-risco">{erro}</p>
            )}
            {/* As faixas do Softeum: o que aconteceu e pede atencao fica no topo
                da area de trabalho, com o botao que resolve ao lado. */}
            {naoLidas > 0 && aba !== "email" && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-ok-fraco px-4 py-2.5 text-corpo text-ok">
                <Mail className="h-4 w-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  <strong>{negocio.contato?.nome || "O cliente"} respondeu</strong>
                  {negocio.ultima_resposta_em ? ` (${formatarDataHora(negocio.ultima_resposta_em)})` : ""}
                </span>
                <Botao tamanho="sm" onClick={() => setAba("email")}>
                  Ver e-mail
                </Botao>
              </div>
            )}
            {emNutricao && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-info-fraco px-4 py-2.5 text-corpo text-info">
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  {negocio.retomar_em ? (
                    <>
                      Retomar contato em <strong>{formatarDataHora(negocio.retomar_em)}</strong>. Nessa data o lead
                      volta sozinho para o início do funil.
                    </>
                  ) : (
                    "Sem data de retomada: este lead fica parado aqui até alguém lembrar dele."
                  )}
                </span>
                <Botao tamanho="sm" onClick={() => setRetomando(true)}>
                  {negocio.retomar_em ? "Alterar data" : "Definir data"}
                </Botao>
              </div>
            )}

      {aba === "geral" && (
        <VisaoGeralTab
          negocio={negocio}
          /* As atividades já estavam carregadas aqui e iam só para a aba de
             Cadência. A "Visão Geral" não mostrava NADA do que aconteceu com o
             negócio — era um formulário de cadastro à esquerda e uma coluna
             dois terços vazia à direita. */
          atividades={atividades}
          onAtualizarContato={(campos) => {
            setNegocio((prev) => ({ ...prev, contato: { ...prev.contato!, ...campos } }));
            void recarregar();
          }}
        />
      )}
      {aba === "cadencia" && (
        <div className="space-y-5">
        <CadenciaTab
          aoEditarReuniao={setEditandoReuniao}
          aoResponderComparecimento={devolucao ? responderComparecimento : undefined}
          aoEntregarComReuniao={entrega ? entregarComReuniao : undefined}
          negocio={negocio}
          atividadesIniciais={atividades}
          usuarioAtual={usuarioAtual}
          onRegistrouAtividade={() => {
            setNegocio((prev) => ({ ...prev, ultima_atividade_em: new Date().toISOString() }));
            void recarregar();
          }}
        />
        {/* A antiga aba "Cadência": a fila de toques para aprovar/enviar e o
            registro da resposta. Fechada por padrão; abre sozinha quando a
            pessoa chega pelo "Enviar toque" da Prospecção. */}
        <details open={abrirCadencia} className="group rounded-2xl border border-fio bg-superficie shadow-cartao">
          <summary className="foco flex cursor-pointer list-none items-center gap-2 rounded-2xl px-5 py-4 text-corpo font-semibold text-tinta hover:bg-recuo">
            <Send className="h-4 w-4 text-acento" aria-hidden />
            Cadência de prospecção
            <span className="text-rotulo font-normal text-tinta-suave">toques, aprovação e resposta do lead</span>
            <ChevronDown className="ml-auto h-4 w-4 text-tinta-suave transition-transform duration-150 group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-5 border-t border-fio p-4">
            <MensagensTab negocio={negocio} usuarioAtual={usuarioAtual} />
            <RegistroDeResposta negocio={negocio} />
          </div>
        </details>
        </div>
      )}
      {aba === "proposta" && (
        <PropostaTab
          negocio={negocio}
          planos={planos}
          propostasIniciais={propostas}
          usuarioAtual={usuarioAtual}
          aoAbrirDocumento={(tipo, assinatura) => setDocumentoAberto({ tipo, assinatura })}
          abrirEnvioDe={contratoNovo}
        />
      )}
      {aba === "email" && (
        <EmailTab
          negocio={negocio}
          anexosNovos={anexosGerados}
          acoesRapidas={
            <section className="overflow-hidden rounded-2xl border border-fio bg-superficie shadow-cartao">
              <h3 className="border-b border-fio px-4 py-3 text-corpo font-semibold text-tinta">Ações rápidas</h3>
              <div className="flex flex-col gap-0.5 p-1.5">
                {/* Os documentos do Softeum Flow: cada um abre o formulario ja
                    preenchido; gerado, vira anexo deste e-mail. So o contrato
                    vai para assinatura. */}
                <AcaoRapida
                  icone={FileText}
                  tom="bg-alerta-fraco text-alerta"
                  titulo="Gerar proposta comercial"
                  apoio="Módulos, valores e condições deste cliente"
                  onClick={() => setDocumentoAberto({ tipo: "comercial" })}
                />
                <AcaoRapida
                  icone={FileText}
                  tom="bg-info-fraco text-info"
                  titulo="Gerar proposta técnica"
                  apoio="Softeum Pedidos, preparada para esta empresa"
                  onClick={() => setDocumentoAberto({ tipo: "tecnica" })}
                />
                <AcaoRapida
                  icone={Presentation}
                  tom="bg-acento-fraco text-acento"
                  titulo="Gerar apresentação"
                  apoio="Apresentação do Softeum Flow para anexar"
                  onClick={() => setDocumentoAberto({ tipo: "apresentacao" })}
                />
                <AcaoRapida
                  icone={ScrollText}
                  tom="bg-recuo text-tinta-suave"
                  titulo="Gerar contrato"
                  apoio="Contrato de licenciamento com os dados do cliente"
                  onClick={() => setDocumentoAberto({ tipo: "contrato" })}
                />
                <AcaoRapida
                  icone={CalendarPlus}
                  tom="bg-info-fraco text-info"
                  titulo="Agendar reunião"
                  apoio="Convite com Google Meet para o cliente"
                  onClick={() => setAgendando(true)}
                />
                <AcaoRapida
                  icone={FileSignature}
                  tom="bg-acento-fraco text-acento"
                  titulo="Enviar para assinatura"
                  apoio="Contrato com assinatura eletrônica"
                  onClick={() => setDocumentoAberto({ tipo: "contrato", assinatura: true })}
                />
                <AcaoRapida
                  icone={MessageCircle}
                  tom="bg-ok-fraco text-ok"
                  titulo="Conversar no WhatsApp"
                  apoio={negocio.contato?.whatsapp || negocio.contato?.telefone || "Cadastre o número do cliente"}
                  href={linkDoWhatsapp(negocio.contato?.whatsapp || negocio.contato?.telefone)}
                  onClick={() => setAba("geral")}
                  aoAbrirLink={() => void registrarWhatsappAberto(negocio.id, usuarioAtual.id)}
                />
              </div>
            </section>
          }
        />
      )}

      {/* A CADÊNCIA, com o ativar em primeiro lugar.
          `MensagensTab` em cima porque é ela que responde "e agora?": inscrever
          o lead, ver o plano com as datas, aprovar o e-mail da vez e mandar o
          toque de WhatsApp.

          Embaixo, só o registro da resposta. O fluxo de bolhas saiu junto com a
          aba de WhatsApp: sem a API da Meta ele era um histórico quase sempre
          vazio. O que sobrou é a única parte que MUDA alguma coisa — registrar
          a resposta para a cadência e acende o selo no Kanban —, e ela fica
          aqui, colada na fila de aprovação, porque separá-las era pedir para
          alguém aprovar o toque 4 de quem respondeu na tela do lado. */}

          </div>
        </section>
      </div>

      {documentoAberto && (
        <DocumentoModal
          tipo={documentoAberto.tipo}
          assinatura={documentoAberto.assinatura}
          negocio={negocio}
          usuario={usuarioAtual}
          planos={planos}
          propostas={propostas}
          aoFechar={() => setDocumentoAberto(null)}
          aoAnexar={(anexo) => {
            setAnexosGerados((atual) => [...atual, anexo]);
            setAba("email");
          }}
          aoGerado={() => void recarregar()}
          aoCriarContrato={(id) => {
            setDocumentoAberto(null);
            setContratoNovo(id);
            void recarregar();
            setAba("proposta");
          }}
        />
      )}

      {entrega && (
        <Modal
          aberto={entregando}
          aoFechar={() => setEntregando(false)}
          titulo="Entregar ao vendedor"
          rodape={
            <>
              <Botao variante="secundario" onClick={() => setEntregando(false)} disabled={entregandoAgora}>
                Cancelar
              </Botao>
              <Botao variante="primario" onClick={() => void entregarAoVendedor()} disabled={entregandoAgora}>
                {entregandoAgora ? "Entregando…" : "Entregar"}
              </Botao>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-corpo text-tinta-suave">
              <strong className="font-medium text-tinta">
                {negocio.contato?.empresa || negocio.contato?.nome || negocio.titulo}
              </strong>{" "}
              sai da prospecção e entra em <strong>{entrega.funil.nome}</strong>, na etapa{" "}
              <strong>{entrega.etapa.nome}</strong>. O histórico e a cadência vão junto.
            </p>
            <Campo
              rotulo="Quem assume"
              dica={
                negocio.vendedor_origem_id && destinatario === negocio.vendedor_origem_id
                  ? "Já vem escolhido: este lead veio da carteira dessa pessoa antes de entrar na prospecção."
                  : undefined
              }
            >
              {(props) => (
                <Selecao {...props} value={destinatario} onChange={(e) => setDestinatario(e.target.value)}>
                  <option value="">Deixar no pool (qualquer vendedor pega)</option>
                  {entrega.responsaveis.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.nome}
                    </option>
                  ))}
                </Selecao>
              )}
            </Campo>
          </div>
        </Modal>
      )}

      {retomando && (
        <RetomarDepois
          empresa={negocio.contato?.empresa || negocio.contato?.nome || negocio.titulo}
          dataInicial={negocio.retomar_em ? negocio.retomar_em.slice(0, 10) : null}
          aoFechar={() => setRetomando(false)}
          aoConfirmar={async (quando, motivo) => {
            if (!emNutricao && etapaDeNutricao) await mudarEtapa(etapaDeNutricao.id);
            const r = await marcarRetomada({ negocioId: negocio.id, quando, motivo, usuarioId: usuarioAtual.id });
            if (!r.ok) return `Não foi possível guardar a data: ${r.erro}`;
            setNegocio((prev) => ({ ...prev, retomar_em: r.retomarEm }));
            setRetomando(false);
            void recarregar();
          }}
        />
      )}

      <Confirmar
        aberto={excluindoNegocio}
        titulo="Excluir negócio?"
        descricao={
          <>
            <strong className="font-medium text-tinta">{negocio.contato?.empresa || negocio.titulo}</strong> e todo o
            histórico dele (atividades, e-mails e propostas) serão apagados. Isso não pode ser desfeito.
          </>
        }
        rotuloConfirmar="Excluir"
        aoFechar={() => setExcluindoNegocio(false)}
        aoConfirmar={async () => {
          const { error } = await createClient().from("negocios").delete().eq("id", negocio.id);
          if (error) return `Não foi possível excluir: ${error.message}`;
          router.push(voltarPara);
          router.refresh();
        }}
      />

      <Modal
        aberto={encerrando !== null}
        aoFechar={() => setEncerrando(null)}
        titulo={encerrando ? "Marcar como ganho" : "Marcar como perdido"}
        rodape={
          <>
            <Botao variante="sutil" onClick={() => setEncerrando(null)}>
              Cancelar
            </Botao>
            <Botao
              variante={encerrando ? "primario" : "perigo"}
              onClick={() => {
                const ganho = encerrando === true;
                setEncerrando(null);
                void encerrarNegocio(ganho, ganho ? null : motivoPerda.trim() || null);
              }}
            >
              {encerrando ? "Marcar como ganho" : "Marcar como perdido"}
            </Botao>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-corpo text-tinta-suave">
            <strong className="font-medium text-tinta">
              {negocio.contato?.empresa || negocio.contato?.nome}
            </strong>{" "}
            sai do funil e passa a contar nas métricas de conversão.
          </p>
          {encerrando === false && <MotivoDaPerda aoMudar={setMotivoPerda} />}
        </div>
      </Modal>

      {/* A reunião nasce inteira daqui: atividade no CRM e convite com Meet na
          mesma chamada. `recarregar` traz a atividade nova para a aba Cadência
          sem recarregar a página; o aviso só aparece quando o convite falhou e
          a reunião ficou só no CRM — caso em que a própria aba Cadência tem o
          botão de retomada. */}
      {agendando && (
        <AgendarReuniao
          aoFechar={() => setAgendando(false)}
          vendedor={vendedor}
          negocios={[
            {
              id: negocio.id,
              titulo: negocio.titulo,
              contato: negocio.contato
                ? {
                    nome: negocio.contato.nome,
                    empresa: negocio.contato.empresa,
                    email: negocio.contato.email,
                  }
                : null,
            },
          ]}
          aoAgendado={(r) => {
            if (r.aviso) setErro(r.aviso);
            // ─────────────────────────────────────────────────────────────
            // AGENDAR É ENTREGAR, TAMBÉM POR AQUI.
            //
            // Havia dois caminhos para marcar a mesma reunião e eles faziam
            // coisas diferentes: "Agendar e entregar ao vendedor", na aba
            // Cadência, encerrava a prospecção e passava o lead adiante; este
            // botão do cabeçalho só criava a reunião e deixava o card onde
            // estava, com a cadência viva. Mesmo ato, dois resultados — e o do
            // cabeçalho é o que está sempre à vista.
            //
            // `entregarComReuniao` é a MESMA função dos dois lados: encerra a
            // cadência, cancela os toques na fila e entrega em "Demonstração
            // Agendada". Reescrever a lógica aqui é o erro que este projeto já
            // pagou com `moverEtapa`.
            //
            // `comMeet` sai do link REAL, e não da caixa marcada no modal: a
            // criação do convite pode falhar e deixar a reunião só no CRM (é o
            // que `r.aviso` acima conta), e aí a descrição no histórico não
            // pode afirmar que houve Meet.
            //
            // Só na criação. O modal de edição, logo abaixo, continua sem isto:
            // corrigir a hora de uma reunião não é agendar de novo, e re-entregar
            // um lead que já está no vendedor lançaria uma segunda "Entregue
            // para Vendas" no histórico.
            void (async () => {
              const problema = await entregarComReuniao({
                quando: r.atividade.data_agendada,
                comMeet: !!(r.evento?.meetLink ?? r.atividade.google_meet_link),
              });
              if (problema) setErro(problema);
              else void recarregar();
            })();
          }}
        />
      )}

      {/* O MESMO modal, em modo de edição. Montado só quando há reunião aberta,
          pela mesma razão do de cima: cada abertura começa com o estado da
          reunião certa, sem um efeito copiando campo por campo. */}
      {editandoReuniao && (
        <AgendarReuniao
          aoFechar={() => setEditandoReuniao(null)}
          vendedor={vendedor}
          negocios={[
            {
              id: negocio.id,
              titulo: negocio.titulo,
              contato: negocio.contato
                ? {
                    nome: negocio.contato.nome,
                    empresa: negocio.contato.empresa,
                    email: negocio.contato.email,
                  }
                : null,
            },
          ]}
          edicao={{
            atividadeId: editandoReuniao.id,
            titulo: editandoReuniao.titulo,
            descricao: editandoReuniao.descricao ?? "",
            quando: editandoReuniao.data_agendada ?? new Date().toISOString(),
            temConvite: !!editandoReuniao.google_evento_id,
          }}
          aoAgendado={(r) => {
            if (r.aviso) setErro(r.aviso);
            void recarregar();
          }}
        />
      )}
    </div>
    </div>
  );
}

/** Uma secao do painel lateral (Contato, Acompanhamento, Empresa). */
function SecaoLateral({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-fio py-3.5">
      <h2 className="mb-2 text-rotulo font-semibold text-tinta-suave">{titulo}</h2>
      <div className="space-y-0.5">{children}</div>
    </section>
  );
}

/**
 * Uma linha do painel lateral: icone OU rotulo, e o valor. Com `href`, a
 * linha inteira vira o link (escrever, chamar no WhatsApp, ligar) — o dado
 * do contato e uma acao, nao texto para copiar.
 */
function LinhaLateral({
  icone: Icone,
  rotulo,
  href,
  titulo,
  externo = false,
  aoClicar,
  children,
}: {
  icone?: typeof Mail;
  rotulo?: string;
  href?: string | null;
  titulo?: string;
  externo?: boolean;
  aoClicar?: () => void;
  children: React.ReactNode;
}) {
  const conteudo = (
    <>
      {Icone ? <Icone className="h-4 w-4 shrink-0 text-tinta-fraca" aria-hidden /> : null}
      {rotulo ? <span className="w-28 shrink-0 text-rotulo text-tinta-suave">{rotulo}</span> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </>
  );
  const classe = "flex min-w-0 items-center gap-2.5 py-1 text-corpo text-tinta";
  if (href) {
    return (
      <a
        href={href}
        title={titulo}
        onClick={aoClicar}
        {...(externo ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        className={`foco ${classe} rounded-lg hover:text-acento`}
      >
        {conteudo}
      </a>
    );
  }
  return <div className={classe}>{conteudo}</div>;
}

/**
 * Um item de "Acoes rapidas" (aba E-mail e proposta), no desenho do Softeum:
 * icone num quadrado tingido, titulo e uma linha de apoio. Com `href` abre o
 * link (WhatsApp); sem link, executa `onClick`.
 */
function AcaoRapida({
  icone: Icone,
  tom,
  titulo,
  apoio,
  href,
  onClick,
  aoAbrirLink,
}: {
  icone: typeof Mail;
  tom: string;
  titulo: string;
  apoio: string;
  href?: string | null;
  onClick: () => void;
  aoAbrirLink?: () => void;
}) {
  const conteudo = (
    <>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tom}`}>
        <Icone className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-corpo font-semibold text-tinta">{titulo}</span>
        <span className="block text-rotulo text-tinta-suave">{apoio}</span>
      </span>
    </>
  );
  const classe =
    "foco flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors duration-150 ease-out hover:bg-recuo";
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" onClick={aoAbrirLink} className={classe}>
        {conteudo}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={classe}>
      {conteudo}
    </button>
  );
}
