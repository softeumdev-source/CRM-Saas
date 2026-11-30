import { NextResponse } from "next/server";
import { carregarPorToken, codigoConfere, estaForaDaVez } from "@/lib/assinatura/publico";
import { dataBR, infoDaRequisicao, origemDoApp, registrarEvento } from "@/lib/assinatura/servidor";
import { concluirSeTerminou, liberarVez, remetenteDo } from "@/lib/assinatura/fluxo";
import type { EnvelopePublico, PapelDestinatario, StatusDestinatario, StatusDocumento } from "@/lib/types";

const semCache = { "Cache-Control": "no-store" };

/** A carga da página de assinatura. Abrir é um evento: vira "visualizado". */
export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const r = await carregarPorToken(token);
  if (!r.ok) return NextResponse.json({ error: r.mensagem }, { status: r.status, headers: semCache });
  const { admin, destinatario: eu, documento, todos } = r;
  const { ip, userAgent } = infoDaRequisicao(request);
  const rem = await remetenteDo(admin, documento);

  const precisaCodigo = !codigoConfere(eu, request.headers.get("x-codigo"));
  if (precisaCodigo && request.headers.get("x-codigo")) {
    await registrarEvento(admin, {
      documento_id: documento.id,
      destinatario_id: eu.id,
      tipo: "codigo",
      descricao: `Código de acesso incorreto informado por ${eu.nome}`,
      ip,
      user_agent: userAgent,
    });
  }

  if (!precisaCodigo && documento.status === "enviado" && eu.status === "pendente") {
    const agora = new Date().toISOString();
    await admin.from("assin_destinatarios").update({ status: "visualizado", visualizado_em: agora }).eq("id", eu.id);
    eu.status = "visualizado";
    eu.visualizado_em = agora;
    await registrarEvento(admin, {
      documento_id: documento.id,
      destinatario_id: eu.id,
      tipo: "visualizado",
      descricao: `${eu.nome} <${eu.email}> abriu o documento`,
      ip,
      user_agent: userAgent,
    });
  }

  let campos: EnvelopePublico["campos"] = [];
  if (!precisaCodigo) {
    const { data } = await admin
      .from("assin_campos")
      .select("id, destinatario_id, tipo, pagina, x, y, largura, altura, obrigatorio, rotulo, valor")
      .eq("documento_id", documento.id);
    campos = data || [];
  }

  const corpo: EnvelopePublico = {
    documento: {
      id: documento.id,
      titulo: documento.titulo,
      mensagem: precisaCodigo ? null : documento.mensagem,
      status: documento.status as StatusDocumento,
      paginas: documento.paginas,
      remetente: rem.nome,
      empresa: rem.empresa,
      expira_em: documento.expira_em,
      concluido_em: documento.concluido_em,
    },
    eu: {
      id: eu.id,
      nome: eu.nome,
      email: eu.email,
      papel: eu.papel as PapelDestinatario,
      status: eu.status as StatusDestinatario,
      cor: eu.cor,
      assinatura_imagem: eu.assinatura_imagem,
      rubrica_imagem: eu.rubrica_imagem,
    },
    precisaCodigo,
    foraDaVez: estaForaDaVez(eu),
    destinatarios: precisaCodigo
      ? []
      : todos.map((d) => ({
          id: d.id,
          nome: d.nome,
          papel: d.papel as PapelDestinatario,
          status: d.status as StatusDestinatario,
          ordem: d.ordem,
          cor: d.cor,
          assinado_em: d.assinado_em,
        })),
    campos,
  };
  return NextResponse.json(corpo, { headers: semCache });
}

const LIMITE_IMAGEM = 400_000;

/** Concluir: grava os valores, a assinatura adotada e libera o próximo. */
export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const r = await carregarPorToken(token);
  if (!r.ok) return NextResponse.json({ error: r.mensagem }, { status: r.status });
  const { admin, destinatario: eu, documento } = r;

  const body = await request.json().catch(() => ({}));
  if (!codigoConfere(eu, body.codigo)) return NextResponse.json({ error: "Código de acesso incorreto." }, { status: 403 });
  if (documento.status !== "enviado") {
    return NextResponse.json({ error: "Este envelope não está mais aceitando assinaturas." }, { status: 409 });
  }
  if (eu.papel === "copia") return NextResponse.json({ error: "Você recebeu apenas uma cópia." }, { status: 409 });
  if (eu.status === "assinado") return NextResponse.json({ error: "Você já concluiu este documento." }, { status: 409 });
  if (eu.status === "recusado") return NextResponse.json({ error: "Você recusou este documento." }, { status: 409 });
  if (estaForaDaVez(eu)) return NextResponse.json({ error: "Ainda não é a sua vez de assinar." }, { status: 409 });

  const assinatura = String(body.assinatura_imagem || "");
  const rubrica = String(body.rubrica_imagem || "");
  const tipo = ["desenhada", "digitada", "imagem"].includes(body.assinatura_tipo) ? body.assinatura_tipo : "digitada";
  const valores: Record<string, unknown> = body.valores && typeof body.valores === "object" ? body.valores : {};

  const valida = (s: string) => s.startsWith("data:image/png;base64,") || s.startsWith("data:image/jpeg;base64,");
  if (eu.papel === "assinar" && (!valida(assinatura) || assinatura.length > LIMITE_IMAGEM)) {
    return NextResponse.json({ error: "Adote uma assinatura antes de concluir." }, { status: 422 });
  }
  if (rubrica && (!valida(rubrica) || rubrica.length > LIMITE_IMAGEM)) {
    return NextResponse.json({ error: "Rubrica inválida." }, { status: 422 });
  }

  const { data: meusCampos } = await admin
    .from("assin_campos")
    .select("*")
    .eq("documento_id", documento.id)
    .eq("destinatario_id", eu.id);

  const agora = new Date().toISOString();
  for (const c of meusCampos || []) {
    let valor: string | null = null;
    if (c.tipo === "data") valor = dataBR(agora);
    else if (c.tipo === "nome") valor = eu.nome;
    else if (c.tipo === "email") valor = eu.email;
    else if (c.tipo === "texto") valor = String(valores[c.id] ?? "").trim().slice(0, 500) || null;
    else if (c.tipo === "caixa") valor = valores[c.id] === true || valores[c.id] === "true" ? "true" : "false";
    else if (c.tipo === "rubrica" && !rubrica && !assinatura) {
      return NextResponse.json({ error: "Adote uma rubrica antes de concluir." }, { status: 422 });
    }

    if (c.obrigatorio && c.tipo === "texto" && !valor) {
      return NextResponse.json({ error: `Preencha o campo "${c.rotulo || "Texto"}".` }, { status: 422 });
    }
    if (c.obrigatorio && c.tipo === "caixa" && valor !== "true") {
      return NextResponse.json({ error: `Marque a caixa "${c.rotulo || "obrigatória"}".` }, { status: 422 });
    }
    if (valor !== null) await admin.from("assin_campos").update({ valor }).eq("id", c.id);
  }

  const { ip, userAgent } = infoDaRequisicao(request);
  const { data: travado } = await admin
    .from("assin_destinatarios")
    .update({
      status: "assinado",
      assinado_em: agora,
      ip,
      user_agent: userAgent,
      assinatura_tipo: eu.papel === "assinar" ? tipo : null,
      assinatura_imagem: eu.papel === "assinar" ? assinatura : null,
      rubrica_imagem: rubrica || null,
      visualizado_em: eu.visualizado_em ?? agora,
    })
    .eq("id", eu.id)
    .in("status", ["pendente", "visualizado"])
    .select("id");
  if (!travado?.length) return NextResponse.json({ error: "Você já concluiu este documento." }, { status: 409 });

  await registrarEvento(admin, {
    documento_id: documento.id,
    destinatario_id: eu.id,
    tipo: eu.papel === "aprovar" ? "aprovado" : "assinado",
    descricao: `${eu.nome} <${eu.email}> ${eu.papel === "aprovar" ? "aprovou" : "assinou"} o documento`,
    ip,
    user_agent: userAgent,
  });

  const origem = origemDoApp(request);
  await liberarVez(admin, documento.id, origem);
  const concluido = await concluirSeTerminou(admin, documento.id, origem);
  return NextResponse.json({ ok: true, concluido });
}
