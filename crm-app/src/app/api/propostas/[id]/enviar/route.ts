import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailBase } from "@/lib/resend";
import { emailDeAssinatura } from "@/lib/assinatura/email";
import { escaparHtml } from "@/lib/gmail/corpo";
import { enviarDoTenant } from "@/lib/gmail/enviarDoTenant";
import { quemAssina } from "@/lib/gmail/caixa";
import { acrescentarPaginaDeAssinaturas } from "@/lib/assinatura/paginaDeAssinaturas";
import type { CampoAssinatura } from "@/lib/types";

interface SignatarioEntrada {
  nome: string;
  email: string;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const signatariosEntrada: SignatarioEntrada[] = Array.isArray(body.signatarios) ? body.signatarios : [];
  const copias: string[] = Array.isArray(body.copias) ? body.copias.filter((c: string) => c && c.trim()) : [];
  // Os campos que quem enviou posicionou no contrato (o editor da ficha). Só
  // entra o que tem forma de campo: frações da página entre 0 e 1.
  const camposPosicionados: CampoAssinatura[] = (Array.isArray(body.campos_assinatura) ? body.campos_assinatura : []).filter(
    (c: CampoAssinatura) =>
      c &&
      Number.isInteger(c.pagina) &&
      c.pagina >= 1 &&
      Number.isInteger(c.signatario_ordem) &&
      [c.x, c.y, c.largura, c.altura].every((v) => typeof v === "number" && v >= 0 && v <= 1),
  );

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { data: usuarioAtual } = await supabase.from("usuarios").select("*").eq("id", user.id).single();

  const { data: proposta } = await supabase
    .from("propostas")
    .select("*, negocio:negocios(*, contato:contatos(*), responsavel:usuarios!negocios_responsavel_id_fkey(*))")
    .eq("id", id)
    .single();

  if (!proposta) return NextResponse.json({ error: "Proposta não encontrada." }, { status: 404 });
  if (proposta.status !== "rascunho") {
    return NextResponse.json({ error: "Esta proposta já foi enviada para assinatura. Gere uma nova versão para reenviar." }, { status: 422 });
  }
  const ehContrato = proposta.documento === "contrato";
  if (!ehContrato) {
    // A proposta vai por e-mail; quem vai para assinatura e o contrato.
    return NextResponse.json(
      { error: "Só o contrato vai para assinatura. Gere o contrato em Ações rápidas › Enviar para assinatura." },
      { status: 422 },
    );
  }
  if (!proposta.pdf_comercial_path) {
    return NextResponse.json({ error: "Gere os PDFs da proposta antes de enviar." }, { status: 422 });
  }

  const negocio = proposta.negocio;
  const contato = negocio?.contato;

  const signatariosFinal =
    signatariosEntrada.length > 0
      ? signatariosEntrada.filter((s) => s.nome?.trim() && s.email?.trim())
      : contato?.email
        ? [{ nome: contato.nome, email: contato.email }]
        : [];

  if (signatariosFinal.length === 0) {
    return NextResponse.json({ error: "Informe pelo menos um signatario com nome e e-mail." }, { status: 422 });
  }

  const { data: envelope, error: erroEnvelope } = await supabase
    .from("envelopes")
    .insert({ proposta_id: id, tenant_id: proposta.tenant_id, status: "enviado", copias_emails: copias, campos_assinatura: [] })
    .select()
    .single();
  if (erroEnvelope || !envelope) {
    return NextResponse.json({ error: erroEnvelope?.message }, { status: 500 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "interno";

  // Signatario interno Softeum (ja assinado)
  await supabase.from("signatarios").insert({
    envelope_id: envelope.id,
    nome: usuarioAtual?.nome || "Softeum",
    email: usuarioAtual?.email || "contato@softeum.com.br",
    papel: "softeum",
    ordem: 1,
    status: "assinado",
    assinado_em: new Date().toISOString(),
    ip_assinatura: ip,
    user_agent: "sistema-crm-interno",
    assinatura_tipo: "digitada",
    assinatura_dados: usuarioAtual?.nome || "Softeum",
  });

  // Signatarios do cliente
  const linhasClientes = signatariosFinal.map((s, idx) => ({
    envelope_id: envelope.id,
    nome: s.nome.trim(),
    email: s.email.trim(),
    papel: "cliente" as const,
    ordem: idx + 2,
    status: "pendente" as const,
  }));

  const { data: signatariosCriados, error: erroSig } = await supabase
    .from("signatarios")
    .insert(linhasClientes)
    .select();

  if (erroSig || !signatariosCriados) {
    return NextResponse.json({ error: erroSig?.message }, { status: 500 });
  }

  const admin = createAdminClient();
  // O contrato e um arquivo so, publicado no lugar do "comercial" do circuito
  // de assinatura (pagina publica, carimbo e certificado ja sabem lidar).
  const { data: contratoArquivo, error: erroArquivo } = await admin.storage
    .from("documentos")
    .download(proposta.pdf_comercial_path);
  if (erroArquivo || !contratoArquivo) {
    return NextResponse.json({ error: "Falha ao carregar o PDF do contrato." }, { status: 500 });
  }
  // Quem envia posiciona as assinaturas no contrato (como no sistema de
  // antes). Sem nenhum campo posicionado, o contrato ganha a página de
  // assinaturas automática no fim, para nunca sair sem lugar de assinar.
  let contratoParaAssinar = new Uint8Array(await contratoArquivo.arrayBuffer());
  let campos: CampoAssinatura[] = camposPosicionados.map((c) => ({ ...c, documento: "comercial" as const, tipo: "assinatura" as const }));
  if (campos.length === 0) {
    const automatico = await acrescentarPaginaDeAssinaturas(
      contratoParaAssinar,
      [
        {
          ordem: 1,
          nome: usuarioAtual?.nome || "Softeum",
          email: usuarioAtual?.email || "contato@softeum.com.br",
          papel: "softeum",
        },
        ...signatariosCriados.map((s) => ({ ordem: s.ordem ?? 2, nome: s.nome, email: s.email, papel: "cliente" as const })),
      ],
      `Contrato ${proposta.numero}${negocio?.contato?.empresa ? ` · ${negocio.contato.empresa}` : ""}`,
    );
    contratoParaAssinar = new Uint8Array(automatico.pdf);
    campos = automatico.campos;
  }
  await admin.from("envelopes").update({ campos_assinatura: campos }).eq("id", envelope.id);

  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  // Quem assina o corpo tem que ser quem assina o cabecalho — e o cabecalho
  // sai da caixa, la dentro do `enviarDoTenant`. Entao o nome vem da mesma
  // fonte, uma pergunta antes de montar o HTML.
  const assinatura = await quemAssina(admin, usuarioAtual?.tenant_id);

  let algumEmailEnviado = false;
  let emailErro: string | null = null;

  // A FILA COMEÇA COM UM. Os PDFs vão para o storage de TODOS os tokens —
  // é barato, e o reenvio e as assinaturas seguintes dependem de eles já
  // estarem lá —, mas só o primeiro cliente recebe e-mail agora.
  //
  // Antes o laço mandava o link para os três de uma vez, e a `ordem` era
  // decoração: qualquer um assinava a qualquer momento. Isso importa porque o
  // documento MUDA entre uma assinatura e outra — quem assina depois assina um
  // PDF que já traz a rubrica de quem veio antes. Os seguintes recebem o link
  // em `api/assinar/[token]`, quando chega a vez de cada um.
  //
  // `signatariosCriados` sai do `insert` na ordem de `linhasClientes`, que já é
  // a ordem do formulário — mas a ordenação vai explícita, porque "a ordem que
  // o insert devolveu" não é garantia de nada.
  const naFila = [...signatariosCriados].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const primeiroDaFila = naFila[0]?.id;

  for (const sig of naFila) {
    const token = sig.token;
    const { error: erroPublicar } = await admin.storage
      .from("assinatura-publica")
      .upload(`${token}/comercial.pdf`, contratoParaAssinar, { contentType: "application/pdf", upsert: true });
    if (erroPublicar) {
      console.error("Falha ao publicar o contrato para assinatura", erroPublicar);
      return NextResponse.json({ error: "Falha ao publicar o contrato para assinatura." }, { status: 500 });
    }

    if (sig.id !== primeiroDaFila) continue;

    // O corpo saiu daqui para `lib/assinatura/email.ts` quando o reenvio
    // nasceu: os dois envios mandam o MESMO documento e o mesmo link, e duas
    // cópias do HTML divergiriam no primeiro ajuste de texto.
    const resultado = await enviarDoTenant(admin, usuarioAtual?.tenant_id, {
      para: sig.email,
      assunto: `Contrato Softeum ${proposta.numero} - assinatura eletronica`,
      html: emailDeAssinatura({
        nome: sig.nome,
        numero: proposta.numero,
        empresa: negocio?.contato?.empresa || negocio?.contato?.nome || "sua empresa",
        link: `${origin}/assinar/${token}`,
        assinatura,
        documento: "contrato",
      }),
    });
    // PARA ONDE O LINK FOI, e quando. É a primeira pergunta de qualquer
    // contestação de assinatura, e até aqui não havia resposta em lugar nenhum.
    // Fica separado de `signatarios.email` porque aquele campo pode ser
    // corrigido depois — a prova é de onde o link chegou NAQUELE momento.
    //
    // Só grava quando o e-mail de fato saiu: uma data aqui com o envio falhado
    // seria pior do que campo vazio.
    if (resultado.enviado) {
      algumEmailEnviado = true;
      await admin
        .from("signatarios")
        .update({ link_enviado_em: new Date().toISOString(), link_enviado_para: sig.email })
        .eq("id", sig.id);
    }
    if (resultado.erro && !emailErro) emailErro = resultado.erro;
  }

  // O LINK NÃO VOLTA MAIS PARA A TELA.
  //
  // Ele saía na resposta desta rota, e a tela do vendedor mostrava a URL num
  // `<code>` com botão de copiar. Um link de assinatura é uma CREDENCIAL: quem
  // o tem assina no lugar do cliente, porque `registrar_assinatura` confere o
  // token e o status do signatário, nunca quem é a pessoa do outro lado. Numa
  // tela ele vira captura, mensagem de WhatsApp entre colegas, histórico de
  // navegador — caminhos que não deixam rastro nenhum no envelope.
  //
  // O link continua existindo e continua indo por e-mail, para o endereço
  // cadastrado do signatário, que é a única entrega que o envelope consegue
  // registrar. Quando esse e-mail falha, a saída passa a ser o reenvio, e não
  // um endereço colado à mão.

  // A CÓPIA NÃO LEVA LINK NENHUM.
  //
  // Antes esta linha era `const linkPrimario = ${origin}/assinar/${
  // signatariosCriados[0].token}` e o botão da cópia — rotulado "Visualizar
  // proposta" — apontava para ele. Ou seja: o token de assinatura DO PRIMEIRO
  // SIGNATÁRIO ia para todo mundo em cópia, e o `registrar_assinatura` só
  // confere se o token existe e se aquele signatário ainda não assinou, nunca
  // quem é a pessoa do outro lado. Quem estava em cópia assinava no lugar do
  // cliente, com um botão que dizia "visualizar".
  //
  // Uma tela de leitura sem token de assinatura ainda não existe. Enquanto não
  // existir, a cópia sai sem botão e diz o que aconteceu — é melhor não ter
  // link do que ter um que assina. O nome de quem assina entra escapado
  // porque vem do formulário de envio.
  const nomesQueAssinam = signatariosFinal
    .map((s) => escaparHtml(s.nome))
    .filter(Boolean)
    .join(", ");
  for (const email of copias) {
    await enviarDoTenant(admin, usuarioAtual?.tenant_id, {
      para: email,
      assunto: `Cópia: Contrato Softeum ${proposta.numero}`,
      html: emailBase(`
        <h2 style="margin-top:0;">Cópia do contrato enviado para assinatura</h2>
        <p>Você está recebendo uma cópia do contrato ${escaparHtml(proposta.numero)}, enviado para assinatura${nomesQueAssinam ? ` de ${nomesQueAssinam}` : ""}.</p>
        <p style="color:#64748b; font-size:13px;">O link de assinatura vai só para quem assina. Para ver o documento, peça a quem enviou o contrato.</p>
      `, { assinatura }),
    });
  }

  await supabase.from("propostas").update({ status: "enviada", enviada_em: new Date().toISOString() }).eq("id", id);
  await supabase.from("atividades").insert({
    negocio_id: proposta.negocio_id,
    usuario_id: user.id,
    tipo: "proposta",
    titulo: `Contrato ${proposta.numero} enviado para assinatura`,
    descricao: `Enviado para ${signatariosFinal.map((s) => s.email).join(", ")}.`,
  });
  if (proposta.negocio_id) {
    await supabase.from("negocios").update({ ultima_atividade_em: new Date().toISOString() }).eq("id", proposta.negocio_id);
  }

  return NextResponse.json({
    envelope,
    emailEnviado: algumEmailEnviado,
    emailErro: emailErro || null,
  });
}
