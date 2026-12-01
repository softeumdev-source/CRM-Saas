"use client";

import { useMemo, useState } from "react";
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
} from "lucide-react";
import { PASTAS, type Pasta } from "@/lib/types";
import { minhaVez, naPasta, progresso, tempoRelativo, type DocumentoResumo } from "@/lib/assinatura/consultas";
import { Avatar, Progresso, SeloDoDocumento } from "@/components/documentos/Status";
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

async function postar(url: string, metodo = "POST") {
  const r = await fetch(url, { method: metodo });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Falha na operação.");
  return d;
}

function MenuDaLinha({ d, aoMudar }: { d: DocumentoResumo; aoMudar: (msg: string) => void }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [apagar, setApagar] = useState(false);
  const podeApagar = d.status !== "enviado" && d.status !== "concluido";

  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setAberto(false)}>
      <button
        type="button"
        aria-label="Mais ações"
        aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}
        className="foco rounded-lg p-2 text-tinta-suave hover:bg-recuo hover:text-tinta"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </button>
      {aberto && (
        <div role="menu" className="absolute right-0 top-10 z-20 w-52 rounded-xl border border-fio bg-superficie p-1.5 shadow-flutuante">
          <Link role="menuitem" href={`/documentos/${d.id}`} className="foco flex items-center gap-2 rounded-lg px-3 py-2 text-corpo hover:bg-recuo">
            <Eye className="h-4 w-4 text-tinta-suave" aria-hidden /> Ver detalhes
          </Link>
          <a role="menuitem" href={`/api/documentos/${d.id}/arquivo?baixar=1${d.status === "concluido" ? "&tipo=assinado" : ""}`} className="foco flex items-center gap-2 rounded-lg px-3 py-2 text-corpo hover:bg-recuo">
            <Download className="h-4 w-4 text-tinta-suave" aria-hidden /> Baixar PDF
          </a>
          <button
            role="menuitem"
            type="button"
            className="foco flex w-full items-center gap-2 rounded-lg px-3 py-2 text-corpo hover:bg-recuo"
            onClick={async () => {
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
            <button role="menuitem" type="button" onClick={() => setApagar(true)} className="foco flex w-full items-center gap-2 rounded-lg px-3 py-2 text-corpo text-risco hover:bg-risco-fraco">
              <Trash2 className="h-4 w-4" aria-hidden /> Apagar
            </button>
          )}
        </div>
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

function AcaoPrincipal({ d, meuEmail, aoMudar }: { d: DocumentoResumo; meuEmail: string; aoMudar: (m: string) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const vez = minhaVez(d, meuEmail);
  const base = "foco inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-rotulo font-semibold transition-[background-color] duration-150 ease-out";
  if (vez)
    return (
      <Link href={`/assinar/${vez.token}`} className={`${base} bg-destaque text-destaque-tinta hover:bg-destaque-hover`}>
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

  return (
    <div className="mx-auto max-w-pagina px-4 pb-12 pt-4 sm:px-6">
      {/* Cabeçalho no estilo Luma: título grande e fino, busca em pílula à direita. */}
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <p className="text-rotulo text-tinta-suave">{documentos.length} {documentos.length === 1 ? "envelope" : "envelopes"}</p>
          <h1 className="mt-1 text-5xl font-light leading-none tracking-tight">Envelopes</h1>
        </div>
        <div className="relative ml-auto w-full sm:w-80">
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
      </div>

      {/* Pastas em pílula, como a navegação do Luma. */}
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
                <span
                  className={`rounded-full px-1.5 text-[11px] tabular ${
                    p.id === "acao" ? "bg-destaque font-semibold text-destaque-tinta" : ativa ? "bg-white/15" : "bg-recuo"
                  }`}
                >
                  {contagem[p.id]}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <section className="mt-4 min-w-0">
        {aviso && (
          <p role="status" className="mb-3 rounded-lg bg-acento-fraco px-3 py-2 text-rotulo font-medium text-acento">
            {aviso}
          </p>
        )}

        <div className="overflow-hidden rounded-3xl bg-superficie shadow-cartao">
          {visiveis.length === 0 ? (
            <Vazio icone={FileText} titulo={busca ? "Nada encontrado" : "Nenhum envelope nesta pasta"}>
              {busca ? "Tente outro termo de busca." : "Use “Novo envelope” no topo para enviar um PDF."}
            </Vazio>
          ) : (
            <table className="w-full text-left">
              <thead className="hidden border-b border-fio text-rotulo font-medium text-tinta-fraca md:table-header-group">
                <tr>
                  <th className="px-6 py-4">Assunto</th>
                  <th className="px-3 py-3">Situação</th>
                  <th className="px-3 py-3">Última alteração</th>
                  <th className="px-5 py-3 text-right">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-fio">
                {visiveis.map((d) => {
                  const p = progresso(d);
                  return (
                    <tr key={d.id} className="flex flex-col gap-2 px-5 py-4 transition-[background-color] duration-150 hover:bg-recuo/60 md:table-row md:p-0">
                      <td className="md:px-5 md:py-3.5">
                        <Link href={d.status === "rascunho" ? `/documentos/${d.id}/preparar` : `/documentos/${d.id}`} className="foco block rounded">
                          <span className="block max-w-[46ch] truncate text-corpo font-semibold text-tinta hover:underline">{d.titulo}</span>
                          <span className="mt-1.5 flex items-center gap-2">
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
                            <span className="max-w-[40ch] truncate text-rotulo text-tinta-suave">
                              {d.destinatarios.length ? `Para: ${d.destinatarios.map((x) => x.nome).join(", ")}` : "Sem destinatários"}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="md:px-3 md:py-3.5">
                        <div className="flex flex-wrap items-center gap-3 md:block">
                          <SeloDoDocumento status={d.status} />
                          {d.status !== "rascunho" && p.total > 0 && (
                            <div className="md:mt-2">
                              <Progresso feitos={p.feitos} total={p.total} />
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="text-rotulo text-tinta-suave md:px-3 md:py-3.5" suppressHydrationWarning>
                        {tempoRelativo(d.atualizado_em)}
                      </td>
                      <td className="md:px-5 md:py-3.5">
                        <div className="flex items-center gap-1 md:justify-end">
                          <AcaoPrincipal d={d} meuEmail={meuEmail} aoMudar={avisar} />
                          <MenuDaLinha d={d} aoMudar={avisar} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
