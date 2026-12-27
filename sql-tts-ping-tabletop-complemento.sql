-- MaMuSBoaRD x Tabletop Simulator — complemento ping Tabletop: funcao que faltou no banco
-- Pedido do Marcelo em 26/12/2026. Qualquer membro da campanha pinga;
-- nao-membro nao. A policy de tts_comandos continua so do mestre: o
-- membro passa por esta RPC security definer, que valida membro,
-- coordenadas e cor e so enfileira ping_mesa. Ping velho pendente
-- expira para nao aparecer do nada numa sessao seguinte.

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
end $$;

alter table public.tts_comandos
  add constraint tts_comandos_tipo_check
  check (tipo in ('spawn_token', 'mover_objeto', 'anunciar', 'area_efeito', 'limpar_area', 'ping_mesa'));

create or replace function public.tts_ping_tabletop(
  p_campanha uuid,
  p_x double precision,
  p_z double precision,
  p_lx double precision,
  p_lz double precision,
  p_nick text default '',
  p_cor text default '#ffd54f'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cor text := lower(btrim(coalesce(p_cor, '')));
  v_id uuid;
begin
  if auth.uid() is null or not public.eh_membro_da_campanha(p_campanha) then
    raise exception 'Você não é membro desta campanha, então não pode pingar nela.'
      using errcode = '42501';
  end if;
  if p_x is null or p_z is null or p_lx is null or p_lz is null
     or p_x <> p_x or p_z <> p_z or p_lx <> p_lx or p_lz <> p_lz
     or abs(p_x) > 10000 or abs(p_z) > 10000
     or abs(p_lx) > 10000 or abs(p_lz) > 10000 then
    raise exception 'Coordenadas inválidas para o ping.';
  end if;
  if v_cor !~ '^#[0-9a-f]{6}$' then
    v_cor := '#ffd54f';
  end if;

  -- Ping e efemero: pendente com mais de 10s expira, e teto por
  -- usuario evita flood na fila.
  update public.tts_comandos
     set status = 'erro', resultado = 'ping expirado', executado_em = now()
   where campanha_id = p_campanha
     and tipo = 'ping_mesa'
     and status = 'pendente'
     and criado_em < now() - interval '10 seconds';

  if (
    select count(*) from public.tts_comandos c
    where c.campanha_id = p_campanha
      and c.tipo = 'ping_mesa'
      and c.status = 'pendente'
      and c.criado_por = auth.uid()
      and c.criado_em > now() - interval '10 seconds'
  ) >= 6 then
    raise exception 'Muitos pings seguidos. Espere um instante.';
  end if;

  insert into public.tts_comandos (campanha_id, tipo, dados, criado_por)
  values (
    p_campanha,
    'ping_mesa',
    jsonb_build_object(
      'x', p_x, 'z', p_z, 'lx', p_lx, 'lz', p_lz,
      'nick', left(btrim(coalesce(p_nick, '')), 24),
      'cor', v_cor
    ),
    auth.uid()
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.tts_ping_tabletop(uuid, double precision, double precision, double precision, double precision, text, text)
  from public, anon;
grant execute on function public.tts_ping_tabletop(uuid, double precision, double precision, double precision, double precision, text, text)
  to authenticated;

notify pgrst, 'reload schema';
commit;
