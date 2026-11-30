import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, temServiceRole } from "@/lib/supabase/admin";
import { caixasDeSaida } from "@/lib/gmail/caixa";
import { DetalheDoDocumento } from "@/components/documentos/DetalheDoDocumento";

export const metadata: Metadata = { title: "Envelope" };

export default async function Documento({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: doc } = await supabase.from("assin_documentos").select("*").eq("id", id).maybeSingle();
  if (!doc) notFound();
  if (doc.status === "rascunho") redirect(`/documentos/${id}/preparar`);

  const [{ data: dests }, { data: campos }, { data: eventos }, { data: eu }, { data: remetente }] = await Promise.all([
    supabase.from("assin_destinatarios").select("*").eq("documento_id", id).order("ordem"),
    supabase.from("assin_campos").select("*").eq("documento_id", id),
    supabase.from("assin_eventos").select("*").eq("documento_id", id).order("criado_em", { ascending: false }),
    supabase.from("usuarios").select("email").eq("id", user!.id).single(),
    doc.criado_por
      ? supabase.from("usuarios").select("nome, email").eq("id", doc.criado_por).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const caixa = temServiceRole()
    ? (await caixasDeSaida(createAdminClient(), [doc.tenant_id]).catch(() => null))?.get(doc.tenant_id)
    : undefined;

  return (
    <DetalheDoDocumento
      documento={doc}
      destinatarios={(dests || []).map((d) => ({ ...d, codigo_acesso_hash: d.codigo_acesso_hash ? "sim" : null, assinatura_imagem: d.assinatura_imagem, rubrica_imagem: null }))}
      campos={campos || []}
      eventos={eventos || []}
      meuEmail={eu?.email || ""}
      remetente={remetente ? `${remetente.nome} <${caixa?.email || remetente.email}>` : "—"}
    />
  );
}
