-- MaMuSBoaRD — importador Obsidian do player (28/12/2026)
-- Player importou e o banco recusou sem mostrar o erro. Este SQL é
-- idempotente: garante coluna, índice único do upsert e policies de
-- dono+membro, sem afrouxar nada (nota importada nasce privada).
begin;

alter table public.notas_pessoais
  add column if not exists chave_importacao text;
alter table public.notas_pessoais
  add column if not exists categoria text;
alter table public.notas_pessoais
  add column if not exists campanha_id uuid references public.campanhas(id) on delete set null;

create unique index if not exists notas_pessoais_importacao_campanha_uidx
  on public.notas_pessoais (dono_id, campanha_id, chave_importacao);

alter table public.notas_pessoais enable row level security;

drop policy if exists "Dono le suas notas" on public.notas_pessoais;
create policy "Dono le suas notas" on public.notas_pessoais
  for select to authenticated
  using (dono_id = auth.uid());

drop policy if exists "Dono cria nota na campanha" on public.notas_pessoais;
create policy "Dono cria nota na campanha" on public.notas_pessoais
  for insert to authenticated
  with check (dono_id = auth.uid()
              and campanha_id is not null
              and public.eh_membro_da_campanha(campanha_id));

drop policy if exists "Dono edita nota na campanha" on public.notas_pessoais;
create policy "Dono edita nota na campanha" on public.notas_pessoais
  for update to authenticated
  using (dono_id = auth.uid())
  with check (dono_id = auth.uid()
              and campanha_id is not null
              and public.eh_membro_da_campanha(campanha_id));

revoke select on public.notas_pessoais from anon;
grant select, insert, update, delete on public.notas_pessoais to authenticated;

notify pgrst, 'reload schema';
commit;
