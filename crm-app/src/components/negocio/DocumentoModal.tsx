"use client";

import { useMemo, useState } from "react";
import { Download, FileSignature, FileText, Paperclip } from "lucide-react";
import type { Anexo } from "@/lib/anexosUpload";
import type { NegocioComRelacoes, Plano, PropostaComRelacoes, Usuario } from "@/lib/types";
import {
  CAMPOS,
  NOME_DO_DOCUMENTO,
  camposVazios,
  valoresIniciais,
  type TipoDocumento,
  type Valores,
} from "@/lib/documentos/campos";
import { AreaTexto, Botao, Campo, Entrada, Modal } from "@/components/ui";

/**
 * O formulario de um documento comercial (Acoes rapidas da ficha).
 *
 * Abre JA PREENCHIDO com o que o CRM sabe do negocio — empresa, CNPJ,
 * contato, plano e valores da ultima proposta —, e cada campo pode ser
 * ajustado para este cliente antes de gerar. Os campos sao os mesmos do
 * modelo (ver lib/documentos/campos.ts).
 *
 * Depois de gerar, o PDF fica guardado como anexo do negocio: da para abrir,
 * baixar e anexar ao e-mail. O contrato tem, alem disso, "Enviar para
 * assinatura", que registra o contrato e segue para o fluxo de assinatura.
 */
export function DocumentoModal({
  tipo,
  assinatura = false,
  negocio,
  usuario,
  planos,
  propostas,
  aoFechar,
  aoAnexar,
  aoCriarContrato,
}: {
  tipo: TipoDocumento;
  /** Aberto por "Enviar para assinatura": o botao principal e o de assinatura. */
  assinatura?: boolean;
  negocio: NegocioComRelacoes;
  usuario: Usuario;
  planos: Plano[];
  propostas: PropostaComRelacoes[];
  aoFechar: () => void;
  /** O documento gerado vira anexo do e-mail. */
  aoAnexar: (anexo: Anexo) => void;
  /** O contrato foi registrado para assinatura. */
  aoCriarContrato: () => void;
}) {
  const referencia = useMemo(
    () => propostas.find((p) => (p.documento ?? "proposta") === "proposta") ?? null,
    [propostas],
  );
  const [valores, setValores] = useState<Valores>(() =>
    valoresIniciais(tipo, { negocio, usuario, proposta: referencia, plano: referencia?.plano ?? planos[0] ?? null }),
  );
  const [gerando, setGerando] = useState<"anexo" | "assinatura" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [gerado, setGerado] = useState<{ anexo: Anexo; url: string | null } | null>(null);

  const campos = CAMPOS[tipo];
  const grupos = useMemo(() => {
    const m = new Map<string, typeof campos>();
    for (const c of campos) m.set(c.grupo, [...(m.get(c.grupo) || []), c]);
    return [...m.entries()];
  }, [campos]);
  const vazios = camposVazios(tipo, valores);
  const nome = NOME_DO_DOCUMENTO[tipo];

  const alterar = (chave: string, v: string | boolean) => {
    setValores((atual) => ({ ...atual, [chave]: v }));
    setGerado(null);
  };

  const gerar = async (destino: "anexo" | "assinatura") => {
    setGerando(destino);
    setErro(null);
    try {
      const r = await fetch("/api/documentos/gerar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ negocioId: negocio.id, tipo, valores, destino }),
      });
      const dados = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro(dados.error || "Não foi possível gerar o documento.");
        return;
      }
      if (destino === "assinatura") {
        aoCriarContrato();
        return;
      }
      setGerado({ anexo: dados.anexo, url: dados.url });
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setGerando(null);
    }
  };

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={assinatura ? "Contrato para assinatura" : nome}
      largura="lg"
      rodape={
        <div className="flex w-full flex-wrap items-center gap-2">
          {gerado ? (
            <>
              <span className="mr-auto text-rotulo font-medium text-ok">{nome} gerad{tipo === "contrato" ? "o" : "a"}.</span>
              {gerado.url && (
                <a
                  href={gerado.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="foco inline-flex items-center gap-2 rounded-xl bg-recuo px-4 py-2.5 text-rotulo font-semibold text-tinta hover:bg-fio"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden /> Abrir PDF
                </a>
              )}
              <Botao
                variante="primario"
                icone={Paperclip}
                onClick={() => {
                  aoAnexar(gerado.anexo);
                  aoFechar();
                }}
              >
                Anexar ao e-mail
              </Botao>
            </>
          ) : (
            <>
              {vazios.length > 0 && tipo !== "apresentacao" && (
                <span className="mr-auto text-rotulo text-alerta">
                  {vazios.length} {vazios.length === 1 ? "campo vazio" : "campos vazios"}
                </span>
              )}
              <Botao variante="sutil" onClick={aoFechar}>
                Cancelar
              </Botao>
              <Botao
                variante={assinatura ? "secundario" : "primario"}
                icone={FileText}
                carregando={gerando === "anexo"}
                disabled={!!gerando}
                onClick={() => void gerar("anexo")}
              >
                Gerar PDF
              </Botao>
              {tipo === "contrato" && (
                <Botao
                  variante={assinatura ? "primario" : "secundario"}
                  icone={FileSignature}
                  carregando={gerando === "assinatura"}
                  disabled={!!gerando}
                  onClick={() => void gerar("assinatura")}
                >
                  Enviar para assinatura
                </Botao>
              )}
            </>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {tipo === "apresentacao" ? (
          <p className="text-corpo text-tinta-suave">
            A apresentação do Softeum Flow vai como está, sem campos do cliente. Gere o PDF para abrir ou anexar ao
            e-mail.
          </p>
        ) : (
          <p className="text-corpo text-tinta-suave">
            {assinatura
              ? "Confira os dados do contrato. Ao enviar, ele vai para a aba Propostas e assinaturas, onde você escolhe quem assina."
              : `Os campos já vêm com os dados do negócio. Ajuste o que for preciso para ${negocio.contato?.empresa || "este cliente"}.`}
          </p>
        )}

        {grupos.map(([grupo, lista]) => (
          <fieldset key={grupo} className="space-y-3">
            <legend className="mb-2 text-rotulo font-semibold uppercase tracking-wide text-tinta-suave">{grupo}</legend>
            {lista[0].tipo === "marcar" ? (
              <div className="flex flex-wrap gap-2">
                {lista.map((c) => (
                  <label
                    key={c.chave}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-corpo transition-colors duration-150 ease-out ${
                      valores[c.chave] === true ? "border-acento bg-acento-fraco text-acento" : "border-fio bg-superficie text-tinta"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="foco h-4 w-4 accent-acento"
                      checked={valores[c.chave] === true}
                      onChange={(e) => alterar(c.chave, e.target.checked)}
                    />
                    {c.rotulo}
                  </label>
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {lista.map((c) => (
                  <Campo key={c.chave} rotulo={c.rotulo} dica={c.dica} className={c.tipo === "area" ? "sm:col-span-2" : ""}>
                    {(p) =>
                      c.tipo === "area" ? (
                        <AreaTexto
                          {...p}
                          rows={3}
                          value={String(valores[c.chave] ?? "")}
                          onChange={(e) => alterar(c.chave, e.target.value)}
                        />
                      ) : (
                        <Entrada
                          {...p}
                          value={String(valores[c.chave] ?? "")}
                          onChange={(e) => alterar(c.chave, e.target.value)}
                        />
                      )
                    }
                  </Campo>
                ))}
              </div>
            )}
          </fieldset>
        ))}

        {erro && <p className="rounded-lg bg-risco-fraco px-3 py-2 text-rotulo font-medium text-risco">{erro}</p>}
      </div>
    </Modal>
  );
}
