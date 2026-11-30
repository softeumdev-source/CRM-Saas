import { timingSafeEqual } from "crypto";
import { createAdminClient, temServiceRole } from "@/lib/supabase/admin";
import { registrarEvento, sha256, type Admin } from "@/lib/assinatura/servidor";
import { participa } from "@/lib/assinatura/fluxo";
import type { Destinatario, Documento } from "@/lib/types";

/**
 * O acesso do SIGNATÁRIO: sem login, a credencial é o token do link (192 bits)
 * e, quando o remetente pediu, um código de acesso combinado fora do e-mail.
 */
export async function carregarPorToken(token: string): Promise<
  | { ok: true; admin: Admin; destinatario: Destinatario; documento: Documento; todos: Destinatario[] }
  | { ok: false; status: number; mensagem: string }
> {
  if (!temServiceRole()) return { ok: false, status: 500, mensagem: "Servidor sem SUPABASE_SERVICE_ROLE_KEY." };
  if (!/^[a-f0-9]{48}$/.test(token)) return { ok: false, status: 404, mensagem: "Link inválido." };
  const admin = createAdminClient();
  const { data: destinatario } = await admin.from("assin_destinatarios").select("*").eq("token", token).maybeSingle();
  if (!destinatario) return { ok: false, status: 404, mensagem: "Este link não é válido ou foi substituído por um mais novo." };
  const [{ data: documento }, { data: todos }] = await Promise.all([
    admin.from("assin_documentos").select("*").eq("id", destinatario.documento_id).single(),
    admin.from("assin_destinatarios").select("*").eq("documento_id", destinatario.documento_id).order("ordem"),
  ]);
  if (!documento || documento.status === "rascunho") return { ok: false, status: 404, mensagem: "Documento indisponível." };

  // Expiração preguiçosa: quem abre depois do prazo encontra o envelope expirado.
  if (documento.status === "enviado" && documento.expira_em && new Date(documento.expira_em) < new Date()) {
    const { data: mudou } = await admin
      .from("assin_documentos")
      .update({ status: "expirado" })
      .eq("id", documento.id)
      .eq("status", "enviado")
      .select("id");
    if (mudou?.length) {
      await registrarEvento(admin, { documento_id: documento.id, tipo: "expirado", descricao: "O prazo para assinar terminou." });
    }
    documento.status = "expirado";
  }
  return { ok: true, admin, destinatario, documento, todos: todos || [] };
}

export function codigoConfere(destinatario: Destinatario, codigo: string | null | undefined): boolean {
  if (!destinatario.codigo_acesso_hash) return true;
  const informado = sha256(String(codigo || "").trim().toLowerCase());
  const a = Buffer.from(informado);
  const b = Buffer.from(destinatario.codigo_acesso_hash);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Quem ainda não foi liberado (ordem sequencial) não pode assinar. */
export function estaForaDaVez(destinatario: Destinatario): boolean {
  return participa(destinatario) && destinatario.status === "aguardando";
}
