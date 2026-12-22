-- =============================================================
-- MaMuSBoaRD — Mensagens diretas entre usuários (fase 2, 21/12/2026)
-- Tabela public.mensagens_diretas com RLS: só os participantes leem,
-- cada um envia como ele mesmo e o destinatário marca como lida.
-- Publicada no Realtime para aviso de nova mensagem. Não apaga dados.
-- Execute no Supabase SQL Editor.
-- =============================================================
begin;
create table if not exists public.mensagens_diretas (
  id uuid primary key default gen_random_uuid(),
  de_usuario uuid not null references auth.users(id) on delete cascade,
  para_usuario uuid not null references auth.users(id) on delete cascade,
  texto text not null check (char_length(btrim(texto)) between 1 and 2000),
  lida_em timestamptz,
  criado_em timestamptz not null default now(),
  check (de_usuario <> para_usuario)
);
create index if not exists mensagens_diretas_conversa_idx
  on public.mensagens_diretas (de_usuario, para_usuario, criado_em);
create index if not exists mensagens_diretas_recebidas_idx
  on public.mensagens_diretas (para_usuario, criado_em desc);
alter table public.mensagens_diretas enable row level security;
drop policy if exists "Participantes leem a conversa" on public.mensagens_diretas;
create policy "Participantes leem a conversa"
on public.mensagens_diretas for select to authenticated
using (de_usuario = auth.uid() or para_usuario = auth.uid());
drop policy if exists "Usuario envia como ele mesmo" on public.mensagens_diretas;
create policy "Usuario envia como ele mesmo"
on public.mensagens_diretas for insert to authenticated
with check (de_usuario = auth.uid());
drop policy if exists "Destinatario marca como lida" on public.mensagens_diretas;
create policy "Destinatario marca como lida"
on public.mensagens_diretas for update to authenticated
using (para_usuario = auth.uid())
with check (para_usuario = auth.uid());
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'mensagens_diretas'
  ) then
    alter publication supabase_realtime add table public.mensagens_diretas;
  end if;
end $$;
commit;
