import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { caminhoDoAnexo } from "@/lib/anexos";
import { limparValores, NOME_DO_DOCUMENTO, type TipoDocumento, type Valores } from "@/lib/documentos/campos";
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
    /** So na Proposta Comercial: o plano que define franquia, piso e excedente. */
    planoId?: string;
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

  // ------------------------------------------------------------ proposta comercial
  // A Proposta Comercial e o documento que o cliente aceita, e o contrato sai
  // dela. Por isso ela vira um REGISTRO (propostas, documento = 'proposta'),
  // com numero, plano e valores — e passa pela mesma regra de preco do
  // gerador antigo: vendedor nao cobra abaixo do plano sem desconto aprovado.
  let propostaComercial: { id: string; numero: string } | null = null;
  if (tipo === "comercial") {
    const r = await registrarPropostaComercial(supabase, user.id, negocio, valores, corpo.planoId);
    if ("erro" in r) return NextResponse.json({ error: r.erro }, { status: r.status });
    propostaComercial = r;
  }

  let documento;
  try {
    documento = await gerarDocumento(tipo, valores, empresa);
  } catch (e) {
    console.error("[documentos] falha ao gerar", tipo, e);
    if (propostaComercial) await supabase.from("propostas").delete().eq("id", propostaComercial.id);
    return NextResponse.json({ error: "Não foi possível gerar o documento." }, { status: 500 });
  }

  if (propostaComercial) {
    const caminhoProposta = `${negocio.tenant_id}/${negocio.id}/${propostaComercial.id}/proposta-${propostaComercial.numero}-comercial.pdf`;
    const { error: erroPdf } = await supabase.storage
      .from("documentos")
      .upload(caminhoProposta, documento.conteudo, { contentType: "application/pdf", upsert: true });
    if (erroPdf) {
      await supabase.from("propostas").delete().eq("id", propostaComercial.id);
      return NextResponse.json({ error: `Não foi possível guardar a proposta: ${erroPdf.message}` }, { status: 500 });
    }
    await supabase
      .from("propostas")
      .update({ pdf_comercial_path: caminhoProposta, campos_documento: valores })
      .eq("id", propostaComercial.id);
    // O valor do negocio passa a ser a mensalidade proposta.
    const mensal = dinheiroDoTexto(String(valores.mensalidade_valor ?? ""));
    if (mensal > 0) await supabase.from("negocios").update({ valor: mensal }).eq("id", negocio.id);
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
  // A Proposta Comercial e o anexo dela compartilham o MESMO id. E assim que o
  // envio do e-mail sabe qual proposta acabou de sair e a marca como enviada,
  // sem coluna nova nem adivinhar pelo nome do arquivo.
  const id = propostaComercial?.id ?? crypto.randomUUID();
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
    titulo: propostaComercial
      ? `Proposta Comercial ${propostaComercial.numero} gerada`
      : `${NOME_DO_DOCUMENTO[tipo]} ${tipo === "contrato" ? "gerado" : "gerada"} para o cliente`,
    usuario_id: user.id,
  });
  const { data: link } = await supabase.storage.from("documentos").createSignedUrl(caminho, 3600);
  return NextResponse.json({ anexo, url: link?.signedUrl ?? null, proposta: propostaComercial });
}

/** "R$ 1.890,00" -> 1890. Texto sem numero vira 0. */
function dinheiroDoTexto(t: string): number {
  const limpo = t.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  const n = Number(limpo);
  return Number.isFinite(n) ? n : 0;
}

type Sessao = Awaited<ReturnType<typeof createClient>>;

/**
 * Cria a linha da Proposta Comercial e devolve o numero (o banco numera, por
 * tenant). Aplica a regra de preco: fora o admin, mensalidade >= base do plano
 * (ou o desconto aprovado para este negocio) e setup >= R$ 500 (ou o aprovado).
 * Se o campo "Proposta nº" ficou vazio ou com o exemplo do modelo, ele recebe
 * o numero oficial.
 */
async function registrarPropostaComercial(
  supabase: Sessao,
  usuarioId: string,
  negocio: { id: string; tenant_id: string | null },
  valores: Valores,
  planoId: string | undefined,
): Promise<{ id: string; numero: string } | { erro: string; status: number }> {
  if (!planoId) return { erro: "Escolha o plano da proposta.", status: 400 };
  const [{ data: plano }, { data: usuario }] = await Promise.all([
    supabase.from("planos").select("*").eq("id", planoId).single(),
    supabase.from("usuarios").select("role").eq("id", usuarioId).single(),
  ]);
  if (!plano) return { erro: "Plano não encontrado.", status: 404 };
  const isAdmin = usuario?.role === "admin";

  const mensal = dinheiroDoTexto(String(valores.mensalidade_valor ?? ""));
  const setup = dinheiroDoTexto(String(valores.setup_valor ?? ""));
  const base = Number(plano.valor_plataforma_base) + Number(plano.valor_uso_base);
  let pisoMensal = base;
  let pisoSetup = 500;
  if (!isAdmin) {
    const { data: aprovacao } = await supabase
      .from("solicitacoes_desconto")
      .select("valor_mensal_solicitado, valor_setup_solicitado")
      .eq("negocio_id", negocio.id)
      .eq("status", "aprovado")
      .order("decidido_em", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (aprovacao) {
      pisoMensal = Math.min(pisoMensal, Number(aprovacao.valor_mensal_solicitado));
      pisoSetup = Math.min(pisoSetup, Number(aprovacao.valor_setup_solicitado));
    }
    const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    if (mensal < pisoMensal - 0.001) {
      return {
        erro: `A mensalidade mínima para este negócio é ${brl(pisoMensal)}. Para cobrar menos, peça aprovação de desconto.`,
        status: 422,
      };
    }
    if (setup < pisoSetup - 0.001) {
      return {
        erro: `O setup mínimo para este negócio é ${brl(pisoSetup)}. Para cobrar menos, peça aprovação de desconto.`,
        status: 422,
      };
    }
  }

  const meses = Number(String(valores.duracao_contrato ?? "").replace(/\D/g, "")) || 12;
  const { data: proposta, error } = await supabase
    .from("propostas")
    .insert({
      tenant_id: negocio.tenant_id,
      negocio_id: negocio.id,
      plano_id: plano.id,
      gerado_por: usuarioId,
      documento: "proposta",
      status: "rascunho",
      prazo_contrato_meses: meses,
      valor_plataforma: mensal,
      valor_uso: 0,
      valor_setup_plataforma: setup,
      valor_setup_erp: 0,
      valor_setup_catalogo: 0,
      valor_excedente_pedido: dinheiroDoTexto(String(valores.excedente_valor ?? "")) || Number(plano.valor_excedente_pedido),
      valor_plataforma_base_snapshot: isAdmin ? 0 : Math.min(Number(plano.valor_plataforma_base), pisoMensal),
      valor_uso_base_snapshot: isAdmin ? 0 : Number(plano.valor_uso_base),
      forma_pagamento: String(valores.forma_pagamento || "") || null,
      campos_documento: valores,
    })
    .select("id, numero")
    .single();
  if (error || !proposta) return { erro: error?.message || "Falha ao registrar a proposta.", status: 500 };

  const numeroDigitado = String(valores.proposta_numero ?? "").trim();
  if (!numeroDigitado || /^0+\//.test(numeroDigitado)) valores.proposta_numero = proposta.numero;
  return { id: proposta.id, numero: proposta.numero };
}
