import { Dancing_Script, Great_Vibes, Caveat, Homemade_Apple } from "next/font/google";

/**
 * As fontes cursivas da assinatura DIGITADA. A pessoa escolhe um estilo e o
 * nome é desenhado num canvas e vira PNG — o PDF final recebe sempre imagem,
 * então o servidor não precisa ter essas fontes.
 */
const f1 = Dancing_Script({ subsets: ["latin"], variable: "--font-assinatura-1", weight: ["600"] });
const f2 = Great_Vibes({ subsets: ["latin"], variable: "--font-assinatura-2", weight: ["400"] });
const f3 = Caveat({ subsets: ["latin"], variable: "--font-assinatura-3", weight: ["600"] });
const f4 = Homemade_Apple({ subsets: ["latin"], variable: "--font-assinatura-4", weight: ["400"] });

export const FONTES_DE_ASSINATURA_CLASSES = [f1.variable, f2.variable, f3.variable, f4.variable].join(" ");

export const FONTES_DE_ASSINATURA = [
  { id: "f1", nome: "Clássica", familia: f1.style.fontFamily, peso: 600 },
  { id: "f2", nome: "Elegante", familia: f2.style.fontFamily, peso: 400 },
  { id: "f3", nome: "Manuscrita", familia: f3.style.fontFamily, peso: 600 },
  { id: "f4", nome: "Caneta", familia: f4.style.fontFamily, peso: 400 },
] as const;
