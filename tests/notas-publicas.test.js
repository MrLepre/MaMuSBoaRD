/* Notas públicas de Luvas & Dragões no Cofre (sem guia separado).
   Rode: node tests/notas-publicas.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..');
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');

const sql = ler('sql-notas-publicas-luvas.sql');
const migracao = ler('supabase/migrations/0018_notas_publicas_luvas.sql');
assert.strictEqual(sql, migracao, 'migration igual ao sql da raiz');

// Seed: 26 notas, chave estável, idempotente, sem duplicar
const chaves = [...sql.matchAll(/'(luvas:[a-z0-9-]+)'\)/g)].map(m => m[1]);
assert.strictEqual(chaves.length, 26, 'seed com 26 notas: ' + chaves.length);
assert.strictEqual(new Set(chaves).size, 26, 'chaves únicas');
assert.ok(sql.includes('on conflict (chave_publica) where chave_publica is not null do nothing'),
  'seed não duplica nem sobrescreve edição');
for (const cat of ['🚀 Comece aqui', '🎲 Sistema', '🏰 Reinos e lugares', '🧬 Raças e povos',
  '🧤 Luvas e joias', '📖 Bestiário', '🗺️ Mapa']) {
  assert.ok(sql.includes(cat), 'categoria no seed: ' + cat);
}

// RLS: pública lê todo mundo; pessoal só dono; campanha só membro;
// player não publica (gatilho só master global)
assert.ok(/create policy "Notas publicas legiveis"[\s\S]*?for select to anon, authenticated\s+using \(publica = true\)/.test(sql),
  'pública legível por visitante e logado');
assert.ok(/create policy "Dono gerencia suas notas"[\s\S]*?using \(dono_id = auth\.uid\(\)\)/.test(sql),
  'pessoal só do dono');
assert.ok(/create policy "Campanha le nota compartilhada"[\s\S]*?eh_membro_da_campanha\(campanha_id\)/.test(sql),
  'compartilhada só membro da campanha');
assert.ok(sql.includes('notas_pessoais_proteger_publica') && sql.includes('eh_master_global()'),
  'gatilho: só master global publica');
assert.ok(!/for (insert|update|delete) to anon/.test(sql), 'visitante não escreve');
assert.ok(sql.trimEnd().endsWith('commit;'), 'sql termina em commit');

// Atlas fonte de verdade; segredo de mestre fora do seed
for (const proibido of ['Sarthul', "Khaz'Mhar", 'Aethergard', "Lys'Selun", 'Tzurnaka',
  "Mahr'Rasha", "Krav'Naal", 'fraqueza', 'loot']) {
  assert.ok(!sql.toLowerCase().includes(proibido.toLowerCase()), 'não pode publicar: ' + proibido);
}
for (const esperado of ['Aurelia', 'Sylvan-Thalass', "Xal'Zantar", 'Krag-Mûr', 'Thal-Vara',
  "Sharr'Keth", 'Aethel-Drasil', '2d10', '60 Joias', '[[Vila dos Caçadores]]']) {
  assert.ok(sql.replace(/''/g, "'").includes(esperado), 'faltou no seed: ' + esperado);
}
// Wikilinks do seed apontam para títulos de notas do próprio seed
const titulos = new Set([...sql.matchAll(/::uuid, '((?:[^']|'')+)',/g)].map(m => m[1].replace(/''/g, "'")));
assert.strictEqual(titulos.size, 26, 'títulos do seed: ' + titulos.size);
for (const m of sql.matchAll(/\[\[([^\]]+)\]\]/g)) {
  assert.ok(titulos.has(m[1].replace(/''/g, "'")), 'wikilink sem nota: ' + m[1]);
}

// Front: guia separado removido, conteúdo vive nas notas
const index = ler('index.html'), app = ler('app.js'), cofre = ler('js/notas/cofre.js');
const sw = ler('service-worker.js'), css = ler('style.css');
assert.ok(!index.includes('guia-luvas.js'), 'sem script do guia');
assert.ok(!index.includes('id="aba-luvas"'), 'sem aba do guia');
assert.ok(!fs.existsSync(path.join(raiz, 'js/guia-luvas/guia-luvas.js')), 'arquivo do guia apagado');
assert.ok(!index.includes('btn-aba-luvas') && !index.includes('abrirNotasPublicasLuvas()'), 'sem botão Luvas & Dragões no menu (Marcelo mandou tirar)');
assert.ok(!app.includes("aba:'luvas'"), 'sem Luvas no menu mobile');
assert.ok(index.includes('cofre.js?v=cofre-v23'), 'cofre-v23');
assert.ok(app.includes("nomeAba === 'luvas'") && app.includes('abrirNotasPublicasLuvas'),
  "mudarAba('luvas') antigo cai nas notas públicas");
assert.ok(!app.includes('MAMUS_GUIA_LUVAS'), 'app sem guia');
assert.ok(!sw.includes('guia-luvas'), 'service worker sem guia');
assert.ok(sw.includes('mamus-cache-v105'), 'cache renovado');

// Cofre: filtros, 3 níveis, pública sem login, player não edita pública
for (const trecho of ['data-cofre-nivel="todas"', 'data-cofre-nivel="publicas"', 'data-cofre-nivel="minhas"',
  'Pública da campanha', 'Campanha — quem está nesta campanha pode ler', 'Só eu',
  "eq('publica',true)", 'abrirNotasPublicas', '#luvas', 'chave_publica']) {
  assert.ok(cofre.includes(trecho), 'cofre tem: ' + trecho);
}
assert.ok(cofre.includes("nivel==='publica'&&ehMaster()"), 'só master marca pública no front');
assert.ok(cofre.includes('Membro lê nota pública/compartilhada desta campanha'), 'não-dono abre lendo');
assert.ok(css.includes('.cofre-niveis') && css.includes('.cofre-visibilidade'), 'css dos filtros/visibilidade');
assert.ok(!css.includes('.guia-mapa'), 'css do guia removido');

// Regressões: mesa tts-v24, bestiário e guia da campanha intactos
assert.ok(index.includes('tts.js?v=tts-v40'), 'tts-v31 com ping no Tabletop');
assert.ok(index.includes('btn-aba-bestiario'), 'bestiário preservado');
assert.ok(index.includes('btn-aba-guias'), 'guia da campanha preservado');
assert.ok(!/fog-pincel/.test(cofre), 'sem fog pincel de volta');

// Todas = todas mesmo: minhas primeiro, sem teto, contagem nos botões
assert.ok(cofre.includes('buscarTudo') && cofre.includes('.range(de,de+passo-1)'), 'carrega todas paginando, sem limite escondendo nota');
assert.ok(!cofre.includes('.limit(300)'), 'sem teto de 300 nas notas');
assert.ok(cofre.includes('grupoDe') && cofre.includes('Minhas notas'), 'em Todas as minhas vêm primeiro com cabeçalho');
assert.ok(cofre.includes('atualizarContagens'), 'contagem nos botões Todas/Públicas/Minhas');
assert.ok(cofre.includes("if(nivel==='todas')"), 'Todas limpa busca/assunto');
console.log('OK notas-publicas: 26 notas no seed, RLS 3 níveis, guia removido, #luvas redireciona, regressões');
