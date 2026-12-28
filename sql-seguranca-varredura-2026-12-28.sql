-- =============================================================
-- MaMuSBoaRD — Correções da varredura de segurança (28/12/2026)
-- Idempotente: pode rodar de novo. Não apaga dados.
-- Execute no Supabase SQL Editor. NÃO é aplicado pelo front.
--
-- Residuais conhecidos (decisão de produto / próximo passo):
--  * Descoberta social: campanhas e perfis seguem legíveis por
--    qualquer autenticado (todas as colunas) e a vitrine anon
--    (publica+procurando / procurando) continua. Restringir
--    colunas exige view nova + troca no front; não feito aqui.
--  * Bucket "galeria" continua público por URL (getPublicUrl dos
--    jogadores); listagem/upload/exclusão ficam por campanha.
--  * Bucket "notas-imagens" mantém image/svg+xml (importação do
--    Obsidian usa SVG); arquivo é privado e sai por URL assinada.
--  * Broadcast Realtime: policies do canal privado por campanha
--    estão na seção 9, mas o front só pode trocar para
--    private:true DEPOIS deste SQL aplicado (senão o subscribe
--    falha). Até lá o front valida campanha/tipos/URL e quem
--    conhece o UUID da campanha ainda forja broadcast nela.
-- =============================================================

begin;

-- -------------------------------------------------------------
-- 1) Fichas: anon não lê mais (nem pela policy de ficha pública).
--    Link de ficha deslogado deixa de funcionar; logado segue
--    pelas policies de membro/mestre/master.
-- -------------------------------------------------------------
do $$
begin
  if to_regclass('public.fichas') is not null then
    execute 'revoke select on table public.fichas from anon';
    execute 'drop policy if exists "Permitir leitura de fichas publicas" on public.fichas';
  end if;
end $$;

-- -------------------------------------------------------------
-- 2) RPCs de senha: só authenticated (a função ainda confere
--    auth.uid()/master por dentro). solicitar_reset_senha segue
--    anon de propósito (pedido público com resposta genérica).
-- -------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.concluir_troca_senha()') is not null then
    execute 'revoke execute on function public.concluir_troca_senha() from public, anon';
    execute 'grant execute on function public.concluir_troca_senha() to authenticated';
  end if;
  if to_regprocedure('public.recusar_reset_senha(uuid)') is not null then
    execute 'revoke execute on function public.recusar_reset_senha(uuid) from public, anon';
    execute 'grant execute on function public.recusar_reset_senha(uuid) to authenticated';
  end if;
end $$;

-- -------------------------------------------------------------
-- 3) Buckets de imagem: só raster (sem svg/html) + teto 12 MB,
--    igual ao limite que o front já anuncia. Avatar: 2 MB.
-- -------------------------------------------------------------
update storage.buckets
   set file_size_limit = 12582912,
       allowed_mime_types = array['image/png','image/jpeg','image/gif',
                                  'image/webp','image/avif','image/bmp']
 where id in ('galeria','galeria-privada','sessao-notas');

update storage.buckets
   set file_size_limit = 2097152,
       allowed_mime_types = array['image/png','image/jpeg','image/gif','image/webp']
 where id = 'avatares';

-- -------------------------------------------------------------
-- 4) Galeria: derruba policies legadas sem campanha / por e-mail
--    fixo e recria por campanha do path (<campanha_id>/...).
--    galeria-privada: select/insert/delete só mestre da campanha
--    (master global incluído em eh_mestre_da_campanha). Jogador
--    vê imagem privada transmitida pela URL assinada que o
--    mestre gera; ele não lista nem assina sozinho.
-- -------------------------------------------------------------
drop policy if exists "Galeria pública para jogadores" on public.galeria_imagens;
drop policy if exists "Mestre lê toda a galeria" on public.galeria_imagens;
drop policy if exists "Mestre gerencia galeria" on public.galeria_imagens;
drop policy if exists "Mestre atualiza galeria" on public.galeria_imagens;
drop policy if exists "Membros leem galeria" on public.galeria_imagens;
drop policy if exists "Membros inserem galeria" on public.galeria_imagens;

drop policy if exists "Permitir upload publico no bucket galeria" on storage.objects;
drop policy if exists "Permitir leitura publica no bucket galeria" on storage.objects;
drop policy if exists "Mestre envia arquivos da galeria pública" on storage.objects;
drop policy if exists "Mestre envia galeria pública" on storage.objects;
drop policy if exists "Mestre exclui arquivos da galeria pública" on storage.objects;
drop policy if exists "Membros leem arquivos da galeria" on storage.objects;
drop policy if exists "Mestre envia galeria privada" on storage.objects;
drop policy if exists "Mestre lê galeria privada" on storage.objects;
drop policy if exists "Mestre exclui arquivos da galeria privada" on storage.objects;

-- Recria as regras por campanha (mesmos nomes das correções
-- anteriores, para reaplicar sem duplicar).
drop policy if exists "Membros leem arquivos da galeria da campanha" on storage.objects;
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

drop policy if exists "Mestre envia arquivos da galeria da campanha" on storage.objects;
create policy "Mestre envia arquivos da galeria da campanha"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'galeria'
  and name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
  and public.eh_mestre_da_campanha((split_part(name, '/', 1))::uuid)
);

drop policy if exists "Mestre exclui arquivos da galeria da campanha" on storage.objects;
create policy "Mestre exclui arquivos da galeria da campanha"
on storage.objects for delete to authenticated
using (
  bucket_id = 'galeria'
  and name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
  and public.eh_mestre_da_campanha((split_part(name, '/', 1))::uuid)
);

drop policy if exists "Mestre gerencia galeria privada da campanha" on storage.objects;
create policy "Mestre gerencia galeria privada da campanha"
on storage.objects for all to authenticated
using (
  bucket_id = 'galeria-privada'
  and name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
  and public.eh_mestre_da_campanha((split_part(name, '/', 1))::uuid)
)
with check (
  bucket_id = 'galeria-privada'
  and name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
  and public.eh_mestre_da_campanha((split_part(name, '/', 1))::uuid)
);

-- -------------------------------------------------------------
-- 5) Posts do mural: anon/autenticado só de campanha pública
--    procurando jogadores; membro lê os da própria campanha.
--    (Antes: select using(true) para anon e autenticado.)
-- -------------------------------------------------------------
do $$
begin
  if to_regclass('public.posts_campanha') is not null then
    execute 'drop policy if exists "Posts publicos legiveis" on public.posts_campanha';
    execute 'drop policy if exists "Posts de mesa publica ou da propria campanha" on public.posts_campanha';
    execute 'drop policy if exists "Posts de mesa publica procurando" on public.posts_campanha';
    -- anon separado: eh_membro_da_campanha nao tem EXECUTE p/ anon.
    execute $pol$
      create policy "Posts de mesa publica procurando"
      on public.posts_campanha for select to anon
      using (exists (
        select 1 from public.campanhas c
         where c.id = posts_campanha.campanha_id
           and c.publica = true
           and c.procurando_jogadores = true
      ))
    $pol$;
    execute $pol$
      create policy "Posts de mesa publica ou da propria campanha"
      on public.posts_campanha for select to authenticated
      using (
        exists (
          select 1 from public.campanhas c
           where c.id = posts_campanha.campanha_id
             and c.publica = true
             and c.procurando_jogadores = true
        )
        or public.eh_membro_da_campanha(campanha_id)
      )
    $pol$;
  end if;
end $$;

-- -------------------------------------------------------------
-- 6) Presenças: só membro da campanha da sessão confirma/muda
--    presença, e só membro vê a lista. (Antes: qualquer
--    autenticado confirmava em qualquer sessão e via tudo.)
-- -------------------------------------------------------------
do $$
begin
  if to_regclass('public.presencas') is not null
     and to_regclass('public.sessoes_agendadas') is not null then
    execute 'drop policy if exists "Autenticados veem presencas" on public.presencas';
    execute 'drop policy if exists "Usuario confirma presenca" on public.presencas';
    execute 'drop policy if exists "Usuario muda presenca" on public.presencas';
    execute $pol$
      create policy "Membro ve presencas da campanha"
      on public.presencas for select to authenticated
      using (exists (
        select 1 from public.sessoes_agendadas s
         where s.id = presencas.sessao_id
           and public.eh_membro_da_campanha(s.campanha_id)
      ))
    $pol$;
    execute $pol$
      create policy "Membro confirma presenca"
      on public.presencas for insert to authenticated
      with check (
        usuario_id = auth.uid()
        and exists (
          select 1 from public.sessoes_agendadas s
           where s.id = presencas.sessao_id
             and public.eh_membro_da_campanha(s.campanha_id)
        )
      )
    $pol$;
    execute $pol$
      create policy "Membro muda presenca"
      on public.presencas for update to authenticated
      using (
        usuario_id = auth.uid()
        and exists (
          select 1 from public.sessoes_agendadas s
           where s.id = presencas.sessao_id
             and public.eh_membro_da_campanha(s.campanha_id)
        )
      )
      with check (
        usuario_id = auth.uid()
        and exists (
          select 1 from public.sessoes_agendadas s
           where s.id = presencas.sessao_id
             and public.eh_membro_da_campanha(s.campanha_id)
        )
      )
    $pol$;
  end if;
end $$;

-- -------------------------------------------------------------
-- 7) Colunas imutáveis (trigger): DM só muda lida_em (null ->
--    valor); solicitação de amizade e pedido de campanha não
--    trocam as partes/campanha e o status só muda via RPC
--    security definer (current_user fora de anon/authenticated),
--    nunca por update direto do cliente. As policies de update
--    direto dessas duas tabelas também saem: o front só usa RPC.
-- -------------------------------------------------------------
create or replace function public.proteger_dm_imutavel()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('postgres','supabase_admin','service_role') then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.de_usuario is distinct from old.de_usuario
     or new.para_usuario is distinct from old.para_usuario
     or new.texto is distinct from old.texto
     or new.criado_em is distinct from old.criado_em then
    raise exception 'mensagem_direta_imutavel';
  end if;
  if old.lida_em is not null and new.lida_em is distinct from old.lida_em then
    raise exception 'lida_em_imutavel';
  end if;
  return new;
end;
$$;
revoke execute on function public.proteger_dm_imutavel() from public, anon, authenticated;

create or replace function public.proteger_solicitacao_amizade()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id is distinct from old.id
     or new.de_usuario is distinct from old.de_usuario
     or new.para_usuario is distinct from old.para_usuario
     or new.created_at is distinct from old.created_at then
    raise exception 'solicitacao_amizade_imutavel';
  end if;
  if current_user in ('anon','authenticated')
     and (new.status is distinct from old.status
          or new.resolved_at is distinct from old.resolved_at) then
    raise exception 'status_so_via_rpc';
  end if;
  return new;
end;
$$;
revoke execute on function public.proteger_solicitacao_amizade() from public, anon, authenticated;

create or replace function public.proteger_pedido_campanha()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id is distinct from old.id
     or new.campanha_id is distinct from old.campanha_id
     or new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at then
    raise exception 'pedido_campanha_imutavel';
  end if;
  if current_user in ('anon','authenticated')
     and (new.status is distinct from old.status
          or new.resolved_at is distinct from old.resolved_at
          or new.resolved_by is distinct from old.resolved_by) then
    raise exception 'status_so_via_rpc';
  end if;
  return new;
end;
$$;
revoke execute on function public.proteger_pedido_campanha() from public, anon, authenticated;

do $$
begin
  if to_regclass('public.mensagens_diretas') is not null then
    execute 'drop trigger if exists trg_proteger_dm_imutavel on public.mensagens_diretas';
    execute 'create trigger trg_proteger_dm_imutavel before update on public.mensagens_diretas for each row execute function public.proteger_dm_imutavel()';
  end if;
  if to_regclass('public.solicitacoes_amizade') is not null then
    execute 'drop trigger if exists trg_proteger_solicitacao_amizade on public.solicitacoes_amizade';
    execute 'create trigger trg_proteger_solicitacao_amizade before update on public.solicitacoes_amizade for each row execute function public.proteger_solicitacao_amizade()';
    execute 'drop policy if exists "Usuario atualiza solicitacao de amizade" on public.solicitacoes_amizade';
  end if;
  if to_regclass('public.campanha_pedidos') is not null then
    execute 'drop trigger if exists trg_proteger_pedido_campanha on public.campanha_pedidos';
    execute 'create trigger trg_proteger_pedido_campanha before update on public.campanha_pedidos for each row execute function public.proteger_pedido_campanha()';
    execute 'drop policy if exists "Mestre resolve pedidos" on public.campanha_pedidos';
  end if;
end $$;

-- -------------------------------------------------------------
-- 8) Descoberta: sem mudança (produto social). Só garante que a
--    vitrine anon continua limitada a pública+procurando, mesmo
--    se alguma policy antiga mais aberta tiver sobrado.
-- -------------------------------------------------------------
do $$
begin
  if to_regclass('public.campanhas') is not null then
    execute 'drop policy if exists "Vitrine mesas publicas" on public.campanhas';
    execute $pol$
      create policy "Vitrine mesas publicas"
      on public.campanhas for select to anon
      using (publica = true and procurando_jogadores = true)
    $pol$;
  end if;
  if to_regclass('public.perfis') is not null then
    execute 'drop policy if exists "Vitrine perfis procurando" on public.perfis';
    execute $pol$
      create policy "Vitrine perfis procurando"
      on public.perfis for select to anon
      using (procurando_mesa = true or procurando_jogadores = true)
    $pol$;
  end if;
end $$;

-- -------------------------------------------------------------
-- 9) Realtime privado por campanha (preparação): policies para
--    o tópico 'campanha:<uuid>'. Não afetam o canal público
--    atual. Depois de aplicar este SQL, o front pode trocar
--    para client.channel('campanha:'+id, {config:{private:true}})
--    reconectando ao trocar de campanha; só então o broadcast
--    fica restrito a membros no servidor.
-- -------------------------------------------------------------
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "Membro ouve broadcast da campanha" on realtime.messages';
    execute $pol$
      create policy "Membro ouve broadcast da campanha"
      on realtime.messages for select to authenticated
      using (
        extension = 'broadcast'
        and realtime.topic() ~ '^campanha:[0-9a-fA-F-]{36}$'
        and public.eh_membro_da_campanha(
              (substring(realtime.topic() from 10))::uuid)
      )
    $pol$;
    execute 'drop policy if exists "Membro envia broadcast da campanha" on realtime.messages';
    execute $pol$
      create policy "Membro envia broadcast da campanha"
      on realtime.messages for insert to authenticated
      with check (
        extension = 'broadcast'
        and realtime.topic() ~ '^campanha:[0-9a-fA-F-]{36}$'
        and public.eh_membro_da_campanha(
              (substring(realtime.topic() from 10))::uuid)
      )
    $pol$;
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
