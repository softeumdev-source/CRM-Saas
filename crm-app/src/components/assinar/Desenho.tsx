"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { aparar } from "@/lib/imagemDeAssinatura";

/** Quadro para desenhar com mouse, dedo ou caneta. Devolve PNG recortado. */
export function Desenho({ aoMudar, altura = 160, rotulo }: { aoMudar: (png: string | null) => void; altura?: number; rotulo: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const desenhando = useRef(false);
  const ultimo = useRef<{ x: number; y: number } | null>(null);
  const [vazio, setVazio] = useState(true);

  const preparar = useCallback(() => {
    const c = canvas.current;
    const el = caixa.current;
    if (!c || !el) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = el.clientWidth * dpr;
    c.height = altura * dpr;
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f1f6b";
    ctx.lineWidth = 2.6;
  }, [altura]);

  useEffect(() => {
    preparar();
  }, [preparar]);

  const ponto = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const limpar = () => {
    preparar();
    setVazio(true);
    aoMudar(null);
  };

  return (
    <div>
      <div ref={caixa} className="relative w-full overflow-hidden rounded-xl border-2 border-dashed border-fio-forte" style={{ height: altura, background: "#ffffff" }}>
        <canvas
          ref={canvas}
          aria-label={rotulo}
          role="img"
          className="h-full w-full cursor-crosshair touch-none"
          onPointerDown={(e) => {
            desenhando.current = true;
            ultimo.current = ponto(e);
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!desenhando.current || !ultimo.current) return;
            const ctx = canvas.current!.getContext("2d")!;
            const p = ponto(e);
            ctx.lineWidth = e.pressure && e.pointerType === "pen" ? 1.5 + e.pressure * 2.5 : 2.6;
            ctx.beginPath();
            ctx.moveTo(ultimo.current.x, ultimo.current.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
            ultimo.current = p;
            if (vazio) setVazio(false);
          }}
          onPointerUp={() => {
            desenhando.current = false;
            ultimo.current = null;
            if (canvas.current) aoMudar(aparar(canvas.current));
          }}
        />
        {vazio && (
          <span className="pointer-events-none absolute inset-x-0 bottom-6 mx-8 border-b border-[#cdc8dd] pb-1 text-center text-rotulo text-[#8a84a3]">
            Desenhe aqui
          </span>
        )}
      </div>
      <button type="button" onClick={limpar} className="foco mt-2 inline-flex items-center gap-1.5 rounded px-1 text-rotulo font-medium text-tinta-suave hover:text-risco">
        <Eraser className="h-3.5 w-3.5" aria-hidden /> Limpar
      </button>
    </div>
  );
}
