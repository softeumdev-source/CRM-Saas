"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { atualizarEtapa } from "@/lib/pipelines";
import type { EtapaPipeline } from "@/lib/types";
import { Alerta, Botao, Selo } from "@/components/ui";

/**
 * Configurações › Etapas do funil, como no Softeum CRM: uma linha por etapa,
 * com nome, cor e probabilidade editáveis. A ordem e o papel da etapa (entrada,
 * nutrição, entrega, ganho/perdido) aparecem, mas não se editam aqui: é por eles
 * que o lead passa sozinho de um funil para o outro.
 */

export type FunilDasEtapas = { id: string; nome: string; etapas: EtapaPipeline[] };

const CORES = ["#2563eb", "#0891b2", "#7c3aed", "#db2777", "#ea580c", "#ca8a04", "#16a34a", "#64748b"];

const PAPEL: Record<string, string> = {
  entrada: "Entrada",
  retorno: "Retorno",
  nutricao: "Retomar contato",
  entrega: "Entrega ao vendedor",
};

type Rascunho = { nome: string; cor: string | null; probabilidade: string };

function rascunhoDe(e: EtapaPipeline): Rascunho {
  return { nome: e.nome, cor: e.cor, probabilidade: e.probabilidade == null ? "" : String(e.probabilidade) };
}

export function EtapasTab({ funis }: { funis: FunilDasEtapas[] }) {
  const [funilId, setFunilId] = useState(funis[0]?.id ?? "");
  const funil = funis.find((f) => f.id === funilId) ?? funis[0];

  if (!funil) {
    return <p className="text-corpo text-tinta-suave">Nenhum funil configurado.</p>;
  }

  return (
    <div className="space-y-4">
      <p className="text-corpo text-tinta-suave">
        As etapas de Ganho e Perdido alimentam os indicadores; Retomar contato guarda os negócios com data de retorno.
      </p>

      {funis.length > 1 && (
        <div role="radiogroup" aria-label="Funil" className="inline-flex rounded-xl bg-recuo p-1">
          {funis.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={f.id === funil.id}
              onClick={() => setFunilId(f.id)}
              className={`foco rounded-lg px-3 py-1.5 text-rotulo font-semibold transition-colors duration-150 ease-out ${
                f.id === funil.id ? "bg-superficie text-tinta shadow-cartao" : "text-tinta-suave hover:text-tinta"
              }`}
            >
              {f.nome}
            </button>
          ))}
        </div>
      )}

      <ul className="divide-y divide-fio overflow-hidden rounded-xl border border-fio">
        {funil.etapas.map((e) => (
          <LinhaDaEtapa key={e.id} etapa={e} />
        ))}
      </ul>

      <p className="flex items-center gap-1.5 text-rotulo text-tinta-fraca">
        <Lock className="h-3.5 w-3.5" aria-hidden />A ordem das etapas é fixa: a entrega do SDR para o vendedor
        depende dela.
      </p>
    </div>
  );
}

function LinhaDaEtapa({ etapa }: { etapa: EtapaPipeline }) {
  const router = useRouter();
  const [r, setR] = useState<Rascunho>(() => rascunhoDe(etapa));
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const original = rascunhoDe(etapa);
  const mudou = r.nome !== original.nome || r.cor !== original.cor || r.probabilidade !== original.probabilidade;
  const prob = r.probabilidade.trim() === "" ? null : Number(r.probabilidade);
  const probInvalida = prob !== null && (!Number.isFinite(prob) || prob < 0 || prob > 100);
  const papel = etapa.resultado === "ganho" ? "Ganho" : etapa.resultado === "perdido" ? "Perdido" : etapa.funcao ? PAPEL[etapa.funcao] : null;
  const cor = r.cor || "#2563eb";

  async function salvar() {
    if (!r.nome.trim() || probInvalida) return;
    setSalvando(true);
    setErro(null);
    const falha = await atualizarEtapa(createClient(), etapa.id, {
      nome: r.nome.trim(),
      cor: r.cor,
      probabilidade: prob,
    });
    setSalvando(false);
    if (falha) {
      setErro(falha);
      return;
    }
    setSalvo(true);
    setTimeout(() => setSalvo(false), 2000);
    router.refresh();
  }

  return (
    <li className="flex flex-wrap items-center gap-3 bg-superficie px-3 py-2.5">
      <span className="w-6 text-center text-rotulo font-semibold tabular text-tinta-fraca">{etapa.ordem}</span>
      <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: cor }} aria-hidden />
      <label className="sr-only" htmlFor={`nome-${etapa.id}`}>
        Nome da etapa
      </label>
      <input
        id={`nome-${etapa.id}`}
        value={r.nome}
        onChange={(e) => setR({ ...r, nome: e.target.value })}
        onKeyDown={(e) => e.key === "Enter" && mudou && salvar()}
        className="foco min-w-40 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-corpo font-semibold text-tinta hover:border-fio focus:border-acento focus:bg-superficie"
      />
      {papel && <Selo tom={etapa.resultado === "ganho" ? "ok" : etapa.resultado === "perdido" ? "risco" : "info"}>{papel}</Selo>}
      {etapa.oculta_quando_vazia && <span className="text-rotulo text-tinta-fraca">some do quadro quando vazia</span>}

      <div className="ml-auto flex items-center gap-1" role="radiogroup" aria-label={`Cor de ${etapa.nome}`}>
        {CORES.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={cor === c}
            aria-label={c}
            onClick={() => setR({ ...r, cor: c })}
            className={`foco h-5 w-5 rounded-full ring-offset-2 ring-offset-superficie ${cor === c ? "ring-2 ring-tinta" : ""}`}
            style={{ background: c }}
          />
        ))}
      </div>

      <div className="flex items-center gap-1">
        <label className="sr-only" htmlFor={`prob-${etapa.id}`}>
          Probabilidade de fechamento (%)
        </label>
        <input
          id={`prob-${etapa.id}`}
          inputMode="numeric"
          value={r.probabilidade}
          onChange={(e) => setR({ ...r, probabilidade: e.target.value.replace(/[^\d]/g, "").slice(0, 3) })}
          placeholder="—"
          aria-invalid={probInvalida}
          className="foco w-14 rounded-lg border border-fio bg-recuo px-2 py-1.5 text-right text-corpo tabular text-tinta"
        />
        <span className="text-rotulo text-tinta-suave">%</span>
      </div>

      <div className="w-24 text-right">
        {salvo ? (
          <span className="inline-flex items-center gap-1 text-rotulo font-semibold text-ok">
            <Check className="h-4 w-4" aria-hidden />
            Salvo
          </span>
        ) : mudou ? (
          <Botao
            tamanho="sm"
            variante="primario"
            disabled={!mudou || !r.nome.trim() || probInvalida}
            carregando={salvando}
            onClick={salvar}
          >
            Salvar
          </Botao>
        ) : null}
      </div>
      {erro && (
        <div className="basis-full">
          <Alerta tom="risco">{erro}</Alerta>
        </div>
      )}
    </li>
  );
}
