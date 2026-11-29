"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, CalendarX } from "lucide-react";
import { BarraDoTopo, Botao, CabecalhoDaPagina } from "@/components/ui";
import { AgendarReuniao } from "@/components/agenda/AgendarReuniao";
import type { NegocioAgendavel } from "@/components/agenda/tipos";
import type { EventoDaAgenda } from "@/lib/google/agenda";
import { comoDataLocal, useMontado } from "@/components/agenda/SemanaDaAgenda";
import { MesDaAgenda, inicioDaGrade, type RetornoDaAgenda } from "@/components/agenda/MesDaAgenda";


/** Teto da recarga automática ao voltar para a aba. */
const INTERVALO_GOOGLE_MS = 120_000;

type EstadoDoGoogle =
  | { estado: "carregando" }
  | { estado: "conectada"; eventos: EventoDaAgenda[] }
  | { estado: "indisponivel"; motivo: string; precisaReconectar: boolean };

/**
 * A Agenda mostra A AGENDA — e nada além dela.
 *
 * Esta tela já foi uma lista mista: os próximos passos do CRM (ligar, mandar
 * e-mail, uma nota interna com data) empilhados junto dos compromissos do
 * Google. Medido no banco no dia em que isto mudou: das sete atividades
 * agendadas em aberto, SEIS eram `nota` e ZERO eram `reuniao`. Uma tela
 * chamada Agenda que mostrava seis lembretes e nenhuma reunião.
 *
 * Agora ela é a semana do Google, e só. O follow-up atrasado não se perde:
 * cada coluna do kanban conta os seus em vermelho, e o card do negócio mostra
 * o próximo passo com os botões de concluir e reagendar. É lá que esse
 * trabalho acontece — aqui ele só fazia barulho.
 */
export function AgendaClient({
  negociosAgendaveis = [],
  retornos = [],
  vendedor,
}: {
  negociosAgendaveis?: NegocioAgendavel[];
  /** Leads em nutricao com data de retomada: aparecem no dia em que voltam. */
  retornos?: RetornoDaAgenda[];
  vendedor: string;
}) {
  const montado = useMontado();
  const [mesEscolhido, setMesEscolhido] = useState<string | null>(null);
  const [google, setGoogle] = useState<EstadoDoGoogle>({ estado: "carregando" });
  const [buscando, setBuscando] = useState(true);
  const [agendando, setAgendando] = useState<{ quando?: Date } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // O mes da tela vem de ?mes=AAAA-MM (link compartilhavel) ou e o atual.
  const mes = useMemo(() => {
    if (!montado) return null;
    const daUrl = mesEscolhido ?? new URLSearchParams(window.location.search).get("mes");
    const m = daUrl && /^\d{4}-\d{2}$/.test(daUrl) ? new Date(`${daUrl}-01T00:00:00`) : new Date();
    return new Date(m.getFullYear(), m.getMonth(), 1);
  }, [montado, mesEscolhido]);

  useEffect(() => {
    if (!mes) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("semana");
    url.searchParams.set("mes", `${mes.getFullYear()}-${String(mes.getMonth() + 1).padStart(2, "0")}`);
    window.history.replaceState(null, "", url);
  }, [mes]);

  const andar = (passos: number) => {
    if (!mes) return;
    const d = new Date(mes.getFullYear(), mes.getMonth() + passos, 1);
    setMesEscolhido(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };

  const ultimaBusca = useRef(0);
  const buscarGoogle = useCallback(async (de: Date, dias: number, forcar = false) => {
    if (!forcar && Date.now() - ultimaBusca.current < INTERVALO_GOOGLE_MS) return;
    ultimaBusca.current = Date.now();
    setBuscando(true);
    try {
      const resp = await fetch(`/api/google/eventos?de=${comoDataLocal(de)}&dias=${dias}`);
      const dados = await resp.json();
      if (dados?.conectado) setGoogle({ estado: "conectada", eventos: dados.eventos || [] });
      else
        setGoogle({
          estado: "indisponivel",
          motivo: dados?.motivo || "Agenda do Google indisponível.",
          precisaReconectar: !!dados?.precisaReconectar,
        });
    } catch {
      setGoogle({
        estado: "indisponivel",
        motivo: "Não foi possível falar com a Google.",
        precisaReconectar: false,
      });
    } finally {
      setBuscando(false);
    }
  }, []);

  // A grade do mes tem 6 semanas (42 dias) a partir da segunda-feira.
  const inicio = useMemo(() => (mes ? inicioDaGrade(mes) : null), [mes]);
  const quantosDias = 42;

  useEffect(() => {
    if (!inicio) return;
    // Busca ao trocar de mes; o "carregando" que ela liga e o efeito desejado.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void buscarGoogle(inicio, quantosDias, true);
    const aoVoltar = () => {
      if (!document.hidden) void buscarGoogle(inicio, quantosDias);
    };
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);
    return () => {
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
    };
  }, [buscarGoogle, inicio]);

  const eventos = google.estado === "conectada" ? google.eventos : [];

  return (
    // `max-w-pagina` e nao `max-w-6xl`: era a unica tela do sistema com um
    // container proprio. Medido a 1790px, `6xl` dava 1102px de grade e 150px
    // por coluna de dia — e "Softeum x Casa do Parafuso — apresentacao da
    // plataforma" precisa de 350px, entao aparecia UM TERCO do titulo. No
    // container da pagina cada coluna vai a ~228px pelo mesmo aluguel de tela
    // que o board e a Lista ja pagam.
    <div className="flex flex-1 min-h-0 flex-col">
    <BarraDoTopo
      titulo="Agenda"
      acoes={
        <Botao variante="primario" icone={CalendarPlus} onClick={() => setAgendando({})}>
          Agendar reunião
        </Botao>
      }
    />
    <div className="max-w-pagina mx-auto w-full px-4 sm:px-6 py-6 flex flex-col flex-1 min-h-0 gap-4">
      <CabecalhoDaPagina
        titulo="Agenda"
        descricao="Reuniões da sua agenda do Google e retornos programados do funil. Clique num dia para agendar uma reunião."
      />

      {google.estado === "indisponivel" && (
        <div className="flex items-center gap-2 flex-wrap rounded-xl border border-fio bg-recuo px-3.5 py-2.5">
          <CalendarX className="h-4 w-4 shrink-0 text-tinta-fraca" aria-hidden />
          <p className="text-rotulo text-tinta-suave">
            A agenda do Google não está sendo mostrada: {google.motivo}
          </p>
          {google.precisaReconectar && (
            <a
              href="/api/google/conectar"
              className="foco rounded-lg text-rotulo font-semibold text-acento hover:underline"
            >
              conectar a agenda
            </a>
          )}
        </div>
      )}

      {aviso && (
        <p className="text-rotulo font-medium text-alerta bg-alerta-fraco rounded-lg px-3 py-2" role="alert">
          {aviso}
        </p>
      )}

      {mes ? (
        <MesDaAgenda
          mes={mes}
          eventos={eventos}
          retornos={retornos}
          carregando={buscando}
          onAnterior={() => andar(-1)}
          onSeguinte={() => andar(1)}
          onHoje={() => setMesEscolhido(null)}
          onEscolherDia={(dia) => {
            const quando = new Date(dia);
            quando.setHours(10, 0, 0, 0);
            setAgendando({ quando });
          }}
        />
      ) : (
        <div className="flex-1 min-h-96 rounded-2xl border border-fio bg-superficie" aria-hidden />
      )}

      {/* Montado só quando abre: é o que garante que cada abertura comece com
          o formulário limpo, sem um efeito zerando campo por campo. */}
      {agendando && (
        <AgendarReuniao
          quandoInicial={agendando.quando}
          aoFechar={() => setAgendando(null)}
          negocios={negociosAgendaveis}
          vendedor={vendedor}
          aoAgendado={(r) => {
            setAviso(r.aviso);
            if (inicio) void buscarGoogle(inicio, quantosDias, true);
          }}
        />
      )}
    </div>
    </div>
  );
}
