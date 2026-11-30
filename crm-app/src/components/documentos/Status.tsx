import { CheckCircle2, Clock, FilePen, XCircle, Ban, Hourglass, Eye, Send, CircleDashed } from "lucide-react";
import { Selo } from "@/components/ui";
import {
  ROTULO_STATUS_DESTINATARIO,
  ROTULO_STATUS_DOCUMENTO,
  TOM_STATUS_DOCUMENTO,
  corDoDestinatario,
  type StatusDestinatario,
  type StatusDocumento,
} from "@/lib/types";

const ICONE_DOC: Record<StatusDocumento, React.ComponentType<{ className?: string }>> = {
  rascunho: FilePen,
  enviado: Clock,
  concluido: CheckCircle2,
  recusado: XCircle,
  cancelado: Ban,
  expirado: Hourglass,
};

export function SeloDoDocumento({ status }: { status: string }) {
  const s = (status in ROTULO_STATUS_DOCUMENTO ? status : "rascunho") as StatusDocumento;
  return (
    <Selo tom={TOM_STATUS_DOCUMENTO[s] === "neutro" ? "neutro" : TOM_STATUS_DOCUMENTO[s]} icone={ICONE_DOC[s]}>
      {ROTULO_STATUS_DOCUMENTO[s]}
    </Selo>
  );
}

const ICONE_DEST: Record<StatusDestinatario, React.ComponentType<{ className?: string }>> = {
  aguardando: CircleDashed,
  pendente: Send,
  visualizado: Eye,
  assinado: CheckCircle2,
  recusado: XCircle,
};
const TOM_DEST = { aguardando: "neutro", pendente: "info", visualizado: "alerta", assinado: "ok", recusado: "risco" } as const;

export function SeloDoDestinatario({ status, papel }: { status: string; papel?: string }) {
  const s = (status in ROTULO_STATUS_DESTINATARIO ? status : "aguardando") as StatusDestinatario;
  const rotulo = s === "assinado" && papel === "aprovar" ? "Aprovou" : ROTULO_STATUS_DESTINATARIO[s];
  return (
    <Selo tom={TOM_DEST[s]} icone={ICONE_DEST[s]}>
      {rotulo}
    </Selo>
  );
}

export function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] || "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase() || "?";
}

export function Avatar({ nome, cor, tamanho = "md" }: { nome: string; cor: number; tamanho?: "sm" | "md" }) {
  const c = corDoDestinatario(cor);
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${tamanho === "sm" ? "h-6 w-6 text-[10px]" : "h-9 w-9 text-rotulo"}`}
      style={{ background: c.fundo, color: c.tinta, boxShadow: `inset 0 0 0 1.5px ${c.borda}` }}
    >
      {iniciais(nome)}
    </span>
  );
}

/** "2 de 3 concluíram" com uma barra fina. */
export function Progresso({ feitos, total }: { feitos: number; total: number }) {
  const pct = total ? Math.round((feitos / total) * 100) : 0;
  return (
    <div className="min-w-28">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-recuo" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${feitos === total && total > 0 ? "bg-ok" : "bg-acento"}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-rotulo text-tinta-suave tabular">
        {feitos} de {total} concluíram
      </p>
    </div>
  );
}
