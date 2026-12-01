"use client";

import { useState, use } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { traduzirErroDeAcesso } from "@/lib/erros";
import { Loader2, UserPlus } from "lucide-react";
import { CampoDeSenha, MolduraDeAcesso, RequisitosDaSenha } from "@/components/acesso/Moldura";

export default function AceitarConvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const router = useRouter();
  const [senha, setSenha] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);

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
    const { data, error } = await supabase.rpc("aceitar_convite", {
      p_token: token,
      p_nova_senha: senha,
    });
    if (error || !data || data.length === 0) {
      setLoading(false);
      // O `raise exception` do `aceitar_convite` chega aqui como frase de
      // banco: minuscula, sem acento e sem dizer o que fazer. Quem escreve
      // para a pessoa e esta linha, nao a funcao do Postgres.
      setErro(
        error?.message
          ? traduzirErroDeAcesso(error.message)
          : "Convite inválido ou expirado.",
      );
      return;
    }
    const emailAceito = data[0].email;
    setEmail(emailAceito);

    const { error: loginError } = await supabase.auth.signInWithPassword({
      email: emailAceito,
      password: senha,
    });
    setLoading(false);
    if (loginError) {
      router.push("/login");
      return;
    }
    router.push("/");
    router.refresh();
  };

  return (
    <MolduraDeAcesso
      sobretitulo="Convite para a equipe"
      titulo={["Bem-vindo", "à equipe"]}
      texto="Você foi convidado para o Softeum Sign. Crie sua senha e já comece a enviar documentos para assinatura."
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-recuo text-tinta">
        <UserPlus className="h-5 w-5" aria-hidden />
      </span>
      <h1 className="mt-4 text-4xl font-light tracking-tight text-tinta">Ative sua conta</h1>
      <p className="mt-1 text-rotulo text-tinta-suave">
        {email ? `Conta ${email} ativada!` : "Defina uma senha para ativar sua conta."}
      </p>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <CampoDeSenha id="convite-senha" rotulo="Senha" valor={senha} aoMudar={setSenha} />
        <CampoDeSenha id="convite-confirmar" rotulo="Confirmar senha" valor={confirmar} aoMudar={setConfirmar} />
        <RequisitosDaSenha senha={senha} confirmar={confirmar} />
        {erro && <p className="rounded-full bg-risco-fraco px-4 py-2.5 text-rotulo font-medium text-risco">{erro}</p>}
        <button
          type="submit"
          disabled={loading}
          className="foco flex w-full items-center justify-center gap-2 rounded-full bg-acento-solido py-3 text-corpo font-semibold text-acento-tinta transition-[background-color,transform] duration-150 ease-out hover:bg-acento-solido-hover active:scale-98 disabled:opacity-60"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Ativar minha conta
        </button>
      </form>
    </MolduraDeAcesso>
  );
}
