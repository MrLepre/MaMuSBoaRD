-- Agenda de sessão + presença + elogios (reputação leve)
begin;
create table if not exists public.sessoes_agendadas(
  id uuid primary key default gen_random_uuid(),
  campanha_id uuid not null references public.campanhas(id) on delete cascade,
  titulo text not null default 'Sessão',
  quando timestamptz not null,
  criado_por uuid not null,
  criado_em timestamptz not null default now()
);
alter table public.sessoes_agendadas enable row level security;
drop policy if exists "Membros veem agenda" on public.sessoes_agendadas;
create policy "Membros veem agenda" on public.sessoes_agendadas for select to authenticated using (eh_membro_da_campanha(campanha_id));
drop policy if exists "Mestre agenda sessao" on public.sessoes_agendadas;
create policy "Mestre agenda sessao" on public.sessoes_agendadas for insert to authenticated with check (criado_por=auth.uid() and eh_mestre_da_campanha(campanha_id));
drop policy if exists "Mestre apaga agenda" on public.sessoes_agendadas;
create policy "Mestre apaga agenda" on public.sessoes_agendadas for delete to authenticated using (eh_mestre_da_campanha(campanha_id));

create table if not exists public.presencas(
  sessao_id uuid not null references public.sessoes_agendadas(id) on delete cascade,
  usuario_id uuid not null,
  vou boolean not null default true,
  criado_em timestamptz not null default now(),
  primary key(sessao_id,usuario_id)
);
alter table public.presencas enable row level security;
drop policy if exists "Autenticados veem presencas" on public.presencas;
create policy "Autenticados veem presencas" on public.presencas for select to authenticated using (true);
drop policy if exists "Usuario confirma presenca" on public.presencas;
create policy "Usuario confirma presenca" on public.presencas for insert to authenticated with check (usuario_id=auth.uid());
drop policy if exists "Usuario muda presenca" on public.presencas;
create policy "Usuario muda presenca" on public.presencas for update to authenticated using (usuario_id=auth.uid()) with check (usuario_id=auth.uid());

create table if not exists public.elogios(
  de_usuario uuid not null,
  para_usuario uuid not null,
  criado_em timestamptz not null default now(),
  primary key(de_usuario,para_usuario),
  check (de_usuario<>para_usuario)
);
alter table public.elogios enable row level security;
drop policy if exists "Autenticados veem elogios" on public.elogios;
create policy "Autenticados veem elogios" on public.elogios for select to authenticated using (true);
drop policy if exists "Usuario elogia como ele mesmo" on public.elogios;
create policy "Usuario elogia como ele mesmo" on public.elogios for insert to authenticated with check (de_usuario=auth.uid());
drop policy if exists "Usuario retira elogio" on public.elogios;
create policy "Usuario retira elogio" on public.elogios for delete to authenticated using (de_usuario=auth.uid());
commit;
