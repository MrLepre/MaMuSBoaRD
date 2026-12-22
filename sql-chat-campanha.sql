-- MaMuSBoaRD — Chat da campanha (fase 1, 21/12/2026). Executado no Supabase em 21/12/2026.
create table if not exists public.campanha_mensagens (
  id uuid primary key default gen_random_uuid(),
  campanha_id uuid not null references public.campanhas(id) on delete cascade,
  autor_id uuid not null references auth.users(id) on delete cascade,
  autor_nick text not null default '',
  texto text not null check (char_length(btrim(texto)) between 1 and 2000),
  criado_em timestamptz not null default now()
);
alter table public.campanha_mensagens enable row level security;
create index if not exists idx_campanha_mensagens_campanha_criado on public.campanha_mensagens (campanha_id, criado_em desc);
drop policy if exists "Membros leem mensagens da campanha" on public.campanha_mensagens;
drop policy if exists "Membro envia mensagem como ele mesmo" on public.campanha_mensagens;
drop policy if exists "Autor ou Mestre apaga mensagem" on public.campanha_mensagens;
create policy "Membros leem mensagens da campanha" on public.campanha_mensagens for select to authenticated using (public.eh_membro_da_campanha(campanha_id));
create policy "Membro envia mensagem como ele mesmo" on public.campanha_mensagens for insert to authenticated with check (autor_id = auth.uid() and public.eh_membro_da_campanha(campanha_id));
create policy "Autor ou Mestre apaga mensagem" on public.campanha_mensagens for delete to authenticated using (autor_id = auth.uid() or public.eh_mestre_da_campanha(campanha_id));
comment on table public.campanha_mensagens is 'Chat de texto por campanha da MaMuSBoaRD, isolado por campanha.';
