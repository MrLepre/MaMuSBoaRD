-- MaMuSBoaRD x Tabletop Simulator — trocar o mapa do centro da mesa
-- Marcelo, 26/12/2026: escolher na galeria da campanha ativa e o
-- Tabletop troca a imagem do tabuleiro central mantendo posicao,
-- rotacao e escala cobrindo o centro. So mestre local/global troca.
-- A imagem precisa pertencer a galeria daquela campanha: mapa de
-- Luvas & Dragoes nao entra em Contos de Partunax nem o contrario.
-- Idempotente.

begin;

do $$
declare
  v_constraint text;
begin
  select conname into v_constraint
  from pg_constraint
  where conrelid = 'public.tts_comandos'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%spawn_token%';
  if v_constraint is not null then
    execute format('alter table public.tts_comandos drop constraint %I', v_constraint);
  end if;
end;
$$;

alter table public.tts_comandos
  add constraint tts_comandos_tipo_check
  check (tipo in ('spawn_token', 'mover_objeto', 'anunciar',
                  'area_efeito', 'limpar_area', 'ping_mesa',
                  'trocar_mapa'));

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

  -- Troca nova substitui troca ainda pendente da mesma campanha:
  -- o Tabletop nao precisa aplicar mapas velhos em sequencia.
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
