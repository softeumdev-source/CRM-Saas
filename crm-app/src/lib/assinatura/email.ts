import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { escaparHtml } from "@/lib/gmail/corpo";
import { enviarEmail } from "@/lib/resend";
import { enviarDoTenant } from "@/lib/gmail/enviarDoTenant";

/**
 * Os e-mails da plataforma. Layout em TABELA e estilos inline: é o que o
 * Outlook e o Gmail renderizam igual. Fundo declarado em tudo, para o tema
 * escuro dos clientes de e-mail não inverter o texto.
 */

// Visual Luma × Softeum: neutro, faixa escura no topo, títulos finos, botão em
// pílula. A única cor forte é o rosa do "assinar"; o resto é tinta e cinza.
const TINTA = "#16141f";
const SUAVE = "#4b4859";
const FRACA = "#5c586b";
const FIO = "#e3e1ec";
const RECUO = "#f4f3f8";
const FUNDO = "#efeef4";
const ROSA = "#f49ab8";
const ROSA_TINTA = "#3b0e22";
const LILAS = "#c2aaec";
const FONTE = "'Urbanist','Segoe UI',-apple-system,Roboto,Helvetica,Arial,sans-serif";

/** Endereço público do app, para o logo do cabeçalho (e-mail não lê caminho relativo). */
function urlDoApp(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
}

function moldura(conteudo: string, rodape?: string): string {
  const base = urlDoApp();
  const logo = base
    ? `<img src="${base}/logo-softeum.png" width="30" height="30" alt="" style="display:inline-block; vertical-align:middle; border:0; margin-right:10px;" />`
    : "";
  return `
<div style="background:${FUNDO}; padding:36px 12px; font-family:${FONTE};">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:580px; margin:0 auto; background:#ffffff; border-radius:24px; overflow:hidden; border:1px solid ${FIO};">
    <tr><td style="background:${TINTA}; padding:22px 32px;">
      ${logo}<span style="vertical-align:middle; color:#ffffff; font-size:17px; font-weight:600; letter-spacing:-0.01em;">Softeum <span style="color:${LILAS}; font-weight:400;">Sign</span></span>
    </td></tr>
    <tr><td style="height:3px; line-height:3px; font-size:0; background:${LILAS}; background-image:linear-gradient(90deg,#f6a6bf,#c2aaec,#7ebfec);">&nbsp;</td></tr>
    <tr><td style="padding:36px 32px 32px; color:${TINTA}; font-size:15px; line-height:1.6;">
      ${conteudo}
    </td></tr>
  </table>
  <p style="max-width:580px; margin:18px auto 0; text-align:center; color:${FRACA}; font-size:11px; line-height:1.6;">
    ${rodape ?? "Não compartilhe este e-mail: o link é pessoal e dá acesso ao documento."}<br/>
    Assinatura eletrônica nos termos da MP nº 2.200-2/2001 e da Lei nº 14.063/2020.
  </p>
</div>`;
}

/** Título grande e fino, como os números do app. */
function titulo(texto: string): string {
  return `<p style="margin:0 0 10px; font-size:28px; line-height:1.15; font-weight:300; letter-spacing:-0.02em; color:${TINTA};">${texto}</p>`;
}

function botao(href: string, texto: string, cor: "amarelo" | "violeta" = "amarelo"): string {
  // "amarelo" ficou como nome do papel (o botão de assinar); a cor agora é o rosa da Softeum.
  const fundo = cor === "amarelo" ? ROSA : TINTA;
  const tinta = cor === "amarelo" ? ROSA_TINTA : "#ffffff";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 24px;"><tr><td style="background:${fundo}; border-radius:999px;">
    <a href="${href}" style="display:inline-block; padding:14px 30px; color:${tinta}; font-weight:600; font-size:15px; text-decoration:none; border-radius:999px;">${escaparHtml(texto)}</a>
  </td></tr></table>`;
}

function cartaoDoDocumento(titulo: string, linha?: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${RECUO}; border:1px solid ${FIO}; border-radius:16px; margin:12px 0 4px;"><tr>
    <td width="44" style="padding:16px 0 16px 18px; vertical-align:top;">
      <div style="width:36px; height:36px; line-height:36px; border-radius:999px; background:#ffffff; border:1px solid ${FIO}; text-align:center; font-size:16px; color:${SUAVE};">&#128196;</div>
    </td>
    <td style="padding:16px 18px 16px 12px;">
      <div style="font-size:11px; color:${FRACA}; text-transform:uppercase; letter-spacing:0.08em; font-weight:600;">Documento</div>
      <div style="font-size:16px; font-weight:600; color:${TINTA}; margin-top:2px;">${escaparHtml(titulo)}</div>
      ${linha ? `<div style="font-size:13px; color:${SUAVE}; margin-top:4px;">${linha}</div>` : ""}
    </td>
  </tr></table>`;
}

export function emailConvite(p: {
  nome: string;
  remetente: string;
  empresa: string;
  titulo: string;
  mensagem?: string | null;
  link: string;
  papel: "assinar" | "aprovar" | "copia";
  expiraEm?: string | null;
  lembrete?: boolean;
}): { assunto: string; html: string } {
  const verbo = p.papel === "aprovar" ? "aprovar" : p.papel === "copia" ? "visualizar" : "assinar";
  const assunto = `${p.lembrete ? "Lembrete: " : ""}${p.remetente} enviou "${p.titulo}" para você ${verbo}`;
  const prazo = p.expiraEm
    ? `Disponível para ${verbo} até ${new Date(p.expiraEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`
    : "";
  const html = moldura(`
    ${titulo(p.lembrete ? "Ainda falta você" : "Você tem um documento para " + verbo)}
    <p style="margin:0 0 18px; color:${SUAVE};">Olá, ${escaparHtml(p.nome)}. <strong>${escaparHtml(p.remetente)}</strong> (${escaparHtml(p.empresa)}) enviou um documento para você ${verbo}.</p>
    ${cartaoDoDocumento(p.titulo, prazo)}
    ${p.mensagem ? `<div style="border-left:2px solid ${LILAS}; padding:4px 0 4px 14px; margin:20px 0 0; color:${TINTA}; white-space:pre-line;">${escaparHtml(p.mensagem)}</div>` : ""}
    ${botao(p.link, p.papel === "copia" ? "Ver documento" : "Revisar documento")}
    <p style="margin:0; font-size:12px; color:${FRACA};">Se o botão não funcionar, copie este endereço no navegador:<br/><span style="color:${SUAVE}; word-break:break-all;">${p.link}</span></p>
  `);
  return { assunto, html };
}

export function emailConcluido(p: { nome: string; titulo: string; link?: string }): { assunto: string; html: string } {
  return {
    assunto: `Concluído: "${p.titulo}" foi assinado por todos`,
    html: moldura(`
      ${titulo("Documento concluído")}
      <p style="margin:0 0 18px; color:${SUAVE};">Olá, ${escaparHtml(p.nome)}. Todas as partes assinaram. O PDF assinado, com o certificado de conclusão, segue anexo.</p>
      ${cartaoDoDocumento(p.titulo)}
      ${p.link ? botao(p.link, "Baixar documento assinado", "violeta") : ""}
    `, "Guarde este e-mail: o anexo é a via assinada do documento."),
  };
}

export function emailAviso(p: { nome: string; titulo: string; texto: string; link?: string; rotuloLink?: string }): string {
  return moldura(`
    <p style="margin:0 0 16px; color:${TINTA};">Olá, ${escaparHtml(p.nome)}.</p>
    <p style="margin:0 0 12px; color:${SUAVE};">${p.texto}</p>
    ${cartaoDoDocumento(p.titulo)}
    ${p.link ? botao(p.link, p.rotuloLink || "Abrir documento", "violeta") : ""}
  `, "Mensagem automática do Softeum Sign.");
}

/**
 * Envia pela caixa Gmail conectada da empresa (quando houver) e cai no Resend.
 * Devolve o erro em texto em vez de lançar: e-mail que falha não pode desfazer
 * uma assinatura nem um envio já gravados.
 */
export async function enviarMensagem(
  admin: SupabaseClient<Database>,
  tenantId: string,
  m: {
    para: string;
    assunto: string;
    html: string;
    nomeDoRemetente?: string | null;
    responderPara?: string | null;
    anexos?: { nome: string; conteudo: Buffer }[];
  },
): Promise<{ enviado: boolean; erro?: string }> {
  const viaGmail = await enviarDoTenant(admin, tenantId, {
    para: m.para,
    assunto: m.assunto,
    html: m.html,
    nomeDeExibicao: m.nomeDoRemetente ? `${m.nomeDoRemetente} via Softeum Sign` : undefined,
    anexos: m.anexos?.map((a) => ({ nome: a.nome, mime: "application/pdf", conteudo: a.conteudo })),
  }).catch((e: unknown) => ({ enviado: false, erro: e instanceof Error ? e.message : String(e) }));
  if (viaGmail.enviado) return { enviado: true };

  const viaResend = await enviarEmail({
    to: m.para,
    subject: m.assunto,
    html: m.html,
    replyTo: m.responderPara,
    nomeDoRemetente: m.nomeDoRemetente,
    anexos: m.anexos,
  });
  if (viaResend.sent) return { enviado: true };
  return { enviado: false, erro: viaResend.error || viaGmail.erro || "Falha ao enviar e-mail." };
}
