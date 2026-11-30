import type { Destinatario, Documento } from "@/lib/types";
import {
  BUCKET,
  linkDeAssinatura,
  registrarEvento,
  sha256,
  type Admin,
} from "@/lib/assinatura/servidor";
import { emailAviso, emailConcluido, emailConvite, enviarMensagem } from "@/lib/assinatura/email";
import { gerarPdfFinal } from "@/lib/assinatura/pdfFinal";
import { escaparHtml } from "@/lib/gmail/corpo";
import { caixasDeSaida } from "@/lib/gmail/caixa";

/**
 * Quem aparece como REMETENTE (certificado, resposta, cópia final). Com a
 * caixa Gmail da empresa conectada, o endereço é o dela (ex.: comercial@) e
 * não o e-mail de login de quem criou o envelope.
 */
export async function remetenteDo(admin: Admin, documento: Documento) {
  const [{ data: usuario }, { data: tenant }, caixas] = await Promise.all([
    documento.criado_por
      ? admin.from("usuarios").select("nome, email").eq("id", documento.criado_por).maybeSingle()
      : Promise.resolve({ data: null }),
    admin.from("tenants").select("nome").eq("id", documento.tenant_id).maybeSingle(),
    caixasDeSaida(admin, [documento.tenant_id]).catch(() => null),
  ]);
  const caixa = caixas?.get(documento.tenant_id);
  return {
    nome: usuario?.nome || tenant?.nome || "Softeum",
    email: caixa?.email || usuario?.email || "",
    empresa: tenant?.nome || "Softeum",
  };
}

export const participa = (d: Pick<Destinatario, "papel">) => d.papel === "assinar" || d.papel === "aprovar";

/** Envia o convite (ou o lembrete) a um destinatário e deixa o rastro. */
export async function convidar(
  admin: Admin,
  documento: Documento,
  d: Destinatario,
  origem: string,
  o: { lembrete?: boolean; usuarioId?: string | null } = {},
) {
  const rem = await remetenteDo(admin, documento);
  const { assunto, html } = emailConvite({
    nome: d.nome,
    remetente: rem.nome,
    empresa: rem.empresa,
    titulo: documento.titulo,
    mensagem: documento.mensagem,
    link: linkDeAssinatura(origem, d.token),
    papel: d.papel as "assinar" | "aprovar" | "copia",
    expiraEm: documento.expira_em,
    lembrete: o.lembrete,
  });
  const r = await enviarMensagem(admin, documento.tenant_id, {
    para: d.email,
    assunto,
    html,
    nomeDoRemetente: rem.nome,
    responderPara: rem.email,
  });
  await registrarEvento(admin, {
    documento_id: documento.id,
    destinatario_id: d.id,
    usuario_id: o.usuarioId ?? null,
    tipo: o.lembrete ? "lembrete" : "email",
    descricao: r.enviado
      ? `${o.lembrete ? "Lembrete enviado" : "Convite enviado"} para ${d.nome} <${d.email}>`
      : `Falha ao enviar e-mail para ${d.email}: ${r.erro}`,
  });
  return r;
}

/**
 * Libera quem é a vez. Paralelo: todos os participantes de uma vez.
 * Sequencial: o menor número de ordem ainda não assinado (pessoas com o MESMO
 * número assinam juntas, como no DocuSign).
 */
export async function liberarVez(admin: Admin, documentoId: string, origem: string, usuarioId?: string | null) {
  const { data: documento } = await admin.from("assin_documentos").select("*").eq("id", documentoId).single();
  if (!documento || documento.status !== "enviado") return { liberados: 0 };
  const { data: todos } = await admin
    .from("assin_destinatarios")
    .select("*")
    .eq("documento_id", documentoId)
    .order("ordem");
  const participantes = (todos || []).filter(participa);
  const faltando = participantes.filter((d) => d.status !== "assinado");
  if (faltando.length === 0) return { liberados: 0 };

  const vez = documento.ordem_sequencial
    ? faltando.filter((d) => d.ordem === Math.min(...faltando.map((f) => f.ordem)))
    : faltando;
  const liberar = vez.filter((d) => d.status === "aguardando");
  const agora = new Date().toISOString();

  for (const d of liberar) {
    await admin.from("assin_destinatarios").update({ status: "pendente", enviado_em: agora }).eq("id", d.id);
    await convidar(admin, documento, { ...d, status: "pendente", enviado_em: agora }, origem, { usuarioId });
  }
  return { liberados: liberar.length };
}

/** Se todo participante assinou: gera o PDF final, grava e avisa todo mundo. */
export async function concluirSeTerminou(admin: Admin, documentoId: string, origem: string) {
  const { data: documento } = await admin.from("assin_documentos").select("*").eq("id", documentoId).single();
  if (!documento || documento.status !== "enviado") return false;
  const { data: destinatarios } = await admin
    .from("assin_destinatarios")
    .select("*")
    .eq("documento_id", documentoId)
    .order("ordem");
  const lista = destinatarios || [];
  const participantes = lista.filter(participa);
  if (participantes.length === 0 || participantes.some((d) => d.status !== "assinado")) return false;

  // Marca como concluído ANTES de gerar: duas assinaturas simultâneas não
  // podem gerar dois PDFs. O `eq status enviado` é a trava.
  const concluidoEm = new Date().toISOString();
  const { data: travado } = await admin
    .from("assin_documentos")
    .update({ status: "concluido", concluido_em: concluidoEm })
    .eq("id", documentoId)
    .eq("status", "enviado")
    .select("id");
  if (!travado?.length) return false;

  await registrarEvento(admin, {
    documento_id: documentoId,
    tipo: "concluido",
    descricao: "Todos os destinatários concluíram. Envelope finalizado.",
  });

  const rem = await remetenteDo(admin, documento);
  let pdfFinal: Uint8Array | null = null;
  try {
    const [{ data: arquivo }, { data: campos }, { data: eventos }] = await Promise.all([
      admin.storage.from(BUCKET).download(documento.arquivo_path),
      admin.from("assin_campos").select("*").eq("documento_id", documentoId),
      admin.from("assin_eventos").select("*").eq("documento_id", documentoId).order("criado_em"),
    ]);
    if (!arquivo) throw new Error("PDF original não encontrado no armazenamento.");
    pdfFinal = await gerarPdfFinal({
      original: new Uint8Array(await arquivo.arrayBuffer()),
      documento: { ...documento, status: "concluido", concluido_em: concluidoEm },
      destinatarios: lista,
      campos: campos || [],
      eventos: eventos || [],
      remetente: { nome: rem.nome, email: rem.email },
      empresa: rem.empresa,
    });
    const caminho = documento.arquivo_path.replace(/original\.pdf$/, "assinado.pdf");
    const { error: erroUpload } = await admin.storage
      .from(BUCKET)
      .upload(caminho, pdfFinal, { contentType: "application/pdf", upsert: true });
    if (erroUpload) throw erroUpload;
    await admin
      .from("assin_documentos")
      .update({ assinado_path: caminho, hash_final: sha256(pdfFinal) })
      .eq("id", documentoId);
  } catch (e) {
    console.error("[assinatura] falha ao gerar o PDF final", e);
    await registrarEvento(admin, {
      documento_id: documentoId,
      tipo: "erro",
      descricao: `Falha ao gerar o PDF assinado: ${e instanceof Error ? e.message : String(e)}`,
    });
  }

  // Todos recebem a via assinada: participantes, cópias e o remetente.
  const nomeArquivo = `${documento.titulo.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "documento"} - assinado.pdf`;
  const anexos = pdfFinal ? [{ nome: nomeArquivo, conteudo: Buffer.from(pdfFinal) }] : undefined;
  const enviados = new Set<string>();
  for (const d of lista) {
    const chave = d.email.toLowerCase();
    if (enviados.has(chave)) continue;
    enviados.add(chave);
    const { assunto, html } = emailConcluido({ nome: d.nome, titulo: documento.titulo, link: `${origem}/assinar/${d.token}` });
    await enviarMensagem(admin, documento.tenant_id, { para: d.email, assunto, html, nomeDoRemetente: rem.nome, responderPara: rem.email, anexos });
  }
  if (rem.email && !enviados.has(rem.email.toLowerCase())) {
    const { assunto, html } = emailConcluido({ nome: rem.nome, titulo: documento.titulo, link: `${origem}/documentos/${documento.id}` });
    await enviarMensagem(admin, documento.tenant_id, { para: rem.email, assunto, html, anexos });
  }
  return true;
}

/** Avisa o remetente de algo que aconteceu no envelope (recusa, expiração). */
export async function avisarRemetente(admin: Admin, documento: Documento, origem: string, assunto: string, texto: string) {
  const rem = await remetenteDo(admin, documento);
  if (!rem.email) return;
  await enviarMensagem(admin, documento.tenant_id, {
    para: rem.email,
    assunto,
    html: emailAviso({
      nome: rem.nome,
      titulo: documento.titulo,
      texto: escaparHtml(texto),
      link: `${origem}/documentos/${documento.id}`,
      rotuloLink: "Ver o envelope",
    }),
  });
}
