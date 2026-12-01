"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { traduzirErroDeAcesso } from "@/lib/erros";
import Link from "next/link";
import { Loader2, KeyRound } from "lucide-react";
import { CampoDeSenha, MolduraDeAcesso, RequisitosDaSenha } from "@/components/acesso/Moldura";

export default function RedefinirSenhaPage() {
  const router = useRouter();
  const [senha, setSenha] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (senha.length < 8) {
      setErro("A senha deve ter ao menos 8 caracteres.");
      return;
    }
    if (senha !== confirmar) {
      setErro("As senhas não coincidem.");
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password: senha });
    setLoading(false);
    if (error) {
      // Sem sessao o `updateUser` devolve "Auth session missing!", que e
      // exatamente o que a pessoa ve quando o link do e-mail venceu ou ja foi
      // usado — o caso mais comum desta tela, e o mais mudo em ingles.
      setErro(traduzirErroDeAcesso(error.message));
      return;
    }
    router.push("/");
    router.refresh();
  };

  return (
    <MolduraDeAcesso
      sobretitulo="Recuperar acesso"
      titulo={["Nova", "senha"]}
      texto="Crie uma senha nova para voltar a enviar e acompanhar seus documentos."
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-recuo text-tinta">
        <KeyRound className="h-5 w-5" aria-hidden />
      </span>
      <h1 className="mt-4 text-4xl font-light tracking-tight text-tinta">Defina sua nova senha</h1>
      <p className="mt-1 text-rotulo text-tinta-suave">O link do e-mail vale por pouco tempo e só uma vez.</p>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <CampoDeSenha id="nova-senha" rotulo="Nova senha" valor={senha} aoMudar={setSenha} />
        <CampoDeSenha id="confirmar-senha" rotulo="Confirmar senha" valor={confirmar} aoMudar={setConfirmar} />
        <RequisitosDaSenha senha={senha} confirmar={confirmar} />
        {erro && <p className="rounded-full bg-risco-fraco px-4 py-2.5 text-rotulo font-medium text-risco">{erro}</p>}
        <button
          type="submit"
          disabled={loading}
          className="foco flex w-full items-center justify-center gap-2 rounded-full bg-acento-solido py-3 text-corpo font-semibold text-acento-tinta transition-[background-color,transform] duration-150 ease-out hover:bg-acento-solido-hover active:scale-98 disabled:opacity-60"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Salvar nova senha
        </button>
        <div className="flex justify-center">
          <Link href="/login" className="foco rounded-full px-3 py-1 text-rotulo font-medium text-tinta-suave hover:text-tinta hover:underline">
            Voltar ao login
          </Link>
        </div>
      </form>
    </MolduraDeAcesso>
  );
}
