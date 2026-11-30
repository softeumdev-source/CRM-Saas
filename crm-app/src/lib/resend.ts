import { Resend } from "resend";
import { mensagemDoErro } from "@/lib/erros";

export function temResendConfigurado(): boolean {
  return !!process.env.RESEND_API_KEY;
}

export interface EmailResult {
  sent: boolean;
  skipped: boolean;
  id?: string;
  error?: string;
  remetenteTest?: boolean;
}

export function podeReceberResposta(email: string | null | undefined): boolean {
  const e = (email || "").trim().toLowerCase();
  if (!e || !e.includes("@")) return false;
  return !e.endsWith(".invalid") && !e.endsWith(".local") && !e.endsWith(".example");
}

export async function enviarEmail(params: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string | null;
  nomeDoRemetente?: string | null;
  anexos?: { nome: string; conteudo: Buffer }[];
}): Promise<EmailResult> {
  if (!process.env.RESEND_API_KEY) {
    console.warn("[resend] RESEND_API_KEY não configurada - e-mail não enviado:", params.subject, "->", params.to);
    return { sent: false, skipped: true, error: "RESEND_API_KEY não configurada no servidor." };
  }

  let from = process.env.RESEND_FROM_EMAIL || "Softeum Sign <onboarding@resend.dev>";
  const remetenteTest = from.includes("onboarding@resend.dev");
  // "Fulano via Softeum Sign <endereco>": quem lê vê de quem é o pedido.
  if (params.nomeDoRemetente) {
    const endereco = from.match(/<([^>]+)>/)?.[1] || from;
    from = `${params.nomeDoRemetente.replace(/[<>"]/g, "")} via Softeum Sign <${endereco}>`;
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from,
      to: params.to,
      subject: params.subject,
      html: params.html,
      ...(podeReceberResposta(params.replyTo) ? { replyTo: params.replyTo! } : {}),
      ...(params.anexos?.length
        ? { attachments: params.anexos.map((a) => ({ filename: a.nome, content: a.conteudo })) }
        : {}),
    });

    if (error) {
      console.error("[resend] Erro ao enviar e-mail:", error.message, "-> ", params.to);
      return { sent: false, skipped: false, error: error.message, remetenteTest };
    }
    return { sent: true, skipped: false, id: data?.id, remetenteTest };
  } catch (e) {
    console.error("[resend] Excecao ao enviar e-mail:", e);
    return { sent: false, skipped: false, error: mensagemDoErro(e), remetenteTest };
  }
}
