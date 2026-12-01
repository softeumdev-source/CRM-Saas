import Link from "next/link";
import { ChevronUp, Lock } from "lucide-react";

/**
 * A moldura das telas de acesso (login, redefinir senha, aceitar convite), no
 * desenho do Luma e com a mesma estrutura do app: área clara em cima — marca
 * grande à esquerda, o cartão do formulário à direita — e a faixa preta presa
 * embaixo com os três cartões com brilho.
 */
export function MolduraDeAcesso({
  sobretitulo,
  titulo,
  texto,
  children,
}: {
  sobretitulo: string;
  /** Linhas do título grande (cada item vira uma linha). */
  titulo: string[];
  texto: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-fundo">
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
          <p className="text-corpo-lg font-light text-tinta-suave">{sobretitulo}</p>
          <h2 className="mt-2 text-6xl font-light leading-[0.95] tracking-tight sm:text-8xl">
            {titulo.map((l, i) => (
              <span key={i} className="block">{l}</span>
            ))}
          </h2>
          <p className="mt-6 max-w-[40ch] text-xl font-light leading-snug text-tinta-suave">{texto}</p>
        </section>

        <section className="surge w-full max-w-md justify-self-center lg:justify-self-end" style={{ ["--atraso" as string]: "80ms" }}>
          <div className="rounded-3xl bg-superficie p-8 shadow-flutuante">{children}</div>
        </section>
      </main>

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

/** Classe do campo em pílula, com espaço para o ícone à esquerda. */
export const CAMPO_DE_ACESSO =
  "foco h-12 w-full rounded-full bg-recuo pl-11 pr-4 text-corpo text-tinta placeholder:text-tinta-fraca ring-1 ring-transparent transition-[box-shadow] duration-150 ease-out hover:ring-fio-forte";

/** Campo de senha em pílula, com o cadeado. */
export function CampoDeSenha({
  id,
  rotulo,
  valor,
  aoMudar,
  autoComplete = "new-password",
}: {
  id: string;
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  autoComplete?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block pl-4 text-rotulo font-medium text-tinta-suave">
        {rotulo}
      </label>
      <div className="relative">
        <Lock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-fraca" aria-hidden />
        <input id={id} type="password" required autoComplete={autoComplete} value={valor} onChange={(e) => aoMudar(e.target.value)} className={CAMPO_DE_ACESSO} />
      </div>
    </div>
  );
}

/** Os requisitos da senha nova como pontos (a faixa de pontos do Luma). */
export function RequisitosDaSenha({ senha, confirmar }: { senha: string; confirmar: string }) {
  const itens = [
    { ok: senha.length >= 8, rotulo: "8 caracteres ou mais" },
    { ok: senha.length > 0 && senha === confirmar, rotulo: "senhas iguais" },
  ];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 pl-4" aria-label="Requisitos da senha">
      {itens.map((r) => (
        <li key={r.rotulo} className={`flex items-center gap-1.5 text-rotulo ${r.ok ? "text-tinta" : "text-tinta-fraca"}`}>
          <span className={`h-2 w-2 rounded-full ${r.ok ? "bg-tinta" : "border border-fio-forte"}`} aria-hidden />
          {r.rotulo}
          <span className="sr-only">{r.ok ? "(atendido)" : "(pendente)"}</span>
        </li>
      ))}
    </ul>
  );
}
