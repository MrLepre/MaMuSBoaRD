-- MaMuSBoaRD x Tabletop Simulator - remocao do fog por pincel
-- Marcelo pediu tirar o fog pintado do site e do Tabletop (virou
-- moeda gigante la). Apaga os tracos salvos, remove salvar/limpar e
-- o filtro por pincel; leitura filtrada pelo fog do asset e mover
-- token visivel continuam. fog_tracos/fog_versao voltam vazios so
-- para front antigo em cache nao quebrar.
begin;

-- O retorno muda em relacao a versao viva: dropar antes de recriar.
drop function if exists public.tts_obter_estado(uuid);

create or replace function public.tts_obter_estado(p_campanha uuid)
returns table (
  objetos jsonb,
  fundo jsonb,
  atualizado_em timestamptz,
  fog_tracos jsonb,
  fog_versao bigint
)
language plpgsql stable security definer set search_path = public
as $$
declare
  v_mestre boolean;
  v_estado public.tts_estado%rowtype;
begin
  if auth.uid() is null or not public.eh_membro_da_campanha(p_campanha) then
    return;
  end if;
  v_mestre := public.eh_mestre_da_campanha(p_campanha);
  select * into v_estado from public.tts_estado e where e.campanha_id = p_campanha;
  if not found then
    return query select null::jsonb, null::jsonb, null::timestamptz, '[]'::jsonb, 0::bigint;
    return;
  end if;
  if v_mestre then
    return query select v_estado.objetos, v_estado.fundo, v_estado.atualizado_em, '[]'::jsonb, 0::bigint;
    return;
  end if;
  return query
  select coalesce(jsonb_agg(o.objeto order by o.ordem), '[]'::jsonb),
         v_estado.fundo, v_estado.atualizado_em, '[]'::jsonb, 0::bigint
    from (
      select elem as objeto, ord as ordem,
             public.tts_local_x(v_estado.fundo,
               (elem ->> 'x')::double precision, (elem ->> 'z')::double precision) as lx,
             public.tts_local_z(v_estado.fundo,
               (elem ->> 'x')::double precision, (elem ->> 'z')::double precision) as lz
        from jsonb_array_elements(
               case when jsonb_typeof(v_estado.objetos) = 'array'
                    then v_estado.objetos else '[]'::jsonb end
             ) with ordinality as t(elem, ord)
       where jsonb_typeof(elem -> 'x') = 'number'
         and jsonb_typeof(elem -> 'z') = 'number'
    ) o
   where (
       (o.objeto ->> 'ignoraNevoa') = 'true'
       or (
         (o.objeto ->> 'oculto') is distinct from 'true'
         and not public.tts_objeto_sob_fog_asset(v_estado.fundo, o.lx, o.lz)
       )
     );
end;
$$;
revoke execute on function public.tts_obter_estado(uuid) from public, anon;
grant execute on function public.tts_obter_estado(uuid) to authenticated;


-- Mover token: player so move token visivel (fog do asset continua).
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
  v_fundo jsonb;
  v_objeto jsonb;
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
  select e.fundo, objeto into v_fundo, v_objeto
    from public.tts_estado e
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(e.objetos) = 'array' then e.objetos else '[]'::jsonb end
    ) as objeto
   where e.campanha_id = p_campanha
     and objeto ->> 'guid' = v_guid
     and (v_mestre or (objeto ->> 'oculto') is distinct from 'true')
     and jsonb_typeof(objeto -> 'x') = 'number'
     and jsonb_typeof(objeto -> 'z') = 'number'
   limit 1;
  if v_objeto is null then
    raise exception 'Esse token não está visível na mesa desta campanha.';
  end if;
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


drop function if exists public.tts_salvar_fog_pincel(uuid, jsonb, bigint);
drop function if exists public.tts_limpar_fog_pincel(uuid);
drop function if exists public.tts_ponto_sob_fog_pincel(jsonb, double precision, double precision);
drop table if exists public.tts_fog_pincel;

notify pgrst, 'reload schema';
commit;
