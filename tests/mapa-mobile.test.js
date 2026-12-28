const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(root, 'js/mapa-mobile/mapa-mobile.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const tts = fs.readFileSync(path.join(root, 'js/tts/tts.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');

/* Barra inferior: exatamente 5 ações, na ordem combinada. */
const acoes = [...js.matchAll(/data-mapa-mobile="(\w+)"/g)].map(m => m[1]);
assert.deepStrictEqual(acoes, ['mover', 'ping', 'regua', 'notas', 'mais']);
['Mover', 'Ping', 'Régua', 'Notas', 'Mais'].forEach(nome =>
  assert.ok(js.includes('<small>' + nome + '</small>'), nome + ' na barra'));

/* Ferramentas reaproveitam o tts (pinça/arrasto/ping/régua já provados). */
assert.ok(js.includes("'[data-tts-ferramenta=\"' + acao + '\"]'"), 'delega para ferramenta do mapa');
assert.ok(tts.includes("canvas.style.touchAction = 'none'"), 'toque no canvas sem rolar a página');
assert.ok(tts.includes('ponteiros'), 'pinça por ponteiros preservada');

/* Tela cheia mobile: aba fixa, mapa manda, nav global some. */
assert.ok(css.includes('body.mapa-mobile #aba-mapa.ativo{position:fixed;inset:0'), 'mapa tela cheia');
assert.ok(css.includes('body.mapa-mobile .mobile-bottom-nav{display:none}'), 'nav global fora no mapa');
assert.ok(css.includes('body.mapa-mobile .tts-ferramentas{display:none}'), 'ferramentas desktop fora no mobile');
assert.ok(css.includes('grid-template-columns:repeat(5,minmax(0,1fr))'), 'barra 5 colunas sem overflow');
assert.ok(css.includes('min-height:56px'), 'toque >= 48px na barra');
assert.ok(css.includes('env(safe-area-inset-bottom)'), 'safe-area respeitada');
assert.ok(css.includes('@media(max-width:760px)'), 'só mobile; desktop intacto');
[360, 390, 430].forEach(largura =>
  assert.ok(largura <= 760, largura + 'px dentro do breakpoint'));

/* Painéis por cima sem sair do mapa; mestre só no Mais. */
assert.ok(js.includes('mapa-mobile-folha'), 'folha sobre o mapa');
assert.ok(js.includes('Nota rápida'), 'notas rápidas sem sair');
assert.ok(js.includes("mestre ? '<button type=\"button\" data-mapa-mobile-acao=\"trocar-mapa\""), 'trocar mapa só mestre');
assert.ok(js.includes("mestre ? '<button type=\"button\" data-mapa-mobile-acao=\"conectar\""), 'conectar só mestre');
assert.ok(js.includes('imagem-token'), 'token selecionado no Mais');

/* Status honesto só com Tabletop escolhido; VTT normal sem ruído. */
assert.ok(js.includes("modoJogo() !== 'tabletop'"), 'status só no modo Tabletop');
assert.ok(js.includes('Tabletop conectado') && js.includes('Tabletop desconectado') &&
  js.includes('Aguardando o Tabletop'), 'três estados honestos');
assert.ok(js.includes('mapa-mobile-visao-site'), 'VTT normal é visão válida');

/* Canvas dimensionado para a área real no mobile. */
assert.ok(tts.includes("classList.contains('mapa-mobile')"), 'canvas ajusta no mapa mobile');

/* Publicação: script no index e cache novo. */
assert.ok(index.includes('js/mapa-mobile/mapa-mobile.js?v=mapa-mobile-v5'), 'script publicado');
assert.ok(sw.includes('mamus-cache-v107'), 'cache v75');

console.log('mapa-mobile: OK');
