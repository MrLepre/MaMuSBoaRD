-- MaMuSBoaRD x Tabletop Simulator — complemento fog pincel: salvar/limpar
-- A aplicacao anterior entrou parcial: tts_obter_estado existe,
-- tts_salvar_fog_pincel e tts_limpar_fog_pincel nao. Idempotente.

begin;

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

notify pgrst, 'reload schema';

commit;
