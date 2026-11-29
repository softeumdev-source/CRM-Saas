import { createClient } from "@/lib/supabase/server";
import { AgendaClient } from "@/components/AgendaClient";
import type { NegocioAgendavel } from "@/components/agenda/tipos";
import { quemAssina } from "@/lib/gmail/caixa";

/**
 * Teto do seletor de negócios do agendamento. É uma lista de escolha, não um
 * relatório: acima disto ninguém acha nada rolando, e a consulta passa a pesar
 * numa tela cujo trabalho principal é outro.
 */
const TETO_NEGOCIOS = 300;

export default async function AgendaPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // As atividades do CRM saíram desta consulta junto com a lista: a Agenda
  // mostra a agenda do Google, e o próximo passo do negócio vive no card dele,
  // que é onde ele é trabalhado.
  const [{ data: usuarioAtual }, { data: negocios }, { data: comRetorno }] = await Promise.all([
    supabase.from("usuarios").select("*").eq("id", user!.id).single(),
    // Só negócio ABERTO: agendar reunião para um negócio já fechado é quase
    // sempre engano, e a lista fica curta o bastante para ser útil. A RLS já
    // recorta ao que esta pessoa enxerga — não há filtro de dono aqui.
    supabase
      .from("negocios")
      .select("id, titulo, contato:contatos(nome, empresa, email)")
      .is("fechado_em", null)
      .order("ultima_atividade_em", { ascending: false, nullsFirst: false })
      .limit(TETO_NEGOCIOS),
    // Os retornos programados: leads em nutricao que voltam numa data. Do
    // inicio do mes passado em diante, que e o que a grade pode mostrar.
    supabase
      .from("negocios")
      .select("id, titulo, retomar_em, contato:contatos(nome, empresa)")
      .not("retomar_em", "is", null)
      .is("ganho", null)
      .gte("retomar_em", new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).toISOString())
      .order("retomar_em")
      .limit(500),
  ]);

  const retornos = (comRetorno || []).map((n) => {
    const c = n.contato as { nome: string; empresa: string | null } | null;
    return { id: n.id, titulo: c?.empresa || c?.nome || n.titulo, quando: n.retomar_em as string };
  });

  // Depois do `Promise.all` porque depende do tenant que veio dele. Uma
  // consulta a mais numa tela que já faz três, e é o que garante que o convite
  // assine com o mesmo nome do e-mail.
  const vendedor = await quemAssina(supabase, usuarioAtual?.tenant_id);

  return (
    <AgendaClient
      negociosAgendaveis={(negocios as unknown as NegocioAgendavel[]) || []}
      retornos={retornos}
      vendedor={vendedor}
    />
  );
}
