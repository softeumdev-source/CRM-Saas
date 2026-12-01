"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, LogOut, Moon, Plus, Settings, ShieldCheck, Sun } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ModalNovoDocumento } from "@/components/documentos/Upload";
import { iniciais } from "@/components/documentos/Status";

const ABAS = [
  { href: "/inicio", rotulo: "Início" },
  { href: "/documentos", rotulo: "Documentos" },
  { href: "/verificar", rotulo: "Verificar" },
  { href: "/configuracoes", rotulo: "Configurações" },
];

export function Logo({ claro = false }: { claro?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- PNG local do logo */}
      <img src="/logo-softeum.png" alt="" className="h-9 w-9" />
      <span className={`flex flex-col leading-none ${claro ? "text-white" : "text-tinta"}`}>
        <span className="text-corpo-lg font-semibold tracking-tight">Softeum</span>
        <span className={`text-rotulo font-medium ${claro ? "text-marca-lilas" : "text-tinta-suave"}`}>Sign</span>
      </span>
    </span>
  );
}

function alternarTema() {
  const raiz = document.documentElement;
  const escuroAgora =
    raiz.dataset.theme === "dark" ||
    (!raiz.dataset.theme && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const novo = escuroAgora ? "light" : "dark";
  raiz.dataset.theme = novo;
  try {
    localStorage.setItem("tema", novo);
  } catch {}
}

export function Cabecalho({
  nome,
  email,
  empresa,
  pendentes,
}: {
  nome: string;
  email: string;
  empresa: string;
  pendentes: number;
}) {
  const caminho = usePathname();
  const router = useRouter();
  // A janela de upload fica aberta só na página em que foi aberta. O cabeçalho
  // não desmonta ao trocar de página, então guardar um booleano deixava a
  // janela por cima do editor, parada em "Abrindo o editor…", depois que o
  // upload terminava e o app já tinha navegado — parecia travado.
  const [novoEm, setNovoEm] = useState<string | null>(null);
  const novo = novoEm === caminho;
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const sair = async () => {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-40 bg-fundo/80 backdrop-blur-md">
      <div className="mx-auto flex h-18 max-w-pagina items-center gap-4 px-4 sm:px-6">
        <Link href="/inicio" className="foco shrink-0 rounded-lg" aria-label="Softeum Sign — início">
          <Logo />
        </Link>

        <nav className="mx-auto hidden items-center gap-1 rounded-full border border-fio bg-superficie p-1 shadow-cartao md:flex" aria-label="Principal">
          {ABAS.map((a) => {
            const ativa = caminho === a.href || caminho.startsWith(`${a.href}/`);
            return (
              <Link
                key={a.href}
                href={a.href}
                aria-current={ativa ? "page" : undefined}
                className={[
                  "foco flex items-center rounded-full px-4 py-1.5 text-rotulo font-medium transition-[background-color,color] duration-150 ease-out",
                  ativa ? "bg-acento-solido text-acento-tinta" : "text-tinta-suave hover:bg-recuo hover:text-tinta",
                ].join(" ")}
              >
                {a.rotulo}
                {a.href === "/documentos" && pendentes > 0 && (
                  <span className="ml-1.5 rounded-full bg-destaque px-1.5 text-[11px] font-semibold text-destaque-tinta tabular">
                    {pendentes}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <button
            type="button"
            onClick={alternarTema}
            title="Alternar tema claro/escuro"
            className="foco flex h-10 w-10 items-center justify-center rounded-full border border-fio bg-superficie text-tinta shadow-cartao transition-[border-color] duration-150 ease-out hover:border-fio-forte"
          >
            <Moon className="tema-lua h-4.5 w-4.5" aria-hidden />
            <Sun className="tema-sol h-4.5 w-4.5" aria-hidden />
            <span className="sr-only">Alternar tema claro/escuro</span>
          </button>
          <button
            type="button"
            onClick={() => setNovoEm(caminho)}
            className="foco inline-flex h-10 items-center gap-1.5 rounded-full bg-acento-solido px-4.5 text-corpo font-semibold text-acento-tinta transition-[background-color] duration-150 ease-out hover:bg-acento-solido-hover"
          >
            <Plus className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Novo envelope</span>
            <span className="sm:hidden">Novo</span>
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenu((m) => !m)}
              aria-expanded={menu}
              aria-haspopup="menu"
              className="foco flex items-center gap-1.5 rounded-full border border-fio bg-superficie p-0.5 pr-2 shadow-cartao hover:border-fio-forte"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-tinta text-rotulo font-semibold text-fundo">
                {iniciais(nome)}
              </span>
              <ChevronDown className="h-4 w-4 text-tinta-suave" aria-hidden />
              <span className="sr-only">Menu da conta</span>
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 top-12 w-64 overflow-hidden rounded-2xl border border-fio bg-superficie shadow-flutuante">
                <div className="border-b border-fio px-4 py-3">
                  <p className="truncate text-corpo font-semibold text-tinta">{nome}</p>
                  <p className="truncate text-rotulo text-tinta-suave">{email}</p>
                  {empresa && <p className="mt-0.5 truncate text-rotulo text-tinta-fraca">{empresa}</p>}
                </div>
                <div className="p-1.5">
                  {ABAS.map((a) => (
                    <Link key={a.href} href={a.href} role="menuitem" onClick={() => setMenu(false)} className="foco flex rounded-lg px-3 py-2 text-corpo text-tinta hover:bg-recuo md:hidden">
                      {a.rotulo}
                    </Link>
                  ))}
                  <Link href="/configuracoes" role="menuitem" onClick={() => setMenu(false)} className="foco flex items-center gap-2 rounded-lg px-3 py-2 text-corpo text-tinta hover:bg-recuo">
                    <Settings className="h-4 w-4 text-tinta-suave" aria-hidden /> Configurações
                  </Link>
                  <Link href="/verificar" role="menuitem" onClick={() => setMenu(false)} className="foco flex items-center gap-2 rounded-lg px-3 py-2 text-corpo text-tinta hover:bg-recuo">
                    <ShieldCheck className="h-4 w-4 text-tinta-suave" aria-hidden /> Verificar um PDF
                  </Link>
                  <button type="button" role="menuitem" onClick={alternarTema} className="foco flex w-full items-center gap-2 rounded-lg px-3 py-2 text-corpo text-tinta hover:bg-recuo">
                    <Moon className="h-4 w-4 text-tinta-suave" aria-hidden /> Alternar tema claro/escuro
                  </button>
                  <button type="button" role="menuitem" onClick={sair} className="foco flex w-full items-center gap-2 rounded-lg px-3 py-2 text-corpo text-risco hover:bg-risco-fraco">
                    <LogOut className="h-4 w-4" aria-hidden /> Sair
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <ModalNovoDocumento aberto={novo} aoFechar={() => setNovoEm(null)} />
    </header>
  );
}
