-- Dados cadastrais do cliente, como na aba "Dados do cliente" do Softeum CRM.
--
-- Eram pedidos de novo a cada documento (razão social, endereço, representante)
-- e não ficavam guardados em lugar nenhum. Agora moram no contato e preenchem a
-- Proposta Comercial e o contrato sozinhos.
alter table public.contatos
  add column if not exists razao_social text,
  add column if not exists endereco text,
  add column if not exists cep text,
  add column if not exists representante_cpf text,
  add column if not exists segmento text,
  add column if not exists erp text,
  add column if not exists pedidos_mes integer,
  add column if not exists observacoes text;

comment on column public.contatos.razao_social is 'Razão social da empresa do contato (contratos e propostas).';
comment on column public.contatos.representante_cpf is 'CPF do representante legal que assina pelo cliente.';
comment on column public.contatos.pedidos_mes is 'Volume estimado de pedidos por mês.';
