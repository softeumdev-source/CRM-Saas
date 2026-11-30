"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Mail, Send, User, UserPlus, Users, CheckCircle2, AlertTriangle } from "lucide-react";
import { Alerta, Botao, Campo, Entrada, Selecao } from "@/components/ui";
import { ROTULO_PAPEL_USUARIO } from "@/lib/types";
import { iniciais } from "@/components/documentos/Status";

type Props = {
  abaInicial: string;
  erroGoogle: string | null;
  eu: { nome: string; email: string; admin: boolean };
  empresa: string;
  equipe: { id: string; nome: string; email: string; role: string; ativo: boolean | null }[];
  convites: { id: string; email: string; role: string; status: string; criado_em: string | null }[];
  email: {
    caixa: { email: string; nome: string | null } | null;
    minhaConexao: { email: string; podeEnviar: boolean } | null;
    googleDisponivel: boolean;
    resend: boolean;
  };
};

const ABAS = [
  { id: "perfil", rotulo: "Meu perfil", icone: User },
  { id: "empresa", rotulo: "Empresa", icone: Building2 },
  { id: "equipe", rotulo: "Equipe", icone: Users },
  { id: "email", rotulo: "Envio de e-mails", icone: Mail },
];

async function patch(corpo: unknown) {
  const r = await fetch("/api/configuracoes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Falha ao salvar.");
}

export function Configuracoes(p: Props) {
  const router = useRouter();
  const [aba, setAba] = useState(ABAS.some((a) => a.id === p.abaInicial) ? p.abaInicial : "perfil");
  const [nome, setNome] = useState(p.eu.nome);
  const [empresa, setEmpresa] = useState(p.empresa);
  const [convite, setConvite] = useState({ nome: "", email: "", role: "vendedor" });
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ tom: "ok" | "risco"; texto: string } | null>(
    p.erroGoogle ? { tom: "risco", texto: `A conexão com o Google falhou: ${p.erroGoogle}` } : null,
  );

  const rodar = async (f: () => Promise<string>) => {
    setOcupado(true);
    setAviso(null);
    try {
      setAviso({ tom: "ok", texto: await f() });
      router.refresh();
    } catch (e) {
      setAviso({ tom: "risco", texto: e instanceof Error ? e.message : "Falha." });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-pagina gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[240px_1fr]">
      <aside>
        <h1 className="mb-3 px-3 text-titulo font-semibold">Configurações</h1>
        <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Seções">
          {ABAS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => { setAba(a.id); setAviso(null); }}
              aria-current={aba === a.id ? "true" : undefined}
              className={`foco flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-corpo ${aba === a.id ? "bg-acento-fraco font-semibold text-acento" : "text-tinta-suave hover:bg-recuo hover:text-tinta"}`}
            >
              <a.icone className="h-4 w-4" aria-hidden /> {a.rotulo}
            </button>
          ))}
        </nav>
      </aside>

      <section className="min-w-0 max-w-leitura">
        {aviso && <Alerta tom={aviso.tom} className="mb-4" urgente={aviso.tom === "risco"}>{aviso.texto}</Alerta>}

        {aba === "perfil" && (
          <div className="entra-aba rounded-2xl border border-fio bg-superficie p-6 shadow-cartao">
            <h2 className="text-corpo-lg font-semibold">Meu perfil</h2>
            <p className="mt-1 text-corpo text-tinta-suave">Seu nome aparece nos e-mails como remetente (“{nome || "Você"} via Softeum Sign”).</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Nome">{(x) => <Entrada {...x} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
              <Campo rotulo="E-mail" dica="É o e-mail de acesso; não muda por aqui.">{(x) => <Entrada {...x} value={p.eu.email} disabled />}</Campo>
            </div>
            <Botao className="mt-5" variante="primario" carregando={ocupado} onClick={() => rodar(async () => { await patch({ nome }); return "Perfil salvo."; })}>Salvar</Botao>
          </div>
        )}

        {aba === "empresa" && (
          <div className="entra-aba rounded-2xl border border-fio bg-superficie p-6 shadow-cartao">
            <h2 className="text-corpo-lg font-semibold">Empresa</h2>
            <p className="mt-1 text-corpo text-tinta-suave">O nome da empresa aparece para quem assina e no certificado de conclusão.</p>
            <Campo rotulo="Nome da empresa" className="mt-5 max-w-md">
              {(x) => <Entrada {...x} value={empresa} disabled={!p.eu.admin} onChange={(e) => setEmpresa(e.target.value)} />}
            </Campo>
            {p.eu.admin ? (
              <Botao className="mt-5" variante="primario" carregando={ocupado} onClick={() => rodar(async () => { await patch({ empresa }); return "Empresa salva."; })}>Salvar</Botao>
            ) : (
              <p className="mt-3 text-rotulo text-tinta-fraca">Só administradores alteram estes dados.</p>
            )}
          </div>
        )}

        {aba === "equipe" && (
          <div className="entra-aba flex flex-col gap-6">
            <div className="rounded-2xl border border-fio bg-superficie shadow-cartao">
              <div className="border-b border-fio px-6 py-4">
                <h2 className="text-corpo-lg font-semibold">Equipe</h2>
                <p className="text-rotulo text-tinta-suave">Todos da equipe veem e acompanham os envelopes da empresa.</p>
              </div>
              <ul className="divide-y divide-fio">
                {p.equipe.map((u) => (
                  <li key={u.id} className="flex items-center gap-3 px-6 py-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-noite text-rotulo font-semibold text-white">{iniciais(u.nome)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-corpo font-medium">{u.nome}</p>
                      <p className="truncate text-rotulo text-tinta-suave">{u.email}</p>
                    </div>
                    <span className="text-rotulo text-tinta-suave">{ROTULO_PAPEL_USUARIO[u.role] || u.role}</span>
                  </li>
                ))}
                {p.convites.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-6 py-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-recuo text-tinta-fraca"><Send className="h-4 w-4" aria-hidden /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-corpo">{c.email}</p>
                      <p className="text-rotulo text-alerta">Convite pendente</p>
                    </div>
                    <Botao tamanho="sm" variante="sutil" onClick={() => rodar(async () => {
                      const r = await fetch("/api/equipe/reenviar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conviteId: c.id }) });
                      const j = await r.json();
                      if (!r.ok) throw new Error(j.error || "Falha.");
                      return j.emailEnviado ? "Convite reenviado." : `Não foi possível enviar o e-mail. Link: ${j.link}`;
                    })}>Reenviar</Botao>
                  </li>
                ))}
              </ul>
            </div>
            {p.eu.admin && (
              <div className="rounded-2xl border border-fio bg-superficie p-6 shadow-cartao">
                <h2 className="text-corpo-lg font-semibold">Convidar pessoa</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_180px]">
                  <Campo rotulo="Nome">{(x) => <Entrada {...x} value={convite.nome} onChange={(e) => setConvite({ ...convite, nome: e.target.value })} />}</Campo>
                  <Campo rotulo="E-mail">{(x) => <Entrada {...x} type="email" value={convite.email} onChange={(e) => setConvite({ ...convite, email: e.target.value })} />}</Campo>
                  <Campo rotulo="Papel">
                    {(x) => (
                      <Selecao {...x} value={convite.role} onChange={(e) => setConvite({ ...convite, role: e.target.value })}>
                        <option value="vendedor">Membro</option>
                        <option value="admin">Administrador</option>
                      </Selecao>
                    )}
                  </Campo>
                </div>
                <Botao className="mt-5" variante="primario" icone={UserPlus} carregando={ocupado} onClick={() => rodar(async () => {
                  const r = await fetch("/api/equipe/convidar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(convite) });
                  const j = await r.json();
                  if (!r.ok) throw new Error(j.error || "Falha.");
                  setConvite({ nome: "", email: "", role: "vendedor" });
                  return j.emailEnviado ? "Convite enviado por e-mail." : `Convite criado, mas o e-mail não saiu. Envie este link: ${j.link}`;
                })}>Enviar convite</Botao>
              </div>
            )}
          </div>
        )}

        {aba === "email" && (
          <div className="entra-aba rounded-2xl border border-fio bg-superficie p-6 shadow-cartao">
            <h2 className="text-corpo-lg font-semibold">Envio de e-mails</h2>
            <p className="mt-1 text-corpo text-tinta-suave">
              Convites de assinatura, lembretes e a via final saem pela caixa Gmail conectada da empresa. Sem ela, saem pelo serviço de e-mail do sistema.
            </p>
            <div className="mt-5 grid gap-3">
              <div className="flex items-start gap-3 rounded-xl bg-recuo p-4">
                {p.email.caixa ? <CheckCircle2 className="h-5 w-5 shrink-0 text-ok" aria-hidden /> : <AlertTriangle className="h-5 w-5 shrink-0 text-alerta" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <p className="text-corpo font-semibold">{p.email.caixa ? `Enviando por ${p.email.caixa.email}` : "Nenhuma caixa Gmail definida"}</p>
                  <p className="text-rotulo text-tinta-suave">
                    {p.email.caixa
                      ? `Os destinatários veem “${p.email.caixa.nome || "Softeum"}” como remetente.`
                      : p.email.resend
                        ? "Os e-mails estão saindo pelo serviço do sistema (Resend)."
                        : "Atenção: nenhum serviço de e-mail configurado. Use “Copiar link” no envelope para enviar à mão."}
                  </p>
                </div>
              </div>
              {p.email.googleDisponivel && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-fio p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-corpo font-medium">Sua conta Google</p>
                    <p className="text-rotulo text-tinta-suave">
                      {p.email.minhaConexao ? `${p.email.minhaConexao.email}${p.email.minhaConexao.podeEnviar ? " · pode enviar e-mails" : " · sem permissão de envio"}` : "Não conectada"}
                    </p>
                  </div>
                  <a href="/api/google/conectar?escopo=gmail" className="foco rounded-xl bg-recuo px-4 py-2.5 text-rotulo font-semibold text-tinta hover:bg-fio">
                    {p.email.minhaConexao ? "Reconectar" : "Conectar Gmail"}
                  </a>
                  {p.eu.admin && p.email.minhaConexao?.podeEnviar && (
                    <Botao variante="primario" carregando={ocupado} onClick={() => rodar(async () => { await patch({ usar_minha_caixa: true }); return "Sua caixa passou a enviar os e-mails da empresa."; })}>
                      Usar minha caixa para enviar
                    </Botao>
                  )}
                  {p.eu.admin && p.email.caixa && (
                    <Botao variante="sutil" carregando={ocupado} onClick={() => rodar(async () => { await patch({ usar_minha_caixa: false }); return "Caixa desconectada do envio."; })}>
                      Parar de usar Gmail
                    </Botao>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
