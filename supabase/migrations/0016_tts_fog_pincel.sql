-- MaMuSBoaRD x Tabletop Simulator — fog por pincel no site
-- Escopo definido por Marcelo em 26/12/2026: o mestre pinta revelar/
-- esconder sobre o mapa ao vivo; a camada pintada soma ao fog do asset
-- do Tabletop sem mexer na deteccao dele. Membro le o fog pintado da
-- propria campanha, so mestre local/master global escreve, nao-membro
-- nao le nem escreve.
--
-- Seguranca do estado: player nao recebe objeto sob fog (asset ou
-- pintado). A leitura da mesa passa por tts_obter_estado, que filtra
-- no banco; a policy de select direto em tts_estado fica so do mestre,
-- entao consultar a tabela na mao nao contorna o filtro. Front antigo
-- em cache de player para de carregar a mesa ate atualizar a pagina.

begin;

create table if not exists public.tts_fog_pincel (
  campanha_id uuid primary key references public.campanhas(id) on delete cascade,
  tracos jsonb not null default '[]'::jsonb,
  versao bigint not null default 0,
  atualizado_por uuid references auth.users(id) on delete set null,
  atualizado_em timestamptz not null default now(),
  constraint tts_fog_pincel_tracos_array check (jsonb_typeof(tracos) = 'array')
);
alter table public.tts_fog_pincel enable row level security;
revoke all on table public.tts_fog_pincel from public, anon, authenticated;

create or replace function public.tts_numero(p_obj jsonb, p_chave text)
returns double precision
language sql immutable
as $$
  select case
    when p_obj is not null and jsonb_typeof(p_obj -> p_chave) = 'number'
    then (p_obj ->> p_chave)::double precision
    else 0
  end;
$$;
revoke execute on function public.tts_numero(jsonb, text) from public, anon, authenticated;

-- Coordenada local do tabuleiro: desfaz posicao/rotacao do fundo.
-- Sem fundo detectado, local = mundo, igual ao front.
create or replace function public.tts_local_x(p_fundo jsonb, p_x double precision, p_z double precision)
returns double precision
language sql immutable
as $$
  select case
    when p_fundo is not null
      and jsonb_typeof(p_fundo) = 'object'
      and public.tts_numero(p_fundo, 'largura') > 0
      and public.tts_numero(p_fundo, 'altura') > 0
    then (p_x - public.tts_numero(p_fundo, 'x'))
           * cos(radians(public.tts_numero(p_fundo, 'rot')))
         - (p_z - public.tts_numero(p_fundo, 'z'))
           * sin(radians(public.tts_numero(p_fundo, 'rot')))
    else p_x
  end;
$$;
create or replace function public.tts_local_z(p_fundo jsonb, p_x double precision, p_z double precision)
returns double precision
language sql immutable
as $$
  select case
    when p_fundo is not null
      and jsonb_typeof(p_fundo) = 'object'
      and public.tts_numero(p_fundo, 'largura') > 0
      and public.tts_numero(p_fundo, 'altura') > 0
    then (p_x - public.tts_numero(p_fundo, 'x'))
           * sin(radians(public.tts_numero(p_fundo, 'rot')))
         + (p_z - public.tts_numero(p_fundo, 'z'))
           * cos(radians(public.tts_numero(p_fundo, 'rot')))
    else p_z
  end;
$$;
revoke execute on function public.tts_local_x(jsonb, double precision, double precision) from public, anon, authenticated;
revoke execute on function public.tts_local_z(jsonb, double precision, double precision) from public, anon, authenticated;

-- Ponto sob fog pintado: o ultimo traco que cobre o ponto decide
-- (esconder cobre, revelar fura). Traco: {"m":"e"|"r","r":raio,
-- "p":[[lx,lz],...]} em coordenadas locais do tabuleiro.
create or replace function public.tts_ponto_sob_fog_pincel(
  p_tracos jsonb, p_lx double precision, p_lz double precision
)
returns boolean
language plpgsql immutable
as $$
declare
  v_traco jsonb;
  v_pontos jsonb;
  v_raio double precision;
  v_cobre boolean;
  v_resultado boolean := false;
  i integer;
  v_ax double precision; v_az double precision;
  v_bx double precision; v_bz double precision;
  v_dx double precision; v_dz double precision;
  v_t double precision;
begin
  if p_tracos is null or jsonb_typeof(p_tracos) <> 'array' then
    return false;
  end if;
  for v_traco in select value from jsonb_array_elements(p_tracos) loop
    v_pontos := v_traco -> 'p';
    v_raio := coalesce((v_traco ->> 'r')::double precision, 0);
    if v_pontos is null or jsonb_typeof(v_pontos) <> 'array'
       or jsonb_array_length(v_pontos) = 0 or v_raio <= 0 then
      continue;
    end if;
    v_cobre := false;
    if jsonb_array_length(v_pontos) = 1 then
      v_ax := (v_pontos -> 0 ->> 0)::double precision;
      v_az := (v_pontos -> 0 ->> 1)::double precision;
      v_cobre := (p_lx - v_ax) ^ 2 + (p_lz - v_az) ^ 2 <= v_raio ^ 2;
    else
      for i in 0 .. jsonb_array_length(v_pontos) - 2 loop
        v_ax := (v_pontos -> i ->> 0)::double precision;
        v_az := (v_pontos -> i ->> 1)::double precision;
        v_bx := (v_pontos -> (i + 1) ->> 0)::double precision;
        v_bz := (v_pontos -> (i + 1) ->> 1)::double precision;
        v_dx := v_bx - v_ax; v_dz := v_bz - v_az;
        if v_dx = 0 and v_dz = 0 then
          v_t := 0;
        else
          v_t := least(1, greatest(0,
            ((p_lx - v_ax) * v_dx + (p_lz - v_az) * v_dz) / (v_dx ^ 2 + v_dz ^ 2)));
        end if;
        if (p_lx - (v_ax + v_dx * v_t)) ^ 2 + (p_lz - (v_az + v_dz * v_t)) ^ 2 <= v_raio ^ 2 then
          v_cobre := true;
          exit;
        end if;
      end loop;
    end if;
    if v_cobre then
      v_resultado := (v_traco ->> 'm') = 'e';
    end if;
  end loop;
  return v_resultado;
end;
$$;
revoke execute on function public.tts_ponto_sob_fog_pincel(jsonb, double precision, double precision)
  from public, anon, authenticated;

-- Objeto sob o fog do asset/zona do Tabletop, mesma matematica do
-- front: dentro de uma zona e fora do alcance de revelador.
create or replace function public.tts_objeto_sob_fog_asset(
  p_fundo jsonb, p_lx double precision, p_lz double precision
)
returns boolean
language plpgsql immutable
as $$
declare
  v_zona jsonb;
  v_rev jsonb;
  v_rot_fundo double precision := public.tts_numero(p_fundo, 'rot');
  v_cx double precision; v_cz double precision;
  v_rad double precision;
  v_dx double precision; v_dz double precision;
  v_dentro boolean := false;
begin
  if p_fundo is null or jsonb_typeof(p_fundo) <> 'object'
     or jsonb_typeof(p_fundo -> 'nevoa') <> 'array' then
    return false;
  end if;
  for v_zona in select value from jsonb_array_elements(p_fundo -> 'nevoa') loop
    v_cx := public.tts_local_x(p_fundo,
      public.tts_numero(v_zona, 'x'),
      public.tts_numero(v_zona, 'z'));
    v_cz := public.tts_local_z(p_fundo,
      public.tts_numero(v_zona, 'x'),
      public.tts_numero(v_zona, 'z'));
    v_rad := radians(public.tts_numero(v_zona, 'rot') - v_rot_fundo);
    v_dx := p_lx - v_cx; v_dz := p_lz - v_cz;
    if abs(v_dx * cos(v_rad) - v_dz * sin(v_rad))
         <= public.tts_numero(v_zona, 'largura') / 2
       and abs(v_dx * sin(v_rad) + v_dz * cos(v_rad))
         <= public.tts_numero(v_zona, 'altura') / 2 then
      v_dentro := true;
      exit;
    end if;
  end loop;
  if not v_dentro then
    return false;
  end if;
  if jsonb_typeof(p_fundo -> 'reveladores') = 'array' then
    for v_rev in select value from jsonb_array_elements(p_fundo -> 'reveladores') loop
      v_cx := public.tts_local_x(p_fundo,
        public.tts_numero(v_rev, 'x'),
        public.tts_numero(v_rev, 'z'));
      v_cz := public.tts_local_z(p_fundo,
        public.tts_numero(v_rev, 'x'),
        public.tts_numero(v_rev, 'z'));
      if (p_lx - v_cx) ^ 2 + (p_lz - v_cz) ^ 2
           <= public.tts_numero(v_rev, 'alcance') ^ 2 then
        return false;
      end if;
    end loop;
  end if;
  return true;
end;
$$;
revoke execute on function public.tts_objeto_sob_fog_asset(jsonb, double precision, double precision)
  from public, anon, authenticated;

-- Leitura da mesa filtrada no banco. Membro recebe fog pintado e os
-- objetos visiveis para ele; mestre recebe tudo. Nao-membro: nenhuma
-- linha. Sem estado publicado ainda, volta linha com objetos nulo para
-- o front separar "mesa nao publicada" de "sem acesso".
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
  v_tracos jsonb := '[]'::jsonb;
  v_versao bigint := 0;
begin
  if auth.uid() is null or not public.eh_membro_da_campanha(p_campanha) then
    return;
  end if;
  v_mestre := public.eh_mestre_da_campanha(p_campanha);
  select f.tracos, f.versao into v_tracos, v_versao
    from public.tts_fog_pincel f where f.campanha_id = p_campanha;
  if not found then
    v_tracos := '[]'::jsonb; v_versao := 0;
  end if;
  select * into v_estado from public.tts_estado e where e.campanha_id = p_campanha;
  if not found then
    return query select null::jsonb, null::jsonb, null::timestamptz, v_tracos, v_versao;
    return;
  end if;
  if v_mestre then
    return query select v_estado.objetos, v_estado.fundo, v_estado.atualizado_em, v_tracos, v_versao;
    return;
  end if;
  return query
  select coalesce(jsonb_agg(o.objeto order by o.ordem), '[]'::jsonb),
         v_estado.fundo, v_estado.atualizado_em, v_tracos, v_versao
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
   where not public.tts_ponto_sob_fog_pincel(v_tracos, o.lx, o.lz)
     and (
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

-- Select direto no estado cru fica so do mestre: player le pela RPC
-- filtrada acima, sem contorno pela tabela.
drop policy if exists "Membros veem mesa ao vivo" on public.tts_estado;
drop policy if exists "Mestre ve mesa ao vivo crua" on public.tts_estado;
create policy "Mestre ve mesa ao vivo crua"
on public.tts_estado for select to authenticated
using (public.eh_mestre_da_campanha(campanha_id));

-- Escrita do fog pintado: so mestre, com validacao de formato/limites
-- e versao otimista para dois mestres nao se sobrescreverem calados.
create or replace function public.tts_salvar_fog_pincel(
  p_campanha uuid, p_tracos jsonb, p_versao bigint default null
)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_traco jsonb;
  v_ponto jsonb;
  v_total_pontos integer := 0;
  v_versao_atual bigint;
  v_nova_versao bigint;
begin
  if auth.uid() is null or not public.eh_mestre_da_campanha(p_campanha) then
    raise exception 'Só o mestre da campanha pinta o fog.'
      using errcode = '42501';
  end if;
  if p_tracos is null or jsonb_typeof(p_tracos) <> 'array'
     or jsonb_array_length(p_tracos) > 240 then
    raise exception 'Traços de fog inválidos ou demais (máximo 240).';
  end if;
  for v_traco in select value from jsonb_array_elements(p_tracos) loop
    if jsonb_typeof(v_traco) <> 'object'
       or (v_traco ->> 'm') not in ('e', 'r')
       or jsonb_typeof(v_traco -> 'r') <> 'number'
       or (v_traco ->> 'r')::double precision < 0.15
       or (v_traco ->> 'r')::double precision > 4
       or jsonb_typeof(v_traco -> 'p') <> 'array'
       or jsonb_array_length(v_traco -> 'p') < 1
       or jsonb_array_length(v_traco -> 'p') > 800 then
      raise exception 'Traço de fog inválido.';
    end if;
    v_total_pontos := v_total_pontos + jsonb_array_length(v_traco -> 'p');
    if v_total_pontos > 12000 then
      raise exception 'Pontos de fog demais (máximo 12000). Limpe o fog pintado e pinte de novo.';
    end if;
    for v_ponto in select value from jsonb_array_elements(v_traco -> 'p') loop
      if jsonb_typeof(v_ponto) <> 'array' or jsonb_array_length(v_ponto) <> 2
         or jsonb_typeof(v_ponto -> 0) <> 'number'
         or jsonb_typeof(v_ponto -> 1) <> 'number'
         or abs((v_ponto ->> 0)::double precision) > 10000
         or abs((v_ponto ->> 1)::double precision) > 10000 then
        raise exception 'Ponto de fog inválido.';
      end if;
    end loop;
  end loop;

  insert into public.tts_fog_pincel (campanha_id, tracos, versao, atualizado_por, atualizado_em)
  values (p_campanha, '[]'::jsonb, 0, auth.uid(), now())
  on conflict (campanha_id) do nothing;

  select f.versao into v_versao_atual
    from public.tts_fog_pincel f
   where f.campanha_id = p_campanha
   for update;
  if p_versao is not null and p_versao <> v_versao_atual then
    raise exception 'O fog pintado mudou em outra tela. Recarregue o mapa antes de pintar de novo.';
  end if;
  update public.tts_fog_pincel
     set tracos = p_tracos, versao = versao + 1,
         atualizado_por = auth.uid(), atualizado_em = now()
   where campanha_id = p_campanha
   returning versao into v_nova_versao;
  return v_nova_versao;
end;
$$;
revoke execute on function public.tts_salvar_fog_pincel(uuid, jsonb, bigint) from public, anon;
grant execute on function public.tts_salvar_fog_pincel(uuid, jsonb, bigint) to authenticated;

create or replace function public.tts_limpar_fog_pincel(p_campanha uuid)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_nova_versao bigint;
begin
  if auth.uid() is null or not public.eh_mestre_da_campanha(p_campanha) then
    raise exception 'Só o mestre da campanha limpa o fog pintado.'
      using errcode = '42501';
  end if;
  insert into public.tts_fog_pincel (campanha_id, tracos, versao, atualizado_por, atualizado_em)
  values (p_campanha, '[]'::jsonb, 1, auth.uid(), now())
  on conflict (campanha_id) do update
     set tracos = '[]'::jsonb, versao = public.tts_fog_pincel.versao + 1,
         atualizado_por = auth.uid(), atualizado_em = now()
  returning versao into v_nova_versao;
  return v_nova_versao;
end;
$$;
revoke execute on function public.tts_limpar_fog_pincel(uuid) from public, anon;
grant execute on function public.tts_limpar_fog_pincel(uuid) to authenticated;

-- Player tambem nao move token que sumiu sob fog pintado chutando guid.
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
  v_tracos jsonb;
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
  if not v_mestre then
    select f.tracos into v_tracos
      from public.tts_fog_pincel f where f.campanha_id = p_campanha;
    if public.tts_ponto_sob_fog_pincel(coalesce(v_tracos, '[]'::jsonb),
         public.tts_local_x(v_fundo,
           (v_objeto ->> 'x')::double precision, (v_objeto ->> 'z')::double precision),
         public.tts_local_z(v_fundo,
           (v_objeto ->> 'x')::double precision, (v_objeto ->> 'z')::double precision)) then
      raise exception 'Esse token não está visível na mesa desta campanha.';
    end if;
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

commit;
