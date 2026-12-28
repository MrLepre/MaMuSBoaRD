-- MaMuSBoaRD — sistemas privados por campanha (importador de guia, 28/12/2026)
-- configuracao.visibilidade: 'publico' (padrão/legado), 'somente_criador'
-- ou 'privado_campanha' com configuracao.campanha_id.
-- Idempotente. Aplicar no SQL Editor do Supabase (MesaRPG-Grupo).
begin;

-- A coluna real de campanha_membros é user_id (não usuario_id).
create or replace function public.eh_membro_da_campanha(p_campanha uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.eh_master_global()
      or exists (
        select 1
        from public.campanha_membros cm
        where cm.campanha_id = p_campanha
          and cm.user_id = auth.uid()
      )
      or exists (
        select 1
        from public.campanhas c
        where c.id = p_campanha
          and c.mestre_id = auth.uid()
      );
$$;

grant execute on function public.eh_membro_da_campanha(uuid) to authenticated;

alter table public.sistemas enable row level security;

drop policy if exists "Sistemas visiveis para autenticados" on public.sistemas;
drop policy if exists "Usuario cria sistemas" on public.sistemas;
drop policy if exists "Criador atualiza sistema" on public.sistemas;
drop policy if exists "Criador exclui sistema" on public.sistemas;
drop policy if exists "Criador ou Master atualiza sistema" on public.sistemas;
drop policy if exists "Criador ou Master exclui sistema" on public.sistemas;
drop policy if exists "Sistemas por visibilidade" on public.sistemas;
drop policy if exists "Usuario cria sistema proprio" on public.sistemas;
drop policy if exists "Criador ou Master atualiza sistema v2" on public.sistemas;
drop policy if exists "Criador ou Master exclui sistema v2" on public.sistemas;

create policy "Sistemas por visibilidade"
on public.sistemas for select to authenticated
using (
  coalesce(configuracao->>'visibilidade', 'publico') = 'publico'
  or criado_por = auth.uid()
  or public.eh_master_global()
  or (
    configuracao->>'visibilidade' = 'privado_campanha'
    and configuracao->>'campanha_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.eh_membro_da_campanha((configuracao->>'campanha_id')::uuid)
  )
);

create policy "Usuario cria sistema proprio"
on public.sistemas for insert to authenticated
with check (
  criado_por = auth.uid()
  and (
    coalesce(configuracao->>'visibilidade', 'publico') <> 'privado_campanha'
    or (
      configuracao->>'campanha_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and public.eh_membro_da_campanha((configuracao->>'campanha_id')::uuid)
    )
  )
);

create policy "Criador ou Master atualiza sistema v2"
on public.sistemas for update to authenticated
using (criado_por = auth.uid() or public.eh_master_global())
with check (
  (criado_por = auth.uid() or public.eh_master_global())
  and (
    coalesce(configuracao->>'visibilidade', 'publico') <> 'privado_campanha'
    or (
      configuracao->>'campanha_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and public.eh_membro_da_campanha((configuracao->>'campanha_id')::uuid)
    )
  )
);

create policy "Criador ou Master exclui sistema v2"
on public.sistemas for delete to authenticated
using (criado_por = auth.uid() or public.eh_master_global());

notify pgrst, 'reload schema';
commit;
