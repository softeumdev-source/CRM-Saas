import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminClient } from "@/components/admin/AdminClient";
// De `abas.ts`, e NÃO de `AdminClient`: aquele é `"use client"`, e chamar do
// servidor uma função que vive no cliente derruba a rota com 500.
import { ehAbaAdmin } from "@/components/admin/abas";
import { carregarEtapas, carregarPipeline, recorteDeFunil } from "@/lib/pipelines";
import type { SolicitacaoDescontoComRelacoes } from "@/lib/types";

/**
 * Teto explicito: a consulta era ilimitada e, no volume alvo de 500-2000
 * leads/mes, derrubava a pagina. A tela avisa quando bate no teto, para
 * "distribuir todos" nao mentir sobre o que alcancou.
 */
const TETO_LEADS_SEM_DONO = 500;

/**
 * Teto do historico de etapas. A consulta era ILIMITADA, e e a mesma classe de
 * problema que ja derrubou esta pagina uma vez: sao 42 linhas hoje, mas o
 * historico cresce a cada movimento de card e nunca e podado. No volume alvo
 * (500-2000 leads/mes, varios movimentos por lead) isso vira dezenas de
 * milhares de linhas trazidas para calcular taxa de conversao.
 *
 * As linhas mais RECENTES sao as que interessam ao funil, entao o corte e por
 * `entrou_em` desc — cortar sem ordenar traria um recorte arbitrario do banco.
 *
 * `entrou_em`, e nao `criado_em`: esta tabela NAO tem `criado_em`. Ordenar por
 * uma coluna inexistente faria o PostgREST devolver erro, `historicoEtapas`
 * viraria `[]` pelo fallback logo abaixo, e o funil mostraria zero em tudo —
 * sem quebrar nada e sem ninguem notar. Conferido contra o schema vivo.
 */
const TETO_HISTORICO = 5000;

/**
 * Teto da lista de negocios abertos, usada so para marcar quais contatos NAO
 * podem ir para a prospeccao. Um teto explicito porque esta pagina ja foi
 * derrubada uma vez por uma consulta sem limite.
 */
const TETO_NEGOCIOS_ABERTOS = 5000;

export default async function AdminPage({
  searchParams,
}: {
  // Nesta versao do Next `searchParams` e uma Promise.
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: usuarioAtual } = await supabase.from("usuarios").select("*").eq("id", user!.id).single();

  if (!usuarioAtual || usuarioAtual.role !== "admin") {
    redirect("/");
  }

  // Os números do admin são os do funil de vendas. Quando o board do SDR
  // existir (Fase 4) ele terá as métricas dele; misturar os dois aqui mudaria
  // toda taxa de conversão do vendedor sem ninguém pedir.
  const [pipeline, pipelineSdr] = await Promise.all([carregarPipeline(supabase), carregarPipeline(supabase, "sdr")]);

  const [{ data: usuarios }, { data: convites }, { data: planos }, { data: negocios }, etapas, { data: contatosSemDono }, { data: contatosComDono }, { data: historicoEtapas }, { data: solicitacoesDesconto }, { data: preferenciasAgenda }, { data: negociosAbertos }] = await Promise.all([
    supabase.from("usuarios").select("*").order("criado_em"),
    supabase.from("convites").select("*").order("entrou_em", { ascending: false }),
    supabase.from("planos").select("*").order("valor_plataforma_base"),
    supabase
      .from("negocios")
      .select("*, contato:contatos(*), responsavel:usuarios!negocios_responsavel_id_fkey(*), etapa:etapas_pipeline(*)")
      .eq("pipeline_id", recorteDeFunil(pipeline?.id)),
    carregarEtapas(supabase, pipeline?.id),
    supabase.from("contatos").select("*").is("responsavel_id", null).order("criado_em", { ascending: false }).limit(TETO_LEADS_SEM_DONO),
    supabase.from("contatos").select("*, responsavel:usuarios(id, nome)").not("responsavel_id", "is", null).order("criado_em", { ascending: false }).limit(1000),
    supabase
      .from("negocio_etapa_historico")
      .select("negocio_id, etapa_id")
      .order("criado_em", { ascending: false })
      .limit(TETO_HISTORICO),
    supabase
      .from("solicitacoes_desconto")
      .select("*, negocio:negocios(id, titulo, contato:contatos(nome, empresa)), vendedor:usuarios!solicitacoes_desconto_vendedor_id_fkey(nome), plano:planos(nome)")
      .order("criado_em", { ascending: false }),
    // Uma linha por tenant, e a RLS ja recorta. Vem daqui, e nao de um efeito
    // no cliente, porque o servidor ja esta buscando nove coisas nesta mesma
    // rodada: mais uma nao custa viagem nenhuma, e a tela abre preenchida em
    // vez de piscar um "carregando".
    supabase.from("preferencias_agenda").select("*").maybeSingle(),
    // Quem JA TEM negocio aberto. `enviar_para_prospeccao` recusa esses
    // contatos (senao um clique duplicado criaria dois cards e mandaria a
    // cadencia em dobro), e sem esta lista a tela deixaria voce selecionar
    // gente que a funcao vai pular — que foi exatamente o que aconteceu.
    //
    // FK explicito no embed: `negocios` tem MAIS DE UM caminho de FK para
    // outras tabelas, e embed ambiguo ja derrubou o Kanban duas vezes neste
    // projeto. Aqui so ha um caminho para `pipelines`, mas nomear e barato e
    // o tipo gerado valida o nome.
    supabase
      .from("negocios")
      .select("contato_id, pipeline:pipelines!negocios_pipeline_id_fkey(chave, nome)")
      .is("fechado_em", null)
      .not("contato_id", "is", null)
      .limit(TETO_NEGOCIOS_ABERTOS),
  ]);

  // Configurações › Etapas do funil: o de vendas e, se existir, o do SDR.
  const etapasSdr = pipelineSdr ? await carregarEtapas(supabase, pipelineSdr.id) : [];
  const funisDasEtapas = [
    ...(pipeline ? [{ id: pipeline.id, nome: pipeline.nome, etapas }] : []),
    ...(pipelineSdr ? [{ id: pipelineSdr.id, nome: pipelineSdr.nome, etapas: etapasSdr }] : []),
  ];

  return (
    <AdminClient
      funisDasEtapas={funisDasEtapas}
      usuarios={usuarios || []}
      convites={convites || []}
      planos={planos || []}
      negocios={negocios || []}
      etapas={etapas}
      contatosSemDono={contatosSemDono || []}
      tetoLeadsSemDono={TETO_LEADS_SEM_DONO}
      contatosComDono={contatosComDono || []}
      historicoEtapas={historicoEtapas || []}
      solicitacoesDesconto={(solicitacoesDesconto as SolicitacaoDescontoComRelacoes[] | null) || []}
      preferenciasAgenda={preferenciasAgenda}
      negociosAbertos={negociosAbertos || []}
      usuarioAtual={usuarioAtual}
      abaInicial={ehAbaAdmin(tab) ? tab : "desempenho"}
    />
  );
}
