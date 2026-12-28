-- MaMuSBoaRD — fog do mapa normal (VTT do site, sem Tabletop)
-- Tracos da caneta de fog por mapa/campanha. RLS de mapas ja existe:
-- membro le, mestre/master insere-atualiza-exclui.
begin;
alter table public.mapas add column if not exists fog jsonb not null default '[]'::jsonb;
comment on column public.mapas.fog is 'Tracos da caneta de fog do mapa normal: [{modo,raio,pontos[[x,y] em %]}]';
notify pgrst, 'reload schema';
commit;
