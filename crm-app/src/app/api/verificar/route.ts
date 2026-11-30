import { NextResponse } from "next/server";
import { createAdminClient, temServiceRole } from "@/lib/supabase/admin";

function mascarar(email: string) {
  const [u, d] = email.split("@");
  if (!d) return "***";
  return `${u.slice(0, 2)}${"*".repeat(Math.max(1, u.length - 2))}@${d}`;
}

/**
 * Verificação pública de autenticidade. O navegador calcula o SHA-256 do
 * arquivo (o PDF nunca sai da máquina de quem verifica) e manda só o hash.
 */
export async function POST(request: Request) {
  if (!temServiceRole()) return NextResponse.json({ error: "Indisponível." }, { status: 500 });
  const body = await request.json().catch(() => ({}));
  const hash = String(body.hash || "").toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hash)) return NextResponse.json({ error: "Hash inválido." }, { status: 400 });

  const admin = createAdminClient();
  const { data: docs } = await admin
    .from("assin_documentos")
    .select("id, titulo, status, enviado_em, concluido_em, hash_final, hash_original, paginas, tenant:tenants(nome)")
    .or(`hash_final.eq.${hash},hash_original.eq.${hash}`)
    .neq("status", "rascunho")
    .limit(1);
  const doc = docs?.[0];
  if (!doc) return NextResponse.json({ encontrado: false });

  const { data: dests } = await admin
    .from("assin_destinatarios")
    .select("nome, email, papel, status, assinado_em")
    .eq("documento_id", doc.id)
    .order("ordem");

  return NextResponse.json({
    encontrado: true,
    versao: doc.hash_final === hash ? "assinado" : "original",
    documento: {
      id: doc.id.toUpperCase(),
      titulo: doc.titulo,
      status: doc.status,
      enviado_em: doc.enviado_em,
      concluido_em: doc.concluido_em,
      paginas: doc.paginas,
      empresa: (doc.tenant as unknown as { nome?: string } | null)?.nome || "",
    },
    destinatarios: (dests || [])
      .filter((d) => d.papel !== "copia")
      .map((d) => ({ nome: d.nome, email: mascarar(d.email), status: d.status, assinado_em: d.assinado_em })),
  });
}
