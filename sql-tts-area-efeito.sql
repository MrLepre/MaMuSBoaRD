-- MaMuSBoaRD x Tabletop Simulator — area de efeito compartilhada
-- Escopo definido por Marcelo em 26/12/2026: circulo, cone e linha de
-- area desenhados no site aparecem tambem no Tabletop. Qualquer membro
-- da campanha pode definir/limpar a area da propria campanha, sem
-- vinculo e sem trava; nao-membro nao pode. A policy de tts_comandos
-- continua so do mestre: o membro passa por estas RPCs security
-- definer, que validam membro, campanha, modo e coordenadas e so
-- enfileiram area_efeito/limpar_area. Uma area ativa por campanha:
-- definir outra substitui a pendente anterior.

begin;

-- Novos tipos de comando na fila existente.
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
end $$;

alter table public.tts_comandos
  add constraint tts_comandos_tipo_check
  check (tipo in ('spawn_token', 'mover_objeto', 'anunciar', 'area_efeito', 'limpar_area'));

create or replace function public.tts_definir_area(
  p_campanha uuid,
  p_modo text,
  p_ox double precision,
  p_oz double precision,
  p_fx double precision,
  p_fz double precision,
  p_ilx double precision,
  p_ilz double precision,
  p_flx double precision,
  p_flz double precision,
  p_nick text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_modo text := lower(btrim(coalesce(p_modo, '')));
  v_alcance double precision;
  v_id uuid;
begin
  if auth.uid() is null or not public.eh_membro_da_campanha(p_campanha) then
    raise exception 'Você não é membro desta campanha, então não pode desenhar área nela.'
      using errcode = '42501';
  end if;

  if v_modo not in ('circulo', 'cone', 'faixa') then
    raise exception 'Modo de área inválido.';
  end if;

  if p_ox is null or p_oz is null or p_fx is null or p_fz is null
     or p_ilx is null or p_ilz is null or p_flx is null or p_flz is null
     or p_ox <> p_ox or p_oz <> p_oz or p_fx <> p_fx or p_fz <> p_fz
     or abs(p_ox) > 10000 or abs(p_oz) > 10000
     or abs(p_fx) > 10000 or abs(p_fz) > 10000
     or abs(p_ilx) > 10000 or abs(p_ilz) > 10000
     or abs(p_flx) > 10000 or abs(p_flz) > 10000 then
    raise exception 'Coordenadas inválidas para a área.';
  end if;

  v_alcance := sqrt((p_flx - p_ilx) ^ 2 + (p_flz - p_ilz) ^ 2);
  if v_alcance < 0.1 or v_alcance > 60 then
    raise exception 'Alcance da área fora do limite (0,1 a 60 casas).';
  end if;

  -- Uma area ativa por campanha: comando de area ainda pendente e
  -- substituido, e pendente velho (Tabletop fechado) expira para nao
  -- aparecer do nada numa sessao seguinte.
  update public.tts_comandos
     set status = 'erro', resultado = 'substituido/expirado', executado_em = now()
   where campanha_id = p_campanha
     and tipo in ('area_efeito', 'limpar_area')
     and status = 'pendente';

  insert into public.tts_comandos (campanha_id, tipo, dados, criado_por)
  values (
    p_campanha,
    'area_efeito',
    jsonb_build_object(
      'modo', v_modo,
      'ox', p_ox, 'oz', p_oz, 'fx', p_fx, 'fz', p_fz,
      'ilx', p_ilx, 'ilz', p_ilz, 'flx', p_flx, 'flz', p_flz,
      'nick', left(btrim(coalesce(p_nick, '')), 24)
    ),
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.tts_limpar_area(p_campanha uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not public.eh_membro_da_campanha(p_campanha) then
    raise exception 'Você não é membro desta campanha, então não pode limpar a área dela.'
      using errcode = '42501';
  end if;

  update public.tts_comandos
     set status = 'erro', resultado = 'substituido/expirado', executado_em = now()
   where campanha_id = p_campanha
     and tipo in ('area_efeito', 'limpar_area')
     and status = 'pendente';

  insert into public.tts_comandos (campanha_id, tipo, dados, criado_por)
  values (p_campanha, 'limpar_area', '{}'::jsonb, auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.tts_definir_area(uuid, text, double precision, double precision, double precision, double precision, double precision, double precision, double precision, double precision, text)
  from public, anon;
grant execute on function public.tts_definir_area(uuid, text, double precision, double precision, double precision, double precision, double precision, double precision, double precision, double precision, text)
  to authenticated;
revoke execute on function public.tts_limpar_area(uuid) from public, anon;
grant execute on function public.tts_limpar_area(uuid) to authenticated;

commit;
