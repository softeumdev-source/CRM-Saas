"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { CheckCircle2, Loader2, PenLine } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { CampoAssinatura } from "@/lib/types";

/**
 * O documento inteiro, página após página, com os campos de assinatura por
 * cima — como no DocuSign. Os campos de QUEM ESTÁ ASSINANDO são etiquetas
 * amarelas clicáveis ("Assinar"); os dos outros aparecem apagados, com o nome
 * e se já assinaram. Depois de adotada, a assinatura aparece dentro do campo.
 *
 * As cores dos campos são fixas (hex) de propósito: ficam por cima da página
 * do PDF, que é branca em qualquer tema.
 */
export type AssinaturaAdotada = { tipo: "digitada"; texto: string } | { tipo: "desenhada"; imagem: string };

export type OutroSignatario = { ordem: number; nome: string; assinou: boolean };

export type ControleDoDocumento = { irParaCampo: (id: string) => void };

type Pagina = { numero: number; largura: number; altura: number; url: string };

export const DocumentoComCampos = forwardRef<
  ControleDoDocumento,
  {
    pdfUrl: string;
    campos: CampoAssinatura[];
    minhaOrdem: number;
    outros: OutroSignatario[];
    preenchidos: Set<string>;
    assinatura: AssinaturaAdotada | null;
    aoClicarCampo: (campo: CampoAssinatura) => void;
    /** O pdf.js falhou: quem chama mostra o PDF nativo e o painel simples. */
    aoFalhar: () => void;
  }
>(function DocumentoComCampos({ pdfUrl, campos, minhaOrdem, outros, preenchidos, assinatura, aoClicarCampo, aoFalhar }, ref) {
  const [paginas, setPaginas] = useState<Pagina[] | null>(null);
  const refsDosCampos = useRef(new Map<string, HTMLButtonElement>());
  // "Começar" antes de o documento terminar de abrir: guarda o pedido e rola
  // assim que as páginas aparecem.
  const pendente = useRef<string | null>(null);

  const rolarAte = (id: string) => {
    const el = refsDosCampos.current.get(id);
    if (!el) {
      pendente.current = id;
      return;
    }
    pendente.current = null;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus({ preventScroll: true });
  };

  useImperativeHandle(ref, () => ({ irParaCampo: rolarAte }));

  useEffect(() => {
    if (paginas && pendente.current) {
      const id = pendente.current;
      requestAnimationFrame(() => rolarAte(id));
    }
  }, [paginas]);

  // Cada página vira uma imagem (PNG) uma vez: rolar o documento não redesenha
  // nada, e a página se ajusta à largura da tela sozinha.
  useEffect(() => {
    let cancelado = false;
    const prazo = setTimeout(() => !cancelado && aoFalhar(), 15000);
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const doc: PDFDocumentProxy = await pdfjs.getDocument({ url: pdfUrl, withCredentials: false }).promise;
        const lista: Pagina[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const pagina = await doc.getPage(n);
          const vp = pagina.getViewport({ scale: 1.6 });
          const canvas = document.createElement("canvas");
          canvas.width = vp.width;
          canvas.height = vp.height;
          await pagina.render({ canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
          lista.push({ numero: n, largura: vp.width, altura: vp.height, url: canvas.toDataURL("image/png") });
          if (cancelado) return;
        }
        clearTimeout(prazo);
        if (!cancelado) setPaginas(lista);
      } catch (e) {
        console.error("Falha ao abrir o PDF para assinatura", e);
        clearTimeout(prazo);
        if (!cancelado) aoFalhar();
      }
    })();
    return () => {
      cancelado = true;
      clearTimeout(prazo);
    };
  }, [pdfUrl, aoFalhar]);

  if (!paginas) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-24 text-corpo text-tinta-suave">
        <Loader2 className="h-6 w-6 animate-spin text-acento" aria-hidden />
        Abrindo o documento…
      </div>
    );
  }

  const nomeDe = (ordem: number) => outros.find((o) => o.ordem === ordem);

  return (
    <div className="space-y-4">
      {paginas.map((p) => {
        const doPagina = campos.filter((c) => c.pagina === p.numero && c.documento === "comercial");
        return (
          <div
            key={p.numero}
            className="relative mx-auto w-full max-w-[860px] overflow-hidden rounded-md bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12),0_8px_24px_rgba(0,0,0,0.08)]"
            style={{ aspectRatio: `${p.largura} / ${p.altura}` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- página do PDF já renderizada em memória */}
            <img src={p.url} alt={`Página ${p.numero}`} className="absolute inset-0 h-full w-full select-none" draggable={false} />
            {doPagina.map((campo) => {
              const estilo = {
                left: `${campo.x * 100}%`,
                top: `${campo.y * 100}%`,
                width: `${campo.largura * 100}%`,
                height: `${campo.altura * 100}%`,
              };
              if (campo.signatario_ordem !== minhaOrdem) {
                const outro = nomeDe(campo.signatario_ordem);
                return (
                  <div
                    key={campo.id}
                    style={{
                      ...estilo,
                      borderColor: outro?.assinou ? "#059669" : "#94a3b8",
                      background: outro?.assinou ? "rgba(5,150,105,0.06)" : "rgba(148,163,184,0.08)",
                    }}
                    className="pointer-events-none absolute flex items-center justify-center rounded border border-dashed"
                  >
                    <span className="truncate px-1 text-[11px] font-semibold" style={{ color: outro?.assinou ? "#059669" : "#64748b" }}>
                      {outro?.assinou ? "✓ Assinado" : "Aguardando assinatura"}
                    </span>
                  </div>
                );
              }
              const feito = preenchidos.has(campo.id) && assinatura;
              return (
                <button
                  key={campo.id}
                  type="button"
                  ref={(el) => {
                    if (el) refsDosCampos.current.set(campo.id, el);
                  }}
                  onClick={() => aoClicarCampo(campo)}
                  style={{
                    ...estilo,
                    borderColor: feito ? "#059669" : "#d97706",
                    background: feito ? "rgba(5,150,105,0.05)" : "#fde68a",
                  }}
                  className="foco absolute flex items-center justify-center rounded border-2 transition-[background-color,border-color] duration-150 ease-out"
                  aria-label={feito ? "Assinatura aplicada (clique para trocar)" : "Assinar aqui"}
                >
                  {feito && assinatura ? (
                    assinatura.tipo === "desenhada" ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a assinatura desenhada, em memória
                      <img src={assinatura.imagem} alt="Sua assinatura" className="h-full w-full object-contain p-1" />
                    ) : (
                      <span
                        className="truncate px-2 text-[clamp(14px,2.4vw,24px)] text-[#1e1b4b]"
                        style={{ fontFamily: "'Brush Script MT', 'Segoe Script', cursive" }}
                      >
                        {assinatura.texto}
                      </span>
                    )
                  ) : (
                    <span className="flex flex-col items-center leading-tight text-[#92400e]">
                      <PenLine className="h-4 w-4" aria-hidden />
                      <span className="text-[12px] font-bold uppercase tracking-wide">Assinar</span>
                    </span>
                  )}
                  {feito && (
                    <CheckCircle2 className="absolute -right-2 -top-2 h-4.5 w-4.5 rounded-full bg-white text-[#059669]" aria-hidden />
                  )}
                </button>
              );
            })}
            <span className="absolute bottom-1.5 right-2 rounded bg-black/40 px-1.5 text-[10px] text-white">
              {p.numero} / {paginas.length}
            </span>
          </div>
        );
      })}
    </div>
  );
});
