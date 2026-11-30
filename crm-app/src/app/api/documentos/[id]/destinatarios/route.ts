import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { documentoDoUsuario, erro } from "@/lib/assinatura/acesso";
import { emailValido, origemDoApp, registrarEvento, sha256 } from "@/lib/assinatura/servidor";
import { convidar, liberarVez } from "@/lib/assinatura/fluxo";

/**
 * Com o envelope JÁ ENVIADO:
 *  - POST  inclui mais uma pessoa (assina ao final da fila, ou junto se paralelo)
 *  - PATCH corrige nome/e-mail de quem ainda não assinou (o link antigo morre)
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const r = await documentoDoUsuario(id);
  if (!r.ok) return r.resposta;
  const { admin, documento, ctx } = r;
  if (documento.status !== "enviado") return erro("Só é possível incluir pessoas num envelope em andamento.", 409);

  const body = await request.json().catch(() => ({}));
  const nome = String(body.nome || "").trim().slice(0, 120);
  const email = String(body.email || "").trim().toLowerCase();
  const papel = ["assinar", "aprovar", "copia"].includes(body.papel) ? body.papel : "assinar";
  if (!nome) return erro("Informe o nome.");
  if (!emailValido(email)) return erro("E-mail inválido.");

  const { data: atuais } = await admin.from("assin_destinatarios").select("ordem, cor, email").eq("documento_id", id);
  if ((atuais || []).some((a) => a.email === email && papel !== "copia")) return erro("Esta pessoa já está no envelope.", 409);
  const ordem = documento.ordem_sequencial ? Math.max(0, ...(atuais || []).map((a) => a.ordem)) + 1 : 1;
  const cor = Math.max(-1, ...(atuais || []).map((a) => a.cor)) + 1;
  const codigo = String(body.codigo_acesso || "").trim();

  const { data: novo, error } = await admin
    .from("assin_destinatarios")
    .insert({
      documento_id: id,
      nome,
      email,
      papel,
      ordem,
      cor,
      codigo_acesso_hash: codigo ? sha256(codigo.toLowerCase()) : null,
    })
    .select("*")
    .single();
  if (error || !novo) return erro(error?.message || "Falha ao incluir.", 500);

  await registrarEvento(admin, {
    documento_id: id,
    usuario_id: ctx.usuario.id,
    destinatario_id: novo.id,
    tipo: "adicionado",
    descricao: `${ctx.usuario.nome} incluiu ${nome} <${email}> no envelope`,
  });
  if (papel !== "copia") await liberarVez(admin, id, origemDoApp(request), ctx.usuario.id);
  return NextResponse.json({ ok: true, id: novo.id });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const r = await documentoDoUsuario(id);
  if (!r.ok) return r.resposta;
  const { admin, documento, ctx } = r;
  if (documento.status !== "enviado") return erro("Só é possível corrigir um envelope em andamento.", 409);

  const body = await request.json().catch(() => ({}));
  const { data: d } = await admin
    .from("assin_destinatarios")
    .select("*")
    .eq("id", String(body.destinatario_id || ""))
    .eq("documento_id", id)
    .maybeSingle();
  if (!d) return erro("Destinatário não encontrado.", 404);
  if (d.status === "assinado" || d.status === "recusado") return erro("Quem já concluiu não pode ser alterado.", 409);

  const nome = String(body.nome || d.nome).trim().slice(0, 120);
  const email = String(body.email || d.email).trim().toLowerCase();
  if (!emailValido(email)) return erro("E-mail inválido.");

  const { data: atualizado } = await admin
    .from("assin_destinatarios")
    .update({ nome, email, token: randomBytes(24).toString("hex") })
    .eq("id", d.id)
    .select("*")
    .single();

  await registrarEvento(admin, {
    documento_id: id,
    usuario_id: ctx.usuario.id,
    destinatario_id: d.id,
    tipo: "corrigido",
    descricao: `${ctx.usuario.nome} corrigiu o destinatário: ${d.nome} <${d.email}> → ${nome} <${email}>`,
  });
  if (atualizado && (atualizado.status === "pendente" || atualizado.status === "visualizado")) {
    await convidar(admin, documento, atualizado, origemDoApp(request), { usuarioId: ctx.usuario.id });
  }
  return NextResponse.json({ ok: true });
}
