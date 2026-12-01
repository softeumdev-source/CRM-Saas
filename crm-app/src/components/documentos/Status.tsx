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

/**
 * Círculo com as iniciais. Neutro e por token (legível nos dois temas, como o
 * resto do app); a cor do destinatário fica só no pontinho, porque é ela que
 * liga a pessoa aos campos dela no PDF. O anel na cor da superfície separa os
 * círculos quando eles se sobrepõem numa pilha.
 */
export function Avatar({
  nome,
  cor,
  tamanho = "md",
  ponto = true,
}: {
  nome: string;
  cor: number;
  tamanho?: "sm" | "md";
  /** O pontinho na cor do destinatário. Desligue em pilhas, onde ele só polui. */
  ponto?: boolean;
}) {
  const c = corDoDestinatario(cor);
  const sm = tamanho === "sm";
  return (
    <span
      title={nome}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full bg-recuo font-semibold text-tinta ring-2 ring-superficie ${sm ? "h-6 w-6 text-[10px]" : "h-9 w-9 text-rotulo"}`}
    >
      <span aria-hidden>{iniciais(nome)}</span>
      {ponto && (
      <span
        aria-hidden
        className={`absolute rounded-full ring-2 ring-superficie ${sm ? "-bottom-0.5 -right-0.5 h-2 w-2" : "bottom-0 right-0 h-2.5 w-2.5"}`}
        style={{ background: c.borda }}
      />
      )}
    </span>
  );
}

/** "2 de 3 concluíram" com uma barra fina. */
export function Progresso({ feitos, total }: { feitos: number; total: number }) {
  const pct = total ? Math.round((feitos / total) * 100) : 0;
  return (
    <div className="min-w-28">
      <div className="h-1 w-full overflow-hidden rounded-full bg-fio" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-tinta" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-rotulo text-tinta-suave tabular">
        {feitos} de {total} concluíram
      </p>
    </div>
  );
}
