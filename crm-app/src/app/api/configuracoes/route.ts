import { NextResponse } from "next/server";
import { erro, sessaoComAdmin } from "@/lib/assinatura/acesso";

/** Perfil, nome da empresa e qual caixa Gmail envia os e-mails. */
export async function PATCH(request: Request) {
  const s = await sessaoComAdmin();
  if (!s.ok) return s.resposta;
  const { ctx, admin } = s;
  const body = await request.json().catch(() => ({}));

  if (typeof body.nome === "string") {
    const nome = body.nome.trim().slice(0, 120);
    if (!nome) return erro("Informe seu nome.");
    await admin.from("usuarios").update({ nome }).eq("id", ctx.usuario.id);
  }

  const ehAdmin = ctx.usuario.role === "admin";
  if (typeof body.empresa === "string") {
    if (!ehAdmin) return erro("Só administradores mudam o nome da empresa.", 403);
    const empresa = body.empresa.trim().slice(0, 120);
    if (!empresa) return erro("Informe o nome da empresa.");
    await admin.from("tenants").update({ nome: empresa }).eq("id", ctx.usuario.tenant_id);
  }

  if (body.usar_minha_caixa === true || body.usar_minha_caixa === false) {
    if (!ehAdmin) return erro("Só administradores escolhem a caixa de envio.", 403);
    await admin
      .from("tenants")
      .update({
        caixa_email_usuario_id: body.usar_minha_caixa ? ctx.usuario.id : null,
        caixa_email_nome: body.usar_minha_caixa ? ctx.usuario.nome : null,
      })
      .eq("id", ctx.usuario.tenant_id);
  }
  return NextResponse.json({ ok: true });
}
