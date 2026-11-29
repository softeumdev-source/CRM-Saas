-- A Proposta Comercial ganha as situações do Softeum CRM: o vendedor marca
-- "Aceita" ou "Recusada" quando o cliente responde. "assinada" continua sendo
-- só do contrato/envelope concluído.
alter table public.propostas drop constraint if exists propostas_status_check;
alter table public.propostas
  add constraint propostas_status_check
  check (status in ('rascunho', 'enviada', 'aceita', 'recusada', 'assinada', 'cancelada'));
