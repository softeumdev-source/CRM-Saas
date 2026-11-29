"use client";

import { useState } from "react";
import { MOTIVOS_DE_PERDA } from "@/lib/types";
import { AreaTexto, Campo, Selecao } from "@/components/ui";

/**
 * O motivo da perda como no Softeum CRM: uma lista fixa (é ela que o relatório
 * agrupa) e uma observação livre. Devolve "Preço · observação".
 */
export function MotivoDaPerda({ aoMudar }: { aoMudar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState<string>(MOTIVOS_DE_PERDA[0]);
  const [obs, setObs] = useState("");
  const emitir = (m: string, o: string) => aoMudar([m, o.trim()].filter(Boolean).join(" · "));

  return (
    <div className="space-y-3">
      <Campo rotulo="Motivo da perda">
        {(p) => (
          <Selecao
            {...p}
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              emitir(e.target.value, obs);
            }}
          >
            {MOTIVOS_DE_PERDA.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Selecao>
        )}
      </Campo>
      <Campo rotulo="Observação" dica="Opcional.">
        {(p) => (
          <AreaTexto
            {...p}
            rows={2}
            value={obs}
            onChange={(e) => {
              setObs(e.target.value);
              emitir(motivo, e.target.value);
            }}
            placeholder="O que pesou na decisão do cliente"
          />
        )}
      </Campo>
    </div>
  );
}
