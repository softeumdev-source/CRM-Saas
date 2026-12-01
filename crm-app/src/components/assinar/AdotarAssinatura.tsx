"use client";

import { useState } from "react";
import { ImageUp } from "lucide-react";
import { Modal, Botao, Campo, Entrada, Abas, PainelDaAba, Alerta } from "@/components/ui";
import { Desenho } from "@/components/assinar/Desenho";
import { FONTES_DE_ASSINATURA } from "@/lib/fontes";
import { arquivoEmImagem, iniciaisDe, textoEmImagem } from "@/lib/imagemDeAssinatura";

export type AssinaturaAdotada = {
  assinatura: string;
  rubrica: string;
  tipo: "digitada" | "desenhada" | "imagem";
};

type Modo = "estilo" | "desenhar" | "imagem";

export function AdotarAssinatura({
  aberto,
  aoFechar,
  nomeInicial,
  aoAdotar,
  soRubrica = false,
}: {
  aberto: boolean;
  aoFechar: () => void;
  nomeInicial: string;
  aoAdotar: (a: AssinaturaAdotada) => void;
  soRubrica?: boolean;
}) {
  const [modo, setModo] = useState<Modo>("estilo");
  const [nome, setNome] = useState(nomeInicial);
  const [iniciais, setIniciais] = useState(iniciaisDe(nomeInicial));
  const [fonte, setFonte] = useState<string>(FONTES_DE_ASSINATURA[0].id);
  const [desenhoAssinatura, setDesenhoAssinatura] = useState<string | null>(null);
  const [desenhoRubrica, setDesenhoRubrica] = useState<string | null>(null);
  const [imagem, setImagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);


  const adotar = async () => {
    setErro(null);
    setOcupado(true);
    try {
      if (modo === "estilo") {
        const f = FONTES_DE_ASSINATURA.find((x) => x.id === fonte)!;
        if (!nome.trim()) throw new Error("Digite seu nome completo.");
        const a = await textoEmImagem(nome, f.familia, f.peso);
        const r = await textoEmImagem(iniciais || iniciaisDe(nome), f.familia, f.peso);
        if (!a || !r) throw new Error("Não foi possível gerar a assinatura.");
        aoAdotar({ assinatura: a, rubrica: r, tipo: "digitada" });
      } else if (modo === "desenhar") {
        if (!desenhoAssinatura && !soRubrica) throw new Error("Desenhe sua assinatura.");
        const rub = desenhoRubrica || desenhoAssinatura;
        if (!rub) throw new Error("Desenhe sua rubrica.");
        aoAdotar({ assinatura: desenhoAssinatura || rub, rubrica: rub, tipo: "desenhada" });
      } else {
        if (!imagem) throw new Error("Envie a imagem da sua assinatura.");
        aoAdotar({ assinatura: imagem, rubrica: imagem, tipo: "imagem" });
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Modal
      aberto={aberto}
      aoFechar={() => { setErro(null); aoFechar(); }}
      titulo="Adote sua assinatura"
      largura="lg"
      rodape={
        <>
          <Botao variante="sutil" onClick={aoFechar}>Cancelar</Botao>
          <button
            type="button"
            onClick={adotar}
            disabled={ocupado}
            className="foco rounded-full bg-destaque px-5 py-2.5 text-corpo font-semibold text-destaque-tinta transition-[background-color] duration-150 ease-out hover:bg-destaque-hover disabled:opacity-60"
          >
            Adotar e assinar
          </button>
        </>
      }
    >
      <p className="mb-4 text-corpo text-tinta-suave">Confirme seu nome, iniciais e escolha como quer assinar.</p>
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_140px]">
        <Campo rotulo="Nome completo" obrigatorio>
          {(p) => <Entrada {...p} value={nome} onChange={(e) => { setNome(e.target.value); setIniciais(iniciaisDe(e.target.value)); }} />}
        </Campo>
        <Campo rotulo="Iniciais" obrigatorio>
          {(p) => <Entrada {...p} value={iniciais} maxLength={5} onChange={(e) => setIniciais(e.target.value.toUpperCase())} />}
        </Campo>
      </div>

      <Abas
        abas={[
          { chave: "estilo", rotulo: "Escolher estilo" },
          { chave: "desenhar", rotulo: "Desenhar" },
          { chave: "imagem", rotulo: "Enviar imagem" },
        ]}
        valor={modo}
        aoTrocar={(m) => setModo(m as Modo)}
        idBase="adotar"
        variante="sublinhado"
        className="mb-4 border-b border-fio"
      />

      <PainelDaAba idBase="adotar" chave="estilo" ativa={modo === "estilo"}>
        <div role="radiogroup" aria-label="Estilo da assinatura" className="grid gap-2">
          {FONTES_DE_ASSINATURA.map((f) => (
            <label
              key={f.id}
              className={`flex cursor-pointer items-center gap-4 rounded-xl border px-4 py-3 transition-[border-color,background-color] duration-150 ${fonte === f.id ? "border-acento bg-acento-fraco" : "border-fio hover:border-fio-forte"}`}
            >
              <input type="radio" name="fonte" className="h-4 w-4 accent-[var(--cor-acento)]" checked={fonte === f.id} onChange={() => setFonte(f.id)} />
              <span className="min-w-0 flex-1 truncate text-[30px] leading-tight" style={{ fontFamily: f.familia, fontWeight: f.peso, color: "#0f1f6b" }}>
                {nome || "Seu nome"}
              </span>
              <span className="text-[26px] leading-tight" style={{ fontFamily: f.familia, fontWeight: f.peso, color: "#0f1f6b" }}>
                {iniciais || "SN"}
              </span>
            </label>
          ))}
        </div>
      </PainelDaAba>

      <PainelDaAba idBase="adotar" chave="desenhar" ativa={modo === "desenhar"}>
        <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
          <div>
            <p className="mb-1 text-rotulo font-medium text-tinta-suave">Assinatura</p>
            <Desenho rotulo="Área para desenhar a assinatura" aoMudar={setDesenhoAssinatura} />
          </div>
          <div>
            <p className="mb-1 text-rotulo font-medium text-tinta-suave">Rubrica</p>
            <Desenho rotulo="Área para desenhar a rubrica" aoMudar={setDesenhoRubrica} />
          </div>
        </div>
      </PainelDaAba>

      <PainelDaAba idBase="adotar" chave="imagem" ativa={modo === "imagem"}>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-fio-forte px-4 py-8 text-center hover:bg-recuo">
          <ImageUp className="h-6 w-6 text-acento" aria-hidden />
          <span className="text-corpo font-medium">Foto ou imagem da sua assinatura (PNG ou JPG)</span>
          <span className="text-rotulo text-tinta-suave">Assine num papel branco e fotografe bem de perto.</span>
          <input
            type="file"
            accept="image/png,image/jpeg"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setImagem(await arquivoEmImagem(f));
            }}
          />
        </label>
        {imagem && (
          <div className="mt-3 flex justify-center rounded-xl border border-fio bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- prévia local */}
            <img src={imagem} alt="Prévia da assinatura" className="max-h-24" />
          </div>
        )}
      </PainelDaAba>

      {erro && <Alerta tom="risco" className="mt-4" urgente>{erro}</Alerta>}
      <p className="mt-4 text-rotulo text-tinta-fraca">
        Ao selecionar <strong>Adotar e assinar</strong>, concordo que a assinatura e a rubrica acima são a minha representação eletrônica,
        com a mesma validade da minha assinatura à mão, para os documentos deste envelope.
      </p>
    </Modal>
  );
}
