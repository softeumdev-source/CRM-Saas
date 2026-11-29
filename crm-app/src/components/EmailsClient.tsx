"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, Inbox, Mail, Send } from "lucide-react";
import { separarCitacao, textoDeHtml, trecho } from "@/lib/conversa";
import { BarraDoTopo, CabecalhoDaPagina, Selo } from "@/components/ui";
import { useMontado } from "@/components/agenda/SemanaDaAgenda";

export type LinhaDeEmail = {
  id: string;
  direcao: string;
  status: string;
  assunto: string | null;
  corpo: string;
  corpo_formato: string;
  automatica: boolean;
  passo_id: string | null;
  destino: string | null;
  criado_em: string | null;
  enviada_em: string | null;
  recebida_em: string | null;
  negocio: { id: string; titulo: string } | null;
  contato: { nome: string | null; empresa: string | null; email: string | null } | null;
};

const FILTROS = [
  ["todos", "Todos", Mail],
  ["recebidos", "Recebidos", Inbox],
  ["enviados", "Enviados", Send],
  ["robo", "Robô de prospecção", Bot],
] as const;
type Filtro = (typeof FILTROS)[number][0];

const quando = (m: LinhaDeEmail) => m.recebida_em || m.enviada_em || m.criado_em || "";
const doRobo = (m: LinhaDeEmail) => m.direcao === "saida" && !!m.passo_id;

function dataCurta(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const hoje = new Date();
  if (d.toDateString() === hoje.toDateString()) return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
}

export function EmailsClient({ mensagens }: { mensagens: LinhaDeEmail[] }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busca, setBusca] = useState("");
  const [abertaId, setAbertaId] = useState<string | null>(null);

  const ordenadas = [...mensagens].sort((a, b) => quando(b).localeCompare(quando(a)));
  const contagem: Record<Filtro, number> = {
    todos: ordenadas.length,
    recebidos: ordenadas.filter((m) => m.direcao === "entrada").length,
    enviados: ordenadas.filter((m) => m.direcao === "saida" && !doRobo(m)).length,
    robo: ordenadas.filter(doRobo).length,
  };

  const termo = busca.trim().toLowerCase();
  const linhas = ordenadas.filter((m) => {
    if (filtro === "recebidos" && m.direcao !== "entrada") return false;
    if (filtro === "enviados" && (m.direcao !== "saida" || doRobo(m))) return false;
    if (filtro === "robo" && !doRobo(m)) return false;
    if (!termo) return true;
    return [m.assunto, m.destino, m.contato?.nome, m.contato?.empresa, m.contato?.email, m.negocio?.titulo]
      .some((v) => v && v.toLowerCase().includes(termo));
  });

  return (
    <div className="flex flex-1 flex-col">
      <BarraDoTopo
        titulo="E-mails"
        busca={{ valor: busca, aoMudar: setBusca, placeholder: "Buscar assunto, contato, empresa ou e-mail" }}
      />
      <div className="max-w-pagina mx-auto w-full space-y-5 px-4 py-6 sm:px-6">
        <CabecalhoDaPagina
          titulo="E-mails"
          descricao="Enviados pelo CRM e respostas recebidas de leads e clientes. Para responder com anexos, abra a conversa no negócio."
        />

        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filtrar e-mails">
          {FILTROS.map(([k, t, Icone]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={filtro === k}
              onClick={() => setFiltro(k)}
              className={`foco inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-rotulo font-semibold transition-colors duration-150 ease-out ${
                filtro === k ? "border-acento bg-acento-fraco text-acento" : "border-fio bg-superficie text-tinta-suave hover:text-tinta"
              }`}
            >
              <Icone className="h-3.5 w-3.5" aria-hidden />
              {t}
              <span className="tabular opacity-70">{contagem[k]}</span>
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-2xl border border-fio bg-superficie shadow-cartao">
          {linhas.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center text-corpo text-tinta-suave">
              <Mail className="h-6 w-6 text-tinta-fraca" aria-hidden />
              {mensagens.length === 0 ? "Nenhum e-mail ainda." : "Nenhum e-mail neste filtro."}
            </div>
          ) : (
            <ul className="divide-y divide-fio">
              {linhas.map((m) => (
                <LinhaDoEmail
                  key={m.id}
                  m={m}
                  aberta={abertaId === m.id}
                  aoAlternar={() => setAbertaId((id) => (id === m.id ? null : m.id))}
                />
              ))}
            </ul>
          )}
        </div>
        {mensagens.length >= 400 && (
          <p className="text-center text-rotulo text-tinta-fraca">Mostrando os 400 e-mails mais recentes.</p>
        )}
      </div>
    </div>
  );
}

function LinhaDoEmail({ m, aberta, aoAlternar }: { m: LinhaDeEmail; aberta: boolean; aoAlternar: () => void }) {
  // Data so depois de montar: o servidor formata em UTC e o navegador no fuso
  // local, e a diferenca quebrava a hidratacao.
  const montado = useMontado();
  const entrada = m.direcao === "entrada";
  const pessoa = m.contato?.nome || m.contato?.email || m.destino || "—";
  const html = m.corpo_formato === "html";
  // Conteúdo de fora entra como texto (o React escapa). HTML só existe para o
  // que o próprio CRM escreveu — mesma fronteira da ficha do negócio.
  const corpo = html ? m.corpo : separarCitacao(m.corpo).corpo;

  return (
    <li>
      <button
        type="button"
        onClick={aoAlternar}
        aria-expanded={aberta}
        className={`foco flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 sm:flex-nowrap text-left transition-colors duration-150 ease-out hover:bg-recuo ${aberta ? "bg-recuo" : ""}`}
      >
        <span className="shrink-0 sm:w-28">
          {m.status === "falhou" ? (
            <Selo tom="risco">Falhou</Selo>
          ) : entrada ? (
            <Selo tom="ok">Recebido</Selo>
          ) : doRobo(m) ? (
            <Selo tom="acento">Robô</Selo>
          ) : (
            <Selo tom="info">Enviado</Selo>
          )}
        </span>
        <span className="min-w-0 flex-1 sm:w-48 sm:flex-none sm:shrink-0">
          <span className="block truncate text-corpo font-semibold text-tinta">{pessoa}</span>
          <span className="block truncate text-rotulo text-tinta-suave">{m.contato?.empresa || m.negocio?.titulo || ""}</span>
        </span>
        <span className="order-last min-w-0 basis-full sm:order-none sm:basis-auto sm:flex-1">
          <span className="block truncate text-corpo font-medium text-tinta">{m.assunto || "(sem assunto)"}</span>
          <span className="block truncate text-rotulo text-tinta-suave">{trecho(m.corpo, 140, html)}</span>
        </span>
        <time className="shrink-0 text-rotulo tabular text-tinta-fraca">{montado ? dataCurta(quando(m)) : ""}</time>
      </button>

      {aberta && (
        <div className="surge border-t border-fio bg-superficie px-4 py-4 sm:pl-[10.5rem]">
          <p className="mb-3 text-rotulo text-tinta-suave">
            {entrada ? `De ${pessoa}` : `Para ${m.destino || pessoa}`} ·{" "}
            {montado && quando(m) ? new Date(quando(m)).toLocaleString("pt-BR") : ""}
          </p>
          {html ? (
            <div
              className="max-w-[70ch] text-corpo text-tinta [&_a]:text-acento [&_a]:underline"
              dangerouslySetInnerHTML={{ __html: corpo }}
            />
          ) : (
            <p className="max-w-[70ch] whitespace-pre-wrap text-corpo text-tinta">{corpo || textoDeHtml(m.corpo)}</p>
          )}
          {m.negocio && (
            <Link
              href={`/negocios/${m.negocio.id}?tab=email`}
              className="foco mt-4 inline-flex items-center gap-1.5 rounded-xl bg-acento-solido px-4 py-2 text-rotulo font-semibold text-acento-tinta hover:bg-acento-solido-hover"
            >
              Abrir conversa e responder
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
        </div>
      )}
    </li>
  );
}
