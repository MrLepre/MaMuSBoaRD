-- MaMuSBoaRD — sugestões de amigos por servidor Discord em comum.
-- Guarda só ID/nome dos servidores de quem autorizou o escopo guilds.
-- RLS: cada usuário lê/escreve/apaga apenas os próprios servidores.
-- Sugestões saem por RPC que cruza servidores sem expor a lista de terceiros.
begin;

create table if not exists public.discord_servidores_usuario (
  user_id uuid not null references auth.users(id) on delete cascade,
  guild_id text not null check (guild_id ~ '^[0-9]{5,25}$'),
  guild_name text not null check (char_length(guild_name) between 1 and 120),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, guild_id)
);
create index if not exists discord_servidores_guild_idx
  on public.discord_servidores_usuario (guild_id);

alter table public.discord_servidores_usuario enable row level security;

drop policy if exists discord_servidores_select_proprio on public.discord_servidores_usuario;
create policy discord_servidores_select_proprio
  on public.discord_servidores_usuario for select to authenticated
  using (user_id = auth.uid());

drop policy if exists discord_servidores_insert_proprio on public.discord_servidores_usuario;
create policy discord_servidores_insert_proprio
  on public.discord_servidores_usuario for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists discord_servidores_update_proprio on public.discord_servidores_usuario;
create policy discord_servidores_update_proprio
  on public.discord_servidores_usuario for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists discord_servidores_delete_proprio on public.discord_servidores_usuario;
create policy discord_servidores_delete_proprio
  on public.discord_servidores_usuario for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.discord_servidores_usuario from anon;
grant select, insert, update, delete on public.discord_servidores_usuario to authenticated;

create or replace function public.salvar_discord_servidores(p_servidores jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_total integer;
begin
  if v_uid is null then raise exception 'nao autenticado'; end if;
  if p_servidores is null or jsonb_typeof(p_servidores) <> 'array' then
    raise exception 'lista invalida';
  end if;
  if jsonb_array_length(p_servidores) > 200 then
    raise exception 'servidores demais';
  end if;

  delete from public.discord_servidores_usuario where user_id = v_uid;

  insert into public.discord_servidores_usuario (user_id, guild_id, guild_name)
  select v_uid,
         item->>'id',
         left(trim(item->>'name'), 120)
    from jsonb_array_elements(p_servidores) as item
   where (item->>'id') ~ '^[0-9]{5,25}$'
     and char_length(trim(coalesce(item->>'name',''))) between 1 and 120
  on conflict (user_id, guild_id) do update
     set guild_name = excluded.guild_name, atualizado_em = now();

  select count(*) into v_total
    from public.discord_servidores_usuario where user_id = v_uid;
  return v_total;
end;
$$;

create or replace function public.sugestoes_discord_servidores()
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  servidor_comum text,
  servidores_comuns integer,
  solicitacao_pendente boolean
)
language sql
security definer
set search_path = public
stable
as $$
  with meus as (
    select guild_id from public.discord_servidores_usuario where user_id = auth.uid()
  ),
  comuns as (
    select d.user_id,
           count(*)::integer as total,
           (array_agg(d.guild_name order by d.guild_name))[1] as servidor
      from public.discord_servidores_usuario d
      join meus m on m.guild_id = d.guild_id
     where d.user_id <> auth.uid()
     group by d.user_id
  )
  select p.id, p.username, p.display_name, p.avatar_url,
         c.servidor, c.total,
         exists (
           select 1 from public.solicitacoes_amizade s
            where s.status = 'pendente'
              and ((s.de_usuario = auth.uid() and s.para_usuario = p.id)
                or (s.de_usuario = p.id and s.para_usuario = auth.uid()))
         )
    from comuns c
    join public.perfis p on p.id = c.user_id
   where auth.uid() is not null
     and not exists (
       select 1 from public.amizades a
        where (a.user_a = auth.uid() and a.user_b = p.id)
           or (a.user_b = auth.uid() and a.user_a = p.id)
     )
   order by c.total desc, p.display_name asc
   limit 30;
$$;

revoke all on function public.salvar_discord_servidores(jsonb) from public, anon;
revoke all on function public.sugestoes_discord_servidores() from public, anon;
grant execute on function public.salvar_discord_servidores(jsonb) to authenticated;
grant execute on function public.sugestoes_discord_servidores() to authenticated;

notify pgrst, 'reload schema';
commit;
