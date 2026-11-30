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

const VIOLETA = "#4c2bd9";
const NOITE = "#17112e";
const AMARELO = "#ffc928";

function moldura(conteudo: string, rodape?: string): string {
  return `
<div style="background:#f6f5fa; padding:32px 12px; font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:580px; margin:0 auto; background:#ffffff; border-radius:14px; overflow:hidden; border:1px solid #e4e1ee;">
    <tr><td style="background:${NOITE}; padding:18px 28px;">
      <span style="color:#ffffff; font-size:17px; font-weight:700; letter-spacing:-0.01em;">Softeum <span style="color:${AMARELO};">Sign</span></span>
    </td></tr>
    <tr><td style="padding:32px 28px 28px; color:#17112e; font-size:14px; line-height:1.6;">
      ${conteudo}
    </td></tr>
  </table>
  <p style="max-width:580px; margin:16px auto 0; text-align:center; color:#6b6585; font-size:11px; line-height:1.5;">
    ${rodape ?? "Não compartilhe este e-mail: o link é pessoal e dá acesso ao documento."}<br/>
    Assinatura eletrônica nos termos da MP nº 2.200-2/2001 e da Lei nº 14.063/2020.
  </p>
</div>`;
}

function botao(href: string, texto: string, cor: "amarelo" | "violeta" = "amarelo"): string {
  const fundo = cor === "amarelo" ? AMARELO : VIOLETA;
  const tinta = cor === "amarelo" ? "#1a1300" : "#ffffff";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;"><tr><td style="background:${fundo}; border-radius:8px;">
    <a href="${href}" style="display:inline-block; padding:13px 28px; color:${tinta}; font-weight:700; font-size:14px; text-decoration:none;">${escaparHtml(texto)}</a>
  </td></tr></table>`;
}

function cartaoDoDocumento(titulo: string, linha?: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f0eef7; border-radius:10px; margin:8px 0 4px;"><tr><td style="padding:14px 16px;">
    <div style="font-size:11px; color:#5f5977; text-transform:uppercase; letter-spacing:0.06em; font-weight:600;">Documento</div>
    <div style="font-size:15px; font-weight:700; color:#17112e; margin-top:2px;">${escaparHtml(titulo)}</div>
    ${linha ? `<div style="font-size:12px; color:#4a4462; margin-top:4px;">${linha}</div>` : ""}
  </td></tr></table>`;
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
    <p style="margin:0 0 6px; font-size:20px; font-weight:700; letter-spacing:-0.01em;">${p.lembrete ? "Ainda falta você" : "Você tem um documento para " + verbo}</p>
    <p style="margin:0 0 16px; color:#4a4462;">Olá, ${escaparHtml(p.nome)}. <strong>${escaparHtml(p.remetente)}</strong> (${escaparHtml(p.empresa)}) enviou um documento para você ${verbo}.</p>
    ${cartaoDoDocumento(p.titulo, prazo)}
    ${p.mensagem ? `<div style="border-left:3px solid ${VIOLETA}; padding:4px 0 4px 12px; margin:18px 0 0; color:#17112e; white-space:pre-line;">${escaparHtml(p.mensagem)}</div>` : ""}
    ${botao(p.link, p.papel === "copia" ? "Ver documento" : "Revisar documento")}
    <p style="margin:0; font-size:12px; color:#5f5977;">Se o botão não funcionar, copie este endereço no navegador:<br/><span style="color:${VIOLETA}; word-break:break-all;">${p.link}</span></p>
  `);
  return { assunto, html };
}

export function emailConcluido(p: { nome: string; titulo: string; link?: string }): { assunto: string; html: string } {
  return {
    assunto: `Concluído: "${p.titulo}" foi assinado por todos`,
    html: moldura(`
      <p style="margin:0 0 6px; font-size:20px; font-weight:700;">Documento concluído ✓</p>
      <p style="margin:0 0 16px; color:#4a4462;">Olá, ${escaparHtml(p.nome)}. Todas as partes assinaram. O PDF assinado, com o certificado de conclusão, segue anexo.</p>
      ${cartaoDoDocumento(p.titulo)}
      ${p.link ? botao(p.link, "Baixar documento assinado", "violeta") : ""}
    `, "Guarde este e-mail: o anexo é a via assinada do documento."),
  };
}

export function emailAviso(p: { nome: string; titulo: string; texto: string; link?: string; rotuloLink?: string }): string {
  return moldura(`
    <p style="margin:0 0 16px; color:#17112e;">Olá, ${escaparHtml(p.nome)}.</p>
    <p style="margin:0 0 12px; color:#4a4462;">${p.texto}</p>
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
