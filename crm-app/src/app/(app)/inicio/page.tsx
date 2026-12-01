import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { listarDocumentos } from "@/lib/assinatura/consultas";
import { PainelFoco, type EventoResumo } from "@/components/inicio/PainelFoco";

export const metadata: Metadata = { title: "Início" };

export default async function Inicio() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: eu } = await supabase.from("usuarios").select("nome, email").eq("id", user!.id).single();
  const docs = await listarDocumentos(supabase);

  // Os eventos mais novos vão para "Atividade".
  const { data: eventos } = await supabase
    .from("assin_eventos")
    .select("id, tipo, descricao, criado_em, documento:assin_documentos(id, titulo)")
    .in("tipo", ["enviado", "visualizado", "assinado", "aprovado", "recusado", "concluido", "cancelado", "expirado"])
    .order("criado_em", { ascending: false })
    .limit(10);

  return (
    <PainelFoco
      nome={eu?.nome || ""}
      email={eu?.email || ""}
      docs={docs}
      eventos={(eventos || []) as unknown as EventoResumo[]}
      agora={new Date().getTime()}
    />
  );
}
