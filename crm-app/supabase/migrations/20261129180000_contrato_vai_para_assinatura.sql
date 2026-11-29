-- O CONTRATO E O DOCUMENTO QUE SE ASSINA.
--
-- Os documentos comerciais (Proposta Comercial, Proposta Tecnica,
-- Apresentacao e Contrato) passaram a ser gerados a partir dos modelos do
-- Softeum Flow, com os campos do cliente editaveis antes de gerar. Os quatro
-- ficam em "Acoes rapidas" para baixar ou anexar ao e-mail; so o CONTRATO vai
-- para assinatura eletronica.
--
-- Para nao duplicar o circuito de assinatura (envelope, link publico, carimbo,
-- certificado), o contrato enviado para assinatura e uma linha de `propostas`
-- marcada como `documento = 'contrato'`: o PDF do contrato fica em
-- `pdf_comercial_path` e `pdf_tecnica_path` fica nulo.
--
-- `campos_documento` guarda os valores exatos que geraram o PDF, para que o
-- arquivo possa ser refeito igual.

alter table public.propostas
  add column if not exists documento text not null default 'proposta',
  add column if not exists campos_documento jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'propostas_documento_check'
  ) then
    alter table public.propostas
      add constraint propostas_documento_check check (documento in ('proposta', 'contrato'));
  end if;
end $$;

comment on column public.propostas.documento is
  'proposta: Proposta Comercial + Técnica. contrato: o Contrato Softeum Flow enviado para assinatura (PDF em pdf_comercial_path).';
comment on column public.propostas.campos_documento is
  'Valores dos campos do modelo que geraram o PDF (ver src/lib/documentos/campos.ts).';

-- A pagina publica de assinatura precisa saber se mostra "Contrato" ou
-- "Proposta". Mesma funcao de antes, com `documento` no retorno e os textos da
-- notificacao e da atividade dizendo o que foi aberto.
create or replace function public.obter_envelope_publico(
  p_token text,
  p_ip text default null,
  p_user_agent text default null
)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_sig record;
  v_result json;
  v_prop record;
  v_responsavel uuid;
  v_nome text;
begin
  select s.* into v_sig from public.signatarios s where s.token = p_token;
  if not found then
    raise exception 'link de assinatura invalido';
  end if;

  if v_sig.status = 'pendente' then
    update public.signatarios set
      status = 'visualizado',
      visualizado_em = now(),
      ip_visualizacao = coalesce(p_ip, ip_visualizacao),
      user_agent_visualizacao = coalesce(p_user_agent, user_agent_visualizacao)
    where id = v_sig.id;

    update public.envelopes set status = 'aguardando'
    where id = v_sig.envelope_id and status = 'enviado';

    select p.id, p.numero, p.tenant_id, p.negocio_id, p.documento into v_prop
    from public.envelopes e
    join public.propostas p on p.id = e.proposta_id
    where e.id = v_sig.envelope_id;

    if v_prop.id is not null then
      v_nome := case when v_prop.documento = 'contrato' then 'o contrato ' else 'a proposta ' end;
      select n.responsavel_id into v_responsavel from public.negocios n where n.id = v_prop.negocio_id;

      insert into public.notificacoes (usuario_id, tipo, titulo, corpo, link)
      select u.id, 'proposta_visualizada',
        'Cliente visualizou ' || v_nome || coalesce(v_prop.numero, ''),
        v_sig.nome || ' acabou de abrir o documento de assinatura.',
        '/negocios/' || v_prop.negocio_id
      from public.usuarios u
      where u.tenant_id = v_prop.tenant_id
        and (u.role = 'admin' or u.id = v_responsavel);

      insert into public.atividades (negocio_id, tipo, titulo, descricao)
      values (
        v_prop.negocio_id,
        'proposta',
        initcap(trim(v_nome)) || ' ' || coalesce(v_prop.numero, '') || ' visualizado pelo cliente',
        v_sig.nome || ' (' || v_sig.email || ') abriu o documento de assinatura.'
      );

      update public.negocios set ultima_atividade_em = now() where id = v_prop.negocio_id;
    end if;
  end if;

  select json_build_object(
    'signatario', json_build_object('id', s.id, 'nome', s.nome, 'email', s.email, 'papel', s.papel, 'status', s.status, 'ordem', s.ordem),
    'envelope', json_build_object('id', e.id, 'status', e.status, 'campos_assinatura', e.campos_assinatura),
    'outros_signatarios', (
      select json_agg(json_build_object('nome', s2.nome, 'papel', s2.papel, 'status', s2.status) order by s2.ordem)
      from public.signatarios s2 where s2.envelope_id = e.id
    ),
    'proposta', json_build_object(
      'numero', p.numero, 'versao', p.versao, 'aviso_previo_dias', p.aviso_previo_dias,
      'prazo_contrato_meses', p.prazo_contrato_meses,
      'valor_plataforma', p.valor_plataforma,
      'valor_uso', p.valor_uso, 'valor_excedente_pedido', p.valor_excedente_pedido,
      'documento', p.documento
    ),
    'negocio', json_build_object('titulo', n.titulo),
    'contato', json_build_object('nome', c.nome, 'empresa', c.empresa, 'cnpj', c.cnpj, 'email', c.email),
    'tenant', json_build_object('nome', t.nome, 'cor_primaria', t.cor_primaria),
    'documentos_assinados', case
      when e.status = 'concluido' and p.pdf_assinado_comercial_path is not null then json_build_object(
        'comercial', p.pdf_assinado_comercial_path,
        'tecnica', p.pdf_assinado_tecnica_path
      )
      else null
    end
  ) into v_result
  from public.signatarios s
  join public.envelopes e on e.id = s.envelope_id
  join public.propostas p on p.id = e.proposta_id
  join public.negocios n on n.id = p.negocio_id
  join public.contatos c on c.id = n.contato_id
  join public.tenants t on t.id = p.tenant_id
  where s.id = v_sig.id;

  return v_result;
end;
$function$;
