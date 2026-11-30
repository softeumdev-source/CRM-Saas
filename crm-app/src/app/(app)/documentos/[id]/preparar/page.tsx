import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PrepararEnvelope, type CampoEdit, type DestEdit } from "@/components/preparar/PrepararEnvelope";

export const metadata: Metadata = { title: "Preparar envelope" };

export default async function Preparar({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ data: doc }, { data: eu }] = await Promise.all([
    supabase.from("assin_documentos").select("*").eq("id", id).maybeSingle(),
    supabase.from("usuarios").select("nome, email").eq("id", user!.id).single(),
  ]);
  if (!doc) notFound();
  if (doc.status !== "rascunho") redirect(`/documentos/${id}`);

  const [{ data: dests }, { data: campos }] = await Promise.all([
    supabase.from("assin_destinatarios").select("*").eq("documento_id", id).order("ordem"),
    supabase.from("assin_campos").select("*").eq("documento_id", id),
  ]);

  const destinatarios: DestEdit[] = (dests || []).map((d) => ({
    chave: d.id,
    nome: d.nome,
    email: d.email,
    papel: d.papel as DestEdit["papel"],
    ordem: d.ordem,
    cor: d.cor,
    codigo_acesso: "",
    tem_codigo: !!d.codigo_acesso_hash,
  }));
  const camposEdit: CampoEdit[] = (campos || []).map((c) => ({
    chave: c.id,
    destinatario: c.destinatario_id,
    tipo: c.tipo as CampoEdit["tipo"],
    pagina: c.pagina,
    x: c.x,
    y: c.y,
    largura: c.largura,
    altura: c.altura,
    obrigatorio: c.obrigatorio,
    rotulo: c.rotulo,
  }));

  return (
    <PrepararEnvelope
      documento={{
        id: doc.id,
        titulo: doc.titulo,
        mensagem: doc.mensagem || "",
        ordem_sequencial: doc.ordem_sequencial,
        expira_em: doc.expira_em,
        lembrete_dias: doc.lembrete_dias,
        arquivo_nome: doc.arquivo_nome,
        paginas: doc.paginas || 0,
      }}
      destinatariosIniciais={destinatarios}
      camposIniciais={camposEdit}
      eu={{ nome: eu?.nome || "", email: eu?.email || "" }}
    />
  );
}
