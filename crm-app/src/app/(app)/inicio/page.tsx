import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { listarDocumentos } from "@/lib/assinatura/consultas";
import { PainelInicio, type EventoResumo } from "@/components/inicio/Painel";

export const metadata: Metadata = { title: "Início" };

export default async function Inicio() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: eu } = await supabase.from("usuarios").select("nome, email").eq("id", user!.id).single();
  const docs = await listarDocumentos(supabase);

  // 40 eventos: os 8 mais novos vão para "Atividade"; os de hoje, para a trilha do dia.
  const { data: eventos } = await supabase
    .from("assin_eventos")
    .select("id, tipo, descricao, criado_em, documento:assin_documentos(id, titulo)")
    .in("tipo", ["enviado", "visualizado", "assinado", "aprovado", "recusado", "concluido", "cancelado", "expirado"])
    .order("criado_em", { ascending: false })
    .limit(40);

  return (
    <PainelInicio
      nome={eu?.nome || ""}
      email={eu?.email || ""}
      docs={docs}
      eventos={(eventos || []) as unknown as EventoResumo[]}
      agora={new Date().getTime()}
    />
  );
}
