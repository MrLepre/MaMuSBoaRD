/* QA profissional design-v8: regressoes da auditoria live.
   Causa raiz dos titulos espremidos era comentario CSS fechado
   cedo por sequencia de variavel com barra-asterisco. */
const fs = require('fs'), assert = require('assert');
const css = fs.readFileSync('style.css', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const nav = fs.readFileSync('js/nav/nav.js', 'utf8');
const tts = fs.readFileSync('js/tts/tts.js', 'utf8');
const cofre = fs.readFileSync('js/notas/cofre.js', 'utf8');
const mapaMobile = fs.readFileSync('js/mapa-mobile/mapa-mobile.js', 'utf8');
const sw = fs.readFileSync('service-worker.js', 'utf8');

assert(!/--[a-z]+-\*\//.test(css), 'nenhum comentario fecha cedo e engole variaveis');
assert(css.includes('--id-display:'), 'variaveis da identidade definidas');
const v8 = css.slice(css.indexOf('QA profissional (design-v8)'));
assert(v8.length > 1500, 'bloco v8 existe');
assert(!/:\s*#[0-9a-fA-F]{3,8}\b/.test(v8), 'sem cor fixa nova: tema sistema/campanha manda');
assert(v8.includes('color-mix(in srgb,var(--ds-primary) 86%'), 'CTA domado sem perder a cor da campanha');
assert(v8.includes('#aba-inicio.onboarding-foco>*:not(#onboarding-inicio)'), 'anonimo ve so o hero');
assert(v8.includes('attr(data-rotulo)'), 'sidebar recolhida tem tooltip');
assert(v8.includes('aspect-ratio:900/560'), 'canvas do mapa nao achata');
assert(v8.includes('@media(min-width:901px){.mobile-bottom-nav{display:none!important}}'), 'uma nav por superficie');
assert(!html.includes('id="aba-ficha" class="painel ativo"'), 'um painel ativo inicial');
assert(html.includes('style.css?v=design-v8') && html.includes('app.js?v=design-v8'), 'versao v8 servida');
assert(sw.includes('mamus-cache-v75'), 'cache renovado');
assert(nav.includes('btn.dataset.rotulo'), 'itens do Mais ganham rotulo de tooltip');
for (const rotulo of ['Ver mapa das notas', 'Públicas', 'Minhas', '+ Nova nota', 'Importar meu Obsidian']) {
  assert(cofre.includes(rotulo), 'notas sem emoji: ' + rotulo);
}
assert(!cofre.includes('📝 Notas') && !cofre.includes('🔎 Procurar'), 'titulo e busca de notas sem emoji');
assert(!tts.includes('✋<span>') && !tts.includes('📍<span>') && !tts.includes('📏<span>'), 'toolbar do mapa sem emoji');
assert(tts.includes('<svg viewBox="0 0 24 24"'), 'toolbar do mapa com SVG');
assert(!mapaMobile.includes('>✋</span>') && !mapaMobile.includes('>📍</span>'), 'barra mobile do mapa sem emoji');
assert(cofre.includes('Procurar imagem pelo nome'), 'busca da galeria presente sem emoji');
console.log('qa-profissional-v8 ok');
