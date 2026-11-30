import { documentoDoUsuario, erro } from "@/lib/assinatura/acesso";
import { BUCKET, registrarEvento } from "@/lib/assinatura/servidor";

/**
 * O PDF para a equipe: `?tipo=original` (padrão) ou `?tipo=assinado`.
 * `?baixar=1` força o download com nome de arquivo.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const r = await documentoDoUsuario(id);
  if (!r.ok) return r.resposta;
  const { admin, documento, ctx } = r;

  const url = new URL(request.url);
  const tipo = url.searchParams.get("tipo") === "assinado" ? "assinado" : "original";
  const caminho = tipo === "assinado" ? documento.assinado_path : documento.arquivo_path;
  if (!caminho) return erro("O PDF assinado ainda não existe.", 404);

  const { data, error } = await admin.storage.from(BUCKET).download(caminho);
  if (error || !data) return erro("Arquivo não encontrado.", 404);

  const baixar = url.searchParams.get("baixar") === "1";
  if (baixar) {
    await registrarEvento(admin, {
      documento_id: id,
      usuario_id: ctx.usuario.id,
      tipo: "baixado",
      descricao: `${ctx.usuario.nome} baixou o PDF ${tipo === "assinado" ? "assinado" : "original"}`,
    });
  }
  const base = documento.titulo.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "documento";
  const nome = `${base}${tipo === "assinado" ? " - assinado" : ""}.pdf`;
  return new Response(data, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${baixar ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
