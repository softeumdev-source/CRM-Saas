"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Eye, FileText } from "lucide-react";
import { abrirPdf } from "@/lib/storage";
import { formatarMoeda } from "@/lib/types";
import type { Json } from "@/lib/supabase/types";
import { BarraDoTopo, CabecalhoDaPagina, Selo, type Tom } from "@/components/ui";
import { useMontado } from "@/components/agenda/SemanaDaAgenda";

export type LinhaDaProposta = {
  id: string;
  numero: string;
  versao: number;
  documento: string;
  status: string;
  criado_em: string | null;
  enviada_em: string | null;
  valor_plataforma: number;
  valor_uso: number;
  valor_setup_plataforma: number;
  valor_setup_erp: number;
  valor_setup_catalogo: number;
  campos_documento: Json | null;
  pdf_comercial_path: string | null;
  pdf_assinado_comercial_path: string | null;
  plano: { nome: string } | null;
  negocio: {
    id: string;
    titulo: string;
    contato: { nome: string | null; empresa: string | null } | null;
    responsavel: { nome: string } | null;
  } | null;
};

/** A situação como a pessoa fala, e não o valor do banco. */
const SITUACAO: Record<string, [string, Tom]> = {
  rascunho: ["Gerada", "neutro"],
  enviada: ["Enviada", "info"],
  aceita: ["Aceita", "ok"],
  recusada: ["Recusada", "risco"],
  assinada: ["Assinada", "ok"],
  cancelada: ["Cancelada", "risco"],
};

/** O contrato fala de assinatura, não de envio. */
const SITUACAO_CONTRATO: Record<string, [string, Tom]> = {
  rascunho: ["Pronto para enviar", "neutro"],
  enviada: ["Aguardando assinatura", "alerta"],
  assinada: ["Assinado", "ok"],
  cancelada: ["Cancelado", "risco"],
};

const FILTROS = [
  ["todas", "Todas"],
  ["comerciais", "Propostas comerciais"],
  ["contratos", "Contratos"],
  ["aceitas", "Aceitas e assinadas"],
  ["recusadas", "Recusadas"],
  ["canceladas", "Canceladas"],
] as const;
type Filtro = (typeof FILTROS)[number][0];

const ehContrato = (p: LinhaDaProposta) => p.documento === "contrato";

/** Mensalidade: dos valores da proposta, ou do que foi preenchido no contrato. */
function mensal(p: LinhaDaProposta): number {
  if (!ehContrato(p)) return (p.valor_plataforma || 0) + (p.valor_uso || 0);
  const c = (p.campos_documento && typeof p.campos_documento === "object" && !Array.isArray(p.campos_documento)
    ? p.campos_documento
    : {}) as Record<string, unknown>;
  const bruto = String(c.mensalidade_valor ?? "").replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
  return Number(bruto) || 0;
}
const setup = (p: LinhaDaProposta) => (p.valor_setup_plataforma || 0) + (p.valor_setup_erp || 0) + (p.valor_setup_catalogo || 0);
const data = (d: string | null) => (d ? new Date(d).toLocaleDateString("pt-BR") : "—");

export function PropostasClient({ propostas }: { propostas: LinhaDaProposta[] }) {
  const router = useRouter();
  const montado = useMontado();
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [busca, setBusca] = useState("");

  const comerciais = propostas.filter((p) => !ehContrato(p));
  const abertas = comerciais.filter((p) => p.status === "rascunho" || p.status === "enviada");
  const assinadas = propostas.filter((p) => p.status === "assinada" || p.status === "aceita");
  const decididas = comerciais.filter((p) => ["aceita", "assinada", "recusada"].includes(p.status));
  const taxaDeAceite = decididas.length
    ? Math.round((decididas.filter((p) => p.status !== "recusada").length / decididas.length) * 100)
    : 0;
  const contratos = propostas.filter(ehContrato);
  const soma = (l: LinhaDaProposta[]) => l.reduce((a, p) => a + mensal(p), 0);
  const ticket = comerciais.length ? soma(comerciais) / comerciais.length : 0;

  const termo = busca.trim().toLowerCase();
  const linhas = propostas.filter((p) => {
    if (filtro === "comerciais" && ehContrato(p)) return false;
    if (filtro === "contratos" && !ehContrato(p)) return false;
    if (filtro === "aceitas" && p.status !== "assinada" && p.status !== "aceita") return false;
    if (filtro === "recusadas" && p.status !== "recusada") return false;
    if (filtro === "canceladas" && p.status !== "cancelada") return false;
    if (!termo) return true;
    return [p.numero, p.negocio?.titulo, p.negocio?.contato?.empresa, p.negocio?.contato?.nome, p.negocio?.responsavel?.nome, p.plano?.nome]
      .some((v) => v && v.toLowerCase().includes(termo));
  });

  const indicadores: { rotulo: string; valor: string; apoio: string; tom?: string }[] = [
    { rotulo: "Em aberto (mensal)", valor: formatarMoeda(soma(abertas)), apoio: `${abertas.length} propostas comerciais` },
    { rotulo: "Aceitas (mensal)", valor: formatarMoeda(soma(assinadas)), apoio: `${assinadas.length} aceitas ou assinadas`, tom: "text-ok" },
    { rotulo: "Taxa de aceite", valor: `${taxaDeAceite}%`, apoio: `${comerciais.filter((p) => p.status === "recusada").length} recusadas · ${contratos.length} contratos` },
    { rotulo: "Ticket médio (mensal)", valor: formatarMoeda(ticket), apoio: `${comerciais.length} propostas no total` },
  ];

  return (
    <div className="flex flex-1 flex-col">
      <BarraDoTopo
        titulo="Propostas"
        busca={{ valor: busca, aoMudar: setBusca, placeholder: "Buscar nº, empresa, contato ou vendedor" }}
      />
      <div className="max-w-pagina mx-auto w-full space-y-5 px-4 py-6 sm:px-6">
        <CabecalhoDaPagina
          titulo="Controle de propostas"
          descricao="Todas as Propostas Comerciais e contratos gerados no CRM. Clique numa linha para abrir o negócio."
        />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {indicadores.map((k) => (
            <div key={k.rotulo} className="rounded-2xl border border-fio bg-superficie p-4 shadow-cartao">
              <p className="text-rotulo font-medium text-tinta-suave">{k.rotulo}</p>
              <p className={`mt-1 text-titulo font-semibold tabular ${k.tom ?? "text-tinta"}`}>{k.valor}</p>
              <p className="text-rotulo text-tinta-fraca">{k.apoio}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filtrar propostas">
          {FILTROS.map(([k, t]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={filtro === k}
              onClick={() => setFiltro(k)}
              className={`foco rounded-full border px-3 py-1.5 text-rotulo font-semibold transition-colors duration-150 ease-out ${
                filtro === k ? "border-acento bg-acento-fraco text-acento" : "border-fio bg-superficie text-tinta-suave hover:text-tinta"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-2xl border border-fio bg-superficie shadow-cartao">
          {linhas.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center text-corpo text-tinta-suave">
              <FileText className="h-6 w-6 text-tinta-fraca" aria-hidden />
              {propostas.length === 0
                ? "Nenhuma proposta ainda. Abra um negócio no funil e gere a Proposta Comercial em Ações rápidas."
                : "Nenhuma proposta neste filtro."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-corpo">
                <thead className="border-b border-fio bg-recuo text-rotulo font-semibold text-tinta-suave">
                  <tr>
                    <th className="px-4 py-2.5">Número</th>
                    <th className="px-4 py-2.5">Cliente</th>
                    <th className="px-4 py-2.5">Plano</th>
                    <th className="px-4 py-2.5 text-right">Mensal</th>
                    <th className="px-4 py-2.5 text-right">Setup</th>
                    <th className="px-4 py-2.5">Situação</th>
                    <th className="px-4 py-2.5">Criada</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-fio">
                  {linhas.map((p) => {
                    const [rotulo, tom] =
                      (ehContrato(p) ? SITUACAO_CONTRATO[p.status] : SITUACAO[p.status]) ?? [p.status, "neutro" as Tom];
                    const abrir = () => p.negocio && router.push(`/negocios/${p.negocio.id}?tab=proposta`);
                    return (
                      <tr
                        key={p.id}
                        onClick={abrir}
                        className={`transition-colors duration-150 ease-out ${p.negocio ? "cursor-pointer hover:bg-recuo" : ""}`}
                      >
                        <td className="px-4 py-3">
                          <b className="font-semibold text-tinta">{p.numero}</b>
                          <span className="block text-rotulo text-tinta-suave">
                            {ehContrato(p) ? "Contrato" : `Proposta Comercial · v${p.versao}`}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="block font-medium text-tinta">
                            {p.negocio?.contato?.empresa || p.negocio?.titulo || "—"}
                          </span>
                          <span className="block text-rotulo text-tinta-suave">
                            {[p.negocio?.contato?.nome, p.negocio?.responsavel?.nome && `vendedor: ${p.negocio.responsavel.nome}`]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-tinta-suave">{p.plano?.nome ?? "—"}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular text-tinta">{formatarMoeda(mensal(p))}</td>
                        <td className="px-4 py-3 text-right tabular text-tinta-suave">{setup(p) ? formatarMoeda(setup(p)) : "—"}</td>
                        <td className="px-4 py-3">
                          <Selo tom={tom}>{rotulo}</Selo>
                        </td>
                        <td className="px-4 py-3 tabular text-tinta-suave">{montado ? data(p.criado_em) : ""}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-1">
                            {p.pdf_comercial_path && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void abrirPdf(p.pdf_comercial_path);
                                }}
                                className="foco inline-flex items-center gap-1 rounded-lg px-2 py-1 text-rotulo font-semibold text-tinta-suave hover:bg-fio hover:text-tinta"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden />
                                PDF
                              </button>
                            )}
                            {p.pdf_assinado_comercial_path && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void abrirPdf(p.pdf_assinado_comercial_path, "assinatura-publica");
                                }}
                                className="foco inline-flex items-center gap-1 rounded-lg px-2 py-1 text-rotulo font-semibold text-ok hover:bg-ok-fraco"
                              >
                                <Download className="h-3.5 w-3.5" aria-hidden />
                                Assinado
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
