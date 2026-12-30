-- MaMuSBoaRD — campo de visao dos tokens (cone) + visao limitada por campanha.
-- Idempotente. O front tolera a ausencia destas colunas (direcao vale na
-- sessao/realtime e o toggle vale para quem esta online), mas sem aplicar
-- este SQL a direcao/angulo/alcance e o toggle nao persistem apos reload.
begin;

alter table public.vtt_tokens add column if not exists direcao numeric not null default 0;
alter table public.vtt_tokens add column if not exists angulo_visao numeric not null default 90;
alter table public.vtt_tokens add column if not exists alcance_visao numeric not null default 8;

alter table public.mapas add column if not exists visao_limitada boolean;

notify pgrst, 'reload schema';
commit;
