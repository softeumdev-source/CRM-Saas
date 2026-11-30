import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Cabecalho } from "@/components/app/Cabecalho";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: usuario, error } = await supabase
    .from("usuarios")
    .select("id, nome, email, role, tenant:tenants!usuarios_tenant_id_fkey(nome)")
    .eq("id", user.id)
    .single();
  if (error) console.error("[layout] não foi possível carregar o usuário:", error.message);
  if (!usuario) redirect("/login");

  // Quantos documentos esperam a MINHA assinatura (aparece no menu).
  const { count } = await supabase
    .from("assin_destinatarios")
    .select("id, documento:assin_documentos!inner(status)", { count: "exact", head: true })
    .ilike("email", usuario.email)
    .in("status", ["pendente", "visualizado"])
    .neq("papel", "copia")
    .eq("documento.status", "enviado");

  const empresa = (usuario.tenant as unknown as { nome?: string } | null)?.nome || "";

  return (
    <div className="flex min-h-screen flex-col bg-fundo">
      <Cabecalho nome={usuario.nome} email={usuario.email} empresa={empresa} pendentes={count || 0} />
      <main className="flex-1">{children}</main>
    </div>
  );
}
