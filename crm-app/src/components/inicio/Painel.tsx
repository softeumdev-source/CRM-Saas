import Link from "next/link";
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, ChevronUp, Hourglass } from "lucide-react";
import { minhaVez, progresso, tempoRelativo, type DocumentoResumo } from "@/lib/assinatura/consultas";
import { ROTULO_STATUS_DOCUMENTO, type StatusDocumento } from "@/lib/types";
import { MesaDeAssinatura } from "@/components/documentos/Mesa";

/*
 * A tela inicial no desenho do Luma:
 *   1. área clara — título grande, a "mesa" (a figura do Luma), a faixa de
 *      dias com pontos, a trilha do dia, quatro cartões com mini gráfico e o
 *      cartão alto de destaque;
 *   2. faixa preta presa embaixo — lista à esquerda, três cartões com brilho
 *      no meio, medidor à direita; e, numa segunda linha, atividade e prazos.
 * Monocromático; a cor da Softeum só aparece como luz.
 */

export type EventoResumo = {
  id: string;
  tipo: string;
  descricao: string;
  criado_em: string;
  documento: { id: string; titulo: string } | null;
};

const DIA = 24 * 60 * 60 * 1000;
const FUSO = "America/Sao_Paulo";
const SEMANA_CURTA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function diaDe(iso: string | Date) {
  return new Date(iso).toLocaleDateString("sv-SE", { timeZone: FUSO });
}

function horaDe(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO });
}

/** Fração do dia (0–1) no fuso de São Paulo, para posicionar o ponto na trilha. */
function fracaoDoDia(iso: string) {
  const [h, m] = horaDe(iso).split(":").map(Number);
  return (h * 60 + m) / (24 * 60);
}

function duracao(ms: number) {
  const min = ms / 60000;
  if (min < 60) return { valor: Math.max(1, Math.round(min)).toString(), unidade: "min" };
  const h = min / 60;
  if (h < 48) return { valor: Math.round(h).toString(), unidade: h < 1.5 ? "hora" : "horas" };
  return { valor: (h / 24).toLocaleString("pt-BR", { maximumFractionDigits: 1 }), unidade: "dias" };
}

function saudacao() {
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: FUSO }));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

/* ------------------------------------------------------------------------- */

function CartaoMetrica({
  rotulo,
  valor,
  unidade,
  href,
  children,
}: {
  rotulo: string;
  valor: string | number;
  unidade?: string;
  href: string;
  children?: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="foco group relative flex min-h-36 flex-col overflow-hidden rounded-3xl bg-superficie p-5 shadow-cartao transition-[transform] duration-150 ease-out hover:-translate-y-0.5"
    >
      <span className="text-rotulo text-tinta-suave">{rotulo}</span>
      <span className="mt-auto flex items-end justify-between gap-3">
        <span className="text-4xl font-light leading-none tracking-tight text-tinta tabular">
          {valor}
          {unidade && <span className="ml-1 text-rotulo font-normal tracking-normal text-tinta-fraca">{unidade}</span>}
        </span>
        <span className="shrink-0">{children}</span>
      </span>
    </Link>
  );
}

function MiniBarras({ valores }: { valores: number[] }) {
  const max = Math.max(1, ...valores);
  return (
    <span className="flex h-10 items-end gap-0.75" aria-hidden>
      {valores.map((v, i) => (
        <span key={i} className="w-0.75 rounded-full bg-tinta" style={{ height: `${Math.max(12, (v / max) * 100)}%`, opacity: v ? 0.85 : 0.2 }} />
      ))}
    </span>
  );
}

function MiniLinha({ valores }: { valores: number[] }) {
  const max = Math.max(1, ...valores);
  const pts = valores.map((v, i) => [(i / Math.max(1, valores.length - 1)) * 96 + 2, 34 - (v / max) * 28] as const);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const [ux, uy] = pts[pts.length - 1];
  return (
    <svg viewBox="0 0 100 40" className="h-10 w-24" aria-hidden>
      <path d={d} fill="none" stroke="var(--cor-tinta)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={ux} cy={uy} r="3" fill="var(--cor-tinta)" />
    </svg>
  );
}

function MiniBolha() {
  return (
    <span className="relative flex h-14 w-14 items-center justify-center" aria-hidden>
      <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle,var(--cor-fio-forte)_0%,transparent_70%)] blur-sm" />
      <span className="relative h-3 w-3 rounded-full bg-tinta ring-4 ring-superficie" />
    </span>
  );
}

/** Medidor da faixa preta: arco fino com marcações, em branco. */
function Medidor({ fracao }: { fracao: number }) {
  const f = Math.max(0, Math.min(1, fracao));
  const cx = 100, cy = 100, r = 78;
  const ang = Math.PI * (1 - f);
  const ticks = Array.from({ length: 31 }, (_, i) => {
    const t = Math.PI * (1 - i / 30);
    const r1 = 88, r2 = i % 5 ? 92 : 96;
    return <line key={i} x1={cx + r1 * Math.cos(t)} y1={cy - r1 * Math.sin(t)} x2={cx + r2 * Math.cos(t)} y2={cy - r2 * Math.sin(t)} stroke="rgb(255 255 255 / 0.35)" strokeWidth="1" />;
  });
  return (
    <svg viewBox="0 0 200 110" className="w-full max-w-56" aria-hidden>
      {ticks}
      <path d={`M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth="2" />
      {f > 0 && (
        <path d={`M${cx - r} ${cy} A${r} ${r} 0 0 1 ${(cx + r * Math.cos(ang)).toFixed(1)} ${(cy - r * Math.sin(ang)).toFixed(1)}`} fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
      )}
      <circle cx={(cx + r * Math.cos(ang)).toFixed(1)} cy={(cy - r * Math.sin(ang)).toFixed(1)} r="3.5" fill="#ffffff" />
    </svg>
  );
}

/* ------------------------------------------------------------------------- */

export function PainelInicio({
  nome,
  email,
  docs,
  eventos,
  agora,
}: {
  nome: string;
  email: string;
  docs: DocumentoResumo[];
  eventos: EventoResumo[];
  /** Instante de referência (ms), vindo da página: o componente não lê o relógio. */
  agora: number;
}) {
  const hoje = diaDe(new Date(agora));
  const primeiroNome = nome.split(" ")[0];

  // --- assinaturas, envios e conclusões por dia ----------------------------
  const assinaturas = docs.flatMap((d) => d.destinatarios.filter((x) => x.assinado_em).map((x) => x.assinado_em as string));
  const contaNoDia = (lista: (string | null)[], dia: string) => lista.filter((x) => x && diaDe(x) === dia).length;
  const envios = docs.map((d) => d.enviado_em);
  const conclusoes = docs.map((d) => d.concluido_em);

  const dias14 = Array.from({ length: 14 }, (_, i) => diaDe(new Date(agora - (13 - i) * DIA)));
  const envios14 = dias14.map((d) => contaNoDia(envios, d));
  const conclusoesAcum = dias14.map((_, i) => dias14.slice(0, i + 1).reduce((a, d) => a + contaNoDia(conclusoes, d), 0));

  // Faixa de dias: cinco dias, hoje no meio-direita (como o 14 do Luma).
  const faixa = Array.from({ length: 5 }, (_, i) => {
    const data = new Date(agora + (i - 3) * DIA);
    const dia = diaDe(data);
    return {
      dia,
      numero: dia.slice(8),
      semana: SEMANA_CURTA[new Date(`${dia}T12:00:00`).getDay()],
      envios: contaNoDia(envios, dia),
      assinaturas: contaNoDia(assinaturas, dia),
      conclusoes: contaNoDia(conclusoes, dia),
      futuro: dia > hoje,
    };
  });

  // Trilha do dia: eventos das últimas 24h posicionados pela hora.
  const doDia = eventos.filter((e) => diaDe(e.criado_em) === hoje);
  const ultimo = eventos[0];

  // --- métricas -------------------------------------------------------------
  const noventa = agora - 90 * DIA;
  const enviados90 = docs.filter((d) => d.enviado_em && new Date(d.enviado_em).getTime() > noventa);
  const concluidos90 = enviados90.filter((d) => d.status === "concluido");
  const taxa = enviados90.length ? Math.round((concluidos90.length / enviados90.length) * 100) : null;
  const tempos = concluidos90
    .filter((d) => d.enviado_em && d.concluido_em)
    .map((d) => new Date(d.concluido_em!).getTime() - new Date(d.enviado_em!).getTime())
    .filter((ms) => ms > 0);
  const tempoMedio = tempos.length ? duracao(tempos.reduce((a, b) => a + b, 0) / tempos.length) : null;

  const aguardando = docs.filter((d) => d.status === "enviado" && !minhaVez(d, email));
  const minhaAcao = docs.filter((d) => minhaVez(d, email));
  const vencendo = docs
    .filter((d) => d.status === "enviado" && d.expira_em && new Date(d.expira_em).getTime() - agora < 7 * DIA)
    .sort((a, b) => new Date(a.expira_em!).getTime() - new Date(b.expira_em!).getTime());
  const comPrazo = docs
    .filter((d) => d.status === "enviado" && d.expira_em)
    .sort((a, b) => new Date(a.expira_em!).getTime() - new Date(b.expira_em!).getTime())
    .slice(0, 4);

  // Concluídos por semana, média das últimas 8 semanas.
  const oitoSemanas = agora - 56 * DIA;
  const concluidos8 = docs.filter((d) => d.concluido_em && new Date(d.concluido_em).getTime() > oitoSemanas).length;
  const porSemana = concluidos8 / 8;
  const metaSemanal = Math.max(5, Math.ceil(porSemana * 1.5));

  // Faixa preta: até três envelopes em destaque (primeiro os meus), o resto vira "novo".
  const emDestaque = [...minhaAcao, ...aguardando].slice(0, 3);
  const recentes = docs.filter((d) => d.status !== "rascunho").slice(0, 5);
  const proximaAssinatura = minhaAcao[0] ? minhaVez(minhaAcao[0], email) : null;

  return (
    <div className="flex min-h-[calc(100vh-4.5rem)] flex-col">
      {/* ===================== 1. ÁREA CLARA ===================== */}
      <section className="mx-auto w-full max-w-pagina px-4 pb-10 pt-4 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* Título + mesa */}
          <div className="surge">
            <p className="text-rotulo text-tinta-suave">
              {saudacao()}
              {primeiroNome ? `, ${primeiroNome}` : ""}
            </p>
            <h1 className="mt-1 text-5xl font-light leading-none tracking-tight text-tinta">Início</h1>
            <div className="mt-2">
              <MesaDeAssinatura nome={nome} assinadasHoje={contaNoDia(assinaturas, hoje)} concluidosHoje={contaNoDia(conclusoes, hoje)} />
            </div>
          </div>

          {/* Painel da direita */}
          <div className="flex min-w-0 flex-col gap-4">
            {/* Faixa de dias */}
            <div className="surge flex items-center gap-2" style={{ ["--atraso" as string]: "60ms" }}>
              <Link href="/documentos" className="foco flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-superficie text-tinta-suave shadow-cartao hover:text-tinta" aria-label="Ver todos os envelopes">
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </Link>
              <ol className="flex min-w-0 flex-1 items-center justify-between gap-1">
                {faixa.map((d) => {
                  const ehHoje = d.dia === hoje;
                  return (
                    <li
                      key={d.dia}
                      className={[
                        "flex items-center gap-2 rounded-full px-3 py-1.5",
                        ehHoje ? "bg-superficie shadow-cartao" : "",
                        d.futuro ? "opacity-40" : "",
                      ].join(" ")}
                      title={`${d.envios} enviados, ${d.assinaturas} assinaturas, ${d.conclusoes} concluídos`}
                    >
                      <span className="text-center leading-none">
                        <span className={`block text-xl tabular ${ehHoje ? "font-medium text-tinta" : "font-light text-tinta-suave"}`}>{d.numero}</span>
                        <span className="mt-0.5 block text-[10px] text-tinta-fraca">{d.semana}</span>
                      </span>
                      <span className="flex flex-col gap-0.75" aria-hidden>
                        <i className={`h-1 w-1 rounded-full ${d.envios ? "bg-tinta-fraca" : "bg-fio"}`} />
                        <i className={`h-1 w-1 rounded-full ${d.assinaturas ? "bg-tinta" : "bg-fio"}`} />
                        <i className={`h-1 w-1 rounded-full ${d.conclusoes ? "bg-destaque" : "bg-fio"}`} />
                      </span>
                    </li>
                  );
                })}
              </ol>
              <Link href="/documentos?pasta=concluidos" className="foco flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-superficie text-tinta-suave shadow-cartao hover:text-tinta" aria-label="Ver concluídos">
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>

            {/* Trilha do dia */}
            <div className="surge relative flex h-12 items-center rounded-full bg-superficie px-4 shadow-cartao" style={{ ["--atraso" as string]: "100ms" }}>
              <div className="trilha-pontos relative h-full flex-1">
                {doDia.map((e) => (
                  <i
                    key={e.id}
                    className={`absolute top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full ${e.tipo === "concluido" ? "bg-destaque" : e.tipo === "recusado" ? "bg-risco" : "bg-tinta"}`}
                    style={{ left: `${fracaoDoDia(e.criado_em) * 100}%` }}
                    title={`${horaDe(e.criado_em)} · ${e.descricao}`}
                  />
                ))}
              </div>
              <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-full bg-tinta px-5 py-1.5 text-center text-fundo shadow-flutuante">
                <span className="max-w-56 truncate text-rotulo font-medium">{ultimo ? ultimo.descricao : "Nenhuma atividade ainda"}</span>
                {ultimo && <span className="text-[10px] opacity-70" suppressHydrationWarning>{diaDe(ultimo.criado_em) === hoje ? horaDe(ultimo.criado_em) : tempoRelativo(ultimo.criado_em)}</span>}
              </div>
            </div>

            {/* Métricas + cartão de destaque */}
            <div className="grid flex-1 gap-4 sm:grid-cols-[1fr_1fr_0.85fr]">
              <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
                <div className="surge" style={{ ["--atraso" as string]: "140ms" }}>
                  <CartaoMetrica rotulo="Aguardando outros" valor={aguardando.length} unidade="envelopes" href="/documentos?pasta=aguardando">
                    <MiniBarras valores={envios14} />
                  </CartaoMetrica>
                </div>
                <div className="surge" style={{ ["--atraso" as string]: "180ms" }}>
                  <CartaoMetrica rotulo="Taxa de conclusão" valor={taxa === null ? "—" : taxa} unidade={taxa === null ? undefined : "/ 100"} href="/documentos?pasta=concluidos">
                    <MiniLinha valores={conclusoesAcum} />
                  </CartaoMetrica>
                </div>
                <div className="surge" style={{ ["--atraso" as string]: "220ms" }}>
                  <CartaoMetrica rotulo="Tempo até concluir" valor={tempoMedio ? tempoMedio.valor : "—"} unidade={tempoMedio?.unidade} href="/documentos?pasta=concluidos">
                    <MiniBolha />
                  </CartaoMetrica>
                </div>
                <div className="surge" style={{ ["--atraso" as string]: "260ms" }}>
                  <CartaoMetrica rotulo="Vencem em 7 dias" valor={vencendo.length} unidade="envelopes" href="/documentos?pasta=expirando">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full border border-fio bg-recuo text-tinta" aria-hidden>
                      <Hourglass className="h-5 w-5" />
                    </span>
                  </CartaoMetrica>
                </div>
              </div>

              <Link
                href={proximaAssinatura ? `/assinar/${proximaAssinatura.token}` : "/documentos?pasta=acao"}
                className="foco surge cartao-destaque group flex min-h-72 flex-col rounded-3xl p-5"
                style={{ ["--atraso" as string]: "300ms" }}
              >
                <span className="flex items-center justify-between text-rotulo font-medium">
                  Sua assinatura
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/50 backdrop-blur transition-[transform] duration-150 ease-out group-hover:rotate-45">
                    <ArrowUpRight className="h-4 w-4" aria-hidden />
                  </span>
                </span>
                <span className="mt-auto text-center">
                  <span className="block text-6xl font-light leading-none tracking-tight tabular">{minhaAcao.length}</span>
                  <span className="mt-1 block text-rotulo">{minhaAcao.length === 1 ? "documento espera você" : "documentos esperam você"}</span>
                </span>
                <span className="mt-4 rounded-full bg-white/70 px-4 py-2 text-center text-rotulo font-semibold backdrop-blur">
                  {minhaAcao.length ? "Assinar agora" : "Tudo em dia"}
                </span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ===================== 2. FAIXA PRETA ===================== */}
      <section className="relative flex-1 rounded-t-3xl bg-noite text-white">
        {/* A alça do Luma, presa no topo da faixa. */}
        <span className="absolute -top-3 left-1/2 flex h-6 w-14 -translate-x-1/2 items-center justify-center rounded-full bg-noite text-noite-tinta" aria-hidden>
          <ChevronUp className="h-3.5 w-3.5" />
        </span>

        <div className="mx-auto grid w-full max-w-pagina gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]">
          {/* Esquerda: envelopes recentes */}
          <div>
            <div className="flex items-baseline justify-between">
              <h2 className="text-2xl font-light tracking-tight">Envelopes</h2>
              <Link href="/documentos" className="foco rounded text-rotulo text-noite-tinta hover:text-white">Ver todos</Link>
            </div>
            {recentes.length === 0 ? (
              <p className="mt-4 rounded-2xl bg-noite-2 p-4 text-rotulo text-noite-tinta">Nenhum envelope enviado ainda. Solte um PDF na mesa acima.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-2">
                {recentes.map((d) => {
                  const p = progresso(d);
                  const st = (d.status in ROTULO_STATUS_DOCUMENTO ? d.status : "rascunho") as StatusDocumento;
                  return (
                    <li key={d.id}>
                      <Link href={`/documentos/${d.id}`} className="foco flex items-center gap-3 rounded-2xl bg-noite-2 px-4 py-3 transition-[background-color] duration-150 ease-out hover:bg-noite-3">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-corpo">{d.titulo}</span>
                          <span className="block text-[11px] text-noite-tinta">{ROTULO_STATUS_DOCUMENTO[st]}</span>
                        </span>
                        <span className="shrink-0 rounded-full border border-noite-fio px-2.5 py-1 text-[11px] text-noite-tinta tabular">
                          {p.feitos} / {p.total}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Meio: três cartões com brilho */}
          <div>
            <div className="flex items-baseline justify-between">
              <h2 className="text-2xl font-light tracking-tight">Em andamento</h2>
              <span className="text-rotulo text-noite-tinta">{minhaAcao.length + aguardando.length} abertos</span>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {emDestaque.map((d, i) => {
                const p = progresso(d);
                const meu = minhaVez(d, email);
                return (
                  <Link
                    key={d.id}
                    href={meu ? `/assinar/${meu.token}` : `/documentos/${d.id}`}
                    className={`foco cartao-brilho ${i === 1 ? "forma-2" : i === 2 ? "forma-3" : ""} group flex aspect-[4/5] flex-col rounded-3xl p-4 transition-[transform] duration-200 ease-out hover:-translate-y-1`}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="line-clamp-2 text-corpo font-medium leading-snug">{d.titulo}</span>
                        <span className="mt-1 block text-[11px] text-white/70 tabular">{p.feitos} / {p.total}</span>
                      </span>
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 backdrop-blur transition-[transform] duration-150 ease-out group-hover:translate-x-0.5">
                        <ArrowRight className="h-4 w-4" aria-hidden />
                      </span>
                    </span>
                    <span className="mt-auto self-start rounded-full bg-black/30 px-2.5 py-1 text-[11px] backdrop-blur">
                      {meu ? "Sua vez de assinar" : "Aguardando"}
                    </span>
                  </Link>
                );
              })}
              {Array.from({ length: Math.max(0, 3 - emDestaque.length) }, (_, i) => (
                <div key={`vazio-${i}`} className="cartao-apagado flex aspect-[4/5] flex-col justify-between rounded-3xl p-4 text-noite-tinta">
                  <span className="text-corpo">Espaço livre</span>
                  <span className="text-[11px]">Envelopes abertos aparecem aqui.</span>
                </div>
              ))}
            </div>
          </div>

          {/* Direita: medidor */}
          <div className="flex flex-col items-center rounded-3xl bg-noite-2 p-5 text-center">
            <h2 className="self-start text-corpo">Ritmo semanal</h2>
            <p className="self-start text-[11px] text-noite-tinta">concluídos por semana · 8 semanas</p>
            <div className="mt-4 flex w-full justify-center">
              <Medidor fracao={porSemana / metaSemanal} />
            </div>
            <p className="-mt-10 text-[11px] text-noite-tinta">Média</p>
            <p className="mt-1 text-4xl font-light leading-none tracking-tight tabular">
              {porSemana.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
              <span className="ml-1 text-rotulo font-normal text-noite-tinta">/ semana</span>
            </p>
            <p className="mt-3 text-[11px] text-noite-tinta tabular">{concluidos8} concluídos no período</p>
          </div>
        </div>

        {/* Segunda linha da faixa: atividade e prazos */}
        <div className="mx-auto grid w-full max-w-pagina gap-6 px-4 pb-12 sm:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="rounded-3xl bg-noite-2 p-5">
            <h2 className="text-corpo">Atividade</h2>
            {eventos.length === 0 ? (
              <p className="mt-3 text-rotulo text-noite-tinta">Visualizações, assinaturas e recusas aparecem aqui assim que acontecem.</p>
            ) : (
              <ol className="mt-3 grid gap-x-8 sm:grid-cols-2">
                {eventos.slice(0, 8).map((e) => (
                  <li key={e.id} className="flex gap-3 border-t border-noite-fio py-3">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${e.tipo === "concluido" ? "bg-destaque" : e.tipo === "recusado" || e.tipo === "cancelado" || e.tipo === "expirado" ? "bg-risco" : "bg-white"}`}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block text-rotulo">{e.descricao}</span>
                      <span className="block truncate text-[11px] text-noite-tinta">
                        {e.documento ? (
                          <Link href={`/documentos/${e.documento.id}`} className="foco rounded hover:text-white hover:underline">
                            {e.documento.titulo}
                          </Link>
                        ) : null}{" "}
                        · <span suppressHydrationWarning>{tempoRelativo(e.criado_em)}</span>
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="rounded-3xl bg-noite-2 p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-corpo">Vencem primeiro</h2>
              <Link href="/documentos?pasta=expirando" className="foco rounded text-[11px] text-noite-tinta hover:text-white">Ver todos</Link>
            </div>
            {comPrazo.length === 0 ? (
              <p className="mt-3 text-rotulo text-noite-tinta">Nenhum envelope com data de expiração.</p>
            ) : (
              <ul className="mt-3 flex flex-col">
                {comPrazo.map((d) => {
                  const faltam = Math.max(0, Math.ceil((new Date(d.expira_em!).getTime() - agora) / DIA));
                  return (
                    <li key={d.id} className="border-t border-noite-fio">
                      <Link href={`/documentos/${d.id}`} className="foco flex items-center gap-3 py-3">
                        <span className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-full border tabular ${faltam <= 2 ? "border-destaque text-destaque" : "border-noite-fio"}`}>
                          <span className="text-rotulo font-medium leading-none">{faltam}</span>
                          <span className="text-[8px] uppercase leading-none tracking-wide">{faltam === 1 ? "dia" : "dias"}</span>
                        </span>
                        <span className="min-w-0 flex-1 truncate text-rotulo">{d.titulo}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
