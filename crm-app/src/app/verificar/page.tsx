import type { Metadata } from "next";
import Link from "next/link";
import { Verificador } from "@/components/verificar/Verificador";
import { Logo } from "@/components/app/Cabecalho";

export const metadata: Metadata = { title: "Verificar autenticidade" };

export default function Verificar() {
  return (
    <div className="min-h-screen bg-fundo">
      {/* Topo claro, como o do app e o da tela de assinatura. */}
      <header className="sticky top-0 z-40 bg-fundo/80 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-pagina items-center gap-4 px-4 sm:px-6">
          <Link href="/inicio" className="foco rounded-lg"><Logo /></Link>
          <Link href="/inicio" className="foco ml-auto rounded-full bg-superficie px-4.5 py-2 text-rotulo font-medium text-tinta shadow-cartao hover:bg-recuo">
            Entrar no Softeum Sign
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-pagina px-4 pb-16 pt-4 sm:px-6">
        <Verificador />
      </main>
    </div>
  );
}
