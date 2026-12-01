import type { Metadata } from "next";
import Link from "next/link";
import { Verificador } from "@/components/verificar/Verificador";
import { Logo } from "@/components/app/Cabecalho";

export const metadata: Metadata = { title: "Verificar autenticidade" };

export default function Verificar() {
  return (
    <div className="min-h-screen bg-fundo">
      <header className="border-b border-fio bg-superficie">
        <div className="mx-auto flex h-16 max-w-pagina items-center px-4 sm:px-6">
          <Link href="/inicio" className="foco rounded-lg"><Logo /></Link>
        </div>
      </header>
      <main className="mx-auto max-w-leitura px-4 py-10 sm:px-6">
        <h1 className="text-5xl font-light leading-none tracking-tight">Verificar um documento</h1>
        <p className="mt-2 max-w-[62ch] text-corpo text-tinta-suave">
          Confira se um PDF foi assinado pelo Softeum Sign e se não foi alterado depois. O arquivo é lido só no seu navegador:
          calculamos a impressão digital (SHA-256) e comparamos com o registro do envelope.
        </p>
        <Verificador />
      </main>
    </div>
  );
}
