-- MaMuSBoaRD — recuperação de senha aprovada pelo master global
-- + troca obrigatória no próximo acesso das contas existentes.
--
-- Ordem segura: aplicar este SQL e publicar a Edge Function
-- aprovar-reset-senha ANTES de publicar o front-end que usa estes recursos.
-- Idempotente: pode ser executado novamente sem duplicar pedidos nem
-- reativar a troca obrigatória de quem já concluiu (o seed usa DO NOTHING).
--
-- Limite conhecido: concluir_troca_senha() apenas limpa a própria flag.
-- O front chama essa RPC depois de supabase.auth.updateUser({password}).
-- Não é prova criptográfica da troca, mas a tabela não aceita escrita
-- direta do cliente; só RPCs security definer e a Edge Function escrevem.

begin;

create extension if not exists pgcrypto with schema extensions;

-- Contas novas usam e-mail real no Auth, então o nick precisa de trava
-- própria. Antes de aplicar, conferir se não há username duplicado
-- ignorando caixa/espaços; se houver, resolver manualmente primeiro.
create unique index if not exists perfis_username_unico_idx
  on public.perfis (lower(regexp_replace(username, '\s+', '', 'g')))
  where username is not null and trim(username) <> '';

create table if not exists public.conta_seguranca (
  usuario_id uuid primary key references auth.users(id) on delete cascade,
  troca_senha_obrigatoria boolean not null default false,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.pedidos_reset_senha (
  id uuid primary key default extensions.gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  nick text not null,
  status text not null default 'pendente'
    check (status in ('pendente', 'aprovado', 'recusado', 'expirado')),
  criado_em timestamptz not null default now(),
  resolvido_em timestamptz,
  resolvido_por uuid references auth.users(id) on delete set null
);

create unique index if not exists pedidos_reset_senha_um_pendente_idx
  on public.pedidos_reset_senha (usuario_id)
  where status = 'pendente';

create index if not exists pedidos_reset_senha_status_criado_idx
  on public.pedidos_reset_senha (status, criado_em desc);

alter table public.conta_seguranca enable row level security;
alter table public.pedidos_reset_senha enable row level security;

revoke all on table public.conta_seguranca from anon, authenticated;
revoke all on table public.pedidos_reset_senha from anon, authenticated;
grant select on table public.conta_seguranca to authenticated;
grant select on table public.pedidos_reset_senha to authenticated;

drop policy if exists "conta_seguranca: ler a propria" on public.conta_seguranca;
create policy "conta_seguranca: ler a propria"
  on public.conta_seguranca
  for select
  to authenticated
  using (usuario_id = auth.uid());

drop policy if exists "pedidos_reset_senha: master le" on public.pedidos_reset_senha;
create policy "pedidos_reset_senha: master le"
  on public.pedidos_reset_senha
  for select
  to authenticated
  using (public.eh_master_global());

-- Solicitação pública com resposta sempre genérica (void).
-- Resolve o nick sem revelar se a conta existe. Cooldown de 1 hora por
-- conta após qualquer pedido e no máximo um pedido pendente por conta.
create or replace function public.solicitar_reset_senha(p_nick text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_nick text := lower(regexp_replace(coalesce(p_nick, ''), '\s+', '', 'g'));
  v_usuario_id uuid;
  v_nick_canonico text;
  v_email text;
begin
  if length(v_nick) < 2 or length(v_nick) > 80 then
    return;
  end if;

  select p.id,
         coalesce(nullif(trim(p.username), ''), nullif(trim(p.display_name), ''), v_nick),
         u.email
    into v_usuario_id, v_nick_canonico, v_email
    from public.perfis p
    join auth.users u on u.id = p.id
   where lower(regexp_replace(coalesce(p.username, ''), '\s+', '', 'g')) = v_nick
      or lower(regexp_replace(coalesce(p.display_name, ''), '\s+', '', 'g')) = v_nick
   order by case
     when lower(regexp_replace(coalesce(p.username, ''), '\s+', '', 'g')) = v_nick then 0
     else 1
   end
   limit 1;

  -- Conta inexistente ou master global: silêncio, igual aos demais casos.
  if v_usuario_id is null or lower(coalesce(v_email, '')) = 'mrlepre@rpg.local' then
    return;
  end if;

  if exists (
    select 1
      from public.pedidos_reset_senha r
     where r.usuario_id = v_usuario_id
       and (r.status = 'pendente' or r.criado_em > now() - interval '1 hour')
  ) then
    return;
  end if;

  insert into public.pedidos_reset_senha (usuario_id, nick)
  values (v_usuario_id, v_nick_canonico)
  on conflict (usuario_id) where status = 'pendente' do nothing;
end;
$$;

create or replace function public.concluir_troca_senha()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'nao_autenticado';
  end if;

  insert into public.conta_seguranca (
    usuario_id, troca_senha_obrigatoria, atualizado_em
  ) values (
    auth.uid(), false, now()
  )
  on conflict (usuario_id) do update
    set troca_senha_obrigatoria = false,
        atualizado_em = now();
end;
$$;

create or replace function public.recusar_reset_senha(p_pedido_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_linhas integer;
begin
  if not public.eh_master_global() then
    raise exception 'sem_permissao';
  end if;

  update public.pedidos_reset_senha
     set status = 'recusado',
         resolvido_em = now(),
         resolvido_por = auth.uid()
   where id = p_pedido_id
     and status = 'pendente';

  get diagnostics v_linhas = row_count;
  return v_linhas > 0;
end;
$$;

revoke all on function public.solicitar_reset_senha(text) from public;
revoke all on function public.concluir_troca_senha() from public;
revoke all on function public.recusar_reset_senha(uuid) from public;
grant execute on function public.solicitar_reset_senha(text) to anon, authenticated;
grant execute on function public.concluir_troca_senha() to authenticated;
grant execute on function public.recusar_reset_senha(uuid) to authenticated;

-- Seed da implantação: todas as contas que já existem neste momento,
-- exceto o master global, trocam a senha no próximo acesso.
-- DO NOTHING preserva quem já concluiu se o SQL for reaplicado e não
-- inclui contas criadas depois desta implantação.
insert into public.conta_seguranca (
  usuario_id, troca_senha_obrigatoria, atualizado_em
)
select u.id, true, now()
  from auth.users u
 where lower(coalesce(u.email, '')) <> 'mrlepre@rpg.local'
on conflict (usuario_id) do nothing;

insert into public.conta_seguranca (
  usuario_id, troca_senha_obrigatoria, atualizado_em
)
select u.id, false, now()
  from auth.users u
 where lower(coalesce(u.email, '')) = 'mrlepre@rpg.local'
on conflict (usuario_id) do update
  set troca_senha_obrigatoria = false,
      atualizado_em = now();

commit;
