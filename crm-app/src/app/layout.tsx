import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

// A fonte do Softeum CRM. Variavel (200–800), entao os pesos 510 e 590 do
// sistema de design existem de verdade, nao sao arredondados.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CRM Softeum",
  description: "CRM comercial da Softeum",
};

// Aplica o tema escolhido ANTES da primeira pintura. Sem isto, quem escolheu o
// escuro veria um clarão branco a cada carregamento até o React hidratar.
const SCRIPT_DO_TEMA = `try{var t=localStorage.getItem("tema");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      data-scroll-behavior="smooth"
      className={`${jakarta.variable} h-full`}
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
