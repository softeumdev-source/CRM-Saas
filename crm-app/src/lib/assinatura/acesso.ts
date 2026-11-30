import { NextResponse } from "next/server";
import { createAdminClient, temServiceRole } from "@/lib/supabase/admin";
import { contextoDoUsuario, type Admin } from "@/lib/assinatura/servidor";
import type { Documento } from "@/lib/types";

export function erro(mensagem: string, status = 400) {
  return NextResponse.json({ error: mensagem }, { status });
}

type Contexto = NonNullable<Awaited<ReturnType<typeof contextoDoUsuario>>>;

/**
 * Quem pede tem sessão, e o documento é do tenant dele (a leitura passa pela
 * RLS). Só DEPOIS disso o servidor usa a service role para escrever.
 */
export async function documentoDoUsuario(
  id: string,
): Promise<{ ok: true; ctx: Contexto; admin: Admin; documento: Documento } | { ok: false; resposta: NextResponse }> {
  const ctx = await contextoDoUsuario();
  if (!ctx) return { ok: false, resposta: erro("Sessão expirada. Entre novamente.", 401) };
  if (!temServiceRole()) return { ok: false, resposta: erro("Servidor sem SUPABASE_SERVICE_ROLE_KEY.", 500) };
  const { data: documento } = await ctx.supabase.from("assin_documentos").select("*").eq("id", id).maybeSingle();
  if (!documento) return { ok: false, resposta: erro("Documento não encontrado.", 404) };
  return { ok: true, ctx, admin: createAdminClient(), documento };
}

export async function sessaoComAdmin() {
  const ctx = await contextoDoUsuario();
  if (!ctx) return { ok: false as const, resposta: erro("Sessão expirada. Entre novamente.", 401) };
  if (!temServiceRole()) return { ok: false as const, resposta: erro("Servidor sem SUPABASE_SERVICE_ROLE_KEY.", 500) };
  return { ok: true as const, ctx, admin: createAdminClient() };
}
