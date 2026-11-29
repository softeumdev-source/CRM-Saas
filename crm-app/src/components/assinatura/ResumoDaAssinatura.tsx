import { Ban, CheckCircle2, Clock } from "lucide-react";

/**
 * A situação de um envelope numa linha só, para ninguém precisar ler a lista
 * de signatários para saber se falta alguém:
 *
 * - "Assinado por todos em 29/11/2026" (verde)
 * - "Aguardando assinatura de Marina Costa · 1 de 2 assinaturas" (âmbar)
 * - "Cancelado" (cinza)
 *
 * A bolinha por signatário mostra a fila: cheia = assinou, aberta = falta.
 */
type Sig = { nome: string; status: string | null; ordem: number | null; assinado_em?: string | null };

export function situacaoDoEnvelope(status: string | null | undefined, signatarios: Sig[]) {
  const fila = [...signatarios].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const assinados = fila.filter((s) => s.status === "assinado");
  const daVez = fila.find((s) => s.status !== "assinado") ?? null;
  const concluido = status === "concluido" || (fila.length > 0 && assinados.length === fila.length);
  const ultima = assinados
    .map((s) => s.assinado_em)
    .filter(Boolean)
    .sort()
    .at(-1);
  return { fila, assinados, daVez, concluido, cancelado: status === "cancelado", ultima: ultima ?? null };
}

export function ResumoDaAssinatura({
  status,
  signatarios,
  compacto = false,
}: {
  status: string | null | undefined;
  signatarios: Sig[];
  compacto?: boolean;
}) {
  const s = situacaoDoEnvelope(status, signatarios);
  const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "");

  const [tom, Icone, texto] = s.cancelado
    ? (["bg-recuo text-tinta-suave", Ban, "Cancelado"] as const)
    : s.concluido
      ? (["bg-ok-fraco text-ok", CheckCircle2, `Assinado por todos${s.ultima ? ` em ${data(s.ultima)}` : ""}`] as const)
      : ([
          "bg-alerta-fraco text-alerta",
          Clock,
          `Aguardando assinatura de ${s.daVez?.nome ?? "—"}${s.daVez?.status === "visualizado" ? " (já abriu)" : ""}`,
        ] as const);

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl px-3 py-2 ${tom}`}>
      <span className={`flex min-w-0 items-center gap-1.5 font-semibold ${compacto ? "text-rotulo" : "text-corpo"}`}>
        <Icone className="h-4 w-4 shrink-0" aria-hidden />
        <span className="truncate">{texto}</span>
      </span>
      {!s.cancelado && s.fila.length > 0 && (
        <span className="ml-auto flex items-center gap-1.5 text-rotulo font-medium">
          <span className="flex gap-1" aria-hidden>
            {s.fila.map((x, i) => (
              <span
                key={i}
                title={`${x.nome}: ${x.status === "assinado" ? "assinou" : "falta"}`}
                className={`h-2.5 w-2.5 rounded-full border-2 border-current ${x.status === "assinado" ? "bg-current" : ""}`}
              />
            ))}
          </span>
          {s.assinados.length} de {s.fila.length} assinaturas
        </span>
      )}
    </div>
  );
}
