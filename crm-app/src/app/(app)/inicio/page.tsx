import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, CheckCircle2, Clock, Hourglass, PenLine, Activity, FileText } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { listarDocumentos, minhaVez, naPasta, progresso, tempoRelativo } from "@/lib/assinatura/consultas";
import { ZonaDeUpload } from "@/components/documentos/Upload";
import { Avatar, Progresso, SeloDoDocumento } from "@/components/documentos/Status";
import { Cartao, Vazio } from "@/components/ui";

export const metadata: Metadata = { title: "Início" };

function saudacao() {
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export default async function Inicio() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: eu } = await supabase.from("usuarios").select("nome, email").eq("id", user!.id).single();
  const email = eu?.email || "";
  const docs = await listarDocumentos(supabase);

  const { data: eventos } = await supabase
    .from("assin_eventos")
    .select("id, tipo, descricao, criado_em, documento:assin_documentos(id, titulo)")
    .in("tipo", ["enviado", "visualizado", "assinado", "aprovado", "recusado", "concluido", "cancelado", "expirado"])
    .order("criado_em", { ascending: false })
    .limit(8);

  const trintaDias = new Date(new Date().getTime() - 30 * 24 * 60 * 60 * 1000);
  const contadores = [
    { rotulo: "Precisa da sua ação", valor: docs.filter((d) => naPasta(d, "acao", email)).length, icone: PenLine, pasta: "acao", tom: "text-alerta bg-destaque-fraco" },
    { rotulo: "Aguardando outros", valor: docs.filter((d) => naPasta(d, "aguardando", email)).length, icone: Clock, pasta: "aguardando", tom: "text-info bg-info-fraco" },
    { rotulo: "Expirando em 7 dias", valor: docs.filter((d) => naPasta(d, "expirando", email)).length, icone: Hourglass, pasta: "expirando", tom: "text-risco bg-risco-fraco" },
    {
      rotulo: "Concluídos em 30 dias",
      valor: docs.filter((d) => d.status === "concluido" && d.concluido_em && new Date(d.concluido_em) > trintaDias).length,
      icone: CheckCircle2,
      pasta: "concluidos",
      tom: "text-ok bg-ok-fraco",
    },
  ];
  const minhaAcao = docs.filter((d) => minhaVez(d, email)).slice(0, 5);
  const recentes = docs.filter((d) => d.status !== "rascunho").slice(0, 6);
  const primeiroNome = (eu?.nome || "").split(" ")[0];

  return (
    <div className="mx-auto max-w-pagina px-4 py-8 sm:px-6">
      {/* Faixa de boas-vindas: escura, como a home do DocuSign. */}
      <section className="surge overflow-hidden rounded-2xl bg-noite text-white">
        <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div>
            <p className="text-rotulo font-medium uppercase tracking-wider text-destaque">{saudacao()}{primeiroNome ? `, ${primeiroNome}` : ""}</p>
            <h1 className="mt-2 text-display font-semibold">Envie documentos para assinar em minutos.</h1>
            <p className="mt-3 max-w-[52ch] text-corpo text-noite-tinta">
              Suba o PDF, diga quem assina e em que ordem, marque onde cada pessoa assina e acompanhe tudo em tempo real — com certificado de conclusão e trilha de auditoria.
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {contadores.map((c) => (
                <Link
                  key={c.rotulo}
                  href={`/documentos?pasta=${c.pasta}`}
                  className="foco group rounded-xl bg-white/7 p-3 transition-[background-color] duration-150 ease-out hover:bg-white/12"
                >
                  <p className="text-display font-semibold tabular">{c.valor}</p>
                  <p className="mt-1 text-rotulo text-noite-tinta group-hover:text-white">{c.rotulo}</p>
                </Link>
              ))}
            </div>
          </div>
          <div className="rounded-2xl bg-superficie p-2 text-tinta">
            <ZonaDeUpload compacta />
          </div>
        </div>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="flex flex-col gap-6">
          <Cartao preenchimento="nenhum" className="surge" style={{ ["--atraso" as string]: "60ms" }}>
            <div className="flex items-center justify-between border-b border-fio px-5 py-4">
              <h2 className="flex items-center gap-2 text-corpo-lg font-semibold">
                <PenLine className="h-4 w-4 text-alerta" aria-hidden /> Precisa da sua assinatura
              </h2>
              <Link href="/documentos?pasta=acao" className="foco rounded text-rotulo font-medium text-acento hover:underline">Ver todos</Link>
            </div>
            {minhaAcao.length === 0 ? (
              <Vazio icone={CheckCircle2} titulo="Nada esperando por você">
                Quando alguém incluir você como signatário, o documento aparece aqui.
              </Vazio>
            ) : (
              <ul className="divide-y divide-fio">
                {minhaAcao.map((d) => {
                  const vez = minhaVez(d, email)!;
                  return (
                    <li key={d.id} className="flex items-center gap-4 px-5 py-3.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-destaque-fraco text-alerta">
                        <FileText className="h-5 w-5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link href={`/documentos/${d.id}`} className="foco block truncate rounded text-corpo font-semibold text-tinta hover:underline">{d.titulo}</Link>
                        <p className="text-rotulo text-tinta-suave" suppressHydrationWarning>Enviado {tempoRelativo(d.enviado_em)}</p>
                      </div>
                      <Link
                        href={`/assinar/${vez.token}`}
                        className="foco rounded-lg bg-destaque px-4 py-2 text-corpo font-semibold text-destaque-tinta transition-[background-color] duration-150 ease-out hover:bg-destaque-hover"
                      >
                        Assinar
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Cartao>

          <Cartao preenchimento="nenhum" className="surge" style={{ ["--atraso" as string]: "120ms" }}>
            <div className="flex items-center justify-between border-b border-fio px-5 py-4">
              <h2 className="text-corpo-lg font-semibold">Envelopes recentes</h2>
              <Link href="/documentos" className="foco inline-flex items-center gap-1 rounded text-rotulo font-medium text-acento hover:underline">
                Gerenciar <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {recentes.length === 0 ? (
              <Vazio icone={FileText} titulo="Nenhum envelope enviado ainda">
                Arraste um PDF na área acima para começar.
              </Vazio>
            ) : (
              <ul className="divide-y divide-fio">
                {recentes.map((d) => {
                  const p = progresso(d);
                  return (
                    <li key={d.id}>
                      <Link href={`/documentos/${d.id}`} className="foco flex flex-wrap items-center gap-4 px-5 py-3.5 hover:bg-recuo">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-corpo font-semibold text-tinta">{d.titulo}</p>
                          <div className="mt-1 flex items-center gap-1">
                            {d.destinatarios.slice(0, 5).map((x) => (
                              <Avatar key={x.id} nome={x.nome} cor={x.cor} tamanho="sm" />
                            ))}
                            <span className="ml-1 truncate text-rotulo text-tinta-suave">
                              {d.destinatarios.map((x) => x.nome.split(" ")[0]).join(", ")}
                            </span>
                          </div>
                        </div>
                        <Progresso feitos={p.feitos} total={p.total} />
                        <div className="w-44 text-right">
                          <SeloDoDocumento status={d.status} />
                          <p className="mt-1 text-rotulo text-tinta-fraca" suppressHydrationWarning>{tempoRelativo(d.atualizado_em)}</p>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Cartao>
        </div>

        <Cartao preenchimento="nenhum" className="surge h-fit" style={{ ["--atraso" as string]: "180ms" }}>
          <div className="border-b border-fio px-5 py-4">
            <h2 className="flex items-center gap-2 text-corpo-lg font-semibold">
              <Activity className="h-4 w-4 text-acento" aria-hidden /> Atividade
            </h2>
          </div>
          {!eventos?.length ? (
            <Vazio titulo="Sem atividade ainda">Visualizações, assinaturas e recusas aparecem aqui assim que acontecem.</Vazio>
          ) : (
            <ol className="px-5 py-3">
              {eventos.map((e) => {
                const doc = e.documento as unknown as { id: string; titulo: string } | null;
                const cor =
                  e.tipo === "assinado" || e.tipo === "aprovado" || e.tipo === "concluido"
                    ? "bg-ok"
                    : e.tipo === "recusado" || e.tipo === "cancelado" || e.tipo === "expirado"
                      ? "bg-risco"
                      : e.tipo === "visualizado"
                        ? "bg-alerta"
                        : "bg-acento";
                return (
                  <li key={e.id} className="relative flex gap-3 pb-4 last:pb-1">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${cor}`} aria-hidden />
                    <div className="min-w-0">
                      <p className="text-corpo text-tinta">{e.descricao}</p>
                      <p className="text-rotulo text-tinta-suave">
                        {doc && (
                          <Link href={`/documentos/${doc.id}`} className="foco rounded font-medium text-acento hover:underline">
                            {doc.titulo}
                          </Link>
                        )}{" "}
                        · <span suppressHydrationWarning>{tempoRelativo(e.criado_em)}</span>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Cartao>
      </div>
    </div>
  );
}
