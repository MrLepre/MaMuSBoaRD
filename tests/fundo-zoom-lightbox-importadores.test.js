/* Regressoes do teste detalhado Noites Em Tokyo (tts-v39/cofre-v26):
   clique no fundo limpa selecao (tambem na ferramenta Mover), pan nao;
   zoom/pan persistem sair/voltar de aba na mesma campanha (inclusive
   id transitoriamente nulo), troca de campanha/centralizar reseta;
   lightbox da galeria abre/fecha (botao/Esc/fundo), mostra nome e abre
   a nota ligada; importadores de notas/imagens sao exclusivos. */
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const raiz = path.join(__dirname, '..');
let falhas = 0; const ok = (c, n) => { console.log((c ? '✅ ' : '❌ ') + n); if (!c) falhas++; };
const espera = () => new Promise(r => setTimeout(r, 30));

function fazerDom() {
  const registro = new Map();
  const docListeners = {};
  class El {
    constructor(tag) {
      this.tagName = tag; this.children = []; this.dataset = {}; this.style = {};
      this._listeners = {}; this._innerHTML = ''; this.textContent = ''; this.value = '';
      this.className = ''; this.width = 900; this.height = 560; this.files = [];
      this._attrs = {}; this._dataEls = [];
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
      this._innerHTML = v; this._dataEls = [];
      for (const m of String(v).matchAll(/id="([^"]+)"/g)) {
        if (!registro.has(m[1])) { const e = new El('div'); e.id = m[1]; this.children.push(e); }
      }
      for (const m of String(v).matchAll(/<(\w+)[^>]*\s(data-[a-z-]+)="([^"]*)"[^>]*>/g)) {
        const e = new El(m[1]);
        const chave = m[2].slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        e.dataset[chave] = m[3]; e._dataAttr = m[2];
        this._dataEls.push(e);
      }
    }
    get innerHTML() { return this._innerHTML; }
    appendChild(e) { this.children.push(e); if (e.id) registro.set(e.id, e); return e; }
    insertAdjacentElement() {}
    insertAdjacentHTML() {}
    addEventListener(tipo, fn) { (this._listeners[tipo] ||= []).push(fn); }
    dispatch(tipo, evento) { (this._listeners[tipo] || []).forEach(fn => fn(evento)); }
    querySelectorAll(sel) {
      const m = /^\[([a-z-]+)\]$/.exec(sel || '');
      if (m) return this._dataEls.filter(e => e._dataAttr === m[1]);
      return [];
    }
    querySelector(sel) {
      if (sel && sel.startsWith('#')) return registro.get(sel.slice(1)) || null;
      const m = /^\[([a-z-]+)\]$/.exec(sel || '');
      if (m) return this._dataEls.find(e => e._dataAttr === m[1]) || null;
      return null;
    }
    closest() { return null; }
    setAttribute(k, v) { this._attrs[k] = v; }
    getAttribute(k) { return this._attrs[k] ?? null; }
    focus() {} remove() { if (this._id) registro.delete(this._id); }
    scrollIntoView() {} setPointerCapture() {} click() { this.dispatch('click', { target: this, preventDefault() {} }); }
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
  const documento = {
    getElementById: id => registro.get(id) || null,
    createElement: tag => new El(tag),
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener(tipo, fn) { (docListeners[tipo] ||= []).push(fn); },
    removeEventListener(tipo, fn) { docListeners[tipo] = (docListeners[tipo] || []).filter(f => f !== fn); },
    dispatch(tipo, evento) { (docListeners[tipo] || []).slice().forEach(fn => fn(evento)); },
    documentElement: new El('html'),
    body: new El('body'),
    fullscreenElement: null
  };
  return { El, registro, documento };
}

/* ---------- parte 1: mapa ao vivo (tts.js) ---------- */
async function testarMapa() {
  const { El, registro, documento } = fazerDom();
  const canvas = new El('canvas'); canvas.id = 'tts-canvas';
  const wrap = new El('div'); wrap.id = 'tts-mapa-wrap';
  const painel = new El('div'); painel.id = 'tts-painel-mestre';
  const status = new El('p'); status.id = 'tts-status';
  const aba = new El('div'); aba.id = 'aba-mapa'; aba.classList.add('ativo');
  const nick = new El('span'); nick.id = 'user-nick-display'; nick.innerText = 'MrLepre';

  let campanhaAtual = 'camp-tokyo';
  const objetos = [{ guid: 'guid-a', nome: 'Miniatura', x: 0, z: 0, largura: 1 }];
  const fundo = { url: 'https://exemplo.test/mapa.jpg', largura: 20, altura: 12, x: 0, z: 0, rot: 0 };
  function consulta(dados) {
    const q = { select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q,
      maybeSingle: async () => ({ data: null, error: null }),
      then: (res, rej) => Promise.resolve({ data: dados, error: null }).then(res, rej) };
    return q;
  }
  const supabase = {
    rpc: async nome => nome === 'tts_obter_estado'
      ? { data: [{ objetos, fundo, atualizado_em: new Date().toISOString() }], error: null }
      : { data: true, error: null },
    from: () => consulta([]),
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: 'https://exemplo.test/x.jpg' } }),
      createSignedUrl: async () => ({ data: { signedUrl: 'https://exemplo.test/x.jpg' } }) }) }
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
  const rotulo = () => registro.get('tts-imagem-token-nome')?.textContent || '';
  const zoomRotulo = () => registro.get('tts-zoom-rotulo')?.textContent || '';
  const ponteiro = (tipo, x, y) => canvas.dispatch(tipo,
    { type: tipo, pointerId: 1, clientX: x, clientY: y, button: 0, preventDefault() {} });
  const selecionarCentro = async () => { ponteiro('pointerdown', 450, 280); ponteiro('pointerup', 450, 280); await espera(); };

  janela.ligarMesaAoVivo(); await espera();
  await selecionarCentro();
  ok(rotulo().includes('Miniatura'), 'seleciona token no centro: ' + rotulo());

  // Ferramenta Mover: clique simples no fundo limpa, pan nao.
  canvas.dispatch('keydown', { key: 'h', preventDefault() {} });
  ponteiro('pointerdown', 100, 100); ponteiro('pointermove', 180, 140); ponteiro('pointerup', 180, 140);
  ok(rotulo().includes('Miniatura'), 'pan (Mover) arrastando nao limpa');
  // Pan que sai e volta ao ponto inicial tambem nao e clique.
  ponteiro('pointerdown', 100, 100); ponteiro('pointermove', 200, 100); ponteiro('pointermove', 101, 100); ponteiro('pointerup', 101, 100);
  ok(rotulo().includes('Miniatura'), 'pan que volta ao inicio nao limpa');
  janela.centralizarVisaoMesaAoVivo();
  ponteiro('pointerdown', 100, 100); ponteiro('pointerup', 101, 100);
  ok(rotulo() === 'Nenhum token selecionado.', 'clique simples no fundo (Mover) limpa');
  canvas.dispatch('keydown', { key: 'h', preventDefault() {} }); // volta p/ token

  // Zoom + pan, sair para Notas e voltar: tudo persiste.
  await selecionarCentro();
  canvas.dispatch('keydown', { key: '+', preventDefault() {} }); // 125%
  ponteiro('pointerdown', 100, 100); ponteiro('pointermove', 180, 100); ponteiro('pointerup', 180, 100); // pan +80
  ok(zoomRotulo() === '125%', 'zoom 125% antes de sair');
  janela.pararMesaAoVivo(); // foi para Notas
  janela.ligarMesaAoVivo(); await espera(); // voltou ao Mapa
  ok(zoomRotulo() === '125%', 'zoom persiste ao sair/voltar de aba: ' + zoomRotulo());
  ok(rotulo().includes('Miniatura'), 'selecao persiste ao sair/voltar de aba');
  // Pan persistiu: token do centro agora esta em x=530.
  ponteiro('pointerdown', 100, 100); ponteiro('pointerup', 100, 100);
  ok(rotulo() === 'Nenhum token selecionado.', 'limpa antes de provar pan');
  ponteiro('pointerdown', 530, 280); ponteiro('pointerup', 530, 280); await espera();
  ok(rotulo().includes('Miniatura'), 'pan persiste ao sair/voltar (token em 530): ' + rotulo());

  // Id de campanha transitoriamente nulo na troca de aba nao reseta.
  campanhaAtual = null; janela.ligarMesaAoVivo(); await espera();
  campanhaAtual = 'camp-tokyo'; janela.ligarMesaAoVivo(); await espera();
  ok(zoomRotulo() === '125%', 'zoom sobrevive a id transitorio nulo');
  ok(rotulo().includes('Miniatura'), 'selecao sobrevive a id transitorio nulo');

  // Centralizar reseta; troca de campanha reseta.
  janela.centralizarVisaoMesaAoVivo();
  ok(zoomRotulo() === '100%', 'centralizar reseta zoom');
  canvas.dispatch('keydown', { key: '+', preventDefault() {} });
  campanhaAtual = 'outra-campanha'; janela.ligarMesaAoVivo(); await espera();
  ok(zoomRotulo() === '100%', 'troca de campanha reseta zoom');
  ok(rotulo() === 'Nenhum token selecionado.', 'troca de campanha limpa selecao');
}

/* ---------- parte 2: notas/galeria (cofre.js) ---------- */
async function testarCofre() {
  const { El, registro, documento } = fazerDom();
  const abaNotas = new El('section'); abaNotas.id = 'aba-notas';
  const grid = new El('div'); grid.id = 'galeria-grid';
  const pastas = new El('div'); pastas.id = 'galeria-pastas';
  const nota = { id: 'n1', titulo: 'Dragão', conteudo: 'Um dragão antigo.',
    campanha_id: 'camp1', dono_id: 'outro', publica: true, atualizado_em: '2026-12-26' };
  const dadosPorTabela = {
    notas_pessoais: [nota],
    galeria_imagens: [{ id: 'img1', nome: 'Retrato do Dragão', pasta: 'Imagens das notas',
      url: 'https://exemplo.test/dragao.jpg', publico: false, chave_importacao: 'x' }],
    galeria_nota_links: [{ imagem_id: 'img1', nota_id: 'n1' }]
  };
  function consulta(tabela) {
    const dados = dadosPorTabela[tabela] || [];
    const q = { select: () => q, eq: () => q, neq: () => q, in: () => q, or: () => q, order: () => q,
      limit: () => q, range: async () => ({ data: dados, error: null }),
      then: (res, rej) => Promise.resolve({ data: dados, error: null }).then(res, rej) };
    return q;
  }
  const abasVisitadas = [];
  const janela = {
    addEventListener() {},
    MAMUS_SUPABASE: {
      auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
      from: consulta,
      storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'https://exemplo.test/x.jpg' } }) }) }
    },
    MAMUS_STATE: { campaign: { current: { nome: 'Noites Em Tokyo' } } },
    mudarAba: aba => abasVisitadas.push(aba),
    devicePixelRatio: 1
  };
  const contexto = vm.createContext({
    window: janela, document: documento, console, setTimeout, clearTimeout,
    localStorage: { getItem: () => null, setItem() {} },
    location: { hash: '' },
    obterCampanhaIdAtual: () => 'camp1',
    Blob, Response, TextDecoder, DecompressionStream, URL, Date, Math, JSON, Promise, Map, Set
  });
  vm.runInContext(fs.readFileSync(path.join(raiz, 'js/notas/cofre.js'), 'utf8'), contexto);
  await janela.carregarNotas(); await espera();

  const painel = registro.get('cofre-importar');
  const introNotas = registro.get('cofre-importar-intro-notas');
  const introImagens = registro.get('cofre-importar-intro-imagens');
  const btnNotas = registro.get('cofre-importar-abrir');
  const btnImagens = registro.get('cofre-imagens-abrir');
  btnNotas.click();
  ok(painel.style.display === '' && introNotas.style.display === '' && introImagens.style.display === 'none',
    'abrir importador de notas mostra so ele');
  ok(btnNotas.getAttribute('aria-expanded') === 'true' && btnImagens.getAttribute('aria-expanded') === 'false',
    'aria-expanded so nas notas');
  btnImagens.click();
  ok(painel.style.display === '' && introImagens.style.display === '' && introNotas.style.display === 'none',
    'abrir importador de imagens fecha o de notas');
  ok(btnImagens.getAttribute('aria-expanded') === 'true' && btnNotas.getAttribute('aria-expanded') === 'false',
    'aria-expanded so nas imagens');
  btnImagens.click();
  ok(painel.style.display === 'none', 'clicar de novo no mesmo importador fecha');
  btnNotas.click();
  ok(painel.style.display === '' && introNotas.style.display === '' && introImagens.style.display === 'none',
    'reabrir notas nao traz imagens junto');

  // Lightbox da galeria.
  await janela.carregarGaleria(); await espera();
  const ampliar = grid.querySelectorAll('[data-galeria-ampliar]')[0];
  ok(!!ampliar, 'imagem da galeria tem botao de ampliar');
  ampliar.click(); await espera();
  let lightbox = registro.get('galeria-lightbox');
  ok(!!lightbox && lightbox.innerHTML.includes('Retrato do Dragão'), 'lightbox abre com nome da imagem');
  ok(lightbox.innerHTML.includes('data-lightbox-nota="n1"') && lightbox.innerHTML.includes('Dragão'),
    'lightbox mostra nota ligada');
  documento.dispatch('keydown', { key: 'Escape' });
  ok(!registro.get('galeria-lightbox'), 'Esc fecha o lightbox');

  ampliar.click(); await espera();
  lightbox = registro.get('galeria-lightbox');
  lightbox.dispatch('click', { target: lightbox, preventDefault() {} });
  ok(!registro.get('galeria-lightbox'), 'clicar no fundo fecha o lightbox');

  ampliar.click(); await espera();
  lightbox = registro.get('galeria-lightbox');
  lightbox.dispatch('click', { preventDefault() {},
    target: { closest: sel => sel.includes('fechar') ? {} : null } });
  ok(!registro.get('galeria-lightbox'), 'botao fechar fecha o lightbox');

  ampliar.click(); await espera();
  lightbox = registro.get('galeria-lightbox');
  lightbox.dispatch('click', { preventDefault() {},
    target: { closest: sel => sel.includes('lightbox-nota') ? { dataset: { lightboxNota: 'n1' } } : null } });
  await espera();
  ok(!registro.get('galeria-lightbox'), 'abrir nota fecha o lightbox');
  ok(abasVisitadas.includes('notas'), 'abrir nota vai para a aba Notas');
  ok(registro.get('cofre-tela-nota').style.display === ''
    && registro.get('cofre-leitura').innerHTML.includes('Dragão'),
    'nota ligada abre no lightbox');
}

(async () => {
  await testarMapa();
  await testarCofre();
  const idx = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(raiz, 'style.css'), 'utf8');
  const sw = fs.readFileSync(path.join(raiz, 'service-worker.js'), 'utf8');
  ok(idx.includes('tts.js?v=tts-v41') && idx.includes('cofre.js?v=cofre-v26')
    && idx.includes('style.css?v=design-v59'), 'versoes novas no index');
  ok(sw.includes('mamus-cache-v130'), 'cache renovado');
  ok(css.includes('.galeria-lightbox') && css.includes('@media (max-width:760px)')
    && css.includes('.galeria-lightbox-fechar'), 'lightbox com CSS mobile');
  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
