"use client";

import { useState } from "react";
import Link from "next/link";
import { BellRing, ChevronLeft, ChevronRight, Eye, PenLine } from "lucide-react";
import { minhaVez, progresso, tempoRelativo, type DocumentoResumo } from "@/lib/assinatura/consultas";

/*
 * O palco "de foco" (a tela de foco do Luma), que fica na faixa preta da tela
 * inicial: três colunas. No meio, UM envelope em destaque, grande, com brilho,
 * e controles de anterior/próximo como um player. À esquerda, números que não
 * se repetem na área clara de cima (enviados em 7 dias, concluídos em 30 dias,
 * ritmo semanal). À direita, a fila "Em andamento" com miniaturas — clicar
 * troca o destaque. Os envelopes que esperam a minha assinatura vêm primeiro.
 */

const DIA = 24 * 60 * 60 * 1000;
const FORMAS = ["", "forma-2", "forma-3"];

export function PalcoDeFoco({
  email,
  docs,
  agora,
}: {
  email: string;
  docs: DocumentoResumo[];
  /** Instante de referência (ms), vindo da página. */
  agora: number;
}) {
  const minhaAcao = docs.filter((d) => minhaVez(d, email));
  const aguardando = docs.filter((d) => d.status === "enviado" && !minhaVez(d, email));
  const fila = [...minhaAcao, ...aguardando];
  const [i, setI] = useState(0);
  const idx = fila.length ? Math.min(i, fila.length - 1) : 0;
  const atual = fila.length ? fila[idx] : null;

  const enviados7 = docs.filter((d) => d.enviado_em && new Date(d.enviado_em).getTime() > agora - 7 * DIA).length;
  const concluidos30 = docs.filter((d) => d.concluido_em && new Date(d.concluido_em).getTime() > agora - 30 * DIA).length;
  const concluidos8sem = docs.filter((d) => d.concluido_em && new Date(d.concluido_em).getTime() > agora - 56 * DIA).length;
  const porSemana = concluidos8sem / 8;

  const p = atual ? progresso(atual) : { feitos: 0, total: 0 };
  const vez = atual ? minhaVez(atual, email) : null;
  const pct = p.total ? (p.feitos / p.total) * 100 : 0;
  const faltam = atual?.expira_em ? Math.max(0, Math.ceil((new Date(atual.expira_em).getTime() - agora) / DIA)) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)_300px]">
      {/* ---------- Esquerda ---------- */}
      <div className="flex flex-col gap-3">
        <div className="mb-2">
          <p className="text-rotulo text-noite-tinta">{fila.length} {fila.length === 1 ? "envelope aberto" : "envelopes abertos"}</p>
          <h2 className="mt-1 text-4xl font-light leading-none tracking-tight">Em foco</h2>
        </div>
        <div className="rounded-3xl bg-noite-2 p-4">
          <p className="text-rotulo text-noite-tinta">Enviados em 7 dias</p>
          <p className="mt-3 text-5xl font-light leading-none tracking-tight tabular">{enviados7}</p>
        </div>
        <Link href="/documentos?pasta=concluidos" className="foco rounded-3xl bg-noite-2 p-4 transition-[background-color] duration-150 ease-out hover:bg-noite-3">
          <p className="text-rotulo text-noite-tinta">Concluídos em 30 dias</p>
          <p className="mt-3 text-5xl font-light leading-none tracking-tight tabular">{concluidos30}</p>
        </Link>
        <div className="rounded-3xl bg-noite-2 p-4">
          <p className="flex items-center justify-between text-rotulo text-noite-tinta">
            Ritmo semanal <span>8 semanas</span>
          </p>
          <p className="mt-3 text-5xl font-light leading-none tracking-tight tabular">
            {porSemana.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
            <span className="ml-1 text-rotulo font-normal tracking-normal text-noite-tinta">/ semana</span>
          </p>
        </div>
      </div>

      {/* ---------- Centro: o envelope em foco ---------- */}
      <div className="flex min-w-0 flex-col">
        {atual ? (
          <>
            <div className={`cartao-brilho ${FORMAS[idx % 3]} brilho-baixo relative flex min-h-96 flex-1 flex-col items-center justify-end rounded-3xl p-6 text-center`}>
              <span className="absolute left-5 top-5 rounded-full bg-black/30 px-3 py-1 text-[11px] backdrop-blur">
                {vez ? "Sua vez de assinar" : "Aguardando assinaturas"}
              </span>
              <span className="absolute right-5 top-5 rounded-full bg-black/30 px-3 py-1 text-[11px] backdrop-blur tabular">
                {idx + 1} de {fila.length}
              </span>
              <h3 className="max-w-[22ch] text-4xl font-light leading-tight tracking-tight">{atual.titulo}</h3>
              <p className="mt-2 text-rotulo text-white/70">{atual.destinatarios.map((x) => x.nome.split(" ")[0]).join(" · ")}</p>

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

              <div className="mt-6 flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setI((idx - 1 + fila.length) % fila.length)}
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
                  onClick={() => setI((idx + 1) % fila.length)}
                  className="foco flex h-11 w-11 items-center justify-center rounded-full bg-white/10 backdrop-blur hover:bg-white/20"
                  aria-label="Próximo envelope"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden />
                </button>
              </div>
            </div>
            <div className="mt-4 flex justify-center gap-1.5">
              {fila.map((d, k) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setI(k)}
                  aria-label={`Ver ${d.titulo}`}
                  className={`h-1.5 rounded-full transition-[width,background-color] duration-200 ease-out ${k === idx ? "w-6 bg-white" : "w-1.5 bg-white/30 hover:bg-white/60"}`}
                />
              ))}
            </div>
          </>
        ) : (
          <div className="cartao-apagado flex min-h-96 flex-1 flex-col items-center justify-center rounded-3xl p-6 text-center">
            <h3 className="text-4xl font-light tracking-tight">Tudo em dia</h3>
            <p className="mt-2 text-rotulo text-noite-tinta">Nenhum envelope em andamento. Solte um PDF na figura acima para começar.</p>
          </div>
        )}
      </div>

      {/* ---------- Direita: a fila com miniaturas ---------- */}
      <div className="flex flex-col">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-2xl font-light tracking-tight">Em andamento</h2>
          <Link href="/documentos" className="foco rounded text-rotulo text-noite-tinta hover:text-white">Ver todos</Link>
        </div>
        {fila.length === 0 ? (
          <p className="rounded-2xl bg-noite-2 p-4 text-rotulo text-noite-tinta">Nada em andamento agora.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {fila.slice(0, 6).map((d, k) => {
              const ativo = k === idx;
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
                        <span className="tabular">
                          {pp.feitos}/{pp.total}
                        </span>
                      </span>
                    </span>
                    {!minha && <BellRing className="h-4 w-4 shrink-0 text-noite-tinta" aria-hidden />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
