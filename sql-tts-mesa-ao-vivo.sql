-- MaMuSBoaRD x Tabletop Simulator — mesa ao vivo v1
-- Executado no Supabase (MesaRPG-Grupo) em 22/12/2026.
-- tts_conexoes: código de conexão (hash) por campanha; tts_estado: objetos publicados pelo TTS.

begin;
create extension if not exists pgcrypto;
create table if not exists public.tts_conexoes (
  campanha_id uuid primary key references public.campanhas(id) on delete cascade,
  codigo_hash text not null,
  criado_por uuid references auth.users(id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create table if not exists public.tts_estado (
  campanha_id uuid primary key references public.campanhas(id) on delete cascade,
  objetos jsonb not null default '[]'::jsonb,
  fundo jsonb,
  atualizado_em timestamptz not null default now()
);
alter table public.tts_estado add column if not exists fundo jsonb;
alter table public.tts_conexoes enable row level security;
alter table public.tts_estado enable row level security;
drop policy if exists "Membros veem mesa ao vivo" on public.tts_estado;
create policy "Membros veem mesa ao vivo"
on public.tts_estado for select to authenticated
using (public.eh_membro_da_campanha(campanha_id));
create or replace function public.tts_gerar_codigo(p_campanha uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_codigo text;
begin
  if not public.eh_mestre_da_campanha(p_campanha) then
    raise exception 'Apenas o mestre da campanha pode gerar o código.';
  end if;
  v_codigo := upper(substr(encode(gen_random_bytes(9), 'hex'), 1, 12));
  insert into public.tts_conexoes (campanha_id, codigo_hash, criado_por, atualizado_em)
  values (p_campanha, encode(digest(v_codigo, 'sha256'), 'hex'), auth.uid(), now())
  on conflict (campanha_id) do update
    set codigo_hash = excluded.codigo_hash, criado_por = excluded.criado_por, atualizado_em = now();
  return v_codigo;
end; $$;
drop function if exists public.tts_publicar_estado(uuid, text, jsonb);
create or replace function public.tts_publicar_estado(p_campanha uuid, p_codigo text, p_objetos jsonb, p_fundo jsonb default null)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_objetos is null or jsonb_typeof(p_objetos) <> 'array' then
    raise exception 'Objetos inválidos.';
  end if;
  if jsonb_array_length(p_objetos) > 300 then
    raise exception 'Objetos demais.';
  end if;
  if not exists (
    select 1 from public.tts_conexoes c
    where c.campanha_id = p_campanha
      and c.codigo_hash = encode(digest(upper(coalesce(p_codigo, '')), 'sha256'), 'hex')
  ) then
    raise exception 'Código de conexão inválido.';
  end if;
  if p_fundo is not null and jsonb_typeof(p_fundo) <> 'object' then
    raise exception 'Fundo inválido.';
  end if;
  insert into public.tts_estado (campanha_id, objetos, fundo, atualizado_em)
  values (p_campanha, p_objetos, p_fundo, now())
  on conflict (campanha_id) do update
    set objetos = excluded.objetos,
        fundo = case when p_fundo is null then public.tts_estado.fundo when p_fundo = '{}'::jsonb then null else excluded.fundo end,
        atualizado_em = now();
  return true;
end; $$;
revoke execute on function public.tts_gerar_codigo(uuid) from public, anon;
grant execute on function public.tts_gerar_codigo(uuid) to authenticated;
revoke execute on function public.tts_publicar_estado(uuid, text, jsonb, jsonb) from public;
grant execute on function public.tts_publicar_estado(uuid, text, jsonb, jsonb) to anon, authenticated;
commit;
