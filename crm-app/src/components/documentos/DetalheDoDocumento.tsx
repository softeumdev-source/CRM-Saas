"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BellRing,
  Ban,
  Copy,
  Download,
  FileCheck2,
  Link2,
  PenLine,
  Pencil,
  UserPlus,
  CheckCircle2,
  History,
  Users,
  Eye,
  Send,
  XCircle,
  KeyRound,
  ShieldCheck,
} from "lucide-react";
import type { Campo as CampoT, Destinatario, Documento, Evento } from "@/lib/types";
import { ROTULO_PAPEL_DESTINATARIO, ROTULO_TIPO_CAMPO, corDoDestinatario, type PapelDestinatario, type TipoCampo } from "@/lib/types";
import { Avatar, Progresso, SeloDoDestinatario, SeloDoDocumento } from "@/components/documentos/Status";
import { DocumentoPdf } from "@/components/pdf/DocumentoPdf";
import { ICONE_CAMPO } from "@/components/preparar/icones";
import { Abas, Alerta, AreaTexto, Botao, Campo, Entrada, Modal, PainelDaAba, Selecao } from "@/components/ui";
import { useSincronizacao } from "@/lib/supabase/realtime";

function dataHora(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

async function chamar(url: string, corpo?: unknown, metodo = "POST") {
  const r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Falha na operação.");
  return j;
}

const ICONE_EVENTO: Record<string, React.ComponentType<{ className?: string }>> = {
  criado: FileCheck2,
  enviado: Send,
  email: Send,
  lembrete: BellRing,
  visualizado: Eye,
  assinado: PenLine,
  aprovado: CheckCircle2,
  concluido: CheckCircle2,
  recusado: XCircle,
  cancelado: Ban,
  corrigido: Pencil,
  adicionado: UserPlus,
  expirado: History,
  baixado: Download,
  codigo: KeyRound,
};

export function DetalheDoDocumento({
  documento: d,
  destinatarios,
  campos,
  eventos,
  meuEmail,
  remetente,
}: {
  documento: Documento;
  destinatarios: Destinatario[];
  campos: CampoT[];
  eventos: Evento[];
  meuEmail: string;
  remetente: string;
}) {
  const router = useRouter();
  const recemEnviado = useSearchParams().get("enviado") === "1";
  const [aba, setAba] = useState("pessoas");
  const [aviso, setAviso] = useState<{ tom: "ok" | "risco"; texto: string } | null>(recemEnviado ? { tom: "ok", texto: "Envelope enviado! Os destinatários já receberam o e-mail." } : null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [cancelar, setCancelar] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [incluir, setIncluir] = useState(false);
  const [novo, setNovo] = useState({ nome: "", email: "", papel: "assinar" as PapelDestinatario, codigo_acesso: "" });
  const [corrigir, setCorrigir] = useState<Destinatario | null>(null);
  const [correcao, setCorrecao] = useState({ nome: "", email: "" });
  const [erroModal, setErroModal] = useState<string | null>(null);

  useSincronizacao(() => router.refresh(), {
    canal: `envelope-${d.id}`,
    tabelas: [
      { tabela: "assin_documentos", filtro: `id=eq.${d.id}` },
      { tabela: "assin_destinatarios", filtro: `documento_id=eq.${d.id}` },
    ],
  });

  const emAndamento = d.status === "enviado";
  const participantes = destinatarios.filter((x) => x.papel !== "copia");
  const feitos = participantes.filter((x) => x.status === "assinado").length;
  const minha = destinatarios.find((x) => x.email.toLowerCase() === meuEmail.toLowerCase() && x.papel !== "copia" && (x.status === "pendente" || x.status === "visualizado"));

  const acao = async (chave: string, f: () => Promise<string>) => {
    setOcupado(chave);
    try {
      const texto = await f();
      setAviso({ tom: "ok", texto });
      router.refresh();
    } catch (e) {
      setAviso({ tom: "risco", texto: e instanceof Error ? e.message : "Falha." });
    } finally {
      setOcupado(null);
    }
  };

  const copiarLink = async (x: Destinatario) => {
    await navigator.clipboard.writeText(`${window.location.origin}/assinar/${x.token}`);
    setAviso({ tom: "ok", texto: `Link de ${x.nome} copiado. Ele é pessoal: envie só para essa pessoa.` });
  };

  const urlPdf = d.status === "concluido" && d.assinado_path ? `/api/documentos/${d.id}/arquivo?tipo=assinado` : `/api/documentos/${d.id}/arquivo`;

  return (
    <div className="mx-auto max-w-pagina px-4 py-6 sm:px-6">
      <Link href="/documentos" className="foco inline-flex items-center gap-1 rounded-lg px-2 py-1 text-rotulo font-medium text-tinta-suave hover:bg-recuo hover:text-tinta">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Envelopes
      </Link>

      <header className="mt-3 flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-4xl font-light leading-tight tracking-tight">{d.titulo}</h1>
            <SeloDoDocumento status={d.status} />
          </div>
          <p className="mt-1 text-rotulo text-tinta-suave">
            ID {d.id.toUpperCase()} · De {remetente} · Enviado em {dataHora(d.enviado_em)}
            {d.expira_em && emAndamento ? ` · Expira em ${new Date(d.expira_em).toLocaleDateString("pt-BR")}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {minha && (
            <Link href={`/assinar/${minha.token}`} className="foco inline-flex items-center gap-2 rounded-full bg-destaque px-4 py-2.5 text-rotulo font-semibold text-destaque-tinta hover:bg-destaque-hover">
              <PenLine className="h-4 w-4" aria-hidden /> Assinar agora
            </Link>
          )}
          {d.status === "concluido" && (
            <a href={`/api/documentos/${d.id}/arquivo?tipo=assinado&baixar=1`} className="foco inline-flex items-center gap-2 rounded-xl bg-acento-solido px-4 py-2.5 text-rotulo font-semibold text-acento-tinta hover:bg-acento-solido-hover">
              <Download className="h-4 w-4" aria-hidden /> Baixar assinado
            </a>
          )}
          {emAndamento && (
            <>
              <Botao icone={BellRing} carregando={ocupado === "lembrar"} onClick={() => acao("lembrar", async () => {
                const r = await chamar(`/api/documentos/${d.id}/lembrete`);
                return `Lembrete enviado para ${r.enviados} pessoa(s).${r.falhas?.length ? ` Falhas: ${r.falhas.join("; ")}` : ""}`;
              })}>
                Lembrar
              </Botao>
              <Botao icone={UserPlus} onClick={() => { setErroModal(null); setIncluir(true); }}>Adicionar pessoa</Botao>
            </>
          )}
          <a href={`/api/documentos/${d.id}/arquivo?baixar=1`} className="foco inline-flex items-center gap-2 rounded-xl bg-recuo px-4 py-2.5 text-rotulo font-semibold text-tinta hover:bg-fio">
            <Download className="h-4 w-4" aria-hidden /> Original
          </a>
          <Botao icone={Copy} carregando={ocupado === "duplicar"} onClick={() => acao("duplicar", async () => {
            const r = await chamar(`/api/documentos/${d.id}/duplicar`);
            router.push(`/documentos/${r.id}/preparar`);
            return "Cópia criada.";
          })}>
            Usar novamente
          </Botao>
          {emAndamento && (
            <Botao variante="perigo" icone={Ban} onClick={() => { setErroModal(null); setCancelar(true); }}>Cancelar</Botao>
          )}
        </div>
      </header>

      {aviso && (
        <Alerta tom={aviso.tom} className="mt-4" urgente={aviso.tom === "risco"}>
          {aviso.texto}
        </Alerta>
      )}
      {d.status === "cancelado" && d.motivo_cancelamento && (
        <Alerta tom="neutro" titulo="Envelope cancelado" className="mt-4">{d.motivo_cancelamento}</Alerta>
      )}
      {destinatarios.filter((x) => x.status === "recusado").map((x) => (
        <Alerta key={x.id} tom="risco" titulo={`${x.nome} recusou assinar`} className="mt-4">{x.motivo_recusa}</Alerta>
      ))}

      <div className="mt-6 grid gap-6 lg:grid-cols-[400px_1fr]">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:h-fit">
          <div className="rounded-2xl border border-fio bg-superficie p-4 shadow-cartao">
            <Progresso feitos={feitos} total={participantes.length} />
            {d.status === "concluido" && (
              <p className="mt-3 flex items-center gap-2 rounded-lg bg-ok-fraco px-3 py-2 text-rotulo text-ok">
                <ShieldCheck className="h-4 w-4" aria-hidden /> Concluído em {dataHora(d.concluido_em)} · com certificado
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-fio bg-superficie shadow-cartao">
            <Abas
              abas={[
                { chave: "pessoas", rotulo: `Destinatários (${destinatarios.length})`, icone: Users },
                { chave: "historico", rotulo: "Histórico", icone: History },
              ]}
              valor={aba}
              aoTrocar={setAba}
              idBase="detalhe"
              variante="sublinhado"
              className="border-b border-fio px-3"
            />
            <PainelDaAba idBase="detalhe" chave="pessoas" ativa={aba === "pessoas"}>
              <ol className="divide-y divide-fio">
                {destinatarios.map((x) => {
                  const podeMexer = emAndamento && x.status !== "assinado" && x.status !== "recusado";
                  return (
                    <li key={x.id} className="px-4 py-3.5">
                      <div className="flex items-start gap-3">
                        <Avatar nome={x.nome} cor={x.cor} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-corpo font-semibold">
                            {d.ordem_sequencial && x.papel !== "copia" && <span className="mr-1.5 text-tinta-fraca tabular">{x.ordem}.</span>}
                            {x.nome}
                          </p>
                          <p className="truncate text-rotulo text-tinta-suave">{x.email}</p>
                          <p className="mt-0.5 text-rotulo text-tinta-fraca">
                            {ROTULO_PAPEL_DESTINATARIO[x.papel as PapelDestinatario]}
                            {x.codigo_acesso_hash ? " · código de acesso" : ""}
                          </p>
                        </div>
                        {x.papel === "copia" ? (
                          <span className="text-rotulo text-tinta-fraca">Cópia</span>
                        ) : (
                          <SeloDoDestinatario status={x.status} papel={x.papel} />
                        )}
                      </div>
                      {x.papel !== "copia" && (
                        <dl className="mt-2 grid grid-cols-3 gap-2 pl-12 text-rotulo">
                          <div><dt className="text-tinta-fraca">Enviado</dt><dd className="text-tinta-suave">{dataHora(x.enviado_em)}</dd></div>
                          <div><dt className="text-tinta-fraca">Visualizou</dt><dd className="text-tinta-suave">{dataHora(x.visualizado_em)}</dd></div>
                          <div><dt className="text-tinta-fraca">{x.papel === "aprovar" ? "Aprovou" : "Assinou"}</dt><dd className="text-tinta-suave">{dataHora(x.assinado_em)}</dd></div>
                        </dl>
                      )}
                      {x.assinatura_imagem && (
                        <div className="ml-12 mt-2 w-fit rounded-lg border border-fio bg-white px-3 py-1">
                          {/* eslint-disable-next-line @next/next/no-img-element -- data URL da assinatura */}
                          <img src={x.assinatura_imagem} alt={`Assinatura de ${x.nome}`} className="h-10" />
                        </div>
                      )}
                      {podeMexer && (
                        <div className="mt-2 flex flex-wrap gap-1 pl-12">
                          {(x.status === "pendente" || x.status === "visualizado") && (
                            <>
                              <Botao tamanho="sm" variante="sutil" icone={BellRing} carregando={ocupado === `l-${x.id}`} onClick={() => acao(`l-${x.id}`, async () => {
                                await chamar(`/api/documentos/${d.id}/lembrete`, { destinatario_id: x.id });
                                return `Lembrete enviado para ${x.nome}.`;
                              })}>Lembrar</Botao>
                              <Botao tamanho="sm" variante="sutil" icone={Link2} onClick={() => copiarLink(x)}>Copiar link</Botao>
                            </>
                          )}
                          <Botao tamanho="sm" variante="sutil" icone={Pencil} onClick={() => { setErroModal(null); setCorrecao({ nome: x.nome, email: x.email }); setCorrigir(x); }}>Corrigir</Botao>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </PainelDaAba>
            <PainelDaAba idBase="detalhe" chave="historico" ativa={aba === "historico"}>
              <ol className="px-4 py-3">
                {eventos.map((e) => {
                  const Icone = ICONE_EVENTO[e.tipo] || History;
                  return (
                    <li key={e.id} className="flex gap-3 pb-4 last:pb-1">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-recuo text-tinta-suave">
                        <Icone className="h-3.5 w-3.5" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <p className="text-corpo">{e.descricao}</p>
                        <p className="text-rotulo text-tinta-fraca">
                          {dataHora(e.criado_em)}
                          {e.ip ? ` · IP ${e.ip}` : ""}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </PainelDaAba>
          </div>
        </aside>

        <section className="min-w-0 rounded-2xl bg-recuo p-3 sm:p-6">
          <DocumentoPdf
            url={urlPdf}
            larguraMaxima={820}
            sobreposicao={
              d.status === "concluido"
                ? undefined
                : (pagina) =>
                    campos
                      .filter((c) => c.pagina === pagina)
                      .map((c) => {
                        const dono = destinatarios.find((x) => x.id === c.destinatario_id);
                        const cor = corDoDestinatario(dono?.cor ?? 0);
                        const Icone = ICONE_CAMPO[c.tipo as TipoCampo];
                        const feito = dono?.status === "assinado";
                        return (
                          <div
                            key={c.id}
                            title={`${ROTULO_TIPO_CAMPO[c.tipo as TipoCampo]} · ${dono?.nome || ""}`}
                            className="absolute flex items-center gap-1 overflow-hidden rounded-[4px] px-1"
                            style={{
                              left: `${c.x * 100}%`,
                              top: `${c.y * 100}%`,
                              width: `${c.largura * 100}%`,
                              height: `${c.altura * 100}%`,
                              background: feito ? "rgba(4,120,87,0.12)" : cor.fundo,
                              border: `1.5px ${feito ? "solid" : "dashed"} ${feito ? "#047857" : cor.borda}`,
                              color: feito ? "#065f46" : cor.tinta,
                            }}
                          >
                            {feito && c.tipo === "assinatura" && dono?.assinatura_imagem ? (
                              // eslint-disable-next-line @next/next/no-img-element -- data URL
                              <img src={dono.assinatura_imagem} alt="" className="h-full w-full object-contain" />
                            ) : (
                              <>
                                <Icone className="h-3 w-3 shrink-0" aria-hidden />
                                <span className="truncate text-[10px] font-semibold">{c.valor && c.tipo !== "caixa" ? c.valor : dono?.nome.split(" ")[0]}</span>
                              </>
                            )}
                          </div>
                        );
                      })
            }
          />
        </section>
      </div>

      <Modal
        aberto={cancelar}
        aoFechar={() => setCancelar(false)}
        titulo="Cancelar envelope"
        rodape={
          <>
            <Botao variante="sutil" onClick={() => setCancelar(false)}>Voltar</Botao>
            <Botao variante="perigo" carregando={ocupado === "cancelar"} onClick={async () => {
              setOcupado("cancelar");
              try {
                await chamar(`/api/documentos/${d.id}/cancelar`, { motivo });
                setCancelar(false);
                setAviso({ tom: "ok", texto: "Envelope cancelado. Quem já tinha recebido foi avisado." });
                router.refresh();
              } catch (e) {
                setErroModal(e instanceof Error ? e.message : "Falha.");
              } finally {
                setOcupado(null);
              }
            }}>Cancelar envelope</Botao>
          </>
        }
      >
        <p className="mb-3 text-corpo text-tinta-suave">Os links param de funcionar e ninguém mais consegue assinar. Esta ação não pode ser desfeita.</p>
        <Campo rotulo="Motivo" obrigatorio erro={erroModal}>
          {(p) => <AreaTexto {...p} rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: valores mudaram, vou enviar uma nova versão." />}
        </Campo>
      </Modal>

      <Modal
        aberto={incluir}
        aoFechar={() => setIncluir(false)}
        titulo="Adicionar pessoa ao envelope"
        rodape={
          <>
            <Botao variante="sutil" onClick={() => setIncluir(false)}>Voltar</Botao>
            <Botao variante="primario" icone={UserPlus} carregando={ocupado === "incluir"} onClick={async () => {
              setOcupado("incluir");
              setErroModal(null);
              try {
                await chamar(`/api/documentos/${d.id}/destinatarios`, novo);
                setIncluir(false);
                setNovo({ nome: "", email: "", papel: "assinar", codigo_acesso: "" });
                setAviso({ tom: "ok", texto: `${novo.nome} foi incluído${d.ordem_sequencial ? " no fim da fila" : " e já recebeu o e-mail"}.` });
                router.refresh();
              } catch (e) {
                setErroModal(e instanceof Error ? e.message : "Falha.");
              } finally {
                setOcupado(null);
              }
            }}>Incluir</Botao>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-corpo text-tinta-suave">
            {d.ordem_sequencial ? "A pessoa entra no fim da fila de assinatura." : "A pessoa recebe o e-mail na hora."} Ela assina na folha de assinaturas ao final do PDF.
          </p>
          <Campo rotulo="Nome" obrigatorio>{(p) => <Entrada {...p} value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />}</Campo>
          <Campo rotulo="E-mail" obrigatorio>{(p) => <Entrada {...p} type="email" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} />}</Campo>
          <Campo rotulo="Ação">
            {(p) => (
              <Selecao {...p} value={novo.papel} onChange={(e) => setNovo({ ...novo, papel: e.target.value as PapelDestinatario })}>
                {(Object.keys(ROTULO_PAPEL_DESTINATARIO) as PapelDestinatario[]).map((k) => <option key={k} value={k}>{ROTULO_PAPEL_DESTINATARIO[k]}</option>)}
              </Selecao>
            )}
          </Campo>
          <Campo rotulo="Código de acesso (opcional)">{(p) => <Entrada {...p} value={novo.codigo_acesso} onChange={(e) => setNovo({ ...novo, codigo_acesso: e.target.value })} />}</Campo>
          {erroModal && <Alerta tom="risco" urgente>{erroModal}</Alerta>}
        </div>
      </Modal>

      <Modal
        aberto={!!corrigir}
        aoFechar={() => setCorrigir(null)}
        titulo="Corrigir destinatário"
        rodape={
          <>
            <Botao variante="sutil" onClick={() => setCorrigir(null)}>Voltar</Botao>
            <Botao variante="primario" carregando={ocupado === "corrigir"} onClick={async () => {
              if (!corrigir) return;
              setOcupado("corrigir");
              setErroModal(null);
              try {
                await chamar(`/api/documentos/${d.id}/destinatarios`, { destinatario_id: corrigir.id, ...correcao }, "PATCH");
                setCorrigir(null);
                setAviso({ tom: "ok", texto: "Destinatário corrigido. O link antigo deixou de valer." });
                router.refresh();
              } catch (e) {
                setErroModal(e instanceof Error ? e.message : "Falha.");
              } finally {
                setOcupado(null);
              }
            }}>Salvar e reenviar</Botao>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-corpo text-tinta-suave">Útil quando o e-mail foi digitado errado ou a pessoa mudou. Um novo link é gerado.</p>
          <Campo rotulo="Nome">{(p) => <Entrada {...p} value={correcao.nome} onChange={(e) => setCorrecao({ ...correcao, nome: e.target.value })} />}</Campo>
          <Campo rotulo="E-mail">{(p) => <Entrada {...p} type="email" value={correcao.email} onChange={(e) => setCorrecao({ ...correcao, email: e.target.value })} />}</Campo>
          {erroModal && <Alerta tom="risco" urgente>{erroModal}</Alerta>}
        </div>
      </Modal>
    </div>
  );
}
