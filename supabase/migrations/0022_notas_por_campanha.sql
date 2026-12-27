-- MaMuSBoaRD — notas individuais por campanha
-- Marcelo, 26/12/2026: as notas de Luvas & Dragões apareciam em
-- Contos de Partunax. Causa: nota pública era global e nota do dono
-- não tinha campanha. Agora trocar de campanha troca o cofre inteiro.
-- Pública = pública dentro daquela campanha, para membros atuais e
-- futuros dela. Visitante e player de outra campanha não leem.
-- Migração segura: só associa as notas atuais do dono das 26 notas
-- públicas de Luvas & Dragões à campanha de nome exato
-- "Luvas & Dragões". Se ela não existir uma única vez, ou se houver
-- nota antiga sem campanha de outro dono, para sem gravar nada.
-- Idempotente: rodar de novo não duplica nem muda visibilidade.

begin;

do $$
declare
  v_luvas uuid;
  v_quantas integer;
  v_dono uuid;
  v_donos integer;
  v_publicas integer;
  v_orfas integer;
  v_nomes text;
begin
  select count(*) into v_quantas
  from public.campanhas
  where nome = 'Luvas & Dragões';

  if v_quantas <> 1 then
    select coalesce(string_agg(nome, ', ' order by nome), '(nenhuma)')
      into v_nomes
    from public.campanhas;
    raise exception 'Campanha exata "Luvas & Dragões" não encontrada uma única vez (%). Campanhas existentes: %',
      v_quantas, v_nomes;
  end if;

  select id into v_luvas
  from public.campanhas
  where nome = 'Luvas & Dragões';

  select count(*), count(distinct dono_id)
    into v_publicas, v_donos
  from public.notas_pessoais
  where chave_publica like 'luvas:%';

  if v_publicas <> 26 or v_donos <> 1 then
    raise exception 'Esperava 26 notas públicas luvas:* de um único dono; achei % nota(s) de % dono(s). Nada foi migrado.',
      v_publicas, v_donos;
  end if;

  select dono_id into v_dono
  from public.notas_pessoais
  where chave_publica like 'luvas:%'
  limit 1;

  -- As 1.334 notas atuais dele (importadas, públicas e próprias)
  -- pertencem a Luvas & Dragões, estejam sem campanha ou marcadas
  -- numa campanha errada pelo modelo antigo.
  update public.notas_pessoais
     set campanha_id = v_luvas
   where dono_id = v_dono
     and campanha_id is distinct from v_luvas;

  -- Nota antiga sem campanha de outro dono não é chutada para uma
  -- campanha: para e avisa, para não vazar nem sumir com nota alheia.
  select count(*) into v_orfas
  from public.notas_pessoais
  where campanha_id is null;

  if v_orfas > 0 then
    raise exception 'Há % nota(s) antiga(s) sem campanha de outro dono. Nada foi migrado; confira a quem pertencem antes de escopar.',
      v_orfas;
  end if;

  -- Imagens importadas ligadas às notas migradas acompanham a nota.
  update public.galeria_imagens g
     set campanha_id = v_luvas
   where g.pasta = 'Imagens das notas'
     and exists (
       select 1
       from public.galeria_nota_links l
       join public.notas_pessoais n on n.id = l.nota_id
       where l.imagem_id = g.id
         and n.campanha_id = v_luvas
     )
     and g.campanha_id is distinct from v_luvas;
end;
$$;

-- Dedupe por campanha: importar o mesmo cofre em outra campanha
-- cria as notas/imagens dela, sem misturar com a primeira.
drop index if exists public.notas_pessoais_chave_publica_uidx;
create unique index if not exists notas_pessoais_campanha_chave_publica_uidx
  on public.notas_pessoais (campanha_id, chave_publica)
  where chave_publica is not null;

drop index if exists public.notas_pessoais_importacao_uidx;
create unique index if not exists notas_pessoais_importacao_campanha_uidx
  on public.notas_pessoais (dono_id, campanha_id, chave_importacao)
  where chave_importacao is not null;

drop index if exists public.galeria_imagens_dono_chave_uidx;
create unique index if not exists galeria_imagens_dono_campanha_chave_uidx
  on public.galeria_imagens (dono_id, campanha_id, chave_importacao)
  where chave_importacao is not null;

create index if not exists notas_pessoais_campanha_dono_idx
  on public.notas_pessoais (campanha_id, dono_id);

alter table public.notas_pessoais enable row level security;

-- Dono lê/apaga as próprias; criar/editar exige campanha da qual
-- ele é membro (mestre local e master global contam como membro).
drop policy if exists "Dono gerencia suas notas" on public.notas_pessoais;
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

drop policy if exists "Dono apaga suas notas" on public.notas_pessoais;
create policy "Dono apaga suas notas" on public.notas_pessoais
  for delete to authenticated
  using (dono_id = auth.uid());

-- Pública/compartilhada: só membro daquela campanha lê. Sem leitura
-- anônima de nota de campanha específica.
drop policy if exists "Notas publicas legiveis" on public.notas_pessoais;
create policy "Notas publicas legiveis" on public.notas_pessoais
  for select to authenticated
  using (publica = true
         and campanha_id is not null
         and public.eh_membro_da_campanha(campanha_id));

drop policy if exists "Campanha le nota compartilhada" on public.notas_pessoais;
create policy "Campanha le nota compartilhada" on public.notas_pessoais
  for select to authenticated
  using (compartilhada = true
         and campanha_id is not null
         and public.eh_membro_da_campanha(campanha_id));

revoke select on public.notas_pessoais from anon;
grant select, insert, update, delete on public.notas_pessoais to authenticated;

-- Player comum não torna nota pública: só mestre daquela campanha
-- ou master global. Chave de seed continua só do master global.
create or replace function public.notas_pessoais_proteger_publica()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and new.campanha_id is null then
    raise exception 'Nota precisa de uma campanha.'
      using errcode = '23502';
  end if;
  if auth.uid() is not null
     and new.publica
     and not public.eh_master_global()
     and not public.eh_mestre_da_campanha(new.campanha_id) then
    raise exception 'Só o mestre desta campanha publica nota para a campanha.'
      using errcode = '42501';
  end if;
  if auth.uid() is not null
     and new.chave_publica is not null
     and not public.eh_master_global() then
    raise exception 'Só o master global usa chave de nota pública.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists notas_pessoais_proteger_publica on public.notas_pessoais;
create trigger notas_pessoais_proteger_publica
  before insert or update on public.notas_pessoais
  for each row execute function public.notas_pessoais_proteger_publica();

-- Imagem de nota segue a nota já escopada por campanha.
create or replace function public.nota_legivel(p_nota uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.notas_pessoais n
    where n.id = p_nota
      and (n.dono_id = auth.uid()
           or (n.campanha_id is not null
               and public.eh_membro_da_campanha(n.campanha_id)
               and (n.publica or n.compartilhada)))
  );
$$;
revoke execute on function public.nota_legivel(uuid) from public;
grant execute on function public.nota_legivel(uuid) to anon, authenticated;

-- Importar imagem exige a campanha dela; editar não troca de campanha
-- para uma da qual o dono não é membro.
drop policy if exists "Dono importa imagem das notas" on public.galeria_imagens;
create policy "Dono importa imagem das notas" on public.galeria_imagens
  for insert to authenticated
  with check (dono_id = auth.uid() and criado_por = auth.uid()
              and publico = false and pasta = 'Imagens das notas'
              and campanha_id is not null
              and public.eh_membro_da_campanha(campanha_id));

drop policy if exists "Dono atualiza imagem das notas" on public.galeria_imagens;
create policy "Dono atualiza imagem das notas" on public.galeria_imagens
  for update to authenticated
  using (dono_id = auth.uid())
  with check (dono_id = auth.uid() and publico = false
              and campanha_id is not null
              and public.eh_membro_da_campanha(campanha_id));

-- Ligação imagem <-> nota só dentro da mesma campanha.
drop policy if exists "Dono liga imagem as suas notas" on public.galeria_nota_links;
create policy "Dono liga imagem as suas notas" on public.galeria_nota_links
  for all to authenticated
  using (exists (select 1 from public.galeria_imagens g
                 where g.id = imagem_id and g.dono_id = auth.uid()))
  with check (exists (select 1 from public.galeria_imagens g
                      join public.notas_pessoais n
                        on n.campanha_id = g.campanha_id
                      where g.id = imagem_id
                        and g.dono_id = auth.uid()
                        and n.id = nota_id
                        and n.dono_id = auth.uid()));

notify pgrst, 'reload schema';
commit;
