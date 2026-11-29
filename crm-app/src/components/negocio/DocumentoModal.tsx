"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BadgePercent,
  Bot,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileSignature,
  FileText,
  Mail,
  MessageCircle,
  Paperclip,
} from "lucide-react";
import type { Anexo } from "@/lib/anexosUpload";
import type { NegocioComRelacoes, Plano, PropostaComRelacoes, SolicitacaoDesconto, Usuario } from "@/lib/types";
import { formatarMoeda } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import {
  CAMPOS,
  NOME_DO_DOCUMENTO,
  camposVazios,
  lerConfig,
  valoresIniciais,
  type ConfigDosDocumentos,
  type DefinicaoCampo,
  type TipoDocumento,
  type Valores,
} from "@/lib/documentos/campos";
import { AreaTexto, Botao, Campo, Entrada, Modal, Selecao } from "@/components/ui";

/**
 * O formulario de um documento comercial (Acoes rapidas e aba Documentos).
 *
 * Abre JA PREENCHIDO com o que o CRM sabe do negocio. A Proposta Comercial
 * tem o desenho do proprio documento (capa, modulos, investimento, condicoes)
 * e a regra de preco do plano; o Contrato vem da ULTIMA Proposta Comercial
 * gerada (o que o cliente aceitou), em secoes.
 *
 * Gerado, o PDF fica no negocio: da para abrir, baixar e anexar ao e-mail. O
 * contrato tem, alem disso, "Enviar para assinatura".
 */
export function DocumentoModal({
  tipo,
  assinatura = false,
  negocio,
  usuario,
  planos,
  propostas,
  aoFechar,
  aoAnexar,
  aoGerado,
  aoCriarContrato,
}: {
  tipo: TipoDocumento;
  /** Aberto por "Enviar para assinatura": o botao principal e o de assinatura. */
  assinatura?: boolean;
  negocio: NegocioComRelacoes;
  usuario: Usuario;
  planos: Plano[];
  propostas: PropostaComRelacoes[];
  aoFechar: () => void;
  /** O documento gerado vira anexo do e-mail. */
  aoAnexar: (anexo: Anexo) => void;
  /** Qualquer documento gerado (para a ficha recarregar a lista). */
  aoGerado?: () => void;
  /** O contrato foi registrado para assinatura (id do registro). */
  aoCriarContrato: (contratoId: string) => void;
}) {
  const isAdmin = usuario.role === "admin";
  const comerciais = useMemo(
    () => propostas.filter((p) => (p.documento ?? "proposta") === "proposta"),
    [propostas],
  );
  // O contrato nasce da ultima Proposta Comercial; da para escolher outra.
  const [baseId, setBaseId] = useState(comerciais[0]?.id ?? "");
  const base = comerciais.find((p) => p.id === baseId) ?? null;
  const [planoId, setPlanoId] = useState(base?.plano_id || planos[0]?.id || "");
  const plano = planos.find((p) => p.id === planoId) ?? null;

  const [valores, setValores] = useState<Valores>(() =>
    valoresIniciais(tipo, { negocio, usuario, proposta: base, plano: base?.plano ?? plano }),
  );
  const [gerando, setGerando] = useState<"anexo" | "assinatura" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [gerado, setGerado] = useState<{ anexo: Anexo; url: string | null } | null>(null);

  const vazios = camposVazios(tipo, valores);
  const nome = NOME_DO_DOCUMENTO[tipo];

  // Os padrões de Configurações › Empresa e documentos (testemunhas, cidade,
  // CPF do executivo, validade, prazo) entram assim que chegam, sem pisar no
  // que a pessoa já digitou.
  const [editados] = useState(() => new Set<string>());
  const [config, setConfig] = useState<ConfigDosDocumentos>({});
  useEffect(() => {
    if (!usuario.tenant_id) return;
    let vivo = true;
    void createClient()
      .from("tenants")
      .select("config")
      .eq("id", usuario.tenant_id)
      .maybeSingle()
      .then(({ data }) => {
        if (!vivo || !data) return;
        const cfg = lerConfig(data.config);
        setConfig(cfg);
        const comConfig = valoresIniciais(tipo, { negocio, usuario, proposta: base, plano: base?.plano ?? plano, config: cfg });
        const chaves = [
          "cidade",
          "softeum_executivo_cpf",
          "testemunha1_nome",
          "testemunha1_cpf",
          "testemunha2_nome",
          "testemunha2_cpf",
          "validade",
          "validade_capa",
          "prazo_inicial",
        ];
        setValores((atual) => {
          const novo = { ...atual };
          for (const k of chaves) if (k in comConfig && !editados.has(k)) novo[k] = comConfig[k];
          return novo;
        });
      });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uma vez por abertura do formulário
  }, []);

  const alterar = (chave: string, v: string | boolean) => {
    editados.add(chave);
    setValores((atual) => ({ ...atual, [chave]: v }));
    setGerado(null);
  };

  const trocarPlano = (id: string) => {
    setPlanoId(id);
    const p = planos.find((x) => x.id === id);
    if (!p) return;
    const novos = valoresIniciais("comercial", { negocio, usuario, plano: p, config });
    setValores((atual) => ({
      ...atual,
      pedidos_incluidos: novos.pedidos_incluidos,
      mensalidade_valor: novos.mensalidade_valor,
      setup_valor: novos.setup_valor,
      excedente_valor: novos.excedente_valor,
    }));
  };

  const trocarBase = (id: string) => {
    setBaseId(id);
    const b = comerciais.find((p) => p.id === id) ?? null;
    setValores(valoresIniciais("contrato", { negocio, usuario, proposta: b, plano: b?.plano ?? null, config }));
  };

  // ---------- regra de preco (so na Proposta Comercial, fora o admin)
  const [solicitacao, setSolicitacao] = useState<SolicitacaoDesconto | null>(null);
  useEffect(() => {
    if (tipo !== "comercial") return;
    void createClient()
      .from("solicitacoes_desconto")
      .select("*")
      .eq("negocio_id", negocio.id)
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setSolicitacao(data));
  }, [tipo, negocio.id]);
  const aprovado = solicitacao?.status === "aprovado" ? solicitacao : null;
  const baseMensal = Number(plano?.valor_plataforma_base || 0) + Number(plano?.valor_uso_base || 0);
  const pisoMensal = isAdmin ? 0 : aprovado ? Math.min(baseMensal, Number(aprovado.valor_mensal_solicitado)) : baseMensal;
  const pisoSetup = isAdmin ? 0 : aprovado ? Math.min(500, Number(aprovado.valor_setup_solicitado)) : 500;
  const mensal = dinheiro(valores.mensalidade_valor);
  const setup = dinheiro(valores.setup_valor);
  const abaixo = tipo === "comercial" && !isAdmin && (mensal < pisoMensal - 0.001 || setup < pisoSetup - 0.001);
  const [motivo, setMotivo] = useState("");
  const [pedindo, setPedindo] = useState(false);
  const pedirDesconto = async () => {
    setPedindo(true);
    const { data, error } = await createClient().rpc("solicitar_desconto", {
      p_negocio_id: negocio.id,
      p_plano_id: planoId,
      p_valor_mensal: mensal,
      p_valor_setup: setup,
      p_motivo: (motivo.trim() || null) as unknown as string,
    });
    setPedindo(false);
    if (error) setErro(`Não foi possível pedir o desconto: ${error.message}`);
    else setSolicitacao(data);
  };

  const gerar = async (destino: "anexo" | "assinatura") => {
    setGerando(destino);
    setErro(null);
    try {
      const r = await fetch("/api/documentos/gerar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ negocioId: negocio.id, tipo, valores, destino, planoId: tipo === "comercial" ? planoId : undefined }),
      });
      const dados = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro(dados.error || "Não foi possível gerar o documento.");
        return;
      }
      aoGerado?.();
      if (destino === "assinatura") {
        aoCriarContrato(dados.contrato?.id);
        return;
      }
      setGerado({ anexo: dados.anexo, url: dados.url });
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setGerando(null);
    }
  };

  const campo = (chave: string) => CAMPOS[tipo].find((c) => c.chave === chave)!;
  const entrada = (chave: string, extra?: { classe?: string; grande?: boolean }) => (
    <CampoDoDocumento d={campo(chave)} valor={valores[chave]} aoMudar={alterar} {...extra} />
  );

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={assinatura ? "Contrato para assinatura" : nome}
      largura={tipo === "comercial" || tipo === "contrato" ? "xl" : "lg"}
      rodape={
        <div className="flex w-full flex-wrap items-center gap-2">
          {gerado ? (
            <>
              <span className="mr-auto inline-flex items-center gap-1.5 text-rotulo font-semibold text-ok">
                <CheckCircle2 className="h-4 w-4" aria-hidden /> {nome} pront{tipo === "contrato" ? "o" : "a"}.
              </span>
              {gerado.url && (
                <a
                  href={gerado.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="foco inline-flex items-center gap-2 rounded-xl bg-recuo px-4 py-2.5 text-rotulo font-semibold text-tinta hover:bg-fio"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden /> Abrir PDF
                </a>
              )}
              <Botao
                variante="primario"
                icone={Paperclip}
                onClick={() => {
                  aoAnexar(gerado.anexo);
                  aoFechar();
                }}
              >
                Anexar ao e-mail
              </Botao>
            </>
          ) : (
            <>
              {vazios.length > 0 && tipo !== "apresentacao" && (
                <span className="mr-auto text-rotulo text-alerta">
                  {vazios.length} {vazios.length === 1 ? "campo vazio" : "campos vazios"}
                </span>
              )}
              <Botao variante="sutil" onClick={aoFechar}>
                Cancelar
              </Botao>
              <Botao
                variante={assinatura ? "secundario" : "primario"}
                icone={FileText}
                carregando={gerando === "anexo"}
                disabled={!!gerando || abaixo}
                title={abaixo ? "Valor abaixo do mínimo: peça aprovação de desconto." : undefined}
                onClick={() => void gerar("anexo")}
              >
                Gerar PDF
              </Botao>
              {tipo === "contrato" && (
                <Botao
                  variante={assinatura ? "primario" : "secundario"}
                  icone={FileSignature}
                  carregando={gerando === "assinatura"}
                  disabled={!!gerando}
                  onClick={() => void gerar("assinatura")}
                >
                  Enviar para assinatura
                </Botao>
              )}
            </>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {erro && <p className="rounded-xl bg-risco-fraco px-4 py-2.5 text-corpo font-medium text-risco">{erro}</p>}

        {tipo === "apresentacao" && (
          <div className="flex items-center gap-4 rounded-2xl bg-moldura p-5 text-moldura-tinta">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-moldura-realce text-white">
              <FileText className="h-6 w-6" aria-hidden />
            </span>
            <div>
              <p className="text-corpo-lg font-semibold text-white">Apresentação do Softeum Flow</p>
              <p className="text-rotulo">11 páginas, sem campos do cliente. Gere para abrir ou anexar ao e-mail.</p>
            </div>
          </div>
        )}

        {tipo === "tecnica" && (
          <>
            <CapaEscura titulo="Proposta Técnica" subtitulo="Softeum Pedidos · 20 páginas">
              {entrada("empresa", { grande: true, classe: "sm:col-span-3" })}
            </CapaEscura>
          </>
        )}

        {tipo === "comercial" && (
          <>
            <CapaEscura titulo="Proposta Comercial" subtitulo="Softeum Flow">
              {entrada("cliente", { grande: true, classe: "sm:col-span-3" })}
              {entrada("proposta_numero")}
              {entrada("data")}
              {entrada("validade_capa")}
            </CapaEscura>

            <Secao titulo="Plano" apoio="Define a franquia, o excedente e o valor mínimo.">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <Campo rotulo="Plano da proposta">
                  {(p) => (
                    <Selecao {...p} value={planoId} onChange={(e) => trocarPlano(e.target.value)}>
                      {planos.map((pl) => (
                        <option key={pl.id} value={pl.id}>
                          {pl.nome} — até {pl.franquia_pedidos.toLocaleString("pt-BR")} pedidos/mês
                        </option>
                      ))}
                    </Selecao>
                  )}
                </Campo>
                {!isAdmin && (
                  <p className="text-rotulo text-tinta-suave sm:pb-3">
                    Mínimo: <b className="text-tinta">{formatarMoeda(pisoMensal)}</b>/mês · setup{" "}
                    <b className="text-tinta">{formatarMoeda(pisoSetup)}</b>
                    {aprovado && <span className="text-ok"> (desconto aprovado)</span>}
                  </p>
                )}
              </div>
            </Secao>

            <Secao titulo="Módulos" apoio="Por onde os pedidos chegam. Os marcados entram na proposta.">
              <div className="grid gap-3 sm:grid-cols-3">
                <CartaoDeModulo
                  icone={Mail}
                  titulo="Módulo E-mail"
                  texto="Pedidos das caixas de e-mail entram sozinhos no ERP."
                  marcado={valores.modulo_email === true}
                  aoMudar={(v) => alterar("modulo_email", v)}
                />
                <CartaoDeModulo
                  icone={MessageCircle}
                  titulo="Módulo WhatsApp"
                  texto="O pedido chega pelo WhatsApp da empresa."
                  marcado={valores.modulo_whatsapp === true}
                  aoMudar={(v) => alterar("modulo_whatsapp", v)}
                />
                <CartaoDeModulo
                  icone={Bot}
                  escuro
                  titulo="Vendedor de IA"
                  texto="Atende e vende no WhatsApp. Mensalidade à parte."
                  marcado={valores.vendedor_ia === true}
                  aoMudar={(v) => {
                    alterar("vendedor_ia", v);
                    if (!v) alterar("vendedor_ia_valor", "Não contratado");
                    else if (valores.vendedor_ia_valor === "Não contratado") alterar("vendedor_ia_valor", "R$ ");
                  }}
                />
              </div>
            </Secao>

            <Secao titulo="Investimento">
              <div className="grid gap-3 lg:grid-cols-3">
                <div className="space-y-3 rounded-2xl border border-fio p-4">
                  <p className="text-corpo-lg font-semibold text-tinta">Setup</p>
                  {entrada("setup_valor", { grande: true })}
                  {entrada("setup_pagamento")}
                  {entrada("erp_cliente")}
                </div>
                <div className="space-y-3 rounded-2xl bg-acento-fraco p-4 ring-1 ring-acento/30">
                  <p className="text-corpo-lg font-semibold text-acento">Mensalidade</p>
                  {entrada("mensalidade_valor", { grande: true })}
                  {entrada("pedidos_incluidos")}
                </div>
                <div className="space-y-3 rounded-2xl border border-fio p-4">
                  <p className="text-corpo-lg font-semibold text-tinta">Excedente</p>
                  {entrada("excedente_valor", { grande: true })}
                  <p className="text-rotulo text-tinta-suave">Por pedido acima da franquia, só nos meses em que ela for ultrapassada.</p>
                </div>
              </div>
              {valores.vendedor_ia === true && (
                <div className="mt-3 grid gap-3 rounded-2xl bg-moldura p-4 sm:grid-cols-[1fr_16rem] sm:items-end">
                  <p className="text-corpo text-moldura-tinta">
                    <b className="text-white">Vendedor de IA</b> · mensalidade à parte, pede o Módulo WhatsApp.
                  </p>
                  {entrada("vendedor_ia_valor", { grande: true })}
                </div>
              )}
              {abaixo && (
                <PedidoDeDesconto
                  solicitacao={solicitacao}
                  motivo={motivo}
                  aoMudarMotivo={setMotivo}
                  pedindo={pedindo}
                  aoPedir={() => void pedirDesconto()}
                />
              )}
            </Secao>

            <Secao titulo="Condições">
              <div className="grid gap-3 sm:grid-cols-4">
                {entrada("validade")}
                {entrada("primeira_mensalidade")}
                {entrada("forma_pagamento")}
                {entrada("duracao_contrato")}
              </div>
              <div className="mt-3">{entrada("observacoes")}</div>
            </Secao>
          </>
        )}

        {tipo === "contrato" && (
          <>
            {comerciais.length > 0 ? (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-acento-fraco p-4">
                <FileText className="h-5 w-5 shrink-0 text-acento" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-corpo font-semibold text-tinta">Baseado na Proposta Comercial aceita</p>
                  <p className="text-rotulo text-tinta-suave">
                    Módulos, valores, ERP e condições vieram dela. Ajuste o que mudou na negociação.
                  </p>
                </div>
                <div className="w-full sm:w-72">
                  <Selecao aria-label="Proposta de base" value={baseId} onChange={(e) => trocarBase(e.target.value)}>
                    {comerciais.map((p) => (
                      <option key={p.id} value={p.id}>
                        Proposta {p.numero} · {formatarMoeda((p.valor_plataforma || 0) + (p.valor_uso || 0))}/mês ·{" "}
                        {p.criado_em ? new Date(p.criado_em).toLocaleDateString("pt-BR") : ""}
                      </option>
                    ))}
                  </Selecao>
                </div>
              </div>
            ) : (
              <p className="rounded-2xl bg-alerta-fraco p-4 text-corpo text-alerta">
                Nenhuma Proposta Comercial gerada neste negócio ainda. O contrato abre com os valores do plano — gere a
                proposta antes para que ele saia com o que foi negociado.
              </p>
            )}
            {assinatura && (
              <p className="flex items-center gap-2 text-rotulo text-tinta-suave">
                <Clock className="h-3.5 w-3.5" aria-hidden /> Depois de enviar, escolha quem assina e onde cada pessoa assina.
              </p>
            )}
            <SecoesDoContrato valores={valores} aoMudar={alterar} />
          </>
        )}
      </div>
    </Modal>
  );
}

// --------------------------------------------------------------- pecas

function dinheiro(v: unknown): number {
  const n = Number(String(v ?? "").replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function CampoDoDocumento({
  d,
  valor,
  aoMudar,
  classe = "",
  grande = false,
}: {
  d: DefinicaoCampo;
  valor: string | boolean | undefined;
  aoMudar: (chave: string, v: string | boolean) => void;
  classe?: string;
  grande?: boolean;
}) {
  return (
    <Campo rotulo={d.rotulo} dica={d.dica} className={classe}>
      {(p) =>
        d.tipo === "area" ? (
          <AreaTexto {...p} rows={3} value={String(valor ?? "")} onChange={(e) => aoMudar(d.chave, e.target.value)} />
        ) : (
          <Entrada
            {...p}
            value={String(valor ?? "")}
            onChange={(e) => aoMudar(d.chave, e.target.value)}
            className={grande ? "text-corpo-lg font-semibold tabular" : ""}
          />
        )
      }
    </Campo>
  );
}

function CapaEscura({ titulo, subtitulo, children }: { titulo: string; subtitulo: string; children: React.ReactNode }) {
  // A capa dos modelos e escura; aqui ela e um cartao claro com a faixa escura
  // em cima, para os campos continuarem legiveis no tema claro e no escuro.
  return (
    <section className="overflow-hidden rounded-2xl border border-fio">
      <div className="bg-moldura px-5 py-4">
        <p className="text-rotulo font-semibold uppercase tracking-widest text-moldura-fraca">{subtitulo}</p>
        <p className="text-titulo font-semibold text-white">{titulo}</p>
      </div>
      <div className="grid gap-3 p-5 sm:grid-cols-3">{children}</div>
    </section>
  );
}

function Secao({ titulo, apoio, children }: { titulo: string; apoio?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3">
        <h4 className="text-corpo-lg font-semibold text-tinta">{titulo}</h4>
        {apoio && <p className="text-rotulo text-tinta-suave">{apoio}</p>}
      </div>
      {children}
    </section>
  );
}

function CartaoDeModulo({
  icone: Icone,
  titulo,
  texto,
  marcado,
  escuro = false,
  aoMudar,
}: {
  icone: typeof Mail;
  titulo: string;
  texto: string;
  marcado: boolean;
  escuro?: boolean;
  aoMudar: (v: boolean) => void;
}) {
  return (
    <label
      className={`relative flex cursor-pointer flex-col gap-2 rounded-2xl border-2 p-4 transition-colors duration-150 ease-out ${
        marcado ? "border-acento" : "border-fio hover:border-fio-forte"
      } ${escuro ? "bg-moldura text-moldura-tinta" : "bg-superficie"}`}
    >
      <input
        type="checkbox"
        className="foco absolute right-4 top-4 h-5 w-5 accent-acento"
        checked={marcado}
        onChange={(e) => aoMudar(e.target.checked)}
      />
      <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${escuro ? "bg-moldura-realce text-white" : "bg-acento-fraco text-acento"}`}>
        <Icone className="h-5 w-5" aria-hidden />
      </span>
      <span className={`text-corpo-lg font-semibold ${escuro ? "text-white" : "text-tinta"}`}>{titulo}</span>
      <span className="text-rotulo">{texto}</span>
    </label>
  );
}

function PedidoDeDesconto({
  solicitacao,
  motivo,
  aoMudarMotivo,
  pedindo,
  aoPedir,
}: {
  solicitacao: SolicitacaoDesconto | null;
  motivo: string;
  aoMudarMotivo: (v: string) => void;
  pedindo: boolean;
  aoPedir: () => void;
}) {
  if (solicitacao?.status === "pendente") {
    return (
      <p className="mt-3 flex items-center gap-2 rounded-xl bg-alerta-fraco px-4 py-3 text-corpo text-alerta">
        <Clock className="h-4 w-4 shrink-0" aria-hidden /> Desconto de {formatarMoeda(Number(solicitacao.valor_mensal_solicitado))}/mês aguardando
        aprovação do admin. Você será avisado.
      </p>
    );
  }
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-alerta-fraco p-4">
      <p className="flex items-center gap-2 text-corpo font-semibold text-alerta">
        <BadgePercent className="h-4 w-4" aria-hidden /> Valor abaixo do mínimo do plano
        {solicitacao?.status === "recusado" ? " · o último pedido foi recusado" : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          value={motivo}
          onChange={(e) => aoMudarMotivo(e.target.value)}
          placeholder="Motivo do desconto (ex.: concorrente, volume, prazo)"
          className="foco min-w-60 flex-1 rounded-lg border border-fio bg-superficie px-3 py-2 text-corpo"
        />
        <Botao variante="primario" carregando={pedindo} onClick={aoPedir}>
          Pedir aprovação
        </Botao>
      </div>
    </div>
  );
}

/** As secoes do contrato: as primeiras abertas, o resto fecha e mostra quantos faltam. */
function SecoesDoContrato({ valores, aoMudar }: { valores: Valores; aoMudar: (chave: string, v: string | boolean) => void }) {
  const grupos = useMemo(() => {
    const m = new Map<string, DefinicaoCampo[]>();
    for (const c of CAMPOS.contrato) m.set(c.grupo, [...(m.get(c.grupo) || []), c]);
    return [...m.entries()];
  }, []);
  const abertasPorPadrao = new Set(["Cliente", "Módulos", "Anexo I · Comercial", "Assinaturas"]);
  return (
    <div className="space-y-3">
      {grupos.map(([grupo, lista]) => {
        const faltam = lista.filter((c) => c.tipo !== "marcar" && !String(valores[c.chave] ?? "").trim()).length;
        return (
          <details key={grupo} open={abertasPorPadrao.has(grupo)} className="group rounded-2xl border border-fio">
            <summary className="foco flex cursor-pointer list-none items-center gap-2 rounded-2xl px-4 py-3">
              <span className="text-corpo font-semibold text-tinta">{grupo}</span>
              {faltam > 0 ? (
                <span className="rounded-md bg-alerta-fraco px-1.5 text-rotulo font-semibold text-alerta">{faltam} vazio{faltam > 1 ? "s" : ""}</span>
              ) : (
                <CheckCircle2 className="h-4 w-4 text-ok" aria-label="completo" />
              )}
              <ChevronDown className="ml-auto h-4 w-4 text-tinta-fraca transition-transform duration-150 group-open:rotate-180" aria-hidden />
            </summary>
            <div className="border-t border-fio p-4">
              {lista[0].tipo === "marcar" ? (
                <div className="flex flex-wrap gap-2">
                  {lista.map((c) => (
                    <label
                      key={c.chave}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-corpo transition-colors duration-150 ease-out ${
                        valores[c.chave] === true ? "border-acento bg-acento-fraco text-acento" : "border-fio bg-superficie text-tinta"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="foco h-4 w-4 accent-acento"
                        checked={valores[c.chave] === true}
                        onChange={(e) => aoMudar(c.chave, e.target.checked)}
                      />
                      {c.rotulo}
                    </label>
                  ))}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {lista.map((c) => (
                    <CampoDoDocumento
                      key={c.chave}
                      d={c}
                      valor={valores[c.chave]}
                      aoMudar={aoMudar}
                      classe={c.tipo === "area" ? "sm:col-span-2" : ""}
                    />
                  ))}
                </div>
              )}
            </div>
          </details>
        );
      })}
    </div>
  );
}
