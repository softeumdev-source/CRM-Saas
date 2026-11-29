import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Navbar } from "@/components/Navbar";
import { createAdminClient, temServiceRole } from "@/lib/supabase/admin";
import { caixasDeSaida } from "@/lib/gmail/caixa";
import { buscarCotaDeEmail } from "@/lib/board";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // O `!usuarios_tenant_id_fkey` NÃO é enfeite: existem DUAS chaves
  // estrangeiras entre `usuarios` e `tenants` — `usuarios.tenant_id → tenants`
  // e `tenants.caixa_email_usuario_id → usuarios` (esta última acrescentada na
  // Fase 3a, para a caixa de e-mail do tenant). Com duas, o PostgREST recusa o
  // embed por ambiguidade (PGRST201) em vez de escolher uma.
  //
  // O estrago era total e mudo: `usuario` vinha nulo, o layout redirecionava
  // para `/login`, o middleware via a sessão VÁLIDA e devolvia para `/`, e o
  // navegador desistia com ERR_TOO_MANY_REDIRECTS. Nenhum erro em log nenhum —
  // `redirect()` não é exceção, e a autenticação estava perfeita o tempo todo.
  //
  // Nomear a chave desfaz a ambiguidade e prende esta consulta ao caminho certo
  // mesmo que apareça uma terceira FK amanhã.
  const { data: usuario, error: erroUsuario } = await supabase
    .from("usuarios")
    .select("*, tenant:tenants!usuarios_tenant_id_fkey(*)")
    .eq("id", user.id)
    .single();

  // O erro vai para o log do servidor antes do redirect. Sem isto, qualquer
  // falha nesta consulta vira "vá para o login" sem deixar rastro — que é
  // exatamente o que tornou este bug tão caro de achar.
  if (erroUsuario) {
    console.error("[layout] não foi possível carregar o usuário:", erroUsuario.message, erroUsuario.code);
  }

  if (!usuario) {
    redirect("/login");
  }

  // O rodapé do menu, como no Softeum CRM: a caixa de e-mail do time está
  // conectada? O robô de prospecção está ligado? A caixa é lida com o cliente
  // de servico porque a conexao Google de OUTRA pessoa (a dona da caixa) não é
  // visível ao vendedor pela RLS — e ele também precisa saber se o e-mail sai.
  const [caixas, cota] = await Promise.all([
    usuario.tenant_id && temServiceRole()
      ? caixasDeSaida(createAdminClient(), [usuario.tenant_id]).catch(() => null)
      : Promise.resolve(null),
    buscarCotaDeEmail(supabase).catch(() => null),
  ]);
  const estado = {
    emailConectado: caixas ? caixas.has(usuario.tenant_id!) : null,
    roboLigado: cota ? !cota.pausado : null,
  };

  return (
    // A MOLDURA do Softeum CRM: o menu vive no marinho e a area de trabalho e
    // um painel arredondado por cima dele, com 8px de moldura em volta. No
    // celular (abaixo de `lg`) o menu vira uma faixa no topo e o painel ocupa
    // a tela inteira — 232px de menu num telefone nao deixariam board nenhum.
    <div className="h-screen overflow-hidden bg-moldura text-tinta flex flex-col lg:flex-row font-sans">
      <Navbar usuario={usuario} estado={estado} />
      <main className="flex-1 min-h-0 min-w-0 flex flex-col overflow-y-auto bg-fundo lg:my-2 lg:mr-2 lg:rounded-2xl">
        {children}
      </main>
    </div>
  );
}
