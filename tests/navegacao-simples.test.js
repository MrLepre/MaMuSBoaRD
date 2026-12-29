const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { PRINCIPAIS, destinoJogar, principalDaAba } = require('../js/nav/nav.js');

/* Principal: exatamente 5, na ordem combinada. */
assert.deepStrictEqual(PRINCIPAIS.map(p => p.nome),
  ['Jogar', 'Campanha', 'Notas', 'Galeria', 'Perfil']);

/* Jogar: com campanha cai no mapa; sem campanha, onboarding. */
assert.strictEqual(destinoJogar(true), 'mapa');
assert.strictEqual(destinoJogar(false), 'inicio');

/* Cada aba acende o principal certo; secundária acende o Mais. */
assert.strictEqual(principalDaAba('mapa'), 'jogar');
assert.strictEqual(principalDaAba('campanhas'), 'campanha');
assert.strictEqual(principalDaAba('grupo'), 'mais');
assert.strictEqual(principalDaAba('diario'), 'mais');
assert.strictEqual(principalDaAba('notas'), 'notas');
assert.strictEqual(principalDaAba('galeria'), 'galeria');
assert.strictEqual(principalDaAba('comunidade'), 'perfil');
['ficha', 'rolagens', 'bestiario', 'guias', 'economia', 'jornais',
 'calendario', 'noctavell', 'sistemas'].forEach(aba =>
  assert.strictEqual(principalDaAba(aba), 'mais', aba + ' atrás do Mais'));

const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const nav = fs.readFileSync(path.join(root, 'js/nav/nav.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');

/* Versões novas servidas, antigas preservadas onde importa. */
assert(index.includes('js/nav/nav.js?v=nav-v22'));
assert(index.includes('style.css?v=design-v59') && index.includes('app.js?v=design-v59'));
assert(index.includes('tts-v41') && index.includes('cofre-v26') && index.includes('onboarding-v6'));
assert(sw.includes('mamus-cache-v130') && sw.includes('js/nav/nav.js'));

/* Nenhuma função apagada: botões antigos seguem no index com ids. */
['btn-aba-bestiario', 'btn-aba-guias', 'btn-aba-noctavell', 'btn-aba-economia',
 'btn-aba-jornais', 'btn-aba-calendario', 'btn-aba-sessoes', 'btn-aba-diario',
 'btn-aba-sistemas'].forEach(id => assert(index.includes('id="' + id + '"'), id));
['ficha', 'grupo', 'mapa', 'rolagens', 'comunidade', 'campanhas', 'galeria']
  .forEach(aba => assert(index.includes("mudarAba('" + aba + "'"), 'botão ' + aba));

assert(nav.includes("aba: 'notas'") || nav.includes("aba:'notas'") || nav.includes("'notas'"), 'botão notas principal');

/* Mais agrupa os grupos antigos sem reescrever onclick. */
assert(nav.includes("querySelectorAll(':scope > .nav-grupo')"));
assert(nav.includes("mais.id = 'nav-mais'") && nav.includes('mais.hidden = true'));

/* Mobile: barra reconstruída com os 5 principais, folha Mais sem principais. */
assert(nav.includes("barra.dataset.navV1"));
const itens = app.slice(app.indexOf('MOBILE_NAV_ITEMS'), app.indexOf('];', app.indexOf('MOBILE_NAV_ITEMS')));
['campanhas', 'notas', 'comunidade'].forEach(aba =>
  assert(!itens.includes("aba:'" + aba + "'"), aba + ' fora do Mais mobile'));
['ficha', 'rolagens'].forEach(aba =>
  assert(itens.includes("aba:'" + aba + "'"), aba + ' dentro do Mais mobile'));
assert(itens.includes("acao:'chat'") && app.includes('mamusAbrirChat()'));

/* Hubs: Campanha (membros/convite/como jogar/agenda) e Perfil (Mais/resets). */
assert(nav.includes('campanha-hub') && nav.includes('Membros e fichas'));
assert(nav.includes('Copiar link de convite') && nav.includes('mamusOnboardingCopiarConvite'));
assert(nav.includes('Jogar no site') && nav.includes('Conectar Tabletop'));
assert(nav.includes("getElementById('agenda-card')"), 'agenda dentro de Campanha');
assert(nav.includes('perfil-hub') && nav.includes('perfil-resets-slot'));
assert(nav.includes("getElementById('btn-pedidos-reset')"), 'resets em Perfil');

/* Chat atrás de botão na Galeria. */
assert(nav.includes('btn-abrir-chat') && nav.includes('chat.hidden = true'));

/* Voltar do navegador volta de aba. */
assert(nav.includes('pushState') && nav.includes('popstate'));

/* Toque e largura mobile. */
assert(css.includes('.abas-navegacao .nav-item-principal{min-height:48px'));
assert(css.includes('.nav-hub-btn{min-height:48px'));
assert(css.includes('@media(max-width:430px)'));
assert(css.includes('grid-template-columns:repeat(5,minmax(0,1fr))'));

/* Sem jargão na cara do usuário nos pontos tocados. */
assert(!index.includes('Távola sincronizada'));
assert(!index.includes('Central de Comando'));

console.log('navegacao-simples: ok');
