-- MaMuSBoaRD x Tabletop Simulator — correcao RLS ao trocar o mapa
-- Marcelo, 26/12/2026: master trocando o mapa da mesa recebeu
-- "new row violates row-level security policy". A tela reconhece o
-- master global/mestre local, mas eh_mestre_da_campanha no banco
-- podia estar numa versao antiga que so aceita campanhas.mestre_id.
-- Sem isso, o upload da copia recortada (storage galeria), o insert
-- na galeria (PC/URL/mapas fixos) e a fila de comandos recusam.
-- Correcao estreita: mestre = master global OU mestre_id da campanha
-- OU membro com papel mestre naquela campanha. Player continua fora,
-- outra campanha continua fora. Idempotente.

begin;

create or replace function public.eh_mestre_da_campanha(p_campanha uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.eh_master_global()
      or exists (
        select 1 from public.campanhas c
        where c.id = p_campanha and c.mestre_id = auth.uid()
      )
      or exists (
        select 1 from public.campanha_membros m
        where m.campanha_id = p_campanha
          and m.user_id = auth.uid()
          and m.papel = 'mestre'
      );
$$;

grant execute on function public.eh_mestre_da_campanha(uuid) to authenticated;

-- Galeria da campanha: mestre local/global insere na campanha ativa.
alter table public.galeria_imagens enable row level security;
drop policy if exists "Mestre ou Master insere galeria ativa" on public.galeria_imagens;
drop policy if exists "Mestre insere galeria ativa" on public.galeria_imagens;
create policy "Mestre ou Master insere galeria ativa"
on public.galeria_imagens for insert to authenticated
with check (
  public.eh_mestre_da_campanha(campanha_id)
  and public.eh_campanha_ativa(campanha_id)
  and (criado_por is null or criado_por = auth.uid())
  and (dono_id is null or dono_id = auth.uid())
);

-- Storage da galeria publica: caminho comeca com o id da campanha.
-- So mestre daquela campanha envia; caminho sem uuid nao passa.
drop policy if exists "Mestre da campanha envia galeria pública" on storage.objects;
drop policy if exists "Mestre envia arquivos da galeria pública" on storage.objects;
drop policy if exists "Mestre envia galeria pública" on storage.objects;
create policy "Mestre da campanha envia galeria pública"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'galeria'
  and split_part(name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  and public.eh_mestre_da_campanha(split_part(name, '/', 1)::uuid)
  and public.eh_campanha_ativa(split_part(name, '/', 1)::uuid)
);

-- Fila de comandos da mesa: mestre local/global gerencia a propria.
alter table public.tts_comandos enable row level security;
drop policy if exists "Mestre gerencia comandos da mesa" on public.tts_comandos;
create policy "Mestre gerencia comandos da mesa"
on public.tts_comandos for all to authenticated
using (public.eh_mestre_da_campanha(campanha_id))
with check (public.eh_mestre_da_campanha(campanha_id));

-- RPC de trocar mapa recriada igual, garantindo a validacao estreita:
-- so mestre local/global, imagem da galeria da mesma campanha.
create or replace function public.tts_trocar_mapa(
  p_campanha uuid,
  p_imagem_id integer,
  p_url text,
  p_nome text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_nome text := left(coalesce(nullif(trim(p_nome), ''), 'Mapa da mesa'), 160);
begin
  if auth.uid() is null or not public.eh_mestre_da_campanha(p_campanha) then
    raise exception 'So o mestre desta campanha troca o mapa da mesa.'
      using errcode = '42501';
  end if;
  if p_url is null or p_url !~ '^https://[^[:space:]]+$' or length(p_url) > 2000 then
    raise exception 'URL do mapa invalida.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.galeria_imagens g
    where g.id = p_imagem_id
      and g.campanha_id = p_campanha
  ) then
    raise exception 'Esta imagem nao esta na galeria desta campanha.'
      using errcode = '42501';
  end if;

  update public.tts_comandos
     set status = 'erro',
         resultado = 'substituido por troca de mapa mais nova',
         executado_em = now()
   where campanha_id = p_campanha
     and tipo = 'trocar_mapa'
     and status = 'pendente';

  insert into public.tts_comandos (campanha_id, tipo, dados, criado_por)
  values (
    p_campanha,
    'trocar_mapa',
    jsonb_build_object(
      'imagem_id', p_imagem_id,
      'url', p_url,
      'nome', v_nome
    ),
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.tts_trocar_mapa(uuid, integer, text, text) from public, anon;
grant execute on function public.tts_trocar_mapa(uuid, integer, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
