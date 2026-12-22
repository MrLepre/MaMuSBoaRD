-- =============================================================
-- MaMuSBoaRD — Fase 2: identidade social (21/12/2026)
-- Estende public.perfis com papel, cidade, sistemas, disponibilidade
-- e selos de procura; cria bucket público de avatares com escrita
-- restrita à pasta do próprio usuário. Não apaga dados.
-- Execute no Supabase SQL Editor.
-- =============================================================
begin;
alter table public.perfis
  add column if not exists papel text not null default 'jogador'
    check (papel in ('jogador','mestre','ambos')),
  add column if not exists cidade text not null default ''
    check (char_length(cidade) <= 80),
  add column if not exists sistemas_joga text[] not null default '{}',
  add column if not exists sistemas_mestra text[] not null default '{}',
  add column if not exists disponibilidade text not null default ''
    check (char_length(disponibilidade) <= 120),
  add column if not exists procurando_mesa boolean not null default false,
  add column if not exists procurando_jogadores boolean not null default false;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares', 'avatares', true, 2097152,
        array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "Avatares visiveis para autenticados" on storage.objects;
create policy "Avatares visiveis para autenticados"
on storage.objects for select to authenticated
using (bucket_id = 'avatares');
drop policy if exists "Usuario envia proprio avatar" on storage.objects;
create policy "Usuario envia proprio avatar"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatares'
  and (storage.foldername(name))[1] = (auth.uid())::text
);
drop policy if exists "Usuario atualiza proprio avatar" on storage.objects;
create policy "Usuario atualiza proprio avatar"
on storage.objects for update to authenticated
using (
  bucket_id = 'avatares'
  and (storage.foldername(name))[1] = (auth.uid())::text
)
with check (
  bucket_id = 'avatares'
  and (storage.foldername(name))[1] = (auth.uid())::text
);
drop policy if exists "Usuario apaga proprio avatar" on storage.objects;
create policy "Usuario apaga proprio avatar"
on storage.objects for delete to authenticated
using (
  bucket_id = 'avatares'
  and (storage.foldername(name))[1] = (auth.uid())::text
);
revoke execute on function public.atualizar_updated_at_calendario() from authenticated;
revoke execute on function public.atualizar_updated_at_economia_jornais() from authenticated;
revoke execute on function public.criar_perfil_usuario() from authenticated;
revoke execute on function public.impedir_reabertura_campanha() from authenticated;
revoke execute on function public.vtt_tokens_atualizar_timestamp() from authenticated;
commit;
