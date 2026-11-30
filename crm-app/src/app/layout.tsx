import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { FONTES_DE_ASSINATURA_CLASSES } from "@/lib/fontes";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Softeum Sign",
    template: "%s · Softeum Sign",
  },
  description: "Envie PDFs para assinatura eletrônica e acompanhe cada etapa.",
};

// Aplica o tema escolhido ANTES da primeira pintura (sem clarão branco).
const SCRIPT_DO_TEMA = `try{var t=localStorage.getItem("tema");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${jakarta.variable} ${FONTES_DE_ASSINATURA_CLASSES} h-full`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_DO_TEMA }} />
      </head>
      <body className="min-h-full flex flex-col font-sans antialiased bg-fundo text-tinta selection:bg-acento selection:text-acento-tinta">
        {children}
      </body>
    </html>
  );
}
