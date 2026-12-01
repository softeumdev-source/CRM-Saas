-- ---------------------------------------------------------------------------
-- O Softeum Sign mudou de endereço: crm.softeum.com.br passou a ser o CRM
-- (Softeum Vendas), e a plataforma de assinatura vive em
-- https://assinatura.softeum.com.br.
--
-- Os cron jobs do pg_cron chamam o app de volta pelo `app_url` do Vault
-- (lembretes etc.). Com o endereço antigo, eles batiam no CRM. Aqui o segredo
-- é atualizado; se por algum motivo não existir, é criado.
--
-- O valor é um endereço público, não um segredo de verdade: pode ficar no
-- arquivo. O `cron_secret` NÃO é tocado.
-- ---------------------------------------------------------------------------

do $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'app_url';
  if v_id is null then
    perform vault.create_secret('https://assinatura.softeum.com.br', 'app_url');
  else
    perform vault.update_secret(v_id, 'https://assinatura.softeum.com.br');
  end if;
end
$$;
