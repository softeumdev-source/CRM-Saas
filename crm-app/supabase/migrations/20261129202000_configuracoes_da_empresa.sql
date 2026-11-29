-- Configurações › Empresa e documentos (como a seção "Empresa" do Softeum CRM).
-- Os padrões que se repetem em todo contrato e proposta: cidade da assinatura,
-- validade da proposta, prazo do contrato, testemunhas e o CPF de cada
-- executivo. Um JSON só por tenant: são preferências, não dados consultados.
alter table public.tenants
  add column if not exists config jsonb not null default '{}'::jsonb;

comment on column public.tenants.config is
  'Padrões dos documentos: {cidade_assinatura, validade_dias, prazo_meses, '
  'testemunha1_nome, testemunha1_cpf, testemunha2_nome, testemunha2_cpf, '
  'cpf_executivos: {usuario_id: cpf}}.';
