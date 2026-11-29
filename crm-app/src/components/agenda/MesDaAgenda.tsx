"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, Loader2, RotateCcw, Video } from "lucide-react";
import type { EventoDaAgenda } from "@/lib/google/agenda";

/**
 * A Agenda em MES, como no Softeum CRM: a grade de segunda a domingo com as
 * reunioes do Google e os retornos programados (leads em nutricao), e ao lado
 * a lista dos proximos compromissos. Clicar num dia abre o agendamento nele.
 */

export type RetornoDaAgenda = { id: string; titulo: string; quando: string };

type Item =
  | { tipo: "reuniao"; id: string; titulo: string; inicio: Date; diaInteiro: boolean; link: string | null; meet: string | null }
  | { tipo: "retorno"; id: string; titulo: string; inicio: Date; negocioId: string };

const DIAS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const UM_DIA = 86_400_000;

/** Segunda-feira da semana que contem o dia 1 do mes. */
export function inicioDaGrade(mes: Date): Date {
  const primeiro = new Date(mes.getFullYear(), mes.getMonth(), 1);
  const recuo = (primeiro.getDay() + 6) % 7;
  return new Date(primeiro.getFullYear(), primeiro.getMonth(), 1 - recuo);
}

const mesmoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Evento de dia inteiro vem sem fuso ("2026-11-30"): e o dia LOCAL. */
function dataDoEvento(e: EventoDaAgenda): Date {
  if (e.diaInteiro && /^\d{4}-\d{2}-\d{2}$/.test(e.inicio)) {
    const [a, m, d] = e.inicio.split("-").map(Number);
    return new Date(a, m - 1, d);
  }
  return new Date(e.inicio);
}

const hora = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function MesDaAgenda({
  mes,
  eventos,
  retornos,
  carregando,
  onAnterior,
  onSeguinte,
  onHoje,
  onEscolherDia,
}: {
  mes: Date;
  eventos: EventoDaAgenda[];
  retornos: RetornoDaAgenda[];
  carregando: boolean;
  onAnterior: () => void;
  onSeguinte: () => void;
  onHoje: () => void;
  onEscolherDia: (dia: Date) => void;
}) {
  const hoje = new Date();
  const grade = inicioDaGrade(mes);
  const dias = Array.from({ length: 42 }, (_, i) => new Date(grade.getTime() + i * UM_DIA + 2 * 3_600_000));
  dias.forEach((d) => d.setHours(0, 0, 0, 0));

  const itens: Item[] = [
    ...eventos.map(
      (e): Item => ({
        tipo: "reuniao",
        id: e.id,
        titulo: e.titulo,
        inicio: dataDoEvento(e),
        diaInteiro: e.diaInteiro,
        link: e.link,
        meet: e.meetLink,
      }),
    ),
    ...retornos.map(
      (r): Item => ({ tipo: "retorno", id: `r-${r.id}`, titulo: r.titulo, inicio: new Date(r.quando), negocioId: r.id }),
    ),
  ].sort((a, b) => a.inicio.getTime() - b.inicio.getTime());

  const proximos = itens.filter((i) => i.inicio.getTime() >= new Date(hoje.toDateString()).getTime()).slice(0, 10);
  const nomeDoMes = mes.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const titulo = nomeDoMes.charAt(0).toUpperCase() + nomeDoMes.slice(1);

  return (
    <div className="grid flex-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="overflow-hidden rounded-xl border border-fio bg-superficie">
        <div className="flex items-center gap-2 border-b border-fio px-4 py-3">
          <h3 className="text-corpo-lg font-semibold text-tinta">{titulo}</h3>
          {carregando && <Loader2 className="h-4 w-4 animate-spin text-tinta-fraca" aria-label="Carregando" />}
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={onHoje}
              className="foco rounded-lg border border-fio px-3 py-1.5 text-rotulo font-semibold text-tinta hover:bg-recuo"
            >
              Hoje
            </button>
            <button type="button" onClick={onAnterior} aria-label="Mês anterior" className="foco rounded-lg p-1.5 text-tinta-suave hover:bg-recuo hover:text-tinta">
              <ChevronLeft className="h-4.5 w-4.5" />
            </button>
            <button type="button" onClick={onSeguinte} aria-label="Próximo mês" className="foco rounded-lg p-1.5 text-tinta-suave hover:bg-recuo hover:text-tinta">
              <ChevronRight className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="grid min-w-[700px] grid-cols-7">
            {DIAS.map((d) => (
              <div key={d} className="px-2.5 py-2 text-rotulo font-semibold text-tinta-suave">
                {d}
              </div>
            ))}
            {dias.map((dia, i) => {
              const doMes = dia.getMonth() === mes.getMonth();
              const fimDeSemana = i % 7 >= 5;
              const eHoje = mesmoDia(dia, hoje);
              const doDia = itens.filter((it) => mesmoDia(it.inicio, dia));
              return (
                <div
                  key={i}
                  role="button"
                  tabIndex={0}
                  onClick={() => onEscolherDia(dia)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && e.target === e.currentTarget) onEscolherDia(dia);
                  }}
                  aria-label={`${dia.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}: agendar reunião`}
                  className={`foco min-h-24 cursor-pointer border-l border-t border-fio p-1.5 transition-colors duration-150 ease-out hover:bg-recuo ${
                    i % 7 === 0 ? "border-l-0" : ""
                  } ${fimDeSemana ? "bg-acento-fraco/40" : ""}`}
                >
                  <span
                    className={`mb-1 flex h-6 w-6 items-center justify-center rounded-md text-rotulo font-semibold tabular ${
                      eHoje ? "bg-acento-solido text-acento-tinta" : doMes ? "text-tinta" : "text-tinta-fraca"
                    }`}
                  >
                    {dia.getDate()}
                  </span>
                  <div className="space-y-0.5">
                    {doDia.slice(0, 3).map((it) => (
                      <Chip key={it.id} item={it} />
                    ))}
                    {doDia.length > 3 && (
                      <span className="block px-1 text-rotulo font-semibold text-tinta-suave">+{doDia.length - 3}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-fio bg-superficie">
        <h3 className="border-b border-fio px-4 py-3 text-corpo font-semibold text-tinta">Próximos</h3>
        {proximos.length === 0 ? (
          <p className="p-4 text-corpo text-tinta-suave">Nada agendado. Clique num dia do calendário para marcar.</p>
        ) : (
          <ul className="p-1.5">
            {proximos.map((it) => {
              const conteudo = (
                <>
                  <span
                    className={`w-12 shrink-0 rounded-lg py-1 text-center leading-tight ${
                      it.tipo === "retorno" ? "bg-info-fraco text-info" : "bg-acento-fraco text-acento"
                    }`}
                  >
                    <b className="block text-corpo-lg font-semibold tabular">{it.inicio.getDate()}</b>
                    <span className="text-rotulo">{it.inicio.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}</span>
                  </span>
                  <span className="min-w-0">
                    <b className="block truncate text-corpo font-semibold text-tinta">{it.titulo}</b>
                    <span className="block truncate text-rotulo text-tinta-suave">
                      {it.tipo === "retorno" ? "Retorno programado" : it.diaInteiro ? "Dia inteiro" : hora(it.inicio)}
                      {it.tipo === "reuniao" && it.meet ? " · Google Meet" : ""}
                    </span>
                  </span>
                </>
              );
              const classe = "foco flex items-center gap-3 rounded-xl p-2 hover:bg-recuo";
              return (
                <li key={it.id}>
                  {it.tipo === "retorno" ? (
                    <Link href={`/negocios/${it.negocioId}`} className={classe}>
                      {conteudo}
                    </Link>
                  ) : it.link ? (
                    <a href={it.link} target="_blank" rel="noopener noreferrer" className={classe}>
                      {conteudo}
                    </a>
                  ) : (
                    <div className={classe}>{conteudo}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Um compromisso dentro do dia (o `.ev` do Softeum): reuniao azul, retorno ciano. */
function Chip({ item }: { item: Item }) {
  const estilo =
    item.tipo === "retorno" ? "border-info bg-info-fraco text-info" : "border-acento bg-acento-fraco text-acento";
  const texto = (
    <>
      {item.tipo === "reuniao" && !item.diaInteiro && <span className="mr-1 opacity-80">{hora(item.inicio)}</span>}
      {item.tipo === "retorno" && <RotateCcw className="mr-1 inline h-3 w-3" aria-hidden />}
      {item.tipo === "reuniao" && item.meet && <Video className="mr-1 inline h-3 w-3" aria-hidden />}
      {item.titulo}
    </>
  );
  const classe = `block truncate rounded border-l-2 px-1.5 py-0.5 text-rotulo font-semibold ${estilo}`;
  if (item.tipo === "retorno") {
    return (
      <Link href={`/negocios/${item.negocioId}`} onClick={(e) => e.stopPropagation()} className={classe} title={item.titulo}>
        {texto}
      </Link>
    );
  }
  if (item.link) {
    return (
      <a href={item.link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className={classe} title={item.titulo}>
        {texto}
      </a>
    );
  }
  return (
    <span className={classe} title={item.titulo}>
      {texto}
    </span>
  );
}
