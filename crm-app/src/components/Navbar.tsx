"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useSincronizacao } from "@/lib/supabase/realtime";
import type { Usuario, Notificacao } from "@/lib/types";
import { iniciais, ROTULO_PAPEL } from "@/lib/types";
import { formatarDataHora } from "@/lib/atividades";
import {
  Kanban,
  ListFilter,
  Settings,
  FileSignature,
  Bell,
  LogOut,
  Loader2,
  Trash2,
  CalendarClock,
  Bot,
  Home,
  Inbox,
  Moon,
  Sun,
  FileText,
  Mail,
} from "lucide-react";

type UsuarioComTenant = Usuario & { tenant: { nome: string; cor_primaria: string | null } | null };

/** `null` = não deu para saber (sem chave de serviço, consulta falhou): não mostra. */
type EstadoDoSistema = { emailConectado: boolean | null; roboLigado: boolean | null };

export function Navbar({ usuario, estado }: { usuario: UsuarioComTenant; estado?: EstadoDoSistema }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [notificacoes, setNotificacoes] = useState<Notificacao[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);

  const carregarNotificacoes = useCallback(async () => {
    const { data } = await createClient()
      .from("notificacoes")
      .select("*")
      .order("criado_em", { ascending: false })
      .limit(30);
    if (data) setNotificacoes(data);
  }, []);

  // O sino é o canal dos lembretes de agendamento: precisa chegar sozinho.
  useSincronizacao(carregarNotificacoes, {
    canal: "notificacoes",
    tabelas: [{ tabela: "notificacoes", filtro: `usuario_id=eq.${usuario.id}` }],
    intervaloMs: 30_000,
    carregarAoMontar: true,
  });

  const naoLidas = notificacoes.filter((n) => !n.lida).length;

  // A quarentena precisa de um NÚMERO na barra, e não só de uma página: uma
  // mensagem que cai lá é invisível até alguém ir olhar, e ninguém vai olhar
  // uma tela que nunca pede nada. `head: true` traz só a contagem — a barra do
  // topo está em toda página e não pode puxar 200 linhas para mostrar "3".
  const [semNegocio, setSemNegocio] = useState(0);
  const carregarQuarentena = useCallback(async () => {
    const { count } = await createClient()
      .from("mensagens_sem_negocio")
      .select("id", { count: "exact", head: true })
      .is("resolvido_negocio_id", null);
    setSemNegocio(count ?? 0);
  }, []);

  useSincronizacao(carregarQuarentena, {
    canal: "quarentena-contador",
    tabelas: [{ tabela: "mensagens_sem_negocio" }],
    intervaloMs: 60_000,
    carregarAoMontar: true,
  });

  // Os números do menu, como no Softeum CRM: propostas em aberto e contratos
  // esperando assinatura. Só contagem (`head: true`): o menu está em toda tela.
  const [contagens, setContagens] = useState({ propostas: 0, assinaturas: 0, respostas: 0, reunioesHoje: 0 });
  const carregarContagens = useCallback(async () => {
    const supabase = createClient();
    const inicioDoDia = new Date();
    inicioDoDia.setHours(0, 0, 0, 0);
    const fimDoDia = new Date(inicioDoDia.getTime() + 86_400_000);
    const [{ count: propostas }, { count: assinaturas }, { count: respostas }, { count: reunioesHoje }] = await Promise.all([
      supabase
        .from("propostas")
        .select("id", { count: "exact", head: true })
        .eq("documento", "proposta")
        .in("status", ["rascunho", "enviada"]),
      supabase.from("envelopes").select("id", { count: "exact", head: true }).in("status", ["enviado", "aguardando"]),
      // Clientes que responderam e ninguém leu ainda (o mesmo selo verde do card).
      supabase
        .from("negocios")
        .select("id", { count: "exact", head: true })
        .is("ganho", null)
        .gt("respostas_nao_lidas", 0),
      // Reuniões e demonstrações marcadas para hoje, ainda não feitas.
      supabase
        .from("atividades")
        .select("id", { count: "exact", head: true })
        .in("tipo", ["reuniao", "demo"])
        .eq("concluida", false)
        .gte("data_agendada", inicioDoDia.toISOString())
        .lt("data_agendada", fimDoDia.toISOString()),
    ]);
    setContagens({
      propostas: propostas ?? 0,
      assinaturas: assinaturas ?? 0,
      respostas: respostas ?? 0,
      reunioesHoje: reunioesHoje ?? 0,
    });
  }, []);
  useSincronizacao(carregarContagens, {
    canal: "menu-contagens",
    tabelas: [{ tabela: "propostas" }, { tabela: "envelopes" }, { tabela: "negocios" }, { tabela: "atividades" }],
    intervaloMs: 60_000,
    carregarAoMontar: true,
  });

  const marcarLidas = async () => {
    setShowNotifs((v) => !v);
    if (naoLidas === 0) return;
    const supabase = createClient();
    const ids = notificacoes.filter((n) => !n.lida).map((n) => n.id);
    await supabase.from("notificacoes").update({ lida: true }).in("id", ids);
    setNotificacoes((prev) => prev.map((n) => ({ ...n, lida: true })));
  };

  const [limpando, setLimpando] = useState(false);
  const limparNotificacoes = async () => {
    if (notificacoes.length === 0 || limpando) return;
    setLimpando(true);
    const supabase = createClient();
    const ids = notificacoes.map((n) => n.id);
    const anteriores = notificacoes;
    setNotificacoes([]);
    const { error } = await supabase.from("notificacoes").delete().in("id", ids);
    if (error) setNotificacoes(anteriores);
    setLimpando(false);
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  // A ordem do Softeum CRM: Funil de vendas, Agenda, Prospecção.
  const links: { href: string; label: string; icon: typeof Kanban; contador?: number; neutro?: boolean; grupo?: boolean }[] = [
    { href: "/inicio", label: "Início", icon: Home },
    { href: "/", label: "Funil de vendas", icon: Kanban, contador: contagens.respostas },
    { href: "/agenda", label: "Agenda", icon: CalendarClock, contador: contagens.reunioesHoje, neutro: true },
  ];
  // O board do SDR so aparece para quem opera ele. Um vendedor que abrisse
  // /sdr veria um board vazio, porque a RLS nao lhe mostra lead nenhum de la.
  if (usuario.role === "sdr" || usuario.role === "admin") {
    links.push({ href: "/sdr", label: "Prospecção", icon: Bot });
  }
  // A quarentena so entra no menu QUANDO TEM ALGO nela.
  //
  // Ela cai aqui quando um contato tem mais de um negocio aberto e a resposta
  // dele nao decide sozinha em qual card entrar — e medido no banco: ha ZERO
  // contatos nessa situacao, e a tabela nunca teve uma linha. Ou seja, a aba
  // estava ocupando um lugar fixo na barra para mostrar "0" todo dia.
  //
  // A ROTA, A TELA E A GRAVACAO CONTINUAM. Sao coisas diferentes: o dia em que
  // a condicao acontecer, a mensagem precisa estar guardada e a aba reaparece
  // sozinha. Apagar a gravacao junto (`lib/entrada/gravar.ts`, chamada pela
  // sincronizacao do Gmail e pelo webhook do WhatsApp) transformaria uma
  // resposta de cliente em descarte silencioso.
  if (semNegocio > 0) {
    links.push({
      href: "/nao-identificadas",
      label: "Não identificadas",
      icon: Inbox,
      contador: semNegocio,
    });
  }
  links.push(
    { href: "/propostas", label: "Propostas", icon: FileText, contador: contagens.propostas, neutro: true, grupo: true },
    { href: "/assinaturas", label: "Assinaturas", icon: FileSignature, contador: contagens.assinaturas, neutro: true },
    { href: "/emails", label: "E-mails", icon: Mail },
    { href: "/lista", label: "Lista de Leads", icon: ListFilter },
  );
  if (usuario.role === "admin") {
    links.push({ href: "/admin", label: "Configurações", icon: Settings, grupo: true });
  }

  const ativo = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  // O painel de notificacoes e UM so, e abre de lugares diferentes: ao lado do
  // menu no desktop, abaixo da faixa no celular. Por isso ele e um elemento,
  // e nao dois blocos copiados que divergiriam no primeiro ajuste.
  // `id` por lugar: os dois existem no DOM (um escondido por CSS) e id repetido
  // quebraria o `aria-controls`.
  const painel = (id: string) => showNotifs && (
    <div
      id={id}
      role="dialog"
      aria-label="Notificações"
      className="absolute z-40 w-80 max-h-96 overflow-y-auto bg-superficie text-tinta border border-fio rounded-2xl shadow-flutuante right-0 top-full mt-2 lg:right-auto lg:left-full lg:top-0 lg:mt-0 lg:ml-3"
    >
      <div className="p-3 border-b border-fio flex items-center justify-between gap-2">
        <span className="text-rotulo font-medium text-tinta-suave">Notificações</span>
        {notificacoes.length > 0 && (
          <button
            onClick={limparNotificacoes}
            disabled={limpando}
            className="foco flex items-center gap-1 text-rotulo font-medium text-tinta-fraca hover:text-risco disabled:opacity-50"
          >
            {limpando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
            Limpar
          </button>
        )}
      </div>
      {notificacoes.length === 0 ? (
        <p className="p-4 text-rotulo text-tinta-fraca text-center">Nenhuma notificação ainda.</p>
      ) : (
        notificacoes.map((n) => (
          <Link
            key={n.id}
            href={n.link || "#"}
            onClick={() => setShowNotifs(false)}
            className="block p-3 border-b border-fio hover:bg-recuo text-rotulo"
          >
            <div className="flex items-start justify-between gap-2">
              <p className={`font-semibold ${n.lida ? "text-tinta-suave" : "text-tinta"}`}>{n.titulo}</p>
              {!n.lida && <span className="mt-1 h-1.5 w-1.5 rounded-full bg-acento shrink-0" />}
            </div>
            {n.corpo && <p className="text-tinta-suave mt-0.5">{n.corpo}</p>}
            <p className="text-rotulo text-tinta-fraca mt-1">{formatarDataHora(n.criado_em)}</p>
          </Link>
        ))
      )}
    </div>
  );

  // O sino so tem icone no celular: sem `aria-label` o leitor de tela anuncia
  // "botao" e o numero de nao lidas nao chega em audio.
  const atributosDoSino = (id: string) => ({
    onClick: marcarLidas,
    "aria-label": naoLidas > 0 ? `Notificações, ${naoLidas} não lidas` : "Notificações",
    "aria-haspopup": "dialog" as const,
    "aria-expanded": showNotifs,
    "aria-controls": id,
  });
  const fecharComEscape = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && showNotifs) setShowNotifs(false);
  };

  return (
    <>
      {/* ---------- DESKTOP: menu lateral na moldura marinho */}
      <aside className="hidden lg:flex w-58 shrink-0 flex-col text-moldura-tinta">
        <div className="flex items-center gap-3 px-5 pt-5 pb-6">
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG local de 32px; o otimizador de imagem nao tem o que fazer aqui */}
          <img src="/logo.svg" alt="" className="h-8 w-8" />
          <div className="min-w-0">
            <p className="text-corpo-lg font-semibold text-white leading-tight truncate">
              {usuario.tenant?.nome || "Softeum"}
            </p>
            <p className="text-rotulo text-moldura-fraca">CRM de vendas</p>
          </div>
        </div>

        <nav className="flex flex-col gap-0.5 px-3" aria-label="Principal">
          {links.map((l) => {
            const Icon = l.icon;
            const on = ativo(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={on ? "page" : undefined}
                className={`foco ${l.grupo ? "mt-3" : ""} flex items-center gap-3 rounded-lg px-3 py-2.5 text-corpo font-medium transition-[background-color,color] duration-150 ease-out ${
                  on ? "bg-acento-solido text-white" : "text-moldura-tinta hover:bg-moldura-realce hover:text-white"
                }`}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden />
                <span className="truncate">{l.label}</span>
                {l.contador ? (
                  <span
                    className={`ml-auto h-5 min-w-5 px-1.5 rounded-full text-rotulo font-semibold flex items-center justify-center tabular ${
                      on ? "bg-white/20 text-white" : l.neutro ? "bg-moldura-realce text-white" : "bg-risco-solido text-risco-tinta"
                    }`}
                  >
                    {l.contador}
                  </span>
                ) : null}
              </Link>
            );
          })}

          <div className="h-3" aria-hidden />

          <div className="relative" onKeyDown={fecharComEscape}>
            <button
              {...atributosDoSino("notificacoes-lateral")}
              className={`foco flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-corpo font-medium transition-[background-color,color] duration-150 ease-out ${
                showNotifs ? "bg-moldura-realce text-white" : "text-moldura-tinta hover:bg-moldura-realce hover:text-white"
              }`}
            >
              <Bell className="h-4.5 w-4.5 shrink-0" aria-hidden />
              <span>Notificações</span>
              {naoLidas > 0 && (
                <span className="ml-auto h-5 min-w-5 px-1.5 rounded-full bg-risco-solido text-risco-tinta text-rotulo font-semibold flex items-center justify-center tabular">
                  {naoLidas}
                </span>
              )}
            </button>
            {painel("notificacoes-lateral")}
          </div>
        </nav>

        <div className="mt-auto px-3 pb-4 pt-4 space-y-3">
          <BotaoDoTema />
          {estado && (estado.emailConectado !== null || estado.roboLigado !== null) && (
            <div className="space-y-1 px-3 text-rotulo text-moldura-fraca">
              {estado.emailConectado !== null &&
                (() => {
                  const conteudo = (
                    <>
                      <span
                        className={`h-2 w-2 rounded-full ${estado.emailConectado ? "bg-ok-solido" : "bg-risco-solido"}`}
                        aria-hidden
                      />
                      E-mail {estado.emailConectado ? "conectado" : "não configurado"}
                    </>
                  );
                  return usuario.role === "admin" ? (
                    <Link href="/admin?tab=integracoes" className="foco flex items-center gap-2 rounded hover:text-white">
                      {conteudo}
                    </Link>
                  ) : (
                    <p className="flex items-center gap-2">{conteudo}</p>
                  );
                })()}
              {estado.roboLigado !== null && (
                <Link href="/sdr" className="foco flex items-center gap-2 rounded hover:text-white">
                  <span
                    className={`h-2 w-2 rounded-full ${estado.roboLigado ? "bg-ok-solido" : "bg-moldura-fraca"}`}
                    aria-hidden
                  />
                  Robô {estado.roboLigado ? "ligado" : "desligado"}
                </Link>
              )}
            </div>
          )}
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
            <div className="h-8 w-8 shrink-0 rounded-full bg-acento-solido text-white flex items-center justify-center text-rotulo font-semibold">
              {iniciais(usuario.nome)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-rotulo font-medium text-white leading-tight truncate">{usuario.nome}</p>
              {/* ROTULO_PAPEL no lugar de `capitalize`: CSS nao sabe que "sdr" e sigla. */}
              <p className="text-rotulo text-moldura-fraca truncate">{ROTULO_PAPEL[usuario.role] || usuario.role}</p>
            </div>
            <button
              onClick={handleLogout}
              disabled={loggingOut}
              title="Sair"
              aria-label="Sair"
              className="foco inline-flex shrink-0 items-center justify-center rounded-lg p-2 text-moldura-fraca transition-[background-color,color] duration-150 ease-out hover:bg-moldura-realce hover:text-white"
            >
              {loggingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* ---------- CELULAR / TABLET: faixa no topo, mesma moldura */}
      <header className="lg:hidden shrink-0 text-moldura-tinta">
        <div className="flex items-center gap-3 px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG local de 28px */}
          <img src="/logo.svg" alt="" className="h-7 w-7" />
          <p className="min-w-0 flex-1 truncate text-corpo font-semibold text-white">
            {usuario.tenant?.nome || "Softeum"}
          </p>
          <BotaoDoTema compacto />
          <div className="relative" onKeyDown={fecharComEscape}>
            <button
              {...atributosDoSino("notificacoes-topo")}
              className="foco relative inline-flex items-center justify-center rounded-lg p-2 text-moldura-tinta hover:bg-moldura-realce hover:text-white pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            >
              <Bell className="h-4.5 w-4.5" />
              {naoLidas > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-5 min-w-5 px-1 rounded-full bg-risco-solido text-risco-tinta text-rotulo font-medium flex items-center justify-center">
                  {naoLidas}
                </span>
              )}
            </button>
            {painel("notificacoes-topo")}
          </div>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            title="Sair"
            aria-label="Sair"
            className="foco inline-flex items-center justify-center rounded-lg p-2 text-moldura-tinta hover:bg-moldura-realce hover:text-white pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          >
            {loggingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
          </button>
        </div>
        <nav className="flex items-center gap-1 px-4 pb-3 overflow-x-auto" aria-label="Principal">
          {links.map((l) => {
            const Icon = l.icon;
            const on = ativo(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={on ? "page" : undefined}
                className={`foco flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-rotulo font-medium pointer-coarse:min-h-11 ${
                  on ? "bg-acento-solido text-white" : "bg-moldura-realce text-moldura-tinta"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{l.label}</span>
                {l.contador ? (
                  <span className="h-5 min-w-5 px-1 rounded-full bg-risco-solido text-risco-tinta text-rotulo font-medium flex items-center justify-center tabular">
                    {l.contador}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </header>
    </>
  );
}

/**
 * Claro / escuro, como no Softeum CRM. A escolha fica em `localStorage` e vira
 * `data-theme` no <html> (o script do layout raiz aplica antes da pintura).
 * Sem escolha gravada, vale o tema do sistema.
 */
function BotaoDoTema({ compacto = false }: { compacto?: boolean }) {
  const [escuro, setEscuro] = useState<boolean | null>(null);

  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    // Lido do DOM so depois de montar: no servidor nao existe tema, e ler antes
    // faria o primeiro render do cliente divergir do HTML.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEscuro(t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);

  const alternar = () => {
    const proximo = !escuro;
    setEscuro(proximo);
    const valor = proximo ? "dark" : "light";
    document.documentElement.dataset.theme = valor;
    try {
      localStorage.setItem("tema", valor);
    } catch {
      // Navegacao privada sem storage: o tema vale so ate recarregar.
    }
  };

  const Icone = escuro ? Sun : Moon;
  const rotulo = escuro ? "Modo claro" : "Modo escuro";

  if (compacto) {
    return (
      <button
        onClick={alternar}
        title={rotulo}
        aria-label={rotulo}
        className="foco inline-flex items-center justify-center rounded-lg p-2 text-moldura-tinta hover:bg-moldura-realce hover:text-white pointer-coarse:min-h-11 pointer-coarse:min-w-11"
      >
        <Icone className="h-4.5 w-4.5" />
      </button>
    );
  }
  return (
    <button
      onClick={alternar}
      className="foco flex w-full items-center gap-2.5 rounded-lg bg-moldura-realce px-3 py-2.5 text-rotulo font-medium text-moldura-tinta transition-colors duration-150 ease-out hover:text-white"
    >
      <Icone className="h-4 w-4" aria-hidden />
      {rotulo}
    </button>
  );
}
