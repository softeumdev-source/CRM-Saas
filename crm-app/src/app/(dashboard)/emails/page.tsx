import { createClient } from "@/lib/supabase/server";
import { EmailsClient, type LinhaDeEmail } from "@/components/EmailsClient";

/**
 * Todos os e-mails do CRM numa tela só, como no Softeum CRM: os enviados (à mão
 * e pelo robô) e as respostas recebidas. A conversa completa, com responder e
 * anexos, continua na ficha do negócio — daqui se chega nela com um clique.
 *
 * Só o que de fato saiu ou chegou: rascunho cancelado e mensagem esperando
 * aprovação não são "e-mail trocado".
 */
export default async function EmailsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("mensagens")
    .select(
      "id, direcao, status, assunto, corpo, corpo_formato, automatica, passo_id, destino, criado_em, enviada_em, recebida_em, negocio:negocios(id, titulo), contato:contatos(nome, empresa, email)",
    )
    .eq("canal", "email")
    .in("status", ["enviada", "recebida", "falhou"])
    .order("criado_em", { ascending: false })
    .limit(400);

  return <EmailsClient mensagens={(data as LinhaDeEmail[] | null) ?? []} />;
}
