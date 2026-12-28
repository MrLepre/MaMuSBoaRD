/* Notas individuais por campanha.
   Rode: node tests/notas-por-campanha.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..');
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');
const sql = ler('sql-notas-por-campanha.sql');
const migracao = ler('supabase/migrations/0022_notas_por_campanha.sql');
assert.strictEqual(sql, migracao, 'migration igual ao sql da raiz');
assert.ok(sql.includes("nome = 'Luvas & Dragões'"), 'migra para Luvas & Dragões exata');
assert.ok(sql.includes('revoke select on public.notas_pessoais from anon'), 'visitante não lê nota');
assert.ok(/Notas publicas legiveis[\s\S]*?for select to authenticated[\s\S]*?eh_membro_da_campanha\(campanha_id\)/.test(sql),
  'pública só membro daquela campanha');
assert.ok(sql.includes('(dono_id, campanha_id, chave_importacao)'), 'dedupe importação por campanha');
assert.ok(sql.includes('(dono_id, campanha_id, chave_importacao)') && sql.includes('galeria_imagens_dono_campanha_chave_uidx'),
  'dedupe imagem por campanha');
assert.ok(sql.trimEnd().endsWith('commit;'), 'sql termina em commit');

const cofre = ler('js/notas/cofre.js'), index = ler('index.html'), sw = ler('service-worker.js');
assert.ok(index.includes('cofre.js?v=cofre-v22'), 'cofre-v22');
assert.ok(sw.includes('mamus-cache-v102'), 'cache renovado');
for (const trecho of [
  "eq('campanha_id',campanhaId).eq('publica',true)",
  "eq('campanha_id',campanhaId).eq('dono_id',uid)",
  "eq('campanha_id',campanhaId).eq('compartilhada',true)",
  'campanhaCarregadaId!==campanhaId',
  'Escolha uma campanha primeiro',
  'campanha_id:campanhaId,titulo:nome.slice(0,120)',
  'campanha_id:importacaoPendente.campanhaId',
  "onConflict:'dono_id,campanha_id,chave_importacao'",
  "eq('campanha_id',campanhaId).not('chave_importacao','is',null)",
  'Pública desta campanha',
]) assert.ok(cofre.includes(trecho), 'cofre escopado: ' + trecho);
assert.ok(!cofre.includes("select('*').eq('publica',true)"), 'sem pública global');
assert.ok(!cofre.includes("select('*').eq('dono_id',uid)"), 'sem minhas de todas campanhas');
assert.ok(!cofre.includes('Notas públicas de Luvas'), 'sem texto Luvas em outra campanha');
assert.ok(!cofre.includes('campanha_id:comp?campanhaId:null'), 'salvar não apaga campanha');
console.log('OK notas-por-campanha: cofre, importação, imagens e pública escopados');
