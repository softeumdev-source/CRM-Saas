"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Search } from "lucide-react";

/**
 * A moldura de cada tela no padrao do Softeum CRM:
 *
 * - `BarraDoTopo`: a faixa branca de cima, com o nome da tela, a busca e as
 *   acoes. A busca padrao procura no CRM inteiro (Lista de Leads); a tela que
 *   filtra o que ja mostra passa `busca` propria.
 * - `CabecalhoDaPagina`: titulo grande, uma frase do que a tela faz e a acao
 *   principal a direita.
 */
export function BarraDoTopo({
  titulo,
  busca,
  acoes,
}: {
  titulo: string;
  busca?: { valor: string; aoMudar: (v: string) => void; placeholder?: string };
  acoes?: React.ReactNode;
}) {
  const router = useRouter();
  const [termo, setTermo] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-fio bg-superficie px-4 py-3 sm:px-6">
      <h1 className="min-w-36 text-corpo-lg font-semibold text-tinta">{titulo}</h1>
      <form
        role="search"
        className="relative min-w-60 max-w-[420px] flex-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busca && termo.trim()) router.push(`/lista?q=${encodeURIComponent(termo.trim())}`);
        }}
      >
        <label className="sr-only" htmlFor="busca-do-topo">
          Buscar
        </label>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-fraca" />
        <input
          id="busca-do-topo"
          value={busca ? busca.valor : termo}
          onChange={(e) => (busca ? busca.aoMudar(e.target.value) : setTermo(e.target.value))}
          placeholder={busca?.placeholder ?? "Buscar empresa, contato ou e-mail"}
          className="foco w-full rounded-lg border border-transparent bg-recuo py-2 pl-9 pr-3 text-corpo text-tinta transition-colors duration-150 ease-out placeholder:text-tinta-fraca focus:border-acento focus:bg-superficie"
        />
      </form>
      <div className="ml-auto flex items-center gap-2">
        <Link
          href="/agenda"
          title="Agenda"
          aria-label="Agenda"
          className="foco inline-flex h-9 w-9 items-center justify-center rounded-lg text-tinta-suave hover:bg-recuo hover:text-tinta pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        >
          <CalendarDays className="h-4.5 w-4.5" />
        </Link>
        {acoes}
      </div>
    </div>
  );
}

export function CabecalhoDaPagina({
  titulo,
  descricao,
  acoes,
}: {
  titulo: string;
  descricao?: React.ReactNode;
  acoes?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-titulo font-semibold text-tinta">{titulo}</h2>
        {descricao && <p className="mt-1 max-w-[72ch] text-corpo text-tinta-suave">{descricao}</p>}
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </div>
  );
}
