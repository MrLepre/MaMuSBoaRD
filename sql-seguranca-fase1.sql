-- =============================================================
-- MaMuSBoaRD — Fechamento de segurança (fase 1, 21/12/2026)
-- Baseado no backup de schema/policies de 21/12/2026.
-- Remove policies legadas abertas, restringe policies ao papel
-- authenticated e revoga EXECUTE público/anônimo das funções.
-- Não apaga dados. Execute no Supabase SQL Editor.
-- =============================================================

begin;

-- 1) Fichas: remove policies antigas {public} (incl. user_metadata
--    editável pelo usuário). Mantém leitura de fichas públicas e as
--    policies {authenticated} por membro/mestre/master.
drop policy if exists "Jogadores criam suas fichas" on public.fichas;
drop policy if exists "Visualizacao Fichas" on public.fichas;
drop policy if exists "Atualizacao Fichas" on public.fichas;

-- 2) Tabelas legadas sem uso no front e sem campanha_id: sem policy,
--    RLS nega tudo via API. Dados preservados.
drop policy if exists "Apenas Mestre gerencia imagens" on public.galeria_mestre;
drop policy if exists "Todos veem imagens" on public.galeria_mestre;
drop policy if exists "Mestre gerencia mapa" on public.mapa_mesa;
drop policy if exists "Todos leem mapa" on public.mapa_mesa;

-- 3) Mapas: remove acesso livre; restam membro (leitura) e
--    mestre/master (escrita) já existentes.
drop policy if exists "Acesso livre mapas leitura" on public.mapas;
drop policy if exists "Acesso livre mapas escrita" on public.mapas;
drop policy if exists "Acesso livre mapas edicao" on public.mapas;

-- 4) Policies {public} que já exigiam membro/mestre via auth.uid():
--    restringe ao papel authenticated.
alter policy "Membros leem calendario" on public.calendario_campanha to authenticated;
alter policy "Mestre gerencia calendario" on public.calendario_campanha to authenticated;
alter policy "Membros leem eventos economia" on public.economia_eventos to authenticated;
alter policy "Mestre gerencia eventos economia ativos" on public.economia_eventos to authenticated;
alter policy "Membros leem mercadorias" on public.economia_itens to authenticated;
alter policy "Mestre gerencia mercadorias ativas" on public.economia_itens to authenticated;
alter policy "Membros leem mercados" on public.economia_mercados to authenticated;
alter policy "Mestre gerencia mercados ativos" on public.economia_mercados to authenticated;
alter policy "Membros leem jornais publicados" on public.jornais_campanha to authenticated;
alter policy "Mestre gerencia jornais ativos" on public.jornais_campanha to authenticated;
alter policy "Dono ou Mestre leem diarios da sessao" on public.sessao_diarios to authenticated;
alter policy "Jogador atualiza proprio diario" on public.sessao_diarios to authenticated;
alter policy "Jogador cria ou atualiza proprio diario" on public.sessao_diarios to authenticated;
alter policy "Mestre gerencia diarios" on public.sessao_diarios to authenticated;
alter policy "Membros leem rolagens da sessao" on public.sessao_rolagens to authenticated;
alter policy "Membros registram rolagens na sessao aberta" on public.sessao_rolagens to authenticated;
alter policy "Membros leem sessoes" on public.sessoes_campanha to authenticated;
alter policy "Mestre gerencia sessoes" on public.sessoes_campanha to authenticated;

-- 5) Storage bucket galeria: fim do upload e da listagem públicos.
--    URLs públicas de imagem continuam funcionando (bucket público);
--    listagem passa a exigir membro da campanha do path.
drop policy if exists "Permitir upload publico no bucket galeria" on storage.objects;
drop policy if exists "Permitir leitura publica no bucket galeria" on storage.objects;
drop policy if exists "Membros leem arquivos da galeria" on storage.objects;
create policy "Membros leem arquivos da galeria da campanha"
on storage.objects for select to authenticated
using (
  bucket_id = 'galeria'
  and case
    when name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
    then public.eh_membro_da_campanha((split_part(name, '/', 1))::uuid)
    else false
  end
);

-- 6) Funções: ninguém executa via anon/public. Authenticated mantém
--    só as de verificação de papel e as RPCs que o front chama.
--    Funções de trigger não precisam de EXECUTE de usuário.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.eh_campanha_ativa(uuid) to authenticated;
grant execute on function public.eh_master_global() to authenticated;
grant execute on function public.eh_membro_da_campanha(uuid) to authenticated;
grant execute on function public.eh_mestre_da_campanha(uuid) to authenticated;
grant execute on function public.resolver_pedido_campanha(uuid, boolean) to authenticated;
grant execute on function public.resolver_solicitacao_amizade(uuid, boolean) to authenticated;

-- 7) Tabelas: anon perde privilégios diretos, exceto ler fichas
--    públicas (policy "Permitir leitura de fichas publicas").
revoke all privileges on all tables in schema public from anon;
revoke all privileges on all sequences in schema public from anon;
grant select on public.fichas to anon;

-- 8) Objetos futuros não nascem abertos para anon/public.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public;

commit;
