/**
 * Ferramentas de navegador para transformar a assinatura em PNG transparente,
 * recortado no traço. O PDF final recebe sempre uma imagem.
 */

const TINTA = "#0f1f6b";

/** Recorta as bordas transparentes de um canvas e devolve o PNG. */
export function aparar(canvas: HTMLCanvasElement, margem = 8): string | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const { width, height } = canvas;
  const dados = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (dados[(y * width + x) * 4 + 3] > 10) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  minX = Math.max(0, minX - margem);
  minY = Math.max(0, minY - margem);
  maxX = Math.min(width - 1, maxX + margem);
  maxY = Math.min(height - 1, maxY + margem);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const saida = document.createElement("canvas");
  // Limita o tamanho: a imagem vai no banco e no PDF.
  const escala = Math.min(1, 700 / w, 220 / h);
  saida.width = Math.max(1, Math.round(w * escala));
  saida.height = Math.max(1, Math.round(h * escala));
  saida.getContext("2d")!.drawImage(canvas, minX, minY, w, h, 0, 0, saida.width, saida.height);
  return saida.toDataURL("image/png");
}

export async function textoEmImagem(texto: string, familia: string, peso: number | string = 400): Promise<string | null> {
  const t = texto.trim();
  if (!t) return null;
  const fonte = `${peso} 96px ${familia}`;
  try {
    await document.fonts.load(fonte, t);
  } catch {}
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = fonte;
  const largura = Math.ceil(ctx.measureText(t).width) + 80;
  canvas.width = Math.min(2400, largura);
  canvas.height = 200;
  ctx.font = fonte;
  ctx.fillStyle = TINTA;
  ctx.textBaseline = "middle";
  ctx.fillText(t, 40, 105);
  return aparar(canvas);
}

/** Uma imagem enviada (foto da assinatura no papel) vira PNG sem o fundo branco. */
export async function arquivoEmImagem(arquivo: File): Promise<string | null> {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = falha;
      i.src = url;
    });
    const escala = Math.min(1, 1200 / img.width, 600 / img.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * escala);
    canvas.height = Math.round(img.height * escala);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < px.data.length; i += 4) {
      const brilho = (px.data[i] + px.data[i + 1] + px.data[i + 2]) / 3;
      if (brilho > 200) px.data[i + 3] = 0;
    }
    ctx.putImageData(px, 0, 0);
    return aparar(canvas);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function iniciaisDe(nome: string): string {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "";
  return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}
