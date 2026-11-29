"use client";

import { useEffect, useState } from "react";
import { Check, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { lerConfig, type ConfigDosDocumentos } from "@/lib/documentos/campos";
import type { Usuario } from "@/lib/types";
import { Alerta, Botao, Campo, Cartao, Entrada, Rotulo } from "@/components/ui";

/**
 * Configurações › Empresa e documentos (a seção "Empresa" do Softeum CRM).
 * O que se repete em todo contrato e proposta fica aqui uma vez: cidade da
 * assinatura, validade da proposta, prazo do contrato, testemunhas e o CPF de
 * cada executivo. O formulário do documento já abre com isso preenchido.
 */
export function EmpresaTab({ tenantId, membros }: { tenantId: string | null; membros: Usuario[] }) {
  const [cfg, setCfg] = useState<ConfigDosDocumentos>({});
  const [carregado, setCarregado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    void createClient()
      .from("tenants")
      .select("config")
      .eq("id", tenantId)
      .maybeSingle()
      .then(({ data }) => {
        setCfg(lerConfig(data?.config));
        setCarregado(true);
      });
  }, [tenantId]);

  const mudar = <K extends keyof ConfigDosDocumentos>(k: K, v: ConfigDosDocumentos[K]) => {
    setCfg((c) => ({ ...c, [k]: v }));
    setSalvo(false);
  };

  async function salvar() {
    if (!tenantId) return;
    setSalvando(true);
    setErro(null);
    const { error } = await createClient().from("tenants").update({ config: cfg }).eq("id", tenantId);
    setSalvando(false);
    if (error) {
      setErro(`Não foi possível salvar: ${error.message}`);
      return;
    }
    setSalvo(true);
    setTimeout(() => setSalvo(false), 2500);
  }

  const texto = (k: keyof ConfigDosDocumentos, rotulo: string, ph = "") => (
    <Campo rotulo={rotulo}>
      {(p) => (
        <Entrada
          {...p}
          value={String(cfg[k] ?? "")}
          placeholder={ph}
          disabled={!carregado}
          onChange={(e) => mudar(k, e.target.value as never)}
        />
      )}
    </Campo>
  );
  const numero = (k: "validade_dias" | "prazo_meses", rotulo: string, padrao: number) => (
    <Campo rotulo={rotulo} dica={`Padrão: ${padrao}`}>
      {(p) => (
        <Entrada
          {...p}
          inputMode="numeric"
          value={cfg[k] != null ? String(cfg[k]) : ""}
          placeholder={String(padrao)}
          disabled={!carregado}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "");
            mudar(k, v ? Number(v) : undefined);
          }}
        />
      )}
    </Campo>
  );

  return (
    <div className="space-y-4">
      <Cartao className="space-y-4">
        <Rotulo>Propostas e contratos</Rotulo>
        <div className="grid gap-3 sm:grid-cols-3">
          {texto("cidade_assinatura", "Cidade da assinatura", "Joinville/SC")}
          {numero("validade_dias", "Validade da proposta (dias)", 30)}
          {numero("prazo_meses", "Prazo do contrato (meses)", 12)}
        </div>
      </Cartao>

      <Cartao className="space-y-4">
        <div>
          <Rotulo>Testemunhas do contrato</Rotulo>
          <p className="text-rotulo text-tinta-suave">Entram em todo contrato; dá para trocar em cada um.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {texto("testemunha1_nome", "Testemunha 1: nome")}
          {texto("testemunha1_cpf", "Testemunha 1: CPF", "000.000.000-00")}
          {texto("testemunha2_nome", "Testemunha 2: nome")}
          {texto("testemunha2_cpf", "Testemunha 2: CPF", "000.000.000-00")}
        </div>
      </Cartao>

      <Cartao className="space-y-4">
        <div>
          <Rotulo>CPF dos executivos de vendas</Rotulo>
          <p className="text-rotulo text-tinta-suave">
            Quem gera o contrato assina pela Softeum: o CPF dele entra sozinho.
          </p>
        </div>
        {membros.length === 0 ? (
          <p className="text-corpo text-tinta-suave">Ninguém no time ainda.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {membros.map((m) => (
              <Campo key={m.id} rotulo={m.nome}>
                {(p) => (
                  <Entrada
                    {...p}
                    value={cfg.cpf_executivos?.[m.id] ?? ""}
                    placeholder="000.000.000-00"
                    disabled={!carregado}
                    onChange={(e) =>
                      mudar("cpf_executivos", { ...(cfg.cpf_executivos ?? {}), [m.id]: e.target.value })
                    }
                  />
                )}
              </Campo>
            ))}
          </div>
        )}
      </Cartao>

      {erro && <Alerta tom="risco">{erro}</Alerta>}
      <div className="flex items-center justify-end gap-3">
        {salvo && (
          <span className="inline-flex items-center gap-1 text-rotulo font-semibold text-ok">
            <Check className="h-4 w-4" aria-hidden /> Salvo
          </span>
        )}
        <Botao variante="primario" icone={Save} carregando={salvando} disabled={!carregado} onClick={() => void salvar()}>
          Salvar
        </Botao>
      </div>
    </div>
  );
}
