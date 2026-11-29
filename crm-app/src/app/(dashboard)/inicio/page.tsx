import Link from "next/link";
import { CalendarPlus, Columns3, DollarSign, FileText, LineChart, Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { buscarCotaDeEmail } from "@/lib/board";
import { carregarEtapas, carregarPipeline, NENHUM_FUNIL } from "@/lib/pipelines";
import { formatarMoeda } from "@/lib/types";
import { BarraDoTopo, CabecalhoDaPagina } from "@/components/ui";

/**
 * INICIO — o painel do Softeum CRM: o que pede atencao hoje.
 *
 * Tudo vem do banco com a sessao de quem abre (a RLS decide o que cada um
 * ve): um vendedor ve o funil dele, o admin ve o do time.
 */
export default async function InicioPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const agora = new Date();
  const inicioDoMes = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString();
  const daquiA14 = new Date(agora.getTime() + 14 * 86_400_000).toISOString();

  const vendas = await carregarPipeline(supabase, "vendas");
  const etapas = await carregarEtapas(supabase, vendas?.id);
  const vendasId = vendas?.id ?? NENHUM_FUNIL;

  const [
    { data: usuario },
    { data: abertos },
    { data: ganhosMes },
    { count: ganhosTotal },
    { count: perdidosTotal },
    { data: propostasAbertas },
    { data: reunioes },
    { count: emCadencia },
    { count: responderam },
    { data: nutricao },
    { count: assinaturasAguardando },
    { count: assinaturasConcluidas },
    { data: recentes },
    cota,
  ] = await Promise.all([
    supabase.from("usuarios").select("nome").eq("id", user!.id).single(),
    supabase.from("negocios").select("etapa_id, valor").eq("pipeline_id", vendasId).is("ganho", null),
    supabase.from("negocios").select("valor").eq("pipeline_id", vendasId).eq("ganho", true).gte("fechado_em", inicioDoMes),
    supabase.from("negocios").select("id", { count: "exact", head: true }).eq("pipeline_id", vendasId).eq("ganho", true),
    supabase.from("negocios").select("id", { count: "exact", head: true }).eq("pipeline_id", vendasId).eq("ganho", false),
    supabase
      .from("propostas")
      .select("valor_plataforma, valor_uso, status")
      .eq("documento", "proposta")
      .in("status", ["rascunho", "enviada"]),
    supabase
      .from("atividades")
      .select("id, titulo, tipo, data_agendada, negocio:negocios(id, titulo, contato:contatos(empresa, nome))")
      .in("tipo", ["reuniao", "demo"])
      .eq("concluida", false)
      .gte("data_agendada", agora.toISOString())
      .lte("data_agendada", daquiA14)
      .order("data_agendada")
      .limit(6),
    supabase.from("cadencia_inscricoes").select("id", { count: "exact", head: true }).eq("status", "ativa"),
    supabase.from("cadencia_inscricoes").select("id", { count: "exact", head: true }).eq("status", "respondeu"),
    supabase.from("negocios").select("id, etapa:etapas_pipeline!inner(funcao)").eq("etapa.funcao", "nutricao").is("ganho", null),
    supabase.from("envelopes").select("id", { count: "exact", head: true }).in("status", ["enviado", "aguardando"]),
    supabase.from("envelopes").select("id", { count: "exact", head: true }).eq("status", "concluido"),
    supabase
      .from("atividades")
      .select("id, titulo, tipo, criado_em, negocio:negocios(id, titulo, contato:contatos(empresa, nome))")
      .order("criado_em", { ascending: false })
      .limit(8),
    buscarCotaDeEmail(supabase),
  ]);

  const valorAberto = (abertos || []).reduce((a, n) => a + Number(n.valor || 0), 0);
  const valorGanhoMes = (ganhosMes || []).reduce((a, n) => a + Number(n.valor || 0), 0);
  const fechados = (ganhosTotal ?? 0) + (perdidosTotal ?? 0);
  const conversao = fechados ? Math.round(((ganhosTotal ?? 0) / fechados) * 100) : 0;
  const valorPropostas = (propostasAbertas || []).reduce(
    (a, p) => a + Number(p.valor_plataforma || 0) + Number(p.valor_uso || 0),
    0,
  );
  const enviadas = (propostasAbertas || []).filter((p) => p.status === "enviada").length;

  const porEtapa = etapas.map((e) => {
    const deles = (abertos || []).filter((n) => n.etapa_id === e.id);
    return { etapa: e, qtd: deles.length, valor: deles.reduce((a, n) => a + Number(n.valor || 0), 0) };
  });
  const maiorValor = Math.max(1, ...porEtapa.map((p) => p.valor));
  const maiorQtd = Math.max(1, ...porEtapa.map((p) => p.qtd));

  const primeiroNome = usuario?.nome?.split(" ")[0];
  const hoje = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });

  return (
    <div className="flex flex-1 flex-col">
      <BarraDoTopo
        titulo="Início"
        acoes={
          <Link
            href="/"
            className="foco inline-flex items-center gap-2 rounded-xl bg-acento-solido px-4 py-2.5 text-rotulo font-semibold text-acento-tinta hover:bg-acento-solido-hover"
          >
            <Columns3 className="h-4 w-4" aria-hidden /> Abrir funil
          </Link>
        }
      />
      <div className="mx-auto w-full max-w-pagina space-y-4 px-4 py-6 sm:px-6">
        <CabecalhoDaPagina
          titulo={`Bom trabalho hoje${primeiroNome ? `, ${primeiroNome}` : ""}`}
          descricao={`${hoje[0].toUpperCase()}${hoje.slice(1)}. Aqui está o que pede a sua atenção.`}
          acoes={
            <>
              <Link
                href="/agenda"
                className="foco inline-flex items-center gap-2 rounded-lg border border-fio bg-superficie px-3.5 py-2 text-rotulo font-semibold text-tinta hover:bg-recuo"
              >
                <CalendarPlus className="h-4 w-4" aria-hidden /> Agendar reunião
              </Link>
              <Link
                href="/"
                className="foco inline-flex items-center gap-2 rounded-lg bg-acento-solido px-3.5 py-2 text-rotulo font-semibold text-acento-tinta hover:bg-acento-solido-hover"
              >
                <Columns3 className="h-4 w-4" aria-hidden /> Abrir funil
              </Link>
            </>
          }
        />

        {cota?.pausado && (
          <p className="rounded-xl bg-alerta-fraco px-4 py-3 text-corpo text-alerta">
            O envio de e-mails está desligado: a cadência não manda e-mails até alguém ligar o robô na{" "}
            <Link href="/sdr" className="font-semibold underline">
              Prospecção
            </Link>
            .
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Indicador
            rotulo="Pipeline em aberto"
            valor={formatarMoeda(valorAberto)}
            apoio={`${abertos?.length ?? 0} negócios, receita mensal`}
            icone={<DollarSign className="h-4.5 w-4.5" />}
            tom="bg-acento-fraco text-acento"
          />
          <Indicador
            rotulo="Ganho no mês"
            valor={formatarMoeda(valorGanhoMes)}
            apoio={`${ganhosMes?.length ?? 0} ganhos no mês · ${ganhosTotal ?? 0} no total`}
            icone={<Trophy className="h-4.5 w-4.5" />}
            tom="bg-ok-fraco text-ok"
            corDoValor="text-ok"
          />
          <Indicador
            rotulo="Conversão"
            valor={`${conversao}%`}
            apoio={`${ganhosTotal ?? 0} ganhos, ${perdidosTotal ?? 0} perdidos`}
            icone={<LineChart className="h-4.5 w-4.5" />}
            tom="bg-info-fraco text-info"
          />
          <Indicador
            rotulo="Propostas em aberto"
            valor={formatarMoeda(valorPropostas)}
            apoio={`${propostasAbertas?.length ?? 0} em aberto, ${enviadas} enviadas`}
            icone={<FileText className="h-4.5 w-4.5" />}
            tom="bg-alerta-fraco text-alerta"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Cartao titulo="Funil por etapa" link={{ href: "/", rotulo: "Ver funil" }}>
            <ul className="space-y-3">
              {porEtapa.map(({ etapa, qtd, valor }) => (
                <li key={etapa.id} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3 text-corpo">
                  <span className="flex min-w-0 items-center gap-2 text-tinta">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: etapa.cor || "var(--cor-acento)" }} aria-hidden />
                    <span className="truncate">{etapa.nome}</span>
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-recuo" aria-hidden>
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${Math.max(2, (maiorValor > 1 ? valor / maiorValor : qtd / maiorQtd) * 100)}%`,
                        background: etapa.cor || "var(--cor-acento)",
                      }}
                    />
                  </span>
                  <span className="whitespace-nowrap text-right tabular">
                    <b className="font-semibold text-tinta">{formatarMoeda(valor)}</b>{" "}
                    <span className="text-tinta-fraca">({qtd})</span>
                  </span>
                </li>
              ))}
            </ul>
          </Cartao>

          <Cartao titulo="Próximas reuniões" link={{ href: "/agenda", rotulo: "Agenda" }}>
            {reunioes?.length ? (
              <ul className="space-y-1">
                {reunioes.map((r) => {
                  const d = new Date(r.data_agendada!);
                  const neg = r.negocio as { id: string; titulo: string; contato: { empresa: string | null; nome: string } | null } | null;
                  return (
                    <li key={r.id}>
                      <Link href={neg ? `/negocios/${neg.id}` : "/agenda"} className="foco flex items-center gap-3 rounded-xl p-2 hover:bg-recuo">
                        <span className="w-12 shrink-0 rounded-lg bg-acento-fraco py-1 text-center leading-tight text-acento">
                          <b className="block text-corpo-lg font-semibold tabular">{d.getDate()}</b>
                          <span className="text-rotulo">{d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}</span>
                        </span>
                        <span className="min-w-0">
                          <b className="block truncate text-corpo font-semibold text-tinta">
                            {neg?.contato?.empresa || neg?.contato?.nome || neg?.titulo || r.titulo}
                          </b>
                          <span className="block truncate text-rotulo text-tinta-suave">
                            {d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })} · {r.titulo}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-corpo text-tinta-suave">
                Nenhuma reunião nos próximos 14 dias. Abra um negócio e agende uma demonstração.
              </p>
            )}
          </Cartao>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Cartao titulo="Robô de prospecção" link={{ href: "/sdr", rotulo: "Ver" }}>
            <Numeros
              itens={[
                { valor: emCadencia ?? 0, rotulo: "em cadência" },
                { valor: responderam ?? 0, rotulo: "responderam", cor: "text-ok" },
                { valor: cota?.enviados ?? 0, rotulo: "enviados hoje" },
              ]}
            />
          </Cartao>
          <Cartao titulo="Retomar contato" link={{ href: "/lista", rotulo: "Ver" }}>
            <Numeros itens={[{ valor: nutricao?.length ?? 0, rotulo: "negócios aguardando a data de retorno", cor: "text-info" }]} />
          </Cartao>
          <Cartao titulo="Assinaturas" link={{ href: "/assinaturas", rotulo: "Ver" }}>
            <Numeros
              itens={[
                { valor: assinaturasAguardando ?? 0, rotulo: "aguardando", cor: "text-alerta" },
                { valor: assinaturasConcluidas ?? 0, rotulo: "assinados", cor: "text-ok" },
              ]}
            />
          </Cartao>
        </div>

        <Cartao titulo="Atividades recentes">
          {recentes?.length ? (
            <ul className="divide-y divide-fio">
              {recentes.map((a) => {
                const neg = a.negocio as { id: string; titulo: string; contato: { empresa: string | null; nome: string } | null } | null;
                return (
                  <li key={a.id} className="flex items-center gap-3 py-2.5 text-corpo">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-acento" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-tinta">
                      {a.titulo}
                      {neg && (
                        <>
                          {" · "}
                          <Link href={`/negocios/${neg.id}`} className="foco font-semibold hover:text-acento">
                            {neg.contato?.empresa || neg.contato?.nome || neg.titulo}
                          </Link>
                        </>
                      )}
                    </span>
                    <span className="shrink-0 text-rotulo text-tinta-fraca">
                      {a.criado_em
                        ? new Date(a.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })
                        : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-corpo text-tinta-suave">Nada registrado ainda.</p>
          )}
        </Cartao>
      </div>
    </div>
  );
}

function Indicador({
  rotulo,
  valor,
  apoio,
  icone,
  tom,
  corDoValor = "text-tinta",
}: {
  rotulo: string;
  valor: string;
  apoio: string;
  icone: React.ReactNode;
  tom: string;
  corDoValor?: string;
}) {
  return (
    <div className="relative rounded-xl border border-fio bg-superficie p-4">
      <span className={`absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg ${tom}`} aria-hidden>
        {icone}
      </span>
      <p className="text-rotulo text-tinta-suave">{rotulo}</p>
      <p className={`mt-2 text-display font-semibold tabular ${corDoValor}`}>{valor}</p>
      <p className="mt-1 text-rotulo text-tinta-suave">{apoio}</p>
    </div>
  );
}

function Cartao({
  titulo,
  link,
  children,
}: {
  titulo: string;
  link?: { href: string; rotulo: string };
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-fio bg-superficie">
      <div className="flex items-center justify-between gap-2 border-b border-fio px-5 py-3.5">
        <h3 className="text-corpo font-semibold text-tinta">{titulo}</h3>
        {link && (
          <Link href={link.href} className="foco rounded-lg px-2 py-1 text-rotulo font-semibold text-tinta-suave hover:bg-recuo hover:text-tinta">
            {link.rotulo}
          </Link>
        )}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Numeros({ itens }: { itens: { valor: number; rotulo: string; cor?: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-3">
      {itens.map((i) => (
        <div key={i.rotulo}>
          <b className={`block text-titulo font-semibold tabular ${i.cor ?? "text-tinta"}`}>{i.valor}</b>
          <span className="text-rotulo text-tinta-suave">{i.rotulo}</span>
        </div>
      ))}
    </div>
  );
}
