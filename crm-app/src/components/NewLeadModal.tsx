"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { EtapaPipeline, Usuario } from "@/lib/types";
import { ORIGENS_DO_NEGOCIO, operaNegocios } from "@/lib/types";
import { Botao, Campo, Entrada, Modal, Selecao } from "@/components/ui";

export function NewLeadModal({
  pipelineId,
  etapas,
  etapaInicial,
  responsaveis,
  usuarioAtual,
  ehSdr = false,
  onClose,
}: {
  /** Funil em que o negócio nasce. Ver o comentário do insert abaixo. */
  pipelineId: string | null;
  etapas: EtapaPipeline[];
  /** Etapa em que o card será criado (vem do botão "+" da coluna). */
  etapaInicial?: string | null;
  responsaveis: Usuario[];
  usuarioAtual: Usuario;
  /** O board da prospeccao chama a coisa de "lead" e o de vendas de
      "negocio" — e quem abriu o modal e o unico que sabe qual das duas vale.
      Sem isto o modal inventava uma terceira palavra no meio do caminho. */
  ehSdr?: boolean;
  onClose: () => void;
}) {
  /** A palavra deste modal, do titulo ao botao. Uma so. */
  const substantivo = ehSdr ? "lead" : "negócio";
  const router = useRouter();
  const idForm = useId();
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const [nome, setNome] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [titulo, setTitulo] = useState("");
  const [valor, setValor] = useState("");
  const [origem, setOrigem] = useState<string>("indicacao");
  const [etapaId, setEtapaId] = useState(etapaInicial || etapas[0]?.id || "");
  // Quem opera negocio ja entra como dono; admin deixa no pool de proposito.
  const [responsavelId, setResponsavelId] = useState(operaNegocios(usuarioAtual) ? usuarioAtual.id : "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!nome.trim() || !titulo.trim()) return;
    setLoading(true);
    const supabase = createClient();

    // DUPLICIDADE: perguntar antes, para poder DIZER quem é.
    //
    // O índice único `ux_contatos_tenant_email` já barrava o insert, então lead
    // repetido nunca era criado. O problema era a mensagem: chegava o texto cru
    // do Postgres ("duplicate key value violates unique constraint ..."), que
    // não diz de quem é o lead nem o que fazer. O vendedor via um erro de banco
    // e não tinha como saber que a pessoa já está na base — nem com quem.
    //
    // Esta consulta é a MENSAGEM; o índice continua sendo a GARANTIA, para o
    // caso de duas pessoas salvarem no mesmo instante. Por isso as duas coisas
    // ficam: o `23505` logo abaixo traduz esse empate para a mesma frase.
    const emailNormalizado = email.trim().toLowerCase();
    // Sem `tenant_id` a consulta não teria como se limitar ao tenant certo, e a
    // RLS de `contatos` já recorta por ele de qualquer forma — mas nesse caso o
    // insert abaixo também falharia, e o `23505` cobre.
    if (emailNormalizado && usuarioAtual.tenant_id) {
      const { data: jaExiste } = await supabase
        .from("contatos")
        .select("nome, empresa")
        .eq("tenant_id", usuarioAtual.tenant_id)
        .ilike("email", emailNormalizado)
        .maybeSingle();
      if (jaExiste) {
        setLoading(false);
        setErro(
          `Já existe um lead com este e-mail: ${jaExiste.nome}` +
            (jaExiste.empresa ? ` (${jaExiste.empresa})` : "") +
            ". Procure por ele na lista em vez de criar outro.",
        );
        return;
      }
    }

    const { data: contato, error: erroContato } = await supabase
      .from("contatos")
      .insert({
        tenant_id: usuarioAtual.tenant_id,
        nome: nome.trim(),
        empresa: empresa.trim() || null,
        email: email.trim() || null,
        telefone: telefone.trim() || null,
        cnpj: cnpj.trim() || null,
        responsavel_id: responsavelId || null,
        origem: ehSdr ? "prospeccao" : origem,
      })
      .select()
      .single();

    if (erroContato || !contato) {
      setLoading(false);
      // `23505` é violação de unicidade. Só chega aqui quem passou pela
      // consulta acima e perdeu a corrida para outra aba salvando o mesmo
      // e-mail no mesmo instante — raro, e ainda assim merece a frase de gente
      // em vez do texto do Postgres.
      setErro(
        erroContato?.code === "23505"
          ? "Já existe um lead com este e-mail. Procure por ele na lista em vez de criar outro."
          : erroContato?.message || "Erro ao criar contato.",
      );
      return;
    }

    const etapa = etapas.find((e) => e.id === etapaId);
    const { data: negocio, error: erroNegocio } = await supabase
      .from("negocios")
      .insert({
        tenant_id: usuarioAtual.tenant_id,
        titulo: titulo.trim(),
        // "1.290,50" → 1290.5. Vazio é zero; a Proposta Comercial atualiza depois.
        valor: Number(valor.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "")) || 0,
        contato_id: contato.id,
        responsavel_id: responsavelId || null,
        etapa_id: etapaId || null,
        // O gatilho `trg_negocios_pipeline` deduz o funil pela etapa; mandamos
        // explícito porque `etapa_id` é nulável e negócio sem funil não
        // aparece em board nenhum.
        pipeline_id: etapa?.pipeline_id ?? pipelineId,
        probabilidade: etapa?.probabilidade ?? 10,
      })
      .select()
      .single();

    setLoading(false);
    if (erroNegocio || !negocio) {
      setErro(erroNegocio?.message || "Erro ao criar negócio.");
      return;
    }
    router.push(`/negocios/${negocio.id}`);
    router.refresh();
  };

  // A MESMA palavra do botao que abriu isto aqui: "Novo Lead" na prospeccao,
  // "Novo Negócio" em vendas (KanbanPageClient).
  return (
    <Modal
      aberto
      aoFechar={onClose}
      titulo={ehSdr ? "Novo Lead" : "Novo Negócio"}
      rodape={
        <>
          <Botao variante="sutil" onClick={onClose}>
            Cancelar
          </Botao>
          {/* O rodape do Modal fica fora do <form>, entao o submit se liga a
              ele pelo atributo form em vez de por aninhamento. */}
          <Botao type="submit" form={idForm} variante="primario" carregando={loading}>
            Criar {substantivo}
          </Botao>
        </>
      }
    >
      <form id={idForm} onSubmit={handleSubmit} className="space-y-4">
        {/* Uma coluna abaixo de 640px (DESIGN.md §9). Medido: num viewport de
            375px o modal da 303px de conteudo, e `grid-cols-2` com `gap-3`
            deixava 145px por campo.

            O `col-span-2` PRECISA virar `sm:col-span-2` junto: num grid de uma
            coluna, `col-span-2` cria uma segunda coluna implicita — o campo
            largo passaria a mandar na grade justamente onde so deve haver
            uma. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo rotulo="Nome do contato" obrigatorio className="sm:col-span-2">
            {(p) => <Entrada {...p} required value={nome} onChange={(e) => setNome(e.target.value)} />}
          </Campo>
          <Campo rotulo="Empresa" className="sm:col-span-2">
            {(p) => <Entrada {...p} value={empresa} onChange={(e) => setEmpresa(e.target.value)} />}
          </Campo>
          <Campo rotulo="E-mail">
            {(p) => (
              <Entrada {...p} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            )}
          </Campo>
          <Campo rotulo="Telefone">
            {(p) => <Entrada {...p} value={telefone} onChange={(e) => setTelefone(e.target.value)} />}
          </Campo>
          <Campo
            rotulo="CNPJ"
            dica="Necessário para gerar proposta — dá para preencher depois."
            className="sm:col-span-2"
          >
            {(p) => (
              <Entrada
                {...p}
                value={cnpj}
                onChange={(e) => setCnpj(e.target.value)}
                placeholder="00.000.000/0000-00"
              />
            )}
          </Campo>
        </div>

        <div className="space-y-3 border-t border-fio pt-3">
          <Campo rotulo={`Título do ${substantivo}`} obrigatorio>
            {(p) => (
              <Entrada
                {...p}
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex: Automação de pedidos - Acme Ltda"
              />
            )}
          </Campo>
          {!ehSdr && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Campo rotulo="Valor mensal estimado (R$)" dica="A Proposta Comercial atualiza este valor.">
                {(p) => (
                  <Entrada
                    {...p}
                    inputMode="decimal"
                    value={valor}
                    onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ""))}
                    placeholder="0,00"
                  />
                )}
              </Campo>
              <Campo rotulo="Origem">
                {(p) => (
                  <Selecao {...p} value={origem} onChange={(e) => setOrigem(e.target.value)}>
                    {ORIGENS_DO_NEGOCIO.map((o) => (
                      <option key={o.chave} value={o.chave}>
                        {o.rotulo}
                      </option>
                    ))}
                  </Selecao>
                )}
              </Campo>
            </div>
          )}
          {/* Mesma regra §9, e aqui ela pesa mais: os dois campos sao
              <select>, e texto de <option> nao quebra linha. Medido: com a
              coluna de 145px sobravam ~97px depois do px-3 e do pr-9 da seta —
              nome de etapa e nome de vendedor saiam cortados. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Campo rotulo="Etapa">
              {(p) => (
                <Selecao {...p} value={etapaId} onChange={(e) => setEtapaId(e.target.value)}>
                  {etapas.map((et) => (
                    <option key={et.id} value={et.id}>
                      {et.nome}
                    </option>
                  ))}
                </Selecao>
              )}
            </Campo>
            {/* UM nome para este campo em todo o sistema: "Responsável".
                "Vendedor responsável" mentia no funil do SDR, onde quem
                assume e um SDR. E UMA redacao para o vazio: "pool" e palavra
                de dentro de casa, e o que ela quer dizer cabe na propria
                frase. */}
            <Campo rotulo="Responsável">
              {(p) => (
                <Selecao
                  {...p}
                  value={responsavelId}
                  onChange={(e) => setResponsavelId(e.target.value)}
                >
                  <option value="">Sem dono — o próximo da equipe assume</option>
                  {responsaveis.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.nome}
                    </option>
                  ))}
                </Selecao>
              )}
            </Campo>
          </div>
        </div>

        {erro && (
          <p className="rounded-lg bg-risco-fraco px-3 py-2 text-rotulo font-medium text-risco">
            {erro}
          </p>
        )}
      </form>
    </Modal>
  );
}
