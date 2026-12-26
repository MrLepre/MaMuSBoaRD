/* Testes do Guia do Player de Luvas & Dragões. Rode: node tests/guia-luvas.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const guia = require('../js/guia-luvas/guia-luvas.js');
const raiz = path.join(__dirname, '..');
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');

// Estrutura: categorias pedidas e páginas em todas
assert.deepStrictEqual(guia.CATEGORIAS.map(c => c.id),
  ['comece', 'sistema', 'reinos', 'povos', 'luvas', 'bestiario', 'mapa']);
for (const c of guia.CATEGORIAS) {
  assert.ok(guia.PAGINAS.some(p => p.cat === c.id), 'categoria vazia: ' + c.id);
}
assert.ok(guia.PAGINAS.length >= 24, 'páginas públicas: ' + guia.PAGINAS.length);
assert.strictEqual(new Set(guia.PAGINAS.map(p => p.id)).size, guia.PAGINAS.length, 'ids únicos');

// Busca simples, com e sem acento
assert.ok(guia.buscar('joia').some(p => p.id === 'joias'));
assert.ok(guia.buscar('ELFO').some(p => p.id === 'povos' || p.id === 'elvanor'));
assert.ok(guia.buscar('thordun').some(p => p.id === 'thordun'));
assert.strictEqual(guia.buscar('xyzzy-nada').length, 0);
assert.strictEqual(guia.buscar('').length, guia.PAGINAS.length);

// Links internos todos resolvem; backlinks funcionam
for (const p of guia.PAGINAS) {
  for (const m of p.corpo.join(' ').matchAll(/\[\[([a-z0-9-]+)\|/g)) {
    assert.ok(guia.porId(m[1]), `link quebrado ${p.id} -> ${m[1]}`);
  }
  const html = guia.renderCorpo(p);
  assert.ok(!html.includes('[['), 'wikilink cru em ' + p.id);
  assert.ok(!/<script/i.test(html), 'script em ' + p.id);
}
assert.ok(guia.citadosEm('vila-dos-cacadores').length >= 3);
assert.ok(guia.renderMapa().includes('data-guia-abrir="vila-dos-cacadores"'));

// Atlas é fonte de verdade; segredo de mestre fora
const tudo = guia.PAGINAS.map(p => p.titulo + ' ' + p.corpo.join(' ')).join(' ');
for (const proibido of ['Sarthul', "Khaz'Mhar", 'Aethergard', "Lys'Selun", 'Tzurnaka',
  "Mahr'Rasha", "Krav'Naal", 'fraqueza', 'loot', 'segredo do mestre', 'sessão futura']) {
  assert.ok(!tudo.toLowerCase().includes(proibido.toLowerCase()), 'não pode publicar: ' + proibido);
}
for (const esperado of ['Aurelia', 'Sylvan-Thalass', "Xal'Zantar", 'Krag-Mûr', 'Thal-Vara',
  "Sharr'Keth", 'Aethel-Drasil', '2d10', '60 Joias']) {
  assert.ok(tudo.includes(esperado), 'faltou: ' + esperado);
}
// Capital de Thôrdun sem nome inventado
assert.ok(!/capital é|capital: [A-Z]/.test(guia.porId('thordun').corpo.join(' ')));

// Integração: nav pública, seção, hash, sem depender de login/campanha/nota privada
const index = ler('index.html'), app = ler('app.js'), css = ler('style.css');
assert.ok(index.includes("mudarAba('luvas', event)"), 'botão no menu Mundo');
assert.ok(index.includes('id="aba-luvas"'), 'seção do guia');
assert.ok(index.includes('guia-luvas.js?v=guia-luvas-v1'), 'asset versionado');
assert.ok(app.includes("'luvas'"), 'aba válida');
assert.ok(app.includes("aba:'luvas'"), 'menu mobile Mais');
assert.ok(css.includes('.guia-mapa-ponto') && css.includes('var(--cam-'), 'css no tema');
const fonte = ler('js/guia-luvas/guia-luvas.js');
assert.ok(!/notas_pessoais|supabase|auth\.getUser|campanha_id/.test(fonte),
  'guia público não lê banco, login, campanha nem nota privada');
// Regressões: cofre-v2 e mesa tts-v23 intactos
assert.ok(index.includes('cofre.js?v=cofre-v2'), 'cofre-v2 preservado');
assert.ok(index.includes('tts.js?v=tts-v23'), 'tts-v23 preservado');
assert.ok(!/fog-pincel|Névoa/.test(fonte), 'sem fog pincel de volta');

console.log(`OK guia-luvas: ${guia.PAGINAS.length} páginas, ${guia.CATEGORIAS.length} categorias, busca/links/segredo/regressões`);
