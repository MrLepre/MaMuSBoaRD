/* Mapa das notas simples para leigo + botão do mapa no topo.
   Rode: node tests/grafo-simples.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const raiz = path.join(__dirname, '..');
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');
const cofre = ler('js/notas/cofre.js');
const index = ler('index.html');
const css = ler('style.css');

// Botão do mapa no topo da aba Notas, antes dos filtros e da lista
const iBotao = cofre.indexOf('id="cofre-ver-mapa"');
assert.ok(iBotao > 0, 'botão do mapa existe');
assert.ok(cofre.indexOf('cofre-mapa-topo') > 0, 'botão grande no topo');
assert.ok(iBotao < cofre.indexOf('data-cofre-nivel="todas"'), 'botão do mapa antes dos filtros');
assert.ok(iBotao < cofre.indexOf('id="cofre-lista"'), 'botão do mapa antes da lista, sem rolar');
assert.strictEqual((cofre.match(/id="cofre-ver-mapa"/g) || []).length, 1, 'um botão só, não escondido embaixo');
assert.ok(cofre.includes('🗺️ Ver mapa das notas'), 'rótulo claro do botão');

// Mapa abre simples: assuntos, busca, botões claros, explicação de 1 frase
for (const esperado of ['Toque num assunto para abrir. Toque numa nota para ler.',
  'Procurar nota no mapa…', 'Ver só assuntos', 'Ver tudo', '← Voltar',
  '📖 Abrir nota', '🔗 Ver notas ligadas', "mapaModo='assuntos'",
  "irMapa('assuntos')"]) {
  assert.ok(cofre.includes(esperado), 'mapa simples: ' + esperado);
}
assert.ok(!cofre.includes('o mapa mostra as ${MAPA_MAX_NOS} mais ligadas para não travar. Arraste'),
  'abertura não é mais o grafo de 300 bolinhas');

// Funções puras com cofre sintético do tamanho real
const sandbox = { document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, console, addEventListener() {} };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(cofre, sandbox);
const T = sandbox.__cofreTest;
assert.ok(T && T.agruparAssuntos && T.assuntoDaNota && T.vizinhasDe, 'helpers exportados');

const notas = [];
for (let i = 0; i < 807; i++) notas.push({ id: 'b' + i, titulo: 'Criatura ' + i, categoria: '03_Bestiario/Zerathis', tipo: 'ideia', conteudo: i ? '[[Criatura 0]]' : '[[Heroi]]' });
for (let i = 0; i < 400; i++) notas.push({ id: 'p' + i, titulo: i === 0 ? 'Heroi' : 'Personagem ' + i, categoria: '02_Personagens', tipo: 'npc', conteudo: '[[Criatura 0]]' });
for (let i = 0; i < 101; i++) notas.push({ id: 'm' + i, titulo: 'Lugar ' + i, categoria: '01_Mundo_e_Lore/Locais', tipo: 'lugar', conteudo: '' });
for (let i = 0; i < 26; i++) notas.push({ id: 'pub' + i, titulo: 'Publica ' + i, categoria: '🎲 Sistema', tipo: 'ideia', publica: true, conteudo: '' });
assert.strictEqual(notas.length, 1334, 'cofre sintético de 1.334');

const grupos = T.agruparAssuntos(notas);
assert.ok(grupos.length <= 6, 'poucos assuntos na abertura: ' + grupos.length);
assert.strictEqual(grupos[0].nome, '📖 Bestiário');
assert.strictEqual(grupos[0].notas.length, 807);
assert.ok(grupos.some(g => g.nome === '🧑 Personagens' && g.notas.length === 400), 'personagens agrupados');
assert.ok(grupos.some(g => g.nome === '🌍 Mundo e lugares'), 'mundo com nome simples');
assert.ok(grupos.some(g => g.nome === '🌍 Públicas' && g.notas.length === 26), 'públicas num assunto só');
assert.strictEqual(grupos.reduce((s, g) => s + g.notas.length, 0), 1334, 'nenhuma nota some no agrupamento');

assert.strictEqual(T.assuntoDaNota({ categoria: '03_Bestiario/X' }).nome, '📖 Bestiário');
assert.strictEqual(T.assuntoDaNota({ publica: true, categoria: '🎲 Sistema' }).nome, '🌍 Públicas');
assert.strictEqual(T.assuntoDaNota({ tipo: 'npc' }).nome, '🧑 NPC');

const viz = T.vizinhasDe(notas, 'b0');
assert.ok(viz.some(n => n.id === 'p0'), 'vizinha ligada aparece');
assert.ok(viz.length > 100, 'hub tem muitas vizinhas: ' + viz.length);
assert.strictEqual(T.MAPA_MAX_ASSUNTO, 48, 'assunto mostra no máximo 48 nomeadas');
assert.ok(cofre.includes('MAPA_MAX_VIZINHAS=24'), 'nota mostra no máximo 24 vizinhas nomeadas');

// Versão nova servida e CSS do botão/legenda/selecionada
assert.ok(index.includes('cofre.js?v=cofre-v10'), 'cofre-v10 no index');
assert.ok(index.includes('style.css?v=mapa-mobile-v1-nav-v1'), 'css novo no index');
for (const classe of ['.cofre-mapa-topo', '.cofre-mapa-legenda', '.cofre-mapa-selecionada', '.cofre-mapa-resultado']) {
  assert.ok(css.includes(classe), 'css: ' + classe);
}
console.log('grafo-simples ok:', grupos.map(g => g.nome + ' ' + g.notas.length).join(' · '));
