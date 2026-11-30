import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { erro, sessaoComAdmin } from "@/lib/assinatura/acesso";
import { BUCKET, registrarEvento } from "@/lib/assinatura/servidor";

const LIMITE = 25 * 1024 * 1024;

/**
 * Passo 1 do upload: cria o rascunho e devolve uma URL assinada para o
 * navegador mandar o PDF direto ao armazenamento (sem passar pelo limite de
 * corpo da função). O passo 2 é `/api/documentos/[id]/processar`.
 */
export async function POST(request: Request) {
  const s = await sessaoComAdmin();
  if (!s.ok) return s.resposta;
  const { ctx, admin } = s;

  const body = await request.json().catch(() => ({}));
  const nomeArquivo = String(body.arquivo_nome || "").trim().slice(0, 200);
  const tamanho = Number(body.tamanho || 0);
  const titulo = String(body.titulo || "").trim().slice(0, 200) || nomeArquivo.replace(/\.pdf$/i, "");

  if (!nomeArquivo.toLowerCase().endsWith(".pdf")) return erro("Envie um arquivo PDF.");
  if (tamanho > LIMITE) return erro("O PDF passa de 25 MB. Reduza o arquivo e tente de novo.");

  const id = randomUUID();
  const caminho = `${ctx.usuario.tenant_id}/${id}/original.pdf`;

  const { error: erroInsert } = await admin.from("assin_documentos").insert({
    id,
    tenant_id: ctx.usuario.tenant_id,
    criado_por: ctx.usuario.id,
    titulo: titulo || "Documento sem título",
    arquivo_nome: nomeArquivo,
    arquivo_path: caminho,
    arquivo_tamanho: tamanho || null,
  });
  if (erroInsert) return erro(`Não foi possível criar o documento: ${erroInsert.message}`, 500);

  const { data: upload, error: erroUrl } = await admin.storage.from(BUCKET).createSignedUploadUrl(caminho);
  if (erroUrl || !upload) {
    await admin.from("assin_documentos").delete().eq("id", id);
    return erro(`Armazenamento indisponível: ${erroUrl?.message || "sem URL"}`, 500);
  }

  await registrarEvento(admin, {
    documento_id: id,
    usuario_id: ctx.usuario.id,
    tipo: "criado",
    descricao: `Envelope criado por ${ctx.usuario.nome} com o arquivo ${nomeArquivo}`,
  });

  return NextResponse.json({ id, caminho, token: upload.token, bucket: BUCKET });
}
