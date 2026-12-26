-- MaMuSBoaRD x Tabletop Simulator — player move qualquer token visível
-- Escopo definido por Marcelo em 26/12/2026: sem vínculo token→player
-- e sem trava do mestre. Qualquer membro da campanha pode enfileirar
-- somente mover_objeto daquela campanha; não-membro/pendente não move.
-- A policy de tts_comandos continua só do mestre: o player passa por
-- esta RPC security definer, que valida membro, campanha, guid visível
-- na mesa publicada e coordenadas antes de inserir o comando.

begin;

create or replace function public.tts_mover_token(
  p_campanha uuid,
  p_guid text,
  p_x double precision,
  p_z double precision
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_guid text := btrim(coalesce(p_guid, ''));
  v_mestre boolean;
  v_id uuid;
begin
  if auth.uid() is null or not public.eh_membro_da_campanha(p_campanha) then
    raise exception 'Você não é membro desta campanha, então não pode mover tokens dela.'
      using errcode = '42501';
  end if;

  if v_guid = '' or length(v_guid) > 80 then
    raise exception 'Token inválido.';
  end if;

  if p_x is null or p_z is null
     or p_x <> p_x or p_z <> p_z
     or abs(p_x) > 10000 or abs(p_z) > 10000 then
    raise exception 'Posição inválida para o token.';
  end if;

  v_mestre := public.eh_mestre_da_campanha(p_campanha);

  -- O guid precisa existir na mesa publicada desta campanha. Para
  -- player, token oculto pela névoa não é movível nem chutando guid;
  -- o mestre continua podendo mover o que ele enxerga sob a névoa.
  if not exists (
    select 1
    from public.tts_estado e
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(e.objetos) = 'array' then e.objetos else '[]'::jsonb end
    ) as objeto
    where e.campanha_id = p_campanha
      and objeto ->> 'guid' = v_guid
      and (v_mestre or coalesce((objeto ->> 'oculto')::boolean, false) = false)
  ) then
    raise exception 'Esse token não está visível na mesa desta campanha.';
  end if;

  -- Freio simples contra fila infinita se o Tabletop estiver fechado:
  -- movimento normal é um comando por arrasto, a fila drena em ~1s.
  if (
    select count(*)
    from public.tts_comandos c
    where c.campanha_id = p_campanha
      and c.tipo = 'mover_objeto'
      and c.status = 'pendente'
      and c.criado_por = auth.uid()
  ) >= 30 then
    raise exception 'Muitos movimentos aguardando o Tabletop. Espere a mesa responder e tente de novo.';
  end if;

  insert into public.tts_comandos (campanha_id, tipo, dados, criado_por)
  values (
    p_campanha,
    'mover_objeto',
    jsonb_build_object('guid', v_guid, 'x', p_x, 'z', p_z),
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.tts_mover_token(uuid, text, double precision, double precision)
  from public, anon;
grant execute on function public.tts_mover_token(uuid, text, double precision, double precision)
  to authenticated;

commit;
