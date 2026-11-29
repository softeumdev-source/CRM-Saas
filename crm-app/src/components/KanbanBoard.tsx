"use client";

import { useState } from "react";
import { Plus, Layers, CheckCircle2, AlertTriangle } from "lucide-react";
import type { EtapaPipeline, NegocioComRelacoes } from "@/lib/types";
import { formatarMoeda } from "@/lib/types";
import { MenuDoCard } from "@/components/MenuDoCard";
// `ordenarPorCadencia` saiu daqui junto com o `etapas.map`: a ordem passou a
// ser responsabilidade de quem monta a coluna — ver `ColunaDoBoard`.
import { estaAtrasada, proximaAtividade, temAtividadeHoje } from "@/lib/atividades";
import { LeadCard, type VarianteDoCard } from "@/components/LeadCard";
import type { ResumoCadencia, ResumoDeAprovacao } from "@/lib/board";

/**
 * Uma coluna do board, já resolvida por quem a montou.
 *
 * O board deixou de mapear `etapas` porque nem toda coluna é uma etapa: no
 * funil do SDR a coluna da etapa de entrada é substituída por quatro colunas de
 * CADÊNCIA (ver `COLUNAS_DE_CADENCIA`, em lib/board.ts). Elas têm nome, cor,
 * contagem e cards como qualquer outra — o que muda é que não existem como
 * linha em `etapas_pipeline`, e por isso não podem ser destino de arrasto.
 *
 * Os cards chegam JÁ ORDENADOS. Não é detalhe: a coluna de etapa ordena por
 * urgência (`ordenarPorCadencia`), e as de cadência vêm ordenadas pelo relógio
 * que importa em cada uma — em "toque pronto", o toque mais RECENTE no topo,
 * porque é o momento em que aquele lead virou acionável; nas outras, a próxima
 * data a vencer. Reordenar aqui, igual para todas, desfaria a segunda.
 */
export type ColunaDoBoard = {
  /** Chave do React. É o id da etapa, ou o do estado de cadência. */
  id: string;
  nome: string;
  cor: string;
  /** Os cards que esta coluna desenha, já filtrados e já ordenados. */
  cards: NegocioComRelacoes[];
  /** Quantos existem no banco nesta coluna — pode ser mais do que carregou. */
  total: number;
  /** Quantos carregaram nesta coluna, ANTES dos filtros de busca/foco. */
  carregados: number;
  /**
   * Para onde vai um card solto aqui. `null` recusa o arrasto: as colunas de
   * cadência não são um lugar em que se possa PÔR um lead — quem manda nelas é
   * o `processar_cadencias()`, e arrastar um card para "Toque pronto" não
   * criaria toque nenhum. Um alvo que aceita e não faz nada é pior que um alvo
   * que não aceita.
   */
  aceitaSolta: string | null;
  /** Em que etapa o "+" cria. `null` esconde o botão. */
  criarEm: string | null;
  /** O que a coluna diz quando está vazia. */
  vazio: string;
};

export function KanbanBoard({
  colunas,
  variante = "vendas",
  cadencias,
  aprovacoes,
  carregandoMais,
  etapasDoMenu = [],
  onCarregarMais,
  onNovoNegocio,
  onMoverNegocio,
  onFecharNegocio,
}: {
  colunas: ColunaDoBoard[];
  /** Qual board e este. Vem de `pipeline.chave`, nao de adivinhacao. */
  variante?: VarianteDoCard;
  /** Andamento da cadencia por negocio. Vazio fora do board do SDR. */
  cadencias?: Record<string, ResumoCadencia>;
  aprovacoes?: Record<string, ResumoDeAprovacao>;
  carregandoMais: boolean;
  /**
   * Os destinos que o menu do card oferece. Vazio esconde o menu — e o que
   * mantem o board utilizavel se as etapas ainda nao carregaram.
   */
  etapasDoMenu?: EtapaPipeline[];
  onCarregarMais: () => void;
  onNovoNegocio: (etapaId: string) => void;
  onMoverNegocio: (negocioId: string, etapaId: string) => void;
  /** Abre o dialogo de fechamento. `true` = ganho, `false` = perda. */
  onFecharNegocio?: (negocioId: string, ganho: boolean) => void;
}) {
  const [etapaAlvo, setEtapaAlvo] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);

  const handleDrop = (e: React.DragEvent, etapaId: string | null) => {
    e.preventDefault();
    setEtapaAlvo(null);
    setArrastando(null);
    if (!etapaId) return;
    const negocioId = e.dataTransfer.getData("text/plain");
    if (!negocioId) return;
    onMoverNegocio(negocioId, etapaId);
  };

  return (
    /**
     * O board vive no MESMO contêiner do cabeçalho e dos filtros.
     *
     * Eles estão em `max-w-pagina mx-auto`, como a Navbar; o board não tinha
     * contêiner nenhum, então numa tela larga a página inteira ficava
     * centralizada e só as colunas começavam coladas na esquerda. Era isso que
     * se via como "não alinhado".
     *
     * E `mx-auto w-max` na FILEIRA, não `justify-center`: com `justify-center`
     * num contêiner que rola, o excedente vaza para a esquerda e a primeira
     * coluna fica inalcançável — a rolagem não vai a offset negativo. Com
     * `w-max`, as margens automáticas viram zero assim que o conteúdo passa da
     * largura, e aí ele rola normalmente a partir da esquerda.
     *
     * O respiro lateral vai na fileira e não no contêiner: assim ele ROLA junto,
     * e a última coluna não termina colada na borda.
     */
    <div className="mx-auto w-full max-w-pagina flex-1 min-h-0 flex flex-col">
      {/* `barra-de-rolagem-forte`: o board do SDR tem sete colunas e num
          notebook cabem quatro — as tres ultimas ficam fora da tela. Com a
          barra padrao de 8px, cinza-borda e sem trilho, ninguem percebe que da
          para rolar, e as colunas de "Perdido" e "Nutricao / Futuro" passam por
          inexistentes. Ver a regra em globals.css. */}
      <div className="barra-de-rolagem-forte flex-1 min-h-0 overflow-x-auto pb-3 pt-4">
        <div className="mx-auto flex h-full w-max gap-4 px-4 sm:px-6">
        {colunas.map((coluna) => {
          const cards = coluna.cards;
          const totalValor = cards.reduce((acc, n) => acc + (n.valor || 0), 0);
          // "Valor na etapa: R$ 0,00" em toda coluna era o mesmo ruido que o
          // "R$ 0,00" gigante no card: em prospeccao o valor ainda nao existe.
          // A coluna do SDR mede o que ele controla — quantos leads estao
          // sendo tocados.
          const emCadencia = cards.filter((n) => cadencias?.[n.id]).length;
          const trabalhadosHoje = cards.filter((n) => temAtividadeHoje(n)).length;
          const atrasados = cards.filter((n) => estaAtrasada(proximaAtividade(n.atividades_pendentes)?.data_agendada)).length;
          const cor = coluna.cor || "#2563eb";
          // Só acende como alvo o que de fato aceita o card. Uma coluna de
          // cadência piscando "solte aqui" para depois ignorar o solto seria a
          // mesma mentira que o alvo que não recusa.
          const alvo = etapaAlvo === coluna.id && !!coluna.aceitaSolta;
          // Três números diferentes, e confundi-los é o que faz um board
          // mentir: `total` é quanto existe no banco, `carregados` é quanto
          // veio nesta fatia, e `cards.length` é quanto sobrou depois da
          // busca e do foco. "Faltam" tem que sair dos dois primeiros — se
          // saísse do filtrado, digitar qualquer busca faria toda coluna pedir
          // "ver mais".
          const total = coluna.total;
          const carregados = coluna.carregados;
          const faltam = Math.max(0, total - carregados);
          const filtrando = cards.length !== carregados;

          return (
            <div
              key={coluna.id}
              onDragOver={(e) => {
                if (!coluna.aceitaSolta) return;
                e.preventDefault();
                if (etapaAlvo !== coluna.id) setEtapaAlvo(coluna.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setEtapaAlvo(null);
              }}
              onDrop={(e) => handleDrop(e, coluna.aceitaSolta)}
              /**
               * `w-72` no celular e `w-80` a partir de `sm`: com 320px fixos, um
               * telefone de 360px mostrava uma coluna e uma lasca da seguinte.
               * 288 + 32 de respiro cabem, e ainda sobra a espiada que diz que
               * há mais board para o lado.
               *
               * A cor da etapa saiu do FUNDO. Ela era concatenada em hex com
               * alfa (`cor + "0a"`), o que o `DESIGN.md` proíbe — e no tema
               * escuro pintava um véu claro por cima de fundo escuro. A
               * identidade da etapa agora é o ponto ao lado do nome e o fio
               * abaixo do cabeçalho; a superfície é `bg-recuo`, que é o degrau
               * certo para o cartão branco ficar por cima.
               */
              className={`w-72 sm:w-85 shrink-0 flex flex-col rounded-xl border h-full max-h-full transition-colors duration-150 ease-out ${
                alvo ? "border-acento bg-acento-fraco" : "border-fio bg-recuo"
              }`}
            >
              {/* O cabecalho da coluna do Softeum CRM: a etapa numa pilula com
                  a cor dela, a contagem a direita e o total embaixo. */}
              <div className="border-b border-fio px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex min-w-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-rotulo font-semibold"
                    style={{ background: `color-mix(in srgb, ${cor} 14%, transparent)`, color: cor }}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: cor }} aria-hidden />
                    <h2 className="truncate">{coluna.nome}</h2>
                  </span>
                  <span
                    className="ml-auto shrink-0 rounded-md border border-fio bg-superficie px-2 text-rotulo font-semibold text-tinta-suave tabular"
                    title={
                      filtrando
                        ? `${cards.length} de ${carregados} carregados (${total} no total)`
                        : faltam > 0
                          ? `${carregados} carregados de ${total}`
                          : undefined
                    }
                  >
                    {filtrando ? cards.length : faltam > 0 ? `${carregados}/${total}` : total}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-rotulo text-tinta-suave">
                  <span>{variante === "sdr" ? "Em cadência" : "Total mensal"}</span>
                  <b className="font-semibold text-tinta tabular">
                    {variante === "sdr" ? `${emCadencia} de ${cards.length}` : formatarMoeda(totalValor)}
                  </b>
                </div>
                {cards.length > 0 && (trabalhadosHoje > 0 || atrasados > 0) && (
                  <div className="mt-1 flex items-center gap-3 text-rotulo">
                    {trabalhadosHoje > 0 && (
                      <span className="flex items-center gap-1 text-ok" title="Negócios com atividade registrada hoje">
                        <CheckCircle2 className="h-3 w-3" /> {trabalhadosHoje} hoje
                      </span>
                    )}
                    {atrasados > 0 && (
                      <span className="flex items-center gap-1 text-risco" title="Negócios com próximo passo atrasado">
                        <AlertTriangle className="h-3 w-3" /> {atrasados} atrasado{atrasados > 1 ? "s" : ""}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex-1 min-h-20 space-y-2.5 overflow-y-auto p-2.5">
                {cards.length === 0 ? (
                  <div className="h-32 border-2 border-dashed border-fio rounded-xl flex flex-col items-center justify-center p-4 text-center">
                    <Layers className="h-6 w-6 text-tinta-fraca mb-1" />
                    {/* O texto vem da coluna: "Nenhum negócio nesta etapa" está
                        errado numa coluna de cadência, e na fila de aprovação
                        está errado duas vezes — ali vazio é VITÓRIA, não falta
                        de card. */}
                    <p className="text-rotulo text-tinta-fraca font-medium">{coluna.vazio}</p>
                  </div>
                ) : (
                  cards.map((negocio, i) => (
                    <div
                      key={negocio.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", negocio.id);
                        e.dataTransfer.effectAllowed = "move";
                        setArrastando(negocio.id);
                      }}
                      onDragEnd={() => {
                        setArrastando(null);
                        setEtapaAlvo(null);
                      }}
                      className={`cursor-grab active:cursor-grabbing transition-opacity ${
                        arrastando === negocio.id ? "opacity-40" : ""
                      }`}
                    >
                      {/* L2: o card entra de baixo, em cascata de 40ms.
                          O teto de 8 e proposital: numa coluna com 20 cards,
                          o vigesimo esperaria 800ms para aparecer — e a pessoa
                          leria isso como lentidao, nao como movimento. */}
                      <CardQueSurge atraso={Math.min(i, 8) * 40}>
                      <LeadCard
                        negocio={negocio}
                        variante={variante}
                        cadencia={cadencias?.[negocio.id]}
                        aprovacao={aprovacoes?.[negocio.id]}
                        corDaEtapa={cor}
                        acoes={
                          etapasDoMenu.length > 0 && onFecharNegocio ? (
                            <MenuDoCard
                              etapas={etapasDoMenu}
                              etapaAtualId={negocio.etapa_id}
                              aoMover={(etapaId) => onMoverNegocio(negocio.id, etapaId)}
                              aoFechar={(ganho) => onFecharNegocio(negocio.id, ganho)}
                            />
                          ) : null
                        }
                      />
                      </CardQueSurge>
                    </div>
                  ))
                )}

                {faltam > 0 && (
                  <button
                    onClick={onCarregarMais}
                    disabled={carregandoMais}
                    className="foco w-full rounded-xl border border-dashed border-fio-forte bg-superficie py-2 text-rotulo font-medium text-tinta-suave transition-colors duration-150 ease-out hover:text-acento disabled:opacity-60 pointer-coarse:min-h-11"
                  >
                    {carregandoMais ? "Carregando…" : `Ver mais ${faltam > 50 ? 50 : faltam}`}
                  </button>
                )}
              </div>
              {coluna.criarEm && (
                <button
                  onClick={() => onNovoNegocio(coluna.criarEm!)}
                  className="foco mx-2.5 mb-2.5 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-fio-forte py-2 text-rotulo font-semibold text-tinta-suave transition-colors duration-150 ease-out hover:border-acento hover:text-acento pointer-coarse:min-h-11"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden /> {variante === "sdr" ? "Adicionar lead" : "Adicionar negócio"}
                </button>
              )}
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
}

/**
 * A casca que faz o card entrar de baixo (movimento L2 do `DESIGN.md`).
 *
 * Sem observador e sem estado: a animacao roda ao montar e termina visivel.
 * A versao com `IntersectionObserver` deixava as colunas do board VAZIAS num
 * print — card abaixo da dobra nunca recebia o sinal.
 */
function CardQueSurge({ atraso, children }: { atraso: number; children: React.ReactNode }) {
  return (
    <div className="surge" style={{ "--atraso": `${atraso}ms` } as React.CSSProperties}>
      {children}
    </div>
  );
}
