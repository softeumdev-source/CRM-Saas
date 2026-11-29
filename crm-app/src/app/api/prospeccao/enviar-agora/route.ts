import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, temServiceRole } from "@/lib/supabase/admin";

/**
 * "Enviar agora", no robo da Prospeccao (como no Softeum CRM).
 *
 * Faz na hora o que o pg_cron faz a cada minuto: `processar_cadencias()` poe na
 * fila os toques que venceram, e o despacho (`/api/cron/despachar`) manda o que
 * esta na fila. As mesmas regras valem — cota do dia, expediente, robo
 * desligado: nada aqui passa por cima delas, so nao espera o proximo minuto.
 *
 * So para quem opera a prospeccao (SDR ou admin).
 */
export const maxDuration = 60;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { data: usuario } = await supabase.from("usuarios").select("role").eq("id", user.id).single();
  if (usuario?.role !== "admin" && usuario?.role !== "sdr") {
    return NextResponse.json({ error: "Só quem opera a prospecção pode enviar agora." }, { status: 403 });
  }
  if (!temServiceRole() || !process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Envio manual indisponível neste ambiente." }, { status: 503 });
  }

  const admin = createAdminClient();
  const { error: erroCadencia } = await admin.rpc("processar_cadencias");
  if (erroCadencia) {
    return NextResponse.json({ error: `Falha ao processar a cadência: ${erroCadencia.message}` }, { status: 500 });
  }

  const origem = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const r = await fetch(`${origem}/api/cron/despachar`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    cache: "no-store",
  });
  const corpo = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) {
    return NextResponse.json({ error: String(corpo.error || "Falha no despacho.") }, { status: 502 });
  }
  const enviados = Number(corpo.enviados ?? corpo.enviadas ?? corpo.ok ?? 0) || 0;
  return NextResponse.json({ enviados, detalhe: corpo });
}
