-- MaMuSBoaRD — importar o Obsidian inteiro para a aba Notas
-- Marcelo, 26/12/2026: todas as 1.307 notas do cofre na aba Notas.
-- Importada entra privada (só o dono lê); pública continua só o que o
-- master tornar pública. chave_importacao = caminho relativo no cofre,
-- para reimportar sem duplicar (título repetido em pasta diferente é
-- nota diferente). Nota do site que não está no cofre não é apagada.

begin;

alter table public.notas_pessoais
  add column if not exists chave_importacao text;

-- Um dono, uma nota por caminho do cofre. Índice sem WHERE para o
-- upsert do site (on conflict dono_id, chave_importacao) funcionar;
-- chave nula (nota criada no site) não colide no Postgres.
create unique index if not exists notas_pessoais_importacao_uidx
  on public.notas_pessoais (dono_id, chave_importacao);

-- Nota de Obsidian pode passar de 20 mil caracteres: sobe o teto.
do $$
declare
  v_nome text;
begin
  for v_nome in
    select conname from pg_constraint
    where conrelid = 'public.notas_pessoais'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%conteudo%20000%'
  loop
    execute format('alter table public.notas_pessoais drop constraint %I', v_nome);
  end loop;
end $$;

alter table public.notas_pessoais
  drop constraint if exists notas_pessoais_conteudo_tamanho;
alter table public.notas_pessoais
  add constraint notas_pessoais_conteudo_tamanho
  check (char_length(conteudo) <= 200000);

-- RLS não muda: dono gerencia as suas, pública todo mundo lê,
-- compartilhada só a campanha. Importada nasce publica=false e
-- compartilhada=false pelos defaults; o gatilho que protege nota
-- pública segue valendo.

notify pgrst, 'reload schema';

commit;
