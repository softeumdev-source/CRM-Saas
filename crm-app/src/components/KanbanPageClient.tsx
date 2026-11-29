"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Plus, Search, X, Maximize2, Minimize2, Columns3, List, ListFilter, CheckCircle2 } from "lucide-react";
import { useEstadoDaProp } from "@/lib/estadoDaProp";
import { createClient } from "@/lib/supabase/client";
import { useSincronizacao } from "@/lib/supabase/realtime";
import { KanbanBoard } from "@/components/KanbanBoard";
import { Vazio } from "@/components/ui/Cartao";
import { Botao, Modal } from "@/components/ui";
import { RetomarDepois } from "@/components/negocio/RetomarDepois";
import { MotivoDaPerda } from "@/components/negocio/MotivoDaPerda";
import { NewLeadModal } from "@/components/NewLeadModal";
import { fecharNegocio, marcarRetomada, moverEtapa } from "@/lib/negocios";
import { etapasParaEscolher, recorteDeFunil, type Pipeline } from "@/lib/pipelines";
import {
  CARDS_POR_ETAPA,
  COLUNAS_DE_CADENCIA,
  ESTADOS_SEM_COLUNA,
  LIMITE_DA_BUSCA,
  MINIMO_PARA_BUSCAR,
  buscarAprovacoesDoBoard,
  buscarCadenciaDoBoard,
  buscarNegociosDoBoard,
  buscarNegociosPorCadencia,
  buscarNegociosPorTermo,
  contarPorCadencia,
  contarPorEtapa,
  estadoDeCadencia,
  mapaDeAprovacoes,
  mapaDeCadencias,
  mapaDeTotaisPorCadencia,
  temPendencia,
  unirFatias,
  type EstadoCadencia,
  type ResumoCadencia,
  type CotaDeEmail,
  type ResumoDeAprovacao,
} from "@/lib/board";
import type { ColunaDoBoard } from "@/components/KanbanBoard";
import type { EtapaPipeline, NegocioComRelacoes, Usuario } from "@/lib/types";
import { MOTIVOS_DE_PERDA, formatarMoeda, negocioEstaFechado, resultadoDaEtapa } from "@/lib/types";
import { diasSemContato, estaAtrasada, ordenarPorCadencia, proximaAtividade, temAtividadeHoje } from "@/lib/atividades";

type Foco = "todos" | "respondeu" | "aprovacao" | "atencao" | "atrasados" | "sem_agenda";

/**
 * A ordem é por urgência, e os dois primeiros filtros são os que têm alguém do
 * outro lado: "Responderam" é o cliente esperando NOSSA resposta, "Precisa
 * aprovação" é a mensagem já escrita esperando UM CLIQUE. Os três seguintes
 * falam do que nós deixamos de fazer, que é menos urgente e menos concreto.
 *
 * "Precisa aprovação" vale nos DOIS boards, e não só no do SDR: um lead
 * entregue ao vendedor pode chegar com toque ainda na fila, o card já mostra a
 * borda âmbar lá, e esconder o chip deixaria o vendedor vendo o aviso sem meio
 * de filtrar por ele.
 */
/** Preferência de tela cheia, uma para os dois boards. */
const CHAVE_MAXIMIZADO = "crm:kanban-maximizado";

/**
 * A preferência de tela cheia vive FORA do React, e é lida por
 * `useSyncExternalStore`. Isso não é preciosismo — é o conserto de um defeito
 * que eu escrevi e o lint pegou.
 *
 * A primeira versão nascia `false` e um `useEffect` chamava `setMaximizado`
 * depois de ler o `localStorage`. Funciona, e é errado por dois motivos: rende
 * um render inteiro com o board pequeno antes de crescer (o "pulo" ao abrir a
 * página), e é `setState` síncrono dentro de efeito, que encadeia renders. O
 * projeto já documenta essa doutrina em `AgendarReuniao.tsx`, no comentário do
 * `convite`, e eu a violei.
 *
 * Ler direto no `useState` também não serve: o servidor renderiza `false` e o
 * cliente renderizaria `true`, e o React descarta a árvore com erro de
 * hidratação — o mesmo bug de outra cor.
 *
 * `useSyncExternalStore` é a única forma que o React oferece de ter as duas
 * coisas: um retrato para o SERVIDOR (`false`) e outro para o CLIENTE (o que
 * está guardado), sem mismatch e sem efeito.
 *
 * O valor fica em cache no módulo porque `getSnapshot` é chamado a cada render:
 * sem ele, seria uma leitura de `localStorage` — I/O síncrona — por render.
 */
let maximizadoEmCache: boolean | null = null;
const ouvintesDoMaximizado = new Set<() => void>();

function lerMaximizado(): boolean {
  if (maximizadoEmCache === null) {
    try {
      maximizadoEmCache = localStorage.getItem(CHAVE_MAXIMIZADO) === "1";
    } catch {
      // Janela anônima ou site data bloqueado: a preferência não é essencial.
      maximizadoEmCache = false;
    }
  }
  return maximizadoEmCache;
}

function definirMaximizado(valor: boolean): void {
  maximizadoEmCache = valor;
  try {
    localStorage.setItem(CHAVE_MAXIMIZADO, valor ? "1" : "0");
  } catch {
    /* idem: a tela obedece mesmo sem conseguir guardar */
  }
  for (const avisar of ouvintesDoMaximizado) avisar();
}

function assinarMaximizado(avisar: () => void): () => void {
  ouvintesDoMaximizado.add(avisar);
  return () => {
    ouvintesDoMaximizado.delete(avisar);
  };
}

const FOCOS: { chave: Foco; label: string }[] = [
  { chave: "todos", label: "Todos" },
  { chave: "respondeu", label: "Responderam" },
  { chave: "aprovacao", label: "Precisa aprovação" },
  { chave: "atencao", label: "Sem atividade hoje" },
  { chave: "atrasados", label: "Atrasados" },
  { chave: "sem_agenda", label: "Sem próximo passo" },
];

export function KanbanPageClient({
  pipeline,
  etapas,
  negocios: negociosIniciais,
  totaisPorEtapa,
  porEtapa: porEtapaInicial,
  responsaveis,
  usuarioAtual,
  cadencias: cadenciasIniciais,
  aprovacoes: aprovacoesIniciais,
  etapaCadenciaId,
  totaisPorCadencia: totaisPorCadenciaIniciais,
  cotaDeEmail,
}: {
  /** O funil desta tela. É ele que decide o recorte, o título e as métricas. */
  pipeline: Pipeline | null;
  etapas: EtapaPipeline[];
  negocios: NegocioComRelacoes[];
  totaisPorEtapa: Record<string, number>;
  porEtapa: number;
  /** Quem pode ser dono de um card deste funil (`pipelines.role_operador`). */
  responsaveis: Usuario[];
  usuarioAtual: Usuario;
  /** Andamento da cadência por negócio. Vazio fora do board do SDR. */
  cadencias: Record<string, ResumoCadencia>;
  aprovacoes: Record<string, ResumoDeAprovacao>;
  /** A etapa cuja coluna vira as quatro de cadência. `null` no board do vendedor. */
  etapaCadenciaId: string | null;
  totaisPorCadencia: Record<EstadoCadencia, number>;
  /** A cota de e-mail do dia. `null` no board do vendedor, que não a mostra. */
  cotaDeEmail: CotaDeEmail | null;
}) {
  const pipelineId = pipeline?.id ?? null;
  // O SDR nao vende: o que ele entrega e reuniao, nao receita. Por isso o
  // cartao de valor do funil da lugar a contagem de leads no board dele.
  const ehSdr = pipeline?.chave === "sdr";

  const [negocios, setNegocios] = useEstadoDaProp(negociosIniciais);
  const [totais, setTotais] = useEstadoDaProp(totaisPorEtapa);
  const [cadencias, setCadencias] = useEstadoDaProp(cadenciasIniciais);
  const [aprovacoes, setAprovacoes] = useEstadoDaProp(aprovacoesIniciais);
  const [totaisCadencia, setTotaisCadencia] = useEstadoDaProp(totaisPorCadenciaIniciais);
  // Quantos cards por coluna estão carregados. Sobe quando o usuário pede mais;
  // o board inteiro recarrega com o teto novo, numa consulta só.
  const [porEtapa, setPorEtapa] = useState(porEtapaInicial);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [modalAberto, setModalAberto] = useState(false);
  const [etapaNovoNegocio, setEtapaNovoNegocio] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  /**
   * A última resposta do banco, CARIMBADA COM O TERMO que a produziu.
   *
   * O termo junto não é enfeite: é ele que faz "estou buscando" e "o board está
   * paginado" serem DERIVADOS em vez de mais dois estados para manter em dia.
   * A primeira versão disto guardava `achados` e `buscando` como estado e os
   * zerava dentro do efeito — o ESLint recusou, com razão: limpar estado no
   * corpo de um efeito é uma renderização em cascata para calcular algo que já
   * dava para ler do que existe.
   *
   * Nulo e vazio dizem coisas opostas e por isso não podem ser o mesmo valor:
   * `null` é "o board está mostrando a fatia paginada", `[]` é "o banco
   * procurou e não achou ninguém". Com um array vazio para os dois, o board
   * ficaria em branco ao apagar a busca.
   */
  const [resultadoDaBusca, setResultadoDaBusca] = useState<{
    termo: string;
    itens: NegocioComRelacoes[];
  } | null>(null);

  const termoBusca = busca.trim();
  const buscaAtiva = termoBusca.length >= MINIMO_PARA_BUSCAR;
  /**
   * O resultado ANTERIOR fica na tela enquanto o novo não chega. É de propósito:
   * limpar a cada tecla faria o board piscar vazio entre "Silv" e "Silva", que
   * lê como resultado — e resultado errado.
   */
  const todosOsAchados = buscaAtiva ? (resultadoDaBusca?.itens ?? null) : null;
  /**
   * A BUSCA VARRE OS DOIS FUNIS, MAS O BOARD SÓ DESENHA O DELE.
   *
   * O DEFEITO QUE ISTO FECHA, relatado com nome e sobrenome: procurar
   * `daniel@lddistribuidora.com` no Pipeline Kanban não achava nada. O lead
   * existe, está em Prospecção, e quem procurava era admin — não era permissão,
   * era recorte. A busca ia ao banco já limitada ao funil desta tela, e a tela
   * então dizia "A busca percorreu todo o funil", que a pessoa lê, com toda
   * razão, como "esse lead não existe".
   *
   * Agora a consulta vai SEM funil e o recorte acontece aqui: o que é deste
   * funil vira card, o que não é vira um aviso com link. O board continua
   * desenhando só as colunas que ele tem — mas para de afirmar que não existe
   * o que ele apenas não sabe mostrar.
   *
   * Uma consulta só, e não duas: o mesmo resultado serve para as duas metades.
   */
  const achados = todosOsAchados
    ? todosOsAchados.filter((n) => n.pipeline_id === pipelineId)
    : null;
  const foraDoFunil = todosOsAchados
    ? todosOsAchados.filter((n) => n.pipeline_id !== pipelineId)
    : [];
  /** Guardado à parte por causa do `noUncheckedIndexedAccess`. */
  const primeiroForaDoFunil = foraDoFunil[0];
  const buscando = buscaAtiva && resultadoDaBusca?.termo !== termoBusca;
  const [foco, setFoco] = useState<Foco>("todos");
  // "Sem atividade há N dias ou mais" (Softeum CRM). Só negócios em aberto.
  const [parado, setParado] = useState<number | null>(null);
  /**
   * O board ocupando a janela inteira.
   *
   * A CONTA QUE ORIGINOU ISTO: entre o topo da tela e o primeiro card havia
   * ~325px de cabeçalho — Navbar (60), título e subtítulo (60), os quatro
   * cartões de resumo (110), a fileira de filtros (56) e os respiros. Numa tela
   * de 900px sobravam ~575 para o board; num notebook de 768, ~440. Com card de
   * ~150px, isso é menos de três cards por coluna antes de rolar.
   *
   * MEDIDO depois: a lista de cards vai de 471px para 643px em 1280x900 (+37%),
   * e de 339px para 511px num notebook de 1366x768 (+51%).
   *
   * O retrato do servidor é `false` de propósito — ver a loja no topo do
   * arquivo.
   */
  const maximizado = useSyncExternalStore(assinarMaximizado, lerMaximizado, () => false);
  // O RLS já limita o vendedor aos seus negócios + os do pool (sem dono);
  // filtrar por responsável aqui esconderia justamente os leads do pool.
  const [responsavel, setResponsavel] = useState<string>("todos");
  const [erro, setErro] = useState<string | null>(null);
  // A entrega tira o card DESTE board. Sem uma palavra o card simplesmente
  // some da tela e parece que o arrasto deu errado.
  const [aviso, setAviso] = useState<string | null>(null);

  // A cadência entra AQUI também, e não só na carga do servidor: sem isto o
  // trilho do card congelaria no primeiro render e passaria a mentir a cada
  // tick de realtime — que é frequente, porque todo passo enviado toca
  // `negocios`.
  const recarregar = useCallback(async () => {
    const supabase = createClient();
    const [
      { data },
      { data: novosTotais },
      inscricoes,
      pendentes,
      porCadencia,
      totaisCadenciaNovos,
    ] = await Promise.all([
      buscarNegociosDoBoard(supabase, pipelineId, porEtapa),
      contarPorEtapa(supabase, pipelineId),
      ehSdr ? buscarCadenciaDoBoard(supabase) : Promise.resolve({ data: null }),
      // Nos dois boards — e agora o aviso do card aparece e some NA HORA,
      // porque a notícia chega por `negocios`, que este canal já assina.
      //
      // Isto NÃO era verdade até hoje, e a correção não está aqui: está no
      // gatilho `trg_mensagens_fila_mudou`, que toca `negocios.atualizado_em`
      // quando uma mensagem entra ou sai de 'aguardando_aprovacao'. Sem ele o
      // aviso só sumia na recarga de segurança de 45s, e o aviso de um toque
      // NOVO — gerado pela cadência de 5 em 5 minutos — demorava o mesmo tanto
      // para acender.
      //
      // Assinar `mensagens` aqui teria sido uma linha, e foi o primeiro caminho
      // que eu tentei. Mas `mensagens` não tem recorte de funil: o board do SDR
      // passaria a recarregar a cada tique do funil de Vendas. O gatilho reusa
      // o canal que JÁ é recortado — e é o mesmo desenho que
      // `mensagens_sinalizar_resposta` usa desde sempre para o selo azul de
      // "o cliente respondeu".
      buscarAprovacoesDoBoard(supabase),
      // As colunas de cadência recarregam no MESMO tique dos outros dados. Sem
      // isto elas congelariam no primeiro render: o toque que a cadência gera
      // de 5 em 5 minutos move um card de "aguardando data" para "toque
      // pronto", e é `negocios` que traz essa notícia pelo Realtime.
      etapaCadenciaId
        ? buscarNegociosPorCadencia(supabase, pipelineId, etapaCadenciaId, porEtapa)
        : Promise.resolve({ data: null }),
      etapaCadenciaId
        ? contarPorCadencia(supabase, pipelineId, etapaCadenciaId)
        : Promise.resolve({ data: null }),
    ]);
    if (data) {
      setNegocios(
        unirFatias(
          data as unknown as NegocioComRelacoes[],
          porCadencia.data as unknown as NegocioComRelacoes[] | null,
          etapaCadenciaId,
        ),
      );
    }
    if (novosTotais) {
      setTotais(Object.fromEntries(novosTotais.map((t) => [t.etapa_id, Number(t.total)])));
    }
    if (ehSdr) setCadencias(mapaDeCadencias(inscricoes.data));
    setAprovacoes(mapaDeAprovacoes(pendentes.data));
    if (totaisCadenciaNovos.data) {
      setTotaisCadencia(
        mapaDeTotaisPorCadencia(totaisCadenciaNovos.data as { estado: string; total: number }[]),
      );
    }
  }, [
    pipelineId,
    porEtapa,
    ehSdr,
    etapaCadenciaId,
    setNegocios,
    setTotais,
    setCadencias,
    setAprovacoes,
    setTotaisCadencia,
  ]);

  // Busca com o teto novo ANTES de mexer no estado: assim o board nunca fica
  // um render com o teto alto e os cards antigos.
  const carregarMais = useCallback(async () => {
    const novo = porEtapa + CARDS_POR_ETAPA;
    setCarregandoMais(true);
    const supabase = createClient();
    // O teto novo vale para as DUAS fatias. Subir só a das etapas deixaria as
    // colunas de cadência presas no teto antigo, e o "ver mais" delas não faria
    // nada — o botão pediria mais e a coluna continuaria igual.
    const [{ data, error }, porCadencia] = await Promise.all([
      buscarNegociosDoBoard(supabase, pipelineId, novo),
      etapaCadenciaId
        ? buscarNegociosPorCadencia(supabase, pipelineId, etapaCadenciaId, novo)
        : Promise.resolve({ data: null, error: null }),
    ]);
    setCarregandoMais(false);
    if (error) {
      setErro(`Não foi possível carregar mais cards: ${error.message}`);
      return;
    }
    setNegocios(
      unirFatias(
        (data as unknown as NegocioComRelacoes[]) || [],
        porCadencia.data as unknown as NegocioComRelacoes[] | null,
        etapaCadenciaId,
      ),
    );
    setPorEtapa(novo);
  }, [porEtapa, pipelineId, etapaCadenciaId, setNegocios]);

  /**
   * A BUSCA DO BOARD PASSA A IR AO BANCO.
   *
   * Era `Array.filter` sobre `negocios` — isto é, sobre os 50 cards por coluna
   * que a fatia trouxe, de uma etapa com 216 leads. Procurar alguém que não
   * estava na fatia devolvia "Nada com esses filtros", que é uma resposta
   * ERRADA: o lead existe, só não tinha vindo. O board dizia "não achei" quando
   * a verdade era "não procurei ali".
   *
   * Os 300ms separam "digitou" de "está digitando". Sem eles, "Silva" seriam
   * cinco consultas — e, pior, a resposta de "Sil" poderia chegar DEPOIS da de
   * "Silva" e repintar a tela com o resultado errado. O `cancelado` fecha essa
   * corrida: a resposta de uma busca que já não é a atual é descartada.
   */
  useEffect(() => {
    if (!buscaAtiva) return;
    // Já é a resposta deste termo: não repete a consulta ao voltar de um
    // render qualquer.
    if (resultadoDaBusca?.termo === termoBusca) return;
    let cancelado = false;
    const relogio = setTimeout(async () => {
      // Sem funil: ver o comentário de `foraDoFunil`. O recorte é feito no
      // cliente porque o resultado tem dois destinos diferentes na mesma tela.
      const { data, error } = await buscarNegociosPorTermo(createClient(), termoBusca, null);
      if (cancelado) return;
      if (error) {
        setErro(`Não foi possível buscar: ${error.message}`);
        return;
      }
      setResultadoDaBusca({
        termo: termoBusca,
        itens: (data as unknown as NegocioComRelacoes[]) || [],
      });
    }, 300);
    return () => {
      cancelado = true;
      clearTimeout(relogio);
    };
  }, [buscaAtiva, termoBusca, resultadoDaBusca]);

  // Duas coisas nesta assinatura:
  //
  // 1. O filtro por funil chega até o Realtime — sem ele, mexer num negócio do
  //    SDR faria este board recarregar inteiro à toa. Funciona porque
  //    `negocios` está com `replica identity full`: sem isso o Postgres não
  //    manda a coluna nos eventos de UPDATE/DELETE e o board pararia de
  //    atualizar ao arrastar card.
  // 2. `atividades` NÃO é assinada. Toda mudança de atividade que este board
  //    mostra já toca `negocios` pelo gatilho `atividades_tocar_negocio`
  //    (criar, concluir, reagendar e excluir), então assinar as duas fazia
  //    cada atividade recarregar o board duas vezes — e a assinatura de
  //    `atividades` não tem filtro de funil, o que anularia o item 1.
  useSincronizacao(recarregar, {
    canal: "pipeline",
    tabelas: [
      { tabela: "negocios", filtro: `pipeline_id=eq.${recorteDeFunil(pipelineId)}` },
      { tabela: "contatos" },
    ],
  });

  // Soltar em "Retomar contato" pergunta QUANDO (como no Softeum CRM): sem
  // data, o lead ficaria parado na coluna para sempre.
  const [retomandoCard, setRetomandoCard] = useState<{ negocioId: string; etapaId: string } | null>(null);

  const moverNegocio = useCallback(
    async (negocioId: string, etapaId: string, jaPerguntou = false) => {
      const atual = negocios.find((n) => n.id === negocioId);
      if (!atual || atual.etapa_id === etapaId) return;
      const etapa = etapas.find((et) => et.id === etapaId);
      if (etapa?.funcao === "nutricao" && !jaPerguntou) {
        setRetomandoCard({ negocioId, etapaId });
        return;
      }
      const anterior = negocios;
      const agora = new Date().toISOString();
      // Arrastar para "Fechado (Ganho)"/"Perdido" fecha o negócio; arrastar de
      // volta para o funil o reabre. Sem isso as métricas ficavam sem fechado_em.
      const ganho = resultadoDaEtapa(etapa);

      // Otimista: a coluna, a probabilidade e a bolinha verde mudam na hora.
      setNegocios((prev) =>
        prev.map((n) =>
          n.id === negocioId
            ? {
                ...n,
                etapa_id: etapaId,
                etapa: etapa ?? n.etapa,
                probabilidade: etapa?.probabilidade ?? n.probabilidade,
                ganho,
                ultima_atividade_em: agora,
              }
            : n,
        ),
      );
      setErro(null);
      setAviso(null);

      if (!etapa) return;
      const r = await moverEtapa({
        negocioId,
        etapa,
        nomeEtapaAnterior: atual.etapa?.nome,
        probabilidadeAtual: atual.probabilidade,
        usuarioId: usuarioAtual.id,
        sufixoDescricao: " no pipeline",
      });

      if (!r.ok) {
        setNegocios(anterior);
        setErro(`Não foi possível mover o negócio: ${r.erro}`);
        return;
      }
      if (etapa.funcao === "entrega") {
        setAviso(`Lead entregue: o card saiu deste board e está com o time do outro funil, sem dono.`);
      }
      void recarregar();
    },
    [negocios, etapas, usuarioAtual.id, recarregar, setNegocios],
  );

  // ─────────────────────────────────────────────────────────────────────────
  // FECHAR O NEGÓCIO PELO CARD.
  //
  // Arrastar até "Fechado (Ganho)"/"Perdido" continua funcionando e continua
  // sendo `moverEtapa`. O que este caminho acrescenta é o que só `fecharNegocio`
  // faz: crava a probabilidade em 100/0 e REGISTRA O MOTIVO da perda. Arrastar
  // deixa `motivo_perda` nulo, e um relatório de perda sem motivo não responde
  // a única pergunta que ele existe para responder.
  //
  // As etapas de fechamento são as duas últimas colunas de oito em Vendas, e no
  // SDR ficam depois das quatro colunas de cadência — fora da tela num
  // notebook, e inalcançáveis por arrasto porque o board rola na horizontal e o
  // drag nativo não rola contêiner. Sem este menu, fechar um negócio pelo
  // kanban simplesmente não era possível.
  // ─────────────────────────────────────────────────────────────────────────
  const [fechando, setFechando] = useState<{ negocioId: string; ganho: boolean } | null>(null);
  const [motivoPerda, setMotivoPerda] = useState<string>(MOTIVOS_DE_PERDA[0]);
  const [fechandoAgora, setFechandoAgora] = useState(false);

  const abrirFechamento = useCallback((negocioId: string, ganho: boolean) => {
    setMotivoPerda(MOTIVOS_DE_PERDA[0]);
    setErro(null);
    setAviso(null);
    setFechando({ negocioId, ganho });
  }, []);

  const confirmarFechamento = async () => {
    if (!fechando) return;
    const etapaAlvo = etapas.find((e) => resultadoDaEtapa(e) === fechando.ganho);
    if (!etapaAlvo) {
      setErro(`Não encontrei a etapa de ${fechando.ganho ? "ganho" : "perda"} neste funil.`);
      setFechando(null);
      return;
    }

    setFechandoAgora(true);
    const motivo = motivoPerda.trim();
    const r = await fecharNegocio({
      negocioId: fechando.negocioId,
      etapaAlvo,
      ganho: fechando.ganho,
      // Ganho não tem motivo de perda; perda sem texto grava null em vez de
      // string vazia, para o relatório distinguir "não informado" de "".
      motivo: fechando.ganho || !motivo ? null : motivo,
      usuarioId: usuarioAtual.id,
    });
    setFechandoAgora(false);

    if (!r.ok) {
      setErro(`Não foi possível fechar o negócio: ${r.erro}`);
      return;
    }
    setFechando(null);
    setAviso(
      fechando.ganho
        ? `Negócio marcado como GANHO e movido para "${etapaAlvo.nome}".`
        : `Negócio marcado como PERDIDO e movido para "${etapaAlvo.nome}".`,
    );
    void recarregar();
  };

  /**
   * Os destinos que o menu do card oferece.
   *
   * `etapasParaEscolher` é o mesmo filtro do seletor de etapa da tela do
   * negócio: tira as etapas que só existem para as ordens dos dois funis
   * casarem ("Novo Lead" e "Qualificação" de Vendas), mas mantém a nutrição —
   * ela é destino legítimo, e como coluna vazia também não aceita arrasto.
   *
   * A etapa ATUAL não é passada aqui de propósito: ela é por card, e quem a
   * remove da lista é o próprio `MenuDoCard`. Passar uma só faria a etapa de um
   * card sobreviver ao filtro no menu de todos os outros.
   */
  const etapasDoMenu = useMemo(() => etapasParaEscolher(etapas), [etapas]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const termoDigitos = termo.replace(/\D/g, "");
    // Quando o banco respondeu, é a lista dele que o board desenha — e o termo
    // JÁ foi aplicado lá, sobre a base inteira e com mais campos do que este
    // filtro alcança. Reaplicá-lo aqui só poderia TIRAR da tela um card que o
    // banco achou. O `foco` e o `responsável` continuam valendo nos dois casos:
    // eles são recortes da tela, não da consulta.
    const base = achados ?? negocios;
    const aplicarTermoLocal = achados === null;

    return base.filter((n) => {
      if (responsavel !== "todos" && n.responsavel_id !== responsavel) return false;
      if (parado !== null) {
        if (negocioEstaFechado(n)) return false;
        const d = diasSemContato(n);
        if (d !== null && d < parado) return false;
      }

      if (foco !== "todos") {
        const proxima = proximaAtividade(n.atividades_pendentes);
        if (foco === "respondeu" && (n.respostas_nao_lidas ?? 0) === 0) return false;
        if (foco === "aprovacao" && !temPendencia(aprovacoes[n.id])) return false;

        // Os TRÊS de baixo perguntam "quem está parado esperando ação?", e um
        // negócio fechado não está parado — está encerrado. Sem esta linha o
        // filtro e o contador ao lado dele discordariam na tela: o cabeçalho
        // diria "2 sem próximo passo" e o clique traria 5 cards, três deles em
        // "Perdido". Os dois recortes precisam ser o MESMO recorte.
        //
        // "Responderam" e "Precisa aprovação" ficam de fora desta regra de
        // propósito: eles não são trabalho parado, são coisa que CHEGOU. Um
        // cliente que escreve depois de ter sido dado como perdido é
        // justamente a mensagem que não se pode esconder.
        if (foco === "atencao" || foco === "atrasados" || foco === "sem_agenda") {
          if (negocioEstaFechado(n)) return false;
        }

        if (foco === "atencao" && temAtividadeHoje(n)) return false;
        if (foco === "atrasados" && !estaAtrasada(proxima?.data_agendada)) return false;
        if (foco === "sem_agenda" && proxima) return false;
      }

      if (!aplicarTermoLocal || !termo) return true;
      const c = n.contato;
      if (termoDigitos.length >= 3) {
        // `telefone_comercial` saiu das duas listas: a coluna existe no schema
        // base e NINGUEM escreve nela. Conferido nos tres unicos caminhos que
        // gravam contato — o modal de lead novo, o formulario da Visao Geral e
        // a importacao de planilha — e no proprio banco: dos 25 contatos, 0
        // tem valor ali. Buscar por um campo sempre nulo nao acha e nao deixa
        // de achar nada; so faz a busca parecer mais larga do que e.
        const docs = [c?.cnpj, c?.telefone, c?.whatsapp].map((v) => (v || "").replace(/\D/g, ""));
        if (docs.some((d) => d && d.includes(termoDigitos))) return true;
      }
      const campos = [c?.empresa, c?.nome, c?.email, c?.cnpj, c?.telefone, c?.whatsapp, n.titulo];
      return campos.some((v) => v && String(v).toLowerCase().includes(termo));
    });
    // `aprovacoes` PRECISA estar aqui: sem ela a lista não recalcularia quando
    // alguém aprovasse um e-mail, e o card ficaria no filtro depois de sair da
    // fila.
  }, [negocios, achados, busca, foco, responsavel, aprovacoes, parado]);

  /** Quantos negócios abertos estão parados há N dias ou mais, para cada opção. */
  const contagemParados = useMemo(() => {
    const abertos = negocios.filter((n) => !negocioEstaFechado(n));
    const conta = (dias: number) =>
      abertos.filter((n) => {
        const d = diasSemContato(n);
        return d === null || d >= dias;
      }).length;
    return { 3: conta(3), 7: conta(7), 15: conta(15), 30: conta(30) } as Record<number, number>;
  }, [negocios]);

  const resumo = useMemo(() => {
    const abertos = filtrados.filter((n) => !negocioEstaFechado(n));
    return {
      abertos: abertos.length,
      valor: abertos.reduce((acc, n) => acc + (n.valor || 0), 0),
      ponderado: abertos.reduce((acc, n) => acc + (n.valor || 0) * ((n.probabilidade ?? 0) / 100), 0),
      // "Responderam" é o ÚNICO que continua olhando o board inteiro, e de
      // propósito. Os outros três são alarmes de trabalho parado, e trabalho
      // parado num negócio fechado não é trabalho. Uma resposta, não: cliente
      // que escreve depois de ter sido dado como perdido é justamente a
      // mensagem que não se pode esconder.
      responderam: filtrados.filter((n) => (n.respostas_nao_lidas ?? 0) > 0).length,
      hoje: abertos.filter((n) => temAtividadeHoje(n)).length,
      atrasados: abertos.filter((n) => estaAtrasada(proximaAtividade(n.atividades_pendentes)?.data_agendada)).length,
      semAgenda: abertos.filter((n) => !proximaAtividade(n.atividades_pendentes)).length,
    };
  }, [filtrados]);

  /**
   * Quantos responderam no board INTEIRO, e não dentro do recorte atual.
   *
   * Tem que ser calculado sobre `negocios`, não sobre `filtrados`: o número vive
   * no próprio botão "Responderam", e um número tirado do recorte cairia para
   * zero assim que alguém usasse um dos outros filtros — o aviso sumiria
   * exatamente quando é mais útil.
   */
  const totalResponderam = useMemo(
    () => negocios.filter((n) => (n.respostas_nao_lidas ?? 0) > 0).length,
    [negocios],
  );

  /** Mesma regra, mesmo motivo: sobre o board inteiro, não sobre o recorte. */
  const totalPendentes = useMemo(
    () => negocios.filter((n) => temPendencia(aprovacoes[n.id])).length,
    [negocios, aprovacoes],
  );

  // Contagem por etapa do que está carregado, sem os filtros de tela — é o
  // outro lado da conta do "ver mais" no cabeçalho da coluna.
  const carregadosPorEtapa = useMemo(() => {
    const contagem: Record<string, number> = {};
    for (const n of negocios) {
      if (n.etapa_id) contagem[n.etapa_id] = (contagem[n.etapa_id] || 0) + 1;
    }
    return contagem;
  }, [negocios]);

  /**
   * AS COLUNAS QUE O BOARD DESENHA.
   *
   * Uma por etapa, como sempre — EXCETO a etapa de entrada do funil do SDR, que
   * vira quatro colunas de cadência. É a coluna que estava impossível: 216
   * leads dentro dela, 181 com um toque pronto esperando um clique, e nada na
   * tela dizendo qual era qual.
   *
   * As quatro entram na posição da etapa que substituíram (`ordem` 1), então a
   * fila de "toque pronto" é a primeira coisa que o SDR vê ao abrir o board.
   *
   * Durante uma busca no banco, `total` e `carregados` passam a ser o tamanho
   * do resultado. Deixar os totais do funil ali faria a coluna dizer "1/181"
   * com um card na tela — o "faltam 180" apareceria como se a busca tivesse
   * mais páginas, e "ver mais" recarregaria a fatia paginada por cima do
   * resultado.
   */
  const colunas = useMemo<ColunaDoBoard[]>(() => {
    const buscandoNoBanco = achados !== null;

    // Quantos cards de cada estado CARREGARAM, antes dos filtros de tela — o
    // outro lado da conta do "ver mais", igual ao que `carregadosPorEtapa` faz.
    const carregadosPorCadencia: Record<EstadoCadencia, number> = {
      toque_pronto: 0,
      aguardando_data: 0,
      parada: 0,
      sem_cadencia: 0,
    };
    if (etapaCadenciaId) {
      for (const n of negocios) {
        if (n.etapa_id !== etapaCadenciaId) continue;
        carregadosPorCadencia[estadoDeCadencia(n.id, cadencias, aprovacoes)] += 1;
      }
    }

    const lista: ColunaDoBoard[] = [];

    for (const etapa of etapas) {
      if (etapa.id !== etapaCadenciaId) {
        const cards = ordenarPorCadencia(filtrados.filter((n) => n.etapa_id === etapa.id));
        lista.push({
          id: etapa.id,
          nome: etapa.nome,
          cor: etapa.cor || "#2563eb",
          cards,
          total: buscandoNoBanco ? cards.length : (totais[etapa.id] ?? cards.length),
          carregados: buscandoNoBanco
            ? cards.length
            : (carregadosPorEtapa[etapa.id] ?? cards.length),
          aceitaSolta: etapa.id,
          criarEm: etapa.id,
          vazio: "Nenhum negócio nesta etapa",
        });
        continue;
      }

      // Os cards NÃO são reordenados aqui: eles chegam na ordem que
      // `negocios_por_cadencia` deu a cada estado — em "toque pronto" o toque
      // mais RECENTE primeiro (é o que acabou de virar acionável), nas outras a
      // próxima data a vencer. `ordenarPorCadencia` por cima desfaria as duas.
      const daEtapa = filtrados.filter((n) => n.etapa_id === etapaCadenciaId);
      for (const modelo of COLUNAS_DE_CADENCIA) {
        const cards = daEtapa.filter(
          (n) => estadoDeCadencia(n.id, cadencias, aprovacoes) === modelo.chave,
        );
        lista.push({
          id: modelo.chave,
          nome: modelo.nome,
          cor: modelo.cor,
          cards,
          total: buscandoNoBanco ? cards.length : totaisCadencia[modelo.chave],
          carregados: buscandoNoBanco ? cards.length : carregadosPorCadencia[modelo.chave],
          aceitaSolta: null,
          // Sem "+" nas colunas de cadência: elas são um RECORTE do estado da
          // fila, não um lugar onde se põe lead. Criar continua no botão "Novo
          // Lead" do cabeçalho, e também no "+" da coluna de resto abaixo,
          // quando ela existe — ali o botão é honesto, porque aquela coluna É a
          // etapa.
          criarEm: null,
          vazio: modelo.vazio,
        });
      }

      // ─────────────────────────────────────────────────────────────────────
      // A COLUNA DE RESTO. Só aparece quando tem alguém dentro.
      //
      // "Cadência parada" e "Sem cadência" deixaram de ser colunas fixas — as
      // duas vivem vazias e ocupavam 640px de board. Mas os dois estados
      // continuam acontecendo (contato sem canal, consentimento revogado, lead
      // que respondeu, cadência do funil desativada), e um lead nesses estados
      // fica na etapa de entrada, cuja coluna foi substituída pelas de
      // cadência. Sem isto ele não apareceria em coluna nenhuma.
      //
      // Some quando zera — que é o caso normal e é o caso de hoje —, então o
      // board fica com as duas colunas pedidas. Quando um lead cai fora das
      // duas, a coluna reaparece com ele dentro, com o nome da própria etapa.
      // É a mesma regra de `oculta_quando_vazia`, aplicada a uma coluna que não
      // é uma linha de `etapas_pipeline`.
      //
      // O total vem do BANCO (`totaisCadencia`), e não dos cards carregados:
      // com o teto de 50 por estado, contar o que está na tela faria a coluna
      // sumir com lead dentro — exatamente o que ela existe para impedir.
      // ─────────────────────────────────────────────────────────────────────
      const restantes = daEtapa.filter((n) =>
        ESTADOS_SEM_COLUNA.includes(estadoDeCadencia(n.id, cadencias, aprovacoes)),
      );
      const totalRestante = buscandoNoBanco
        ? restantes.length
        : ESTADOS_SEM_COLUNA.reduce((soma, chave) => soma + (totaisCadencia[chave] ?? 0), 0);

      if (totalRestante > 0 || restantes.length > 0) {
        lista.push({
          id: `${etapa.id}:resto`,
          nome: etapa.nome,
          cor: etapa.cor || "#94a3b8",
          cards: restantes,
          total: totalRestante,
          carregados: buscandoNoBanco
            ? restantes.length
            : ESTADOS_SEM_COLUNA.reduce((soma, chave) => soma + carregadosPorCadencia[chave], 0),
          // Aceita arrasto: é a etapa de verdade, e devolver um card para cá é
          // um movimento legítimo — diferente das colunas de cadência, onde
          // soltar não criaria toque nenhum.
          aceitaSolta: etapa.id,
          criarEm: etapa.id,
          vazio: "Nenhum lead fora da cadência",
        });
      }
    }

    return lista;
  }, [
    etapas,
    filtrados,
    negocios,
    cadencias,
    aprovacoes,
    totais,
    totaisCadencia,
    carregadosPorEtapa,
    etapaCadenciaId,
    achados,
  ]);

  // Maximizado, a Navbar fica coberta. `Esc` e o botão são as DUAS saídas: ter
  // só o botão seria uma armadilha para quem está acostumado com tela cheia.
  // Este efeito só ASSINA um evento do navegador — não escreve estado no corpo,
  // que é o que o `useSyncExternalStore` acima existe para evitar.
  useEffect(() => {
    if (!maximizado) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") definirMaximizado(false);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [maximizado]);

  const abrirNovoNegocio = (etapaId: string) => {
    setEtapaNovoNegocio(etapaId);
    setModalAberto(true);
  };

  const filtroAtivo =
    foco !== "todos" || parado !== null || busca.trim() !== "" || (usuarioAtual.role === "admin" && responsavel !== "todos");

  const limparFiltros = () => {
    setBusca("");
    setFoco("todos");
    setParado(null);
    if (usuarioAtual.role === "admin") setResponsavel("todos");
  };

  return (
    // `z-40` nao e numero solto: a Navbar e `z-30` e o `Modal` e `z-50`. Ficar
    // no meio e o que faz o board cobrir a navegacao e, ainda assim, o modal de
    // "Novo Lead" aparecer por cima dele.
    <div
      className={
        maximizado
          ? "fixed inset-0 z-40 flex flex-col bg-fundo"
          : "flex-1 min-h-0 flex flex-col"
      }
    >
      <div className={`max-w-pagina mx-auto w-full px-4 sm:px-6 ${maximizado ? "pt-3" : "pt-4"} space-y-3`}>
        {/* A barra do topo do Softeum CRM: titulo, busca e as acoes numa
            linha so. */}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-36 text-corpo-lg font-semibold text-tinta">
            {ehSdr ? "Prospecção" : "Funil de vendas"}
          </h1>
          <label className="relative min-w-60 max-w-[420px] flex-1">
            <span className="sr-only">Buscar</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-fraca" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar empresa, contato, e-mail ou CNPJ"
              className="foco w-full rounded-lg border border-transparent bg-recuo py-2 pl-9 pr-3 text-corpo text-tinta transition-colors duration-150 ease-out placeholder:text-tinta-fraca focus:border-acento focus:bg-superficie"
            />
          </label>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => definirMaximizado(!maximizado)}
              title={maximizado ? "Sair da tela cheia (Esc)" : "Usar a janela inteira"}
              aria-label={maximizado ? "Sair da tela cheia" : "Usar a janela inteira"}
              aria-pressed={maximizado}
              className="foco inline-flex h-9 w-9 items-center justify-center rounded-lg text-tinta-suave transition-colors duration-150 ease-out hover:bg-recuo hover:text-tinta pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            >
              {maximizado ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            <Botao variante="primario" icone={Plus} onClick={() => abrirNovoNegocio(etapas[0]?.id || "")}>
              {ehSdr ? "Novo lead" : "Novo negócio"}
            </Botao>
          </div>
        </div>

        {/* A barra de ferramentas do funil (kb-bar do Softeum). */}
        <div className="flex flex-wrap items-center gap-2.5">
          <FiltrosDoBoard
            foco={foco}
            aoEscolherFoco={setFoco}
            contagens={{
              todos: filtrados.length,
              respondeu: totalResponderam,
              aprovacao: totalPendentes,
              atencao: resumo.abertos - resumo.hoje,
              atrasados: resumo.atrasados,
              sem_agenda: resumo.semAgenda,
            }}
            parado={parado}
            aoEscolherParado={setParado}
            contagemParados={contagemParados}
            responsaveis={usuarioAtual.role === "admin" ? responsaveis : null}
            responsavel={responsavel}
            aoEscolherResponsavel={setResponsavel}
            aoLimpar={limparFiltros}
          />
          {foco !== "todos" && (
            <EtiquetaDeFiltro aoRemover={() => setFoco("todos")}>
              {FOCOS.find((f) => f.chave === foco)?.label}
            </EtiquetaDeFiltro>
          )}
          {parado !== null && (
            <EtiquetaDeFiltro aoRemover={() => setParado(null)}>Sem atividade há {parado}+ dias</EtiquetaDeFiltro>
          )}
          {usuarioAtual.role === "admin" && responsavel !== "todos" && (
            <EtiquetaDeFiltro aoRemover={() => setResponsavel("todos")}>
              {responsaveis.find((v) => v.id === responsavel)?.nome ?? "Responsável"}
            </EtiquetaDeFiltro>
          )}

          <div className="inline-flex gap-0.5 rounded-lg border border-fio bg-recuo p-0.5" role="group" aria-label="Visão">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-superficie px-3 py-1.5 text-rotulo font-semibold text-tinta shadow-cartao">
              <Columns3 className="h-3.5 w-3.5" aria-hidden /> Kanban
            </span>
            <Link
              href={ehSdr ? "/sdr" : "/lista"}
              className="foco inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-rotulo font-semibold text-tinta-suave transition-colors duration-150 ease-out hover:text-tinta"
            >
              <List className="h-3.5 w-3.5" aria-hidden /> Lista
            </Link>
          </div>

          <p className="ml-auto text-rotulo text-tinta-suave">
            {ehSdr ? (
              <>
                <b className="font-semibold text-tinta tabular">{resumo.abertos}</b>{" "}
                {resumo.abertos === 1 ? "lead em prospecção" : "leads em prospecção"}
                {cotaDeEmail && (
                  <>
                    {" · "}
                    <b className="font-semibold text-tinta tabular">{cotaDeEmail.enviados}</b> de {cotaDeEmail.limite}{" "}
                    e-mails hoje{cotaDeEmail.pausado ? " (envio desligado)" : ""}
                  </>
                )}
              </>
            ) : (
              <>
                <b className="font-semibold text-tinta tabular">{resumo.abertos}</b> em aberto,{" "}
                <b className="font-semibold text-tinta tabular">{formatarMoeda(resumo.valor)}</b> por mês
              </>
            )}
          </p>
        </div>

        {busca.trim() !== "" && (
          <div>
            {buscaAtiva && (
              <div className="mt-1 space-y-0.5" aria-live="polite">
                <p className="text-rotulo text-tinta-suave">
                  {buscando ? (
                    "Procurando na base inteira…"
                  ) : todosOsAchados === null ? null : todosOsAchados.length >= LIMITE_DA_BUSCA ? (
                    <>Mais de {LIMITE_DA_BUSCA} leads casaram — refine o texto.</>
                  ) : (
                    <>
                      {achados?.length ?? 0}{" "}
                      {(achados?.length ?? 0) === 1 ? "lead encontrado" : "leads encontrados"} neste
                      funil
                    </>
                  )}
                </p>
                {/* O ACHADO QUE ESTE BOARD NÃO SABE DESENHAR.
                    Sem esta linha o board dizia "nada encontrado" para um lead
                    que existe no outro funil — foi assim que
                    `daniel@lddistribuidora.com` sumiu. O board continua sem
                    mostrar card de outro funil (ele não tem coluna para isso),
                    mas agora aponta onde o lead está em vez de negar que ele
                    exista. */}
                {!buscando && primeiroForaDoFunil && (
                  <p className="text-rotulo text-tinta">
                    {foraDoFunil.length === 1 ? (
                      <>
                        1 lead com esse texto está em outro funil:{" "}
                        <Link
                          href={`/negocios/${primeiroForaDoFunil.id}`}
                          className="foco font-semibold text-acento underline underline-offset-2"
                        >
                          {primeiroForaDoFunil.contato?.empresa ||
                            primeiroForaDoFunil.contato?.nome ||
                            primeiroForaDoFunil.titulo}
                        </Link>
                      </>
                    ) : (
                      <>
                        {foraDoFunil.length} leads com esse texto estão em outro funil —{" "}
                        <Link
                          href={`/lista?q=${encodeURIComponent(termoBusca)}`}
                          className="foco font-semibold text-acento underline underline-offset-2"
                        >
                          ver na Lista de Leads
                        </Link>
                      </>
                    )}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {erro && (
          <p className="text-rotulo font-medium text-risco bg-risco-fraco rounded-lg px-3 py-2">{erro}</p>
        )}
        {aviso && (
          <p className="text-rotulo font-medium text-ok bg-ok-fraco rounded-lg px-3 py-2">{aviso}</p>
        )}
      </div>

      {/* Com filtro ligado e nenhum card, TODAS as colunas diziam "Nenhum
          negócio nesta etapa" e nada explicava que a culpa era do filtro. Pior
          no filtro novo: fila zerada é VITÓRIA, e ler seis vezes "nenhum
          negócio" parece erro.

          O `Vazio` já existe e já é usado assim no admin — a diferença aqui é
          que a frase muda com o motivo, porque "não achei nada" e "não há nada
          a fazer" são notícias opostas. */}
      {filtroAtivo && filtrados.length === 0 && !buscando ? (
        <div className="flex-1 min-h-0 overflow-auto">
          <Vazio
            icone={foco === "aprovacao" || foco === "respondeu" ? CheckCircle2 : Search}
            titulo={
              foco === "aprovacao"
                ? "Fila zerada"
                : foco === "respondeu"
                  ? "Ninguém esperando"
                  : foraDoFunil.length > 0
                    ? "Está em outro funil"
                    : achados !== null
                      ? "Nada encontrado"
                      : "Nada com esses filtros"
            }
            acao={
              <button
                onClick={limparFiltros}
                className="foco flex items-center gap-1 px-3 py-2 text-rotulo font-semibold text-tinta-suave hover:text-risco rounded-xl"
              >
                <X className="h-3.5 w-3.5" /> Limpar filtros
              </button>
            }
          >
            {foco === "aprovacao"
              ? "Nenhuma mensagem esperando aprovação neste funil. Quando a cadência gerar o próximo toque, ele aparece aqui."
              : foco === "respondeu"
                ? "Nenhuma resposta por ler neste funil."
                : foraDoFunil.length > 0
                  ? // O CASO QUE MENTIA. O lead existe, só não é deste funil —
                    // e antes esta tela afirmava que ele não existia. O aviso
                    // com o link está logo acima, junto do campo de busca.
                    `Nenhum lead DESTE funil casou com esse texto, mas ${foraDoFunil.length === 1 ? "há 1 em outro funil" : `há ${foraDoFunil.length} em outro funil`}. O link está logo acima, ao lado da busca.`
                  : achados !== null
                    ? // Agora a busca percorreu a base inteira, os dois funis.
                      // "Não achei" virou uma resposta em que se pode acreditar.
                      "A busca percorreu os dois funis e nenhum lead casou com esse texto — nome, empresa, e-mail, CNPJ, telefone ou WhatsApp."
                    : "Nenhum card combina com os filtros ativos."}
          </Vazio>
        </div>
      ) : (
      <KanbanBoard
        colunas={colunas}
        variante={ehSdr ? "sdr" : "vendas"}
        cadencias={cadencias}
        aprovacoes={aprovacoes}
        carregandoMais={carregandoMais}
        etapasDoMenu={etapasDoMenu}
        onCarregarMais={carregarMais}
        onNovoNegocio={abrirNovoNegocio}
        onMoverNegocio={moverNegocio}
        onFecharNegocio={abrirFechamento}
      />
      )}

      {/* O diálogo do fechamento. Não é `Confirmar` porque a perda PEDE um
          campo de texto, e `Confirmar` só tem descrição e botão. */}
      <Modal
        aberto={fechando !== null}
        aoFechar={() => setFechando(null)}
        titulo={fechando?.ganho ? "Marcar como ganho" : "Marcar como perdido"}
        rodape={
          <>
            <Botao variante="sutil" onClick={() => setFechando(null)}>
              Cancelar
            </Botao>
            <Botao
              variante={fechando?.ganho ? "primario" : "perigo"}
              carregando={fechandoAgora}
              onClick={confirmarFechamento}
            >
              {fechando?.ganho ? "Marcar como ganho" : "Marcar como perdido"}
            </Botao>
          </>
        }
      >
        {fechando?.ganho ? (
          <p className="text-corpo text-tinta-suave">
            O negócio vai para a etapa de ganho, com probabilidade 100%, e a data de fechamento
            fica registrada.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-corpo text-tinta-suave">
              O negócio vai para a etapa de perda, com probabilidade 0%. O motivo fica no
              histórico do lead e é o que alimenta o relatório de perdas.
            </p>
            <MotivoDaPerda aoMudar={setMotivoPerda} />
          </div>
        )}
      </Modal>

      {retomandoCard && (
        <RetomarDepois
          empresa={(() => {
            const n = negocios.find((x) => x.id === retomandoCard.negocioId);
            return n?.contato?.empresa || n?.contato?.nome || n?.titulo || "Este lead";
          })()}
          aoFechar={() => setRetomandoCard(null)}
          aoConfirmar={async (quando, motivo) => {
            const { negocioId, etapaId } = retomandoCard;
            await moverNegocio(negocioId, etapaId, true);
            const r = await marcarRetomada({ negocioId, quando, motivo, usuarioId: usuarioAtual.id });
            if (!r.ok) return `O card foi movido, mas a data não foi guardada: ${r.erro}`;
            setRetomandoCard(null);
            void recarregar();
          }}
        />
      )}

      {modalAberto && (
        <NewLeadModal
          pipelineId={pipelineId}
          etapas={etapas}
          etapaInicial={etapaNovoNegocio}
          responsaveis={responsaveis}
          usuarioAtual={usuarioAtual}
          ehSdr={ehSdr}
          onClose={() => setModalAberto(false)}
        />
      )}
    </div>
  );
}

/**
 * O botao "Filtros" do Softeum CRM: abre uma janelinha com as opcoes, cada uma
 * com a contagem, e a escolha vale na hora. Fecha com Esc ou clicando fora.
 */
function FiltrosDoBoard({
  foco,
  aoEscolherFoco,
  contagens,
  parado,
  aoEscolherParado,
  contagemParados,
  responsaveis,
  responsavel,
  aoEscolherResponsavel,
  aoLimpar,
}: {
  foco: Foco;
  aoEscolherFoco: (f: Foco) => void;
  contagens: Record<Foco, number>;
  parado: number | null;
  aoEscolherParado: (dias: number | null) => void;
  contagemParados: Record<number, number>;
  responsaveis: Usuario[] | null;
  responsavel: string;
  aoEscolherResponsavel: (id: string) => void;
  aoLimpar: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const ativos = (foco !== "todos" ? 1 : 0) + (parado !== null ? 1 : 0) + (responsaveis && responsavel !== "todos" ? 1 : 0);

  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof MouseEvent && (e.target as HTMLElement).closest("[data-filtros]")) return;
      setAberto(false);
    };
    document.addEventListener("mousedown", fechar);
    document.addEventListener("keydown", fechar);
    return () => {
      document.removeEventListener("mousedown", fechar);
      document.removeEventListener("keydown", fechar);
    };
  }, [aberto]);

  return (
    <div className="relative" data-filtros>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className={`foco inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-rotulo font-semibold transition-colors duration-150 ease-out pointer-coarse:min-h-11 ${
          ativos > 0
            ? "border-acento bg-acento-fraco text-acento"
            : "border-fio bg-superficie text-tinta-suave hover:bg-recuo hover:text-tinta"
        }`}
      >
        <ListFilter className="h-4 w-4" aria-hidden /> Filtros
        {ativos > 0 && (
          <span className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-acento-solido px-1 text-rotulo text-acento-tinta tabular">
            {ativos}
          </span>
        )}
      </button>
      {aberto && (
        <div className="absolute left-0 top-full z-30 mt-1.5 w-[22rem] rounded-xl border border-fio bg-superficie p-4 shadow-flutuante">
          <p className="mb-2 text-rotulo font-semibold text-tinta-suave">Mostrar</p>
          <div className="flex flex-wrap gap-1.5">
            {FOCOS.map((f) => {
              const on = foco === f.chave;
              return (
                <button
                  key={f.chave}
                  type="button"
                  onClick={() => aoEscolherFoco(f.chave)}
                  aria-pressed={on}
                  className={`foco inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-rotulo font-semibold transition-colors duration-150 ease-out ${
                    on ? "border-acento bg-acento-fraco text-acento" : "border-fio bg-superficie text-tinta-suave hover:text-tinta"
                  }`}
                >
                  {f.label}
                  <span className="rounded bg-recuo px-1.5 text-tinta-suave tabular">{contagens[f.chave]}</span>
                </button>
              );
            })}
          </div>
          <p className="mb-2 mt-4 text-rotulo font-semibold text-tinta-suave">Sem atividade há</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {[3, 7, 15, 30].map((d) => {
              const on = parado === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => aoEscolherParado(on ? null : d)}
                  aria-pressed={on}
                  className={`foco inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-rotulo font-semibold transition-colors duration-150 ease-out ${
                    on ? "border-acento bg-acento-fraco text-acento" : "border-fio bg-superficie text-tinta-suave hover:text-tinta"
                  }`}
                >
                  {d}+ dias
                  <span className="rounded bg-recuo px-1.5 text-tinta-suave tabular">{contagemParados[d]}</span>
                </button>
              );
            })}
            <label className="inline-flex items-center gap-1 text-rotulo text-tinta-suave">
              <input
                type="number"
                min={1}
                aria-label="Outro número de dias"
                placeholder="outro"
                value={parado !== null && ![3, 7, 15, 30].includes(parado) ? parado : ""}
                onChange={(e) => aoEscolherParado(e.target.value ? Math.max(1, Number(e.target.value)) : null)}
                className="foco w-16 rounded-lg border border-fio bg-superficie px-2 py-1.5 text-rotulo text-tinta"
              />
              dias
            </label>
          </div>
          {responsaveis && (
            <label className="mt-4 block">
              <span className="mb-1 block text-rotulo font-semibold text-tinta-suave">Responsável</span>
              <select
                value={responsavel}
                onChange={(e) => aoEscolherResponsavel(e.target.value)}
                className="foco w-full rounded-lg border border-fio bg-superficie px-3 py-2 text-corpo text-tinta"
              >
                <option value="todos">Todos os responsáveis</option>
                {responsaveis.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="mt-4 flex justify-between">
            <Botao
              variante="sutil"
              tamanho="sm"
              onClick={() => {
                aoLimpar();
                setAberto(false);
              }}
            >
              Limpar
            </Botao>
            <Botao variante="primario" tamanho="sm" onClick={() => setAberto(false)}>
              Pronto
            </Botao>
          </div>
        </div>
      )}
    </div>
  );
}

/** Um filtro ativo, com o "x" para tirar (o `fchip` do Softeum). */
function EtiquetaDeFiltro({ children, aoRemover }: { children: React.ReactNode; aoRemover: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-acento-fraco py-1 pl-3 pr-1 text-rotulo font-semibold text-acento">
      {children}
      <button
        type="button"
        onClick={aoRemover}
        aria-label="Remover filtro"
        className="foco inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-superficie"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </span>
  );
}
