"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Users, BarChart3, Package, UserSquare2, LineChart, BadgePercent, Send, Plug, Columns3, Building2 } from "lucide-react";
import { assinarRealtime } from "@/lib/supabase/realtime";
import type { Convite, EtapaPipeline, NegocioComRelacoes, Plano, Usuario, Contato, SolicitacaoDescontoComRelacoes } from "@/lib/types";
import { ehDoTime, operaNegocios } from "@/lib/types";
import type { Tables } from "@/lib/supabase/types";
import { VendedoresTab } from "@/components/admin/VendedoresTab";
import { FunilTab } from "@/components/admin/FunilTab";
import { PlanosTab } from "@/components/admin/PlanosTab";
import { LeadsTab } from "@/components/admin/LeadsTab";
import { DesempenhoTab } from "@/components/admin/DesempenhoTab";
import { DescontosTab } from "@/components/admin/DescontosTab";
import { CadenciasTab } from "@/components/admin/CadenciasTab";
import { IntegracoesTab } from "@/components/admin/IntegracoesTab";
import { EtapasTab, type FunilDasEtapas } from "@/components/admin/EtapasTab";
import { EmpresaTab } from "@/components/admin/EmpresaTab";
import { BarraDoTopo, useAbaNaUrl } from "@/components/ui";
import type { AbaAdmin } from "@/components/admin/abas";

/**
 * A lista COM ÍCONES, para desenhar. As chaves e o validador vivem em
 * `admin/abas.ts`, FORA da fronteira de cliente — a página do admin é server
 * component e precisa validar o `?tab=` antes de renderizar. Chamar do servidor
 * uma função exportada daqui derrubava a rota com 500.
 *
 * O `satisfies` amarra as duas listas: acrescentar uma aba aqui sem
 * acrescentar em `abas.ts` deixa de compilar. Era a garantia que o arranjo
 * anterior dava, e que eu não podia perder ao separar os arquivos.
 */
const ABAS_COM_ICONE = [
  { chave: "desempenho", rotulo: "Desempenho", icone: LineChart, grupo: "Visão geral", descricao: "Resultado do time: pipeline, ganhos, conversão e ciclo de venda." },
  { chave: "funil", rotulo: "Funil do vendedor", icone: BarChart3, grupo: "Visão geral", descricao: "Onde estão os negócios de cada vendedor, etapa por etapa." },
  { chave: "vendedores", rotulo: "Time", icone: Users, grupo: "Equipe e leads", descricao: "Quem usa o CRM, o papel de cada um e os convites pendentes." },
  { chave: "leads", rotulo: "Leads", icone: UserSquare2, grupo: "Equipe e leads", descricao: "Distribua os leads sem dono e mande contatos para a prospecção." },
  { chave: "planos", rotulo: "Planos e preços", icone: Package, grupo: "Vendas", descricao: "Planos e valores padrão usados na Proposta Comercial e no contrato." },
  { chave: "descontos", rotulo: "Descontos", icone: BadgePercent, grupo: "Vendas", descricao: "Pedidos de desconto abaixo do piso, para aprovar ou recusar." },
  { chave: "empresa", rotulo: "Empresa e documentos", icone: Building2, grupo: "Vendas", descricao: "Cidade, validade, prazo, testemunhas e CPF dos executivos que preenchem os documentos." },
  { chave: "etapas", rotulo: "Etapas do funil", icone: Columns3, grupo: "Vendas", descricao: "Nome, cor e probabilidade de cada etapa do quadro." },
  { chave: "cadencias", rotulo: "Cadência de prospecção", icone: Send, grupo: "Prospecção e e-mail", descricao: "Os e-mails do robô, os horários de envio e o limite diário." },
  { chave: "integracoes", rotulo: "E-mail e agenda", icone: Plug, grupo: "Prospecção e e-mail", descricao: "Conta Google para enviar e-mails, ler respostas e marcar reuniões." },
] as const satisfies readonly { chave: AbaAdmin; rotulo: string; icone: typeof Users; grupo: string; descricao: string }[];


export function AdminClient({
  usuarios,
  convites,
  planos,
  negocios,
  etapas,
  contatosSemDono,
  tetoLeadsSemDono,
  contatosComDono,
  historicoEtapas,
  solicitacoesDesconto,
  preferenciasAgenda,
  negociosAbertos,
  usuarioAtual,
  funisDasEtapas = [],
  abaInicial = "desempenho",
}: {
  usuarios: Usuario[];
  convites: Convite[];
  planos: Plano[];
  negocios: NegocioComRelacoes[];
  etapas: EtapaPipeline[];
  contatosSemDono: Contato[];
  tetoLeadsSemDono?: number;
  contatosComDono?: (Contato & { responsavel: { id: string; nome: string } | null })[];
  historicoEtapas?: { negocio_id: string; etapa_id: string | null }[];
  solicitacoesDesconto?: SolicitacaoDescontoComRelacoes[];
  /** Vem de `?tab=`, validado no servidor. */
  abaInicial?: AbaAdmin;
  preferenciasAgenda: Tables<"preferencias_agenda"> | null;
  negociosAbertos: { contato_id: string | null; pipeline: { chave: string; nome: string } | null }[];
  usuarioAtual: Usuario;
  funisDasEtapas?: FunilDasEtapas[];
}) {
  // Estado da aba na URL: F5 e link compartilhado caem na mesma aba. Antes o
  // admin inteiro nao tinha uma unica leitura de query string.
  const [aba, setAba] = useAbaNaUrl<AbaAdmin>(abaInicial);
  const router = useRouter();
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Qualquer mudança nas tabelas do painel dispara um refresh do server
  // component (com debounce), que devolve props frescas para todas as abas.
  useEffect(() => {
    const agendarRefresh = () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => router.refresh(), 500);
    };
    const limpar = assinarRealtime("admin-realtime", (canal) =>
      canal
        .on("postgres_changes", { event: "*", schema: "public", table: "usuarios" }, agendarRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "convites" }, agendarRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "planos" }, agendarRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "negocios" }, agendarRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "contatos" }, agendarRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "etapas_pipeline" }, agendarRefresh)
    );
    return () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      limpar();
    };
  }, [router]);

  // Era `u.role === "vendedor"` cravado: qualquer papel novo ficava invisivel
  // no painel inteiro — inclusive nas listas de quem pode receber lead.
  //
  // Duas listas, porque sao duas perguntas diferentes: quem e MEDIDO no funil
  // de vendas (so vendedor) e quem faz parte do TIME e precisa ser gerido (o
  // SDR entra aqui, senao ele nao aparece no painel nem pode ser desativado).
  const vendedores = usuarios.filter(ehDoTime);
  const vendedoresAtivos = vendedores.filter((u) => u.ativo !== false);
  const membros = usuarios.filter(operaNegocios);
  const membrosAtivos = membros.filter((u) => u.ativo !== false);
  const descontosPendentes = (solicitacoesDesconto || []).filter((s) => s.status === "pendente").length;

  const contagem = (chave: AbaAdmin) =>
    chave === "vendedores" ? membrosAtivos.length
    : chave === "planos" ? planos.length
    : chave === "leads" ? contatosSemDono.length
    : chave === "descontos" && descontosPendentes > 0 ? descontosPendentes
    : undefined;
  const atual = ABAS_COM_ICONE.find((a) => a.chave === aba) ?? ABAS_COM_ICONE[0];
  const grupos = [...new Set(ABAS_COM_ICONE.map((a) => a.grupo))];

  // Como no Softeum CRM: a lista de secoes a esquerda e a secao aberta a
  // direita, com o nome e o que ela faz no topo.
  return (
    <div className="flex flex-1 flex-col">
      <BarraDoTopo titulo="Configurações" />
      <div className="max-w-pagina mx-auto w-full px-4 sm:px-6 py-6">
        <header className="mb-5">
          <h2 className="text-titulo font-semibold text-tinta">Configurações</h2>
          <p className="text-corpo text-tinta-suave mt-1">
            O time, os leads, os planos das propostas, o funil e o robô de prospecção.
          </p>
        </header>

        <div className="grid items-start gap-5 lg:grid-cols-[232px_minmax(0,1fr)]">
          <nav
            aria-label="Seções das configurações"
            className="min-w-0 rounded-2xl border border-fio bg-superficie p-2 lg:sticky lg:top-4"
          >
            {/* No celular as secoes viram uma faixa rolavel; no desktop, a lista. */}
            <div className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
              {grupos.map((g) => (
                <div key={g} className="contents lg:block lg:pb-1.5">
                  <p className="hidden px-3 pb-1 pt-2.5 text-rotulo font-semibold uppercase tracking-wide text-tinta-fraca lg:block">
                    {g}
                  </p>
                  {ABAS_COM_ICONE.filter((a) => a.grupo === g).map((a) => {
                    const Icone = a.icone;
                    const ativa = a.chave === aba;
                    const n = contagem(a.chave);
                    return (
                      <button
                        key={a.chave}
                        type="button"
                        onClick={() => setAba(a.chave)}
                        aria-current={ativa ? "page" : undefined}
                        className={`foco flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-left text-corpo transition-colors duration-150 ease-out lg:w-full lg:shrink ${
                          ativa ? "bg-acento-fraco font-semibold text-acento" : "font-medium text-tinta-suave hover:bg-recuo hover:text-tinta"
                        }`}
                      >
                        <Icone className="h-4 w-4 shrink-0" aria-hidden />
                        <span className="flex-1">{a.rotulo}</span>
                        {n !== undefined && (
                          <span
                            className={`rounded-full px-1.5 text-rotulo font-semibold tabular ${
                              a.chave === "descontos" ? "bg-alerta-fraco text-alerta" : "bg-recuo text-tinta-suave"
                            }`}
                          >
                            {n}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </nav>

          <section aria-labelledby="secao-atual" className="min-w-0">
            <div className="mb-4">
              <h3 id="secao-atual" className="text-corpo-lg font-semibold text-tinta">{atual.rotulo}</h3>
              <p className="text-corpo text-tinta-suave">{atual.descricao}</p>
            </div>

            {aba === "desempenho" && (
              <DesempenhoTab vendedores={vendedoresAtivos} negocios={negocios} etapas={etapas} historicoEtapas={historicoEtapas || []} />
            )}
            {aba === "vendedores" && (
              <VendedoresTab membros={membros} convites={convites} negocios={negocios} usuarioAtual={usuarioAtual} />
            )}
            {aba === "funil" && <FunilTab vendedores={vendedoresAtivos} negocios={negocios} etapas={etapas} />}
            {aba === "planos" && <PlanosTab planosIniciais={planos} tenantId={usuarioAtual.tenant_id} />}
            {aba === "cadencias" && <CadenciasTab />}
            {aba === "integracoes" && <IntegracoesTab usuarioAtual={usuarioAtual} preferenciasAgenda={preferenciasAgenda} />}
            {aba === "leads" && (
              <LeadsTab vendedores={vendedoresAtivos} contatosSemDonoIniciais={contatosSemDono} teto={tetoLeadsSemDono} contatosComDonoIniciais={contatosComDono || []} usuarioAtual={usuarioAtual} negociosAbertos={negociosAbertos} />
            )}
            {aba === "descontos" && <DescontosTab solicitacoesIniciais={solicitacoesDesconto || []} />}
            {aba === "etapas" && <EtapasTab funis={funisDasEtapas} />}
            {aba === "empresa" && <EmpresaTab tenantId={usuarioAtual.tenant_id} membros={membrosAtivos} />}
          </section>
        </div>
      </div>
    </div>
  );
}
