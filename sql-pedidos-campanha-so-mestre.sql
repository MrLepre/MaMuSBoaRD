-- MaMuSBoaRD — pedidos de entrada: solicitante ve so o proprio
-- status; lista pendente e aceitar/recusar so mestre da campanha
-- (dono, membro papel mestre) ou master global. 28/12/2026.
-- Idempotente. Reseta TODAS as policies da tabela para nao sobrar
-- policy antiga mais aberta divergindo do repo.

begin;

alter table public.campanha_pedidos enable row level security;

-- Mestre = master global OU dono OU membro com papel mestre.
create or replace function public.eh_mestre_da_campanha(p_campanha uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.eh_master_global()
      or exists (
        select 1 from public.campanhas c
        where c.id = p_campanha and c.mestre_id = auth.uid()
      )
      or exists (
        select 1 from public.campanha_membros m
        where m.campanha_id = p_campanha
          and m.user_id = auth.uid()
          and m.papel = 'mestre'
      );
$$;
grant execute on function public.eh_mestre_da_campanha(uuid) to authenticated;
revoke execute on function public.eh_mestre_da_campanha(uuid) from public, anon;

-- Remove qualquer policy existente (inclusive divergente do repo).
do $$
declare pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'campanha_pedidos'
  loop
    execute format('drop policy if exists %I on public.campanha_pedidos', pol.policyname);
  end loop;
end $$;

-- Criar: so o proprio pedido, pendente.
create policy "Usuario cria proprio pedido"
on public.campanha_pedidos for insert to authenticated
with check (user_id = auth.uid() and status = 'pendente');

-- Ler: o proprio status OU mestre daquela campanha. Ninguem mais.
create policy "Proprio status ou mestre da campanha"
on public.campanha_pedidos for select to authenticated
using (user_id = auth.uid() or public.eh_mestre_da_campanha(campanha_id));

-- Sem update/delete direto: resolver so pela RPC abaixo.

revoke all on public.campanha_pedidos from anon;
grant select, insert on public.campanha_pedidos to authenticated;
revoke update, delete on public.campanha_pedidos from authenticated;

-- Resolver: so mestre da campanha/master global, e nunca o
-- proprio pedido (solicitante nao se aceita).
create or replace function public.resolver_pedido_campanha(
  p_pedido uuid,
  p_aceitar boolean
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campanha uuid;
  v_user uuid;
begin
  if auth.uid() is null then
    raise exception 'Sem permissão ou pedido inexistente';
  end if;

  select campanha_id, user_id into v_campanha, v_user
  from public.campanha_pedidos
  where id = p_pedido and status = 'pendente';

  if v_campanha is null
     or v_user = auth.uid()
     or not public.eh_mestre_da_campanha(v_campanha) then
    raise exception 'Sem permissão ou pedido inexistente';
  end if;

  if p_aceitar then
    insert into public.campanha_membros(campanha_id, user_id, papel)
    values (v_campanha, v_user, 'jogador')
    on conflict (campanha_id, user_id) do nothing;
  end if;

  update public.campanha_pedidos
  set status = case when p_aceitar then 'aceito' else 'recusado' end,
      resolved_at = now(),
      resolved_by = auth.uid()
  where id = p_pedido and status = 'pendente';

  return true;
end;
$$;

revoke execute on function public.resolver_pedido_campanha(uuid, boolean) from public, anon;
grant execute on function public.resolver_pedido_campanha(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';

commit;
