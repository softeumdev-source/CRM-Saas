-- PLATAFORMA DE ASSINATURA ELETRÔNICA
--
-- O sistema deixa de ser um CRM e passa a ser uma plataforma de envio de PDFs
-- para assinatura (no estilo DocuSign). Esta migration cria o modelo novo AO
-- LADO do antigo: nenhuma tabela do CRM é alterada nem apagada — os dados
-- históricos (negócios, propostas, envelopes antigos) continuam no banco.
--
-- Prefixo `assin_` porque `documentos` (bucket) e `envelopes` (tabela) já
-- existem com outro significado.
--
-- Modelo:
--   assin_documentos     o envelope: um PDF + configuração do envio
--   assin_destinatarios  quem assina, aprova ou só recebe cópia, e em que ordem
--   assin_campos         onde cada pessoa assina/preenche, por página
--   assin_eventos        a trilha de auditoria (vira o certificado de conclusão)
--
-- O acesso do SIGNATÁRIO (sem login) é feito pelo servidor com service role,
-- validado pelo token do destinatário. O acesso da EQUIPE é por RLS, pelo
-- tenant de quem está logado.

-- ---------------------------------------------------------------------------
-- 1) Tabelas
-- ---------------------------------------------------------------------------
create table if not exists public.assin_documentos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  criado_por uuid references public.usuarios(id) on delete set null,

  titulo text not null,
  mensagem text,
  status text not null default 'rascunho'
    check (status in ('rascunho', 'enviado', 'concluido', 'recusado', 'cancelado', 'expirado')),

  -- true: um de cada vez, na ordem. false: todos recebem ao mesmo tempo.
  ordem_sequencial boolean not null default false,
  expira_em timestamptz,
  -- Lembrete automático a cada N dias para quem ainda não assinou (0 = nunca).
  lembrete_dias integer not null default 3 check (lembrete_dias between 0 and 30),
  ultimo_lembrete_em timestamptz,

  arquivo_nome text not null,
  arquivo_path text not null,
  arquivo_tamanho bigint,
  paginas integer,
  hash_original text,

  assinado_path text,
  hash_final text,

  pasta text,
  enviado_em timestamptz,
  concluido_em timestamptz,
  cancelado_em timestamptz,
  motivo_cancelamento text,

  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.assin_destinatarios (
  id uuid primary key default gen_random_uuid(),
  documento_id uuid not null references public.assin_documentos(id) on delete cascade,

  nome text not null,
  email text not null,
  papel text not null default 'assinar' check (papel in ('assinar', 'aprovar', 'copia')),
  ordem integer not null default 1,
  cor integer not null default 0,

  -- 192 bits aleatórios: é a credencial do link de assinatura.
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  -- Código de acesso opcional (sha-256 em hex), informado fora do e-mail.
  codigo_acesso_hash text,

  status text not null default 'aguardando'
    check (status in ('aguardando', 'pendente', 'visualizado', 'assinado', 'recusado')),

  enviado_em timestamptz,
  visualizado_em timestamptz,
  assinado_em timestamptz,
  recusado_em timestamptz,
  motivo_recusa text,

  ip text,
  user_agent text,
  assinatura_tipo text check (assinatura_tipo in ('desenhada', 'digitada', 'imagem')),
  assinatura_imagem text,
  rubrica_imagem text,

  criado_em timestamptz not null default now()
);

create table if not exists public.assin_campos (
  id uuid primary key default gen_random_uuid(),
  documento_id uuid not null references public.assin_documentos(id) on delete cascade,
  destinatario_id uuid not null references public.assin_destinatarios(id) on delete cascade,

  tipo text not null
    check (tipo in ('assinatura', 'rubrica', 'data', 'nome', 'email', 'texto', 'caixa')),
  pagina integer not null check (pagina >= 1),
  -- Frações da página (0..1), a partir do canto superior esquerdo.
  x double precision not null check (x >= 0 and x <= 1),
  y double precision not null check (y >= 0 and y <= 1),
  largura double precision not null check (largura > 0 and largura <= 1),
  altura double precision not null check (altura > 0 and altura <= 1),
  obrigatorio boolean not null default true,
  rotulo text,
  valor text,

  criado_em timestamptz not null default now()
);

create table if not exists public.assin_eventos (
  id bigint generated always as identity primary key,
  documento_id uuid not null references public.assin_documentos(id) on delete cascade,
  destinatario_id uuid references public.assin_destinatarios(id) on delete set null,
  usuario_id uuid references public.usuarios(id) on delete set null,
  tipo text not null,
  descricao text not null,
  ip text,
  user_agent text,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2) Índices
-- ---------------------------------------------------------------------------
create index if not exists assin_documentos_tenant_status_idx
  on public.assin_documentos (tenant_id, status, atualizado_em desc);
create index if not exists assin_documentos_hash_final_idx on public.assin_documentos (hash_final);
create index if not exists assin_documentos_hash_original_idx on public.assin_documentos (hash_original);
create index if not exists assin_destinatarios_documento_idx on public.assin_destinatarios (documento_id, ordem);
create index if not exists assin_destinatarios_email_idx on public.assin_destinatarios (lower(email));
create index if not exists assin_campos_documento_idx on public.assin_campos (documento_id, destinatario_id);
create index if not exists assin_eventos_documento_idx on public.assin_eventos (documento_id, criado_em);

-- ---------------------------------------------------------------------------
-- 3) atualizado_em sempre que o envelope ou alguém dele muda
-- ---------------------------------------------------------------------------
create or replace function public.assin_tocar_documento()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_table_name = 'assin_documentos' then
    new.atualizado_em := now();
    return new;
  end if;
  update public.assin_documentos set atualizado_em = now()
  where id = coalesce(new.documento_id, old.documento_id);
  return coalesce(new, old);
end;
$$;

revoke execute on function public.assin_tocar_documento() from public, anon, authenticated;

drop trigger if exists assin_documentos_tocar on public.assin_documentos;
create trigger assin_documentos_tocar
  before update on public.assin_documentos
  for each row execute function public.assin_tocar_documento();

drop trigger if exists assin_destinatarios_tocar on public.assin_destinatarios;
create trigger assin_destinatarios_tocar
  after insert or update on public.assin_destinatarios
  for each row execute function public.assin_tocar_documento();

-- ---------------------------------------------------------------------------
-- 4) RLS — a equipe enxerga o que é do próprio tenant
-- ---------------------------------------------------------------------------
alter table public.assin_documentos enable row level security;
alter table public.assin_destinatarios enable row level security;
alter table public.assin_campos enable row level security;
alter table public.assin_eventos enable row level security;

drop policy if exists assin_documentos_tenant on public.assin_documentos;
create policy assin_documentos_tenant on public.assin_documentos
  for all to authenticated
  using (tenant_id = public.usuario_tenant_id())
  with check (tenant_id = public.usuario_tenant_id());

drop policy if exists assin_destinatarios_tenant on public.assin_destinatarios;
create policy assin_destinatarios_tenant on public.assin_destinatarios
  for all to authenticated
  using (exists (select 1 from public.assin_documentos d
                 where d.id = documento_id and d.tenant_id = public.usuario_tenant_id()))
  with check (exists (select 1 from public.assin_documentos d
                      where d.id = documento_id and d.tenant_id = public.usuario_tenant_id()));

drop policy if exists assin_campos_tenant on public.assin_campos;
create policy assin_campos_tenant on public.assin_campos
  for all to authenticated
  using (exists (select 1 from public.assin_documentos d
                 where d.id = documento_id and d.tenant_id = public.usuario_tenant_id()))
  with check (exists (select 1 from public.assin_documentos d
                      where d.id = documento_id and d.tenant_id = public.usuario_tenant_id()));

-- A trilha de auditoria é só leitura para a equipe: quem escreve é o servidor.
drop policy if exists assin_eventos_leitura on public.assin_eventos;
create policy assin_eventos_leitura on public.assin_eventos
  for select to authenticated
  using (exists (select 1 from public.assin_documentos d
                 where d.id = documento_id and d.tenant_id = public.usuario_tenant_id()));

-- Sem acesso anônimo direto: o signatário passa sempre pelo servidor.
revoke all on public.assin_documentos, public.assin_destinatarios, public.assin_campos, public.assin_eventos from anon;

-- ---------------------------------------------------------------------------
-- 5) Bucket privado dos PDFs (lido e escrito só pelo servidor)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('assinaturas', 'assinaturas', false, 26214400, array['application/pdf'])
on conflict (id) do nothing;

-- Upload direto do navegador usa URL assinada gerada pelo servidor, então o
-- bucket não precisa de política para `authenticated`.

-- ---------------------------------------------------------------------------
-- 6) Realtime: a lista e o detalhe atualizam sozinhos quando alguém assina
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.assin_documentos;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.assin_destinatarios;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

comment on table public.assin_documentos is 'Envelope de assinatura: um PDF enviado para uma ou mais pessoas.';
comment on table public.assin_destinatarios is 'Quem assina, aprova ou recebe cópia de um envelope. token = credencial do link.';
comment on table public.assin_campos is 'Campos posicionados no PDF (frações da página) para cada destinatário.';
comment on table public.assin_eventos is 'Trilha de auditoria do envelope; base do certificado de conclusão.';
