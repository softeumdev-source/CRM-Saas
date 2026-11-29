/**
 * Os modelos de e-mail do Softeum CRM ("Modelos de e-mail…" no compositor).
 * Texto puro: o compositor manda texto, e a assinatura entra sozinha no envio.
 * Variáveis: {{primeiro_nome}}, {{empresa}}, {{vendedor}}.
 */
export type ModeloDeEmail = { chave: string; rotulo: string; assunto: string; corpo: string };

export const MODELOS_DE_EMAIL: ModeloDeEmail[] = [
  {
    chave: "contato",
    rotulo: "Primeiro contato",
    assunto: "{{empresa}} + Softeum: automação de pedidos",
    corpo:
      "Olá {{primeiro_nome}}, tudo bem?\n\nSou {{vendedor}}, da Softeum. Ajudamos empresas a receber pedidos por e-mail e WhatsApp (PDF, Excel, Word, imagem) e lançá-los automaticamente no ERP, sem digitação.\n\nFaz sentido uma conversa rápida de 20 minutos para eu entender como funciona o recebimento de pedidos da {{empresa}}?",
  },
  {
    chave: "proposta",
    rotulo: "Envio de proposta",
    assunto: "Proposta comercial Softeum · {{empresa}}",
    corpo:
      "Olá {{primeiro_nome}}, tudo bem?\n\nConforme conversamos, segue em anexo a proposta comercial da Softeum para a {{empresa}}, com o plano, a franquia mensal de pedidos e as condições.\n\nFico à disposição para ajustar o que for preciso. Podemos falar amanhã para tirar dúvidas?",
  },
  {
    chave: "apresentacao",
    rotulo: "Envio de apresentação",
    assunto: "Apresentação Softeum · automação de pedidos",
    corpo:
      "Olá {{primeiro_nome}},\n\nSegue a apresentação da Softeum, mostrando como recebemos, lemos, validamos e lançamos os pedidos direto no ERP, por e-mail e WhatsApp, inclusive com a nossa IA vendedora.\n\nSe quiser, me encaminhe um pedido real (pode ocultar valores) que eu mostro na prática como ele entraria no seu sistema.",
  },
  {
    chave: "follow",
    rotulo: "Follow-up da proposta",
    assunto: "Re: Proposta comercial Softeum · {{empresa}}",
    corpo:
      "Olá {{primeiro_nome}}, tudo bem?\n\nPassando para saber se conseguiu avaliar a proposta. Ficou alguma dúvida sobre o plano ou sobre a implantação?\n\nSe fizer sentido, consigo reservar a agenda de implantação já para as próximas semanas.",
  },
  {
    chave: "demo",
    rotulo: "Agendar demonstração",
    assunto: "Demonstração Softeum · {{empresa}}",
    corpo:
      "Olá {{primeiro_nome}},\n\nQue tal uma demonstração de 20 minutos com um pedido real da {{empresa}}? Tenho disponibilidade nos próximos dias, é só me dizer o melhor horário.",
  },
];

export function preencherModelo(
  texto: string,
  v: { nome?: string | null; empresa?: string | null; vendedor?: string | null },
): string {
  const mapa: Record<string, string> = {
    primeiro_nome: (v.nome || "").trim().split(/\s+/)[0] || "tudo bem",
    nome: v.nome || "",
    empresa: v.empresa || "",
    vendedor: v.vendedor || "",
  };
  return texto.replace(/\{\{\s*(\w+)\s*\}\}/g, (todo, k: string) => mapa[k] ?? todo);
}
