import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef, PDFTextField, PDFCheckBox, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { TipoDocumento, Valores } from "@/lib/documentos/campos";
import { renderizarContrato } from "@/lib/documentos/contrato";

/**
 * Gera os documentos comerciais a partir dos modelos em `documentos/`.
 *
 * Os arquivos sao lidos do disco do servidor (incluidos no pacote pela
 * `outputFileTracingIncludes` do next.config). Lidos uma vez por instancia.
 */

const RAIZ = path.join(process.cwd(), "documentos");
const cache = new Map<string, Promise<Buffer>>();

export function lerArquivo(relativo: string): Promise<Buffer> {
  let p = cache.get(relativo);
  if (!p) {
    p = readFile(path.join(RAIZ, relativo));
    cache.set(relativo, p);
    // Um erro de leitura nao pode ficar guardado para sempre no cache.
    p.catch(() => cache.delete(relativo));
  }
  return p;
}

export const ARQUIVO_DO_MODELO: Record<Exclude<TipoDocumento, "contrato">, string> = {
  comercial: "modelos/proposta-comercial.pdf",
  tecnica: "modelos/proposta-tecnica.pdf",
  apresentacao: "modelos/apresentacao.pdf",
};

/**
 * Preenche o FORMULARIO do PDF-modelo e o "achata": o texto vira parte da
 * pagina, com a mesma fonte, cor e tamanho que o modelo define para cada campo
 * (lidos do `DA` do campo), e o arquivo final nao e mais editavel — e o que se
 * envia ao cliente.
 *
 * As fontes do modelo (Tenor Sans e Hanken Grotesk) sao embutidas de novo, a
 * partir dos TTF em `documentos/fontes/`, porque o pdf-lib so desenha a
 * aparencia de um campo com uma fonte que ele mesmo embutiu.
 */
async function preencherFormulario(arquivo: string, valores: Valores): Promise<Uint8Array> {
  const [modelo, tenorTtf, hankenTtf] = await Promise.all([
    lerArquivo(arquivo),
    lerArquivo("fontes/TenorSans-Regular.ttf"),
    lerArquivo("fontes/HankenGrotesk-Regular.ttf"),
  ]);
  const doc = await PDFDocument.load(modelo);
  doc.registerFontkit(fontkit);
  const fontes: Record<string, Promise<PDFFont>> = {};
  const fonte = (nome: "tenor" | "hanken") =>
    (fontes[nome] ??= doc.embedFont(nome === "tenor" ? tenorTtf : hankenTtf, { subset: true }));

  const form = doc.getForm();
  for (const campo of form.getFields()) {
    const chave = campo.getName();
    const valor = valores[chave];
    if (campo instanceof PDFCheckBox) {
      if (valor === true) campo.check();
      else campo.uncheck();
    } else if (campo instanceof PDFTextField) {
      // Campo sem valor sai VAZIO, e nao com o texto de exemplo do modelo
      // ("Nome do cliente", "R$ 0,00"): um "dd/mm/aaaa" esquecido na proposta
      // enviada e pior do que a linha em branco.
      campo.setText(typeof valor === "string" ? valor : "");
      const da = String(campo.acroField.dict.get(PDFName.of("DA")) ?? "");
      campo.updateAppearances(await fonte(da.includes("TenorSans") ? "tenor" : "hanken"));
    }
  }
  form.flatten();
  removerReferenciasPendentes(doc);
  return doc.save();
}

/**
 * O `flatten` apaga os objetos dos campos, mas nestes modelos a lista de
 * anotacoes da pagina e um objeto PROPRIO (`/Annots 214 0 R`), e o pdf-lib so
 * limpa a lista quando ela esta escrita dentro da pagina. Sobravam 19
 * referencias para objetos que nao existem mais — o leitor do Acrobat aceita,
 * mas leitores estritos acusam o arquivo de corrompido ("Invalid XRef entry").
 */
function removerReferenciasPendentes(doc: PDFDocument) {
  const ctx = doc.context;
  const existentes = new Set(ctx.enumerateIndirectObjects().map(([ref]) => ref.toString()));
  const limpar = (obj: unknown) => {
    if (obj instanceof PDFArray) {
      for (let i = obj.size() - 1; i >= 0; i--) {
        const item = obj.get(i);
        if (item instanceof PDFRef && !existentes.has(item.toString())) obj.remove(i);
        else limpar(item);
      }
    } else if (obj instanceof PDFDict) {
      for (const [, valor] of obj.entries()) limpar(valor);
    }
  };
  for (const [, obj] of ctx.enumerateIndirectObjects()) limpar(obj);
}

export type DocumentoGerado = { nome: string; conteudo: Uint8Array };

function nomeDeArquivo(base: string, empresa: string): string {
  const limpo = empresa
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base}${limpo ? `-${limpo}` : ""}.pdf`;
}

export async function gerarDocumento(
  tipo: TipoDocumento,
  valores: Valores,
  empresa: string,
): Promise<DocumentoGerado> {
  if (tipo === "apresentacao") {
    return {
      nome: "Apresentacao-Softeum-Flow.pdf",
      conteudo: new Uint8Array(await lerArquivo(ARQUIVO_DO_MODELO.apresentacao)),
    };
  }
  if (tipo === "contrato") {
    return { nome: nomeDeArquivo("Contrato-Softeum-Flow", empresa), conteudo: await renderizarContrato(valores) };
  }
  const conteudo = await preencherFormulario(ARQUIVO_DO_MODELO[tipo], valores);
  return {
    nome: nomeDeArquivo(tipo === "comercial" ? "Proposta-Comercial-Softeum-Flow" : "Proposta-Tecnica-Softeum-Pedidos", empresa),
    conteudo,
  };
}
