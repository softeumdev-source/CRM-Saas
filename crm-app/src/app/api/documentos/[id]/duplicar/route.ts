import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { documentoDoUsuario, erro } from "@/lib/assinatura/acesso";
import { BUCKET, registrarEvento } from "@/lib/assinatura/servidor";

/** "Usar novamente": um rascunho novo com o mesmo PDF, pessoas e campos. */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const r = await documentoDoUsuario(id);
  if (!r.ok) return r.resposta;
  const { admin, documento, ctx } = r;

  const novoId = randomUUID();
  const caminho = `${documento.tenant_id}/${novoId}/original.pdf`;
  const { error: erroCopia } = await admin.storage.from(BUCKET).copy(documento.arquivo_path, caminho);
  if (erroCopia) return erro(`Não foi possível copiar o PDF: ${erroCopia.message}`, 500);

  const { error } = await admin.from("assin_documentos").insert({
    id: novoId,
    tenant_id: documento.tenant_id,
    criado_por: ctx.usuario.id,
    titulo: `${documento.titulo} (cópia)`.slice(0, 200),
    mensagem: documento.mensagem,
    ordem_sequencial: documento.ordem_sequencial,
    lembrete_dias: documento.lembrete_dias,
    arquivo_nome: documento.arquivo_nome,
    arquivo_path: caminho,
    arquivo_tamanho: documento.arquivo_tamanho,
    paginas: documento.paginas,
    hash_original: documento.hash_original,
  });
  if (error) return erro(error.message, 500);

  const [{ data: dests }, { data: campos }] = await Promise.all([
    admin.from("assin_destinatarios").select("*").eq("documento_id", id).order("ordem"),
    admin.from("assin_campos").select("*").eq("documento_id", id),
  ]);
  const mapa = new Map<string, string>();
  for (const d of dests || []) {
    const { data: n } = await admin
      .from("assin_destinatarios")
      .insert({ documento_id: novoId, nome: d.nome, email: d.email, papel: d.papel, ordem: d.ordem, cor: d.cor, codigo_acesso_hash: d.codigo_acesso_hash })
      .select("id")
      .single();
    if (n) mapa.set(d.id, n.id);
  }
  const linhas = (campos || [])
    .filter((c) => mapa.has(c.destinatario_id))
    .map((c) => ({
      documento_id: novoId,
      destinatario_id: mapa.get(c.destinatario_id)!,
      tipo: c.tipo,
      pagina: c.pagina,
      x: c.x,
      y: c.y,
      largura: c.largura,
      altura: c.altura,
      obrigatorio: c.obrigatorio,
      rotulo: c.rotulo,
    }));
  if (linhas.length) await admin.from("assin_campos").insert(linhas);

  await registrarEvento(admin, {
    documento_id: novoId,
    usuario_id: ctx.usuario.id,
    tipo: "criado",
    descricao: `Envelope criado por ${ctx.usuario.nome} a partir de "${documento.titulo}"`,
  });
  return NextResponse.json({ id: novoId });
}
