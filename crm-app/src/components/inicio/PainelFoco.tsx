"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, BellRing, ChevronLeft, ChevronRight, Eye, PenLine } from "lucide-react";
import { minhaVez, progresso, tempoRelativo, type DocumentoResumo } from "@/lib/assinatura/consultas";
import { ZonaDeUpload } from "@/components/documentos/Upload";

/*
 * A tela inicial, no desenho da tela "de foco" do Luma:
 * um palco preto com três colunas. No meio, UM envelope em destaque, grande,
 * com brilho, e controles de anterior/próximo como um player. À esquerda, os
 * números do dia em cartões pequenos. À direita, a lista dos envelopes em
 * andamento com miniaturas — clicar troca o destaque. Embaixo, área clara com
 * a atividade, os concluídos e o upload.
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
const FORMAS = ["", "forma-2", "forma-3"];

function diaDe(iso: string | Date) {
  return new Date(iso).toLocaleDateString("sv-SE", { timeZone: FUSO });
}

function saudacao(agora: number) {
  const h = Number(new Date(agora).toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: FUSO }));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export function PainelFoco({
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
  agora: number;
}) {
  const minhaAcao = docs.filter((d) => minhaVez(d, email));
  const aguardando = docs.filter((d) => d.status === "enviado" && !minhaVez(d, email));
  const fila = [...minhaAcao, ...aguardando];
  const [i, setI] = useState(0);
  const atual = fila.length ? fila[Math.min(i, fila.length - 1)] : null;

  const hoje = diaDe(new Date(agora));
  const assinadasHoje = docs.flatMap((d) => d.destinatarios).filter((x) => x.assinado_em && diaDe(x.assinado_em) === hoje).length;
  const noventa = agora - 90 * DIA;
  const enviados90 = docs.filter((d) => d.enviado_em && new Date(d.enviado_em).getTime() > noventa);
  const taxa = enviados90.length ? Math.round((enviados90.filter((d) => d.status === "concluido").length / enviados90.length) * 100) : 0;
  const vencendo = docs.filter((d) => d.status === "enviado" && d.expira_em && new Date(d.expira_em).getTime() - agora < 7 * DIA).length;
  const concluidos = docs.filter((d) => d.status === "concluido").slice(0, 4);

  const p = atual ? progresso(atual) : { feitos: 0, total: 0 };
  const vez = atual ? minhaVez(atual, email) : null;
  const pct = p.total ? (p.feitos / p.total) * 100 : 0;
  const faltam = atual?.expira_em ? Math.max(0, Math.ceil((new Date(atual.expira_em).getTime() - agora) / DIA)) : null;

  return (
    <div className="mx-auto max-w-pagina px-4 pb-12 pt-4 sm:px-6">
      {/* ===================== PALCO PRETO ===================== */}
      <section className="rounded-3xl bg-noite p-4 text-white ring-1 ring-noite-fio sm:p-6 lg:p-8">
        <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)_300px]">
          {/* ---------- Esquerda: o dia ---------- */}
          <div className="flex flex-col gap-3">
            <div className="mb-2">
              <p className="text-rotulo text-noite-tinta">
                {saudacao(agora)}, {nome.split(" ")[0]}
              </p>
              <h1 className="mt-1 text-5xl font-light leading-none tracking-tight">Início</h1>
            </div>
            <div className="rounded-3xl bg-noite-2 p-4">
              <p className="text-rotulo text-noite-tinta">Assinadas hoje</p>
              <p className="mt-3 text-5xl font-light leading-none tracking-tight tabular">{assinadasHoje}</p>
            </div>
            <div className="rounded-3xl bg-noite-2 p-4">
              <p className="flex items-center justify-between text-rotulo text-noite-tinta">
                Taxa de conclusão <span className="tabular">90 dias</span>
              </p>
              <p className="mt-3 text-5xl font-light leading-none tracking-tight tabular">
                {taxa}
                <span className="ml-1 text-rotulo font-normal tracking-normal text-noite-tinta">%</span>
              </p>
              <span className="mt-3 block h-1 overflow-hidden rounded-full bg-noite-3">
                <span className="block h-full rounded-full bg-white" style={{ width: `${taxa}%` }} />
              </span>
            </div>
            <Link href="/documentos?pasta=expirando" className="foco rounded-3xl bg-noite-2 p-4 transition-[background-color] duration-150 ease-out hover:bg-noite-3">
              <p className="text-rotulo text-noite-tinta">Vencem em 7 dias</p>
              <p className="mt-3 text-5xl font-light leading-none tracking-tight tabular">{vencendo}</p>
            </Link>
          </div>

          {/* ---------- Centro: o envelope em foco ---------- */}
          <div className="flex min-w-0 flex-col">
            {atual ? (
              <>
                <div className={`cartao-brilho ${FORMAS[i % 3]} brilho-baixo relative flex min-h-96 flex-1 flex-col items-center justify-end rounded-3xl p-6 text-center`}>
                  <span className="absolute left-5 top-5 rounded-full bg-black/30 px-3 py-1 text-[11px] backdrop-blur">
                    {vez ? "Sua vez de assinar" : "Aguardando assinaturas"}
                  </span>
                  <span className="absolute right-5 top-5 rounded-full bg-black/30 px-3 py-1 text-[11px] backdrop-blur tabular">
                    {Math.min(i, fila.length - 1) + 1} de {fila.length}
                  </span>
                  <h2 className="max-w-[22ch] text-4xl font-light leading-tight tracking-tight">{atual.titulo}</h2>
                  <p className="mt-2 text-rotulo text-white/70">
                    {atual.destinatarios.map((x) => x.nome.split(" ")[0]).join(" · ")}
                  </p>

                  {/* Barra do "player": quanto já assinou, do envio ao prazo */}
                  <div className="mt-8 w-full max-w-md">
                    <span className="block h-1 overflow-hidden rounded-full bg-white/20">
                      <span className="block h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="mt-2 flex justify-between text-[11px] text-white/70 tabular" suppressHydrationWarning>
                      <span>Enviado {tempoRelativo(atual.enviado_em)}</span>
                      <span>
                        {p.feitos} de {p.total} assinaram
                      </span>
                      <span>{faltam === null ? "sem prazo" : faltam === 0 ? "vence hoje" : `vence em ${faltam} d`}</span>
                    </span>
                  </div>

                  {/* Controles */}
                  <div className="mt-6 flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setI((v) => (v - 1 + fila.length) % fila.length)}
                      className="foco flex h-11 w-11 items-center justify-center rounded-full bg-white/10 backdrop-blur hover:bg-white/20"
                      aria-label="Envelope anterior"
                    >
                      <ChevronLeft className="h-5 w-5" aria-hidden />
                    </button>
                    {vez ? (
                      <Link href={`/assinar/${vez.token}`} className="foco flex h-14 items-center gap-2 rounded-full bg-white px-7 text-corpo font-semibold text-noite hover:scale-[1.02]">
                        <PenLine className="h-4 w-4" aria-hidden /> Assinar
                      </Link>
                    ) : (
                      <Link href={`/documentos/${atual.id}`} className="foco flex h-14 items-center gap-2 rounded-full bg-white px-7 text-corpo font-semibold text-noite hover:scale-[1.02]">
                        <Eye className="h-4 w-4" aria-hidden /> Abrir
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setI((v) => (v + 1) % fila.length)}
                      className="foco flex h-11 w-11 items-center justify-center rounded-full bg-white/10 backdrop-blur hover:bg-white/20"
                      aria-label="Próximo envelope"
                    >
                      <ChevronRight className="h-5 w-5" aria-hidden />
                    </button>
                  </div>
                </div>
                {/* Pontos: um por envelope da fila */}
                <div className="mt-4 flex justify-center gap-1.5">
                  {fila.map((d, k) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setI(k)}
                      aria-label={`Ver ${d.titulo}`}
                      className={`h-1.5 rounded-full transition-[width,background-color] duration-200 ease-out ${k === Math.min(i, fila.length - 1) ? "w-6 bg-white" : "w-1.5 bg-white/30 hover:bg-white/60"}`}
                    />
                  ))}
                </div>
              </>
            ) : (
              <div className="cartao-apagado flex min-h-96 flex-1 flex-col items-center justify-center rounded-3xl p-6 text-center">
                <h2 className="text-4xl font-light tracking-tight">Tudo em dia</h2>
                <p className="mt-2 text-rotulo text-noite-tinta">Nenhum envelope em andamento. Solte um PDF abaixo para começar.</p>
              </div>
            )}
          </div>

          {/* ---------- Direita: a fila com miniaturas ---------- */}
          <div className="flex flex-col">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-2xl font-light tracking-tight">Em andamento</h2>
              <Link href="/documentos" className="foco rounded text-rotulo text-noite-tinta hover:text-white">Ver todos</Link>
            </div>
            <ul className="flex flex-col gap-2">
              {fila.slice(0, 6).map((d, k) => {
                const ativo = k === Math.min(i, fila.length - 1);
                const pp = progresso(d);
                const minha = !!minhaVez(d, email);
                return (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => setI(k)}
                      className={`foco flex w-full items-center gap-3 rounded-2xl p-2 text-left transition-[background-color] duration-150 ease-out ${ativo ? "bg-noite-3" : "hover:bg-noite-2"}`}
                    >
                      <span className={`${ativo ? `cartao-brilho ${FORMAS[k % 3]}` : "cartao-apagado"} h-14 w-14 shrink-0 rounded-xl`} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-corpo">{d.titulo}</span>
                        <span className="mt-0.5 flex items-center gap-2 text-[11px] text-noite-tinta">
                          {minha && <span className="rounded-full bg-destaque px-2 py-0.5 font-semibold text-destaque-tinta">Sua vez</span>}
                          <span className="tabular">{pp.feitos}/{pp.total}</span>
                        </span>
                      </span>
                      {!minha && <BellRing className="h-4 w-4 shrink-0 text-noite-tinta" aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      {/* ===================== ÁREA CLARA EMBAIXO ===================== */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-3xl bg-superficie p-6 shadow-cartao">
          <h2 className="text-2xl font-light tracking-tight">Atividade</h2>
          <ol className="mt-4 flex flex-col">
            {eventos.slice(0, 5).map((e) => (
              <li key={e.id} className="flex gap-3 border-t border-fio py-3 first:border-t-0 first:pt-0">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.tipo === "concluido" ? "bg-destaque" : e.tipo === "recusado" ? "bg-risco" : "bg-tinta"}`} aria-hidden />
                <span className="min-w-0">
                  <span className="block text-corpo">{e.descricao}</span>
                  <span className="block truncate text-rotulo text-tinta-fraca" suppressHydrationWarning>
                    {e.documento?.titulo} · {tempoRelativo(e.criado_em)}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div className="rounded-3xl bg-superficie p-6 shadow-cartao">
          <div className="flex items-baseline justify-between">
            <h2 className="text-2xl font-light tracking-tight">Concluídos</h2>
            <Link href="/documentos?pasta=concluidos" className="foco rounded text-rotulo text-tinta-suave hover:text-tinta">Ver todos</Link>
          </div>
          <ul className="mt-4 flex flex-col gap-2">
            {concluidos.map((d) => (
              <li key={d.id}>
                <Link href={`/documentos/${d.id}`} className="foco flex items-center gap-3 rounded-full bg-recuo py-2 pl-2 pr-4 hover:bg-fio">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-tinta text-fundo">
                    <ArrowRight className="h-3.5 w-3.5 -rotate-45" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-corpo">{d.titulo}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-3xl bg-superficie p-2 shadow-cartao">
          <ZonaDeUpload compacta />
        </div>
      </div>
    </div>
  );
}
