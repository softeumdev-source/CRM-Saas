"use client";

import { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { traduzirErroDeAcesso } from "@/lib/erros";
import { ChevronUp, Loader2, Lock, Mail } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [modoRecuperar, setModoRecuperar] = useState(false);
  const [recuperado, setRecuperado] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setLoading(true);
    const supabase = createClient();

    if (modoRecuperar) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/redefinir-senha`,
      });
      setLoading(false);
      if (error) {
        // A frase do Supabase vem em ingles ("For security purposes, you can
        // only request this after 51 seconds.") e caia inteira dentro de um
        // aviso em portugues, na PRIMEIRA tela que qualquer pessoa ve.
        setErro(traduzirErroDeAcesso(error.message));
        return;
      }
      setRecuperado(true);
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    setLoading(false);
    if (error) {
      setErro("E-mail ou senha inválidos.");
      return;
    }
    router.push(searchParams.get("next") || "/inicio");
    router.refresh();
  };

  const campo =
    "foco h-12 w-full rounded-full bg-recuo pl-11 pr-4 text-corpo text-tinta placeholder:text-tinta-fraca ring-1 ring-transparent transition-[box-shadow] duration-150 ease-out hover:ring-fio-forte";

  return (
    <div className="flex min-h-screen flex-col bg-fundo">
      {/* ===== Área clara: marca grande + cartão de entrar ===== */}
      <header className="mx-auto flex h-18 w-full max-w-pagina items-center px-4 sm:px-6">
        <span className="inline-flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- PNG local do logo */}
          <img src="/logo-softeum.png" alt="" className="h-9 w-9" />
          <span className="flex flex-col leading-none">
            <span className="text-corpo-lg font-semibold tracking-tight">Softeum</span>
            <span className="text-rotulo font-medium text-tinta-suave">Sign</span>
          </span>
        </span>
        <Link href="/verificar" className="foco ml-auto rounded-full bg-superficie px-4.5 py-2 text-rotulo font-medium text-tinta shadow-cartao hover:bg-recuo">
          Verificar um documento
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-pagina flex-1 items-center gap-10 px-4 pb-12 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section className="surge">
          <p className="text-corpo-lg font-light text-tinta-suave">Assinatura eletrônica</p>
          <h2 className="mt-2 text-6xl font-light leading-[0.95] tracking-tight sm:text-8xl">
            Softeum
            <br />
            Sign
          </h2>
          <p className="mt-6 max-w-[40ch] text-xl font-light leading-snug text-tinta-suave">
            Envie qualquer PDF, marque onde cada pessoa assina e acompanhe tudo em tempo real.
          </p>
        </section>

        <section className="surge w-full max-w-md justify-self-center lg:justify-self-end" style={{ ["--atraso" as string]: "80ms" }}>
          <div className="rounded-3xl bg-superficie p-8 shadow-flutuante">
            <h1 className="text-4xl font-light tracking-tight text-tinta">{modoRecuperar ? "Recuperar senha" : "Entrar"}</h1>
            <p className="mt-1 text-rotulo text-tinta-suave">
              {modoRecuperar ? "Enviamos um link para você criar uma senha nova." : "Envie e acompanhe documentos para assinatura."}
            </p>

            {recuperado ? (
              <div className="mt-6 space-y-4">
                <p className="rounded-3xl bg-ok-fraco p-4 text-corpo text-ok">
                  Enviamos um link de redefinição de senha para <strong>{email}</strong>.
                </p>
                <button
                  onClick={() => {
                    setRecuperado(false);
                    setModoRecuperar(false);
                  }}
                  className="foco w-full rounded-full bg-acento-solido py-3 text-corpo font-semibold text-acento-tinta hover:bg-acento-solido-hover"
                >
                  Voltar ao login
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="login-email" className="mb-1 block pl-4 text-rotulo font-medium text-tinta-suave">
                    E-mail
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-fraca" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="você@softeum.com.br"
                      className={campo}
                    />
                  </div>
                </div>

                {!modoRecuperar && (
                  <div>
                    <label htmlFor="login-senha" className="mb-1 block pl-4 text-rotulo font-medium text-tinta-suave">
                      Senha
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-fraca" />
                      <input
                        id="login-senha"
                        type="password"
                        required
                        autoComplete="current-password"
                        value={senha}
                        onChange={(e) => setSenha(e.target.value)}
                        className={campo}
                      />
                    </div>
                  </div>
                )}

                {erro && <p className="rounded-full bg-risco-fraco px-4 py-2.5 text-rotulo font-medium text-risco">{erro}</p>}

                <button
                  type="submit"
                  disabled={loading}
                  className="foco flex w-full items-center justify-center gap-2 rounded-full bg-acento-solido py-3 text-corpo font-semibold text-acento-tinta transition-[background-color,transform] duration-150 ease-out hover:bg-acento-solido-hover active:scale-98 disabled:opacity-60"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {modoRecuperar ? "Enviar link de redefinição" : "Entrar"}
                </button>

                {/* Recuperar a senha é a saída de emergência: link discreto, não
                    um segundo botão disputando atenção com o "Entrar". */}
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setModoRecuperar((v) => !v)}
                    className="foco rounded-full px-3 py-1 text-rotulo font-medium text-tinta-suave hover:text-tinta hover:underline"
                  >
                    {modoRecuperar ? "Voltar ao login" : "Esqueci minha senha"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      </main>

      {/* ===== Faixa preta presa embaixo: o que o sistema faz ===== */}
      <section className="relative rounded-t-3xl bg-noite text-white ring-1 ring-noite-fio">
        <span className="absolute -top-3 left-1/2 flex h-6 w-14 -translate-x-1/2 items-center justify-center rounded-full bg-noite text-noite-tinta" aria-hidden>
          <ChevronUp className="h-3.5 w-3.5" />
        </span>
        <div className="mx-auto grid w-full max-w-pagina gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-end">
          <div>
            <p className="text-corpo font-medium">Prova de autenticidade</p>
            <p className="mt-2 max-w-[38ch] text-rotulo text-noite-tinta">
              Cada documento sai lacrado, com certificado de conclusão e trilha de auditoria — e qualquer pessoa confere pelo hash.
            </p>
            <p className="mt-6 text-[11px] text-noite-tinta">MP 2.200-2/2001 · Lei 14.063/2020</p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              { titulo: "Envie", texto: "Qualquer PDF, em minutos", forma: "" },
              { titulo: "Assine", texto: "No computador ou no celular", forma: "forma-2" },
              { titulo: "Verifique", texto: "Autenticidade por hash", forma: "forma-3" },
            ].map((c) => (
              <div key={c.titulo} className={`cartao-brilho ${c.forma} flex aspect-[4/3] flex-col justify-between rounded-3xl p-4 sm:aspect-[5/4]`}>
                <span className="text-corpo-lg font-light">{c.titulo}</span>
                <span className="w-fit rounded-full bg-black/30 px-2.5 py-1 text-[11px] backdrop-blur">{c.texto}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
