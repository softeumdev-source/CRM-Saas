"use client";

import { useState } from "react";
import { FileSearch, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { SeloDoDestinatario, SeloDoDocumento } from "@/components/documentos/Status";

type Resultado =
  | { encontrado: false }
  | {
      encontrado: true;
      versao: "assinado" | "original";
      documento: { id: string; titulo: string; status: string; enviado_em: string | null; concluido_em: string | null; paginas: number | null; empresa: string };
      destinatarios: { nome: string; email: string; status: string; assinado_em: string | null }[];
    };

async function sha256(arquivo: File) {
  const buf = await arquivo.arrayBuffer();
  const h = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function Verificador() {
  const [ocupado, setOcupado] = useState(false);
  const [hash, setHash] = useState<string | null>(null);
  const [res, setRes] = useState<Resultado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [nome, setNome] = useState("");

  const verificar = async (f: File) => {
    setOcupado(true);
    setErro(null);
    setRes(null);
    setNome(f.name);
    try {
      const h = await sha256(f);
      setHash(h);
      const r = await fetch("/api/verificar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hash: h }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Falha.");
      setRes(j);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="mt-8">
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) verificar(f);
        }}
        className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-fio-forte bg-superficie px-6 py-12 text-center hover:border-acento"
      >
        {ocupado ? <Loader2 className="h-8 w-8 animate-spin text-acento" aria-hidden /> : <FileSearch className="h-8 w-8 text-acento" aria-hidden />}
        <span className="text-corpo-lg font-semibold">Arraste o PDF ou clique para escolher</span>
        <span className="text-rotulo text-tinta-suave">O arquivo não é enviado para lugar nenhum.</span>
        <input type="file" accept="application/pdf" className="sr-only" onChange={(e) => e.target.files?.[0] && verificar(e.target.files[0])} />
      </label>

      {erro && <p className="mt-4 text-corpo text-risco">{erro}</p>}

      {res && !res.encontrado && (
        <div className="surge mt-6 flex gap-4 rounded-2xl border border-fio bg-superficie p-6 shadow-cartao">
          <ShieldAlert className="h-8 w-8 shrink-0 text-alerta" aria-hidden />
          <div>
            <p className="text-corpo-lg font-semibold">Nenhum envelope corresponde a este arquivo</p>
            <p className="mt-1 text-corpo text-tinta-suave">
              {nome} não é uma via emitida pelo Softeum Sign, ou foi modificado depois da assinatura (qualquer alteração muda a impressão digital).
            </p>
            <p className="mt-3 break-all font-mono text-rotulo text-tinta-fraca">SHA-256 {hash}</p>
          </div>
        </div>
      )}

      {res && res.encontrado && (
        <div className="surge mt-6 rounded-2xl border border-fio bg-superficie p-6 shadow-cartao">
          <div className="flex gap-4">
            <ShieldCheck className={`h-8 w-8 shrink-0 ${res.versao === "assinado" ? "text-ok" : "text-info"}`} aria-hidden />
            <div className="min-w-0">
              <p className="text-corpo-lg font-semibold">
                {res.versao === "assinado" ? "Documento autêntico e íntegro" : "Este é o arquivo ORIGINAL de um envelope"}
              </p>
              <p className="mt-1 text-corpo text-tinta-suave">
                {res.versao === "assinado"
                  ? "Esta é exatamente a via assinada emitida pela plataforma, sem nenhuma alteração."
                  : "O arquivo bate com o PDF enviado para assinatura (ainda sem as assinaturas)."}
              </p>
            </div>
          </div>
          <dl className="mt-5 grid gap-3 text-corpo sm:grid-cols-2">
            <div><dt className="text-rotulo text-tinta-fraca">Documento</dt><dd className="font-semibold">{res.documento.titulo}</dd></div>
            <div><dt className="text-rotulo text-tinta-fraca">Situação</dt><dd><SeloDoDocumento status={res.documento.status} /></dd></div>
            <div><dt className="text-rotulo text-tinta-fraca">Empresa</dt><dd>{res.documento.empresa || "—"}</dd></div>
            <div><dt className="text-rotulo text-tinta-fraca">ID do envelope</dt><dd className="break-all font-mono text-rotulo">{res.documento.id}</dd></div>
            <div><dt className="text-rotulo text-tinta-fraca">Concluído em</dt><dd>{res.documento.concluido_em ? new Date(res.documento.concluido_em).toLocaleString("pt-BR") : "—"}</dd></div>
          </dl>
          <h2 className="mt-6 text-corpo font-semibold">Assinaturas</h2>
          <ul className="mt-2 divide-y divide-fio">
            {res.destinatarios.map((d, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1"><span className="font-medium">{d.nome}</span> <span className="text-rotulo text-tinta-suave">{d.email}</span></span>
                <span className="text-rotulo text-tinta-suave">{d.assinado_em ? new Date(d.assinado_em).toLocaleString("pt-BR") : ""}</span>
                <SeloDoDestinatario status={d.status} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
