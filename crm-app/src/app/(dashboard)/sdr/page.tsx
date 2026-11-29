import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { KanbanPageClient } from "@/components/KanbanPageClient";
import { ProspeccaoClient, TrocaDeVisao, type DadosDaProspeccao } from "@/components/ProspeccaoClient";
import { buscarAprovacoesDoBoard, buscarCotaDeEmail, carregarBoard, mapaDeAprovacoes } from "@/lib/board";
import { NENHUM_FUNIL, carregarEtapas, carregarPipeline, carregarPipelinePorId, etapaDaEntrega } from "@/lib/pipelines";
import { SELECT_NEGOCIO_COMPLETO, type NegocioComRelacoes } from "@/lib/types";

/**
 * A Prospecção no fluxo do Softeum CRM.
 *
 * Duas visões da MESMA fila: a LISTA (padrão, como no Softeum — robô de
 * cadência, passos, filtros por status e ações em massa) e o QUADRO (o kanban
 * de sempre, por etapa e estado de cadência). `?ver=quadro` troca.
 */
export default async function SdrPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const { ver } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: usuarioAtual } = await supabase.from("usuarios").select("*").eq("id", user!.id).single();

  if (!usuarioAtual || (usuarioAtual.role !== "sdr" && usuarioAtual.role !== "admin")) {
    redirect("/");
  }

  if (ver === "quadro") {
    const board = await carregarBoard(supabase, "sdr");
    return (
      <>
        <TrocaDeVisao visao="quadro" />
        <KanbanPageClient {...board} />
      </>
    );
  }

  const pipeline = await carregarPipeline(supabase, "sdr");
  // "Converter em negocio" entrega no funil de destino (o de vendas), na etapa
  // que casa com a de entrega deste funil — a mesma regra da ficha.
  const destino = await carregarPipelinePorId(supabase, pipeline?.pipeline_destino_id);
  const pipelineId = pipeline?.id ?? NENHUM_FUNIL;

  const [
    etapas,
    { data: negocios },
    { data: inscricoes },
    pendentes,
    { data: cadencias },
    { data: templates },
    { data: responsaveis },
    { data: emailConfig },
    { data: expediente },
    cota,
  ] = await Promise.all([
    carregarEtapas(supabase, pipeline?.id),
    // Lead em aberto: os ganhos/perdidos ja sairam da prospeccao.
    supabase
      .from("negocios")
      .select(SELECT_NEGOCIO_COMPLETO)
      .eq("pipeline_id", pipelineId)
      .is("ganho", null)
      .order("atualizado_em", { ascending: false })
      .limit(1000),
    supabase
      .from("cadencia_inscricoes")
      .select("id, negocio_id, cadencia_id, passo_atual, status, proximo_envio_em, criado_em")
      .order("criado_em", { ascending: true }),
    buscarAprovacoesDoBoard(supabase),
    supabase
      .from("cadencias")
      .select("*, passos:cadencia_passos(*)")
      .eq("pipeline_id", pipelineId)
      .eq("ativa", true)
      .order("criado_em"),
    supabase.from("templates_mensagem").select("id, nome, assunto, corpo, canal"),
    supabase.from("usuarios").select("*").eq("role", pipeline?.role_operador ?? "sdr").eq("ativo", true),
    supabase.from("email_config").select("id, pausado, limite_por_dia").maybeSingle(),
    supabase.from("preferencias_agenda").select("hora_inicio, hora_fim, dias_semana").maybeSingle(),
    buscarCotaDeEmail(supabase),
  ]);

  const etapasDestino = destino ? await carregarEtapas(supabase, destino.id) : [];
  const etapaConversao = destino ? etapaDaEntrega(etapas, etapasDestino) : undefined;

  const dados: DadosDaProspeccao = {
    pipelineId: pipeline?.id ?? null,
    etapas,
    negocios: (negocios as unknown as NegocioComRelacoes[]) || [],
    inscricoes: inscricoes || [],
    aprovacoes: mapaDeAprovacoes(pendentes.data),
    cadencias: (cadencias as unknown as DadosDaProspeccao["cadencias"]) || [],
    templates: templates || [],
    responsaveis: responsaveis || [],
    usuarioAtual,
    emailConfig: emailConfig ?? null,
    expediente: expediente ?? null,
    cota,
    conversao: destino && etapaConversao ? { etapa: etapaConversao, funil: destino.nome } : null,
  };

  return <ProspeccaoClient {...dados} />;
}
