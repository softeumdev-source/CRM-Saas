"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Circle, Clock, FileText, Loader2, PenLine, ShieldCheck } from "lucide-react";
import { SignaturePad } from "@/components/SignaturePad";
import {
  DocumentoComCampos,
  type AssinaturaAdotada,
  type ControleDoDocumento,
} from "@/components/assinatura/DocumentoComCampos";
import type { CampoAssinatura, DocumentosAssinados, EnvelopePublico } from "@/lib/types";
import { mensagemDoErro } from "@/lib/erros";
import { Modal, Segmentado } from "@/components/ui";

/**
 * A tela de quem assina, no estilo DocuSign:
 *
 * 1. Uma barra no topo diz o que fazer e quanto falta ("1 de 2 campos").
 *    "Começar" e "Próximo" levam até o próximo campo amarelo.
 * 2. O documento inteiro, rolando, com os campos desta pessoa marcados em
 *    amarelo. Clicar no primeiro abre "Adotar assinatura" (digitada ou
 *    desenhada); os seguintes recebem a mesma assinatura com um clique.
 * 3. Com todos os campos assinados, "Concluir" pede o aceite e registra.
 *
 * Quem já assinou e quem falta fica sempre à vista na faixa de signatários.
 */

function formatarCnpj(cnpj: string): string {
  const d = (cnpj || "").replace(/\D/g, "");
  return d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : cnpj;
}

const PAPEL: Record<string, string> = { softeum: "Softeum", cliente: "Cliente" };

export default function AssinarPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [dados, setDados] = useState<EnvelopePublico | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [concluido, setConcluido] = useState(false);
  const [docsAssinados, setDocsAssinados] = useState<DocumentosAssinados | null>(null);

  const [assinatura, setAssinatura] = useState<AssinaturaAdotada | null>(null);
  const [preenchidos, setPreenchidos] = useState<Set<string>>(new Set());
  const [adotando, setAdotando] = useState<CampoAssinatura | null>(null);
  const [finalizando, setFinalizando] = useState(false);
  const [semVisualizador, setSemVisualizador] = useState(false);
  const documento = useRef<ControleDoDocumento>(null);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/assinar/${token}`, { cache: "no-store" })
      .then(async (resp) => {
        const corpo = await resp.json().catch(() => null);
        if (!vivo) return;
        setCarregando(false);
        if (!resp.ok || !corpo) {
          setErro(corpo?.error || "Link inválido ou expirado.");
          return;
        }
        const envelope = corpo as EnvelopePublico;
        setDados(envelope);
        if (envelope.signatario.status === "assinado") setConcluido(true);
        if (envelope.documentos_assinados) setDocsAssinados(envelope.documentos_assinados);
      })
      .catch((e) => {
        if (!vivo) return;
        setCarregando(false);
        setErro(mensagemDoErro(e, "Não foi possível carregar o documento."));
      });
    return () => {
      vivo = false;
    };
  }, [token]);

  const minhaOrdem = dados?.signatario.ordem ?? 2;
  const meusCampos = useMemo(
    () =>
      (dados?.envelope.campos_assinatura || [])
        .filter((c) => c.signatario_ordem === minhaOrdem && c.documento === "comercial")
        .sort((a, b) => a.pagina - b.pagina || a.y - b.y),
    [dados, minhaOrdem],
  );
  const signatarios = useMemo(
    () =>
      (dados?.outros_signatarios || []).map((s, i) => ({
        ordem: s.ordem ?? i + 1,
        nome: s.nome,
        papel: s.papel,
        assinou: s.status === "assinado",
        eu: (s.ordem ?? i + 1) === minhaOrdem,
      })),
    [dados, minhaOrdem],
  );
  const faltam = meusCampos.filter((c) => !preenchidos.has(c.id));
  // Sem campos (envelope antigo) ou sem visualizador: um só "Assinar".
  const modoSimples = meusCampos.length === 0 || semVisualizador;
  const tudoPronto = modoSimples ? !!assinatura : faltam.length === 0 && !!assinatura;

  const aoFalhar = useCallback(() => setSemVisualizador(true), []);

  function irParaProximo() {
    const proximo = faltam[0];
    if (proximo) documento.current?.irParaCampo(proximo.id);
  }

  function clicarCampo(campo: CampoAssinatura) {
    if (!assinatura) {
      setAdotando(campo);
      return;
    }
    // Já adotou: um clique aplica a mesma assinatura (e outro, se já
    // aplicada, deixa trocar a assinatura).
    if (preenchidos.has(campo.id)) {
      setAdotando(campo);
      return;
    }
    const novos = new Set(preenchidos).add(campo.id);
    setPreenchidos(novos);
    const proximo = meusCampos.find((c) => !novos.has(c.id));
    if (proximo) setTimeout(() => documento.current?.irParaCampo(proximo.id), 250);
  }

  if (carregando) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef1f5]">
        <Loader2 className="h-6 w-6 animate-spin text-acento" />
      </div>
    );
  }
  if (erro && !dados) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef1f5] p-4">
        <div className="max-w-md rounded-2xl border border-fio bg-superficie p-8 text-center shadow-cartao">
          <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-risco" />
          <p className="text-corpo font-semibold text-tinta">{erro}</p>
        </div>
      </div>
    );
  }
  if (!dados) return null;

  const ehContrato = dados.proposta.documento === "contrato";
  const nomeDoDocumento = ehContrato ? `Contrato ${dados.proposta.numero}` : `Proposta ${dados.proposta.numero}`;
  const pdfUrl = `/api/pdf-publico/${token}/comercial.pdf`;
  const pendentes = signatarios.filter((s) => !s.assinou && !s.eu);

  return (
    <div className="min-h-screen bg-[#eef1f5]">
      {/* ---------- barra de ação (o "Começar / Próximo / Concluir" do DocuSign) */}
      <header className="sticky top-0 z-30 bg-[#0f172a] text-white shadow-lg">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="hidden text-rotulo text-white/60 sm:block">Softeum · Assinatura eletrônica · {nomeDoDocumento}</p>
            <p className="text-rotulo font-semibold sm:truncate sm:text-corpo">
              {concluido
                ? "Você já assinou este documento."
                : modoSimples
                  ? "Revise o documento e assine abaixo."
                  : faltam.length === 0
                    ? "Tudo assinado. Clique em Concluir para registrar."
                    : preenchidos.size === 0
                      ? `Revise o documento e clique em "Assinar" ${meusCampos.length === 1 ? "no campo amarelo" : `nos ${meusCampos.length} campos amarelos`}.`
                      : `Falta${faltam.length === 1 ? "" : "m"} ${faltam.length} de ${meusCampos.length} campos.`}
            </p>
          </div>
          {!concluido && (
            <div className="flex items-center gap-2">
              {!modoSimples && faltam.length > 0 && (
                <button
                  type="button"
                  onClick={irParaProximo}
                  className="foco rounded-lg bg-[#facc15] px-3 py-2 text-rotulo font-bold sm:px-4 sm:text-corpo text-[#422006] hover:bg-[#fde047]"
                >
                  {preenchidos.size === 0 ? "Começar" : "Próximo campo"}
                </button>
              )}
              {modoSimples && !assinatura && (
                <button
                  type="button"
                  onClick={() => setAdotando({} as CampoAssinatura)}
                  className="foco rounded-lg bg-[#facc15] px-3 py-2 text-rotulo font-bold sm:px-4 sm:text-corpo text-[#422006] hover:bg-[#fde047]"
                >
                  Assinar
                </button>
              )}
              <button
                type="button"
                disabled={!tudoPronto}
                onClick={() => setFinalizando(true)}
                className="foco rounded-lg bg-acento-solido px-3 py-2 text-rotulo font-bold sm:px-4 sm:text-corpo text-white hover:bg-acento-solido-hover disabled:cursor-not-allowed disabled:opacity-40"
              >
                Concluir
              </button>
            </div>
          )}
        </div>
        {!concluido && !modoSimples && meusCampos.length > 0 && (
          <div className="h-1 bg-white/10">
            <div
              className="h-full bg-[#facc15] transition-[width] duration-300 ease-out"
              style={{ width: `${(preenchidos.size / meusCampos.length) * 100}%` }}
            />
          </div>
        )}
      </header>

      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        {/* ---------- o documento */}
        <main className="min-w-0">
          {concluido ? (
            <Concluido
              nome={dados.signatario.nome}
              documento={nomeDoDocumento}
              docs={docsAssinados}
              pendentes={pendentes.map((p) => p.nome)}
            />
          ) : semVisualizador || meusCampos.length === 0 ? (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-md bg-white shadow">
                <iframe src={pdfUrl} className="h-[75vh] w-full" title={nomeDoDocumento} />
              </div>
              {assinatura && (
                <p className="rounded-lg bg-ok-fraco px-3 py-2 text-corpo text-ok">
                  Assinatura adotada. Clique em <b>Concluir</b> no topo para registrar.
                </p>
              )}
            </div>
          ) : (
            <DocumentoComCampos
              ref={documento}
              pdfUrl={pdfUrl}
              campos={dados.envelope.campos_assinatura || []}
              minhaOrdem={minhaOrdem}
              outros={signatarios.filter((s) => !s.eu)}
              preenchidos={preenchidos}
              assinatura={assinatura}
              aoClicarCampo={clicarCampo}
              aoFalhar={aoFalhar}
            />
          )}
        </main>

        {/* ---------- quem assina e em que pé está */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <section className="rounded-xl border border-fio bg-superficie p-4 shadow-cartao">
            <p className="text-rotulo font-semibold uppercase tracking-wide text-tinta-fraca">Documento</p>
            <p className="mt-1 text-corpo font-semibold text-tinta">{dados.contato.empresa || dados.contato.nome}</p>
            <p className="text-rotulo text-tinta-suave">
              {nomeDoDocumento}
              {dados.contato.cnpj ? ` · CNPJ ${formatarCnpj(dados.contato.cnpj)}` : ""}
            </p>
            <a
              href={pdfUrl}
              target="_blank"
              rel="noreferrer"
              className="foco mt-2 inline-flex items-center gap-1 text-rotulo font-semibold text-acento hover:underline"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden /> Abrir o PDF
            </a>
          </section>

          <section className="rounded-xl border border-fio bg-superficie p-4 shadow-cartao">
            <p className="mb-2 text-rotulo font-semibold uppercase tracking-wide text-tinta-fraca">Signatários</p>
            <ol className="space-y-2.5">
              {signatarios.map((s) => {
                const assinado = s.assinou || (s.eu && concluido);
                return (
                  <li key={s.ordem} className="flex items-start gap-2.5">
                    {assinado ? (
                      <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-ok" aria-hidden />
                    ) : s.eu ? (
                      <PenLine className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#d97706]" aria-hidden />
                    ) : (
                      <Circle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-tinta-fraca" aria-hidden />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-corpo font-medium text-tinta">
                        {s.nome}
                        {s.eu && <span className="text-tinta-suave"> (você)</span>}
                      </p>
                      <p className={`text-rotulo ${assinado ? "text-ok" : s.eu ? "text-[#b45309]" : "text-tinta-suave"}`}>
                        {PAPEL[s.papel] ?? "Signatário"} ·{" "}
                        {assinado ? "Assinado" : s.eu ? "Sua vez de assinar" : "Aguardando"}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <p className="flex items-start gap-2 px-1 text-rotulo text-tinta-fraca">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            Assinatura eletrônica com registro de data, hora, IP e certificado de conclusão (MP 2.200-2/2001, art. 10, §2º).
          </p>
        </aside>
      </div>

      {adotando && (
        <AdotarAssinatura
          nomeInicial={dados.signatario.nome}
          atual={assinatura}
          aoFechar={() => setAdotando(null)}
          aoAdotar={(a) => {
            setAssinatura(a);
            const campo = adotando;
            setAdotando(null);
            if (!campo?.id) return;
            const novos = new Set(preenchidos).add(campo.id);
            setPreenchidos(novos);
            const proximo = meusCampos.find((c) => !novos.has(c.id));
            if (proximo) setTimeout(() => documento.current?.irParaCampo(proximo.id), 250);
          }}
        />
      )}

      {finalizando && assinatura && (
        <Finalizar
          token={token}
          ehContrato={ehContrato}
          assinatura={assinatura}
          aoFechar={() => setFinalizando(false)}
          aoConcluir={(docs) => {
            setFinalizando(false);
            if (docs) setDocsAssinados(docs);
            setConcluido(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </div>
  );
}

/** "Adotar assinatura", como no DocuSign: digitar (com prévia) ou desenhar. */
function AdotarAssinatura({
  nomeInicial,
  atual,
  aoFechar,
  aoAdotar,
}: {
  nomeInicial: string;
  atual: AssinaturaAdotada | null;
  aoFechar: () => void;
  aoAdotar: (a: AssinaturaAdotada) => void;
}) {
  const [modo, setModo] = useState<"digitada" | "desenhada">(atual?.tipo ?? "digitada");
  const [nome, setNome] = useState(atual?.tipo === "digitada" ? atual.texto : nomeInicial);
  const [desenho, setDesenho] = useState<string | null>(null);
  const pronta = modo === "digitada" ? nome.trim().length >= 3 : !!desenho;

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Adotar sua assinatura"
      rodape={
        <>
          <button type="button" onClick={aoFechar} className="foco rounded-xl px-4 py-2.5 text-rotulo font-semibold text-tinta-suave hover:bg-recuo">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!pronta}
            onClick={() =>
              aoAdotar(modo === "digitada" ? { tipo: "digitada", texto: nome.trim() } : { tipo: "desenhada", imagem: desenho! })
            }
            className="foco rounded-xl bg-acento-solido px-5 py-2.5 text-rotulo font-semibold text-white hover:bg-acento-solido-hover disabled:opacity-40"
          >
            Adotar e assinar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Segmentado
          rotulo="Como assinar"
          valor={modo}
          aoTrocar={setModo}
          className="w-fit"
          itens={[
            { chave: "digitada", rotulo: "Digitar" },
            { chave: "desenhada", rotulo: "Desenhar" },
          ]}
        />
        {modo === "digitada" ? (
          <>
            <div>
              <label htmlFor="adotar-nome" className="mb-1 block text-rotulo font-medium text-tinta-suave">
                Nome completo
              </label>
              <input
                id="adotar-nome"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="foco w-full rounded-xl border border-fio bg-recuo px-3 py-2.5 text-corpo text-tinta"
              />
            </div>
            <div className="rounded-xl border border-dashed border-fio-forte bg-white px-4 py-5">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#94a3b8]">Prévia</p>
              <p
                className="truncate border-b border-[#94a3b8] pb-1 text-[32px] text-[#1e1b4b]"
                style={{ fontFamily: "'Brush Script MT', 'Segoe Script', cursive" }}
              >
                {nome.trim() || " "}
              </p>
            </div>
          </>
        ) : (
          <SignaturePad onChange={setDesenho} />
        )}
        <p className="text-rotulo text-tinta-fraca">
          Esta assinatura será aplicada em todos os campos marcados para você neste documento.
        </p>
      </div>
    </Modal>
  );
}

/** O último passo: aceite dos termos e registro. */
function Finalizar({
  token,
  ehContrato,
  assinatura,
  aoFechar,
  aoConcluir,
}: {
  token: string;
  ehContrato: boolean;
  assinatura: AssinaturaAdotada;
  aoFechar: () => void;
  aoConcluir: (docs: DocumentosAssinados | null) => void;
}) {
  const [aceite, setAceite] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function concluir() {
    setEnviando(true);
    setErro(null);
    try {
      const resp = await fetch(`/api/assinar/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: assinatura.tipo,
          dados: assinatura.tipo === "digitada" ? assinatura.texto : assinatura.imagem,
        }),
      });
      const corpo = await resp.json().catch(() => null);
      if (!resp.ok) {
        setErro(corpo?.error || "Não foi possível registrar a assinatura.");
        setEnviando(false);
        return;
      }
      aoConcluir(corpo?.documentos_assinados ?? null);
    } catch {
      setErro("Sem conexão. Verifique a internet e tente de novo.");
      setEnviando(false);
    }
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Concluir assinatura"
      rodape={
        <>
          <button type="button" onClick={aoFechar} className="foco rounded-xl px-4 py-2.5 text-rotulo font-semibold text-tinta-suave hover:bg-recuo">
            Voltar ao documento
          </button>
          <button
            type="button"
            disabled={!aceite || enviando}
            onClick={() => void concluir()}
            className="foco inline-flex items-center gap-2 rounded-xl bg-acento-solido px-5 py-2.5 text-rotulo font-semibold text-white hover:bg-acento-solido-hover disabled:opacity-40"
          >
            {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Concluir e assinar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <label htmlFor="assinar-aceite" className="flex items-start gap-2.5 text-corpo text-tinta-suave">
          <input id="assinar-aceite" type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="foco mt-1" />
          <span>
            Li e concordo com os termos {ehContrato ? "do contrato" : "da proposta"} e reconheço esta assinatura eletrônica
            como válida, nos termos do art. 10, §2º da MP nº 2.200-2/2001.
          </span>
        </label>
        {erro && <p className="rounded-lg bg-risco-fraco px-3 py-2 text-rotulo font-medium text-risco">{erro}</p>}
      </div>
    </Modal>
  );
}

function Concluido({
  nome,
  documento,
  docs,
  pendentes,
}: {
  nome: string;
  documento: string;
  docs: DocumentosAssinados | null;
  pendentes: string[];
}) {
  return (
    <div className="rounded-2xl border border-ok/40 bg-superficie p-10 text-center shadow-cartao">
      <CheckCircle2 className="mx-auto mb-4 h-14 w-14 text-ok" />
      <h1 className="text-titulo font-semibold text-tinta">Assinatura registrada</h1>
      <p className="mt-2 text-corpo text-tinta-suave">Obrigado, {nome.split(" ")[0]}. Sua assinatura no {documento} foi registrada.</p>
      {docs ? (
        <div className="mt-6 border-t border-fio pt-6">
          <p className="mb-3 text-rotulo font-semibold uppercase text-tinta-fraca">Assinado por todos</p>
          <a
            href={docs.comercial}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-acento-solido px-5 py-2.5 text-corpo font-semibold text-white hover:bg-acento-solido-hover"
          >
            <FileText className="h-4 w-4" /> Baixar o documento assinado
          </a>
        </div>
      ) : (
        <p className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full bg-alerta-fraco px-4 py-2 text-rotulo font-medium text-alerta">
          <Clock className="h-4 w-4" aria-hidden />
          {pendentes.length > 0
            ? `Aguardando ${pendentes.join(", ")}. Você recebe o documento final por e-mail.`
            : "Você recebe o documento final por e-mail assim que todos assinarem."}
        </p>
      )}
    </div>
  );
}
