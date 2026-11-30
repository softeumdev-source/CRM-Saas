"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, UploadCloud } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Botao, Modal, Alerta } from "@/components/ui";

const LIMITE = 25 * 1024 * 1024;

/** Os três passos do upload: rascunho + URL assinada, envio direto, processamento. */
export function useEnviarPdf() {
  const router = useRouter();
  const [etapa, setEtapa] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const enviar = useCallback(
    async (arquivo: File) => {
      setErro(null);
      if (!arquivo.name.toLowerCase().endsWith(".pdf") && arquivo.type !== "application/pdf") {
        setErro("Só aceitamos arquivos PDF.");
        return;
      }
      if (arquivo.size > LIMITE) {
        setErro("O PDF passa de 25 MB.");
        return;
      }
      try {
        setEtapa("Preparando…");
        const nome = arquivo.name.toLowerCase().endsWith(".pdf") ? arquivo.name : `${arquivo.name}.pdf`;
        const r1 = await fetch("/api/documentos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ arquivo_nome: nome, tamanho: arquivo.size }),
        });
        const d1 = await r1.json();
        if (!r1.ok) throw new Error(d1.error || "Falha ao criar o documento.");

        setEtapa("Enviando o PDF…");
        const supabase = createClient();
        const { error } = await supabase.storage
          .from(d1.bucket)
          .uploadToSignedUrl(d1.caminho, d1.token, arquivo, { contentType: "application/pdf" });
        if (error) throw new Error(`Falha no upload: ${error.message}`);

        setEtapa("Conferindo o arquivo…");
        const r3 = await fetch(`/api/documentos/${d1.id}/processar`, { method: "POST" });
        const d3 = await r3.json();
        if (!r3.ok) throw new Error(d3.error || "Falha ao processar o PDF.");

        setEtapa("Abrindo o editor…");
        router.push(`/documentos/${d1.id}/preparar`);
      } catch (e) {
        setEtapa(null);
        setErro(e instanceof Error ? e.message : "Falha no envio.");
      }
    },
    [router],
  );

  return { enviar, etapa, erro, ocupado: etapa !== null };
}

export function ZonaDeUpload({ compacta = false }: { compacta?: boolean }) {
  const { enviar, etapa, erro, ocupado } = useEnviarPdf();
  const entrada = useRef<HTMLInputElement>(null);
  const [sobre, setSobre] = useState(false);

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
          "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed text-center transition-[background-color,border-color] duration-150 ease-out",
          compacta ? "gap-2 px-6 py-8" : "gap-3 px-6 py-12",
          sobre ? "border-acento bg-acento-fraco" : "border-fio-forte bg-superficie",
        ].join(" ")}
      >
        {ocupado ? (
          <>
            <Loader2 className="h-8 w-8 animate-spin text-acento" aria-hidden />
            <p className="text-corpo font-medium text-tinta" aria-live="polite">{etapa}</p>
          </>
        ) : (
          <>
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-acento-fraco text-acento">
              <UploadCloud className="h-6 w-6" aria-hidden />
            </span>
            <div>
              <p className="text-corpo-lg font-semibold text-tinta">Arraste o PDF aqui</p>
              <p className="text-rotulo text-tinta-suave">ou escolha um arquivo do computador · até 25 MB</p>
            </div>
            <Botao variante="primario" icone={FileUp} onClick={() => entrada.current?.click()}>
              Escolher PDF
            </Botao>
          </>
        )}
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

export function ModalNovoDocumento({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Novo envelope" largura="lg">
      <p className="mb-4 text-corpo text-tinta-suave">
        Envie o PDF. Em seguida você escolhe quem assina, marca onde cada pessoa assina e envia.
      </p>
      <ZonaDeUpload />
    </Modal>
  );
}
