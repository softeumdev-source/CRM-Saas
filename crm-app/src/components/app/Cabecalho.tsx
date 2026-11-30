"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, LogOut, Moon, Plus, Settings, ShieldCheck } from "lucide-react";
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
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG local */}
      <img src="/logo.svg" alt="" className="h-8 w-8" />
      <span className={`text-corpo-lg font-semibold tracking-tight ${claro ? "text-white" : "text-tinta"}`}>
        Softeum <span className={claro ? "text-destaque" : "text-acento"}>Sign</span>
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
  const [novo, setNovo] = useState(false);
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
    <header className="sticky top-0 z-40 border-b border-fio bg-superficie/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-pagina items-center gap-4 px-4 sm:px-6">
        <Link href="/inicio" className="foco shrink-0 rounded-lg" aria-label="Softeum Sign — início">
          <Logo />
        </Link>

        <nav className="ml-2 hidden h-full items-stretch gap-1 md:flex" aria-label="Principal">
          {ABAS.map((a) => {
            const ativa = caminho === a.href || caminho.startsWith(`${a.href}/`);
            return (
              <Link
                key={a.href}
                href={a.href}
                aria-current={ativa ? "page" : undefined}
                className={[
                  "foco relative flex items-center px-3 text-corpo font-medium transition-[color] duration-150 ease-out",
                  ativa ? "text-tinta" : "text-tinta-suave hover:text-tinta",
                ].join(" ")}
              >
                {a.rotulo}
                {a.href === "/documentos" && pendentes > 0 && (
                  <span className="ml-1.5 rounded-full bg-destaque px-1.5 text-[11px] font-semibold text-destaque-tinta tabular">
                    {pendentes}
                  </span>
                )}
                {ativa && <span className="absolute inset-x-3 bottom-0 h-0.75 rounded-t-full bg-acento" aria-hidden />}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setNovo(true)}
            className="foco inline-flex items-center gap-1.5 rounded-lg bg-acento-solido px-3.5 py-2 text-corpo font-semibold text-acento-tinta transition-[background-color] duration-150 ease-out hover:bg-acento-solido-hover"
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
              className="foco flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 hover:bg-recuo"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-noite text-rotulo font-semibold text-white">
                {iniciais(nome)}
              </span>
              <ChevronDown className="h-4 w-4 text-tinta-suave" aria-hidden />
              <span className="sr-only">Menu da conta</span>
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 top-11 w-64 overflow-hidden rounded-xl border border-fio bg-superficie shadow-flutuante">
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
      <ModalNovoDocumento aberto={novo} aoFechar={() => setNovo(false)} />
    </header>
  );
}
