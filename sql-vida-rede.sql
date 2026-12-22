-- MaMuSBoaRD: notas pessoais, seguir, posts públicos e vitrine (22/12/2026)
begin;

create table if not exists public.notas_pessoais (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references auth.users(id) on delete cascade,
  titulo text not null check (char_length(trim(titulo)) between 1 and 120),
  conteudo text not null default '' check (char_length(conteudo) <= 20000),
  tipo text not null default 'ideia' check (tipo in ('ideia','npc','lugar','item','sessao','campanha')),
  campanha_id uuid references public.campanhas(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.notas_pessoais enable row level security;
drop policy if exists "Dono gerencia suas notas" on public.notas_pessoais;
create policy "Dono gerencia suas notas" on public.notas_pessoais
  for all to authenticated using (dono_id = auth.uid()) with check (dono_id = auth.uid());

create table if not exists public.seguidores (
  seguidor_id uuid not null references auth.users(id) on delete cascade,
  seguido_id uuid not null references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (seguidor_id, seguido_id),
  check (seguidor_id <> seguido_id)
);
alter table public.seguidores enable row level security;
drop policy if exists "Autenticados veem seguidores" on public.seguidores;
create policy "Autenticados veem seguidores" on public.seguidores
  for select to authenticated using (true);
drop policy if exists "Usuario segue como ele mesmo" on public.seguidores;
create policy "Usuario segue como ele mesmo" on public.seguidores
  for insert to authenticated with check (seguidor_id = auth.uid());
drop policy if exists "Usuario deixa de seguir" on public.seguidores;
create policy "Usuario deixa de seguir" on public.seguidores
  for delete to authenticated using (seguidor_id = auth.uid());

create table if not exists public.posts_campanha (
  id uuid primary key default gen_random_uuid(),
  campanha_id uuid not null references public.campanhas(id) on delete cascade,
  autor_id uuid not null references auth.users(id) on delete cascade,
  titulo text not null check (char_length(trim(titulo)) between 1 and 140),
  texto text not null check (char_length(trim(texto)) between 1 and 5000),
  criado_em timestamptz not null default now()
);
alter table public.posts_campanha enable row level security;
drop policy if exists "Posts publicos legiveis" on public.posts_campanha;
create policy "Posts publicos legiveis" on public.posts_campanha
  for select to anon, authenticated using (true);
drop policy if exists "Mestre publica post da campanha" on public.posts_campanha;
create policy "Mestre publica post da campanha" on public.posts_campanha
  for insert to authenticated
  with check (autor_id = auth.uid() and public.eh_mestre_da_campanha(campanha_id));
drop policy if exists "Autor ou mestre apaga post" on public.posts_campanha;
create policy "Autor ou mestre apaga post" on public.posts_campanha
  for delete to authenticated
  using (autor_id = auth.uid() or public.eh_mestre_da_campanha(campanha_id));

-- Vitrine deslogada: só mesas públicas recrutando e perfis procurando
drop policy if exists "Vitrine mesas publicas" on public.campanhas;
create policy "Vitrine mesas publicas" on public.campanhas
  for select to anon using (publica = true and procurando_jogadores = true);
drop policy if exists "Vitrine perfis procurando" on public.perfis;
create policy "Vitrine perfis procurando" on public.perfis
  for select to anon using (procurando_mesa = true or procurando_jogadores = true);

commit;
