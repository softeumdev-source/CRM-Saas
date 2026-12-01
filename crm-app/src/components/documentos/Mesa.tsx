"use client";

import { useRef, useState } from "react";
import { FileUp, Loader2, PenLine, UploadCloud } from "lucide-react";
import { Alerta } from "@/components/ui";
import { useEnviarPdf } from "@/components/documentos/Upload";

/**
 * A "mesa de assinatura" da tela inicial: o lugar da figura grande do Luma.
 * Uma pilha de folhas em preto e branco com a assinatura de quem está logado,
 * rastro de movimento e um chip de vidro. Também é a área de upload: soltar um
 * PDF em qualquer ponto dela (ou clicar no botão redondo) começa um envelope.
 */
export function MesaDeAssinatura({
  nome,
  assinadasHoje,
  concluidosHoje,
}: {
  nome: string;
  assinadasHoje: number;
  concluidosHoje: number;
}) {
  const { enviar, etapa, erro, ocupado } = useEnviarPdf();
  const entrada = useRef<HTMLInputElement>(null);
  const [sobre, setSobre] = useState(false);
  const primeiro = nome.split(" ")[0] || "Softeum";

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setSobre(true);
        }}
        onDragLeave={() => setSobre(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSobre(false);
          const f = e.dataTransfer.files?.[0];
          if (f && !ocupado) enviar(f);
        }}
        className={[
          "relative isolate h-80 overflow-hidden rounded-3xl transition-[background-color,box-shadow] duration-150 ease-out sm:h-96",
          sobre ? "bg-acento-fraco ring-2 ring-tinta" : "",
        ].join(" ")}
        aria-label="Área para soltar um PDF"
      >
        {/* Rastro de movimento, como a figura do Luma. */}
        <div className="pointer-events-none absolute inset-y-[22%] left-0 right-[42%] -z-10 opacity-70" aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              className="absolute right-0 h-px bg-linear-to-l from-tinta-fraca to-transparent"
              style={{ top: `${12 + i * 15}%`, width: `${50 + ((i * 37) % 45)}%`, opacity: 0.25 + (i % 3) * 0.2 }}
            />
          ))}
        </div>

        {/* A pilha de folhas. */}
        <div className="absolute left-1/2 top-[44%] w-[52%] max-w-64 -translate-x-1/2 -translate-y-1/2" aria-hidden>
          <div className="absolute inset-0 translate-x-4 -translate-y-3 rotate-6 rounded-2xl border border-fio bg-recuo" />
          <div className="absolute inset-0 -translate-x-3 translate-y-1 -rotate-3 rounded-2xl border border-fio bg-superficie/80" />
          <div className="relative aspect-[3/4] rounded-2xl border border-fio bg-superficie p-6 shadow-flutuante">
            <div className="space-y-2.5">
              <span className="block h-2 w-2/3 rounded-full bg-fio" />
              <span className="block h-1.5 w-full rounded-full bg-recuo" />
              <span className="block h-1.5 w-11/12 rounded-full bg-recuo" />
              <span className="block h-1.5 w-4/5 rounded-full bg-recuo" />
              <span className="block h-1.5 w-full rounded-full bg-recuo" />
              <span className="block h-1.5 w-3/5 rounded-full bg-recuo" />
            </div>
            <div className="absolute inset-x-6 bottom-8">
              <p className="font-assinatura -mb-1 truncate text-4xl leading-none text-tinta">{primeiro}</p>
              <span className="block h-px bg-tinta-fraca" />
              <span className="mt-1 block text-[10px] uppercase tracking-widest text-tinta-fraca">Assinatura</span>
            </div>
          </div>
        </div>

        {/* Chip de vidro à esquerda (o "42" do Luma). */}
        <div className="absolute left-0 top-[46%] w-40 rounded-2xl border border-fio bg-superficie/70 p-3 shadow-cartao backdrop-blur-md">
          <p className="text-rotulo text-tinta-suave">Assinadas hoje</p>
          <p className="mt-1 text-3xl font-light leading-none tracking-tight tabular">{assinadasHoje}</p>
          <p className="mt-1 text-[11px] text-tinta-fraca tabular">{concluidosHoje} {concluidosHoje === 1 ? "envelope concluído" : "envelopes concluídos"}</p>
        </div>

        {/* Botões redondos sobre a folha. */}
        <div className="absolute right-[14%] top-[20%] flex flex-col gap-3">
          <button
            type="button"
            onClick={() => entrada.current?.click()}
            disabled={ocupado}
            className="foco flex h-12 w-12 items-center justify-center rounded-full bg-tinta text-fundo shadow-flutuante transition-[transform] duration-150 ease-out hover:scale-105 active:scale-98"
            title="Enviar um PDF para assinatura"
          >
            {ocupado ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <FileUp className="h-5 w-5" aria-hidden />}
            <span className="sr-only">Enviar um PDF para assinatura</span>
          </button>
          <span className="flex h-12 w-12 items-center justify-center rounded-full border border-fio bg-superficie/80 text-tinta-suave backdrop-blur" aria-hidden>
            <PenLine className="h-5 w-5" />
          </span>
        </div>

        <p className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-fio bg-superficie/80 px-4 py-1.5 text-rotulo text-tinta-suave backdrop-blur" aria-live="polite">
          {ocupado ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> {etapa}
            </>
          ) : (
            <>
              <UploadCloud className="h-3.5 w-3.5" aria-hidden /> Solte um PDF aqui para começar
            </>
          )}
        </p>

        <input
          ref={entrada}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          aria-label="Escolher PDF"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) enviar(f);
            e.target.value = "";
          }}
        />
      </div>
      {erro && (
        <Alerta tom="risco" className="mt-3" urgente>
          {erro}
        </Alerta>
      )}
    </div>
  );
}
