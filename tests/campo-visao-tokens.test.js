const fs = require('fs'), assert = require('assert'), vm = require('vm');
const tabletop = fs.readFileSync('js/tabletop/tabletop.js', 'utf8');
const wt = fs.readFileSync('js/systems-modules/world-trigger.js', 'utf8');
const realtime = fs.readFileSync('js/realtime.js', 'utf8');
const sql = fs.readFileSync('sql-campo-visao-tokens.sql', 'utf8');
const idx = fs.readFileSync('index.html', 'utf8');

// DOM minimo: scaler 1000x1000, grade 50px (1 casa = 5% do mapa)
function elementoToken(id, nome, x, y, extra = {}) {
  return {
    id, dataset: {
      tokenId: id, tokenNome: nome, tokenX: x, tokenY: y,
      tokenSquad: extra.squad || '', tokenOwnerNick: extra.ownerNick || nome,
      tokenBagworm: String(!!extra.bagworm), tokenChameleon: String(!!extra.chameleon),
      tokenDirecao: extra.direcao ?? 0, tokenAnguloVisao: extra.angulo ?? 90,
      tokenAlcanceVisao: extra.alcance ?? 8
    },
    style: { left: x + '%', top: y + '%', setProperty() {} }
  };
}
let mestre = false;
const meu = elementoToken('token_eu', 'Eu', 50, 50, { squad: 'A-01', direcao: 0, angulo: 90, alcance: 8 });
const tokensDom = [meu];
const scaler = { clientWidth: 1000, clientHeight: 1000 };
const ctx = {
  console, window: {}, setTimeout, clearTimeout, setInterval: () => 1,
  requestAnimationFrame: fn => fn(),
  document: {
    getElementById: id => id === 'vtt-mapa-scaler' ? scaler
      : (tokensDom.find(t => t.id === id) || null),
    querySelectorAll: sel => sel === '.vtt-token' ? tokensDom : [],
    addEventListener: () => {}, activeElement: null, contains: () => true
  },
  localStorage: { getItem: () => null, setItem: () => {} },
  MAMUS_STATE: {
    system: { current: { nome: 'World Trigger' } }, character: { current: null },
    tabletop: { gridSize: 50, zoom: 100, panX: 0, panY: 0 }
  },
  obterCampanhaIdAtual: () => 'camp-1',
  escaparHTML: s => String(s ?? ''), mostrarPopup: () => {}, tocarSom: () => {},
  ehMestreDaCampanhaAtual: () => mestre,
  supabaseClient: null, canalMesa: null
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(tabletop + '\n' + wt, ctx);
const run = code => vm.runInContext(code, ctx);

run(`worldTriggerEstado.meuSquad = 'A-01';
     document.getElementById('user-nick-display');`);
ctx.document.getElementById = id => id === 'vtt-mapa-scaler' ? scaler
  : id === 'user-nick-display' ? { innerText: 'Eu' }
  : (tokensDom.find(t => t.id === id) || null);

// Cone: direcao 0 (direita), 90 graus, alcance 8 casas (40% do mapa)
assert.strictEqual(run(`pontoDentroVisaoToken({x:50,y:50,direcao:0,angulo:90,alcance:8},{x:80,y:50},{largura:1000,altura:1000,grid:50})`), true, 'frente dentro');
assert.strictEqual(run(`pontoDentroVisaoToken({x:50,y:50,direcao:0,angulo:90,alcance:8},{x:20,y:50},{largura:1000,altura:1000,grid:50})`), false, 'atras fora');
assert.strictEqual(run(`pontoDentroVisaoToken({x:50,y:50,direcao:0,angulo:90,alcance:8},{x:95,y:50},{largura:1000,altura:1000,grid:50})`), false, 'alem do alcance fora');
assert.strictEqual(run(`pontoDentroVisaoToken({x:50,y:50,direcao:0,angulo:90,alcance:8},{x:70,y:20},{largura:1000,altura:1000,grid:50})`), false, 'fora do angulo');
assert.strictEqual(run(`pontoDentroVisaoToken({x:50,y:50,direcao:0,angulo:360,alcance:8},{x:20,y:50},{largura:1000,altura:1000,grid:50})`), true, '360 ve atras');

// Matriz Marcelo: nenhum / Bagworm / Chameleon x visao / radar
// Inimigo na frente (dentro do cone) e atras (fora do cone).
function inimigo(id, x, extra) {
  const t = elementoToken(id, id, x, 50, { squad: 'B-02', ...extra });
  tokensDom.push(t);
  run(`worldTriggerEstado.tokens[${JSON.stringify(id)}] = { id:${JSON.stringify(id)}, nome:${JSON.stringify(id)}, x:${x}, y:50, squad:'B-02', bagworm:${!!extra.bagworm}, chameleon:${!!extra.chameleon} };`);
  return t;
}
run(`WT_RADAR_PULSO.inicio = Date.now(); WT_RADAR_PULSO.posicoes = {}; capturarPulsoRadarWT();`);
const casos = [
  // [rotulo, extra, visivelNaFrente, radarNaFrente]
  ['nenhum', {}, true, true],
  ['bagworm', { bagworm: true }, true, false],
  ['chameleon', { chameleon: true }, false, true]
];
for (const [rotulo, extra, visFrente, radar] of casos) {
  const frente = inimigo('frente_' + rotulo, 70, extra);
  const atras = inimigo('atras_' + rotulo, 30, extra);
  assert.strictEqual(run(`tokenVisivelParaMim(document.getElementById('frente_${rotulo}'))`), visFrente, rotulo + ' visao frente');
  assert.strictEqual(run(`tokenVisivelParaMim(document.getElementById('atras_${rotulo}'))`), false, rotulo + ' visao atras (fora do cone)');
  assert.strictEqual(run(`sinalRadarVisivelWT(worldTriggerEstado.tokens['frente_${rotulo}'])`), radar, rotulo + ' radar pulso');
  assert.strictEqual(run(`sinalRadarVisivelWT(worldTriggerEstado.tokens['atras_${rotulo}'])`), radar, rotulo + ' radar independe do cone');
  tokensDom.splice(tokensDom.indexOf(frente), 1);
  tokensDom.splice(tokensDom.indexOf(atras), 1);
}
// Entre pulsos: sinal some (posicao nao e continua)
run(`WT_RADAR_PULSO.inicio = Date.now() - WT_RADAR_PULSO.visivelMs - 100;`);
assert.strictEqual(run(`radarPulsoAtivoWT()`), false, 'entre pulsos inativo');
assert.strictEqual(run(`sinalRadarVisivelWT({id:'x',nome:'X',squad:'B-02',bagworm:false,chameleon:true})`), false, 'chameleon some entre pulsos');
// Pulso guarda posicao do pulso, nao a atual
run(`WT_RADAR_PULSO.inicio = Date.now();
     worldTriggerEstado.tokens['movel'] = {id:'movel',nome:'Movel',x:60,y:50,squad:'B-02'};
     capturarPulsoRadarWT();
     worldTriggerEstado.tokens['movel'].x = 90;`);
assert.strictEqual(run(`WT_RADAR_PULSO.posicoes['movel'].x`), 60, 'blip na posicao do pulso');

// Mestre ve tudo; previa volta a regra do player
mestre = true;
const cham = inimigo('cham_mestre', 70, { chameleon: true });
assert.strictEqual(run(`tokenVisivelParaMim(document.getElementById('cham_mestre'))`), true, 'mestre ve chameleon');
assert.strictEqual(run(`sinalRadarVisivelWT(worldTriggerEstado.tokens['cham_mestre'])`), true, 'mestre radar sempre');
run(`VISAO_TOKEN.preview = true; VISAO_TOKEN.previewTokenId = 'token_eu';`);
assert.strictEqual(run(`tokenVisivelParaMim(document.getElementById('cham_mestre'))`), false, 'previa: chameleon some da visao');
assert.strictEqual(run(`pontoVisivelParaMim(20, 50)`), false, 'previa: atras escuro');
assert.strictEqual(run(`pontoVisivelParaMim(70, 50)`), true, 'previa: frente visivel');
run(`VISAO_TOKEN.preview = false; VISAO_TOKEN.previewTokenId = null;`);
mestre = false;

// Visao desligada pelo mestre: token normal aparece, chameleon segue oculto
run(`VISAO_TOKEN.ligado = false;`);
const normalAtras = inimigo('normal_atras', 30, {});
assert.strictEqual(run(`tokenVisivelParaMim(document.getElementById('normal_atras'))`), true, 'visao desligada ve atras');
assert.strictEqual(run(`tokenVisivelParaMim(document.getElementById('cham_mestre'))`), false, 'chameleon oculto mesmo desligado');
run(`VISAO_TOKEN.ligado = null;`);

// Persistencia/realtime/SQL/versoes
assert(sql.includes('direcao') && sql.includes('angulo_visao') && sql.includes('alcance_visao') && sql.includes('visao_limitada'), 'sql colunas');
assert(realtime.includes('vtt_visao_config') && realtime.includes('anguloVisao'), 'realtime visao');
assert(tabletop.includes('vtt-visao-camada') && tabletop.includes('girarTokenVisao'), 'canvas+girar');
assert(idx.includes('design-v71'), 'versao design-v71');
console.log('campo-visao-tokens ok');
