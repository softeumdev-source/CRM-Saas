"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Loader2, FileWarning } from "lucide-react";

async function abrirPdf(url: string, cabecalhos?: Record<string, string>): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs.getDocument({ url, httpHeaders: cabecalhos, withCredentials: true }).promise;
}

/** Uma página: o canvas só é desenhado quando chega perto da tela. */
function Pagina({
  pdf,
  numero,
  largura,
  sobreposicao,
  aoClicar,
  aoSoltar,
}: {
  pdf: PDFDocumentProxy;
  numero: number;
  largura: number;
  sobreposicao?: React.ReactNode;
  aoClicar?: (x: number, y: number) => void;
  aoSoltar?: (e: React.DragEvent<HTMLDivElement>, x: number, y: number) => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [proporcao, setProporcao] = useState(1.414);
  const [visivel, setVisivel] = useState(numero <= 2);

  useEffect(() => {
    let vivo = true;
    pdf.getPage(numero).then((p) => {
      const v = p.getViewport({ scale: 1 });
      if (vivo) setProporcao(v.height / v.width);
    });
    return () => {
      vivo = false;
    };
  }, [pdf, numero]);

  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const obs = new IntersectionObserver((e) => e[0].isIntersecting && setVisivel(true), { rootMargin: "800px 0px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!visivel || !largura) return;
    let tarefa: { cancel: () => void; promise: Promise<void> } | null = null;
    let vivo = true;
    (async () => {
      const p = await pdf.getPage(numero);
      if (!vivo || !canvas.current) return;
      const base = p.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = p.getViewport({ scale: (largura / base.width) * dpr });
      const c = canvas.current;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      tarefa = p.render({ canvasContext: c.getContext("2d")!, viewport: vp });
      await tarefa.promise.catch(() => undefined);
    })();
    return () => {
      vivo = false;
      tarefa?.cancel();
    };
  }, [pdf, numero, largura, visivel]);

  const fracao = (clientX: number, clientY: number) => {
    const r = caixa.current!.getBoundingClientRect();
    return [(clientX - r.left) / r.width, (clientY - r.top) / r.height] as const;
  };

  return (
    <div
      ref={caixa}
      data-pagina={numero}
      className="papel relative mx-auto select-none [container-type:size]"
      style={{ width: largura, height: largura * proporcao }}
      onClick={aoClicar ? (e) => {
        if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.fundo) return;
        const [x, y] = fracao(e.clientX, e.clientY);
        aoClicar(x, y);
      } : undefined}
      onDragOver={aoSoltar ? (e) => e.preventDefault() : undefined}
      onDrop={aoSoltar ? (e) => {
        e.preventDefault();
        const [x, y] = fracao(e.clientX, e.clientY);
        aoSoltar(e, x, y);
      } : undefined}
    >
      <canvas ref={canvas} data-fundo="1" className="absolute inset-0 h-full w-full" />
      {sobreposicao}
    </div>
  );
}

/**
 * O PDF inteiro, uma página embaixo da outra (como no DocuSign). Cada página
 * aceita uma camada por cima (`sobreposicao`) posicionada em frações.
 */
export function DocumentoPdf({
  url,
  cabecalhos,
  larguraMaxima = 860,
  sobreposicao,
  aoClicarPagina,
  aoSoltarNaPagina,
  aoCarregar,
  rotuloPagina = true,
}: {
  url: string;
  cabecalhos?: Record<string, string>;
  larguraMaxima?: number;
  sobreposicao?: (pagina: number) => React.ReactNode;
  aoClicarPagina?: (pagina: number, x: number, y: number) => void;
  aoSoltarNaPagina?: (pagina: number, e: React.DragEvent<HTMLDivElement>, x: number, y: number) => void;
  aoCarregar?: (paginas: number) => void;
  rotuloPagina?: boolean;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [largura, setLargura] = useState(0);
  const area = useRef<HTMLDivElement>(null);
  const chaveCabecalhos = JSON.stringify(cabecalhos || {});
  const aoCarregarRef = useRef(aoCarregar);
  useEffect(() => {
    aoCarregarRef.current = aoCarregar;
  });

  useEffect(() => {
    let vivo = true;
    let doc: PDFDocumentProxy | null = null;
    abrirPdf(url, JSON.parse(chaveCabecalhos))
      .then((d) => {
        doc = d;
        if (!vivo) return d.destroy();
        setPdf(d);
        aoCarregarRef.current?.(d.numPages);
      })
      .catch((e) => vivo && setErro(e instanceof Error ? e.message : "Falha ao abrir o PDF."));
    return () => {
      vivo = false;
      doc?.destroy();
    };
  }, [url, chaveCabecalhos]);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const medir = () => setLargura(Math.min(larguraMaxima, Math.max(260, el.clientWidth - 8)));
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, [larguraMaxima]);

  // Os estados de carregando/erro herdam a cor do contêiner: o mesmo visualizador
  // aparece sobre fundo claro (detalhe, assinatura) e sobre a faixa preta (editor).
  return (
    <div ref={area} className="w-full">
      {erro ? (
        <div className="flex flex-col items-center gap-2 py-16 text-center opacity-70">
          <FileWarning className="h-6 w-6" aria-hidden />
          <p className="text-corpo">Não foi possível exibir o PDF.</p>
          <a href={url} target="_blank" rel="noreferrer" className="foco text-rotulo font-medium underline">
            Abrir o arquivo em outra aba
          </a>
        </div>
      ) : !pdf || !largura ? (
        <div className="flex items-center justify-center py-24 opacity-70">
          <Loader2 className="h-6 w-6 animate-spin" aria-label="Carregando documento" />
        </div>
      ) : (
        <div className="flex flex-col gap-6 pb-8">
          {Array.from({ length: pdf.numPages }, (_, i) => i + 1).map((n) => (
            <div key={n}>
              <Pagina
                pdf={pdf}
                numero={n}
                largura={largura}
                sobreposicao={sobreposicao?.(n)}
                aoClicar={aoClicarPagina ? (x, y) => aoClicarPagina(n, x, y) : undefined}
                aoSoltar={aoSoltarNaPagina ? (e, x, y) => aoSoltarNaPagina(n, e, x, y) : undefined}
              />
              {rotuloPagina && (
                <p className="mt-2 text-center text-rotulo opacity-60 tabular">
                  Página {n} de {pdf.numPages}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
