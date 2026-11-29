"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { AreaTexto, Botao, Campo, Modal, Selecao } from "@/components/ui";

/**
 * "Retomar depois", como no Softeum CRM: um diálogo só, com a data (atalhos de
 * 3, 6 e 12 meses, próximo ano ou outra data) e o motivo. Nessa data o lead
 * volta sozinho para o funil com a cadência de reaquecimento.
 */
const MOTIVOS = [
  "Sem orçamento agora",
  "Sem prioridade no momento",
  "Pediu para retornar depois",
  "Contrato vigente com outro fornecedor",
  "Aguardando troca de ERP",
  "Outro",
] as const;

function emMeses(m: number): string {
  const d = new Date();
  const dia = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + m);
  d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return isoDia(d);
}
const isoDia = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function RetomarDepois({
  empresa,
  dataInicial,
  aoFechar,
  aoConfirmar,
}: {
  empresa: string;
  /** `AAAA-MM-DD` quando o lead já tem data (alterar). */
  dataInicial?: string | null;
  aoFechar: () => void;
  aoConfirmar: (quando: string, motivo: string | null) => Promise<string | void> | string | void;
}) {
  const atalhos = [
    { rotulo: "3 meses", valor: emMeses(3) },
    { rotulo: "6 meses", valor: emMeses(6) },
    { rotulo: "12 meses", valor: emMeses(12) },
    { rotulo: "Próximo ano", valor: `${new Date().getFullYear() + 1}-01-15` },
  ];
  const [quando, setQuando] = useState(dataInicial || atalhos[0].valor);
  const [motivo, setMotivo] = useState<string>(MOTIVOS[0]);
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const hoje = isoDia(new Date());

  async function confirmar() {
    if (!quando || quando <= hoje) {
      setErro("Escolha uma data a partir de amanhã.");
      return;
    }
    setSalvando(true);
    setErro(null);
    const texto = [motivo, obs.trim()].filter(Boolean).join(" · ");
    const falha = await aoConfirmar(quando, texto || null);
    setSalvando(false);
    if (typeof falha === "string") setErro(falha);
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Retomar contato depois"
      rodape={
        <>
          <Botao variante="sutil" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao variante="primario" icone={RotateCcw} carregando={salvando} onClick={() => void confirmar()}>
            Guardar para retomar
          </Botao>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-corpo text-tinta-suave">
          <strong className="font-medium text-tinta">{empresa}</strong> sai do funil ativo e fica em Retomar contato.
          Na data escolhida volta sozinho, com a cadência de reaquecimento.
        </p>
        <div>
          <p className="mb-1.5 text-rotulo font-medium text-tinta-suave">Quando retomar</p>
          <div className="flex flex-wrap gap-1.5">
            {atalhos.map((a) => (
              <button
                key={a.rotulo}
                type="button"
                onClick={() => setQuando(a.valor)}
                aria-pressed={quando === a.valor}
                className={`foco rounded-full border px-3 py-1.5 text-rotulo font-semibold transition-colors duration-150 ease-out ${
                  quando === a.valor ? "border-acento bg-acento-fraco text-acento" : "border-fio text-tinta-suave hover:text-tinta"
                }`}
              >
                {a.rotulo}
              </button>
            ))}
            <input
              type="date"
              aria-label="Outra data"
              min={hoje}
              value={quando}
              onChange={(e) => setQuando(e.target.value)}
              className="foco rounded-full border border-fio bg-superficie px-3 py-1 text-rotulo text-tinta"
            />
          </div>
        </div>
        <Campo rotulo="Motivo">
          {(p) => (
            <Selecao {...p} value={motivo} onChange={(e) => setMotivo(e.target.value)}>
              {MOTIVOS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Selecao>
          )}
        </Campo>
        <Campo rotulo="Observação" dica="Opcional. Fica no histórico do negócio.">
          {(p) => <AreaTexto {...p} rows={2} value={obs} onChange={(e) => setObs(e.target.value)} />}
        </Campo>
        {erro && <p className="rounded-lg bg-risco-fraco px-3 py-2 text-rotulo font-medium text-risco">{erro}</p>}
      </div>
    </Modal>
  );
}
