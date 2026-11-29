"use client";

import { useState } from "react";
import { Check, Loader2, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { NegocioComRelacoes } from "@/lib/types";
import { ORIGENS_DO_NEGOCIO, rotuloDaOrigem } from "@/lib/types";
import { formatarDataHora, type AtividadeComUsuario } from "@/lib/atividades";
import { Alerta, AreaTexto, Apoio, Botao, Campo, Cartao, Entrada, Rotulo, Selecao, Selo, Vazio } from "@/components/ui";

/** O tipo cru vira uma palavra legivel quando a atividade nao tem titulo. */
function rotuloDoTipo(tipo: string | null): string {
  const mapa: Record<string, string> = {
    ligacao: "Ligação",
    email: "E-mail",
    whatsapp: "WhatsApp",
    reuniao: "Reunião",
    nota: "Nota",
    tarefa: "Tarefa",
  };
  return mapa[tipo ?? ""] ?? "Atividade";
}


/**
 * `AAAA-MM-DD` (ou um ISO completo) como `04/09/2026`, sem passar por `Date`.
 *
 * Fatiar a string é DE PROPÓSITO. `new Date("2026-09-06")` é meia-noite em UTC:
 * formatado no fuso de quem olha, vira dia 5 à noite no Brasil — a previsão de
 * fechamento apareceria um dia antes da que está gravada. Data sem hora não tem
 * fuso, e tratá-la como instante é inventar um.
 */
function dataCurta(iso: string | null | undefined): string | null {
  const [ano, mes, dia] = (iso || "").slice(0, 10).split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : null;
}

/** Uma linha de metadado do resumo: rótulo à esquerda, valor à direita. */
function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-rotulo text-tinta-suave shrink-0">{rotulo}</dt>
      <dd className="text-corpo text-tinta text-right min-w-0 truncate">{children}</dd>
    </div>
  );
}

type CamposDoContato = {
  nome: string;
  empresa: string | null;
  email: string | null;
  telefone: string | null;
  whatsapp: string | null;
  cnpj: string | null;
  cargo: string | null;
  cidade: string | null;
  estado: string | null;
  razao_social: string | null;
  endereco: string | null;
  cep: string | null;
  representante_cpf: string | null;
  segmento: string | null;
  erp: string | null;
  pedidos_mes: number | null;
  observacoes: string | null;
  origem: string | null;
};

export function VisaoGeralTab({
  negocio,
  atividades = [],
  onAtualizarContato,
}: {
  negocio: NegocioComRelacoes;
  /** O histórico do negócio. Já vinha carregado na página e ia só para a aba
      de Cadência — a "Visão Geral" não mostrava nada do que aconteceu. */
  atividades?: AtividadeComUsuario[];
  onAtualizarContato: (campos: Partial<NonNullable<NegocioComRelacoes["contato"]>>) => void;
}) {
  /** Só o que já foi FEITO. O que está agendado é assunto da aba Atividades. */
  const registradas = atividades.filter((a) => a.concluida !== false);
  const [nome, setNome] = useState(negocio.contato?.nome || "");
  const [empresa, setEmpresa] = useState(negocio.contato?.empresa || "");
  const [email, setEmail] = useState(negocio.contato?.email || "");
  const [telefone, setTelefone] = useState(negocio.contato?.telefone || "");
  const [whatsapp, setWhatsapp] = useState(negocio.contato?.whatsapp || "");
  const [cnpj, setCnpj] = useState(negocio.contato?.cnpj || "");
  const [cargo, setCargo] = useState(negocio.contato?.cargo || "");
  // A cidade ja vinha preenchida do banco e nao tinha onde aparecer: a
  // importacao de planilha grava `contatos.cidade` (ver `CAMPOS_IMPORTAVEIS`
  // em lib/importarLeads.ts, e o proprio texto da tela de importacao promete
  // a coluna, em LeadsTab.tsx:396), e nenhuma tela lia de volta. Entra ao lado
  // da UF, que ja estava aqui.
  const [cidade, setCidade] = useState(negocio.contato?.cidade || "");
  // O estado antes se chamava `industria` mas gravava em `contato.estado`. Um
  // nome mentindo sobre o campo e o comeco de um bug.
  const [uf, setUf] = useState(negocio.contato?.estado || "");
  // A prioridade agora faz parte do MESMO formulario. Antes era um <select>
  // nao controlado que gravava sozinho no change, sem tratar erro — dois
  // modelos de salvamento na mesma tela, e um deles invisivel.
  const [prioridade, setPrioridade] = useState(negocio.prioridade || "media");
  // Dados cadastrais (como no Softeum CRM): preenchem a proposta e o contrato.
  const c0 = negocio.contato;
  const [razao, setRazao] = useState(c0?.razao_social || "");
  const [endereco, setEndereco] = useState(c0?.endereco || "");
  const [cep, setCep] = useState(c0?.cep || "");
  const [cpfRep, setCpfRep] = useState(c0?.representante_cpf || "");
  const [segmento, setSegmento] = useState(c0?.segmento || "");
  const [erp, setErp] = useState(c0?.erp || "");
  const [pedidosMes, setPedidosMes] = useState(c0?.pedidos_mes != null ? String(c0.pedidos_mes) : "");
  const [observacoes, setObservacoes] = useState(c0?.observacoes || "");
  const [origem, setOrigem] = useState(c0?.origem || "manual");
  const valorInicial = negocio.valor != null ? String(negocio.valor).replace(".", ",") : "";
  const [valor, setValor] = useState(valorInicial);

  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const semCnpj = !cnpj.trim();

  const salvar = async () => {
    if (!negocio.contato) return;
    setSalvando(true);
    setErro(null);
    const supabase = createClient();
    const agora = new Date().toISOString();

    const campos: CamposDoContato = {
      nome: nome.trim(),
      empresa: empresa.trim() || null,
      email: email.trim() || null,
      telefone: telefone.trim() || null,
      whatsapp: whatsapp.trim() || null,
      cnpj: cnpj.trim() || null,
      cargo: cargo.trim() || null,
      cidade: cidade.trim() || null,
      estado: uf.trim() || null,
      razao_social: razao.trim() || null,
      endereco: endereco.trim() || null,
      cep: cep.trim() || null,
      representante_cpf: cpfRep.trim() || null,
      segmento: segmento.trim() || null,
      erp: erp.trim() || null,
      pedidos_mes: pedidosMes.trim() ? Number(pedidosMes) || null : null,
      observacoes: observacoes.trim() || null,
      origem: origem || null,
    };
    const valorNumero = Number(valor.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "")) || 0;
    const mudouNegocio = prioridade !== (negocio.prioridade || "media") || valor !== valorInicial;

    const [contatoR, negocioR] = await Promise.all([
      supabase.from("contatos").update({ ...campos, atualizado_em: agora }).eq("id", negocio.contato.id),
      // Prioridade vive em `negocios`, nao em `contatos` — sao duas tabelas,
      // mas um botao so, porque para quem usa e um formulario so.
      !mudouNegocio
        ? Promise.resolve({ error: null })
        : supabase.from("negocios").update({ prioridade, valor: valorNumero, atualizado_em: agora }).eq("id", negocio.id),
    ]);

    setSalvando(false);
    const falha = contatoR.error || negocioR.error;
    if (falha) {
      setErro(
        falha.message.includes("dominio") || falha.message.includes("concorrentes")
          ? "Não é permitido cadastrar e-mails deste domínio."
          : falha.message.includes("duplicate") || (falha as { code?: string }).code === "23505"
            ? "Já existe um contato com este e-mail."
            : falha.message,
      );
      return;
    }

    setSalvo(true);
    onAtualizarContato(campos);
    setTimeout(() => setSalvo(false), 2000);
  };

  return (
    // `items-start`: sem ele o grid usa `stretch` e o cartão da direita — que
    // tem um terço do conteúdo do formulário ao lado — era esticado até a
    // altura dele, deixando ~350px de branco no rodapé.
    <div className="grid gap-4 md:grid-cols-2 md:items-start">
      <Cartao className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Rotulo>Dados do cliente</Rotulo>
            <Apoio>Vale para todos os negócios deste cliente e preenche a proposta e o contrato.</Apoio>
          </div>
          <div aria-live="polite" className="flex h-5 items-center gap-1">
            {salvando ? (
              <span className="flex items-center gap-1 text-rotulo text-tinta-fraca">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Salvando…
              </span>
            ) : salvo ? (
              <span className="flex items-center gap-1 text-rotulo font-medium text-ok">
                <Check className="h-3.5 w-3.5" aria-hidden /> Salvo
              </span>
            ) : null}
          </div>
        </div>

        {erro ? <Alerta tom="risco" urgente>{erro}</Alerta> : null}

        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Nome do contato" obrigatorio>
            {(p) => <Entrada {...p} value={nome} onChange={(e) => setNome(e.target.value)} />}
          </Campo>
          <Campo rotulo="Empresa">
            {(p) => <Entrada {...p} value={empresa} onChange={(e) => setEmpresa(e.target.value)} />}
          </Campo>
          <Campo rotulo="E-mail">
            {(p) => <Entrada {...p} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Campo>
          <Campo rotulo="Telefone">
            {(p) => <Entrada {...p} value={telefone} onChange={(e) => setTelefone(e.target.value)} />}
          </Campo>
        </div>

        <Campo rotulo="WhatsApp" dica="É por aqui que a conversa do card acontece.">
          {(p) => (
            <Entrada {...p} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(00) 00000-0000" />
          )}
        </Campo>

        <Campo
          rotulo="CNPJ"
          erro={semCnpj ? "Sem CNPJ não é possível gerar a proposta." : null}
        >
          {(p) => (
            <Entrada {...p} value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0000-00" />
          )}
        </Campo>

        <Campo rotulo="Cargo">
          {(p) => <Entrada {...p} value={cargo} onChange={(e) => setCargo(e.target.value)} />}
        </Campo>

        {/* Cidade e UF na mesma linha porque sao a mesma pergunta, e o Cargo
            sobe para largura cheia em vez de os tres se espremerem em tres
            colunas — num cartao de meia pagina, "Estado (UF)" quebraria o
            rotulo em duas linhas. E a mesma cadencia do CNPJ e do WhatsApp
            logo acima, que ja ocupam a largura toda. */}
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Cidade">
            {(p) => <Entrada {...p} value={cidade} onChange={(e) => setCidade(e.target.value)} />}
          </Campo>
          <Campo rotulo="Estado (UF)">
            {(p) => <Entrada {...p} value={uf} onChange={(e) => setUf(e.target.value)} maxLength={2} />}
          </Campo>
        </div>

        <div className="mt-1 border-t border-fio pt-4">
          <Rotulo>Dados para proposta e contrato</Rotulo>
        </div>
        <Campo rotulo="Razão social">
          {(p) => <Entrada {...p} value={razao} onChange={(e) => setRazao(e.target.value)} />}
        </Campo>
        <div className="grid grid-cols-[1fr_9rem] gap-3">
          <Campo rotulo="Endereço">
            {(p) => <Entrada {...p} value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="Rua, número, bairro" />}
          </Campo>
          <Campo rotulo="CEP">
            {(p) => <Entrada {...p} value={cep} onChange={(e) => setCep(e.target.value)} placeholder="00000-000" />}
          </Campo>
        </div>
        <Campo rotulo="CPF do representante legal" dica="Quem assina pelo cliente (o nome e o cargo são os do contato).">
          {(p) => <Entrada {...p} value={cpfRep} onChange={(e) => setCpfRep(e.target.value)} placeholder="000.000.000-00" />}
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Segmento">
            {(p) => <Entrada {...p} value={segmento} onChange={(e) => setSegmento(e.target.value)} placeholder="Ex.: Distribuidora" />}
          </Campo>
          <Campo rotulo="ERP">
            {(p) => <Entrada {...p} value={erp} onChange={(e) => setErp(e.target.value)} placeholder="Ex.: Bling, Omie, TOTVS" />}
          </Campo>
          <Campo rotulo="Pedidos por mês">
            {(p) => <Entrada {...p} inputMode="numeric" value={pedidosMes} onChange={(e) => setPedidosMes(e.target.value.replace(/\D/g, ""))} />}
          </Campo>
          <Campo rotulo="Valor mensal (R$)">
            {(p) => <Entrada {...p} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="0,00" />}
          </Campo>
        </div>
        <Campo rotulo="Origem">
          {(p) => (
            <Selecao {...p} value={origem} onChange={(e) => setOrigem(e.target.value)}>
              {!ORIGENS_DO_NEGOCIO.some((o) => o.chave === origem) && <option value={origem}>{rotuloDaOrigem(origem)}</option>}
              {ORIGENS_DO_NEGOCIO.map((o) => (
                <option key={o.chave} value={o.chave}>
                  {o.rotulo}
                </option>
              ))}
            </Selecao>
          )}
        </Campo>
        <Campo rotulo="Observações">
          {(p) => <AreaTexto {...p} rows={3} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />}
        </Campo>

        <Campo rotulo="Prioridade">
          {(p) => (
            <Selecao {...p} value={prioridade} onChange={(e) => setPrioridade(e.target.value)}>
              <option value="alta">Alta</option>
              <option value="media">Média</option>
              <option value="baixa">Baixa</option>
            </Selecao>
          )}
        </Campo>

        {/* Era `tamanho="lg"` + `larguraTotal`: uma barra indigo de ponta a
            ponta, o elemento MAIS FORTE da tela que se abre ao clicar num card
            do board — para a acao menos frequente que existe aqui. Ninguem abre
            um negocio para editar o CNPJ do contato; abre para ver o que
            aconteceu e decidir o proximo passo.

            Continua sendo o botao primario do painel, porque e a unica acao
            dele. So para de gritar: tamanho normal, alinhado a direita, do
            tamanho do proprio texto. */}
        <div className="flex justify-end">
          <Botao
            variante="primario"
            icone={Save}
            carregando={salvando}
            disabled={!nome.trim()}
            onClick={salvar}
          >
              Salvar alterações
          </Botao>
        </div>
      </Cartao>

      {/* A COLUNA DA DIREITA ESTAVA DOIS TERÇOS VAZIA.
          Renderizado e medido: o formulário à esquerda tem ~900px de altura e
          este cartão terminava aos ~330px. O resto era branco.

          E metade do que ele mostrava já estava no cabeçalho da página, três
          centímetros acima: a probabilidade, o dono e o nome da empresa (que
          vinha como subtítulo). Três leituras para descartar três repetições.

          O que entra no lugar é o que uma aba chamada "Visão Geral" devia ter
          desde sempre e não tinha: O QUE ACONTECEU com este negócio. Os dados
          já estavam carregados na página e iam só para a aba de Cadência. */}
      <div className="flex flex-col gap-4">
        <Cartao className="flex flex-col gap-4">
          <Rotulo>Resumo do negócio</Rotulo>

          <dl className="flex flex-col gap-2.5">
            <Linha rotulo="Previsão de fechamento">
              {dataCurta(negocio.data_fechamento_prevista) ?? (
                <span className="text-tinta-fraca">Sem data</span>
              )}
            </Linha>
            <Linha rotulo="Criado em">
              {dataCurta(negocio.criado_em) ?? <span className="text-tinta-fraca">—</span>}
            </Linha>
            {/* Sem `capitalize`: ele capitalizava PALAVRA POR PALAVRA, entao
                "Cadastro manual" viraria "Cadastro Manual". Quem escreve o
                rotulo agora e o mapa, nao o CSS. */}
            <Linha rotulo="Origem">{rotuloDaOrigem(negocio.contato?.origem)}</Linha>
          </dl>

          {negocio.motivo_perda ? (
            <Alerta tom="risco" titulo="Motivo da perda">
              {negocio.motivo_perda}
            </Alerta>
          ) : null}

          {negocio.contato?.tags && negocio.contato.tags.length > 0 ? (
            <div>
              <p className="mb-1.5 text-rotulo text-tinta-suave">Tags</p>
              <div className="flex flex-wrap gap-1.5">
                {negocio.contato.tags.map((tag) => (
                  <Selo key={tag}>{tag}</Selo>
                ))}
              </div>
            </div>
          ) : null}
        </Cartao>

        <Cartao className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <Rotulo>O que aconteceu</Rotulo>
            {registradas.length > 0 ? (
              <span className="text-rotulo text-tinta-fraca tabular">
                {registradas.length} {registradas.length === 1 ? "registro" : "registros"}
              </span>
            ) : null}
          </div>

          {registradas.length === 0 ? (
            <Vazio titulo="Nada registrado ainda">
              Cada ligação, e-mail ou reunião registrada na aba Atividades aparece aqui.
            </Vazio>
          ) : (
            <ol className="flex flex-col gap-3">
              {registradas.slice(0, 5).map((a) => (
                <li key={a.id} className="flex gap-2.5">
                  <span
                    aria-hidden
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-fio-forte"
                  />
                  <div className="min-w-0">
                    <p className="text-corpo text-tinta">{a.titulo || rotuloDoTipo(a.tipo)}</p>
                    <p className="text-rotulo text-tinta-fraca">
                      {formatarDataHora(a.criado_em)}
                      {a.usuario?.nome ? ` · ${a.usuario.nome.split(" ")[0]}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Cartao>
      </div>
    </div>
  );
}
