import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, ChevronUp, Hourglass } from "lucide-react";
import { minhaVez, tempoRelativo, type DocumentoResumo } from "@/lib/assinatura/consultas";
import { MesaDeAssinatura } from "@/components/documentos/Mesa";
import { PalcoDeFoco } from "@/components/inicio/PainelFoco";

/*
 * A tela inicial no desenho do Luma:
 *   1. área clara — título grande, a "mesa" (a figura do Luma), a faixa de
 *      dias com pontos, a trilha do dia, quatro cartões com mini gráfico e o
 *      cartão alto de destaque;
 *   2. faixa preta presa embaixo — o palco "de foco" (PainelFoco.tsx): um
 *      envelope em destaque no meio, números à esquerda, a fila à direita.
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

      {/* ===================== 2. FAIXA PRETA: o palco de foco ===================== */}
      <section className="relative flex-1 rounded-t-3xl bg-noite text-white ring-1 ring-noite-fio">
        {/* A alça do Luma, presa no topo da faixa. */}
        <span className="absolute -top-3 left-1/2 flex h-6 w-14 -translate-x-1/2 items-center justify-center rounded-full bg-noite text-noite-tinta" aria-hidden>
          <ChevronUp className="h-3.5 w-3.5" />
        </span>
        <div className="mx-auto w-full max-w-pagina px-4 py-10 sm:px-6">
          <PalcoDeFoco email={email} docs={docs} agora={agora} />
        </div>
      </section>
    </div>
  );
}
