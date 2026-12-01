"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  KeyRound,
  Loader2,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
  Info,
  GripVertical,
} from "lucide-react";
import { DocumentoPdf } from "@/components/pdf/DocumentoPdf";
import { Avatar } from "@/components/documentos/Status";
import { ICONE_CAMPO } from "@/components/preparar/icones";
import { Alerta, Botao, Campo, Entrada, AreaTexto, Selecao } from "@/components/ui";
import {
  ROTULO_PAPEL_DESTINATARIO,
  ROTULO_TIPO_CAMPO,
  TAMANHO_CAMPO,
  corDoDestinatario,
  type PapelDestinatario,
  type TipoCampo,
} from "@/lib/types";

export type DestEdit = {
  chave: string;
  nome: string;
  email: string;
  papel: PapelDestinatario;
  ordem: number;
  cor: number;
  codigo_acesso: string;
  tem_codigo: boolean;
};

export type CampoEdit = {
  chave: string;
  destinatario: string;
  tipo: TipoCampo;
  pagina: number;
  x: number;
  y: number;
  largura: number;
  altura: number;
  obrigatorio: boolean;
  rotulo: string | null;
};

type DocEdit = {
  id: string;
  titulo: string;
  mensagem: string;
  ordem_sequencial: boolean;
  expira_em: string | null;
  lembrete_dias: number;
  arquivo_nome: string;
  paginas: number;
};

const TIPOS: TipoCampo[] = ["assinatura", "rubrica", "data", "nome", "email", "texto", "caixa"];
const novaChave = () => `n-${Math.random().toString(36).slice(2, 10)}`;
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
const limitar = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const PASSOS = [
  { id: 1, rotulo: "Destinatários" },
  { id: 2, rotulo: "Campos" },
  { id: 3, rotulo: "Revisar e enviar" },
] as const;

/* ------------------------------------------------------------------------- */
/* Passo 1 — Destinatários                                                    */
/* ------------------------------------------------------------------------- */

function CartaoDestinatario({
  d,
  sequencial,
  aoMudar,
  aoRemover,
  indice,
}: {
  d: DestEdit;
  sequencial: boolean;
  aoMudar: (p: Partial<DestEdit>) => void;
  aoRemover: () => void;
  indice: number;
}) {
  const cor = corDoDestinatario(d.cor);
  const [codigoAberto, setCodigoAberto] = useState(d.tem_codigo || !!d.codigo_acesso);
  return (
    <div className="surge flex gap-3 rounded-2xl border border-fio bg-superficie p-4 shadow-cartao" style={{ borderLeft: `5px solid ${cor.borda}`, ["--atraso" as string]: `${indice * 40}ms` }}>
      {sequencial && (
        <div className="flex flex-col items-center gap-1 pt-6">
          <label className="sr-only" htmlFor={`ordem-${d.chave}`}>Ordem</label>
          <input
            id={`ordem-${d.chave}`}
            type="number"
            min={1}
            max={99}
            value={d.ordem}
            onChange={(e) => aoMudar({ ordem: limitar(Number(e.target.value) || 1, 1, 99) })}
            className="foco h-10 w-12 rounded-lg border border-fio bg-recuo text-center text-corpo font-semibold tabular"
            title="Ordem de assinatura (números iguais assinam juntos)"
          />
          <GripVertical className="h-4 w-4 text-tinta-fraca" aria-hidden />
        </div>
      )}
      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome" obrigatorio>
          {(p) => <Entrada {...p} value={d.nome} placeholder="Nome completo" onChange={(e) => aoMudar({ nome: e.target.value })} />}
        </Campo>
        <Campo rotulo="E-mail" obrigatorio erro={d.email && !emailOk(d.email) ? "E-mail inválido" : null}>
          {(p) => (
            <Entrada {...p} type="email" value={d.email} placeholder="pessoa@empresa.com" onChange={(e) => aoMudar({ email: e.target.value })} />
          )}
        </Campo>
        <Campo rotulo="Ação">
          {(p) => (
            <Selecao {...p} value={d.papel} onChange={(e) => aoMudar({ papel: e.target.value as PapelDestinatario })}>
              {(Object.keys(ROTULO_PAPEL_DESTINATARIO) as PapelDestinatario[]).map((k) => (
                <option key={k} value={k}>{ROTULO_PAPEL_DESTINATARIO[k]}</option>
              ))}
            </Selecao>
          )}
        </Campo>
        <div className="flex items-end">
          {codigoAberto ? (
            <Campo
              rotulo="Código de acesso"
              className="w-full"
              dica={d.tem_codigo && !d.codigo_acesso ? "Já definido. Digite para trocar." : "Combine com a pessoa por telefone/WhatsApp."}
            >
              {(p) => (
                <Entrada {...p} value={d.codigo_acesso} placeholder={d.tem_codigo ? "••••••" : "Ex.: 4821"} onChange={(e) => aoMudar({ codigo_acesso: e.target.value })} />
              )}
            </Campo>
          ) : (
            <button type="button" onClick={() => setCodigoAberto(true)} className="foco mb-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-rotulo font-medium text-acento hover:bg-acento-fraco">
              <KeyRound className="h-3.5 w-3.5" aria-hidden /> Exigir código de acesso
            </button>
          )}
        </div>
      </div>
      <button type="button" onClick={aoRemover} aria-label={`Remover ${d.nome || "destinatário"}`} className="foco h-fit rounded-lg p-2 text-tinta-fraca hover:bg-risco-fraco hover:text-risco">
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Passo 2 — Um campo no papel                                                */
/* ------------------------------------------------------------------------- */

function CampoNoPapel({
  c,
  dest,
  selecionado,
  aoSelecionar,
  aoMudar,
}: {
  c: CampoEdit;
  dest: DestEdit | undefined;
  selecionado: boolean;
  aoSelecionar: () => void;
  aoMudar: (p: Partial<CampoEdit>) => void;
}) {
  const cor = corDoDestinatario(dest?.cor ?? 0);
  const Icone = ICONE_CAMPO[c.tipo];
  const ref = useRef<HTMLDivElement>(null);

  const arrastar = (e: React.PointerEvent, modo: "mover" | "redimensionar") => {
    e.stopPropagation();
    e.preventDefault();
    aoSelecionar();
    const pagina = ref.current?.parentElement;
    if (!pagina) return;
    const r = pagina.getBoundingClientRect();
    const inicio = { px: e.clientX, py: e.clientY, x: c.x, y: c.y, l: c.largura, a: c.altura };
    const mover = (ev: PointerEvent) => {
      const dx = (ev.clientX - inicio.px) / r.width;
      const dy = (ev.clientY - inicio.py) / r.height;
      if (modo === "mover") {
        aoMudar({ x: limitar(inicio.x + dx, 0, 1 - c.largura), y: limitar(inicio.y + dy, 0, 1 - c.altura) });
      } else {
        aoMudar({ largura: limitar(inicio.l + dx, 0.02, 1 - c.x), altura: limitar(inicio.a + dy, 0.012, 1 - c.y) });
      }
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  };

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={`${ROTULO_TIPO_CAMPO[c.tipo]} de ${dest?.nome || "destinatário"}`}
      onPointerDown={(e) => arrastar(e, "mover")}
      onClick={(e) => e.stopPropagation()}
      onFocus={aoSelecionar}
      className={`absolute flex cursor-move items-center gap-1 overflow-hidden rounded-[4px] px-1 touch-none ${selecionado ? "z-10 ring-2 ring-offset-1" : ""}`}
      style={{
        left: `${c.x * 100}%`,
        top: `${c.y * 100}%`,
        width: `${c.largura * 100}%`,
        height: `${c.altura * 100}%`,
        background: cor.fundo,
        border: `1.5px solid ${cor.borda}`,
        color: cor.tinta,
        ["--tw-ring-color" as string]: cor.borda,
      }}
    >
      <Icone className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {c.tipo !== "caixa" && (
        <span className="truncate text-[11px] font-semibold leading-none">
          {c.rotulo || ROTULO_TIPO_CAMPO[c.tipo]}
          {c.obrigatorio ? "" : " (opcional)"}
        </span>
      )}
      {selecionado && (
        <span
          onPointerDown={(e) => arrastar(e, "redimensionar")}
          className="absolute bottom-0 right-0 h-2.5 w-2.5 cursor-se-resize rounded-tl-sm"
          style={{ background: cor.borda }}
          aria-hidden
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* O assistente                                                               */
/* ------------------------------------------------------------------------- */

export function PrepararEnvelope({
  documento,
  destinatariosIniciais,
  camposIniciais,
  eu,
}: {
  documento: DocEdit;
  destinatariosIniciais: DestEdit[];
  camposIniciais: CampoEdit[];
  eu: { nome: string; email: string };
}) {
  const router = useRouter();
  const [passo, setPasso] = useState<1 | 2 | 3>(1);
  const [titulo, setTitulo] = useState(documento.titulo);
  const [mensagem, setMensagem] = useState(documento.mensagem);
  const [sequencial, setSequencial] = useState(documento.ordem_sequencial);
  const [expira, setExpira] = useState(documento.expira_em ? documento.expira_em.slice(0, 10) : "");
  const [lembrete, setLembrete] = useState(documento.lembrete_dias);
  const [dests, setDests] = useState<DestEdit[]>(
    destinatariosIniciais.length
      ? destinatariosIniciais
      : [{ chave: novaChave(), nome: "", email: "", papel: "assinar", ordem: 1, cor: 0, codigo_acesso: "", tem_codigo: false }],
  );
  const [campos, setCampos] = useState<CampoEdit[]>(camposIniciais);
  const [ativo, setAtivo] = useState<string>(destinatariosIniciais.find((d) => d.papel !== "copia")?.chave || dests[0]?.chave);
  const [armado, setArmado] = useState<TipoCampo | null>(null);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvoEm, setSalvoEm] = useState<Date | null>(null);
  const [menuDest, setMenuDest] = useState(false);
  const [historico, setHistorico] = useState<CampoEdit[][]>([]);

  const participantes = dests.filter((d) => d.papel !== "copia");
  const destAtivo = participantes.find((d) => d.chave === ativo) || participantes[0];

  /* ---------- persistência ---------- */
  const salvar = useCallback(async () => {
    setSalvando(true);
    setErro(null);
    try {
      const r = await fetch(`/api/documentos/${documento.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titulo,
          mensagem,
          ordem_sequencial: sequencial,
          expira_em: expira ? new Date(`${expira}T23:59:00-03:00`).toISOString() : null,
          lembrete_dias: lembrete,
          destinatarios: dests.map((d) => ({ ...d, manter_codigo: d.tem_codigo && !d.codigo_acesso })),
          campos: campos.filter((c) => dests.some((d) => d.chave === c.destinatario && d.papel !== "copia")),
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Falha ao salvar.");
      // As chaves locais viram os ids do banco: o próximo salvamento casa certo.
      const mapa: Record<string, string> = j.destinatarios || {};
      setDests((ds) => ds.map((d) => ({ ...d, chave: mapa[d.chave] || d.chave, tem_codigo: d.tem_codigo || !!d.codigo_acesso, codigo_acesso: "" })));
      setCampos((cs) => cs.map((c) => ({ ...c, destinatario: mapa[c.destinatario] || c.destinatario })));
      setAtivo((a) => mapa[a] || a);
      setSalvoEm(new Date());
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao salvar.");
      return false;
    } finally {
      setSalvando(false);
    }
  }, [documento.id, titulo, mensagem, sequencial, expira, lembrete, dests, campos]);

  /* ---------- destinatários ---------- */
  const proximaCor = () => {
    const usadas = new Set(dests.map((d) => d.cor));
    let c = 0;
    while (usadas.has(c)) c++;
    return c;
  };
  const adicionar = (base?: Partial<DestEdit>) => {
    const ordem = sequencial ? Math.max(0, ...dests.map((d) => d.ordem)) + 1 : 1;
    const novo: DestEdit = { chave: novaChave(), nome: "", email: "", papel: "assinar", ordem, cor: proximaCor(), codigo_acesso: "", tem_codigo: false, ...base };
    setDests((ds) => [...ds, novo]);
  };
  const jaSouDestinatario = dests.some((d) => d.email.trim().toLowerCase() === eu.email.toLowerCase());

  const validarPasso1 = (): string | null => {
    if (!titulo.trim()) return "Dê um assunto ao envelope.";
    if (dests.length === 0) return "Inclua pelo menos um destinatário.";
    for (const d of dests) {
      if (!d.nome.trim()) return "Preencha o nome de todos os destinatários.";
      if (!emailOk(d.email)) return `E-mail inválido: ${d.email || "(vazio)"}`;
    }
    if (!dests.some((d) => d.papel !== "copia")) return "Pelo menos uma pessoa precisa assinar ou aprovar.";
    const vistos = new Set<string>();
    for (const d of dests.filter((x) => x.papel !== "copia")) {
      const k = d.email.trim().toLowerCase();
      if (vistos.has(k)) return `${d.email} aparece duas vezes como signatário.`;
      vistos.add(k);
    }
    if (expira && new Date(`${expira}T23:59:00-03:00`) <= new Date()) return "A data de expiração precisa ser no futuro.";
    return null;
  };

  const irPara = async (alvo: 1 | 2 | 3) => {
    if (alvo > 1) {
      const problema = validarPasso1();
      if (problema) {
        setErro(problema);
        setPasso(1);
        return;
      }
    }
    if (await salvar()) {
      setPasso(alvo);
      setSelecionado(null);
      setArmado(null);
      if (alvo === 2 && !participantes.some((d) => d.chave === ativo)) setAtivo(participantes[0]?.chave);
      window.scrollTo({ top: 0 });
    }
  };

  /* ---------- campos ---------- */
  const lembrar = () => setHistorico((h) => [...h.slice(-30), campos]);
  const desfazer = () => {
    setHistorico((h) => {
      if (!h.length) return h;
      setCampos(h[h.length - 1]);
      return h.slice(0, -1);
    });
  };
  const colocar = (tipo: TipoCampo, pagina: number, x: number, y: number) => {
    if (!destAtivo) return;
    const t = TAMANHO_CAMPO[tipo];
    const c: CampoEdit = {
      chave: novaChave(),
      destinatario: destAtivo.chave,
      tipo,
      pagina,
      x: limitar(x - t.largura / 2, 0, 1 - t.largura),
      y: limitar(y - t.altura / 2, 0, 1 - t.altura),
      largura: t.largura,
      altura: t.altura,
      obrigatorio: tipo !== "texto" && tipo !== "caixa" ? true : tipo === "texto",
      rotulo: null,
    };
    lembrar();
    setCampos((cs) => [...cs, c]);
    setSelecionado(c.chave);
  };
  const mudarCampo = (chave: string, p: Partial<CampoEdit>) => setCampos((cs) => cs.map((c) => (c.chave === chave ? { ...c, ...p } : c)));
  const removerCampo = useCallback((chave: string) => {
    setHistorico((h) => [...h.slice(-30), campos]);
    setCampos((cs) => cs.filter((c) => c.chave !== chave));
    setSelecionado(null);
  }, [campos]);
  const duplicarCampo = (c: CampoEdit) => {
    lembrar();
    const n = { ...c, chave: novaChave(), y: limitar(c.y + c.altura + 0.01, 0, 1 - c.altura) };
    setCampos((cs) => [...cs, n]);
    setSelecionado(n.chave);
  };

  useEffect(() => {
    if (passo !== 2) return;
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      if (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT") return;
      if ((e.key === "Delete" || e.key === "Backspace") && selecionado) {
        e.preventDefault();
        removerCampo(selecionado);
      }
      if (e.key === "Escape") {
        setArmado(null);
        setSelecionado(null);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [passo, selecionado, removerCampo]);

  const campoSel = campos.find((c) => c.chave === selecionado);
  const contagemPorDest = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of campos) m.set(c.destinatario, (m.get(c.destinatario) || 0) + 1);
    return m;
  }, [campos]);

  const enviar = async () => {
    setEnviando(true);
    setErro(null);
    if (!(await salvar())) {
      setEnviando(false);
      return;
    }
    const r = await fetch(`/api/documentos/${documento.id}/enviar`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setErro(j.error || "Falha ao enviar.");
      setEnviando(false);
      return;
    }
    router.push(`/documentos/${documento.id}?enviado=1`);
  };

  const urlPdf = `/api/documentos/${documento.id}/arquivo`;
  const ordenados = [...dests].sort((a, b) => (sequencial ? a.ordem - b.ordem : 0));

  /* ---------- tela ---------- */
  return (
    <div className="min-h-[calc(100vh-4rem)]">
      {/* Barra do assistente */}
      <div className="sticky top-16 z-30 border-b border-fio bg-superficie">
        <div className="mx-auto flex max-w-pagina flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Link href="/documentos?pasta=rascunhos" className="foco inline-flex items-center gap-1 rounded-lg px-2 py-1 text-rotulo font-medium text-tinta-suave hover:bg-recuo hover:text-tinta">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Rascunhos
          </Link>
          <ol className="flex items-center gap-1 sm:gap-2" aria-label="Passos">
            {PASSOS.map((p, i) => {
              const feito = passo > p.id;
              const atual = passo === p.id;
              return (
                <li key={p.id} className="flex items-center gap-1 sm:gap-2">
                  {i > 0 && <span className="h-px w-4 bg-fio-forte sm:w-8" aria-hidden />}
                  <button
                    type="button"
                    onClick={() => irPara(p.id)}
                    aria-current={atual ? "step" : undefined}
                    className={`foco flex items-center gap-2 rounded-full px-2 py-1 text-rotulo font-semibold ${atual ? "text-acento" : feito ? "text-tinta" : "text-tinta-fraca"}`}
                  >
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${atual ? "bg-acento-solido text-acento-tinta" : feito ? "bg-ok-solido text-ok-tinta" : "bg-recuo text-tinta-suave"}`}>
                      {feito ? <Check className="h-3.5 w-3.5" aria-hidden /> : p.id}
                    </span>
                    <span className="hidden sm:inline">{p.rotulo}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-rotulo text-tinta-fraca lg:inline" aria-live="polite">
              {salvando ? "Salvando…" : salvoEm ? `Salvo às ${salvoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
            </span>
            <Botao
              variante="sutil"
              onClick={async () => {
                if (await salvar()) router.push("/documentos?pasta=rascunhos");
              }}
            >
              Salvar e sair
            </Botao>
            {passo < 3 ? (
              <Botao variante="primario" icone={ArrowRight} carregando={salvando} onClick={() => irPara((passo + 1) as 2 | 3)}>
                Avançar
              </Botao>
            ) : (
              <Botao variante="primario" icone={Send} carregando={enviando} onClick={enviar}>
                Enviar
              </Botao>
            )}
          </div>
        </div>
        {erro && (
          <div className="mx-auto max-w-pagina px-4 pb-3 sm:px-6">
            <Alerta tom="risco" urgente>{erro}</Alerta>
          </div>
        )}
      </div>

      {passo === 1 && (
        <div className="mx-auto grid max-w-pagina gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_360px]">
          <div className="min-w-0">
            <h1 className="text-4xl font-light leading-tight tracking-tight">Quem vai receber este documento?</h1>
            <p className="mt-1 text-corpo text-tinta-suave">
              Inclua quem assina, quem aprova e quem só recebe a via final.
            </p>

            <label className="mt-6 flex w-fit cursor-pointer items-center gap-3 rounded-xl border border-fio bg-superficie px-4 py-3">
              <input type="checkbox" className="h-4 w-4 accent-[var(--cor-acento)]" checked={sequencial} onChange={(e) => {
                setSequencial(e.target.checked);
                if (e.target.checked) setDests((ds) => ds.map((d, i) => ({ ...d, ordem: i + 1 })));
              }} />
              <span>
                <span className="block text-corpo font-semibold">Definir ordem de assinatura</span>
                <span className="block text-rotulo text-tinta-suave">Cada pessoa só recebe o e-mail depois que a anterior assinar.</span>
              </span>
            </label>

            <div className="mt-5 flex flex-col gap-3">
              {ordenados.map((d, i) => (
                <CartaoDestinatario
                  key={d.chave}
                  d={d}
                  indice={i}
                  sequencial={sequencial}
                  aoMudar={(p) => setDests((ds) => ds.map((x) => (x.chave === d.chave ? { ...x, ...p } : x)))}
                  aoRemover={() => {
                    setDests((ds) => ds.filter((x) => x.chave !== d.chave));
                    setCampos((cs) => cs.filter((c) => c.destinatario !== d.chave));
                  }}
                />
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Botao icone={UserPlus} onClick={() => adicionar()}>Adicionar destinatário</Botao>
              {!jaSouDestinatario && (
                <Botao variante="sutil" icone={Users} onClick={() => adicionar({ nome: eu.nome, email: eu.email })}>
                  Eu também assino
                </Botao>
              )}
            </div>
          </div>

          <aside className="flex flex-col gap-4">
            <div className="rounded-2xl border border-fio bg-superficie p-5 shadow-cartao">
              <h2 className="text-corpo-lg font-semibold">Mensagem</h2>
              <div className="mt-4 flex flex-col gap-4">
                <Campo rotulo="Assunto do e-mail" obrigatorio>
                  {(p) => <Entrada {...p} value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} />}
                </Campo>
                <Campo rotulo="Mensagem para os destinatários" dica="Opcional. Aparece no e-mail e na tela de assinatura.">
                  {(p) => <AreaTexto {...p} rows={5} value={mensagem} maxLength={4000} placeholder="Olá! Segue o documento para sua assinatura." onChange={(e) => setMensagem(e.target.value)} />}
                </Campo>
              </div>
            </div>
            <div className="rounded-2xl border border-fio bg-superficie p-5 shadow-cartao">
              <h2 className="text-corpo-lg font-semibold">Prazos e lembretes</h2>
              <div className="mt-4 flex flex-col gap-4">
                <Campo rotulo="Expira em" dica="Depois desta data ninguém mais consegue assinar.">
                  {(p) => <Entrada {...p} type="date" value={expira} onChange={(e) => setExpira(e.target.value)} />}
                </Campo>
                <Campo rotulo="Lembrete automático">
                  {(p) => (
                    <Selecao {...p} value={lembrete} onChange={(e) => setLembrete(Number(e.target.value))}>
                      <option value={0}>Não lembrar</option>
                      <option value={1}>Todo dia</option>
                      <option value={2}>A cada 2 dias</option>
                      <option value={3}>A cada 3 dias</option>
                      <option value={7}>Toda semana</option>
                    </Selecao>
                  )}
                </Campo>
              </div>
            </div>
            <p className="flex items-start gap-2 px-1 text-rotulo text-tinta-suave">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>Arquivo: <strong className="text-tinta">{documento.arquivo_nome}</strong> · {documento.paginas} página(s)</span>
            </p>
          </aside>
        </div>
      )}

      {passo === 2 && (
        <div className="mx-auto grid max-w-pagina gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[250px_1fr_260px]">
          {/* Paleta */}
          <aside className="lg:sticky lg:top-36 lg:h-fit">
            <p className="mb-2 text-rotulo font-semibold uppercase tracking-wide text-tinta-suave">Campos de</p>
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuDest((m) => !m)}
                aria-expanded={menuDest}
                className="foco flex w-full items-center gap-2 rounded-xl border border-fio bg-superficie px-3 py-2.5 text-left"
              >
                {destAtivo && <Avatar nome={destAtivo.nome} cor={destAtivo.cor} tamanho="sm" />}
                <span className="min-w-0 flex-1 truncate text-corpo font-semibold">{destAtivo?.nome || "—"}</span>
                <ChevronDown className="h-4 w-4 text-tinta-suave" aria-hidden />
              </button>
              {menuDest && (
                <ul className="absolute z-30 mt-1 w-full rounded-xl border border-fio bg-superficie p-1 shadow-flutuante">
                  {participantes.map((d) => (
                    <li key={d.chave}>
                      <button
                        type="button"
                        onClick={() => {
                          setAtivo(d.chave);
                          setMenuDest(false);
                        }}
                        className="foco flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-recuo"
                      >
                        <Avatar nome={d.nome} cor={d.cor} tamanho="sm" />
                        <span className="min-w-0 flex-1 truncate text-corpo">{d.nome}</span>
                        <span className="text-rotulo text-tinta-fraca tabular">{contagemPorDest.get(d.chave) || 0}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <p className="mb-2 mt-5 text-rotulo font-semibold uppercase tracking-wide text-tinta-suave">Arraste para o documento</p>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              {TIPOS.map((t) => {
                const Icone = ICONE_CAMPO[t];
                const cor = corDoDestinatario(destAtivo?.cor ?? 0);
                const on = armado === t;
                return (
                  <button
                    key={t}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/campo", t);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => setArmado(on ? null : t)}
                    aria-pressed={on}
                    className={`foco flex cursor-grab items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-corpo font-medium transition-[background-color,border-color] duration-150 ease-out active:cursor-grabbing ${on ? "border-acento bg-acento-fraco" : "border-fio bg-superficie hover:border-fio-forte"}`}
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded" style={{ background: cor.fundo, color: cor.tinta }}>
                      <Icone className="h-3.5 w-3.5" aria-hidden />
                    </span>
                    {ROTULO_TIPO_CAMPO[t]}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-rotulo text-tinta-suave">
              {armado ? `Clique no documento para colocar “${ROTULO_TIPO_CAMPO[armado]}”. Esc cancela.` : "Arraste um campo, ou clique nele e depois no documento."}
            </p>
          </aside>

          {/* Documento */}
          <div className={`min-w-0 rounded-2xl bg-recuo p-3 sm:p-6 ${armado ? "cursor-crosshair" : ""}`}>
            <DocumentoPdf
              url={urlPdf}
              larguraMaxima={820}
              aoClicarPagina={(pagina, x, y) => {
                if (armado) {
                  colocar(armado, pagina, x, y);
                } else setSelecionado(null);
              }}
              aoSoltarNaPagina={(pagina, e, x, y) => {
                const t = e.dataTransfer.getData("text/campo") as TipoCampo;
                if (TIPOS.includes(t)) colocar(t, pagina, x, y);
              }}
              sobreposicao={(pagina) =>
                campos
                  .filter((c) => c.pagina === pagina)
                  .map((c) => (
                    <CampoNoPapel
                      key={c.chave}
                      c={c}
                      dest={dests.find((d) => d.chave === c.destinatario)}
                      selecionado={selecionado === c.chave}
                      aoSelecionar={() => {
                        if (selecionado !== c.chave) lembrar();
                        setSelecionado(c.chave);
                      }}
                      aoMudar={(p) => mudarCampo(c.chave, p)}
                    />
                  ))
              }
            />
          </div>

          {/* Propriedades */}
          <aside className="lg:sticky lg:top-36 lg:h-fit">
            {campoSel ? (
              <div className="rounded-2xl border border-fio bg-superficie p-4 shadow-cartao">
                <div className="flex items-center justify-between">
                  <h2 className="text-corpo font-semibold">{ROTULO_TIPO_CAMPO[campoSel.tipo]}</h2>
                  <button type="button" aria-label="Fechar" onClick={() => setSelecionado(null)} className="foco rounded p-1 text-tinta-fraca hover:bg-recuo">
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                <div className="mt-3 flex flex-col gap-3">
                  <Campo rotulo="Destinatário">
                    {(p) => (
                      <Selecao {...p} value={campoSel.destinatario} onChange={(e) => mudarCampo(campoSel.chave, { destinatario: e.target.value })}>
                        {participantes.map((d) => (
                          <option key={d.chave} value={d.chave}>{d.nome}</option>
                        ))}
                      </Selecao>
                    )}
                  </Campo>
                  {(campoSel.tipo === "texto" || campoSel.tipo === "caixa") && (
                    <Campo rotulo="Rótulo" dica="O que a pessoa deve preencher/marcar.">
                      {(p) => <Entrada {...p} value={campoSel.rotulo || ""} maxLength={80} placeholder={campoSel.tipo === "texto" ? "Ex.: CPF" : "Ex.: Li e concordo"} onChange={(e) => mudarCampo(campoSel.chave, { rotulo: e.target.value })} />}
                    </Campo>
                  )}
                  {campoSel.tipo !== "data" && campoSel.tipo !== "nome" && campoSel.tipo !== "email" && (
                    <label className="flex items-center gap-2 text-corpo">
                      <input type="checkbox" className="h-4 w-4 accent-[var(--cor-acento)]" checked={campoSel.obrigatorio} onChange={(e) => mudarCampo(campoSel.chave, { obrigatorio: e.target.checked })} />
                      Obrigatório
                    </label>
                  )}
                  <p className="text-rotulo text-tinta-suave">
                    {campoSel.tipo === "data" || campoSel.tipo === "nome" || campoSel.tipo === "email"
                      ? "Preenchido automaticamente no momento da assinatura."
                      : "Arraste para mover; puxe o canto para redimensionar."}
                  </p>
                  <div className="flex gap-2">
                    <Botao tamanho="sm" icone={Copy} onClick={() => duplicarCampo(campoSel)}>Duplicar</Botao>
                    <Botao tamanho="sm" variante="perigo" icone={Trash2} onClick={() => removerCampo(campoSel.chave)}>Remover</Botao>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-fio bg-superficie p-4 shadow-cartao">
                <h2 className="text-corpo font-semibold">Resumo</h2>
                <ul className="mt-3 flex flex-col gap-2">
                  {participantes.map((d) => (
                    <li key={d.chave} className="flex items-center gap-2">
                      <Avatar nome={d.nome} cor={d.cor} tamanho="sm" />
                      <span className="min-w-0 flex-1 truncate text-corpo">{d.nome}</span>
                      <span className="text-rotulo text-tinta-suave tabular">{contagemPorDest.get(d.chave) || 0} campo(s)</span>
                    </li>
                  ))}
                </ul>
                {historico.length > 0 && (
                  <button type="button" onClick={desfazer} className="foco mt-4 text-rotulo font-medium text-acento hover:underline">
                    Desfazer última alteração
                  </button>
                )}
                <p className="mt-4 rounded-lg bg-info-fraco p-3 text-rotulo text-info">
                  Quem não tiver campo de assinatura assina na <strong>folha de assinaturas</strong> que vai ao final do PDF. Posicionar campos é opcional.
                </p>
              </div>
            )}
          </aside>
        </div>
      )}

      {passo === 3 && (
        <div className="mx-auto grid max-w-leitura gap-6 px-4 py-8 sm:px-6">
          <div>
            <h1 className="text-4xl font-light leading-tight tracking-tight">Revise e envie</h1>
            <p className="mt-1 text-corpo text-tinta-suave">Confira quem recebe, em que ordem, e a mensagem do e-mail.</p>
          </div>
          <div className="rounded-2xl border border-fio bg-superficie p-6 shadow-cartao">
            <p className="text-rotulo font-semibold uppercase tracking-wide text-tinta-suave">Assunto</p>
            <p className="mt-1 text-corpo-lg font-semibold">{titulo}</p>
            {mensagem && <p className="mt-3 whitespace-pre-line border-l-2 border-acento pl-3 text-corpo text-tinta-suave">{mensagem}</p>}
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-rotulo text-tinta-suave">
              <span>{documento.arquivo_nome} · {documento.paginas} pág.</span>
              <span>{sequencial ? "Ordem sequencial" : "Todos ao mesmo tempo"}</span>
              <span>{expira ? `Expira em ${new Date(`${expira}T12:00:00`).toLocaleDateString("pt-BR")}` : "Sem data de expiração"}</span>
              <span>{lembrete ? `Lembrete a cada ${lembrete} dia(s)` : "Sem lembrete automático"}</span>
            </div>
          </div>

          <div className="rounded-2xl border border-fio bg-superficie p-6 shadow-cartao">
            <h2 className="text-corpo-lg font-semibold">Fluxo de assinatura</h2>
            <ol className="mt-4 flex flex-col">
              {ordenados.map((d, i) => {
                const n = contagemPorDest.get(d.chave) || 0;
                return (
                  <li key={d.chave} className="relative flex gap-4 pb-5 last:pb-0">
                    {i < ordenados.length - 1 && <span className="absolute left-[18px] top-10 h-[calc(100%-2.5rem)] w-px bg-fio-forte" aria-hidden />}
                    <Avatar nome={d.nome} cor={d.cor} />
                    <div className="min-w-0 flex-1">
                      <p className="text-corpo font-semibold">
                        {sequencial && d.papel !== "copia" && <span className="mr-2 text-tinta-fraca tabular">{d.ordem}.</span>}
                        {d.nome} <span className="font-normal text-tinta-suave">· {d.email}</span>
                      </p>
                      <p className="text-rotulo text-tinta-suave">
                        {ROTULO_PAPEL_DESTINATARIO[d.papel]}
                        {d.papel !== "copia" && (n ? ` · ${n} campo(s) posicionado(s)` : " · assina na folha de assinaturas")}
                        {(d.tem_codigo || d.codigo_acesso) && " · com código de acesso"}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="flex justify-end gap-2">
            <Botao onClick={() => irPara(2)} icone={ArrowLeft}>Voltar aos campos</Botao>
            <Botao variante="primario" tamanho="lg" icone={enviando ? Loader2 : Send} carregando={enviando} onClick={enviar}>
              Enviar para assinatura
            </Botao>
          </div>
        </div>
      )}
    </div>
  );
}
