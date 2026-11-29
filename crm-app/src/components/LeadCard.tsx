"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { linkDoWhatsapp } from "@/lib/contato";
import { registrarWhatsappAberto } from "@/lib/negocios";
import {
  AlertTriangle,
  CalendarClock,
  CircleAlert,
  Clock,
  Mail,
  MessageCircle,
} from "lucide-react";
import type { NegocioComRelacoes } from "@/lib/types";
import { temPendencia } from "@/lib/board";
import type { ResumoCadencia, ResumoDeAprovacao } from "@/lib/board";
import { formatarMoeda, iniciais } from "@/lib/types";
import { Selo } from "@/components/ui";
import {
  descreverPrazo,
  diasSemContato,
  estaAtrasada,
  formatarDataHora,
  proximaAtividade,
  temAtividadeHoje,
} from "@/lib/atividades";

/**
 * O card do board, nas duas variantes.
 *
 * A variante nao e cosmetica: o vendedor e o SDR olham para coisas
 * diferentes. O vendedor precisa de valor, probabilidade e CNPJ; o SDR precisa
 * saber por onde anda a cadencia e quando sai o proximo toque — em prospeccao
 * o valor e quase sempre zero, e um "R$ 0,00" gigante em todo card e ruido.
 *
 * A primeira versao disto nao cumpriu o combinado: a variante so REMOVIA duas
 * coisas (o valor e a probabilidade) e, no lugar do valor, punha um espacador
 * da mesma altura. Os 17 outros elementos eram identicos e a silhueta tambem,
 * entao os dois boards continuavam iguais. A causa era de dado, nao de layout:
 * o andamento da cadencia nao chegava ao board. Agora chega (`cadencia`), e a
 * variante e ADITIVA — faixa cheia de um lado, trilho de fios do outro.
 *
 * E UM componente com um `if`, e nao dois arquivos, porque duas copias
 * divergem: neste projeto ja aconteceu com `moverEtapa` (uma tinha fallback de
 * probabilidade, a outra nao) e com `ItemNav`.
 */

export type VarianteDoCard = "vendas" | "sdr";

export function LeadCard({
  negocio,
  variante = "vendas",
  cadencia,
  aprovacao,
  acoes,
  corDaEtapa,
}: {
  negocio: NegocioComRelacoes;
  /**
   * A cor da coluna, que vira a faixa de 4px na esquerda do card (estilo
   * Softeum CRM). E a coluna que manda, e nao `negocio.etapa.cor`: no board do
   * SDR as colunas de cadencia nao sao etapas e tem cor propria.
   */
  corDaEtapa?: string;
  variante?: VarianteDoCard;
  /**
   * O menu de acoes do card, quando quem desenha o board tem para onde mover.
   * E um slot, e nao props de acao, porque o card continua sendo so
   * apresentacao: quem sabe as etapas e quem chama `moverEtapa`/`fecharNegocio`
   * e o board — ver `MenuDoCard`.
   */
  acoes?: React.ReactNode;
  /** Andamento da cadencia deste negocio. So o board do SDR passa. */
  cadencia?: ResumoCadencia;
  /** O que esta parado esperando um clique. Os dois boards passam. */
  aprovacao?: ResumoDeAprovacao;
}) {
  const comAtividadeHoje = temAtividadeHoje(negocio);
  const dias = diasSemContato(negocio);
  const proxima = proximaAtividade(negocio.atividades_pendentes);
  const proximaAtrasada = estaAtrasada(proxima?.data_agendada);
  const emNutricao = negocio.etapa?.funcao === "nutricao";
  const semCnpj = !negocio.contato?.cnpj;

  const naoLidas = negocio.respostas_nao_lidas ?? 0;
  const respondeu = naoLidas > 0;

  // O que espera uma pessoa AGORA. Dois verbos, e por isso duas contas: o
  // e-mail se aprova, o WhatsApp se manda pelo Web.
  const paraAprovar = aprovacao?.email ?? 0;
  const paraMandar = aprovacao?.whatsapp ?? 0;
  const pendentes = paraAprovar + paraMandar;
  // O MESMO predicado que o filtro "Precisa aprovação" do board usa, e por
  // isso importado em vez de reescrito aqui: um card com a borda âmbar que o
  // filtro não encontra é pior do que não ter filtro nenhum.
  const temAlgoPendente = temPendencia(aprovacao);
  const IconePendente = paraAprovar > 0 ? Mail : MessageCircle;
  const textoPendente =
    paraAprovar > 0 && paraMandar > 0
      ? `${pendentes} mensagens esperando você`
      : paraAprovar > 0
        ? paraAprovar === 1
          ? "1 e-mail para aprovar"
          : `${paraAprovar} e-mails para aprovar`
        : paraMandar === 1
          ? "1 WhatsApp para você mandar"
          : `${paraMandar} WhatsApp para você mandar`;

  /**
   * Para onde o clique leva.
   *
   * O card sempre abria a Visão Geral — inclusive quando o motivo de ele estar
   * chamando atenção era uma resposta por ler ou um e-mail parado esperando
   * aprovação. A pessoa clicava no aviso e caía numa tela que não falava dele,
   * e o aviso continuava aceso porque ler é o que o apaga.
   *
   * Resposta ganha da aprovação: cliente esperando vale mais que fila nossa.
   */
  const destino = respondeu
    ? `/negocios/${negocio.id}?tab=email`
    : temAlgoPendente
      ? `/negocios/${negocio.id}?tab=cadencia&cadencia=1`
      : `/negocios/${negocio.id}`;
  const IconeCanal = negocio.ultima_resposta_canal === "whatsapp" ? MessageCircle : Mail;
  const IconeCadencia = cadencia?.canalProximo === "whatsapp" ? MessageCircle : Mail;

  // O denominador do trilho. `Math.max` porque uma cadencia sem passos (0) ou
  // um `passo_atual` que ja passou do ultimo renderizariam "Passo 1 de 0" e um
  // trilho vazio — feio e, pior, mentiroso.
  const totalDePassos = Math.max(cadencia?.totalPassos ?? 0, cadencia?.passoAtual ?? 0, 1);

  const statusContato = comAtividadeHoje
    ? "Atividade registrada hoje"
    : dias === null
      ? "Nenhuma atividade registrada"
      : `${dias} ${dias === 1 ? "dia" : "dias"} sem contato`;


  const router = useRouter();
  const empresa = negocio.contato?.empresa || negocio.contato?.nome || negocio.titulo;
  const linkWhats = linkDoWhatsapp(negocio.contato?.whatsapp || negocio.contato?.telefone);
  const parado = comAtividadeHoje ? 0 : dias;
  const tomParado = parado === null || parado >= 8 ? "risco" : parado >= 4 ? "alerta" : "neutro";
  const abrir = () => router.push(destino);

  // O CARD DO SOFTEUM CRM: faixa da etapa a esquerda, avatar colorido com as
  // iniciais, empresa em destaque, o valor grande "por mes", os avisos em
  // faixas e o rodape com os dias sem atividade e os atalhos de e-mail e
  // WhatsApp. Os sinais que o card ja tinha (resposta, aprovacao, proximo
  // passo, nutricao, cadencia) continuam, no desenho de faixa do Softeum.
  return (
    <div
      role="link"
      tabIndex={0}
      aria-label={`Abrir ${empresa}`}
      onClick={abrir}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target === e.currentTarget) abrir();
      }}
      className={[
        "foco group block cursor-pointer rounded-xl border border-l-4 bg-superficie",
        "transition-[border-color,transform] duration-150 ease-out hover:-translate-y-px",
        respondeu ? "border-ok/55" : "border-fio hover:border-fio-forte",
      ].join(" ")}
      style={{ borderLeftColor: corDaEtapa || negocio.etapa?.cor || "var(--cor-fio-forte)" }}
    >
      <div className="flex items-center gap-3 px-4 pt-4">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-rotulo font-semibold text-white"
          style={{ background: corDoAvatar(empresa) }}
          aria-hidden
        >
          {iniciais(empresa || "?")}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-corpo-lg font-semibold leading-tight text-tinta">{empresa}</h3>
          <p className="truncate text-rotulo text-tinta-suave">
            {negocio.contato?.nome
              ? `${negocio.contato.nome}${negocio.contato.cargo ? ` · ${negocio.contato.cargo}` : ""}`
              : "Sem contato"}
          </p>
        </div>
        <div className="shrink-0" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {acoes}
        </div>
      </div>

      {variante === "vendas" ? (
        <div className="flex flex-wrap items-baseline gap-1.5 px-4 pt-3.5">
          {negocio.valor ? (
            <>
              <span className="text-titulo font-semibold text-tinta tabular">{formatarMoeda(negocio.valor)}</span>
              <span className="text-rotulo text-tinta-suave">por mês</span>
            </>
          ) : (
            <span className="text-corpo text-tinta-suave">Valor a definir</span>
          )}
          <span className="ml-auto flex items-center gap-1">
            {negocio.prioridade === "alta" || negocio.prioridade === "media" ? (
              <Selo tom={negocio.prioridade === "alta" ? "risco" : "alerta"}>
                {negocio.prioridade === "alta" ? "Alta" : "Média"}
              </Selo>
            ) : null}
            {semCnpj && (
              <Selo tom="alerta" icone={AlertTriangle}>
                Falta CNPJ
              </Selo>
            )}
          </span>
        </div>
      ) : (
        (negocio.prioridade === "alta" || negocio.prioridade === "media") && (
          <div className="px-4 pt-3">
            <Selo tom={negocio.prioridade === "alta" ? "risco" : "alerta"}>
              Prioridade {negocio.prioridade === "alta" ? "alta" : "média"}
            </Selo>
          </div>
        )
      )}

      <div className="flex flex-col gap-1.5 px-4 pt-3">
        {respondeu && (
          <Faixa tom="ok" icone={IconeCanal}>
            <b className="font-semibold">{naoLidas === 1 ? "Cliente respondeu" : `${naoLidas} respostas`}</b>
            {negocio.ultima_resposta_em ? ` · ${formatarDataHora(negocio.ultima_resposta_em)}` : ""}
          </Faixa>
        )}
        {temAlgoPendente && (
          <Faixa tom="alerta" icone={IconePendente}>
            <b className="font-semibold">{textoPendente}</b>
          </Faixa>
        )}
        {variante === "sdr" &&
          (cadencia ? (
            <Faixa tom="neutro" icone={IconeCadencia}>
              <b className="font-semibold tabular">
                Passo {cadencia.passoAtual} de {totalDePassos}
              </b>
              {cadencia.status === "pausada"
                ? " · pausada"
                : cadencia.status === "respondeu"
                  ? " · parou: o lead respondeu"
                  : cadencia.status === "concluida"
                    ? " · sequência concluída"
                    : cadencia.status === "cancelada"
                      ? " · cancelada"
                      : cadencia.proximoEnvioEm
                        ? ` · ${descreverPrazo(cadencia.proximoEnvioEm)}`
                        : ""}
            </Faixa>
          ) : (
            <Faixa tom="vazio" icone={CircleAlert}>
              <b className="font-semibold">Fora de cadência</b>
            </Faixa>
          ))}
        {proxima ? (
          <Faixa tom={proximaAtrasada ? "risco" : temAtividadeHoje(negocio) ? "acento" : "neutro"} icone={CalendarClock}>
            <b className="font-semibold">{proximaAtrasada ? "Atrasado" : "Próximo"}:</b>{" "}
            {proxima.titulo ? `${proxima.titulo} · ` : ""}
            {formatarDataHora(proxima.data_agendada)} ({descreverPrazo(proxima.data_agendada)})
          </Faixa>
        ) : emNutricao ? (
          negocio.retomar_em ? (
            <Faixa tom="info" icone={CalendarClock}>
              <b className="font-semibold">Retorna em {formatarDataHora(negocio.retomar_em)}</b>
            </Faixa>
          ) : (
            <Faixa tom="vazio" icone={CircleAlert}>
              <b className="font-semibold">Em nutrição sem data de retomada</b>
            </Faixa>
          )
        ) : (
          variante === "vendas" &&
          !comAtividadeHoje && (
            <Faixa tom="vazio" icone={CircleAlert}>
              <b className="font-semibold">Sem próximo passo agendado</b>
            </Faixa>
          )
        )}
      </div>

      <div className="mt-3.5 flex items-center gap-0.5 border-t border-fio py-2.5 pl-4 pr-2.5">
        <span
          className={`mr-auto inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-rotulo ${
            tomParado === "risco"
              ? "bg-risco-fraco text-risco"
              : tomParado === "alerta"
                ? "bg-alerta-fraco text-alerta"
                : "bg-recuo text-tinta-suave"
          }`}
          title={statusContato}
        >
          <Clock className="h-3.5 w-3.5" aria-hidden />
          {parado === 0 ? (
            <>
              <b className="text-corpo font-semibold">Hoje</b> teve atividade
            </>
          ) : parado === null ? (
            <>Nenhuma atividade</>
          ) : (
            <>
              <b className="text-corpo font-semibold tabular">{parado}</b>
              {parado === 1 ? " dia sem atividade" : " dias sem atividade"}
            </>
          )}
        </span>
        {negocio.responsavel && (
          <span
            className="mr-1 flex h-6 w-6 items-center justify-center rounded-full bg-acento-fraco text-rotulo font-semibold text-acento"
            title={`Responsável: ${negocio.responsavel.nome}`}
          >
            {iniciais(negocio.responsavel.nome)}
          </span>
        )}
        {negocio.contato?.email && (
          <Link
            href={`/negocios/${negocio.id}?tab=email`}
            prefetch={false}
            onClick={(e) => e.stopPropagation()}
            title="Enviar e-mail"
            aria-label="Enviar e-mail"
            className="foco inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg text-tinta-suave transition-colors duration-150 ease-out hover:bg-recuo hover:text-tinta"
          >
            <Mail className="h-4.5 w-4.5" />
          </Link>
        )}
        {linkWhats && (
          <a
            href={linkWhats}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.stopPropagation();
              void registrarWhatsappAberto(negocio.id);
            }}
            title="Abrir WhatsApp"
            aria-label="Abrir WhatsApp"
            className="foco inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg text-ok transition-colors duration-150 ease-out hover:bg-ok-fraco"
          >
            <MessageCircle className="h-4.5 w-4.5" />
          </a>
        )}
      </div>
    </div>
  );
}

/** As cores do avatar do Softeum CRM, escolhidas pelo nome (sempre a mesma por empresa). */
const CORES_DO_AVATAR = ["#2563eb", "#047857", "#7c3aed", "#0e7490", "#c2410c", "#be185d", "#4f46e5", "#0f766e"];
function corDoAvatar(nome: string | null | undefined): string {
  let n = 0;
  for (const c of String(nome || "")) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return CORES_DO_AVATAR[n % CORES_DO_AVATAR.length];
}

/** A faixa de aviso do card (o `.act`/`.reply` do Softeum). */
function Faixa({
  tom,
  icone: Icone,
  children,
}: {
  tom: "ok" | "alerta" | "risco" | "acento" | "info" | "neutro" | "vazio";
  icone: typeof Mail;
  children: React.ReactNode;
}) {
  const cor = {
    ok: "bg-ok-fraco text-ok",
    alerta: "bg-alerta-fraco text-alerta",
    risco: "bg-risco-fraco text-risco",
    acento: "bg-acento-fraco text-acento",
    info: "bg-info-fraco text-info",
    neutro: "bg-recuo text-tinta-suave",
    vazio: "border border-dashed border-alerta/45 text-alerta",
  }[tom];
  return (
    <p className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-rotulo ${cor}`}>
      <Icone className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{children}</span>
    </p>
  );
}
