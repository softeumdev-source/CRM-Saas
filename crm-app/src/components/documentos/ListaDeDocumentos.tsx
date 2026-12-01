"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Inbox,
  PenLine,
  Clock,
  Hourglass,
  CheckCircle2,
  FilePen,
  XCircle,
  Download,
  BellRing,
  FileText,
  MoreHorizontal,
  Copy,
  Trash2,
  Eye,
  LayoutGrid,
  Rows3,
} from "lucide-react";
import { PASTAS, type Pasta } from "@/lib/types";
import { minhaVez, naPasta, progresso, tempoRelativo, type DocumentoResumo } from "@/lib/assinatura/consultas";
import { Avatar, SeloDoDocumento } from "@/components/documentos/Status";
import { useSincronizacao } from "@/lib/supabase/realtime";
import { Confirmar, Vazio } from "@/components/ui";

const ICONE_PASTA: Record<Pasta, React.ComponentType<{ className?: string }>> = {
  todos: Inbox,
  acao: PenLine,
  aguardando: Clock,
  expirando: Hourglass,
  concluidos: CheckCircle2,
  rascunhos: FilePen,
  recusados: XCircle,
};

type Ordem = "recentes" | "az" | "prazo";

/** Um ponto por pessoa que assina: preenchido quando já assinou. */
function Pontos({ d }: { d: DocumentoResumo }) {
  const quem = d.destinatarios.filter((x) => x.papel !== "copia");
  if (!quem.length) return <span className="text-rotulo text-tinta-fraca">—</span>;
  return (
    <span className="flex items-center gap-1" aria-label={`${progresso(d).feitos} de ${quem.length} concluíram`}>
      {quem.slice(0, 8).map((x) => (
        <i key={x.id} title={`${x.nome}: ${x.status === "assinado" ? "assinou" : "pendente"}`} className={`h-2 w-2 rounded-full ${x.status === "assinado" ? "bg-tinta" : x.status === "recusado" ? "bg-risco" : "border border-fio-forte"}`} />
      ))}
      <span className="ml-1.5 text-rotulo text-tinta-suave tabular">
        {progresso(d).feitos}/{quem.length}
      </span>
    </span>
  );
}

async function postar(url: string, metodo = "POST") {
  const r = await fetch(url, { method: metodo });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Falha na operação.");
  return d;
}

/**
 * O menu "…" de cada envelope. Ele é desenhado no <body> (portal) com posição
 * fixa: dentro da linha/cartão ele ficava ATRÁS do item seguinte (cada item tem
 * animação de entrada, que cria sua própria camada) e era cortado no cartão
 * rosa (que tem overflow escondido por causa do brilho).
 */
function MenuDaLinha({ d, aoMudar }: { d: DocumentoResumo; aoMudar: (msg: string) => void }) {
  const router = useRouter();
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const [apagar, setApagar] = useState(false);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const podeApagar = d.status !== "enviado" && d.status !== "concluido";
  const aberto = pos !== null;

  const abrir = () => {
    const r = botaoRef.current?.getBoundingClientRect();
    if (!r) return;
    const right = window.innerWidth - r.right;
    // Sem espaço embaixo, abre para cima.
    setPos(r.bottom + 220 > window.innerHeight ? { bottom: window.innerHeight - r.top + 6, right } : { top: r.bottom + 6, right });
  };

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (!menuRef.current?.contains(alvo) && !botaoRef.current?.contains(alvo)) setPos(null);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPos(null);
        botaoRef.current?.focus();
      }
    };
    const fechar = () => setPos(null);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    window.addEventListener("scroll", fechar, true);
    window.addEventListener("resize", fechar);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
      window.removeEventListener("scroll", fechar, true);
      window.removeEventListener("resize", fechar);
    };
  }, [aberto]);

  return (
    <div className="relative">
      <button
        ref={botaoRef}
        type="button"
        aria-label="Mais ações"
        aria-expanded={aberto}
        aria-haspopup="menu"
        onClick={() => (aberto ? setPos(null) : abrir())}
        className="foco flex h-8 w-8 items-center justify-center rounded-full text-tinta-suave hover:bg-recuo hover:text-tinta"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </button>
      {aberto &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            className="fixed z-50 w-52 rounded-3xl bg-superficie p-1.5 text-tinta shadow-flutuante ring-1 ring-fio"
            style={{ top: pos.top, bottom: pos.bottom, right: pos.right }}
          >
            <Link role="menuitem" href={`/documentos/${d.id}`} onClick={() => setPos(null)} className="foco flex items-center gap-2 rounded-full px-3 py-2 text-corpo hover:bg-recuo">
              <Eye className="h-4 w-4 text-tinta-suave" aria-hidden /> Ver detalhes
            </Link>
            <a role="menuitem" href={`/api/documentos/${d.id}/arquivo?baixar=1${d.status === "concluido" ? "&tipo=assinado" : ""}`} onClick={() => setPos(null)} className="foco flex items-center gap-2 rounded-full px-3 py-2 text-corpo hover:bg-recuo">
              <Download className="h-4 w-4 text-tinta-suave" aria-hidden /> Baixar PDF
            </a>
            <button
              role="menuitem"
              type="button"
              className="foco flex w-full items-center gap-2 rounded-full px-3 py-2 text-corpo hover:bg-recuo"
              onClick={async () => {
                setPos(null);
                try {
                  const r = await postar(`/api/documentos/${d.id}/duplicar`);
                  router.push(`/documentos/${r.id}/preparar`);
                } catch (e) {
                  aoMudar(e instanceof Error ? e.message : "Falha");
                }
              }}
            >
              <Copy className="h-4 w-4 text-tinta-suave" aria-hidden /> Usar novamente
            </button>
            {podeApagar && (
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setPos(null);
                  setApagar(true);
                }}
                className="foco flex w-full items-center gap-2 rounded-full px-3 py-2 text-corpo text-risco hover:bg-risco-fraco"
              >
                <Trash2 className="h-4 w-4" aria-hidden /> Apagar
              </button>
            )}
          </div>,
          document.body,
        )}
      <Confirmar
        aberto={apagar}
        aoFechar={() => setApagar(false)}
        titulo="Apagar envelope?"
        descricao={`"${d.titulo}" e o PDF serão apagados para sempre.`}
        rotuloConfirmar="Apagar"
        aoConfirmar={async () => {
          try {
            await postar(`/api/documentos/${d.id}`, "DELETE");
          } catch (e) {
            return e instanceof Error ? e.message : "Falha ao apagar.";
          }
          aoMudar("Envelope apagado.");
          router.refresh();
        }}
      />
    </div>
  );
}

function AcaoPrincipal({
  d,
  meuEmail,
  aoMudar,
  sobreRosa = false,
}: {
  d: DocumentoResumo;
  meuEmail: string;
  aoMudar: (m: string) => void;
  /** No cartão rosa de destaque o botão de assinar fica branco, senão some. */
  sobreRosa?: boolean;
}) {
  const [ocupado, setOcupado] = useState(false);
  const vez = minhaVez(d, meuEmail);
  const base = "foco inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-rotulo font-semibold transition-[background-color] duration-150 ease-out";
  if (vez)
    return (
      <Link href={`/assinar/${vez.token}`} className={`${base} ${sobreRosa ? "bg-white/85 text-noite hover:bg-white" : "bg-destaque text-destaque-tinta hover:bg-destaque-hover"}`}>
        <PenLine className="h-3.5 w-3.5" aria-hidden /> Assinar
      </Link>
    );
  if (d.status === "rascunho")
    return (
      <Link href={`/documentos/${d.id}/preparar`} className={`${base} bg-acento-fraco text-acento hover:bg-fio`}>
        <FilePen className="h-3.5 w-3.5" aria-hidden /> Continuar
      </Link>
    );
  if (d.status === "concluido")
    return (
      <a href={`/api/documentos/${d.id}/arquivo?tipo=assinado&baixar=1`} className={`${base} bg-recuo text-tinta hover:bg-fio`}>
        <Download className="h-3.5 w-3.5" aria-hidden /> Baixar
      </a>
    );
  if (d.status === "enviado")
    return (
      <button
        type="button"
        disabled={ocupado}
        className={`${base} bg-recuo text-tinta hover:bg-fio disabled:opacity-60`}
        onClick={async () => {
          setOcupado(true);
          try {
            const r = await postar(`/api/documentos/${d.id}/lembrete`);
            aoMudar(`Lembrete enviado para ${r.enviados} pessoa(s).`);
          } catch (e) {
            aoMudar(e instanceof Error ? e.message : "Falha");
          } finally {
            setOcupado(false);
          }
        }}
      >
        <BellRing className="h-3.5 w-3.5" aria-hidden /> Lembrar
      </button>
    );
  return (
    <Link href={`/documentos/${d.id}`} className={`${base} bg-recuo text-tinta hover:bg-fio`}>
      <Eye className="h-3.5 w-3.5" aria-hidden /> Ver
    </Link>
  );
}

export function ListaDeDocumentos({
  documentos,
  meuEmail,
  pastaInicial,
  buscaInicial,
}: {
  documentos: DocumentoResumo[];
  meuEmail: string;
  pastaInicial: Pasta;
  buscaInicial: string;
}) {
  const router = useRouter();
  const [pasta, setPasta] = useState<Pasta>(pastaInicial);
  const [busca, setBusca] = useState(buscaInicial);
  const [aviso, setAviso] = useState<string | null>(null);
  const [vista, setVista] = useState<"lista" | "cartoes">("lista");
  const [ordem, setOrdem] = useState<Ordem>("recentes");

  useSincronizacao(() => router.refresh(), {
    canal: "lista-documentos",
    tabelas: [{ tabela: "assin_documentos" }, { tabela: "assin_destinatarios" }],
  });

  const contagem = useMemo(
    () => Object.fromEntries(PASTAS.map((p) => [p.id, documentos.filter((d) => naPasta(d, p.id, meuEmail)).length])) as Record<Pasta, number>,
    [documentos, meuEmail],
  );

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return documentos.filter(
      (d) =>
        naPasta(d, pasta, meuEmail) &&
        (!termo ||
          d.titulo.toLowerCase().includes(termo) ||
          d.arquivo_nome.toLowerCase().includes(termo) ||
          d.destinatarios.some((x) => x.nome.toLowerCase().includes(termo) || x.email.toLowerCase().includes(termo))),
    );
  }, [documentos, pasta, busca, meuEmail]);

  const avisar = (m: string) => {
    setAviso(m);
    setTimeout(() => setAviso(null), 4000);
  };

  const trocarPasta = (p: Pasta) => {
    setPasta(p);
    const u = new URL(window.location.href);
    u.searchParams.set("pasta", p);
    window.history.replaceState(null, "", u);
  };

  const ordenados = useMemo(() => {
    const lista = [...visiveis];
    if (ordem === "az") lista.sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"));
    else if (ordem === "prazo")
      lista.sort((a, b) => (a.expira_em ? new Date(a.expira_em).getTime() : Infinity) - (b.expira_em ? new Date(b.expira_em).getTime() : Infinity));
    else lista.sort((a, b) => new Date(b.atualizado_em).getTime() - new Date(a.atualizado_em).getTime());
    return lista;
  }, [visiveis, ordem]);

  // Os quatro atalhos grandes do topo (os cartões de métrica do Luma).
  const atalhos: { id: Pasta; rotulo: string; destaque?: boolean }[] = [
    { id: "acao", rotulo: "Precisa da minha ação", destaque: true },
    { id: "aguardando", rotulo: "Aguardando outros" },
    { id: "concluidos", rotulo: "Concluídos" },
    { id: "rascunhos", rotulo: "Rascunhos" },
  ];

  const linkDo = (d: DocumentoResumo) => (d.status === "rascunho" ? `/documentos/${d.id}/preparar` : `/documentos/${d.id}`);

  return (
    <div className="mx-auto max-w-pagina px-4 pb-12 pt-4 sm:px-6">
      {/* ===== Cabeçalho: título grande, busca e controles em pílula ===== */}
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <p className="text-rotulo text-tinta-suave">{documentos.length} {documentos.length === 1 ? "envelope" : "envelopes"}</p>
          <h1 className="mt-1 text-5xl font-light leading-none tracking-tight">Envelopes</h1>
        </div>
        <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-fraca" aria-hidden />
            <label htmlFor="busca-docs" className="sr-only">Buscar envelopes</label>
            <input
              id="busca-docs"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por título, pessoa ou e-mail"
              className="foco h-11 w-full rounded-full bg-superficie pl-10 pr-4 text-corpo shadow-cartao placeholder:text-tinta-fraca"
            />
          </div>
          <label className="sr-only" htmlFor="ordem-docs">Ordenar</label>
          <select
            id="ordem-docs"
            value={ordem}
            onChange={(e) => setOrdem(e.target.value as Ordem)}
            className="foco h-11 rounded-full bg-superficie px-4 text-rotulo font-medium text-tinta shadow-cartao"
          >
            <option value="recentes">Mais recentes</option>
            <option value="az">Título (A–Z)</option>
            <option value="prazo">Prazo mais próximo</option>
          </select>
          <div className="flex h-11 items-center gap-1 rounded-full bg-superficie p-1 shadow-cartao" role="radiogroup" aria-label="Visualização">
            {([
              ["lista", Rows3, "Lista"],
              ["cartoes", LayoutGrid, "Cartões"],
            ] as const).map(([v, Icone, r]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={vista === v}
                title={r}
                onClick={() => setVista(v)}
                className={`foco flex h-9 w-9 items-center justify-center rounded-full transition-[background-color,color] duration-150 ease-out ${vista === v ? "bg-acento-solido text-acento-tinta" : "text-tinta-suave hover:text-tinta"}`}
              >
                <Icone className="h-4 w-4" aria-hidden />
                <span className="sr-only">{r}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ===== Atalhos grandes ===== */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {atalhos.map((a) => {
          const ativo = pasta === a.id;
          const rosa = a.destaque && contagem[a.id] > 0;
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => trocarPasta(ativo ? "todos" : a.id)}
              aria-pressed={ativo}
              className={`foco flex min-h-32 flex-col rounded-3xl p-5 text-left transition-[transform,box-shadow] duration-150 ease-out hover:-translate-y-0.5 ${
                rosa ? "cartao-destaque" : "bg-superficie shadow-cartao"
              } ${ativo ? "ring-2 ring-tinta" : ""}`}
            >
              <span className={`flex items-center justify-between text-rotulo ${rosa ? "font-medium" : "text-tinta-suave"}`}>
                {a.rotulo}
                {(() => {
                  const Icone = ICONE_PASTA[a.id];
                  return <Icone className="h-4 w-4" aria-hidden />;
                })()}
              </span>
              <span className="mt-auto text-5xl font-light leading-none tracking-tight tabular">{contagem[a.id]}</span>
            </button>
          );
        })}
      </div>

      {/* ===== Todas as pastas em pílula ===== */}
      <nav aria-label="Pastas" className="mt-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-superficie p-1 shadow-cartao">
        {PASTAS.map((p) => {
          const Icone = ICONE_PASTA[p.id];
          const ativa = pasta === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => trocarPasta(p.id)}
              aria-current={ativa ? "true" : undefined}
              className={[
                "foco flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-rotulo font-medium transition-[background-color,color] duration-150 ease-out",
                ativa ? "bg-acento-solido text-acento-tinta" : "text-tinta-suave hover:bg-recuo hover:text-tinta",
              ].join(" ")}
            >
              <Icone className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="whitespace-nowrap">{p.rotulo}</span>
              {contagem[p.id] > 0 && (
                <span className={`rounded-full px-1.5 text-[11px] tabular ${p.id === "acao" ? "bg-destaque font-semibold text-destaque-tinta" : ativa ? "bg-white/15" : "bg-recuo"}`}>
                  {contagem[p.id]}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {aviso && (
        <p role="status" className="mt-4 w-fit rounded-full bg-tinta px-4 py-2 text-rotulo font-medium text-fundo">
          {aviso}
        </p>
      )}

      <section className="mt-4 min-w-0">
        {ordenados.length === 0 ? (
          <div className="rounded-3xl bg-superficie shadow-cartao">
            <Vazio icone={FileText} titulo={busca ? "Nada encontrado" : "Nenhum envelope nesta pasta"}>
              {busca ? "Tente outro termo de busca." : "Use “Novo envelope” no topo para enviar um PDF."}
            </Vazio>
          </div>
        ) : vista === "lista" ? (
          /* ----- Lista: cada envelope numa linha arredondada ----- */
          <ul className="flex flex-col gap-2">
            {ordenados.map((d, i) => {
              const vez = minhaVez(d, meuEmail);
              return (
                <li
                  key={d.id}
                  className="surge grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-3xl bg-superficie py-3 pl-3 pr-3 shadow-cartao transition-[box-shadow] duration-150 ease-out hover:shadow-flutuante md:grid-cols-[auto_minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_7rem_auto]"
                  style={{ ["--atraso" as string]: `${Math.min(i, 10) * 25}ms` }}
                >
                  <span className={`flex h-11 w-11 items-center justify-center rounded-full ${vez ? "bg-destaque text-destaque-tinta" : "bg-recuo text-tinta-suave"}`}>
                    {vez ? <PenLine className="h-4 w-4" aria-hidden /> : <FileText className="h-4 w-4" aria-hidden />}
                  </span>
                  <Link href={linkDo(d)} className="foco min-w-0 rounded-xl">
                    <span className="block truncate text-corpo font-medium text-tinta hover:underline">{d.titulo}</span>
                    <span className="mt-1 flex items-center gap-2">
                      {d.destinatarios.length > 0 && (
                        <span className="flex -space-x-1.5">
                          {d.destinatarios.slice(0, 4).map((x) => (
                            <Avatar key={x.id} nome={x.nome} cor={x.cor} tamanho="sm" ponto={false} />
                          ))}
                          {d.destinatarios.length > 4 && (
                            <span className="relative inline-flex h-6 w-6 items-center justify-center rounded-full bg-tinta text-[10px] font-semibold text-fundo ring-2 ring-superficie tabular">
                              +{d.destinatarios.length - 4}
                            </span>
                          )}
                        </span>
                      )}
                      <span className="truncate text-rotulo text-tinta-suave">
                        {d.destinatarios.length ? d.destinatarios.map((x) => x.nome.split(" ")[0]).join(", ") : "Sem destinatários"}
                      </span>
                    </span>
                  </Link>
                  <span className="hidden md:block"><SeloDoDocumento status={d.status} /></span>
                  <span className="hidden md:block">{d.status !== "rascunho" && <Pontos d={d} />}</span>
                  <span className="hidden text-rotulo text-tinta-fraca md:block" suppressHydrationWarning>{tempoRelativo(d.atualizado_em)}</span>
                  <span className="flex items-center gap-1">
                    <AcaoPrincipal d={d} meuEmail={meuEmail} aoMudar={avisar} />
                    <MenuDaLinha d={d} aoMudar={avisar} />
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          /* ----- Cartões: grade, com a vez de assinar em rosa ----- */
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {ordenados.map((d, i) => {
              const vez = minhaVez(d, meuEmail);
              const p = progresso(d);
              return (
                <li
                  key={d.id}
                  className={`surge flex min-h-56 flex-col rounded-3xl p-5 ${vez ? "cartao-destaque" : "bg-superficie shadow-cartao"}`}
                  style={{ ["--atraso" as string]: `${Math.min(i, 12) * 30}ms` }}
                >
                  <span className="flex items-start justify-between gap-2">
                    <SeloDoDocumento status={d.status} />
                    <MenuDaLinha d={d} aoMudar={avisar} />
                  </span>
                  <Link href={linkDo(d)} className="foco mt-3 line-clamp-2 rounded-xl text-corpo-lg font-medium leading-snug hover:underline">
                    {d.titulo}
                  </Link>
                  <span className={`mt-1 text-rotulo ${vez ? "" : "text-tinta-fraca"}`} suppressHydrationWarning>{tempoRelativo(d.atualizado_em)}</span>
                  <span className="mt-auto flex items-end justify-between gap-3 pt-5">
                    {d.status === "rascunho" ? (
                      <span className={`text-rotulo ${vez ? "" : "text-tinta-suave"}`}>Rascunho</span>
                    ) : (
                      <span className="text-4xl font-light leading-none tracking-tight tabular">
                        {p.feitos}
                        <span className={`ml-1 text-rotulo font-normal tracking-normal ${vez ? "" : "text-tinta-fraca"}`}>/ {p.total}</span>
                      </span>
                    )}
                    <AcaoPrincipal d={d} meuEmail={meuEmail} aoMudar={avisar} sobreRosa={!!vez} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
