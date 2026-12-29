const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { parseConvite, linkConvite, estadoOnboarding, escolhaFeita } = require('../js/onboarding/onboarding.js');
const id = '750d8aa2-3185-4a75-902a-d6ec9b876f9b';

assert.strictEqual(parseConvite(id), id);
assert.strictEqual(parseConvite('https://mrlepre.github.io/MaMuSBoaRD/?convite=' + id), id);
assert.strictEqual(parseConvite('link quebrado'), null);
assert.strictEqual(parseConvite(''), null);
assert.strictEqual(linkConvite('https://x.test', '/MaMuSBoaRD/', id),
  'https://x.test/MaMuSBoaRD/?convite=' + id);

assert.strictEqual(estadoOnboarding({}).tipo, 'anon');
assert.strictEqual(estadoOnboarding({ convite: id }).tipo, 'anon-convite');
assert.strictEqual(estadoOnboarding({ logado: true }).tipo, 'sem-campanha');
assert.strictEqual(estadoOnboarding({ logado: true, pedidoPendente: { nome: 'X' } }).tipo, 'aguardando');
assert.strictEqual(estadoOnboarding({ logado: true, temCampanhaMembro: true }).tipo, 'continuar');
assert.strictEqual(estadoOnboarding({ logado: true, campanhaAtual: { id }, mestre: false }).tipo, 'player');
assert.strictEqual(estadoOnboarding({ logado: true, campanhaAtual: { id }, mestre: true }).tipo, 'mestre');

const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const auth = fs.readFileSync(path.join(root, 'js/auth/auth.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const onboarding = fs.readFileSync(path.join(root, 'js/onboarding/onboarding.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');

assert(index.includes('id="onboarding-inicio"'));
assert(index.includes('js/onboarding/onboarding.js?v=onboarding-v6'));
assert(index.includes('tts-v41') && index.includes('cofre-v26'), 'versões live preservadas');
assert(auth.includes('mamusAuthModo') && auth.includes('auth-erro'));
assert(auth.includes('solicitar_reset_senha'), 'reset aprovado preservado');
assert(auth.includes('Conta antiga entra pelo nick'));
assert(onboarding.includes('solicitarEntradaCampanha'), 'convite usa pedido atual');
assert(onboarding.includes('Jogue RPG pelo celular. Tabletop se quiser.'));
assert(!onboarding.includes('Tabletop no PC. Player no celular.'), 'posicionamento não vende só Tabletop');
assert(onboarding.includes('Escolher como jogar') && onboarding.includes('Jogar no site'));
assert(onboarding.includes('Tabletop é opcional'));
assert(onboarding.includes('mamusOnboardingJogarNoSite') && onboarding.includes('mamus_modo_jogo_'));
assert.strictEqual(escolhaFeita('site', false), true, 'site fecha o passo sem Tabletop');
assert.strictEqual(escolhaFeita('tabletop', true), true);
assert.strictEqual(escolhaFeita('tabletop', false), false);
assert.strictEqual(escolhaFeita('', false), false);
assert(onboarding.includes('Continuar jogando'));
assert(onboarding.includes('Conectar Tabletop'));
assert(!onboarding.includes('service_role'));
assert(css.includes('.onboarding-btn{min-height:48px'));
assert(css.includes('@media(max-width:560px)'));
assert(sw.includes('mamus-cache-v134') && sw.includes('onboarding.js'));

console.log('onboarding: ok');
