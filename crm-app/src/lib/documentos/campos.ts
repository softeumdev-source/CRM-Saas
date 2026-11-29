/**
 * Os documentos comerciais do Softeum Flow e os campos que mudam de cliente
 * para cliente.
 *
 * Os quatro modelos moram em `documentos/modelos/`:
 * - Proposta Comercial e Proposta Tecnica sao PDFs com FORMULARIO (campos
 *   nomeados). As chaves abaixo sao os nomes desses campos no PDF — mudar uma
 *   delas aqui sem mudar no PDF faz o campo sair em branco.
 * - Apresentacao e fixa: vai como esta.
 * - Contrato vem do Word, convertido em `contrato.json` pelo
 *   `scripts/contrato-docx-para-json.py`; as chaves sao as de `CAMPOS` la.
 *
 * Este arquivo e compartilhado: o formulario (cliente) monta os valores
 * iniciais com ele e o servidor valida as chaves com ele.
 */

import type { NegocioComRelacoes, Plano, Usuario } from "@/lib/types";

export type TipoDocumento = "comercial" | "tecnica" | "apresentacao" | "contrato";

export type DefinicaoCampo = {
  chave: string;
  rotulo: string;
  tipo: "texto" | "area" | "marcar";
  grupo: string;
  dica?: string;
};

export type Valores = Record<string, string | boolean>;

export const NOME_DO_DOCUMENTO: Record<TipoDocumento, string> = {
  comercial: "Proposta Comercial",
  tecnica: "Proposta Técnica",
  apresentacao: "Apresentação",
  contrato: "Contrato",
};

const MODULOS: DefinicaoCampo[] = [
  { chave: "modulo_email", rotulo: "Módulo E-mail", tipo: "marcar", grupo: "Módulos" },
  { chave: "modulo_whatsapp", rotulo: "Módulo WhatsApp", tipo: "marcar", grupo: "Módulos" },
  { chave: "vendedor_ia", rotulo: "Vendedor de IA", tipo: "marcar", grupo: "Módulos" },
];

export const CAMPOS: Record<TipoDocumento, DefinicaoCampo[]> = {
  comercial: [
    { chave: "cliente", rotulo: "Preparada para", tipo: "texto", grupo: "Capa" },
    { chave: "proposta_numero", rotulo: "Proposta nº", tipo: "texto", grupo: "Capa", dica: "Em branco: o sistema numera" },
    { chave: "data", rotulo: "Data", tipo: "texto", grupo: "Capa" },
    { chave: "validade_capa", rotulo: "Válida até", tipo: "texto", grupo: "Capa" },
    ...MODULOS,
    { chave: "erp_cliente", rotulo: "ERP do cliente", tipo: "texto", grupo: "Investimento" },
    { chave: "setup_valor", rotulo: "Valor do setup", tipo: "texto", grupo: "Investimento" },
    { chave: "setup_pagamento", rotulo: "Condição de pagamento do setup", tipo: "texto", grupo: "Investimento" },
    { chave: "pedidos_incluidos", rotulo: "Franquia: pedidos incluídos por mês", tipo: "texto", grupo: "Investimento" },
    { chave: "mensalidade_valor", rotulo: "Valor mensal", tipo: "texto", grupo: "Investimento" },
    { chave: "excedente_valor", rotulo: "Valor por pedido excedente", tipo: "texto", grupo: "Investimento" },
    { chave: "vendedor_ia_valor", rotulo: "Valor mensal do Vendedor de IA", tipo: "texto", grupo: "Investimento" },
    { chave: "validade", rotulo: "Validade da proposta", tipo: "texto", grupo: "Condições" },
    { chave: "primeira_mensalidade", rotulo: "Primeira mensalidade", tipo: "texto", grupo: "Condições" },
    { chave: "forma_pagamento", rotulo: "Forma de pagamento", tipo: "texto", grupo: "Condições" },
    { chave: "duracao_contrato", rotulo: "Duração do contrato", tipo: "texto", grupo: "Condições" },
    { chave: "observacoes", rotulo: "Observações", tipo: "area", grupo: "Condições" },
  ],
  tecnica: [{ chave: "empresa", rotulo: "Preparada para (empresa)", tipo: "texto", grupo: "Capa" }],
  apresentacao: [],
  contrato: [
    { chave: "cliente_razao", rotulo: "Razão social", tipo: "texto", grupo: "Cliente" },
    { chave: "cliente_cnpj", rotulo: "CNPJ", tipo: "texto", grupo: "Cliente" },
    { chave: "cliente_endereco", rotulo: "Endereço completo", tipo: "texto", grupo: "Cliente" },
    { chave: "cliente_representante_nome_cargo", rotulo: "Representado por (nome e cargo)", tipo: "texto", grupo: "Cliente" },
    ...MODULOS,
    { chave: "plano", rotulo: "Plano / modalidade", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "setup_valor", rotulo: "Taxa de implantação (R$)", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "setup_condicao", rotulo: "Taxa de implantação: condição", tipo: "texto", grupo: "Anexo I · Comercial", dica: "única, parcelada ou isenta" },
    { chave: "inicio_cobranca_mensal", rotulo: "Início da cobrança mensal", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "mensalidade_valor", rotulo: "Mensalidade de uso (R$)", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "franquia", rotulo: "Franquia mensal (pedidos)", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "excedente_valor", rotulo: "Valor por pedido excedente (R$)", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "ia_valor", rotulo: "Mensalidade do Vendedor de IA (R$)", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "ia_situacao", rotulo: "Vendedor de IA: situação", tipo: "texto", grupo: "Anexo I · Comercial", dica: "contratado ou não contratado" },
    { chave: "ia_inicio_cobranca", rotulo: "Início da cobrança do Vendedor de IA", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "vencimento_dia", rotulo: "Dia do vencimento", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "forma_pagamento", rotulo: "Forma de pagamento", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "prazo_inicial", rotulo: "Prazo inicial", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "renovacao", rotulo: "Renovação", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "servicos_adicionais", rotulo: "Serviços adicionais", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "condicoes_especiais", rotulo: "Condições comerciais especiais", tipo: "area", grupo: "Anexo I · Comercial" },
    { chave: "aprovado_por", rotulo: "Aprovado por", tipo: "texto", grupo: "Anexo I · Comercial" },
    { chave: "anexo_razao_cnpj", rotulo: "Razão social / CNPJ (Anexo I)", tipo: "texto", grupo: "Anexo I · Operação" },
    { chave: "contas_email", rotulo: "Contas de e-mail conectadas", tipo: "texto", grupo: "Anexo I · Operação" },
    { chave: "numero_whatsapp", rotulo: "Número de WhatsApp", tipo: "texto", grupo: "Anexo I · Operação" },
    { chave: "usuarios", rotulo: "Usuários", tipo: "texto", grupo: "Anexo I · Operação" },
    { chave: "erp_versao", rotulo: "ERP / versão", tipo: "texto", grupo: "Anexo I · Operação" },
    { chave: "integracao", rotulo: "Integração contratada", tipo: "texto", grupo: "Anexo I · Operação", dica: "API, webhook (aviso HTTPS) ou SFTP" },
    { chave: "email_softeum", rotulo: "E-mail da Softeum para notificações", tipo: "texto", grupo: "Anexo I · Operação" },
    { chave: "email_cliente", rotulo: "E-mail do cliente para notificações", tipo: "texto", grupo: "Anexo I · Operação" },
    { chave: "categorias_especiais", rotulo: "Dados pessoais: categorias especiais", tipo: "texto", grupo: "Dados e regras" },
    { chave: "contato_cliente", rotulo: "Contato do cliente (privacidade)", tipo: "texto", grupo: "Dados e regras" },
    { chave: "aprovacao_automatica", rotulo: "Aprovação automática de pedidos", tipo: "texto", grupo: "Dados e regras", dica: "Manual ou Automática" },
    { chave: "ia_conversa_compradores", rotulo: "Vendedor de IA conversa com compradores", tipo: "texto", grupo: "Dados e regras", dica: "Sim ou Não" },
    { chave: "regras_aprovacao", rotulo: "Regras específicas de aprovação automática", tipo: "area", grupo: "Dados e regras" },
    { chave: "limites_tolerancia", rotulo: "Limites de valor e tolerância", tipo: "area", grupo: "Dados e regras" },
    { chave: "situacoes_revisao", rotulo: "Situações que sempre exigem revisão humana", tipo: "area", grupo: "Dados e regras" },
    { chave: "responsaveis_regras", rotulo: "Responsáveis pelas regras (nome, cargo e e-mail)", tipo: "texto", grupo: "Dados e regras" },
    { chave: "limite_responsabilidade", rotulo: "Limite de responsabilidade (cláusula 14.4.1)", tipo: "texto", grupo: "Cláusulas" },
    { chave: "tecnica_numero", rotulo: "Proposta Técnica nº (Anexo II)", tipo: "texto", grupo: "Cláusulas" },
    { chave: "tecnica_versao", rotulo: "Proposta Técnica: versão", tipo: "texto", grupo: "Cláusulas" },
    { chave: "tecnica_data", rotulo: "Proposta Técnica: data", tipo: "texto", grupo: "Cláusulas" },
    { chave: "cidade", rotulo: "Cidade da assinatura", tipo: "texto", grupo: "Assinaturas" },
    { chave: "data_assinatura", rotulo: "Data da assinatura", tipo: "texto", grupo: "Assinaturas" },
    { chave: "softeum_executivo", rotulo: "Softeum: Executivo de Vendas", tipo: "texto", grupo: "Assinaturas" },
    { chave: "softeum_executivo_cpf", rotulo: "Softeum: CPF do executivo", tipo: "texto", grupo: "Assinaturas" },
    { chave: "cliente_representante_nome", rotulo: "Cliente: nome do representante", tipo: "texto", grupo: "Assinaturas" },
    { chave: "cliente_representante_cargo", rotulo: "Cliente: cargo", tipo: "texto", grupo: "Assinaturas" },
    { chave: "cliente_representante_cpf", rotulo: "Cliente: CPF do representante", tipo: "texto", grupo: "Assinaturas" },
    { chave: "testemunha1_nome", rotulo: "Testemunha 1: nome", tipo: "texto", grupo: "Assinaturas" },
    { chave: "testemunha1_cpf", rotulo: "Testemunha 1: CPF", tipo: "texto", grupo: "Assinaturas" },
    { chave: "testemunha2_nome", rotulo: "Testemunha 2: nome", tipo: "texto", grupo: "Assinaturas" },
    { chave: "testemunha2_cpf", rotulo: "Testemunha 2: CPF", tipo: "texto", grupo: "Assinaturas" },
  ],
};

/** Mantem so as chaves conhecidas do documento, com o tipo certo. */
export function limparValores(tipo: TipoDocumento, entrada: unknown): Valores {
  const bruto = (entrada && typeof entrada === "object" ? entrada : {}) as Record<string, unknown>;
  const out: Valores = {};
  for (const c of CAMPOS[tipo]) {
    const v = bruto[c.chave];
    if (c.tipo === "marcar") out[c.chave] = v === true;
    else out[c.chave] = typeof v === "string" ? v.slice(0, 2000) : "";
  }
  return out;
}

// ---------------------------------------------------------------------------
// Valores iniciais: o formulario abre ja preenchido com o que o CRM sabe.

const dinheiro = (n: number | null | undefined) =>
  Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const data = (d: Date) => d.toLocaleDateString("pt-BR");
const emDias = (dias: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return d;
};
const dataPorExtenso = (d: Date) =>
  d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });

/** A ultima proposta gerada no negocio, se houver: dela vem plano e valores. */
export type PropostaDeReferencia = {
  numero: string | null;
  valor_plataforma: number | null;
  valor_uso: number | null;
  valor_setup_plataforma: number | null;
  valor_setup_erp: number | null;
  valor_setup_catalogo: number | null;
  valor_excedente_pedido: number | null;
  prazo_contrato_meses: number | null;
  plano?: Plano | null;
  /** Os campos exatos da Proposta Comercial gerada (modelo novo). */
  campos_documento?: unknown;
  criado_em?: string | null;
};

/** "R$ 1.890,00" -> "1.890,00" (o contrato ja escreve o "R$" no texto). */
const semCifrao = (t: unknown) => String(t ?? "").replace(/^\s*R\$\s*/i, "").trim();

/** Os padrões de Configurações › Empresa e documentos (`tenants.config`). */
export type ConfigDosDocumentos = {
  cidade_assinatura?: string;
  validade_dias?: number;
  prazo_meses?: number;
  testemunha1_nome?: string;
  testemunha1_cpf?: string;
  testemunha2_nome?: string;
  testemunha2_cpf?: string;
  cpf_executivos?: Record<string, string>;
};

export function lerConfig(bruto: unknown): ConfigDosDocumentos {
  return bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as ConfigDosDocumentos) : {};
}

export function valoresIniciais(
  tipo: TipoDocumento,
  ctx: {
    negocio: NegocioComRelacoes;
    usuario: Usuario;
    proposta?: PropostaDeReferencia | null;
    plano?: Plano | null;
    config?: ConfigDosDocumentos;
  },
): Valores {
  const { negocio, usuario, proposta } = ctx;
  const cfg = ctx.config ?? {};
  const validadeDias = cfg.validade_dias && cfg.validade_dias > 0 ? cfg.validade_dias : 30;
  const plano = proposta?.plano ?? ctx.plano ?? null;
  const contato = negocio.contato;
  const empresa = contato?.empresa || contato?.nome || negocio.titulo || "";
  const mensal = proposta
    ? Number(proposta.valor_plataforma || 0) + Number(proposta.valor_uso || 0)
    : Number(negocio.valor || 0) ||
      Number(plano?.valor_plataforma_base || 0) + Number(plano?.valor_uso_base || 0);
  const setup = proposta
    ? Number(proposta.valor_setup_plataforma || 0) +
      Number(proposta.valor_setup_erp || 0) +
      Number(proposta.valor_setup_catalogo || 0)
    : Number(plano?.valor_setup_plataforma || 0) +
      Number(plano?.valor_setup_erp || 0) +
      Number(plano?.valor_setup_catalogo || 0);
  const excedente = proposta?.valor_excedente_pedido ?? plano?.valor_excedente_pedido ?? 0;
  const franquia = plano?.franquia_pedidos ? plano.franquia_pedidos.toLocaleString("pt-BR") : "";
  const meses = proposta?.prazo_contrato_meses || cfg.prazo_meses || 12;
  const numero = proposta?.numero || "";

  if (tipo === "comercial") {
    // Revisao de proposta: parte da ultima Proposta Comercial gerada (modulos,
    // valores, ERP, condicoes), com datas e numero novos.
    const anterior = (proposta?.campos_documento && typeof proposta.campos_documento === "object"
      ? proposta.campos_documento
      : null) as Valores | null;
    if (anterior) {
      return {
        ...anterior,
        cliente: empresa,
        proposta_numero: "",
        data: data(new Date()),
        validade_capa: data(emDias(validadeDias)),
        validade: data(emDias(validadeDias)),
      };
    }
    return {
      cliente: empresa,
      proposta_numero: "",
      data: data(new Date()),
      validade_capa: data(emDias(validadeDias)),
      modulo_email: true,
      modulo_whatsapp: false,
      vendedor_ia: false,
      erp_cliente: contato?.erp || "",
      setup_valor: `R$ ${dinheiro(setup)}`,
      setup_pagamento: "À vista",
      pedidos_incluidos: franquia || "0",
      mensalidade_valor: `R$ ${dinheiro(mensal)}`,
      excedente_valor: `R$ ${dinheiro(excedente)}`,
      vendedor_ia_valor: "Não contratado",
      validade: data(emDias(validadeDias)),
      primeira_mensalidade: "",
      forma_pagamento: "Boleto, PIX ou transferência",
      duracao_contrato: `${meses} meses`,
      observacoes: "",
    };
  }
  if (tipo === "tecnica") return { empresa };
  if (tipo === "apresentacao") return {};

  // O CONTRATO SAI DA PROPOSTA COMERCIAL ACEITA: modulos, valores, ERP e
  // condicoes vem dos campos exatos da ultima Proposta Comercial gerada.
  const pc = (proposta?.campos_documento && typeof proposta.campos_documento === "object"
    ? proposta.campos_documento
    : null) as Valores | null;
  const representante = contato?.nome || "";
  const cargo = contato?.cargo || "";
  const cidadeUf = [contato?.cidade, contato?.estado].filter(Boolean).join("/");
  // Os dados cadastrais da aba "Dados do cliente" valem mais que o nome fantasia.
  const razao = contato?.razao_social || empresa;
  const enderecoCompleto = [contato?.endereco, contato?.cep && `CEP ${contato.cep}`, cidadeUf].filter(Boolean).join(", ");
  const iaContratado = pc ? pc.vendedor_ia === true : false;
  const daProposta: Valores = pc
    ? {
        modulo_email: pc.modulo_email === true,
        modulo_whatsapp: pc.modulo_whatsapp === true,
        vendedor_ia: iaContratado,
        setup_valor: semCifrao(pc.setup_valor) || dinheiro(setup),
        setup_condicao: String(pc.setup_pagamento || "única").toLowerCase(),
        mensalidade_valor: semCifrao(pc.mensalidade_valor) || dinheiro(mensal),
        franquia: String(pc.pedidos_incluidos || franquia),
        excedente_valor: semCifrao(pc.excedente_valor) || dinheiro(excedente),
        ia_valor: iaContratado ? semCifrao(pc.vendedor_ia_valor) || "0,00" : "0,00",
        ia_situacao: iaContratado ? "contratado" : "não contratado",
        ia_inicio_cobranca: iaContratado ? "junto com a mensalidade" : "Não se aplica",
        inicio_cobranca_mensal: pc.primeira_mensalidade ? `a partir de ${String(pc.primeira_mensalidade)}` : "assinatura",
        forma_pagamento: String(pc.forma_pagamento || "boleto").toLowerCase(),
        prazo_inicial: String(pc.duracao_contrato || `${meses} meses`),
        erp_versao: String(pc.erp_cliente || ""),
        condicoes_especiais: String(pc.observacoes || "").trim() || "Não há",
        tecnica_data: String(pc.data || data(new Date())),
      }
    : {};

  return {
    cliente_razao: razao,
    cliente_cnpj: contato?.cnpj || "",
    cliente_endereco: enderecoCompleto,
    cliente_representante_nome_cargo: [representante, cargo].filter(Boolean).join(", "),
    modulo_email: true,
    modulo_whatsapp: false,
    vendedor_ia: false,
    plano: plano ? `Plano ${plano.nome}` : "",
    setup_valor: dinheiro(setup),
    setup_condicao: "única",
    inicio_cobranca_mensal: "assinatura",
    mensalidade_valor: dinheiro(mensal),
    franquia: franquia,
    excedente_valor: dinheiro(excedente),
    ia_valor: "0,00",
    ia_situacao: "não contratado",
    ia_inicio_cobranca: "Não se aplica",
    vencimento_dia: "10",
    forma_pagamento: "boleto",
    prazo_inicial: `${meses} meses`,
    renovacao: "automática",
    servicos_adicionais: "Não há",
    condicoes_especiais: "Não há",
    aprovado_por: "",
    anexo_razao_cnpj: [razao, contato?.cnpj].filter(Boolean).join(" / "),
    contas_email: "",
    numero_whatsapp: contato?.whatsapp || "",
    usuarios: "ilimitados, conforme plano",
    erp_versao: contato?.erp || "",
    integracao: "API",
    email_softeum: usuario.email || "",
    email_cliente: contato?.email || "",
    categorias_especiais: "não previstas",
    contato_cliente: [representante, contato?.email].filter(Boolean).join(" / "),
    aprovacao_automatica: "Manual",
    ia_conversa_compradores: "Não",
    regras_aprovacao: "Não há",
    limites_tolerancia: "Não há",
    situacoes_revisao: "Pedidos com divergência de preço, produto ou comprador",
    responsaveis_regras: "",
    limite_responsabilidade: "2 (duas)",
    tecnica_numero: numero,
    tecnica_versao: "1",
    tecnica_data: data(new Date()),
    cidade: cfg.cidade_assinatura || "Joinville/SC",
    data_assinatura: dataPorExtenso(new Date()),
    softeum_executivo: usuario.nome || "",
    softeum_executivo_cpf: cfg.cpf_executivos?.[usuario.id] || "",
    cliente_representante_nome: representante,
    cliente_representante_cargo: cargo,
    cliente_representante_cpf: contato?.representante_cpf || "",
    testemunha1_nome: cfg.testemunha1_nome || "",
    testemunha1_cpf: cfg.testemunha1_cpf || "",
    testemunha2_nome: cfg.testemunha2_nome || "",
    testemunha2_cpf: cfg.testemunha2_cpf || "",
    ...daProposta,
  };
}

/** Campos de texto que ficaram vazios: o formulario avisa antes de gerar. */
export function camposVazios(tipo: TipoDocumento, valores: Valores): DefinicaoCampo[] {
  // O numero da proposta em branco nao e falta: o sistema numera ao gerar.
  return CAMPOS[tipo].filter(
    (c) => c.tipo !== "marcar" && c.chave !== "proposta_numero" && !String(valores[c.chave] ?? "").trim(),
  );
}
