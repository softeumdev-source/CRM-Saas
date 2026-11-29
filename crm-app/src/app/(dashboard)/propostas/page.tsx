import { createClient } from "@/lib/supabase/server";
import { PropostasClient, type LinhaDaProposta } from "@/components/PropostasClient";

/**
 * Controle de propostas, como no Softeum CRM: todas as Propostas Comerciais e
 * contratos gerados, com os totais por situação. A RLS recorta pelo time.
 */
export default async function PropostasPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("propostas")
    .select(
      "id, numero, versao, documento, status, criado_em, enviada_em, valor_plataforma, valor_uso, valor_setup_plataforma, valor_setup_erp, valor_setup_catalogo, campos_documento, pdf_comercial_path, pdf_assinado_comercial_path, plano:planos(nome), negocio:negocios(id, titulo, contato:contatos(nome, empresa), responsavel:usuarios!negocios_responsavel_id_fkey(nome))",
    )
    .order("criado_em", { ascending: false })
    .limit(500);

  return <PropostasClient propostas={(data as LinhaDaProposta[] | null) ?? []} />;
}
