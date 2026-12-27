const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const nav = fs.readFileSync(path.join(root, 'js/nav/nav.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');

/* Regressão 27/12: botão Mais da sidebar abria vazio no desktop.
   Causa: atualizarGruposNavegacao usava offsetParent, que é null dentro
   do #nav-mais fechado (hidden) e dentro de .grupo-vazio (display:none).
   Todo grupo era marcado vazio e nunca se recuperava ao abrir o Mais. */
assert(!/atualizarGruposNavegacao[\s\S]{0,900}\.offsetParent/.test(app),
  'atualizarGruposNavegacao não pode usar offsetParent');
assert(app.includes('window.atualizarGruposNavegacao = atualizarGruposNavegacao'),
  'função exposta para nav/auth');

/* Comportamento real da função extraída do app.js, simulando o Firefox:
   botão visível dentro de ancestral display:none tem offsetParent null,
   mas o display computado dele continua flex. */
const ini = app.indexOf('function atualizarGruposNavegacao()');
const fim = app.indexOf('\n}\n', ini) + 3;
assert(ini >= 0 && fim > ini, 'função encontrada');
function grupo(botoes) {
  const g = { classes: new Set(), querySelectorAll: () => botoes };
  g.classList = { toggle: (c, on) => (on ? g.classes.add(c) : g.classes.delete(c)) };
  return g;
}
const btnVisivel = { offsetParent: null };
const btnOculto = { offsetParent: null };
const btnInvisivel = { offsetParent: null };
const gMesa = grupo([btnVisivel]);
const gOculto = grupo([btnOculto]);
const gInvisivel = grupo([btnInvisivel]);
global.window = {};
global.document = { querySelectorAll: () => [gMesa, gOculto, gInvisivel] };
global.getComputedStyle = (b) => ({
  display: b === btnOculto ? 'none' : 'flex',
  visibility: b === btnInvisivel ? 'hidden' : 'visible'
});
eval(app.slice(ini, fim));
atualizarGruposNavegacao();
assert(!gMesa.classes.has('grupo-vazio'), 'grupo com botão visível aparece no Mais');
assert(gOculto.classes.has('grupo-vazio'), 'grupo só com botão display:none some');
assert(gInvisivel.classes.has('grupo-vazio'), 'grupo só com botão visibility:hidden some');

/* Abrir o Mais limpa marca antiga e recalcula na hora, não só no rAF. */
assert(nav.includes("querySelectorAll('.nav-grupo.grupo-vazio')"), 'limpa grupo-vazio ao abrir');
assert(nav.includes('global.atualizarGruposNavegacao();'), 'recalcula ao abrir');
assert(nav.includes("evento.key !== 'Escape'"), 'Esc fecha o Mais');
assert(nav.includes('btnMais.focus()'), 'Esc devolve o foco ao botão Mais');
assert(nav.includes("btnMais.addEventListener('click'"), 'clique no Mais ligado');

/* alternarMais abre/fecha e mantém aria-expanded, com DOM falso. */
delete global.document;
const { alternarMais } = require('../js/nav/nav.js');
const caixa = {
  hidden: true,
  querySelectorAll: () => [{ classList: { remove: () => {} } }]
};
const btn = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
global.document = { getElementById: (id) => (id === 'nav-mais' ? caixa : btn) };
global.atualizarGruposNavegacao = () => {};
global.requestAnimationFrame = (fn) => fn();
alternarMais();
assert.strictEqual(caixa.hidden, false, 'primeiro clique abre');
assert.strictEqual(btn.attrs['aria-expanded'], 'true');
alternarMais();
assert.strictEqual(caixa.hidden, true, 'segundo clique fecha');
assert.strictEqual(btn.attrs['aria-expanded'], 'false');
alternarMais(true);
assert.strictEqual(caixa.hidden, false, 'abrir explícito (hub Perfil)');
alternarMais(false);
assert.strictEqual(caixa.hidden, true, 'fechar explícito (Esc)');

/* Versões novas servidas e cache renovado, design-v1 preservado. */
assert(index.includes('app.js?v=mais-v2') && index.includes('js/nav/nav.js?v=nav-v2'));
assert(index.includes('style.css?v=design-v1'), 'design-v1 intacto');
assert(sw.includes('mamus-cache-v68'));

console.log('mais-desktop: ok');
