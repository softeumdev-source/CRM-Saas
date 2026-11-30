import { NextResponse } from "next/server";
import { createAdminClient, temServiceRole } from "@/lib/supabase/admin";
import { origemDoApp, registrarEvento } from "@/lib/assinatura/servidor";
import { avisarRemetente, convidar } from "@/lib/assinatura/fluxo";

const DIA = 24 * 60 * 60 * 1000;

/**
 * Rotina diária (Vercel Cron): expira o que passou do prazo e lembra quem
 * está com a vez há mais de `lembrete_dias` dias.
 */
export async function GET(request: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  if (!temServiceRole()) return NextResponse.json({ error: "Sem service role." }, { status: 500 });

  const admin = createAdminClient();
  const origem = origemDoApp(request);
  const agora = new Date();
  let expirados = 0;
  let lembretes = 0;

  const { data: abertos } = await admin.from("assin_documentos").select("*").eq("status", "enviado").limit(500);
  for (const doc of abertos || []) {
    if (doc.expira_em && new Date(doc.expira_em) < agora) {
      const { data: mudou } = await admin
        .from("assin_documentos")
        .update({ status: "expirado" })
        .eq("id", doc.id)
        .eq("status", "enviado")
        .select("id");
      if (mudou?.length) {
        expirados++;
        await registrarEvento(admin, { documento_id: doc.id, tipo: "expirado", descricao: "O prazo para assinar terminou." });
        await avisarRemetente(admin, doc, origem, `Expirado: "${doc.titulo}"`, "O prazo para assinar terminou antes de todos concluírem. Você pode usar o envelope novamente para reenviar.");
      }
      continue;
    }
    if (!doc.lembrete_dias) continue;
    const referencia = new Date(doc.ultimo_lembrete_em || doc.enviado_em || doc.criado_em).getTime();
    if (agora.getTime() - referencia < doc.lembrete_dias * DIA - 60 * 60 * 1000) continue;

    const { data: alvos } = await admin
      .from("assin_destinatarios")
      .select("*")
      .eq("documento_id", doc.id)
      .in("status", ["pendente", "visualizado"]);
    for (const d of alvos || []) {
      const r = await convidar(admin, doc, d, origem, { lembrete: true });
      if (r.enviado) lembretes++;
    }
    await admin.from("assin_documentos").update({ ultimo_lembrete_em: agora.toISOString() }).eq("id", doc.id);
  }
  return NextResponse.json({ ok: true, expirados, lembretes });
}
