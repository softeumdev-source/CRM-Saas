"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  CheckCircle2,
  ChevronDown,
  Download,
  KeyRound,
  Loader2,
  Lock,
  MoreVertical,
  PenLine,
  ShieldCheck,
  XCircle,
  Clock,
  Ban,
  Hourglass,
  Check,
} from "lucide-react";
import type { EnvelopePublico } from "@/lib/types";
import { ROTULO_TIPO_CAMPO, corDoDestinatario, type TipoCampo } from "@/lib/types";
import { DocumentoPdf } from "@/components/pdf/DocumentoPdf";
import { Logo } from "@/components/app/Cabecalho";
import { AdotarAssinatura, type AssinaturaAdotada } from "@/components/assinar/AdotarAssinatura";
import { Avatar, SeloDoDestinatario } from "@/components/documentos/Status";
import { Alerta, AreaTexto, Botao, Campo, Entrada, Modal } from "@/components/ui";

type Campo = EnvelopePublico["campos"][number];

function hoje() {
  return new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function Tela({ icone: Icone, tom = "acento", titulo, children }: { icone: React.ComponentType<{ className?: string }>; tom?: "acento" | "ok" | "risco" | "alerta"; titulo: string; children?: React.ReactNode }) {
  const cor = { acento: "bg-acento-fraco text-acento", ok: "bg-ok-fraco text-ok", risco: "bg-risco-fraco text-risco", alerta: "bg-alerta-fraco text-alerta" }[tom];
  return (
    <div className="surge mx-auto mt-10 max-w-lg rounded-2xl border border-fio bg-superficie p-8 text-center shadow-cartao">
      <span className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${cor}`}>
        <Icone className="h-7 w-7" aria-hidden />
      </span>
      <h1 className="mt-4 text-3xl font-light tracking-tight">{titulo}</h1>
      <div className="mt-2 text-corpo text-tinta-suave">{children}</div>
    </div>
  );
}

export function AssinarDocumento({ token }: { token: string }) {
  const [dados, setDados] = useState<EnvelopePublico | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [codigo, setCodigo] = useState("");
  const [codigoUsado, setCodigoUsado] = useState("");
  const [consentiu, setConsentiu] = useState(false);
  const [aceite, setAceite] = useState(false);
  const [adotada, setAdotada] = useState<AssinaturaAdotada | null>(null);
  const [carimbados, setCarimbados] = useState<Set<string>>(new Set());
  const [folhaAssinada, setFolhaAssinada] = useState(false);
  const [valores, setValores] = useState<Record<string, string | boolean>>({});
  const [adotarPara, setAdotarPara] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ concluido: boolean } | null>(null);
  const [recusar, setRecusar] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [recusado, setRecusado] = useState(false);
  const [menu, setMenu] = useState(false);

  const carregar = useCallback(
    async (cod: string) => {
      setCarregando(true);
      try {
        const r = await fetch(`/api/assinar/${token}`, { headers: cod ? { "x-codigo": cod } : {}, cache: "no-store" });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Link inválido.");
        setDados(j);
        setErro(null);
        if (cod && j.precisaCodigo) setErro("Código incorreto. Confira com quem enviou o documento.");
        if (!j.precisaCodigo) setCodigoUsado(cod);
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Falha ao carregar.");
      } finally {
        setCarregando(false);
      }
    },
    [token],
  );

  useEffect(() => {
    // Carga inicial; os setState acontecem depois do fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar("");
  }, [carregar]);

  const meus = useMemo(() => (dados ? dados.campos.filter((c) => c.destinatario_id === dados.eu.id) : []), [dados]);
  const precisaAssinarNaFolha = !!dados && dados.eu.papel === "assinar" && !meus.some((c) => c.tipo === "assinatura");

  const pendentes = useMemo(() => {
    const lista: string[] = [];
    for (const c of [...meus].sort((a, b) => a.pagina - b.pagina || a.y - b.y || a.x - b.x)) {
      if ((c.tipo === "assinatura" || (c.tipo === "rubrica" && c.obrigatorio)) && !carimbados.has(c.id)) lista.push(c.id);
      else if (c.tipo === "texto" && c.obrigatorio && !String(valores[c.id] || "").trim()) lista.push(c.id);
      else if (c.tipo === "caixa" && c.obrigatorio && valores[c.id] !== true) lista.push(c.id);
    }
    if (precisaAssinarNaFolha && !folhaAssinada) lista.push("folha");
    return lista;
  }, [meus, carimbados, valores, precisaAssinarNaFolha, folhaAssinada]);

  const irParaProximo = () => {
    const alvo = pendentes[0];
    if (!alvo) return;
    const el = document.getElementById(`campo-${alvo}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => (el?.querySelector("input,button") as HTMLElement | null)?.focus({ preventScroll: true }), 400);
  };

  const carimbar = (campoId: string) => {
    if (campoId === "folha") setFolhaAssinada(true);
    else setCarimbados((s) => new Set(s).add(campoId));
  };

  const clicarAssinatura = (campoId: string) => {
    if (!consentiu) return;
    if (carimbados.has(campoId)) {
      setCarimbados((s) => {
        const n = new Set(s);
        n.delete(campoId);
        return n;
      });
      return;
    }
    if (adotada) carimbar(campoId);
    else setAdotarPara(campoId);
  };

  const concluir = async () => {
    if (!dados) return;
    setEnviando(true);
    setErroEnvio(null);
    try {
      const r = await fetch(`/api/assinar/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigo: codigoUsado,
          assinatura_imagem: adotada?.assinatura,
          rubrica_imagem: adotada?.rubrica,
          assinatura_tipo: adotada?.tipo,
          valores,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Falha ao concluir.");
      setFeito({ concluido: !!j.concluido });
      window.scrollTo({ top: 0 });
    } catch (e) {
      setErroEnvio(e instanceof Error ? e.message : "Falha.");
    } finally {
      setEnviando(false);
    }
  };

  const urlPdf = (assinado = false, baixar = false) =>
    `/api/assinar/${token}/pdf?${assinado ? "tipo=assinado&" : ""}${baixar ? "baixar=1&" : ""}${codigoUsado ? `c=${encodeURIComponent(codigoUsado)}` : ""}`;

  /* ----------------------------------------------------------------------- */

  const cabecalho = (acoes?: React.ReactNode) => (
    <header className="brilho-suave sticky top-0 z-40 bg-noite text-white">
      <div className="mx-auto flex h-16 max-w-pagina items-center gap-4 px-4 sm:px-6">
        <Logo claro />
        {dados && !dados.precisaCodigo && (
          <p className="hidden min-w-0 flex-1 truncate text-corpo text-noite-tinta md:block">
            {dados.documento.titulo}
          </p>
        )}
        <div className="ml-auto flex items-center gap-2">{acoes}</div>
      </div>
    </header>
  );

  if (carregando && !dados) {
    return (
      <div className="min-h-screen bg-fundo">
        {cabecalho()}
        <div className="flex justify-center py-24"><Loader2 className="h-7 w-7 animate-spin text-acento" aria-label="Carregando" /></div>
      </div>
    );
  }

  if (!dados) {
    return (
      <div className="min-h-screen bg-fundo px-4">
        {cabecalho()}
        <Tela icone={XCircle} tom="risco" titulo="Link indisponível">{erro}</Tela>
      </div>
    );
  }

  const { documento, eu } = dados;

  if (dados.precisaCodigo) {
    return (
      <div className="min-h-screen bg-fundo px-4">
        {cabecalho()}
        <form
          className="surge mx-auto mt-10 max-w-md rounded-2xl border border-fio bg-superficie p-8 shadow-cartao"
          onSubmit={(e) => {
            e.preventDefault();
            carregar(codigo.trim());
          }}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-acento-fraco text-acento"><KeyRound className="h-6 w-6" aria-hidden /></span>
          <h1 className="mt-4 text-3xl font-light tracking-tight">Digite o código de acesso</h1>
          <p className="mt-1 text-corpo text-tinta-suave">
            {documento.remetente} ({documento.empresa}) protegeu este documento com um código. Ele foi combinado com você fora deste e-mail.
          </p>
          <Campo rotulo="Código de acesso" className="mt-5" erro={erro}>
            {(p) => <Entrada {...p} autoFocus value={codigo} onChange={(e) => setCodigo(e.target.value)} autoComplete="one-time-code" />}
          </Campo>
          <Botao type="submit" variante="primario" larguraTotal tamanho="lg" className="mt-4" carregando={carregando}>Validar</Botao>
        </form>
      </div>
    );
  }

  const baixar = (assinado: boolean, rotulo: string) => (
    <a href={urlPdf(assinado, true)} className="foco inline-flex items-center gap-2 rounded-xl bg-acento-solido px-5 py-3 text-corpo font-semibold text-acento-tinta hover:bg-acento-solido-hover">
      <Download className="h-4 w-4" aria-hidden /> {rotulo}
    </a>
  );

  const visualizacao = (
    <div className="mx-auto mt-8 max-w-pagina rounded-2xl bg-recuo p-3 sm:p-6">
      <DocumentoPdf url={documento.status === "concluido" ? urlPdf(true) : urlPdf()} larguraMaxima={860} />
    </div>
  );

  if (feito || recusado || eu.status === "assinado" || eu.status === "recusado" || documento.status !== "enviado" || eu.papel === "copia" || dados.foraDaVez) {
    let tela: React.ReactNode;
    if (recusado || eu.status === "recusado") {
      tela = <Tela icone={XCircle} tom="risco" titulo="Você recusou este documento">{documento.remetente} foi avisado do motivo.</Tela>;
    } else if (feito || eu.status === "assinado") {
      const concluido = feito?.concluido || documento.status === "concluido";
      tela = (
        <Tela icone={CheckCircle2} tom="ok" titulo={eu.papel === "aprovar" ? "Aprovação registrada!" : "Pronto, documento assinado!"}>
          <p>
            {concluido
              ? "Todos concluíram. A via assinada, com certificado, também foi enviada para o seu e-mail."
              : "Assim que todos assinarem, você recebe a via final por e-mail."}
          </p>
          <div className="mt-5 flex justify-center">{concluido ? baixar(true, "Baixar documento assinado") : null}</div>
        </Tela>
      );
    } else if (documento.status === "concluido") {
      tela = (
        <Tela icone={ShieldCheck} tom="ok" titulo="Documento concluído">
          <p>Todas as partes assinaram.</p>
          <div className="mt-5 flex justify-center">{baixar(true, "Baixar documento assinado")}</div>
        </Tela>
      );
    } else if (documento.status === "cancelado") {
      tela = <Tela icone={Ban} tom="alerta" titulo="Este envelope foi cancelado">{documento.remetente} cancelou o envio. Não é preciso assinar.</Tela>;
    } else if (documento.status === "expirado") {
      tela = <Tela icone={Hourglass} tom="alerta" titulo="O prazo para assinar terminou">Peça a {documento.remetente} um novo envio.</Tela>;
    } else if (documento.status === "recusado") {
      tela = <Tela icone={XCircle} tom="risco" titulo="Este envelope foi recusado">Uma das partes recusou assinar e o envelope foi encerrado.</Tela>;
    } else if (eu.papel === "copia") {
      tela = <Tela icone={CheckCircle2} titulo="Você recebeu uma cópia">Não é preciso assinar. Quando todos concluírem, você recebe a via final por e-mail.</Tela>;
    } else {
      tela = (
        <Tela icone={Clock} tom="alerta" titulo="Ainda não é a sua vez">
          <p>Este documento é assinado em ordem. Você recebe um e-mail assim que chegar a sua vez.</p>
          <ol className="mx-auto mt-5 flex max-w-xs flex-col gap-2 text-left">
            {dados.destinatarios.filter((d) => d.papel !== "copia").map((d) => (
              <li key={d.id} className="flex items-center gap-2">
                <Avatar nome={d.nome} cor={d.cor} tamanho="sm" />
                <span className="min-w-0 flex-1 truncate text-corpo text-tinta">{d.ordem}. {d.nome}</span>
                <SeloDoDestinatario status={d.status} papel={d.papel} />
              </li>
            ))}
          </ol>
        </Tela>
      );
    }
    return (
      <div className="min-h-screen bg-fundo px-4 pb-10">
        {cabecalho()}
        {tela}
        {(eu.papel === "copia" || documento.status === "concluido" || eu.status === "assinado" || feito) && !recusado && visualizacao}
      </div>
    );
  }

  /* ----------------------------- Assinando ----------------------------- */
  const cor = corDoDestinatario(eu.cor);
  const pronto = consentiu && pendentes.length === 0 && (eu.papel !== "assinar" || !!adotada);

  const camada = (pagina: number) =>
    dados.campos
      .filter((c) => c.pagina === pagina)
      .map((c) => {
        const meu = c.destinatario_id === eu.id;
        const estilo: React.CSSProperties = {
          left: `${c.x * 100}%`,
          top: `${c.y * 100}%`,
          width: `${c.largura * 100}%`,
          height: `${c.altura * 100}%`,
        };
        if (!meu) {
          const dono = dados.destinatarios.find((d) => d.id === c.destinatario_id);
          const ok = dono?.status === "assinado";
          return (
            <div key={c.id} className="pointer-events-none absolute flex items-center justify-center rounded-[3px] border border-dashed px-1" style={{ ...estilo, borderColor: ok ? "#047857" : "#b8b3cc", background: ok ? "rgba(4,120,87,0.08)" : "rgba(184,179,204,0.12)" }}>
              <span className="truncate text-[10px] font-medium" style={{ color: ok ? "#065f46" : "#6b6585" }}>
                {ok ? `✓ ${dono?.nome.split(" ")[0]}` : dono?.nome.split(" ")[0]}
              </span>
            </div>
          );
        }
        return campoMeu(c, estilo);
      });

  function campoMeu(c: Campo, estilo: React.CSSProperties) {
    const bloqueado = !consentiu;
    const fonteCq = `${Math.max(1.2, c.altura * 100 * 0.6)}cqh`;
    if (c.tipo === "assinatura" || c.tipo === "rubrica") {
      const img = c.tipo === "assinatura" ? adotada?.assinatura : adotada?.rubrica;
      const ok = carimbados.has(c.id) && img;
      return (
        <div key={c.id} id={`campo-${c.id}`} className="absolute" style={estilo}>
          <button
            type="button"
            disabled={bloqueado}
            onClick={() => clicarAssinatura(c.id)}
            aria-label={ok ? `${ROTULO_TIPO_CAMPO[c.tipo]} aplicada. Clique para remover.` : `${c.tipo === "assinatura" ? "Assinar" : "Rubricar"} aqui`}
            className="foco flex h-full w-full items-center justify-center rounded-[4px] transition-[background-color,box-shadow] duration-150 ease-out disabled:cursor-not-allowed"
            style={
              ok
                ? { background: "transparent", boxShadow: "inset 0 0 0 1px rgba(76,43,217,0.25)" }
                : { background: "#ffe17a", boxShadow: "inset 0 0 0 1.5px #d4a106" }
            }
          >
            {ok ? (
              // eslint-disable-next-line @next/next/no-img-element -- data URL da assinatura adotada
              <img src={img!} alt="" className="h-full w-full object-contain" />
            ) : (
              <span className="flex flex-col items-center leading-none text-[#4a3800]">
                <span className="font-semibold" style={{ fontSize: `min(${fonteCq}, 13px)` }}>{c.tipo === "assinatura" ? "Assinar" : "Rubrica"}</span>
                <ArrowDown className="h-3 w-3" aria-hidden />
              </span>
            )}
          </button>
        </div>
      );
    }
    if (c.tipo === "texto") {
      return (
        <div key={c.id} id={`campo-${c.id}`} className="absolute" style={estilo}>
          <input
            disabled={bloqueado}
            value={String(valores[c.id] ?? "")}
            onChange={(e) => setValores((v) => ({ ...v, [c.id]: e.target.value }))}
            placeholder={c.rotulo || "Texto"}
            aria-label={c.rotulo || "Campo de texto"}
            maxLength={500}
            className="foco h-full w-full rounded-[3px] px-1 text-[#0f1f6b] placeholder:text-[#8a6d00] disabled:cursor-not-allowed"
            style={{ fontSize: fonteCq, background: valores[c.id] ? "rgba(255,225,122,0.25)" : "#fff2bd", boxShadow: `inset 0 0 0 1px ${c.obrigatorio && !valores[c.id] ? "#d4a106" : cor.borda}` }}
          />
        </div>
      );
    }
    if (c.tipo === "caixa") {
      const marcado = valores[c.id] === true;
      return (
        <div key={c.id} id={`campo-${c.id}`} className="absolute" style={estilo}>
          <button
            type="button"
            role="checkbox"
            aria-checked={marcado}
            aria-label={c.rotulo || "Caixa de seleção"}
            title={c.rotulo || undefined}
            disabled={bloqueado}
            onClick={() => setValores((v) => ({ ...v, [c.id]: !marcado }))}
            className="foco flex h-full w-full items-center justify-center rounded-[2px] disabled:cursor-not-allowed"
            style={{ background: marcado ? "#ffffff" : "#fff2bd", boxShadow: `inset 0 0 0 1.5px ${marcado ? "#0f1f6b" : "#d4a106"}` }}
          >
            {marcado && <Check className="h-[80%] w-[80%] text-[#0f1f6b]" aria-hidden />}
          </button>
        </div>
      );
    }
    const texto = c.tipo === "data" ? hoje() : c.tipo === "nome" ? eu.nome : eu.email;
    return (
      <div key={c.id} id={`campo-${c.id}`} className="absolute flex items-center overflow-hidden rounded-[2px] px-0.5" style={{ ...estilo, background: "rgba(255,225,122,0.22)" }} title={`${ROTULO_TIPO_CAMPO[c.tipo as TipoCampo]} (automático)`}>
        <span className="truncate text-[#0f1f6b]" style={{ fontSize: fonteCq }}>{texto}</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-fundo pb-24">
      {cabecalho(
        <>
          <button
            type="button"
            onClick={concluir}
            disabled={!pronto || enviando}
            className="foco hidden items-center gap-2 rounded-full bg-destaque px-5 py-2.5 text-corpo font-semibold text-destaque-tinta transition-[background-color,opacity] lg:inline-flex duration-150 ease-out hover:bg-destaque-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {eu.papel === "aprovar" ? "Aprovar" : "Concluir"}
          </button>
          <div className="relative">
            <button type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu} className="foco inline-flex items-center gap-1 rounded-lg border border-white/20 px-3 py-2.5 text-corpo font-medium text-white hover:bg-white/10">
              <span className="hidden sm:inline">Outras ações</span>
              <MoreVertical className="h-4 w-4 sm:hidden" aria-hidden />
              <ChevronDown className="hidden h-4 w-4 sm:block" aria-hidden />
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 top-12 w-56 rounded-xl border border-fio bg-superficie p-1.5 text-tinta shadow-flutuante">
                <a role="menuitem" href={urlPdf(false, true)} className="foco flex items-center gap-2 rounded-lg px-3 py-2 text-corpo hover:bg-recuo">
                  <Download className="h-4 w-4 text-tinta-suave" aria-hidden /> Baixar PDF
                </a>
                <button role="menuitem" type="button" onClick={() => { setMenu(false); setRecusar(true); }} className="foco flex w-full items-center gap-2 rounded-lg px-3 py-2 text-corpo text-risco hover:bg-risco-fraco">
                  <XCircle className="h-4 w-4" aria-hidden /> Recusar assinar
                </button>
              </div>
            )}
          </div>
        </>,
      )}

      {/* Consentimento, como no DocuSign: nada é clicável antes. */}
      {!consentiu ? (
        <div className="border-b border-fio bg-superficie">
          <div className="mx-auto flex max-w-pagina flex-wrap items-center gap-4 px-4 py-4 sm:px-6">
            <div className="min-w-0 flex-1">
              <p className="text-corpo font-semibold">
                {documento.remetente} ({documento.empresa}) enviou este documento para você {eu.papel === "aprovar" ? "aprovar" : "assinar"}.
              </p>
              <label className="mt-2 flex cursor-pointer items-start gap-2 text-corpo text-tinta-suave">
                <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--cor-acento)]" />
                <span>
                  Li e concordo em usar <strong className="text-tinta">registros e assinaturas eletrônicos</strong> para este documento,
                  com a mesma validade de uma assinatura à mão (MP 2.200-2/2001 e Lei 14.063/2020).
                </span>
              </label>
            </div>
            <button
              type="button"
              disabled={!aceite}
              onClick={() => {
                setConsentiu(true);
                setTimeout(irParaProximo, 250);
              }}
              className="foco rounded-lg bg-acento-solido px-6 py-2.5 text-corpo font-semibold text-acento-tinta hover:bg-acento-solido-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              Continuar
            </button>
          </div>
        </div>
      ) : (
        <div className="border-b border-fio bg-superficie">
          <div className="mx-auto flex max-w-pagina flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
            <Avatar nome={eu.nome} cor={eu.cor} tamanho="sm" />
            <p className="min-w-0 flex-1 text-corpo text-tinta-suave">
              {pendentes.length
                ? <>Faltam <strong className="text-tinta">{pendentes.length}</strong> {pendentes.length === 1 ? "item" : "itens"}. Use <strong className="text-tinta">Próximo</strong> para ir direto a cada um.</>
                : <>Tudo preenchido. Clique em <strong className="text-tinta">{eu.papel === "aprovar" ? "Aprovar" : "Concluir"}</strong> para finalizar.</>}
            </p>
            <span className="flex items-center gap-1.5 text-rotulo text-tinta-fraca">
              <Lock className="h-3.5 w-3.5" aria-hidden /> Conexão segura · ID {documento.id.slice(0, 8).toUpperCase()}
            </span>
          </div>
        </div>
      )}

      {erroEnvio && (
        <div className="mx-auto mt-4 max-w-pagina px-4 sm:px-6">
          <Alerta tom="risco" urgente>{erroEnvio}</Alerta>
        </div>
      )}

      <div className="mx-auto mt-6 grid max-w-pagina gap-6 px-4 sm:px-6 lg:grid-cols-[1fr_300px]">
        <div className="relative min-w-0 rounded-2xl bg-recuo p-3 sm:p-6">
          {/* A etiqueta rosa "Próximo" que guia campo a campo. */}
          {consentiu && pendentes.length > 0 && (
            <button
              type="button"
              onClick={irParaProximo}
              className="foco seta-direita sticky top-24 z-20 -ml-3 mb-[-40px] flex h-10 items-center gap-1.5 bg-destaque pl-3 pr-5 text-corpo font-semibold text-destaque-tinta shadow-flutuante sm:-ml-6"
            >
              <PenLine className="h-4 w-4" aria-hidden /> Próximo
            </button>
          )}
          <DocumentoPdf url={urlPdf()} larguraMaxima={860} sobreposicao={camada} />
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:h-fit">
          {documento.mensagem && (
            <div className="rounded-2xl border border-fio bg-superficie p-4 shadow-cartao">
              <p className="text-rotulo font-semibold uppercase tracking-wide text-tinta-suave">Mensagem de {documento.remetente.split(" ")[0]}</p>
              <p className="mt-2 whitespace-pre-line text-corpo">{documento.mensagem}</p>
            </div>
          )}

          {precisaAssinarNaFolha && (
            <div id="campo-folha" className="rounded-2xl border-2 border-destaque bg-superficie p-4 shadow-cartao">
              <p className="text-corpo font-semibold">Sua assinatura</p>
              <p className="mt-1 text-rotulo text-tinta-suave">Vai na folha de assinaturas, ao final do documento.</p>
              {folhaAssinada && adotada ? (
                <button type="button" onClick={() => setFolhaAssinada(false)} className="foco mt-3 w-full rounded-xl border border-fio bg-white p-2" aria-label="Assinatura aplicada. Clique para remover.">
                  {/* eslint-disable-next-line @next/next/no-img-element -- data URL */}
                  <img src={adotada.assinatura} alt="" className="mx-auto h-12" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!consentiu}
                  onClick={() => (adotada ? setFolhaAssinada(true) : setAdotarPara("folha"))}
                  className="foco mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-destaque px-4 py-3 text-corpo font-semibold text-destaque-tinta hover:bg-destaque-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <PenLine className="h-4 w-4" aria-hidden /> Assinar
                </button>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-fio bg-superficie p-4 shadow-cartao">
            <p className="text-rotulo font-semibold uppercase tracking-wide text-tinta-suave">Quem participa</p>
            <ol className="mt-3 flex flex-col gap-2.5">
              {dados.destinatarios.filter((d) => d.papel !== "copia").map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  <Avatar nome={d.nome} cor={d.cor} tamanho="sm" />
                  <span className="min-w-0 flex-1 truncate text-corpo">{d.id === eu.id ? `${d.nome} (você)` : d.nome}</span>
                  <SeloDoDestinatario status={d.status} papel={d.papel} />
                </li>
              ))}
            </ol>
          </div>

          {adotada && (
            <div className="rounded-2xl border border-fio bg-superficie p-4 shadow-cartao">
              <p className="text-rotulo font-semibold uppercase tracking-wide text-tinta-suave">Assinatura adotada</p>
              <div className="mt-2 flex items-center gap-3 rounded-xl bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- data URL */}
                <img src={adotada.assinatura} alt="Sua assinatura" className="h-10 max-w-[70%] object-contain" />
                {/* eslint-disable-next-line @next/next/no-img-element -- data URL */}
                <img src={adotada.rubrica} alt="Sua rubrica" className="h-8" />
              </div>
              <button type="button" onClick={() => { setAdotada(null); setCarimbados(new Set()); setFolhaAssinada(false); }} className="foco mt-2 text-rotulo font-medium text-acento hover:underline">
                Trocar assinatura
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Barra fixa no celular */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-fio bg-superficie p-3 lg:hidden">
        {consentiu && pendentes.length > 0 ? (
          <button type="button" onClick={irParaProximo} className="foco w-full rounded-full bg-destaque py-3 text-corpo font-semibold text-destaque-tinta">
            Próximo campo ({pendentes.length})
          </button>
        ) : (
          <button type="button" onClick={concluir} disabled={!pronto || enviando} className="foco w-full rounded-full bg-destaque py-3 text-corpo font-semibold text-destaque-tinta disabled:opacity-50">
            {eu.papel === "aprovar" ? "Aprovar" : "Concluir"}
          </button>
        )}
      </div>

      <AdotarAssinatura
        aberto={adotarPara !== null}
        aoFechar={() => setAdotarPara(null)}
        nomeInicial={eu.nome}
        aoAdotar={(a) => {
          setAdotada(a);
          if (adotarPara) carimbar(adotarPara);
          setAdotarPara(null);
          setTimeout(irParaProximo, 300);
        }}
      />

      <Modal
        aberto={recusar}
        aoFechar={() => setRecusar(false)}
        titulo="Recusar assinar"
        rodape={
          <>
            <Botao variante="sutil" onClick={() => setRecusar(false)}>Voltar</Botao>
            <Botao variante="perigo" carregando={enviando} onClick={async () => {
              setEnviando(true);
              setErroEnvio(null);
              try {
                const r = await fetch(`/api/assinar/${token}/recusar`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ motivo, codigo: codigoUsado }),
                });
                const j = await r.json();
                if (!r.ok) throw new Error(j.error || "Falha.");
                setRecusar(false);
                setRecusado(true);
              } catch (e) {
                setErroEnvio(e instanceof Error ? e.message : "Falha.");
                setRecusar(false);
              } finally {
                setEnviando(false);
              }
            }}>Recusar</Botao>
          </>
        }
      >
        <p className="mb-3 text-corpo text-tinta-suave">
          Ao recusar, o envelope é encerrado para todos e {documento.remetente} é avisado. Conte o motivo:
        </p>
        <Campo rotulo="Motivo" obrigatorio>
          {(p) => <AreaTexto {...p} rows={4} value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
        </Campo>
      </Modal>
    </div>
  );
}
