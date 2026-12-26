-- MaMuSBoaRD — imagens das notas do Obsidian na galeria da campanha
-- Marcelo, 26/12/2026: as imagens embutidas nas notas importadas
-- entram na galeria da campanha, álbum "Imagens das notas", ligadas
-- às notas que as usam. Privacidade segue a nota: imagem de nota
-- privada só o dono vê; compartilhada, a campanha; pública, todo
-- mundo. Arquivo fica em bucket privado e só sai por URL assinada
-- para quem a RLS deixar ler a linha da galeria.
-- Idempotente: rodar de novo não duplica nem quebra o que existe.

begin;

-- Metadados da imagem importada na própria linha da galeria.
alter table public.galeria_imagens
  add column if not exists nome text,
  add column if not exists pasta text not null default 'Geral',
  add column if not exists publico boolean not null default true,
  add column if not exists storage_path text,
  add column if not exists criado_por uuid,
  add column if not exists dono_id uuid,
  add column if not exists bucket text,
  add column if not exists chave_importacao text,
  add column if not exists hash text,
  add column if not exists tamanho_bytes bigint,
  add column if not exists mime text;

create unique index if not exists galeria_imagens_dono_chave_uidx
  on public.galeria_imagens (dono_id, chave_importacao)
  where chave_importacao is not null;

-- Ligação imagem <-> nota(s) que usam a imagem.
create table if not exists public.galeria_nota_links (
  imagem_id integer not null references public.galeria_imagens(id) on delete cascade,
  nota_id uuid not null references public.notas_pessoais(id) on delete cascade,
  referencia text,
  criado_em timestamptz not null default now(),
  primary key (imagem_id, nota_id)
);
alter table public.galeria_nota_links enable row level security;

-- Quem pode ler uma nota (mesma regra do Cofre).
create or replace function public.nota_legivel(p_nota uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.notas_pessoais n
    where n.id = p_nota
      and (n.publica
           or n.dono_id = auth.uid()
           or (n.compartilhada and n.campanha_id is not null
               and public.eh_membro_da_campanha(n.campanha_id)))
  );
$$;
revoke execute on function public.nota_legivel(uuid) from public;
grant execute on function public.nota_legivel(uuid) to anon, authenticated;

-- Imagem de nota é legível se o dono é você ou alguma nota ligada
-- é legível para você. Sem nota ligada, só o dono.
create or replace function public.imagem_nota_legivel(p_imagem integer)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.galeria_imagens g
    where g.id = p_imagem
      and (g.dono_id = auth.uid()
           or exists (select 1 from public.galeria_nota_links l
                      where l.imagem_id = g.id
                        and public.nota_legivel(l.nota_id)))
  );
$$;
revoke execute on function public.imagem_nota_legivel(integer) from public;
grant execute on function public.imagem_nota_legivel(integer) to anon, authenticated;

-- Links: lê quem lê a nota ou é dono da imagem; escreve o dono da
-- imagem ligando só às próprias notas.
drop policy if exists "Le link imagem nota" on public.galeria_nota_links;
create policy "Le link imagem nota" on public.galeria_nota_links
  for select to anon, authenticated
  using (public.nota_legivel(nota_id) or public.imagem_nota_legivel(imagem_id));
drop policy if exists "Dono liga imagem as suas notas" on public.galeria_nota_links;
create policy "Dono liga imagem as suas notas" on public.galeria_nota_links
  for all to authenticated
  using (exists (select 1 from public.galeria_imagens g
                 where g.id = imagem_id and g.dono_id = auth.uid()))
  with check (exists (select 1 from public.galeria_imagens g
                      where g.id = imagem_id and g.dono_id = auth.uid())
              and exists (select 1 from public.notas_pessoais n
                          where n.id = nota_id and n.dono_id = auth.uid()));
grant select on public.galeria_nota_links to anon, authenticated;
grant insert, update, delete on public.galeria_nota_links to authenticated;

-- Galeria: mantém leitura pública da campanha e gestão do mestre;
-- soma dono e imagem-de-nota legível. Imagem importada nasce
-- publico=false, então membro NÃO lê pela regra antiga.
alter table public.galeria_imagens enable row level security;
drop policy if exists "Dono ou nota le imagem da galeria" on public.galeria_imagens;
create policy "Dono ou nota le imagem da galeria" on public.galeria_imagens
  for select to anon, authenticated
  using (dono_id = auth.uid()
         or (chave_importacao is not null and public.imagem_nota_legivel(id)));
drop policy if exists "Dono importa imagem das notas" on public.galeria_imagens;
create policy "Dono importa imagem das notas" on public.galeria_imagens
  for insert to authenticated
  with check (dono_id = auth.uid() and criado_por = auth.uid()
              and publico = false and pasta = 'Imagens das notas');
drop policy if exists "Dono atualiza imagem das notas" on public.galeria_imagens;
create policy "Dono atualiza imagem das notas" on public.galeria_imagens
  for update to authenticated
  using (dono_id = auth.uid())
  with check (dono_id = auth.uid() and publico = false);
drop policy if exists "Dono apaga imagem das notas" on public.galeria_imagens;
create policy "Dono apaga imagem das notas" on public.galeria_imagens
  for delete to authenticated
  using (dono_id = auth.uid() and chave_importacao is not null);
grant select on public.galeria_imagens to anon, authenticated;
grant insert, update, delete on public.galeria_imagens to authenticated;

-- Bucket privado das imagens das notas: caminho <dono_id>/<hash>.<ext>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notas-imagens', 'notas-imagens', false, 12582912,
        array['image/png','image/jpeg','image/gif','image/webp','image/svg+xml'])
on conflict (id) do update
  set public = false, file_size_limit = 12582912,
      allowed_mime_types = array['image/png','image/jpeg','image/gif','image/webp','image/svg+xml'];

drop policy if exists "Dono envia imagem das notas" on storage.objects;
create policy "Dono envia imagem das notas" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'notas-imagens'
              and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists "Le imagem das notas pela nota" on storage.objects;
create policy "Le imagem das notas pela nota" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'notas-imagens'
         and (split_part(name, '/', 1) = auth.uid()::text
              or exists (select 1 from public.galeria_imagens g
                         where g.bucket = 'notas-imagens'
                           and g.storage_path = name
                           and public.imagem_nota_legivel(g.id))));
drop policy if exists "Dono apaga imagem das notas" on storage.objects;
create policy "Dono apaga imagem das notas" on storage.objects
  for delete to authenticated
  using (bucket_id = 'notas-imagens'
         and split_part(name, '/', 1) = auth.uid()::text);

notify pgrst, 'reload schema';
commit;
