-- MaMuSBoaRD x Tabletop Simulator — automação de comandos
-- Executado no Supabase (MesaRPG-Grupo) em 22/12/2026.
-- Nota: tts_codigo_valido usa search_path = public, extensions (pgcrypto fica em extensions;
-- com só public, a função SQL falha na criação com digest inexistente).

begin;
create table if not exists public.tts_comandos (
  id uuid primary key default gen_random_uuid(),
  campanha_id uuid not null references public.campanhas(id) on delete cascade,
  tipo text not null check (tipo in ('spawn_token', 'mover_objeto', 'anunciar')),
  dados jsonb not null default '{}'::jsonb,
  status text not null default 'pendente' check (status in ('pendente', 'executado', 'erro')),
  resultado text,
  criado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  executado_em timestamptz
);
create index if not exists tts_comandos_pendentes_idx on public.tts_comandos (campanha_id, status, criado_em);
alter table public.tts_comandos enable row level security;
drop policy if exists "Mestre gerencia comandos da mesa" on public.tts_comandos;
create policy "Mestre gerencia comandos da mesa" on public.tts_comandos for all to authenticated
using (public.eh_mestre_da_campanha(campanha_id)) with check (public.eh_mestre_da_campanha(campanha_id));
create or replace function public.tts_codigo_valido(p_campanha uuid, p_codigo text)
returns boolean language sql security definer set search_path = public, extensions as $$
  select exists (select 1 from public.tts_conexoes c
    where c.campanha_id = p_campanha
      and c.codigo_hash = encode(digest(upper(coalesce(p_codigo, '')), 'sha256'), 'hex'));
$$;
create or replace function public.tts_buscar_comandos(p_campanha uuid, p_codigo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_resultado jsonb;
begin
  if not public.tts_codigo_valido(p_campanha, p_codigo) then
    raise exception 'Código de conexão inválido.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo, 'dados', dados) order by criado_em), '[]'::jsonb)
    into v_resultado
  from (select * from public.tts_comandos
        where campanha_id = p_campanha and status = 'pendente'
        order by criado_em limit 20) pendentes;
  return v_resultado;
end; $$;
create or replace function public.tts_concluir_comando(p_campanha uuid, p_codigo text, p_comando uuid, p_ok boolean, p_resultado text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.tts_codigo_valido(p_campanha, p_codigo) then
    raise exception 'Código de conexão inválido.';
  end if;
  update public.tts_comandos
     set status = case when p_ok then 'executado' else 'erro' end,
         resultado = left(coalesce(p_resultado, ''), 500), executado_em = now()
   where id = p_comando and campanha_id = p_campanha and status = 'pendente';
  return found;
end; $$;
revoke execute on function public.tts_codigo_valido(uuid, text) from public, anon, authenticated;
revoke execute on function public.tts_buscar_comandos(uuid, text) from public;
grant execute on function public.tts_buscar_comandos(uuid, text) to anon, authenticated;
revoke execute on function public.tts_concluir_comando(uuid, text, uuid, boolean, text) from public;
grant execute on function public.tts_concluir_comando(uuid, text, uuid, boolean, text) to anon, authenticated;
commit;
