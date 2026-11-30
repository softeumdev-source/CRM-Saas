import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { listarDocumentos } from "@/lib/assinatura/consultas";
import { ListaDeDocumentos } from "@/components/documentos/ListaDeDocumentos";
import { PASTAS, type Pasta } from "@/lib/types";

export const metadata: Metadata = { title: "Documentos" };

export default async function Documentos({ searchParams }: { searchParams: Promise<{ pasta?: string; q?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: eu } = await supabase.from("usuarios").select("email").eq("id", user!.id).single();
  const docs = await listarDocumentos(supabase);
  const pasta = (PASTAS.some((p) => p.id === sp.pasta) ? sp.pasta : "todos") as Pasta;
  return <ListaDeDocumentos documentos={docs} meuEmail={eu?.email || ""} pastaInicial={pasta} buscaInicial={sp.q || ""} />;
}
