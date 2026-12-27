/* Selecao de token + zoom persistem entre atualizacoes ao vivo.
   Harness comportamental: carrega o tts.js real com DOM falso, mesa
   com tokens sobrepostos, clique com tremida, toque em tela estreita,
   galeria abrindo, drag de verdade e troca de campanha resetando. */
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const raiz = path.join(__dirname, '..');
let falhas = 0; const ok = (c, n) => { console.log((c ? '✅ ' : '❌ ') + n); if (!c) falhas++; };

const registro = new Map();
class El {
  constructor(tag) {
    this.tagName = tag; this.children = []; this.dataset = {}; this.style = {};
    this._listeners = {}; this._innerHTML = ''; this.textContent = ''; this.value = '';
    this.className = ''; this.width = 900; this.height = 560; this.files = [];
    const classes = new Set();
    this.classList = {
      add: c => classes.add(c), remove: c => classes.delete(c),
      contains: c => classes.has(c),
      toggle: (c, f) => { if (f === undefined ? !classes.has(c) : f) classes.add(c); else classes.delete(c); }
    };
  }
  set id(v) { this._id = v; if (v) registro.set(v, this); }
  get id() { return this._id || ''; }
  set innerHTML(v) {
    this._innerHTML = v;
    for (const m of String(v).matchAll(/id="([^"]+)"/g)) {
      if (!registro.has(m[1])) { const e = new El('div'); e.id = m[1]; this.children.push(e); }
    }
  }
  get innerHTML() { return this._innerHTML; }
  appendChild(e) { this.children.push(e); if (e.id) registro.set(e.id, e); return e; }
  insertAdjacentElement() {}
  addEventListener(tipo, fn) { (this._listeners[tipo] ||= []).push(fn); }
  dispatch(tipo, evento) { (this._listeners[tipo] || []).forEach(fn => fn(evento)); }
  querySelectorAll() { return []; }
  querySelector() { return null; }
  closest() { return null; }
  setAttribute() {} getAttribute() { return null; }
  focus() {} remove() { if (this._id) registro.delete(this._id); }
  scrollIntoView() {} setPointerCapture() {}
  getBoundingClientRect() { return this._rect || { left: 0, top: 0, width: 900, height: 560 }; }
  getContext() {
    if (!this._ctx) {
      const alvo = { canvas: this, measureText: () => ({ width: 60 }),
        createRadialGradient: () => ({ addColorStop() {} }),
        createLinearGradient: () => ({ addColorStop() {} }),
        getImageData: () => ({ data: new Uint8ClampedArray(4) }) };
      this._ctx = new Proxy(alvo, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
    }
    return this._ctx;
  }
}
const canvas = new El('canvas'); canvas.id = 'tts-canvas';
const wrap = new El('div'); wrap.id = 'tts-mapa-wrap';
const painel = new El('div'); painel.id = 'tts-painel-mestre';
const status = new El('p'); status.id = 'tts-status';
const aba = new El('div'); aba.id = 'aba-mapa'; aba.classList.add('ativo');
const nick = new El('span'); nick.id = 'user-nick-display'; nick.innerText = 'MrLepre';

let campanhaAtual = 'camp-tokyo';
let objetos = [
  { guid: 'guid-a', nome: 'Miniatura', x: 0, z: 0, largura: 1 },
  { guid: 'guid-b', nome: 'Miniatura', x: 0.2, z: 0, largura: 1 },
  { guid: 'guid-c', nome: 'Miniatura', x: 4, z: 2, largura: 1 }
];
const fundo = { url: 'https://exemplo.test/mapa.jpg', largura: 20, altura: 12, x: 0, z: 0, rot: 0 };
const movimentos = [];
function consulta(dados) {
  const q = { select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q,
    maybeSingle: async () => ({ data: null, error: null }),
    then: (res, rej) => Promise.resolve({ data: dados, error: null }).then(res, rej) };
  return q;
}
const supabase = {
  rpc: async (nome, args) => {
    if (nome === 'tts_obter_estado') return { data: [{ objetos, fundo, atualizado_em: new Date().toISOString() }], error: null };
    if (nome === 'tts_mover_token') { movimentos.push(args); return { data: null, error: null }; }
    if (nome === 'eh_membro_da_campanha') return { data: true, error: null };
    return { data: null, error: null };
  },
  from: tabela => consulta(tabela === 'galeria_imagens'
    ? [{ id: 1, nome: 'Retrato teste', pasta: 'Geral', url: 'https://exemplo.test/r.jpg', publico: true }] : []),
  storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: 'https://exemplo.test/x.jpg' } }),
    createSignedUrl: async () => ({ data: { signedUrl: 'https://exemplo.test/x.jpg' } }) }) }
};
const documento = {
  getElementById: id => registro.get(id) || null,
  createElement: tag => new El(tag),
  querySelectorAll: () => [],
  addEventListener() {},
  documentElement: new El('html'),
  body: new El('body'),
  fullscreenElement: null
};
const janela = {
  MAMUS_SUPABASE: supabase,
  obterCampanhaIdAtual: () => campanhaAtual,
  ehMestreDaCampanhaAtual: () => true,
  MAMUS_STATE: { ui: { currentTab: 'mapa' }, campaign: { current: { nome: 'Noites Em Tokyo' } } },
  confirm: () => true, innerWidth: 900, innerHeight: 560, devicePixelRatio: 1
};
janela.window = janela;
const contexto = vm.createContext({
  window: janela, document: documento, console, setTimeout, clearTimeout,
  setInterval: () => 1, clearInterval() {},
  requestAnimationFrame: fn => { fn(); return 1; }, cancelAnimationFrame() {},
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  Image: class { constructor() { this.complete = false; this.naturalWidth = 0; } },
  URL, Date, Math, JSON, Promise, Map, Set
});
vm.runInContext(fs.readFileSync(path.join(raiz, 'js/tts/tts.js'), 'utf8'), contexto);
const espera = () => new Promise(r => setTimeout(r, 30));
const rotulo = () => registro.get('tts-imagem-token-nome')?.textContent || '';
const zoomRotulo = () => registro.get('tts-zoom-rotulo')?.textContent || '';
function ponteiro(tipo, x, y, extra = {}) {
  canvas.dispatch(tipo, Object.assign({ type: tipo, pointerId: 1, clientX: x, clientY: y, button: 0,
    preventDefault() {} }, extra));
}

(async () => {
  janela.ligarMesaAoVivo(); await espera();
  ok(rotulo() === 'Nenhum token selecionado.', 'comeca sem selecao');

  // Tokens sobrepostos (450,280) e (459,280): clique perto do segundo,
  // com tremida de 2px, escolhe o mais proximo e nao vira arrasto.
  ponteiro('pointerdown', 458, 280);
  ponteiro('pointermove', 460, 281);
  ponteiro('pointerup', 460, 281); await espera();
  ok(rotulo().includes('Miniatura 2'), 'clique com tremida seleciona o token mais proximo: ' + rotulo());
  ok(movimentos.length === 0, 'tremida de clique nao move token');

  // Galeria abre com a selecao.
  await janela.abrirGaleriaTokenTts(); await espera();
  ok(!!registro.get('tts-galeria-token'), 'Escolher imagem da galeria abre');
  janela.fecharGaleriaTokenTts();

  // Zoom do usuario + atualizacao ao vivo: nada reseta.
  canvas.dispatch('keydown', { key: '+', preventDefault() {} });
  ok(zoomRotulo() === '125%', 'zoom sobe para 125%: ' + zoomRotulo());
  objetos = objetos.map(o => Object.assign({}, o, { x: o.x + 0.1 }));
  await janela.atualizarMesaAoVivo(true); await espera();
  ok(zoomRotulo() === '125%', 'zoom persiste apos atualizacao ao vivo');
  ok(rotulo().includes('Miniatura 2'), 'selecao persiste apos atualizacao ao vivo');

  // Sair e voltar para a mesma campanha preserva zoom e selecao.
  janela.pararMesaAoVivo();
  janela.ligarMesaAoVivo(); await espera();
  ok(zoomRotulo() === '125%', 'zoom persiste ao voltar para a mesma campanha');
  ok(rotulo().includes('Miniatura 2'), 'selecao persiste ao voltar para a mesma campanha');

  // Pan arrastando o fundo nao limpa; clique intencional no fundo limpa.
  ponteiro('pointerdown', 100, 100); ponteiro('pointermove', 180, 140); ponteiro('pointerup', 180, 140);
  ok(rotulo().includes('Miniatura 2'), 'pan no fundo nao limpa a selecao');
  ponteiro('pointerdown', 100, 100); ponteiro('pointerup', 101, 100);
  ok(rotulo() === 'Nenhum token selecionado.', 'clique intencional no fundo limpa');

  // Mobile estreito: canvas 900 exibido em 360 -> toque a 50px do canvas
  // (20px de tela) do centro ainda acerta o token.
  janela.centralizarVisaoMesaAoVivo();
  canvas._rect = { left: 0, top: 0, width: 360, height: 224 };
  const toqueX = (450 + 50) * 360 / 900, toqueY = 280 * 224 / 560;
  ponteiro('pointerdown', toqueX, toqueY); ponteiro('pointerup', toqueX, toqueY); await espera();
  ok(rotulo().includes('Miniatura'), 'toque mobile estreito seleciona: ' + rotulo());
  canvas._rect = { left: 0, top: 0, width: 900, height: 560 };

  // Drag de verdade continua movendo e mantem a selecao.
  janela.centralizarVisaoMesaAoVivo(); await espera();
  ponteiro('pointerdown', 450, 280); ponteiro('pointermove', 540, 280); ponteiro('pointerup', 540, 280);
  await espera();
  ok(movimentos.length === 1 && movimentos[0].p_guid === 'guid-a', 'drag move o token');
  ok(rotulo().includes('Miniatura 1'), 'drag mantem selecao: ' + rotulo());

  // Troca de campanha reseta zoom e selecao.
  canvas.dispatch('keydown', { key: '+', preventDefault() {} });
  campanhaAtual = 'outra-campanha';
  janela.ligarMesaAoVivo(); await espera();
  ok(zoomRotulo() === '100%', 'troca de campanha reseta zoom');
  ok(rotulo() === 'Nenhum token selecionado.', 'troca de campanha limpa selecao');

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
