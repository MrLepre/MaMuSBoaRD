-- MaMuSBoaRD x Tabletop Simulator — rolagens compartilhadas
-- Executado no Supabase (MesaRPG-Grupo) em 22/12/2026.

begin;
create table if not exists public.tts_rolagens (
  id uuid primary key default gen_random_uuid(),
  campanha_id uuid not null references public.campanhas(id) on delete cascade,
  nick text not null default 'Jogador',
  descricao text not null default '',
  resultado text not null default '',
  origem text not null check (origem in ('tabletop', 'mamusboard')),
  criado_em timestamptz not null default now()
);
create index if not exists tts_rolagens_campanha_idx on public.tts_rolagens (campanha_id, criado_em desc);
alter table public.tts_rolagens enable row level security;
drop policy if exists "Membros veem rolagens da mesa" on public.tts_rolagens;
create policy "Membros veem rolagens da mesa" on public.tts_rolagens for select to authenticated
using (public.eh_membro_da_campanha(campanha_id));
drop policy if exists "Membro registra rolagem do site" on public.tts_rolagens;
create policy "Membro registra rolagem do site" on public.tts_rolagens for insert to authenticated
with check (public.eh_membro_da_campanha(campanha_id) and origem = 'mamusboard');
drop policy if exists "Membro anuncia rolagem no Tabletop" on public.tts_comandos;
create policy "Membro anuncia rolagem no Tabletop" on public.tts_comandos for insert to authenticated
with check (public.eh_membro_da_campanha(campanha_id) and tipo = 'anunciar');
create or replace function public.tts_publicar_rolagem(p_campanha uuid, p_codigo text, p_nick text, p_descricao text, p_resultado text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.tts_codigo_valido(p_campanha, p_codigo) then
    raise exception 'Código de conexão inválido.';
  end if;
  insert into public.tts_rolagens (campanha_id, nick, descricao, resultado, origem)
  values (p_campanha, left(coalesce(p_nick, 'Jogador'), 80), left(coalesce(p_descricao, ''), 500),
          left(coalesce(p_resultado, ''), 500), 'tabletop');
  return true;
end; $$;
revoke execute on function public.tts_publicar_rolagem(uuid, text, text, text, text) from public;
grant execute on function public.tts_publicar_rolagem(uuid, text, text, text, text) to anon, authenticated;
commit;
