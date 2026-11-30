import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { enviarEmail, temResendConfigurado } from "@/lib/resend";
import { emailAviso } from "@/lib/assinatura/email";
import { ehPapelValido } from "@/lib/types";

export async function POST(request: Request) {
  const { nome, email, role } = await request.json();
  if (!nome?.trim() || !email?.trim()) {
    return NextResponse.json({ error: "Nome e e-mail são obrigatórios." }, { status: 422 });
  }
  const papel = role ?? "vendedor";
  if (!ehPapelValido(papel)) {
    return NextResponse.json({ error: `Papel inválido: ${String(role)}.` }, { status: 422 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { data, error } = await supabase.rpc("convidar_usuario", {
    p_email: email.trim(),
    p_nome: nome.trim(),
    p_role: papel,
  });
  if (error || !data || data.length === 0) {
    return NextResponse.json({ error: error?.message || "Erro ao convidar usuário." }, { status: 500 });
  }

  const { convite_id, token } = data[0];
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const link = `${origin}/aceitar-convite/${token}`;

  const resultado = await enviarEmail({
    to: email.trim(),
    subject: "Você foi convidado para o Softeum Sign",
    html: emailAviso({
      nome: nome.trim(),
      titulo: "Acesso à equipe",
      texto: "Você foi convidado para enviar e acompanhar documentos para assinatura no Softeum Sign. Crie sua senha pelo botão abaixo.",
      link,
      rotuloLink: "Aceitar convite",
    }),
  });

  return NextResponse.json({
    convite_id,
    link,
    emailEnviado: resultado.sent,
    resendConfigurado: temResendConfigurado(),
    emailErro: resultado.error || null,
  });
}
