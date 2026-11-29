import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { CampoAssinatura } from "@/lib/types";

/**
 * A página de assinaturas, como no Softeum CRM: ninguém precisa abrir o
 * documento e escolher onde cada pessoa assina. Ao enviar o contrato, o sistema
 * acrescenta UMA página ao final com um quadro por signatário, na ordem em que
 * assinam, e devolve os campos já posicionados nesses quadros.
 *
 * Os campos usam as frações da página (0 a 1) que o carimbo
 * (`api/assinar/[token]`) e o visualizador do cliente já entendem.
 */
export type SignatarioDaPagina = { ordem: number; nome: string; email: string; papel: "softeum" | "cliente" };

const A4: [number, number] = [595.28, 841.89];
const MARGEM = 56;
const ALTURA_DO_QUADRO = 96;
const ESPACO = 18;
const AREA_DA_ASSINATURA = { largura: 250, altura: 56 };

/** Helvetica só conhece WinAnsi: o que estiver fora vira "?" em vez de derrubar o envio. */
function seguro(texto: string): string {
  return texto.replace(/[^\x20-\x7E -ÿ]/g, "?");
}

export async function acrescentarPaginaDeAssinaturas(
  pdf: Uint8Array,
  signatarios: SignatarioDaPagina[],
  titulo: string,
): Promise<{ pdf: Uint8Array; campos: CampoAssinatura[] }> {
  const doc = await PDFDocument.load(pdf);
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const ordenados = [...signatarios].sort((a, b) => a.ordem - b.ordem);

  const campos: CampoAssinatura[] = [];
  let pagina = doc.addPage(A4);
  let y = A4[1] - MARGEM;

  const cabecalho = () => {
    pagina.drawText("Assinaturas", { x: MARGEM, y: y - 18, size: 18, font: negrito, color: rgb(0.06, 0.09, 0.16) });
    pagina.drawText(seguro(titulo), { x: MARGEM, y: y - 38, size: 10, font: fonte, color: rgb(0.39, 0.45, 0.55) });
    y -= 70;
  };
  cabecalho();

  for (const s of ordenados) {
    if (y - ALTURA_DO_QUADRO < MARGEM) {
      pagina = doc.addPage(A4);
      y = A4[1] - MARGEM;
      cabecalho();
    }
    const topo = y;
    const base = y - ALTURA_DO_QUADRO;
    const largura = A4[0] - MARGEM * 2;

    pagina.drawRectangle({
      x: MARGEM,
      y: base,
      width: largura,
      height: ALTURA_DO_QUADRO,
      borderColor: rgb(0.85, 0.87, 0.9),
      borderWidth: 1,
    });

    // À esquerda: quem é. À direita: onde a assinatura entra, sobre a linha.
    const papel = s.papel === "softeum" ? "Contratada" : "Contratante";
    pagina.drawText(papel.toUpperCase(), { x: MARGEM + 16, y: topo - 24, size: 8, font: negrito, color: rgb(0.15, 0.39, 0.92) });
    pagina.drawText(seguro(s.nome), { x: MARGEM + 16, y: topo - 42, size: 12, font: negrito, color: rgb(0.06, 0.09, 0.16) });
    pagina.drawText(seguro(s.email), { x: MARGEM + 16, y: topo - 58, size: 9, font: fonte, color: rgb(0.39, 0.45, 0.55) });

    const xAss = MARGEM + largura - AREA_DA_ASSINATURA.largura - 16;
    const yLinha = base + 22;
    pagina.drawLine({
      start: { x: xAss, y: yLinha },
      end: { x: xAss + AREA_DA_ASSINATURA.largura, y: yLinha },
      thickness: 0.8,
      color: rgb(0.58, 0.64, 0.72),
    });
    pagina.drawText("Assinatura", { x: xAss, y: yLinha - 12, size: 8, font: fonte, color: rgb(0.58, 0.64, 0.72) });

    const yArea = yLinha + 2; // a área fica logo acima da linha
    campos.push({
      id: `auto-${s.ordem}`,
      signatario_ordem: s.ordem,
      tipo: "assinatura",
      documento: "comercial",
      pagina: doc.getPageCount(),
      x: xAss / A4[0],
      // `y` é medido do TOPO da página, como no editor antigo.
      y: (A4[1] - (yArea + AREA_DA_ASSINATURA.altura)) / A4[1],
      largura: AREA_DA_ASSINATURA.largura / A4[0],
      altura: AREA_DA_ASSINATURA.altura / A4[1],
    });

    y = base - ESPACO;
  }

  return { pdf: await doc.save(), campos };
}
