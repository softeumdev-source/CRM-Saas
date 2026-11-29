import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { caminhoDoAnexo } from "@/lib/anexos";
import { limparValores, NOME_DO_DOCUMENTO, type TipoDocumento } from "@/lib/documentos/campos";
import { gerarDocumento } from "@/lib/documentos/gerar";

/**
 * Gera um documento comercial do Softeum Flow para um negocio.
 *
 * Corpo: { negocioId, tipo, valores, destino }
 * - tipo: comercial | tecnica | apresentacao | contrato
 * - valores: os campos do formulario (ver lib/documentos/campos.ts)
 * - destino:
 *   - "anexo" (padrao): o PDF vira um ANEXO do negocio — o mesmo que um arquivo
 *     subido a mao —, pronto para ir no e-mail; a resposta traz o anexo e um
 *     link para baixar.
 *   - "assinatura" (so contrato): cria o registro do contrato que o fluxo de
 *     assinatura eletronica envia (envelope, link publico, carimbo).
 *
 * Tudo com a sessao de quem pede: a RLS decide se ele enxerga o negocio, e o
 * anexo/registro nasce com o tenant do proprio negocio.
 */

const TIPOS: TipoDocumento[] = ["comercial", "tecnica", "apresentacao", "contrato"];

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const corpo = (await request.json().catch(() => ({}))) as {
    negocioId?: string;
    tipo?: string;
    valores?: unknown;
    destino?: string;
  };
  const tipo = corpo.tipo as TipoDocumento;
  if (!corpo.negocioId || !TIPOS.includes(tipo)) {
    return NextResponse.json({ error: "Informe o negócio e o tipo de documento." }, { status: 400 });
  }
  const destino = corpo.destino === "assinatura" ? "assinatura" : "anexo";
  if (destino === "assinatura" && tipo !== "contrato") {
    return NextResponse.json({ error: "Só o contrato vai para assinatura." }, { status: 400 });
  }

  const { data: negocio } = await supabase
    .from("negocios")
    .select("id, tenant_id, titulo, contato:contatos(nome, empresa)")
    .eq("id", corpo.negocioId)
    .maybeSingle();
  if (!negocio || !negocio.tenant_id) {
    return NextResponse.json({ error: "Negócio não encontrado ou sem acesso." }, { status: 403 });
  }
  const contato = negocio.contato as { nome?: string | null; empresa?: string | null } | null;
  const empresa = contato?.empresa || contato?.nome || negocio.titulo || "";

  const valores = limparValores(tipo, corpo.valores);

  let documento;
  try {
    documento = await gerarDocumento(tipo, valores, empresa);
  } catch (e) {
    console.error("[documentos] falha ao gerar", tipo, e);
    return NextResponse.json({ error: "Não foi possível gerar o documento." }, { status: 500 });
  }

  // ------------------------------------------------------------ assinatura
  if (destino === "assinatura") {
    const { data: contrato, error: erroContrato } = await supabase
      .from("propostas")
      .insert({
        tenant_id: negocio.tenant_id,
        negocio_id: negocio.id,
        gerado_por: user.id,
        documento: "contrato",
        campos_documento: valores,
        status: "rascunho",
      })
      .select("id, numero")
      .single();
    if (erroContrato || !contrato) {
      return NextResponse.json({ error: erroContrato?.message || "Falha ao registrar o contrato." }, { status: 500 });
    }
    const caminho = `${negocio.tenant_id}/${negocio.id}/${contrato.id}/contrato-${contrato.numero}.pdf`;
    const { error: erroUpload } = await supabase.storage
      .from("documentos")
      .upload(caminho, documento.conteudo, { contentType: "application/pdf", upsert: true });
    if (erroUpload) {
      await supabase.from("propostas").delete().eq("id", contrato.id);
      return NextResponse.json({ error: erroUpload.message }, { status: 500 });
    }
    const { data: final, error: erroFinal } = await supabase
      .from("propostas")
      .update({ pdf_comercial_path: caminho })
      .eq("id", contrato.id)
      .select("*")
      .single();
    if (erroFinal || !final) {
      return NextResponse.json({ error: erroFinal?.message || "Falha ao salvar o contrato." }, { status: 500 });
    }
    await supabase.from("atividades").insert({
      negocio_id: negocio.id,
      tipo: "proposta",
      titulo: `Contrato ${contrato.numero} gerado para assinatura`,
      usuario_id: user.id,
    });
    const { data: link } = await supabase.storage.from("documentos").createSignedUrl(caminho, 3600);
    return NextResponse.json({ contrato: final, url: link?.signedUrl ?? null });
  }

  // ------------------------------------------------------------ anexo
  const id = crypto.randomUUID();
  const caminho = caminhoDoAnexo(negocio.tenant_id, negocio.id, id, documento.nome);
  const { error: erroUpload } = await supabase.storage
    .from("documentos")
    .upload(caminho, documento.conteudo, { contentType: "application/pdf", upsert: false });
  if (erroUpload) {
    return NextResponse.json({ error: `Não foi possível guardar o PDF: ${erroUpload.message}` }, { status: 500 });
  }
  const { data: anexo, error: erroAnexo } = await supabase
    .from("anexos")
    .insert({
      id,
      tenant_id: negocio.tenant_id,
      negocio_id: negocio.id,
      nome: documento.nome,
      mime: "application/pdf",
      tamanho: documento.conteudo.byteLength,
      caminho,
      origem: "proposta",
      baixado_em: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (erroAnexo || !anexo) {
    await supabase.storage.from("documentos").remove([caminho]);
    return NextResponse.json({ error: erroAnexo?.message || "Falha ao registrar o documento." }, { status: 500 });
  }
  await supabase.from("atividades").insert({
    negocio_id: negocio.id,
    tipo: "proposta",
    titulo: `${NOME_DO_DOCUMENTO[tipo]} ${tipo === "contrato" ? "gerado" : "gerada"} para o cliente`,
    usuario_id: user.id,
  });
  const { data: link } = await supabase.storage.from("documentos").createSignedUrl(caminho, 3600);
  return NextResponse.json({ anexo, url: link?.signedUrl ?? null });
}
