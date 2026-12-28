/**
 * MaMuSBoaRD — Mesa ao vivo do Tabletop Simulator
 * O script Lua no TTS publica os objetos; aqui a gente desenha em 2D
 * para quem assiste pelo celular/site. Somente leitura.
 */
(function (global) {
  'use strict';
  let timer = null;
  let ultimoEstado = null;
  const imagensCache = new Map();
  let imagensPorNome = {};
  // Imagem manual definida pelo mestre no site, chaveada pelo guid do
  // objeto no Tabletop (vtt_tokens tipo 'tts_imagem'): vale nas
  // proximas sessoes e tem prioridade sobre nome e textura.
  let imagensPorGuid = {};
  let tokenSelecionado = null; // {guid, nome} escolhido pelo mestre
  let galeriaTokenCache = []; let galeriaTokenEscolhida = null;
  let galeriaMapaCache = []; let galeriaMapaEscolhida = null; let vigiaTrocaMapa = null;
  let atualizando = false;
  let atualizacaoPendente = false;
  let mesaAtiva = false;
  let campanhaMonitorada = null;
  let sequenciaAtualizacao = 0;
  let verificacaoMembro = { campanhaId: null, resultado: null, em: 0 };
  const VERSAO_LUA_ATUAL = 35;
  // Lua preenchido fica SO em memoria desta aba: nunca localStorage,
  // nunca console. Trocar de campanha ou deixar de ser mestre apaga.
  let luaPronto = null; // {campanhaId, texto}
  let conexaoInfo = { estado: 'desconhecido', ultimoSinal: null, objetos: 0, versaoLua: null };
  let ultimaBuscaImagens = 0;
  let ultimaBuscaRolagens = 0;
  // Arrastar token pelo site (qualquer membro da campanha, sem vinculo
  // token->player e sem trava do mestre): posicao otimista local ate o
  // Tabletop confirmar pelo proximo estado; comando mover_objeto vai
  // pela fila tts_comandos via RPC tts_mover_token, que valida membro,
  // campanha e token visivel no banco. O Lua aplica com setPositionSmooth.
  let tokensDesenhados = [];
  let transformacao = null; // canvas -> coordenadas do Tabletop
  const posicoesPendentes = new Map(); // guid -> {x,z,expira}
  let arrasto = null;
  // Visao local da mesa: zoom/pan nao vao para o Tabletop nem para os
  // outros jogadores. Coordenadas de ping/regua ficam no sistema local
  // do tabuleiro, entao nao dependem de resolucao nem do zoom de cada um.
  const visao = { zoom: 1, panX: 0, panY: 0 };
  // Copia da visao da campanha atual: sair/voltar de aba (ou um id de
  // campanha transitoriamente nulo na troca de aba) nao pode resetar
  // zoom/pan. So troca de campanha de verdade ou centralizar reseta.
  let visaoSalva = null; // {campanhaId, zoom, panX, panY}
  function salvarVisao() {
    const id = campanhaMonitorada || campanhaId();
    if (id) visaoSalva = { campanhaId: id, zoom: visao.zoom, panX: visao.panX, panY: visao.panY };
  }
  let ferramenta = 'token'; // token | mover | ping | regua
  let modoRegua = 'linha'; // linha | circulo | cone | faixa (area de efeito local)
  let espacoPressionado = false;
  const ponteiros = new Map();
  let gestoMapa = null; // pan, regua ou pinca em andamento
  let regua = null; // {modo,inicio:{lx,lz}, fim:{lx,lz}, fixada:boolean}
  const pings = [];
  let animacaoPing = null;
  let ultimoPingEnviado = 0;
  let zoomAlvoRoda = null; // zoom destino da roda do mouse (suavizado via rAF)
  let ancoraRoda = null; // {centro:{x,y}, local:{lx,lz}} ponto sob o cursor
  let animacaoZoom = null;
  function normalizarNome(n){return String(n||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');}
  function imagem(url){
    if(!url || !/^https?:\/\//i.test(url)) return null;
    if(!imagensCache.has(url)){const img=new Image(); img.crossOrigin='anonymous'; img.onload=()=>{if(ultimoEstado) desenhar(ultimoEstado.objetos||[], ultimoEstado.fundo||null);}; img.onerror=()=>{if(img.crossOrigin){img.removeAttribute('crossorigin'); img.src=url;}}; img.src=url; imagensCache.set(url,img);}
    const img=imagensCache.get(url); return (img.complete && img.naturalWidth) ? img : null;
  }
  function cliente() { return global.MAMUS_SUPABASE || null; }
  function campanhaId() {
    return typeof global.obterCampanhaIdAtual === 'function' ? global.obterCampanhaIdAtual() : null;
  }
  function ehMestre() {
    return typeof global.ehMestreDaCampanhaAtual === 'function' && global.ehMestreDaCampanhaAtual();
  }
  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  // --- Fog of war com cara de nuvem ---
  // Sprite procedural deterministico por zona (cacheado): ruido fBm para
  // densidade/cor, borda irregular com feather para dentro da zona e
  // puffs em camadas. Sem piscar a cada refresh de 1s e sem vazar da zona.
  const nevoaCache = new Map();
  function hashNevoa(x, y, seed) {
    let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 974634211)) >>> 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) & 0xffff) / 65535;
  }
  function ruidoNevoa(x, y, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hashNevoa(xi, yi, seed), b = hashNevoa(xi + 1, yi, seed);
    const c = hashNevoa(xi, yi + 1, seed), d = hashNevoa(xi + 1, yi + 1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbmNevoa(x, y, seed) {
    let soma = 0, amp = 0.55, freq = 1, norm = 0;
    for (let o = 0; o < 4; o++) {
      soma += amp * ruidoNevoa(x * freq, y * freq, seed + o * 17);
      norm += amp; amp *= 0.55; freq *= 2.1;
    }
    return soma / norm;
  }
  function suaveNevoa(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  function sementeNevoa(n) {
    const txt = [n.lx, n.lz, n.largura, n.altura, n.rot || 0]
      .map(v => Math.round((Number(v) || 0) * 10)).join(':');
    let h = 2166136261;
    for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) % 100000;
  }
  function spriteNevoa(n, lw, lh, mestre) {
    const imgAsset = n.asset ? imagem(n.imagem) : null;
    // Resolucao do sprite depende so da proporcao da zona, nao do zoom:
    // antes cada passo da roda gerava um sprite novo (ruido fBm pixel a
    // pixel) e o zoom travava. Nevoa e suave, 512px no lado maior basta
    // e o canvas escala o sprite cacheado.
    const proporcao = Math.max(0.08, Math.min(12, lw / Math.max(1, lh)));
    const w = proporcao >= 1 ? 512 : Math.max(48, Math.round(512 * proporcao));
    const h = proporcao >= 1 ? Math.max(48, Math.round(512 / proporcao)) : 512;
    const seed = sementeNevoa(n);
    const chave = [seed, w, h, mestre ? 'm' : 'p', imgAsset ? (n.imagem || '') : ''].join('|');
    if (nevoaCache.has(chave)) return nevoaCache.get(chave);
    if (nevoaCache.size > 24) nevoaCache.delete(nevoaCache.keys().next().value);
    const sprite = document.createElement('canvas');
    sprite.width = w; sprite.height = h;
    const g = sprite.getContext('2d');
    // Asset de nuvem do mestre como textura principal, quando vier.
    if (imgAsset) {
      const cover = Math.max(w / imgAsset.naturalWidth, h / imgAsset.naturalHeight);
      const dw = imgAsset.naturalWidth * cover, dh = imgAsset.naturalHeight * cover;
      g.globalAlpha = mestre ? 0.62 : 0.98;
      g.drawImage(imgAsset, (w - dw) / 2, (h - dh) / 2, dw, dh);
      g.globalAlpha = 1;
    }
    // Base procedural: densidade e cor por ruido, borda irregular suave.
    const base = document.createElement('canvas');
    base.width = w; base.height = h;
    const bg = base.getContext('2d');
    const dados = bg.createImageData(w, h);
    const mascara = bg.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = x / w, v = y / h;
        const borda = Math.min(u, 1 - u, v, 1 - v);
        const ruidoBorda = fbmNevoa(u * 3 + 9, v * 3 + 3, seed + 99);
        const feather = suaveNevoa(0, 0.155, borda + (ruidoBorda - 0.5) * 0.32);
        const dens = fbmNevoa(u * 2.6, v * 2.6, seed);
        const dens2 = fbmNevoa(u * 6 + 4, v * 6 + 8, seed + 31);
        let alfa = feather * Math.max(0, Math.min(1, 0.94 + dens * 0.36));
        if (mestre) alfa *= 0.56;
        if (imgAsset) alfa *= 0.80; // asset cobre e o procedural reforca densidade/volume
        const t = Math.max(0, Math.min(1, dens * 0.98 + dens2 * 0.68 - 0.40));
        const i = (y * w + x) * 4;
        dados.data[i] = 36 + (202 - 36) * t;
        dados.data[i + 1] = 45 + (212 - 45) * t;
        dados.data[i + 2] = 63 + (228 - 63) * t;
        dados.data[i + 3] = 255 * alfa;
        mascara.data[i] = mascara.data[i + 1] = mascara.data[i + 2] = 255;
        mascara.data[i + 3] = 255 * feather;
      }
    }
    bg.putImageData(dados, 0, 0);
    g.drawImage(base, 0, 0);
    // Puffs volumosos: perimetro recortado + miolo, gradiente radial suave.
    let rngEstado = seed * 2654435761 >>> 0;
    const rng = () => {
      rngEstado ^= rngEstado << 13; rngEstado ^= rngEstado >>> 17; rngEstado ^= rngEstado << 5;
      return (rngEstado >>> 0) / 4294967296;
    };
    const menor = Math.min(w, h);
    for (let i = 0; i < 220; i++) {
      let cx, cy;
      if (i < 100) {
        const lado = Math.floor(rng() * 4), t = rng(), inset = 0.02 + rng() * 0.11;
        if (lado === 0) { cx = t * w; cy = inset * h; }
        else if (lado === 1) { cx = t * w; cy = (1 - inset) * h; }
        else if (lado === 2) { cx = inset * w; cy = t * h; }
        else { cx = (1 - inset) * w; cy = t * h; }
      } else { cx = rng() * w; cy = rng() * h; }
      const r = (0.05 + rng() * 0.20) * menor;
      const claro = rng() > 0.32;
      const alfaPuff = (0.11 + rng() * 0.20) * (mestre ? 0.62 : 1);
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      const cor = claro ? '240,245,252' : '64,78,105';
      grad.addColorStop(0, `rgba(${cor},${alfaPuff})`);
      grad.addColorStop(0.52, `rgba(${cor},${alfaPuff * 0.58})`);
      grad.addColorStop(1, `rgba(${cor},0)`);
      g.save();
      g.translate(cx, cy); g.scale(1, 0.62); g.translate(-cx, -cy);
      g.fillStyle = grad;
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // Mascara final: nada vaza da zona e a borda continua irregular.
    const mascaraCanvas = document.createElement('canvas');
    mascaraCanvas.width = w; mascaraCanvas.height = h;
    mascaraCanvas.getContext('2d').putImageData(mascara, 0, 0);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(mascaraCanvas, 0, 0);
    g.globalCompositeOperation = 'source-over';
    if (nevoaCache.size > 24) nevoaCache.clear();
    nevoaCache.set(chave, sprite);
    return sprite;
  }
  /* Backing store acompanha o tamanho real na tela (x DPR, teto
     2400): canvas fixo 900x560 esticado em desktop = foto borrada.
     Ponteiro ja escala por canvas.width/rect.width, e o pan e
     reescalado na mesma proporcao para a camera nao saltar. */
  function ajustarResolucaoCanvas(canvas) {
    const larguraCss = canvas.clientWidth || 900;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    /* Tela cheia/mobile: backing store segue a area real (retrato
       incluso). Forcar 900x560 aqui deixava o vao preto abaixo do
       mapa no celular (print 27/12). */
    const telaCheia = document.body.classList.contains('mapa-mobile')
      || document.fullscreenElement === canvas.closest('#tts-mapa-wrap');
    if (telaCheia && canvas.clientHeight > 0) {
      const alvoW = Math.max(320, Math.min(2400, Math.round(larguraCss * dpr)));
      const alvoH = Math.max(320, Math.min(2400, Math.round(canvas.clientHeight * dpr)));
      if (Math.abs(canvas.width - alvoW) < 24 && Math.abs(canvas.height - alvoH) < 24) return;
      const fator = alvoW / canvas.width;
      canvas.width = alvoW; canvas.height = alvoH;
      visao.panX *= fator; visao.panY *= fator;
      return;
    }
    const alvo = Math.max(900, Math.min(2400, Math.round(larguraCss * dpr)));
    if (Math.abs(canvas.width - alvo) < 24) return;
    const fator = alvo / canvas.width;
    canvas.width = alvo;
    canvas.height = Math.round(alvo * 560 / 900);
    visao.panX *= fator; visao.panY *= fator;
  }
  function desenhar(objetos, fundo) {
    const canvas = document.getElementById('tts-canvas');
    if (!canvas) return;
    ajustarResolucaoCanvas(canvas);
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const agora = Date.now();
    const lista = (objetos || []).filter(o => Number.isFinite(Number(o.x)) && Number.isFinite(Number(o.z))).map(o => {
      const pend = o.guid && posicoesPendentes.get(o.guid);
      if (!pend) return o;
      const chegou = arrasto?.guid !== o.guid
        && Math.hypot(Number(o.x) - pend.x, Number(o.z) - pend.z) < 0.35;
      if (chegou || agora > pend.expira) { posicoesPendentes.delete(o.guid); return o; }
      return Object.assign({}, o, { x: pend.x, z: pend.z });
    });
    const fundoOk = fundo && fundo.url && Number(fundo.largura) > 0 && Number(fundo.altura) > 0;
    canvas.closest('#tts-mapa-wrap')?.classList.toggle('mapa-vazio', !lista.length && !fundoOk);
    if (!lista.length && !fundoOk) {
      const estiloVazio = getComputedStyle(document.documentElement);
      ctx.fillStyle = estiloVazio.getPropertyValue('--cam-muted').trim() || 'rgba(255,255,255,.55)';
      const fonteVazia=Math.max(22,Math.min(44,Math.round(W*0.028)));
      ctx.font = fonteVazia+'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const mensagemVazia=campanhaId()?'Nenhum objeto recebido ainda.':'Selecione uma campanha para abrir o mapa.';
      ctx.fillText(mensagemVazia, W / 2, H / 2, Math.max(240,W*0.86));
      return;
    }
    // Com tabuleiro detectado, a "camera" e exatamente o centro da mesa:
    // o fundo preenche a tela e objeto fora dos limites do tabuleiro
    // (bordas da mesa, Effects, Click Roller etc.) nao aparece.
    // Sem fundo, vale o enquadramento antigo por todos os objetos.
    let visiveis = lista;
    let escala, px, pz, grade = null;
    // Fog of war: zonas de nevoa e reveladores vem dentro do fundo.
    // A nevoa pode ser a zona oficial "Fog" do TTS ou um asset de
    // nuvem que o mestre coloca sobre o mapa (asset:true, com a
    // imagem do objeto quando houver).
    const mestre = ehMestre();
    const nevoaBruta = (fundo && Array.isArray(fundo.nevoa)) ? fundo.nevoa : [];
    const revBrutos = (fundo && Array.isArray(fundo.reveladores)) ? fundo.reveladores : [];
    let nevoaT = [], revT = [];
    if (fundoOk) {
      const larg = Number(fundo.largura), alt = Number(fundo.altura);
      const cx = Number(fundo.x) || 0, cz = Number(fundo.z) || 0;
      const rad = (Number(fundo.rot) || 0) * Math.PI / 180;
      const cos = Math.cos(rad), sen = Math.sin(rad);
      // Posicao do objeto no sistema do tabuleiro (desfaz a rotacao dele).
      const local = o => {
        const dx = Number(o.x) - cx, dz = Number(o.z) - cz;
        return { lx: dx * cos - dz * sen, lz: dx * sen + dz * cos };
      };
      visiveis = lista.filter(o => {
        const { lx, lz } = local(o);
        return Math.abs(lx) <= larg / 2 && Math.abs(lz) <= alt / 2;
      }).map(o => Object.assign({}, o, local(o)));
      nevoaT = nevoaBruta.map(n => Object.assign({}, local(n), {
        largura: Number(n.largura) || 0, altura: Number(n.altura) || 0,
        rot: (Number(n.rot) || 0) - (Number(fundo.rot) || 0),
        asset: !!n.asset, imagem: n.imagem || ''
      }));
      revT = revBrutos.map(r => Object.assign({}, local(r), {
        alcance: Number(r.alcance) || 0
      }));
      const escalaBase = Math.min(W / larg, H / alt);
      escala = escalaBase * visao.zoom;
      px = lx => W / 2 + visao.panX + lx * escala;
      pz = lz => H / 2 + visao.panY + lz * escala;
      grade = { minX: -larg / 2, maxX: larg / 2, minZ: -alt / 2, maxZ: alt / 2 };
      transformacao = { tipo: 'fundo', escala, escalaBase, zoom: visao.zoom, panX: visao.panX, panY: visao.panY, W, H, cx, cz, cos, sen, px, pz, grade };
      const imgFundo = imagem(fundo.url);
      if (imgFundo && imgFundo.naturalWidth > 0 && imgFundo.naturalHeight > 0) {
        // Cover-crop: mesmo se a imagem atual tiver proporcao diferente
        // do tabuleiro, o site recorta o centro em vez de esticar.
        const recorteFundo = recorteCentralMapa(
          imgFundo.naturalWidth, imgFundo.naturalHeight, larg, alt);
        ctx.drawImage(imgFundo,
          recorteFundo.x, recorteFundo.y, recorteFundo.largura, recorteFundo.altura,
          px(-larg / 2), pz(-alt / 2), larg * escala, alt * escala);
      }
      // Recorte duro na area do tabuleiro: nem placa de nome vaza pra fora.
      ctx.save();
      ctx.beginPath();
      ctx.rect(px(-larg / 2), pz(-alt / 2), larg * escala, alt * escala);
      ctx.clip();
    } else {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      lista.forEach(o => {
        minX = Math.min(minX, o.x); maxX = Math.max(maxX, o.x);
        minZ = Math.min(minZ, o.z); maxZ = Math.max(maxZ, o.z);
      });
      const margem = 2;
      minX -= margem; maxX += margem; minZ -= margem; maxZ += margem;
      const escalaBase = Math.min(W / (maxX - minX || 1), H / (maxZ - minZ || 1));
      escala = escalaBase * visao.zoom;
      const centroX = (minX + maxX) / 2, centroZ = (minZ + maxZ) / 2;
      px = x => W / 2 + visao.panX + (x - centroX) * escala;
      pz = z => H / 2 + visao.panY + (z - centroZ) * escala;
      grade = { minX, maxX, minZ, maxZ };
      transformacao = { tipo: 'livre', escala, escalaBase, zoom: visao.zoom, panX: visao.panX, panY: visao.panY, W, H, minX, minZ, centroX, centroZ, larguraMundo: maxX - minX, alturaMundo: maxZ - minZ, px, pz, grade };
      nevoaT = nevoaBruta.map(n => ({
        lx: Number(n.x) || 0, lz: Number(n.z) || 0,
        largura: Number(n.largura) || 0, altura: Number(n.altura) || 0,
        rot: Number(n.rot) || 0, asset: !!n.asset, imagem: n.imagem || ''
      }));
      revT = revBrutos.map(r => ({
        lx: Number(r.x) || 0, lz: Number(r.z) || 0, alcance: Number(r.alcance) || 0
      }));
    }
    // Token sob a nevoa (e fora do alcance de um revelador) some para
    // os jogadores; o mestre continua vendo, com a nevoa translucida.
    const sobNevoa = o => {
      if (o.ignoraNevoa) return false;
      if (o.oculto) return true;
      if (!nevoaT.length) return false;
      const x = o.lx !== undefined ? o.lx : Number(o.x);
      const z = o.lz !== undefined ? o.lz : Number(o.z);
      const dentro = nevoaT.some(n => {
        const rad = (n.rot || 0) * Math.PI / 180;
        const dx = x - n.lx, dz = z - n.lz;
        const lx = dx * Math.cos(rad) - dz * Math.sin(rad);
        const lz = dx * Math.sin(rad) + dz * Math.cos(rad);
        return Math.abs(lx) <= n.largura / 2 && Math.abs(lz) <= n.altura / 2;
      });
      if (!dentro) return false;
      return !revT.some(r => (x - r.lx) ** 2 + (z - r.lz) ** 2 <= r.alcance ** 2);
    };
    if (!mestre) visiveis = visiveis.filter(o => !sobNevoa(o));
    ctx.strokeStyle = 'rgba(255,255,255,.07)';
    ctx.lineWidth = 1;
    for (let gx = Math.ceil(grade.minX); gx <= grade.maxX; gx++) {
      ctx.beginPath(); ctx.moveTo(px(gx), pz(grade.minZ)); ctx.lineTo(px(gx), pz(grade.maxZ)); ctx.stroke();
    }
    for (let gz = Math.ceil(grade.minZ); gz <= grade.maxZ; gz++) {
      ctx.beginPath(); ctx.moveTo(px(grade.minX), pz(gz)); ctx.lineTo(px(grade.maxX), pz(gz)); ctx.stroke();
    }
    const estilo = getComputedStyle(document.documentElement);
    const corToken = estilo.getPropertyValue('--cam-primary').trim() || '#7a1f1f';
    const corBorda = estilo.getPropertyValue('--cam-gold').trim() || 'var(--ds-accent)';
    const corTexto = estilo.getPropertyValue('--cam-text').trim() || '#f3e9d2';
    // Tokens: imagem limpa do personagem (vtt_tokens.imagem_url, casada
    // pelo nome) tem prioridade. A textura do modelo 3D do Tabletop e
    // so fallback: ela e um mapa UV, entao entra com recorte central
    // ampliado, contraste e vinheta pra ficar legivel.
    const imagemLimpa = nome => {
      const chave = normalizarNome(nome);
      if (imagensPorNome[chave]) return imagensPorNome[chave];
      // Nome do Tabletop pode vir com sufixo ("Ryker (1)"): casa parcial.
      const achada = Object.keys(imagensPorNome).find(k => k && (chave.startsWith(k) || k.startsWith(chave)));
      return achada ? imagensPorNome[achada] : '';
    };
    // Nome generico repetido ("Miniatura" x8) nao distingue ninguem:
    // numera pela ordem estavel do guid.
    const contagemNomes = {};
    visiveis.forEach(o => { const n = normalizarNome(o.nome); contagemNomes[n] = (contagemNomes[n] || 0) + 1; });
    const vistos = {};
    const tokens = visiveis.map(o => {
      const x = px(o.lx !== undefined ? o.lx : Number(o.x));
      const y = pz(o.lz !== undefined ? o.lz : Number(o.z));
      const limpa = (o.guid && imagensPorGuid[o.guid]) || imagemLimpa(o.nome);
      const img = imagem(limpa || o.imagem || '');
      const raioBase = Number(o.largura) > 0 ? (Number(o.largura) * escala) / 2 : escala * 0.5;
      // A largura do modelo no Tabletop costuma incluir bracos/armas e
      // inflava o token. O desenho fica perto de uma casa da grade,
      // com teto baixo; a area de toque do arrasto continua maior.
      const raioMinimo = Math.max(9, Math.min(15, 13 * Math.sqrt(visao.zoom)));
      const raioMaximo = Math.max(30, Math.min(54, 30 * Math.sqrt(visao.zoom)));
      const raio = img
        ? Math.max(raioMinimo, Math.min(raioMaximo, escala * 0.48, raioBase * 0.78))
        : Math.max(raioMinimo - 1, Math.min(raioMaximo * 0.8, escala * 0.42, raioBase * 0.72));
      let nome = String(o.nome || 'Objeto').slice(0, 24);
      const chave = normalizarNome(nome);
      if (contagemNomes[chave] > 1) { vistos[chave] = (vistos[chave] || 0) + 1; nome += ' ' + vistos[chave]; }
      return { o, guid: o.guid || '', x, y, img, textura: !!img && !limpa, raio, nome,
        lx: o.lx !== undefined ? o.lx : Number(o.x), lz: o.lz !== undefined ? o.lz : Number(o.z) };
    });
    tokensDesenhados = tokens;
    // Selecao sobrevive as atualizacoes ao vivo (1-2s): so sincroniza o
    // nome exibido; sumir numa leitura nao apaga a escolha do mestre.
    if (tokenSelecionado) {
      const atual = tokens.find(t => t.guid === tokenSelecionado.guid);
      if (atual && atual.nome !== tokenSelecionado.nomeExibicao) {
        tokenSelecionado.nomeExibicao = atual.nome;
        atualizarRotuloTokenSelecionado();
      }
    }
    tokens.forEach(t => {
      const { x, y, img, raio } = t;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
      ctx.beginPath(); ctx.arc(x, y, raio, 0, Math.PI * 2);
      ctx.fillStyle = corToken; ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, raio, 0, Math.PI * 2); ctx.clip();
      if (img) {
        const lado = raio * 2;
        // Imagem limpa: retrato, recorte do topo (rosto). Textura UV:
        // recorte central bem ampliado, que e onde costuma estar o corpo.
        const corte = Math.min(img.naturalWidth, img.naturalHeight) * (t.textura ? 0.42 : 1);
        const sx = (img.naturalWidth - corte) / 2;
        const sy = t.textura ? (img.naturalHeight - corte) / 2 : 0;
        try { ctx.filter = t.textura ? 'contrast(1.45) saturate(1.35) brightness(1.12)' : 'contrast(1.05) saturate(1.05)'; } catch (e) {}
        ctx.drawImage(img, sx, sy, corte, corte, x - raio, y - raio, lado, lado);
        try { ctx.filter = 'none'; } catch (e) {}
        if (t.textura) { // vinheta escura nas bordas destaca o centro
          const grad = ctx.createRadialGradient(x, y, raio * 0.45, x, y, raio);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(1, 'rgba(0,0,0,.55)');
          ctx.fillStyle = grad; ctx.fillRect(x - raio, y - raio, lado, lado);
        }
      } else {
        ctx.fillStyle = corTexto;
        ctx.font = `700 ${Math.round(raio)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(t.nome.charAt(0).toUpperCase(), x, y + 1);
        ctx.textBaseline = 'alphabetic';
      }
      ctx.restore();
      // Anel duplo do tema: contorno escuro + aro dourado, separa do mapa.
      ctx.beginPath(); ctx.arc(x, y, raio + 1, 0, Math.PI * 2);
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, raio, 0, Math.PI * 2);
      ctx.lineWidth = 2.25; ctx.strokeStyle = corBorda; ctx.stroke();
      if (tokenSelecionado && tokenSelecionado.guid === t.guid && !(arrasto && arrasto.guid === t.guid)) {
        ctx.beginPath(); ctx.arc(x, y, raio + 4, 0, Math.PI * 2);
        ctx.lineWidth = 2; ctx.strokeStyle = corTexto; ctx.stroke();
      }
      if (arrasto && arrasto.guid === t.guid) {
        ctx.beginPath(); ctx.arc(x, y, raio + 4, 0, Math.PI * 2);
        ctx.lineWidth = 1.75; ctx.setLineDash([5, 4]); ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.setLineDash([]);
      }
      // Selo com o numero no canto: "Miniatura 3" se reconhece de longe.
      const numero = / (\d+)$/.exec(t.nome);
      if (numero) {
        const bx = x + raio * 0.72, by = y - raio * 0.72;
        const raioSelo = Math.max(7, Math.min(9, raio * 0.42));
        ctx.beginPath(); ctx.arc(bx, by, raioSelo, 0, Math.PI * 2);
        ctx.fillStyle = corBorda; ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.stroke();
        ctx.fillStyle = '#14100a'; ctx.font = `800 ${Math.round(raioSelo * 1.15)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(numero[1], bx, by + 0.5); ctx.textBaseline = 'alphabetic';
      }
    });
    // Placas de nome numa segunda passada (nenhum token cobre a placa
    // do outro) e sem sobreposicao: tenta embaixo, em cima e fileiras
    // afastadas ate achar lugar livre.
    const placas = [];
    const escalaRotulo = Math.max(1, Math.min(2.4, canvas.width / (canvas.clientWidth || canvas.width)));
    const fonteRotulo = Math.round(11 * escalaRotulo);
    ctx.font = '700 ' + fonteRotulo + 'px sans-serif'; ctx.textAlign = 'center';
    tokens.forEach(t => {
      const larguraNome = ctx.measureText(t.nome).width + Math.round(10 * escalaRotulo);
      const alturaPlaca = Math.round(17 * escalaRotulo);
      // Em cluster, placa so em cima/embaixo vira uma pilha. Tenta
      // tambem lados e diagonais, sem cobrir outra placa nem token.
      const candidatos = [
        [0, t.raio + 3], [0, -(t.raio + alturaPlaca + 3)],
        [t.raio + 5, -alturaPlaca / 2], [-(t.raio + 5), -alturaPlaca / 2],
        [t.raio + 5, t.raio + 3], [-(t.raio + 5), t.raio + 3],
        [t.raio + 5, -(t.raio + alturaPlaca + 3)], [-(t.raio + 5), -(t.raio + alturaPlaca + 3)],
        [0, t.raio + alturaPlaca + 7], [0, -(t.raio + alturaPlaca * 2 + 7)],
        [0, t.raio + alturaPlaca * 2 + 11], [0, -(t.raio + alturaPlaca * 3 + 11)],
        [t.raio + 5, alturaPlaca], [-(t.raio + 5), alturaPlaca],
        [t.raio + 5, -alturaPlaca * 1.6], [-(t.raio + 5), -alturaPlaca * 1.6],
        [0, t.raio + alturaPlaca * 3 + 15], [0, -(t.raio + alturaPlaca * 4 + 15)]
      ];
      let escolhida = null;
      for (const [dx, dy] of candidatos) {
        const rx = Math.max(2, Math.min(W - larguraNome - 2, t.x + dx - (dx > 0 ? 0 : dx < 0 ? larguraNome : larguraNome / 2)));
        const ry = t.y + dy;
        if (ry < 2 || ry + alturaPlaca > H - 2) continue;
        const colidePlaca = placas.some(p => rx < p.x + p.w && rx + larguraNome > p.x && ry < p.y + p.h && ry + alturaPlaca > p.y);
        const colideToken = tokens.some(o => o !== t && rx < o.x + o.raio && rx + larguraNome > o.x - o.raio && ry < o.y + o.raio && ry + alturaPlaca > o.y - o.raio);
        if (!colidePlaca && !colideToken) { escolhida = { x: rx, y: ry, w: larguraNome, h: alturaPlaca }; break; }
      }
      if (!escolhida) {
        const rx = Math.max(2, Math.min(W - larguraNome - 2, t.x - larguraNome / 2));
        escolhida = { x: rx, y: t.y + t.raio + 3, w: larguraNome, h: alturaPlaca };
      }
      placas.push(escolhida);
      // Linha-guia quando a placa precisou se afastar do token.
      if (Math.abs(escolhida.y - (t.y + t.raio + 3)) > 1 || Math.abs(escolhida.x + larguraNome / 2 - t.x) > 1) {
        ctx.beginPath();
        ctx.moveTo(t.x, t.y + (escolhida.y + alturaPlaca / 2 > t.y ? t.raio : -t.raio));
        ctx.lineTo(escolhida.x + larguraNome / 2, escolhida.y + alturaPlaca / 2);
        ctx.lineWidth = 1; ctx.strokeStyle = corBorda; ctx.stroke();
      }
      ctx.fillStyle = 'rgba(10,8,18,.88)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(escolhida.x, escolhida.y, larguraNome, alturaPlaca, 7);
      else ctx.rect(escolhida.x, escolhida.y, larguraNome, alturaPlaca);
      ctx.fill(); ctx.strokeStyle = corBorda; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = corTexto;
      ctx.fillText(t.nome, escolhida.x + larguraNome / 2, escolhida.y + alturaPlaca * 0.74);
    });
    if (nevoaT.length) {
      // Camada de nevoa por cima de tudo, furada onde um revelador alcanca.
      const camada = document.createElement('canvas');
      camada.width = W; camada.height = H;
      const g = camada.getContext('2d');
      nevoaT.forEach(n => {
        const lw = n.largura * escala, lh = n.altura * escala;
        if (!(lw > 0 && lh > 0)) return;
        g.save();
        g.translate(px(n.lx), pz(n.lz));
        g.rotate(-(n.rot || 0) * Math.PI / 180);
        g.drawImage(spriteNevoa(n, lw, lh, mestre), -lw / 2, -lh / 2, lw, lh);
        g.restore();
      });
      g.globalCompositeOperation = 'destination-out';
      revT.forEach(r => {
        const raio = r.alcance * escala;
        if (raio <= 0) return;
        const grad = g.createRadialGradient(px(r.lx), pz(r.lz), 0, px(r.lx), pz(r.lz), raio);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.55, 'rgba(0,0,0,.95)');
        grad.addColorStop(0.82, 'rgba(0,0,0,.5)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(px(r.lx), pz(r.lz), raio, 0, Math.PI * 2); g.fill();
      });
      ctx.drawImage(camada, 0, 0);
    }
    desenharRegua(ctx, px, pz, escala);
    desenharPings(ctx, px, pz);
    if (fundoOk) ctx.restore();
    return visiveis.length;
  }

  function corDoNick(nick) {
    const cores = ['#f2c14e', '#57c7ff', '#ff7a90', '#7ee787', '#c792ea', '#ffb86b', '#4dd0c4', '#f78c6c'];
    let h = 0;
    for (const ch of String(nick || 'Jogador')) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
    return cores[h % cores.length];
  }
  function desenharPings(ctx, px, pz) {
    const agora = Date.now();
    for (let i = pings.length - 1; i >= 0; i--) {
      const ping = pings[i];
      const idade = agora - ping.criadoEm;
      if (idade > 3200) { pings.splice(i, 1); continue; }
      const x = px(ping.lx), y = pz(ping.lz);
      const pulso = (idade % 900) / 900;
      const alfa = Math.max(0, 1 - idade / 3200);
      ctx.save();
      ctx.globalAlpha = alfa;
      ctx.strokeStyle = ping.cor; ctx.fillStyle = ping.cor; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 10 + pulso * 34, 0, Math.PI * 2);
      ctx.globalAlpha = alfa * (1 - pulso) * 0.9; ctx.stroke();
      ctx.globalAlpha = alfa;
      ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 18); ctx.lineTo(x, y - 8);
      ctx.moveTo(x, y + 8); ctx.lineTo(x, y + 18);
      ctx.moveTo(x - 18, y); ctx.lineTo(x - 8, y);
      ctx.moveTo(x + 8, y); ctx.lineTo(x + 18, y);
      ctx.strokeStyle = ping.cor; ctx.stroke();
      if (ping.nick) {
        ctx.font = '700 12px sans-serif'; ctx.textAlign = 'center';
        const largura = ctx.measureText(ping.nick).width + 12;
        ctx.fillStyle = 'rgba(8,8,16,.88)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x - largura / 2, y - 42, largura, 19, 8);
        else ctx.rect(x - largura / 2, y - 42, largura, 19);
        ctx.fill(); ctx.strokeStyle = ping.cor; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.fillText(ping.nick, x, y - 28.5);
      }
      ctx.restore();
    }
  }
  // Area de efeito local + compartilhada: circulo/cone/faixa desenhados
  // no site vao para o Tabletop pela fila de comandos (RPC estreita) e
  // o Lua devolve a area ativa dentro de fundo.area, entao todo membro
  // espelha a mesma area. Linha de distancia continua so local.
  const MEIO_ANGULO_CONE = Math.atan(0.5); // largura no fim = comprimento
  let areaRemota = null; // {id,modo,inicio,fim,nick} vinda do Tabletop
  let areaPendente = null; // {id,expira} aguardando eco do Tabletop
  function geometriaArea(a) {
    const dx = a.fim.lx - a.inicio.lx, dz = a.fim.lz - a.inicio.lz;
    const alcance = Math.hypot(dx, dz);
    return { dx, dz, alcance, angulo: Math.atan2(dz, dx) };
  }
  function pontoDentroArea(a, lx, lz) {
    if (!a?.inicio || !a?.fim) return false;
    const { dx, dz, alcance } = geometriaArea(a);
    if (!(alcance > 0)) return false;
    const vx = lx - a.inicio.lx, vz = lz - a.inicio.lz;
    const dist = Math.hypot(vx, vz);
    if (a.modo === 'circulo') return dist <= alcance;
    if (a.modo === 'cone') {
      if (dist > alcance) return false;
      if (dist === 0) return true;
      const coseno = (vx * dx + vz * dz) / (dist * alcance);
      return coseno >= Math.cos(MEIO_ANGULO_CONE);
    }
    if (a.modo === 'faixa') {
      const proj = (vx * dx + vz * dz) / alcance;
      const perp = Math.abs(vx * dz - vz * dx) / alcance;
      return proj >= 0 && proj <= alcance && perp <= 0.5;
    }
    // linha de distancia: token encostado no segmento conta como dentro
    const t = Math.max(0, Math.min(1, (vx * dx + vz * dz) / (alcance * alcance)));
    return Math.hypot(vx - dx * t, vz - dz * t) <= 0.5;
  }
  function areaVisivel() {
    if (regua?.inicio && regua?.fim) return regua;
    return areaRemota;
  }
  function desenharRegua(ctx, px, pz, escala) {
    const a = areaVisivel();
    if (!a?.inicio || !a?.fim) return;
    const modo = a.modo || 'linha';
    const x1 = px(a.inicio.lx), y1 = pz(a.inicio.lz);
    const x2 = px(a.fim.lx), y2 = pz(a.fim.lz);
    const { alcance: casas, angulo } = geometriaArea(a);
    const metros = casas * 1.5;
    const fmt = v => v.toFixed(1).replace('.', ',');
    const rotuloModo = modo === 'circulo' ? `Raio ${fmt(casas)} casas`
      : modo === 'cone' ? `Cone ${fmt(casas)} casas`
      : modo === 'faixa' ? `Linha ${fmt(casas)} casas × 1 casa`
      : `${fmt(casas)} casas`;
    // tokensDesenhados ja vem filtrado pela nevoa para player: token
    // oculto nao e destacado nem revelado aqui.
    const dentro = tokensDesenhados.filter(t => pontoDentroArea(a, t.lx, t.lz));
    const texto = `${rotuloModo} · ${fmt(metros)} m`
      + (modo !== 'linha' ? ` · ${dentro.length} dentro` : '');
    const estilo = getComputedStyle(document.documentElement);
    const corBorda = estilo.getPropertyValue('--cam-gold').trim() || 'var(--ds-accent)';
    const rgbPrimaria = estilo.getPropertyValue('--cam-primary-rgb').trim() || '194,31,50';
    const rgbDourado = estilo.getPropertyValue('--cam-gold-rgb').trim() || '212,175,55';
    const raioPx = Math.hypot(x2 - x1, y2 - y1);
    ctx.save();
    ctx.lineCap = 'round';
    if (modo !== 'linha') {
      ctx.beginPath();
      if (modo === 'circulo') {
        ctx.arc(x1, y1, raioPx, 0, Math.PI * 2);
      } else if (modo === 'cone') {
        ctx.moveTo(x1, y1);
        ctx.arc(x1, y1, raioPx, angulo - MEIO_ANGULO_CONE, angulo + MEIO_ANGULO_CONE);
        ctx.closePath();
      } else { // faixa: retangulo de 1 casa de largura
        const ux = Math.cos(angulo), uy = Math.sin(angulo);
        const largPx = (escala || raioPx) * 0.5;
        ctx.moveTo(x1 - uy * largPx, y1 + ux * largPx);
        ctx.lineTo(x2 - uy * largPx, y2 + ux * largPx);
        ctx.lineTo(x2 + uy * largPx, y2 - ux * largPx);
        ctx.lineTo(x1 + uy * largPx, y1 - ux * largPx);
        ctx.closePath();
      }
      ctx.fillStyle = `rgba(${rgbPrimaria},.22)`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.lineWidth = 4.5; ctx.stroke();
      ctx.strokeStyle = corBorda; ctx.lineWidth = 2.25; ctx.stroke();
      // linha de alcance origem -> fim, para ler direcao e medida
      ctx.strokeStyle = `rgba(${rgbDourado},.85)`; ctx.lineWidth = 1.75;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = 'rgba(0,0,0,.78)'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = corBorda; ctx.lineWidth = 3; ctx.setLineDash([9, 6]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
    }
    [[x1, y1], [x2, y2]].forEach(([x, y]) => {
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fillStyle = corBorda; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.stroke();
    });
    // destaque discreto em quem esta dentro da area
    dentro.forEach(t => {
      ctx.beginPath(); ctx.arc(t.x, t.y, t.raio + 5, 0, Math.PI * 2);
      ctx.lineWidth = 2.5; ctx.strokeStyle = corBorda; ctx.stroke();
      ctx.beginPath(); ctx.arc(t.x, t.y, t.raio + 8, 0, Math.PI * 2);
      ctx.lineWidth = 1.25; ctx.strokeStyle = `rgba(${rgbPrimaria},.9)`; ctx.stroke();
    });
    ctx.font = '800 13px sans-serif'; ctx.textAlign = 'center';
    const largura = ctx.measureText(texto).width + 16;
    const mx = Math.max(largura / 2 + 4, Math.min(ctx.canvas.width - largura / 2 - 4, (x1 + x2) / 2));
    const my = Math.max(24, Math.min(ctx.canvas.height - 8, (y1 + y2) / 2 - 14));
    ctx.fillStyle = 'rgba(8,8,16,.92)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(mx - largura / 2, my - 19, largura, 24, 8);
    else ctx.rect(mx - largura / 2, my - 19, largura, 24);
    ctx.fill(); ctx.strokeStyle = corBorda; ctx.lineWidth = 1.25; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText(texto, mx, my - 2.5);
    ctx.restore();
  }
  function statusArea(texto) {
    const el = document.getElementById('tts-area-status');
    if (el) el.textContent = texto;
  }
  // Envia a area soltada para o Tabletop. Sem sucesso falso: so chama
  // de confirmada quando o estado publicado voltar com o mesmo id.
  async function enviarAreaParaTabletop(a) {
    const sb = cliente(), id = campanhaId();
    if (!sb || !id || !a || a.modo === 'linha') return;
    const origem = localParaMundo(a.inicio);
    const fim = localParaMundo(a.fim);
    if (!origem || !fim) return;
    const nick = document.getElementById('user-nick-display')?.innerText?.trim() || 'Jogador';
    try {
      const { data, error } = await sb.rpc('tts_definir_area', {
        p_campanha: id, p_modo: a.modo,
        p_ox: origem.x, p_oz: origem.z, p_fx: fim.x, p_fz: fim.z,
        p_ilx: a.inicio.lx, p_ilz: a.inicio.lz, p_flx: a.fim.lx, p_flz: a.fim.lz,
        p_nick: nick.slice(0, 24)
      });
      if (error) throw error;
      areaPendente = { id: data, expira: Date.now() + 7000 };
      statusArea('Área enviada — aguardando aparecer no Tabletop…');
    } catch (e) {
      areaPendente = null;
      const rpcAusente = e.code === 'PGRST202' || e.code === '42883'
        || /tts_definir_area/.test(String(e.message || ''));
      statusArea(rpcAusente
        ? 'Área só no site por enquanto: a parte do banco ainda não foi ativada. Avise o mestre.'
        : 'Não consegui enviar a área ao Tabletop: ' + e.message);
    }
  }
  async function limparAreaCompartilhada() {
    const tinhaArea = !!(regua && regua.modo !== 'linha') || !!areaRemota;
    regua = null;
    areaRemota = null;
    areaPendente = null;
    redesenhar();
    if (!tinhaArea) { statusArea(''); return; }
    const sb = cliente(), id = campanhaId();
    if (!sb || !id) return;
    try {
      const { error } = await sb.rpc('tts_limpar_area', { p_campanha: id });
      if (error) throw error;
      statusArea('Área limpa no site e no Tabletop.');
    } catch (e) {
      const rpcAusente = e.code === 'PGRST202' || e.code === '42883'
        || /tts_limpar_area/.test(String(e.message || ''));
      statusArea(rpcAusente
        ? 'Área limpa no site; a parte do banco ainda não foi ativada para limpar no Tabletop.'
        : 'Limpei no site, mas não consegui limpar no Tabletop: ' + e.message);
    }
  }
  // Eco do Tabletop: fundo.area e a area ativa confirmada pelo Lua.
  function sincronizarAreaRemota(fundo) {
    const bruta = fundo && fundo.area;
    if (bruta && bruta.modo && bruta.inicio && bruta.fim) {
      areaRemota = {
        id: bruta.id || null, modo: bruta.modo,
        inicio: { lx: Number(bruta.inicio.lx), lz: Number(bruta.inicio.lz) },
        fim: { lx: Number(bruta.fim.lx), lz: Number(bruta.fim.lz) },
        nick: bruta.nick || ''
      };
      if (areaPendente && areaRemota.id === areaPendente.id) {
        areaPendente = null;
        statusArea('Área ativa no site e no Tabletop.');
      }
    } else {
      areaRemota = null;
    }
    if (areaPendente && Date.now() > areaPendente.expira) {
      areaPendente = null;
      statusArea('A área não voltou do Tabletop. Confira se ele está aberto com o script Lua atualizado da ponte; desenhe de novo depois de atualizar.');
    }
  }
  function agendarAnimacaoPing() {
    if (animacaoPing) return;
    const passo = () => {
      animacaoPing = null;
      redesenhar();
      if (pings.length) animacaoPing = requestAnimationFrame(passo);
    };
    animacaoPing = requestAnimationFrame(passo);
  }
  function adicionarPing(dados) {
    const lx = Number(dados?.lx), lz = Number(dados?.lz);
    if (!Number.isFinite(lx) || !Number.isFinite(lz)) return;
    const nick = String(dados?.nick || 'Jogador').slice(0, 24);
    pings.push({ lx, lz, nick, cor: dados?.cor || corDoNick(nick), criadoEm: Date.now() });
    if (pings.length > 12) pings.splice(0, pings.length - 12);
    redesenhar();
    agendarAnimacaoPing();
  }
  function receberPingMesaAoVivo(dados) {
    if (!dados || dados.campanha_id !== campanhaId()) return;
    adicionarPing(dados);
  }
  function abaMapaAberta() {
    const aba = document.getElementById('aba-mapa');
    return !!(aba && aba.classList && aba.classList.contains('ativo')) ||
      global.MAMUS_STATE?.ui?.currentTab === 'mapa';
  }
  function definirStatusMesa(texto) {
    const status = document.getElementById('tts-status');
    if (status) status.textContent = texto;
  }
  function nomeCampanhaAtual() {
    return global.MAMUS_STATE?.campaign?.current?.nome || '';
  }
  function prefixoCampanha() {
    const nome = nomeCampanhaAtual();
    return nome ? `Campanha ativa: ${nome} · ` : '';
  }
  function statusSemCampanha() {
    const tentativa = global.__mamusCampanhaSemAcesso;
    if (tentativa?.nome) {
      return `Você tentou entrar em “${tentativa.nome}”, mas ainda não é membro dela. A mesa ao vivo só aparece depois que o mestre aprovar sua entrada e você selecionar essa campanha.`;
    }
    return 'Selecione uma campanha para ver a mesa ao vivo. Ela carrega automaticamente aqui.';
  }
  function atualizarPainelMestre() {
    const mestre = ehMestre();
    const painelMestre = document.getElementById('tts-painel-mestre');
    if (painelMestre) painelMestre.style.display = mestre ? 'block' : 'none';
    const dicaArrasto = document.getElementById('tts-dica-arrasto');
    if (dicaArrasto) {
      dicaArrasto.style.display = campanhaId() ? '' : 'none';
      dicaArrasto.textContent = 'Arraste qualquer token visível para mover a miniatura no Tabletop. Arraste o fundo para mover a visão.';
    }
    document.querySelectorAll('#tts-ferramentas button, #tts-regua-modos button').forEach(botao=>{
      botao.disabled=!campanhaId();
      if(campanhaId()){ const orig=botao.dataset.tituloOriginal||''; if(orig&&orig!=='Selecione uma campanha primeiro')botao.title=orig; else botao.removeAttribute('title'); } else botao.title='Selecione uma campanha primeiro';
      botao.classList.toggle('gate-desabilitado',!campanhaId());
    });
    const dicaFerramentas=document.getElementById('tts-ferramentas-dica');
    if(dicaFerramentas) dicaFerramentas.style.display=campanhaId()?'':'none';
    if (!mestre || (luaPronto && luaPronto.campanhaId !== campanhaId())) {
      luaPronto = null;
      const copiar = document.getElementById('tts-copiar-lua');
      const baixar = document.getElementById('tts-baixar-lua');
      if (copiar) copiar.disabled = true;
      if (baixar) baixar.disabled = true;
      const saida = document.getElementById('tts-codigo');
      if (saida) saida.textContent = '';
    }
    if (mestre) { montarPainelMapaMesa(); montarPainelImagemToken(); renderizarStatusConexao(); }
  }
  function renderizarStatusConexao() {
    const el = document.getElementById('tts-conexao-status');
    if (!el || !ehMestre()) return;
    const info = conexaoInfo;
    const sinal = info.ultimoSinal
      ? `Último sinal há ${formatarTempoDecorrido(Math.max(0, Math.round((Date.now() - info.ultimoSinal) / 1000)))}.`
      : '';
    if (info.estado === 'conectado') {
      const versao = info.versaoLua === VERSAO_LUA_ATUAL
        ? 'Arquivo do Tabletop atualizado.'
        : 'Arquivo do Tabletop antigo: a mesa continua funcionando, mas atualize pelo passo 1 quando puder (isso gera código novo).';
      el.textContent = `Conectado · ${info.objetos} objeto(s) no mapa.${sinal}${versao}`;
    } else if (info.estado === 'aguardando') {
      el.textContent = 'Aguardando o Tabletop publicar. Confira: arquivo colado no Global e Save & Play apertado. Se o console do Tabletop disser “código de conexão inválido”, o arquivo lá está com código velho: gere um novo no passo 1 e cole o arquivo inteiro de novo.';
    } else if (info.estado === 'desconectado') {
      el.textContent = `Desconectado.${sinal} A imagem do mapa é a última recebida. Causas comuns: Tabletop fechado, arquivo antigo ou código inválido. Abra “Conectar Tabletop” e siga os 3 passos; gerar código novo invalida o anterior.`;
    } else {
      el.textContent = 'Confira o estado da conexão. Abrir isto não gera código nem derruba a mesa atual.';
    }
  }
  function abrirConectarTabletop() {
    if (!ehMestre()) return;
    const passos = document.getElementById('tts-conectar-passos');
    if (passos) passos.hidden = !passos.hidden;
    renderizarStatusConexao();
    atualizarMesaAoVivo(true);
  }
  async function testarConexaoTabletop() {
    if (!ehMestre()) return;
    const el = document.getElementById('tts-conexao-status');
    if (el) el.textContent = 'Testando… buscando o último sinal do Tabletop.';
    await atualizarMesaAoVivo(true);
    renderizarStatusConexao();
  }
  function formatarTempoDecorrido(segundos) {
    if (segundos < 60) return `${segundos}s`;
    const minutos = Math.floor(segundos / 60);
    if (minutos < 60) return `${minutos} min`;
    const horas = Math.floor(minutos / 60);
    const resto = minutos % 60;
    return resto ? `${horas}h${String(resto).padStart(2, '0')}` : `${horas}h`;
  }
  async function verificarMembroDaCampanha(sb, id) {
    if (ehMestre()) return true;
    const agora = Date.now();
    if (verificacaoMembro.campanhaId === id && agora - verificacaoMembro.em < 10000) {
      return verificacaoMembro.resultado;
    }
    try {
      const { data, error } = await sb.rpc('eh_membro_da_campanha', { p_campanha: id });
      const resultado = error ? null : data === true;
      verificacaoMembro = { campanhaId: id, resultado, em: agora };
      return resultado;
    } catch (e) {
      verificacaoMembro = { campanhaId: id, resultado: null, em: agora };
      return null;
    }
  }
  async function atualizarMesaAoVivo(forcar = false) {
    if (atualizando) {
      if (forcar) atualizacaoPendente = true;
      return;
    }
    atualizando = true;
    try { await atualizarMesaAoVivoInterno(); }
    finally {
      atualizando = false;
      if (atualizacaoPendente && mesaAtiva) {
        atualizacaoPendente = false;
        atualizarMesaAoVivo();
      } else {
        atualizacaoPendente = false;
      }
    }
  }
  async function atualizarMesaAoVivoInterno() {
    const sb = cliente(), id = campanhaId();
    const sequencia = sequenciaAtualizacao;
    const aindaValida = () => mesaAtiva && sequencia === sequenciaAtualizacao && campanhaId() === id;
    atualizarPainelMestre();
    if (!sb || !id) {
      ultimoEstado = null;
      desenhar([]);
      definirStatusMesa(statusSemCampanha());
      return;
    }
    try {
      // Leitura filtrada no banco: player nao recebe objeto sob o fog
      // do asset do Tabletop. Sem a RPC, cai na leitura antiga.
      let data = null, error = null;
      const leitura = await sb.rpc('tts_obter_estado', { p_campanha: id });
      if (!aindaValida()) return;
      if (!leitura.error && (Array.isArray(leitura.data)
          || (leitura.data && typeof leitura.data === 'object'
            && 'atualizado_em' in leitura.data))) {
        const linha = Array.isArray(leitura.data) ? leitura.data[0] : leitura.data;
        if (linha) {
          if (linha.atualizado_em) {
            data = { objetos: linha.objetos || [], fundo: linha.fundo || null,
              atualizado_em: linha.atualizado_em };
          }
        }
      } else {
        const rpcAusente = !leitura.error || leitura.error.code === 'PGRST202' || leitura.error.code === '42883'
          || /tts_obter_estado/.test(String(leitura.error.message || ''));
        if (!rpcAusente) {
          error = leitura.error;
        } else {
          ({ data, error } = await sb.from('tts_estado')
            .select('objetos,fundo,atualizado_em').eq('campanha_id', id).maybeSingle());
          if (error) { // banco ainda sem coluna fundo
            ({ data, error } = await sb.from('tts_estado')
              .select('objetos,atualizado_em').eq('campanha_id', id).maybeSingle());
          }
        }
      }
      if (!aindaValida()) return;
      if (error) {
        console.warn('[TTS] erro ao carregar mesa ao vivo:', error);
        definirStatusMesa('Não foi possível carregar a mesa ao vivo agora. Verifique sua conexão; vou tentar de novo automaticamente. Se persistir, avise o mestre.');
        return;
      }
      if (!data) {
        // Com RLS, "sem linha" pode ser mesa nunca publicada OU conta sem
        // acesso. A RPC de membro separa os dois casos sem expor a mesa.
        const membro = await verificarMembroDaCampanha(sb, id);
        if (!aindaValida()) return;
        ultimoEstado = null;
        conexaoInfo = { estado: 'aguardando', ultimoSinal: null, objetos: 0, versaoLua: null };
        global.__mamusMesaInfo = conexaoInfo;
        desenhar([]);
        if (membro === false) {
          const pedidoPendente = typeof global.obterPedidoCampanha === 'function'
            ? global.obterPedidoCampanha(id) : null;
          definirStatusMesa(prefixoCampanha() + (pedidoPendente
            ? 'Seu pedido de entrada nesta campanha está pendente. A mesa ao vivo só aparece depois que o mestre aprovar e você selecionar a campanha de novo.'
            : 'Sua conta ainda não é membro desta campanha. Peça ao mestre para aprovar/adicionar você; depois selecione a campanha de novo.'));
        } else if (membro === true) {
          definirStatusMesa(prefixoCampanha() + (ehMestre()
            ? 'Aguardando a primeira publicação do Tabletop. Confira se o Lua está com o CAMPANHA_ID e o CODIGO atuais e dê Save & Play; assim que publicar, a mesa aparece aqui automaticamente.'
            : 'Você é membro, mas a mesa ainda não foi publicada pelo Tabletop. Assim que o mestre ligar a conexão no jogo, ela aparece aqui automaticamente.'));
        } else {
          definirStatusMesa(prefixoCampanha() + 'A mesa ainda não apareceu. Pode ser que o Tabletop ainda não tenha publicado ou que sua conta ainda não tenha acesso a esta campanha; avise o mestre se persistir.');
        }
        return;
      }
      ultimoEstado = data;
      sincronizarAreaRemota(data.fundo || null);
      if (Date.now() - ultimaBuscaRolagens > 5000) {
        ultimaBuscaRolagens = Date.now();
        carregarRolagensTts(id, sequencia);
      }
      const noMapa = desenhar(data.objetos || [], data.fundo || null);
      // Imagens dos tokens mudam pouco: busca no maximo a cada 10s para o
      // refresh de 1s custar so a consulta do estado da mesa.
      if (Date.now() - ultimaBuscaImagens > 10000) {
        ultimaBuscaImagens = Date.now();
        try {
          // Imagem so dos objetos que esta conta pode ver: nome/imagem de
          // token sob fog nao desce para o player nem pela tabela de tokens.
          const objetosVisiveis = tokensDesenhados;
          const idsVisiveis = [...new Set(objetosVisiveis
            .map(o => o && o.guid ? 'tts-guid:' + o.guid : '').filter(Boolean))];
          const nomesVisiveis = [...new Set(objetosVisiveis
            .map(o => o && o.nome ? String(o.nome).replace(/ \d+$/, '') : '').filter(Boolean))];
          const consultas = [];
          if (idsVisiveis.length) {
            consultas.push(sb.from('vtt_tokens')
              .select('id,nome,imagem_url,tipo').eq('campanha_id', id).in('id', idsVisiveis));
          }
          if (nomesVisiveis.length) {
            consultas.push(sb.from('vtt_tokens')
              .select('id,nome,imagem_url,tipo').eq('campanha_id', id).in('nome', nomesVisiveis));
          }
          const respostas = consultas.length ? await Promise.all(consultas) : [];
          if (!aindaValida()) return;
          const tokens = respostas.flatMap(r => r.data || []);
          imagensPorNome = {};
          imagensPorGuid = {};
          (tokens || []).forEach(t => {
            if (!t.imagem_url) return;
            if (t.tipo === 'tts_imagem' && String(t.id || '').startsWith('tts-guid:')) {
              imagensPorGuid[String(t.id).slice('tts-guid:'.length)] = t.imagem_url;
            } else if (t.nome) {
              imagensPorNome[normalizarNome(t.nome)] = t.imagem_url;
            }
          });
          redesenhar();
        } catch (e) { /* sem associação, segue só com imagem do TTS */ }
      }
      const quando = new Date(data.atualizado_em);
      const segundos = Math.max(0, Math.round((Date.now() - quando.getTime()) / 1000));
      // Histerese: conectado nao cai por um ciclo atrasado do Lua;
      // so desconecta apos 45s sem sinal (antes oscilava no limiar).
      const estavaConectado = conexaoInfo.estado === 'conectado';
      const conectado = segundos < 15 || (estavaConectado && segundos < 45);
      conexaoInfo = {
        estado: conectado ? 'conectado' : 'desconectado',
        ultimoSinal: quando.getTime(),
        objetos: noMapa || 0,
        versaoLua: Number(data.fundo && data.fundo.versao_lua) || null
      };
      global.__mamusMesaInfo = conexaoInfo;
      renderizarStatusConexao();
      if (conectado) {
        const objetosTexto = noMapa ? `${noMapa} objeto(s) no mapa` : 'nenhum objeto visível no centro do mapa';
        definirStatusMesa(`${prefixoCampanha()} Ao vivo · atualizado há ${segundos}s · ${objetosTexto}${data.fundo && data.fundo.nevoa && data.fundo.nevoa.length ? ' ·  fog of war' : ''}`);
      } else {
        definirStatusMesa(prefixoCampanha() + (ehMestre()
          ? `Tabletop desconectado há ${formatarTempoDecorrido(segundos)} — esta imagem é a última recebida. Se o console mostrar “Código de conexão inválido”, gere um código novo abaixo, cole CAMPANHA_ID e CODIGO no Lua e dê Save & Play. Reconecta sozinho quando o código estiver certo.`
          : `Tabletop desconectado há ${formatarTempoDecorrido(segundos)} — esta imagem é a última recebida. Avise o mestre; esta tela atualiza sozinha quando voltar.`));
      }
    } catch (e) {
      if (!aindaValida()) return;
      console.warn('[TTS] erro ao carregar mesa ao vivo:', e);
      definirStatusMesa('Não foi possível carregar a mesa ao vivo agora. Verifique sua conexão; vou tentar de novo automaticamente. Se persistir, avise o mestre.');
    }
  }
  function pararMesaAoVivo() {
    salvarVisao();
    mesaAtiva = false;
    // Nao zera campanhaMonitorada: sair e voltar para a MESMA campanha
    // preserva zoom/pan e token selecionado. So troca de campanha (em
    // ligarMesaAoVivo) reseta a visao e a selecao.
    sequenciaAtualizacao++;
    atualizacaoPendente = false;
    if (timer) clearInterval(timer);
    timer = null;
  }
  function ligarMesaAoVivo() {
    ligarArrasto();
    montarBarraFerramentas();
    atualizarPainelMestre();
    global.aplicarEstadoCampanhaUI?.();
    if(!campanhaId()){ desenhar([]); definirStatusMesa(statusSemCampanha()); }
    const id = campanhaId();
    // Id nulo transitorio (auth/aba trocando) nao e troca de campanha:
    // mantem visao, selecao e campanha monitorada ate o id voltar.
    const trocouCampanha = !!id && !!campanhaMonitorada && campanhaMonitorada !== id;
    mesaAtiva = true;
    if (id && !trocouCampanha && visaoSalva && visaoSalva.campanhaId === id) {
      visao.zoom = visaoSalva.zoom; visao.panX = visaoSalva.panX; visao.panY = visaoSalva.panY;
      campanhaMonitorada = id;
    }
    if (trocouCampanha || (id && !campanhaMonitorada)) {
      campanhaMonitorada = id;
      sequenciaAtualizacao++;
      ultimoEstado = null;
      imagensPorNome = {};
      imagensPorGuid = {};
      tokenSelecionado = null;
      atualizarRotuloTokenSelecionado();
      cancelarZoomRoda();
      visao.zoom = 1; visao.panX = 0; visao.panY = 0;
      visaoSalva = { campanhaId: id, zoom: 1, panX: 0, panY: 0 };
      ferramenta = 'token'; regua = null; areaRemota = null; areaPendente = null; pings.length = 0;
      atualizarBarraFerramentas();
      posicoesPendentes.clear();
      ultimaBuscaImagens = 0;
      ultimaBuscaRolagens = 0;
      verificacaoMembro = { campanhaId: null, resultado: null, em: 0 };
      desenhar([]);
      definirStatusMesa(id
        ? prefixoCampanha() + 'Carregando a mesa ao vivo…'
        : statusSemCampanha());
    } else if (!ultimoEstado && id) {
      definirStatusMesa(prefixoCampanha() + 'Carregando a mesa ao vivo…');
    }
    atualizarBarraFerramentas();
    atualizarMesaAoVivo(true);
    if (!timer) {
      timer = setInterval(() => {
        if (abaMapaAberta()) atualizarMesaAoVivo();
        else pararMesaAoVivo();
      }, 1000);
    }
  }
  function sincronizarMesaAoVivo() {
    if (abaMapaAberta()) ligarMesaAoVivo();
    else pararMesaAoVivo();
  }
  async function gerarCodigoTts() {
    const sb = cliente(), id = campanhaId();
    const saida = document.getElementById('tts-codigo');
    if (!sb || !id || !saida || !ehMestre()) return;
    if (!global.confirm('Gerar código novo invalida o anterior na hora. O Tabletop só volta depois de colar o arquivo novo inteiro no Global e dar Save & Play. Continuar?')) return;
    saida.textContent = 'Gerando código e preparando o arquivo pronto…';
    const { data, error } = await sb.rpc('tts_gerar_codigo', { p_campanha: id });
    if (error) { saida.textContent = 'Não consegui gerar o código. Tente de novo; se continuar, me avise.'; return; }
    try {
      const codigo = String(data || '').trim().toUpperCase();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
        || !/^[A-F0-9]{12}$/.test(codigo)) {
        throw new Error('lua-codigo-invalido');
      }
      const resposta = await fetch('tabletop/mamusboard-mesa-ao-vivo.lua?v=tts-v41', { cache: 'no-store' });
      if (!resposta.ok) throw new Error('lua-http-' + resposta.status);
      const modelo = await resposta.text();
      // Troca SO as atribuicoes do topo. NUNCA troca global: as
      // comparacoes de placeholder no corpo virariam igualdade com o
      // proprio ID/codigo e o script nasceria "desconectado" para sempre.
      let trocasCampanha = 0, trocasCodigo = 0;
      const texto = modelo
        .replace(/^CAMPANHA_ID = "COLE-O-ID-DA-CAMPANHA"$/m, () => {
          trocasCampanha++; return 'CAMPANHA_ID = "' + id + '"';
        })
        .replace(/^CODIGO = "COLE-O-CODIGO-GERADO"$/m, () => {
          trocasCodigo++; return 'CODIGO = "' + codigo + '"';
        });
      if (trocasCampanha !== 1 || trocasCodigo !== 1
        || /^CAMPANHA_ID = "COLE-O-/m.test(texto)
        || /^CODIGO = "COLE-O-/m.test(texto)
        || texto.length < 30000
        || !texto.includes('VERSAO_LUA = ' + VERSAO_LUA_ATUAL)
        || !texto.includes('function onLoad()')
        || !texto.includes('function onObjectRandomize')) {
        throw new Error('lua-modelo-invalido');
      }
      luaPronto = { campanhaId: id, texto };
      const copiar = document.getElementById('tts-copiar-lua');
      const baixar = document.getElementById('tts-baixar-lua');
      if (copiar) copiar.disabled = false;
      if (baixar) baixar.disabled = false;
      conexaoInfo = { estado: 'aguardando', ultimoSinal: conexaoInfo.ultimoSinal, objetos: conexaoInfo.objetos, versaoLua: conexaoInfo.versaoLua };
      renderizarStatusConexao();
      saida.textContent = 'Arquivo pronto, já preenchido. Agora copie ou baixe no passo 2 e cole inteiro no Tabletop. Não compartilhe esse arquivo: ele tem o código desta campanha.';
    } catch (e) {
      luaPronto = null;
      saida.innerHTML = 'O código foi gerado, mas não consegui montar o arquivo automático. Cole estas duas linhas no começo do Lua atual:<br>' +
        `<code>CAMPANHA_ID = "${esc(id)}"</code><br><code>CODIGO = "${esc(data)}"</code>`;
    }
  }
  async function copiarLuaTabletop() {
    const saida = document.getElementById('tts-codigo');
    if (!ehMestre() || !luaPronto || luaPronto.campanhaId !== campanhaId()) {
      if (saida) saida.textContent = 'Gere o código no passo 1 primeiro; o arquivo pronto aparece aqui.';
      return;
    }
    try {
      await navigator.clipboard.writeText(luaPronto.texto);
      if (saida) saida.textContent = 'Lua inteiro copiado. No Tabletop: Modding → Scripting → Global → apague o antigo → cole → Save & Play.';
    } catch (e) {
      const area = document.createElement('textarea');
      area.value = luaPronto.texto;
      area.style.position = 'fixed'; area.style.opacity = '0';
      document.body.appendChild(area); area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      area.remove();
      if (saida) saida.textContent = ok
        ? 'Lua inteiro copiado. Cole no Global do Tabletop e dê Save & Play.'
        : 'O navegador bloqueou copiar. Use “Baixar arquivo .lua”.';
    }
  }
  function baixarLuaTabletop() {
    const saida = document.getElementById('tts-codigo');
    if (!ehMestre() || !luaPronto || luaPronto.campanhaId !== campanhaId()) {
      if (saida) saida.textContent = 'Gere o código no passo 1 primeiro; o arquivo pronto aparece aqui.';
      return;
    }
    const url = URL.createObjectURL(new Blob([luaPronto.texto], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'mamusboard-mesa-ao-vivo.lua';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    if (saida) saida.textContent = 'Arquivo baixado, já preenchido. Abra, copie tudo e cole no Global do Tabletop. Não compartilhe: tem o código da campanha.';
  }
  async function enfileirarComandoTts(tipo, dados) {
    const sb = cliente(), id = campanhaId();
    if (!sb || !id) return null;
    const { data, error } = await sb.from('tts_comandos')
      .insert({ campanha_id: id, tipo, dados }).select('id').single();
    if (error) throw error;
    return data;
  }

  // Movimento de token passa pela RPC estreita: membro da campanha so
  // enfileira mover_objeto daquela campanha, sem insert direto na fila
  // (a policy de tts_comandos continua so do mestre). Se a RPC ainda nao
  // foi aplicada no banco, o mestre cai no caminho antigo e o player
  // recebe o motivo, sem fingir que moveu.
  async function moverTokenTts(guid, x, z) {
    const sb = cliente(), id = campanhaId();
    if (!sb || !id) throw new Error('Selecione uma campanha para mover tokens.');
    const { data, error } = await sb.rpc('tts_mover_token', {
      p_campanha: id, p_guid: guid, p_x: x, p_z: z
    });
    if (!error) return data;
    const rpcAusente = error.code === 'PGRST202' || error.code === '42883'
      || /tts_mover_token/.test(String(error.message || ''));
    if (rpcAusente && ehMestre()) {
      return enfileirarComandoTts('mover_objeto', { guid, x, z });
    }
    if (rpcAusente) {
      throw new Error('o movimento por player ainda não foi ativado no banco. Avise o mestre.');
    }
    throw error;
  }

  async function spawnTokenTts() {
    const nome = document.getElementById('tts-token-nome')?.value.trim();
    const imagem = document.getElementById('tts-token-imagem')?.value.trim();
    const saida = document.getElementById('tts-comando-status');
    if (!nome) { if (saida) saida.textContent = 'Dê um nome ao token.'; return; }
    try {
      await enfileirarComandoTts('spawn_token', { nome, imagem: imagem || '', x: 0, z: 0, escala: 1 });
      if (saida) saida.textContent = `Token "${nome}" na fila — aparece no Tabletop em ~1s com a mesa ligada.`;
    } catch (e) {
      if (saida) saida.textContent = ' ' + e.message;
    }
  }

  async function carregarRolagensTts(idCapturado, sequenciaCapturada) {
    const sb = cliente(), id = idCapturado || campanhaId();
    const el = document.getElementById('tts-rolagens');
    if (!sb || !id || !el) return;
    const { data, error } = await sb.from('tts_rolagens')
      .select('nick,descricao,resultado,origem,criado_em')
      .eq('campanha_id', id).order('criado_em', { ascending: false }).limit(12);
    if (sequenciaCapturada !== undefined &&
        (sequenciaCapturada !== sequenciaAtualizacao || campanhaId() !== id)) return;
    if (error) {
      el.innerHTML = '<p class="texto-vazio">Não consegui carregar as rolagens compartilhadas agora.</p>' +
        '<button type="button" class="btn-secundario" onclick="window.carregarRolagensTts && window.carregarRolagensTts()">Tentar de novo</button>';
      return;
    }
    if (!data?.length) {
      el.innerHTML = '<p class="texto-vazio">Nenhuma rolagem compartilhada ainda.</p>';
      return;
    }
    el.innerHTML = data.map(r => {
      const hora = new Date(r.criado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const onde = r.origem === 'tabletop' ? 'Tabletop' : 'MaMuSBoaRD';
      return `<div class="tts-rolagem"><span> <strong>${esc(r.nick)}</strong> · ${esc(r.descricao)} <small>(${onde} · ${hora})</small></span><strong>${esc(r.resultado)}</strong></div>`;
    }).join('');
  }

  async function publicarRolagemTts(descricao, resultado) {
    const sb = cliente(), id = campanhaId();
    if (!sb || !id) return;
    const nick = document.getElementById('user-nick-display')?.innerText || 'Jogador';
    try {
      await sb.from('tts_rolagens').insert({
        campanha_id: id, nick, descricao: String(descricao || '').slice(0, 500),
        resultado: String(resultado || '').slice(0, 500), origem: 'mamusboard'
      });
      await sb.from('tts_comandos').insert({
        campanha_id: id, tipo: 'anunciar',
        dados: { texto: ` ${resultado}` }
      });
      carregarRolagensTts();
    } catch (e) { console.warn('[TTS] rolagem não compartilhada:', e); }
  }


  function canvasParaLocal(cx, cy) {
    const tr = transformacao;
    if (!tr) return null;
    if (tr.tipo === 'fundo') {
      return {
        lx: (cx - tr.W / 2 - visao.panX) / tr.escala,
        lz: (cy - tr.H / 2 - visao.panY) / tr.escala
      };
    }
    return {
      lx: tr.centroX + (cx - tr.W / 2 - visao.panX) / tr.escala,
      lz: tr.centroZ + (cy - tr.H / 2 - visao.panY) / tr.escala
    };
  }
  function localParaMundo(local) {
    const tr = transformacao;
    if (!tr || !local) return null;
    if (tr.tipo === 'fundo') {
      return {
        x: tr.cx + local.lx * tr.cos + local.lz * tr.sen,
        z: tr.cz - local.lx * tr.sen + local.lz * tr.cos
      };
    }
    return { x: local.lx, z: local.lz };
  }
  function canvasParaMundo(cx, cy) {
    return localParaMundo(canvasParaLocal(cx, cy));
  }
  function posicaoNoCanvas(evento) {
    const canvas = document.getElementById('tts-canvas');
    const rect = canvas.getBoundingClientRect();
    return {
      x: (evento.clientX - rect.left) * canvas.width / rect.width,
      y: (evento.clientY - rect.top) * canvas.height / rect.height
    };
  }
  function redesenhar() {
    if (ultimoEstado) desenhar(ultimoEstado.objetos || [], ultimoEstado.fundo || null);
  }
  function limitarPan() {
    const canvas = document.getElementById('tts-canvas');
    if (!canvas) return;
    // Limite acompanha o tamanho do tabuleiro na tela: com zoom alto,
    // um teto fixo quebrava a ancora do cursor e o mapa saltava.
    let maxX = canvas.width * 0.72, maxY = canvas.height * 0.72;
    const tr = transformacao;
    if (tr && tr.grade && tr.escalaBase) {
      const escala = tr.escalaBase * visao.zoom;
      const largPx = (tr.grade.maxX - tr.grade.minX) * escala;
      const altPx = (tr.grade.maxZ - tr.grade.minZ) * escala;
      maxX = Math.max(canvas.width * 0.25, (largPx - canvas.width) / 2 + canvas.width * 0.18);
      maxY = Math.max(canvas.height * 0.25, (altPx - canvas.height) / 2 + canvas.height * 0.18);
    }
    visao.panX = Math.max(-maxX, Math.min(maxX, visao.panX));
    visao.panY = Math.max(-maxY, Math.min(maxY, visao.panY));
  }
  function cancelarZoomRoda() {
    if (animacaoZoom) cancelAnimationFrame(animacaoZoom);
    animacaoZoom = null; zoomAlvoRoda = null; ancoraRoda = null;
  }
  function definirZoom(novoZoom, centro, localAncora) {
    const canvas = document.getElementById('tts-canvas');
    if (!canvas || !transformacao || !localAncora) return;
    visao.zoom = Math.max(0.65, Math.min(4, novoZoom));
    const escala = transformacao.escalaBase * visao.zoom;
    if (transformacao.tipo === 'fundo') {
      visao.panX = centro.x - canvas.width / 2 - localAncora.lx * escala;
      visao.panY = centro.y - canvas.height / 2 - localAncora.lz * escala;
    } else {
      visao.panX = centro.x - canvas.width / 2 - (localAncora.lx - transformacao.centroX) * escala;
      visao.panY = centro.y - canvas.height / 2 - (localAncora.lz - transformacao.centroZ) * escala;
    }
    limitarPan();
    salvarVisao();
  }
  // Roda do mouse: normaliza deltaMode (Firefox manda linhas, Chrome
  // pixels, trackpad valores pequenos) e suaviza em poucos frames,
  // sem acumular fila: cada evento so move o alvo e a ancora.
  function zoomPelaRoda(evento) {
    const canvas = document.getElementById('tts-canvas');
    if (!canvas || !transformacao) return;
    if (transformacao.W !== canvas.width || transformacao.H !== canvas.height) redesenhar();
    let delta = Number(evento.deltaY) || 0;
    if (evento.deltaMode === 1) delta *= 33; // linhas -> pixels
    else if (evento.deltaMode === 2) delta *= (canvas.clientHeight || 600); // paginas
    delta = Math.max(-140, Math.min(140, delta));
    if (!delta) return;
    const centro = posicaoNoCanvas(evento);
    const local = canvasParaLocal(centro.x, centro.y);
    if (!local) return;
    ancoraRoda = { centro, local };
    const base = zoomAlvoRoda ?? visao.zoom;
    zoomAlvoRoda = Math.max(0.65, Math.min(4, base * Math.exp(-delta * 0.0012)));
    if (animacaoZoom) return;
    const passo = () => {
      animacaoZoom = null;
      if (zoomAlvoRoda == null || !ancoraRoda) return;
      const diferenca = Math.log(zoomAlvoRoda / visao.zoom);
      if (Math.abs(diferenca) < 0.002) {
        definirZoom(zoomAlvoRoda, ancoraRoda.centro, ancoraRoda.local);
        zoomAlvoRoda = null; ancoraRoda = null;
      } else {
        definirZoom(visao.zoom * Math.exp(diferenca * 0.38), ancoraRoda.centro, ancoraRoda.local);
        animacaoZoom = requestAnimationFrame(passo);
      }
      redesenhar();
      atualizarBarraFerramentas();
    };
    animacaoZoom = requestAnimationFrame(passo);
  }
  function aplicarZoom(fator, centroCanvas) {
    cancelarZoomRoda();
    const canvas = document.getElementById('tts-canvas');
    if (!canvas || !transformacao) return;
    const centro = centroCanvas || { x: canvas.width / 2, y: canvas.height / 2 };
    const antes = canvasParaLocal(centro.x, centro.y);
    const novoZoom = Math.max(0.65, Math.min(4, visao.zoom * fator));
    if (!antes || novoZoom === visao.zoom) return;
    visao.zoom = novoZoom;
    const escala = transformacao.escalaBase * visao.zoom;
    if (transformacao.tipo === 'fundo') {
      visao.panX = centro.x - canvas.width / 2 - antes.lx * escala;
      visao.panY = centro.y - canvas.height / 2 - antes.lz * escala;
    } else {
      visao.panX = centro.x - canvas.width / 2 - (antes.lx - transformacao.centroX) * escala;
      visao.panY = centro.y - canvas.height / 2 - (antes.lz - transformacao.centroZ) * escala;
    }
    limitarPan();
    salvarVisao();
    redesenhar();
    atualizarBarraFerramentas();
  }
  function centralizarVisao() {
    cancelarZoomRoda();
    visao.zoom = 1; visao.panX = 0; visao.panY = 0;
    salvarVisao();
    redesenhar();
    atualizarBarraFerramentas();
  }
  function definirFerramenta(nova) {
    ferramenta = ferramenta === nova ? 'token' : nova;
    atualizarBarraFerramentas();
    redesenhar();
  }
  function definirModoRegua(modo) {
    modoRegua = modo;
    if (ferramenta !== 'regua') ferramenta = 'regua';
    if (regua) regua.modo = modo;
    atualizarBarraFerramentas();
    redesenhar();
  }
  function atualizarBarraFerramentas() {
    document.querySelectorAll('[data-tts-ferramenta]').forEach(botao => {
      const ativa = botao.dataset.ttsFerramenta === ferramenta;
      botao.classList.toggle('ativo', ativa);
      botao.setAttribute('aria-pressed', ativa ? 'true' : 'false');
    });
    const rotuloZoom = document.getElementById('tts-zoom-rotulo');
    if (rotuloZoom) rotuloZoom.textContent = `${Math.round(visao.zoom * 100)}%`;
    const canvas = document.getElementById('tts-canvas');
    if (canvas) {
      canvas.style.cursor = ferramenta === 'mover' || espacoPressionado ? 'grab'
        : ferramenta === 'ping' || ferramenta === 'regua' ? 'crosshair' : '';
    }
    document.querySelectorAll('[data-tts-modo-regua]').forEach(botao => {
      const ativa = ferramenta === 'regua' && botao.dataset.ttsModoRegua === modoRegua;
      botao.classList.toggle('ativo', ativa);
      botao.setAttribute('aria-pressed', ativa ? 'true' : 'false');
    });
    const barraModos = document.getElementById('tts-regua-modos');
    if (barraModos) barraModos.style.display = ferramenta === 'regua' ? 'flex' : 'none';
    const dica = document.getElementById('tts-ferramentas-dica');
    if (dica) {
      dica.textContent = ferramenta === 'ping'
        ? 'Ping: clique/toque no mapa para marcar para toda a campanha.'
        : ferramenta === 'regua'
          ? 'Régua/área: arraste no mapa. 1 casa = 1,5 m. Modos: 1 linha, 2 círculo, 3 cone, 4 linha de área. Círculo/cone/linha de área aparecem também no Tabletop. Shift encaixa no centro da casa; Esc limpa.'
          : ferramenta === 'mover'
              ? 'Mover mapa: arraste para deslocar a visão. Pinça ou roda do mouse dá zoom.'
              : 'Zoom: roda do mouse ou pinça. Alt+clique pinga. Arraste o fundo para mover a visão.';
    }
  }
  function montarBarraFerramentas() {
    const wrap = document.getElementById('tts-mapa-wrap');
    if (!wrap || document.getElementById('tts-ferramentas')) return;
    const barra = document.createElement('div');
    barra.id = 'tts-ferramentas';
    barra.className = 'tts-ferramentas';
    barra.setAttribute('role', 'toolbar');
    barra.setAttribute('aria-label', 'Ferramentas do mapa ao vivo');
    barra.setAttribute('data-requer-campanha','');
    barra.innerHTML =
      '<button type="button" data-tts-ferramenta="mover" aria-pressed="false" title="Mover mapa (H)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3M21 12l-3-3m3 3-3 3"/></svg><span>Mover</span></button>' +
      '<button type="button" data-tts-ferramenta="ping" aria-pressed="false" title="Ping para a campanha (P)"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/></svg><span>Ping</span></button>' +
      '<button type="button" data-tts-ferramenta="regua" aria-pressed="false" title="Régua (R)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17L17 3l4 4L7 21zM8 16l2 2M11 13l2 2M14 10l2 2"/></svg><span>Régua</span></button>' +
      '<span class="tts-ferramentas-separador" aria-hidden="true"></span>' +
      '<button type="button" data-tts-acao="zoom-menos" aria-label="Diminuir zoom" title="Diminuir zoom">−</button>' +
      '<span id="tts-zoom-rotulo" aria-live="polite">100%</span>' +
      '<button type="button" data-tts-acao="zoom-mais" aria-label="Aumentar zoom" title="Aumentar zoom">+</button>' +
      '<button type="button" data-tts-acao="centralizar" aria-label="Centralizar mapa" title="Centralizar (0)"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/></svg></button>';
    wrap.appendChild(barra);
    const modos = document.createElement('div');
    modos.id = 'tts-regua-modos';
    modos.className = 'tts-regua-modos';
    modos.setAttribute('role', 'toolbar');
    modos.setAttribute('aria-label', 'Modos da régua e área de efeito');
    modos.setAttribute('data-requer-campanha','');
    modos.style.display = 'none';
    modos.innerHTML =
      '<button type="button" data-tts-modo-regua="linha" aria-pressed="true" title="Linha de distância (1)"><span>Linha</span></button>' +
      '<button type="button" data-tts-modo-regua="circulo" aria-pressed="false" title="Círculo (2)">◎<span>Círculo</span></button>' +
      '<button type="button" data-tts-modo-regua="cone" aria-pressed="false" title="Cone (3)">◢<span>Cone</span></button>' +
      '<button type="button" data-tts-modo-regua="faixa" aria-pressed="false" title="Linha de área, 1 casa de largura (4)">▬<span>Área</span></button>' +
      '<button type="button" data-tts-acao="limpar-area" title="Limpar área do site e do Tabletop (Esc)">✕<span>Limpar</span></button>';
    wrap.appendChild(modos);
    modos.addEventListener('click', evento => {
      const botaoModo = evento.target.closest('[data-tts-modo-regua]');
      if (botaoModo) { definirModoRegua(botaoModo.dataset.ttsModoRegua); return; }
      if (evento.target.closest('[data-tts-acao="limpar-area"]')) limparAreaCompartilhada();
    });
    const dica = document.createElement('p');
    dica.id = 'tts-ferramentas-dica';
    dica.className = 'tts-ferramentas-dica';
    wrap.insertAdjacentElement('afterend', dica);
    const statusDaArea = document.createElement('p');
    statusDaArea.id = 'tts-area-status';
    statusDaArea.className = 'tts-area-status';
    statusDaArea.setAttribute('aria-live', 'polite');
    wrap.appendChild(statusDaArea);
    barra.addEventListener('click', evento => {
      const botaoFerramenta = evento.target.closest('[data-tts-ferramenta]');
      if (botaoFerramenta) { definirFerramenta(botaoFerramenta.dataset.ttsFerramenta); return; }
      const acao = evento.target.closest('[data-tts-acao]')?.dataset.ttsAcao;
      if (acao === 'zoom-mais') aplicarZoom(1.25);
      else if (acao === 'zoom-menos') aplicarZoom(0.8);
      else if (acao === 'centralizar') centralizarVisao();
    });
    atualizarBarraFerramentas();
  }
  function enviarPing(local) {
    const id = campanhaId();
    if (!id || !local) return;
    const agora = Date.now();
    if (agora - ultimoPingEnviado < 650) return;
    ultimoPingEnviado = agora;
    const nick = document.getElementById('user-nick-display')?.innerText?.trim() || 'Jogador';
    const dados = {
      campanha_id: id, lx: local.lx, lz: local.lz,
      nick: nick.slice(0, 24), cor: corDoNick(nick), quando: agora
    };
    adicionarPing(dados);
    try { global.MAMUS_REALTIME?.send?.('tts_ping', dados); } catch (e) {}
    // Mesmo ping no Tabletop: comando ping_mesa pela RPC que valida
    // membro no banco. Coordenada do mundo sai da local pelo fundo/
    // rotacao atuais, entao zoom/pan de cada um nao muda o ponto.
    const mundo = localParaMundo(local);
    const sb = cliente();
    const status = document.getElementById('tts-area-status');
    if (!sb || !mundo) {
      if (status) status.textContent = 'Ping não foi ao Tabletop: mesa ainda não carregou.';
      return;
    }
    if (status) status.textContent = 'Enviando ping ao Tabletop…';
    sb.rpc('tts_ping_tabletop', {
      p_campanha: id, p_x: mundo.x, p_z: mundo.z,
      p_lx: local.lx, p_lz: local.lz,
      p_nick: dados.nick, p_cor: dados.cor
    }).then(({ error }) => {
      if (error) {
        console.warn('[TTS] ping nao foi ao Tabletop:', error.message);
        if (status) status.textContent = 'Ping não foi ao Tabletop: ' + error.message;
      } else if (status) {
        status.textContent = 'Ping enviado, aguardando Tabletop…';
      }
    }).catch(e => {
      console.warn('[TTS] ping nao foi ao Tabletop:', e);
      if (status) status.textContent = 'Ping não foi ao Tabletop: ' + (e?.message || e);
    });
  }
  function pontoRegua(local, evento) {
    if (!local) return null;
    if (!evento?.shiftKey) return local;
    return { lx: Math.floor(local.lx) + 0.5, lz: Math.floor(local.lz) + 0.5 };
  }
  function ligarArrasto() {
    montarBarraFerramentas();
    const canvas = document.getElementById('tts-canvas');
    if (!canvas || canvas.dataset.arrastoLigado) return;
    canvas.dataset.arrastoLigado = '1';
    canvas.style.touchAction = 'none';
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Mesa do Tabletop ao vivo. Use as ferramentas para mover, pingar e medir; roda do mouse ou pinça dá zoom.');

    canvas.addEventListener('wheel', evento => {
      evento.preventDefault();
      zoomPelaRoda(evento);
    }, { passive: false });

    canvas.addEventListener('keydown', evento => {
      if (evento.key === 'Escape') {
        ferramenta = 'token'; atualizarBarraFerramentas(); limparAreaCompartilhada();
      } else if (evento.key === '1') definirModoRegua('linha');
      else if (evento.key === '2') definirModoRegua('circulo');
      else if (evento.key === '3') definirModoRegua('cone');
      else if (evento.key === '4') definirModoRegua('faixa'); else if (evento.key === ' ' && !evento.repeat) {
        espacoPressionado = true; atualizarBarraFerramentas(); evento.preventDefault();
      } else if (/^[hH]$/.test(evento.key)) definirFerramenta('mover');
      else if (/^[pP]$/.test(evento.key)) definirFerramenta('ping');
      else if (/^[rR]$/.test(evento.key)) definirFerramenta('regua');
      else if (evento.key === '+' || evento.key === '=') aplicarZoom(1.25);
      else if (evento.key === '-') aplicarZoom(0.8);
      else if (evento.key === '0') centralizarVisao();
    });
    canvas.addEventListener('keyup', evento => {
      if (evento.key === ' ') { espacoPressionado = false; atualizarBarraFerramentas(); }
    });

    canvas.addEventListener('pointerdown', evento => {
      canvas.focus({ preventScroll: true });
      const p = posicaoNoCanvas(evento);
      ponteiros.set(evento.pointerId, p);
      canvas.setPointerCapture(evento.pointerId);
      if (ponteiros.size === 2) {
        cancelarZoomRoda();
        const [a, b] = [...ponteiros.values()];
        gestoMapa = {
          tipo: 'pinca',
          distancia: Math.hypot(a.x - b.x, a.y - b.y),
          centro: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          zoom: visao.zoom, panX: visao.panX, panY: visao.panY
        };
        arrasto = null;
        evento.preventDefault();
        return;
      }
      const local = canvasParaLocal(p.x, p.y);
      if (ferramenta === 'ping' || evento.altKey) {
        enviarPing(local);
        evento.preventDefault();
        return;
      }
      if (ferramenta === 'regua') {
        const inicio = pontoRegua(local, evento);
        regua = { modo: modoRegua, inicio, fim: inicio, fixada: false };
        gestoMapa = { tipo: 'regua', pointerId: evento.pointerId };
        redesenhar();
        evento.preventDefault();
        return;
      }
      const querMoverMapa = ferramenta === 'mover' || espacoPressionado || evento.button === 1;
      // Canvas interno (900px) costuma ser exibido bem menor, sobretudo
      // no celular: raio/limiar em px do canvas viram alvo minusculo na
      // tela. Converte o alvo minimo de ~24px de tela para px do canvas.
      const rectCanvas = canvas.getBoundingClientRect();
      const escalaTela = rectCanvas.width > 0 ? canvas.width / rectCanvas.width : 1;
      const limiarArrasto = Math.max(4, 6 * escalaTela);
      if (!querMoverMapa) {
        const alvo = tokensDesenhados
          .filter(t => t.guid)
          .map(t => ({ t, distancia: Math.hypot(p.x - t.x, p.y - t.y) }))
          .filter(({ t, distancia }) => distancia <= Math.max(t.raio + 8, 24 * escalaTela))
          .sort((a, b) => a.distancia - b.distancia)[0]?.t;
        if (alvo) {
          arrasto = { guid: alvo.guid, nome: alvo.nome, moveu: false, inicio: p, limiar: limiarArrasto };
          // Seleciona ja no apertar: clique com tremida de 1-2px nao pode
          // virar "arrasto" e perder a selecao no soltar.
          if (ehMestre()) selecionarTokenTts(alvo.guid, alvo.nome);
          canvas.style.cursor = 'grabbing';
          redesenhar();
          evento.preventDefault();
          return;
        }
      }
      gestoMapa = { tipo: 'pan', pointerId: evento.pointerId, inicio: p, panX: visao.panX, panY: visao.panY,
        limiar: limiarArrasto, moveuPan: false, podeLimparSelecao: evento.button === 0 };
      canvas.style.cursor = 'grabbing';
      evento.preventDefault();
    });

    canvas.addEventListener('pointermove', evento => {
      const p = posicaoNoCanvas(evento);
      if (ponteiros.has(evento.pointerId)) ponteiros.set(evento.pointerId, p);
      if (gestoMapa?.tipo === 'pinca' && ponteiros.size >= 2) {
        const [a, b] = [...ponteiros.values()];
        const distancia = Math.hypot(a.x - b.x, a.y - b.y);
        const centro = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        visao.zoom = gestoMapa.zoom;
        visao.panX = gestoMapa.panX + centro.x - gestoMapa.centro.x;
        visao.panY = gestoMapa.panY + centro.y - gestoMapa.centro.y;
        redesenhar();
        if (gestoMapa.distancia > 0) aplicarZoom(distancia / gestoMapa.distancia, centro);
        evento.preventDefault();
        return;
      }
      if (gestoMapa?.tipo === 'regua' && gestoMapa.pointerId === evento.pointerId) {
        regua.fim = pontoRegua(canvasParaLocal(p.x, p.y), evento);
        redesenhar();
        evento.preventDefault();
        return;
      }
      if (gestoMapa?.tipo === 'pan' && gestoMapa.pointerId === evento.pointerId) {
        if (Math.hypot(p.x - gestoMapa.inicio.x, p.y - gestoMapa.inicio.y) >= (gestoMapa.limiar || 6)) gestoMapa.moveuPan = true;
        visao.panX = gestoMapa.panX + p.x - gestoMapa.inicio.x;
        visao.panY = gestoMapa.panY + p.y - gestoMapa.inicio.y;
        limitarPan();
        salvarVisao();
        redesenhar();
        evento.preventDefault();
        return;
      }
      if (!arrasto) return;
      // Tremida de clique nao e arrasto: so move depois do limiar.
      if (!arrasto.moveu && arrasto.inicio
          && Math.hypot(p.x - arrasto.inicio.x, p.y - arrasto.inicio.y) < (arrasto.limiar || 6)) return;
      const mundo = canvasParaMundo(p.x, p.y);
      if (!mundo) return;
      arrasto.moveu = true;
      posicoesPendentes.set(arrasto.guid, { x: mundo.x, z: mundo.z, expira: Date.now() + 12000 });
      redesenhar();
    });

    const soltar = async evento => {
      ponteiros.delete(evento.pointerId);
      if (gestoMapa?.tipo === 'pinca') {
        if (ponteiros.size < 2) gestoMapa = null;
        atualizarBarraFerramentas();
        return;
      }
      if (gestoMapa && gestoMapa.pointerId === evento.pointerId) {
        if (gestoMapa.tipo === 'pan' && gestoMapa.podeLimparSelecao && evento.type === 'pointerup') {
          // Clique intencional no fundo limpa; arrastar o fundo (pan), nao.
          const p = posicaoNoCanvas(evento);
          if (!gestoMapa.moveuPan && Math.hypot(p.x - gestoMapa.inicio.x, p.y - gestoMapa.inicio.y) < (gestoMapa.limiar || 6)) {
            limparSelecaoTokenTts();
          }
        }
        if (gestoMapa.tipo === 'regua' && regua) {
          regua.fixada = true;
          if (regua.modo !== 'linha'
            && Math.hypot(regua.fim.lx - regua.inicio.lx, regua.fim.lz - regua.inicio.lz) >= 0.1) {
            enviarAreaParaTabletop(regua);
          }
        }
        gestoMapa = null;
        atualizarBarraFerramentas();
        redesenhar();
        return;
      }
      if (!arrasto) return;
      const { guid, nome, moveu } = arrasto;
      arrasto = null;
      atualizarBarraFerramentas();
      if (!moveu) {
        if (ehMestre()) selecionarTokenTts(guid, nome);
        redesenhar();
        return;
      }
      // Captura antes de redesenhar: se o destino ficou perto da posicao
      // que o Tabletop ja tem, o desenho considera que chegou e apaga a
      // pendencia; sem isto o soltar quebrava lendo pend.x.
      const pend = posicoesPendentes.get(guid);
      redesenhar();
      if (!pend) return;
      const status = document.getElementById('tts-movimento-status')
        || document.getElementById('tts-comando-status')
        || document.getElementById('tts-status');
      try {
        await moverTokenTts(guid, pend.x, pend.z);
        if (status) status.textContent = `Movendo "${nome}" no Tabletop…`;
      } catch (e) {
        posicoesPendentes.delete(guid);
        redesenhar();
        if (status) status.textContent = 'Não consegui mover: ' + e.message;
      }
    };
    canvas.addEventListener('pointerup', soltar);
    canvas.addEventListener('pointercancel', soltar);
  }


  // ---- Trocar o mapa do centro da mesa (mestre) ----
  // Escolhe na galeria da campanha ativa. Se a proporcao da imagem for
  // diferente da do tabuleiro central, o site recorta o centro da
  // imagem na proporcao exata do tabuleiro antes de enviar: cobre o
  // centro inteiro, sem esticar nem deformar. Mapas 16:9 num centro
  // 16:9 vao inteiros. O Lua mantem posicao, rotacao e escala.
  function montarPainelMapaMesa() {
    const painel = document.getElementById('tts-painel-mestre');
    if (!painel || document.getElementById('tts-trocar-mapa')) return;
    const div = document.createElement('div');
    div.id = 'tts-trocar-mapa';
    div.className = 'tts-spawn';
    div.innerHTML =
      '<strong>Mapa da mesa:</strong>' +
      '<p class="texto-vazio">Troca a imagem do centro do Tabletop mantendo o tamanho que cobre o centro. Se a imagem tiver outro formato, recorto o centro dela sem deformar.</p>' +
      '<button type="button" class="btn-primario" onclick="abrirGaleriaMapaTts()">Trocar mapa da mesa</button>' +
      '<p id="tts-mapa-status" aria-live="polite"></p>';
    painel.appendChild(div);
  }
  function fecharGaleriaMapaTts() {
    document.getElementById('tts-galeria-mapa')?.remove();
    galeriaMapaEscolhida = null;
  }
  async function abrirGaleriaMapaTts() {
    const sb = cliente(), id = campanhaId();
    const status = document.getElementById('tts-mapa-status');
    if (!ehMestre()) { if (status) status.textContent = 'Só o mestre troca o mapa da mesa.'; return; }
    if (!sb || !id) { if (status) status.textContent = 'Selecione uma campanha primeiro.'; return; }
    fecharGaleriaMapaTts();
    const wrap = document.getElementById('tts-mapa-wrap');
    const modal = document.createElement('div');
    modal.id = 'tts-galeria-mapa';
    modal.className = 'tts-galeria-token';
    modal.innerHTML =
      '<div class="tts-galeria-token-caixa" role="dialog" aria-label="Trocar mapa da mesa">' +
      '<div class="tts-galeria-token-topo"><strong>Trocar mapa da mesa</strong>' +
      '<button type="button" class="btn-secundario" onclick="fecharGaleriaMapaTts()">✕ Voltar</button></div>' +
      '<p class="texto-vazio">Escolha o mapa. Ele cobre o centro do Tabletop no mesmo tamanho de agora, sem deformar.</p>' +
      '<div class="tts-galeria-token-pastas" role="tablist" aria-label="De onde vem o mapa">' +
      '<button type="button" class="btn-secundario ativo" data-mapa-aba="galeria" onclick="abaMapaTts(\'galeria\')">Galeria</button>' +
      '<button type="button" class="btn-secundario" data-mapa-aba="pc" onclick="abaMapaTts(\'pc\')"> Do meu PC</button>' +
      '<button type="button" class="btn-secundario" data-mapa-aba="url" onclick="abaMapaTts(\'url\')"> Por URL</button></div>' +
      '<div id="tts-mapa-aba-galeria">' +
      '<div id="tts-mapas-fixos-acao"></div>' +
      '<input id="tts-galeria-mapa-busca" type="search" placeholder="Procurar mapa pelo nome…" aria-label="Procurar mapa">' +
      '<div id="tts-galeria-mapa-pastas" class="tts-galeria-token-pastas"></div>' +
      '<div id="tts-galeria-mapa-grade" class="tts-galeria-mapa-grade"><p>Carregando galeria…</p></div></div>' +
      '<div id="tts-mapa-aba-pc" hidden>' +
      '<p class="texto-vazio">Escolha uma imagem do seu computador (PNG, JPG, WEBP ou GIF, até 12 MB). Ela fica guardada na galeria desta campanha, no álbum Mapas, e já entra na mesa.</p>' +
      '<input id="tts-mapa-pc-arquivo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange="previaMapaPcTts(this)">' +
      '<input id="tts-mapa-pc-nome" maxlength="80" placeholder="Nome do mapa (ex.: Mapa — Taverna)">' +
      '<div id="tts-mapa-pc-previa"></div></div>' +
      '<div id="tts-mapa-aba-url" hidden>' +
      '<p class="texto-vazio">Cole o link direto de uma imagem. Eu mostro a prévia antes; ao confirmar, guardo na galeria desta campanha, no álbum Mapas, e já uso na mesa.</p>' +
      '<input id="tts-mapa-url-link" type="url" maxlength="1000" placeholder="https://…/mapa.jpg" oninput="previaMapaUrlTts()">' +
      '<input id="tts-mapa-url-nome" maxlength="80" placeholder="Nome do mapa (ex.: Mapa — Dungeon)">' +
      '<div id="tts-mapa-url-previa"></div></div>' +
      '<div id="tts-galeria-mapa-confirmar"></div></div>';
    (document.fullscreenElement === wrap ? wrap : document.body).appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) fecharGaleriaMapaTts(); });
    const { data, error } = await sb.from('galeria_imagens').select('*')
      .eq('campanha_id', id).order('criado_em', { ascending: false }).limit(600);
    const grade = document.getElementById('tts-galeria-mapa-grade');
    if (!grade) return;
    if (error) { grade.innerHTML = '<p> Não consegui carregar a galeria desta campanha.</p>'; return; }
    galeriaMapaCache = data || [];
    await Promise.all(galeriaMapaCache.slice(0, 160).map(async img => { img._url = await urlImagemGaleria(img); }));
    galeriaMapaCache = galeriaMapaCache.filter(img => img._url);
    const acao = document.getElementById('tts-mapas-fixos-acao');
    const fixos = galeriaMapaCache.filter(i => i.pasta === 'Mapas fixos');
    if (acao && nomeCampanhaAtual() === 'Luvas & Dragões' && fixos.length < 8) {
      acao.innerHTML = '<button type="button" class="btn-primario" onclick="guardarMapasFixosLuvasTts()"> Guardar os 8 mapas fixos nesta galeria</button>' +
        '<p class="texto-vazio">Vila dos Caçadores e os 7 reinos, cada um com nome, no álbum Mapas fixos. Só nesta campanha, sem duplicar.</p>';
    }
    const pastas = ['Todas', ...new Set(galeriaMapaCache.map(i => i.pasta || 'Geral'))];
    const pastasEl = document.getElementById('tts-galeria-mapa-pastas');
    let pastaAtual = pastas.includes('Mapas fixos') ? 'Mapas fixos' : 'Todas';
    pastasEl.innerHTML = pastas.map(p =>
      '<button type="button" class="btn-secundario' + (p === pastaAtual ? ' ativo' : '') + '" data-pasta="' + esc(p) + '">' + esc(p) + '</button>').join('');
    const desenharGrade = () => {
      const busca = normalizarNome(document.getElementById('tts-galeria-mapa-busca')?.value || '');
      const lista = galeriaMapaCache.filter(img =>
        (pastaAtual === 'Todas' || (img.pasta || 'Geral') === pastaAtual) &&
        (!busca || normalizarNome(img.nome || '').includes(busca)));
      grade.innerHTML = lista.length ? lista.map(img =>
        '<button type="button" class="tts-galeria-mapa-item" data-imagem-id="' + esc(img.id) + '">' +
        '<img src="' + esc(img._url) + '" alt="" loading="lazy">' +
        '<small>' + esc(img.nome || 'Imagem da campanha') + '</small>' +
        '<small>' + esc(img.pasta || 'Geral') + (imagemGaleriaPrivada(img) ? ' ·  privada' : '') + '</small></button>').join('')
        : '<p>Nenhuma imagem aqui. Envie pela galeria desta campanha primeiro.</p>';
      grade.querySelectorAll('[data-imagem-id]').forEach(b => b.addEventListener('click', () => {
        const img = galeriaMapaCache.find(i => String(i.id) === b.dataset.imagemId);
        if (img) confirmarMapaGaleria(img);
      }));
    };
    pastasEl.querySelectorAll('[data-pasta]').forEach(b => b.addEventListener('click', () => {
      pastaAtual = b.dataset.pasta;
      pastasEl.querySelectorAll('button').forEach(x => x.classList.toggle('ativo', x === b));
      desenharGrade();
    }));
    document.getElementById('tts-galeria-mapa-busca')?.addEventListener('input', desenharGrade);
    desenharGrade();
  }
  function confirmarMapaGaleria(img) {
    galeriaMapaEscolhida = img;
    const box = document.getElementById('tts-galeria-mapa-confirmar');
    if (!box) return;
    box.innerHTML =
      '<div class="tts-galeria-mapa-previa"><img src="' + esc(img._url) + '" alt="">' +
      '<div><strong>' + esc(img.nome || 'Imagem da campanha') + '</strong>' +
      '<p>Vai cobrir o centro do Tabletop no mesmo tamanho de agora. Se o formato for diferente, recorto o centro da imagem sem deformar.</p>' +
      (imagemGaleriaPrivada(img) ? '<p> Imagem privada: uma cópia fica visível para quem vê a mesa nesta campanha. A original continua privada.</p>' : '') +
      '<button type="button" class="btn-primario" onclick="usarMapaGaleriaTts()"> Usar este mapa na mesa</button></div></div>';
    box.scrollIntoView({ block: 'nearest' });
  }
  function recorteCentralMapa(larguraImg, alturaImg, larguraMesa, alturaMesa) {
    const alvo = larguraMesa / alturaMesa;
    const atual = larguraImg / alturaImg;
    if (Math.abs(atual - alvo) / alvo < 0.01) {
      return { x: 0, y: 0, largura: larguraImg, altura: alturaImg, inteiro: true };
    }
    if (atual > alvo) {
      const largura = Math.round(alturaImg * alvo);
      return { x: Math.round((larguraImg - largura) / 2), y: 0, largura, altura: alturaImg, inteiro: false };
    }
    const altura = Math.round(larguraImg / alvo);
    return { x: 0, y: Math.round((alturaImg - altura) / 2), largura: larguraImg, altura, inteiro: false };
  }
  async function carregarImagemMapaParaRecorte(img) {
    const sb = cliente();
    // Imagem da galeria: baixa pelo storage autenticado. Isso evita o
    // fallback antigo por CORS, que mandava a imagem inteira e o
    // Tabletop esticava para cobrir um centro de outra proporcao.
    if (img.bucket && img.storage_path) {
      const { data, error } = await sb.storage.from(img.bucket).download(img.storage_path);
      if (!error && data) {
        const objetoUrl = URL.createObjectURL(data);
        try { return await carregarImagemMapa(objetoUrl, false); }
        finally { setTimeout(() => URL.revokeObjectURL(objetoUrl), 1000); }
      }
    }
    try {
      return await carregarImagemMapa(img._url, true);
    } catch (_) {
      throw new Error('Não consegui recortar esta imagem sem deformar. Baixe-a e use a aba Do meu PC, ou escolha uma imagem da galeria desta campanha.');
    }
  }
  async function prepararUrlMapaMesa(img) {
    const sb = cliente(), id = campanhaId();
    const fundo = ultimoEstado?.fundo;
    const idadeEstado = ultimoEstado?.atualizado_em
      ? Date.now() - new Date(ultimoEstado.atualizado_em).getTime() : Infinity;
    if (!(idadeEstado < 15000)) {
      throw new Error('Tabletop desconectado: não vou trocar usando o tamanho velho do centro, porque isso deforma o mapa. Gere um código novo, cole no Lua novo, dê Save & Play, aguarde ficar Ao vivo e tente de novo.');
    }
    const larguraMesa = Number(fundo?.largura), alturaMesa = Number(fundo?.altura);
    if (!(larguraMesa > 0) || !(alturaMesa > 0)) {
      throw new Error('A mesa ainda não sincronizou o tamanho do centro. Abra o Mapa ao vivo, aguarde ficar Ao vivo e tente trocar de novo.');
    }
    const imagemEl = await carregarImagemMapaParaRecorte(img);
    const recorte = recorteCentralMapa(
      imagemEl.naturalWidth, imagemEl.naturalHeight, larguraMesa, alturaMesa);
    const escala = Math.min(1, 2048 / Math.max(recorte.largura, recorte.altura));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(recorte.largura * escala));
    canvas.height = Math.max(1, Math.round(recorte.altura * escala));
    const proporcaoAlvo = larguraMesa / alturaMesa;
    const proporcaoCanvas = canvas.width / canvas.height;
    if (Math.abs(proporcaoCanvas - proporcaoAlvo) / proporcaoAlvo > 0.01) {
      throw new Error('Não consegui preparar o mapa na proporção do centro da mesa sem deformar.');
    }
    canvas.getContext('2d').drawImage(imagemEl,
      recorte.x, recorte.y, recorte.largura, recorte.altura,
      0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    if (!blob) throw new Error('Não consegui preparar a imagem do mapa.');
    const proporcao = proporcaoAlvo.toFixed(3).replace('.', '-');
    // URL nova a cada troca: nem site nem Tabletop reusam textura velha
    // esticada guardada em cache no mesmo caminho.
    const caminho = `${id}/tts-mapa-${img.id}-${proporcao}-${Date.now()}.jpg`;
    const { error } = await sb.storage.from('galeria')
      .upload(caminho, blob, { cacheControl: '3600', upsert: false, contentType: 'image/jpeg' });
    if (error) throw error;
    return sb.storage.from('galeria').getPublicUrl(caminho).data.publicUrl;
  }
  function mensagemErroMapa(e) {
    console.error('[MaMuSBoaRD] trocar mapa:', e);
    const m = String(e?.message || e || '');
    if (/row-level security|violates row-level/i.test(m)) {
      return 'O banco recusou por permissão nesta campanha. Confira se você está como mestre dela e tente de novo; se continuar, me avise.';
    }
    if (/So o mestre desta campanha/i.test(m)) return 'Só o mestre desta campanha troca o mapa da mesa.';
    if (/nao esta na galeria desta campanha/i.test(m)) return 'Esta imagem não está na galeria desta campanha.';
    return m || 'Não consegui trocar o mapa. Tente de novo.';
  }
  async function usarMapaGaleriaTts() {
    const sb = cliente(), id = campanhaId();
    const img = galeriaMapaEscolhida;
    const status = document.getElementById('tts-mapa-status');
    if (!ehMestre() || !img || !sb || !id) return;
    try {
      if (status) status.textContent = 'Preparando o mapa no tamanho do centro da mesa…';
      const url = await prepararUrlMapaMesa(img);
      const { data: comandoId, error } = await sb.rpc('tts_trocar_mapa', {
        p_campanha: id, p_imagem_id: img.id, p_url: url,
        p_nome: img.nome || 'Mapa da mesa'
      });
      if (error) throw error;
      fecharGaleriaMapaTts();
      if (status) status.textContent = ` “${img.nome || 'Mapa'}” enviado, aguardando o Tabletop trocar o centro da mesa…`;
      vigiarTrocaMapa(comandoId, img.nome || 'Mapa', url);
    } catch (e) {
      const box = document.getElementById('tts-galeria-mapa-confirmar');
      if (box) box.insertAdjacentHTML('beforeend', '<p> ' + esc(mensagemErroMapa(e)) + '</p>');
      if (status) status.textContent = ' ' + mensagemErroMapa(e);
    }
  }
  function vigiarTrocaMapa(comandoId, nome, url) {
    const sb = cliente(), id = campanhaId();
    const status = document.getElementById('tts-mapa-status');
    if (vigiaTrocaMapa) clearInterval(vigiaTrocaMapa);
    let tentativas = 0;
    vigiaTrocaMapa = setInterval(async () => {
      tentativas++;
      const { data, error } = await sb.from('tts_comandos')
        .select('status,resultado').eq('id', comandoId).eq('campanha_id', id).single();
      if (!error && data?.status === 'executado') {
        clearInterval(vigiaTrocaMapa); vigiaTrocaMapa = null;
        if (ultimoEstado?.fundo) { ultimoEstado.fundo.url = url; redesenhar(); }
        if (status) status.textContent = `Mapa trocado no Tabletop: “${nome}”, cobrindo o centro no mesmo tamanho.`;
        atualizarMesaAoVivo(true);
      } else if (!error && data?.status === 'erro') {
        clearInterval(vigiaTrocaMapa); vigiaTrocaMapa = null;
        if (status) status.textContent = 'O Tabletop não trocou o mapa: ' + (data.resultado || 'erro desconhecido');
      } else if (tentativas >= 20) {
        clearInterval(vigiaTrocaMapa); vigiaTrocaMapa = null;
        if (status) status.textContent = 'Mapa enviado, mas o Tabletop ainda não confirmou. Confira se a mesa está ligada com o Lua novo; o site atualiza sozinho quando ele trocar.';
      }
    }, 1000);
  }
  async function guardarMapasFixosLuvasTts() {
    const sb = cliente(), id = campanhaId();
    const acao = document.getElementById('tts-mapas-fixos-acao');
    if (!ehMestre() || !sb || !id || nomeCampanhaAtual() !== 'Luvas & Dragões') return;
    try {
      if (acao) acao.innerHTML = '<p> Carregando os 8 mapas fixos…</p>';
      if (!global.MAMUS_MAPAS_FIXOS_LUVAS || global.MAMUS_MAPAS_FIXOS_LUVAS.length < 8) {
        global.MAMUS_MAPAS_FIXOS_LUVAS = [];
        for (let parte = 1; parte <= 4; parte++) {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = `js/tts/mapas-fixos-luvas-${parte}.js?v=mapas-fixos-v1`;
            script.onload = resolve;
            script.onerror = () => reject(new Error('Não consegui carregar os mapas fixos.'));
            document.head.appendChild(script);
          });
        }
      }
      const { data: userData } = await sb.auth.getUser();
      const uid = userData?.user?.id;
      if (!uid) throw new Error('Faça login de novo para guardar os mapas.');
      const { data: existentes, error: erroExistentes } = await sb.from('galeria_imagens')
        .select('id,nome,chave_importacao').eq('campanha_id', id).eq('pasta', 'Mapas fixos');
      if (erroExistentes) throw erroExistentes;
      const chaves = new Set((existentes || []).map(i => i.chave_importacao));
      const nomes = new Set((existentes || []).map(i => normalizarNome(i.nome)));
      let guardados = 0, jaEstavam = 0;
      for (const mapa of global.MAMUS_MAPAS_FIXOS_LUVAS) {
        if (chaves.has(mapa.chave) || nomes.has(normalizarNome(mapa.nome))) { jaEstavam++; continue; }
        if (acao) acao.innerHTML = `<p> Guardando ${esc(mapa.nome)}…</p>`;
        const binario = atob(mapa.base64);
        const bytes = new Uint8Array(binario.length);
        for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
        const blob = new Blob([bytes], { type: 'image/jpeg' });
        const caminho = `${id}/Mapas fixos/${mapa.chave.replace('mapa-fixo:', '')}.jpg`;
        const { error: erroUp } = await sb.storage.from('galeria')
          .upload(caminho, blob, { cacheControl: '3600', upsert: true, contentType: 'image/jpeg' });
        if (erroUp) throw erroUp;
        const url = sb.storage.from('galeria').getPublicUrl(caminho).data.publicUrl;
        const { error: erroIns } = await sb.from('galeria_imagens').insert({
          campanha_id: id, nome: mapa.nome, pasta: 'Mapas fixos', categoria: 'Mapas fixos',
          publico: true, url, storage_path: caminho, bucket: 'galeria',
          criado_por: uid, dono_id: uid, chave_importacao: mapa.chave,
          tamanho_bytes: mapa.tamanho, mime: 'image/jpeg'
        });
        if (erroIns) throw erroIns;
        guardados++;
      }
      if (acao) acao.innerHTML = `<p> Mapas fixos na galeria de Luvas &amp; Dragões: ${guardados} guardado(s) agora, ${jaEstavam} já estava(m). Álbum <strong>Mapas fixos</strong>.</p>`;
      await abrirGaleriaMapaTts();
    } catch (e) {
      if (acao) acao.innerHTML = '<p> ' + esc(mensagemErroMapa(e)) + '</p>';
    }
  }

  // ---- Mapa do PC ou por URL: guarda na galeria e já usa ----
  let mapaPcArquivo = null; let mapaUrlAtual = null; let mapaUrlTimer = null;
  function abaMapaTts(aba) {
    ['galeria', 'pc', 'url'].forEach(a => {
      const sec = document.getElementById('tts-mapa-aba-' + a);
      if (sec) sec.hidden = a !== aba;
    });
    document.querySelectorAll('[data-mapa-aba]').forEach(b =>
      b.classList.toggle('ativo', b.dataset.mapaAba === aba));
    const box = document.getElementById('tts-galeria-mapa-confirmar');
    if (box) box.innerHTML = '';
  }
  async function hashMapaTexto(texto) {
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    } catch (_) {
      let h = 0; for (const c of texto) h = ((h << 5) - h + c.charCodeAt(0)) | 0;
      return 'h' + Math.abs(h);
    }
  }
  function carregarImagemMapa(src, cors) {
    return new Promise((resolve, reject) => {
      const el = new Image();
      if (cors) el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('imagem não carregou'));
      el.src = src;
    });
  }
  async function comprimirMapaParaJpeg(imagemEl) {
    const escala = Math.min(1, 2048 / Math.max(imagemEl.naturalWidth, imagemEl.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(imagemEl.naturalWidth * escala));
    canvas.height = Math.max(1, Math.round(imagemEl.naturalHeight * escala));
    canvas.getContext('2d').drawImage(imagemEl, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.88));
    if (!blob) throw new Error('Não consegui preparar esta imagem.');
    return blob;
  }
  async function guardarMapaNaGaleria({ nome, chave, blob, urlExterna }) {
    const sb = cliente(), id = campanhaId();
    const { data: existentes, error: erroBusca } = await sb.from('galeria_imagens')
      .select('*').eq('campanha_id', id).eq('chave_importacao', chave).limit(1);
    if (erroBusca) throw erroBusca;
    if (existentes?.length) {
      const img = existentes[0];
      img._url = await urlImagemGaleria(img);
      return { img, jaEstava: true };
    }
    const { data: userData } = await sb.auth.getUser();
    const uid = userData?.user?.id;
    if (!uid) throw new Error('Faça login de novo para guardar o mapa.');
    let url = urlExterna || null, caminho = null;
    if (blob) {
      caminho = `${id}/Mapas/${chave.replace(/[^a-z0-9-]/gi, '-')}.jpg`;
      const { error: erroUp } = await sb.storage.from('galeria')
        .upload(caminho, blob, { cacheControl: '3600', upsert: true, contentType: 'image/jpeg' });
      if (erroUp) throw erroUp;
      url = sb.storage.from('galeria').getPublicUrl(caminho).data.publicUrl;
    }
    const { data: inserida, error: erroIns } = await sb.from('galeria_imagens').insert({
      campanha_id: id, nome, pasta: 'Mapas', categoria: 'Mapas',
      publico: true, url, storage_path: caminho, bucket: caminho ? 'galeria' : null,
      criado_por: uid, dono_id: uid, chave_importacao: chave,
      tamanho_bytes: blob ? blob.size : null, mime: blob ? 'image/jpeg' : null
    }).select('*').single();
    if (erroIns) throw erroIns;
    inserida._url = url;
    return { img: inserida, jaEstava: false };
  }
  async function guardarEUsarMapa(guardar, statusEl) {
    if (!ehMestre()) throw new Error('Só o mestre troca o mapa da mesa.');
    if (statusEl) statusEl.innerHTML = '<p> Guardando na galeria desta campanha…</p>';
    const { img, jaEstava } = await guardar();
    galeriaMapaEscolhida = img;
    if (statusEl) statusEl.innerHTML = '<p>' + (jaEstava
      ? 'Este mapa já estava na galeria, sem duplicar. Usando na mesa…'
      : 'Guardado no álbum Mapas. Usando na mesa…') + '</p>';
    await usarMapaGaleriaTts();
  }
  function previaMapaPcTts(input) {
    const box = document.getElementById('tts-mapa-pc-previa');
    const arquivo = input.files?.[0];
    mapaPcArquivo = null;
    if (!box || !arquivo) return;
    const tipos = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!tipos.includes(arquivo.type)) {
      box.innerHTML = '<p> Este arquivo não é imagem PNG, JPG, WEBP ou GIF.</p>'; return;
    }
    if (arquivo.size > 12 * 1024 * 1024) {
      box.innerHTML = '<p> Imagem maior que 12 MB. Escolha uma menor.</p>'; return;
    }
    mapaPcArquivo = arquivo;
    const nomeEl = document.getElementById('tts-mapa-pc-nome');
    if (nomeEl && !nomeEl.value) {
      nomeEl.value = 'Mapa — ' + arquivo.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    }
    const url = URL.createObjectURL(arquivo);
    box.innerHTML = '<div class="tts-galeria-mapa-previa"><img src="' + esc(url) + '" alt="">' +
      '<div><p>Vai para o álbum Mapas desta campanha e cobre o centro da mesa sem deformar.' +
      (arquivo.type === 'image/gif' ? 'GIF entra como imagem parada.' : '') + '</p>' +
      '<button type="button" class="btn-primario" onclick="usarMapaPcTts()"> Guardar e usar este mapa</button>' +
      '<div id="tts-mapa-pc-status"></div></div></div>';
  }
  async function usarMapaPcTts() {
    const box = document.getElementById('tts-mapa-pc-status');
    try {
      if (!mapaPcArquivo) throw new Error('Escolha uma imagem do PC primeiro.');
      const nome = (document.getElementById('tts-mapa-pc-nome')?.value || '').trim() || 'Mapa do PC';
      const arquivo = mapaPcArquivo;
      await guardarEUsarMapa(async () => {
        const chave = 'mapa-pc:' + await hashMapaTexto(
          arquivo.name + ':' + arquivo.size + ':' + arquivo.lastModified);
        const el = await carregarImagemMapa(URL.createObjectURL(arquivo), false);
        const blob = await comprimirMapaParaJpeg(el);
        return guardarMapaNaGaleria({ nome, chave, blob });
      }, box);
    } catch (e) {
      if (box) box.innerHTML = '<p> ' + esc(mensagemErroMapa(e)) + '</p>';
    }
  }
  function previaMapaUrlTts() {
    clearTimeout(mapaUrlTimer);
    mapaUrlTimer = setTimeout(async () => {
      const box = document.getElementById('tts-mapa-url-previa');
      const link = (document.getElementById('tts-mapa-url-link')?.value || '').trim();
      mapaUrlAtual = null;
      if (!box) return;
      if (!link) { box.innerHTML = ''; return; }
      let url;
      try { url = new URL(link); } catch (_) {
        box.innerHTML = '<p> Este link não parece um endereço válido.</p>'; return;
      }
      if (!/^https?:$/.test(url.protocol)) {
        box.innerHTML = '<p> Só aceito link http ou https de imagem.</p>'; return;
      }
      box.innerHTML = '<p> Conferindo se o link é uma imagem…</p>';
      try {
        await carregarImagemMapa(link, true);
        mapaUrlAtual = { link, cors: true };
      } catch (_) {
        try {
          const elSemCors = await carregarImagemMapa(link, false);
          const fundo = ultimoEstado?.fundo;
          const larguraMesa = Number(fundo?.largura), alturaMesa = Number(fundo?.altura);
          const mesmaProporcao = larguraMesa > 0 && alturaMesa > 0 &&
            recorteCentralMapa(elSemCors.naturalWidth, elSemCors.naturalHeight,
              larguraMesa, alturaMesa).inteiro;
          if (!mesmaProporcao) {
            box.innerHTML = '<p> O site desta imagem bloqueia o recorte e o formato dela é diferente do centro da mesa. Para não esticar, baixe a imagem e use a aba  Do meu PC.</p>';
            return;
          }
          mapaUrlAtual = { link, cors: false };
        } catch (_) {
          box.innerHTML = '<p> Não consegui abrir imagem neste link. Confira se é o link direto da imagem, não da página.</p>';
          return;
        }
      }
      const nomeEl = document.getElementById('tts-mapa-url-nome');
      if (nomeEl && !nomeEl.value) {
        const base = decodeURIComponent(url.pathname.split('/').pop() || '')
          .replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
        nomeEl.value = 'Mapa — ' + (base || 'da internet');
      }
      box.innerHTML = '<div class="tts-galeria-mapa-previa"><img src="' + esc(link) + '" alt="">' +
        '<div><p>Vai para o álbum Mapas desta campanha e cobre o centro da mesa' +
        (mapaUrlAtual.cors ? ' sem deformar.' :
          ' sem deformar.') + '</p>' +
        '<button type="button" class="btn-primario" onclick="usarMapaUrlTts()"> Guardar e usar este mapa</button>' +
        '<div id="tts-mapa-url-status"></div></div></div>';
    }, 500);
  }
  async function usarMapaUrlTts() {
    const box = document.getElementById('tts-mapa-url-status');
    try {
      if (!mapaUrlAtual) throw new Error('Cole um link de imagem e espere a prévia.');
      const nome = (document.getElementById('tts-mapa-url-nome')?.value || '').trim() || 'Mapa da internet';
      const { link, cors } = mapaUrlAtual;
      await guardarEUsarMapa(async () => {
        const chave = 'mapa-url:' + await hashMapaTexto(link);
        if (cors) {
          const el = await carregarImagemMapa(link, true);
          const blob = await comprimirMapaParaJpeg(el);
          return guardarMapaNaGaleria({ nome, chave, blob });
        }
        return guardarMapaNaGaleria({ nome, chave, urlExterna: link });
      }, box);
    } catch (e) {
      if (box) box.innerHTML = '<p> ' + esc(mensagemErroMapa(e)) + '</p>';
    }
  }

  global.abrirGaleriaMapaTts = abrirGaleriaMapaTts;
  global.fecharGaleriaMapaTts = fecharGaleriaMapaTts;
  global.usarMapaGaleriaTts = usarMapaGaleriaTts;
  global.guardarMapasFixosLuvasTts = guardarMapasFixosLuvasTts;
  global.abaMapaTts = abaMapaTts;
  global.previaMapaPcTts = previaMapaPcTts;
  global.usarMapaPcTts = usarMapaPcTts;
  global.previaMapaUrlTts = previaMapaUrlTts;
  global.usarMapaUrlTts = usarMapaUrlTts;

  // ---- Imagem manual do token (mestre) ----
  // Clique num token da mesa ao vivo seleciona; o painel do mestre
  // define a imagem por URL ou upload. Persiste em vtt_tokens com
  // id 'tts-guid:<guid>' e tipo 'tts_imagem' (RLS: so o mestre grava,
  // membros leem), entao vale nas proximas sessoes sem poluir o
  // Mapa Tatico, que ignora esse tipo.
  function atualizarRotuloTokenSelecionado() {
    const rotulo = document.getElementById('tts-imagem-token-nome');
    if (rotulo) {
      rotulo.textContent = tokenSelecionado
        ? `Token selecionado: ${tokenSelecionado.nomeExibicao || tokenSelecionado.nome}`
        : 'Nenhum token selecionado.';
    }
  }
  function limparSelecaoTokenTts() {
    tokenSelecionado = null;
    atualizarRotuloTokenSelecionado();
    const campoUrl = document.getElementById('tts-imagem-token-url');
    if (campoUrl) campoUrl.value = '';
    const status = document.getElementById('tts-imagem-token-status');
    if (status) status.textContent = '';
  }
  function selecionarTokenTts(guid, nome) {
    tokenSelecionado = { guid, campanhaId: campanhaId(),
      nome: String(nome || 'Token').replace(/ \d+$/, ''),
      nomeExibicao: String(nome || 'Token') };
    atualizarRotuloTokenSelecionado();
    const campoUrl = document.getElementById('tts-imagem-token-url');
    if (campoUrl) campoUrl.value = imagensPorGuid[guid] || '';
    const status = document.getElementById('tts-imagem-token-status');
    if (status) status.textContent = imagensPorGuid[guid]
      ? 'Este token já tem imagem manual. Salvar troca; Remover volta à textura.'
      : 'Escolha na galeria, ou defina por URL/upload e salve.';
  }
  function montarPainelImagemToken() {
    const painel = document.getElementById('tts-painel-mestre');
    if (!painel || document.getElementById('tts-imagem-token')) return;
    const div = document.createElement('div');
    div.id = 'tts-imagem-token';
    div.className = 'tts-spawn';
    div.innerHTML =
      '<strong>Imagem do token:</strong>' +
      '<p class="texto-vazio">Clique num token do mapa para selecionar, depois defina a imagem dele. Fica salva para as próximas sessões.</p>' +
      '<p id="tts-imagem-token-nome">Nenhum token selecionado.</p>' +
      '<input id="tts-imagem-token-url" maxlength="1000" placeholder="URL da imagem">' +
      '<button type="button" class="btn-primario" onclick="abrirGaleriaTokenTts()">Escolher imagem da galeria</button>' +
      '<input id="tts-imagem-token-arquivo" type="file" accept="image/*">' +
      '<button type="button" class="btn-secundario" onclick="salvarImagemTokenTts()">Salvar imagem do token</button>' +
      '<button type="button" class="btn-secundario" onclick="removerImagemTokenTts()"> Voltar à imagem automática</button>' +
      '<p id="tts-imagem-token-status"></p>';
    painel.appendChild(div);
    // Painel remontado nao pode apagar a selecao que continua valendo.
    atualizarRotuloTokenSelecionado();
  }
  async function salvarImagemTokenTts() {
    const sb = cliente(), id = campanhaId();
    const status = document.getElementById('tts-imagem-token-status');
    if (!ehMestre()) { if (status) status.textContent = 'Só o mestre muda a imagem dos tokens.'; return; }
    if (!tokenSelecionado) { if (status) status.textContent = 'Clique num token do mapa primeiro.'; return; }
    if (!sb || !id) return;
    let url = document.getElementById('tts-imagem-token-url')?.value.trim() || '';
    const arquivo = document.getElementById('tts-imagem-token-arquivo')?.files?.[0];
    try {
      if (arquivo) {
        if (!arquivo.type.startsWith('image/')) throw new Error('O arquivo precisa ser uma imagem.');
        if (arquivo.size > 8 * 1024 * 1024) throw new Error('Imagem de no máximo 8 MB.');
        if (status) status.textContent = 'Enviando imagem…';
        const ext = (arquivo.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
        const caminho = `${id}/tts-token-${tokenSelecionado.guid}-${Date.now()}.${ext}`;
        const { error: erroUp } = await sb.storage.from('galeria')
          .upload(caminho, arquivo, { cacheControl: '3600', contentType: arquivo.type });
        if (erroUp) throw erroUp;
        url = sb.storage.from('galeria').getPublicUrl(caminho).data.publicUrl;
      }
      if (!/^https?:\/\//i.test(url)) throw new Error('Informe uma URL de imagem válida ou escolha um arquivo.');
      const { error } = await sb.from('vtt_tokens').upsert({
        campanha_id: id,
        id: 'tts-guid:' + tokenSelecionado.guid,
        nome: tokenSelecionado.nome,
        imagem_url: url,
        tipo: 'tts_imagem',
        x: -100, y: -100, tamanho: 45,
        atualizado_em: new Date().toISOString()
      }, { onConflict: 'campanha_id,id' });
      if (error) throw error;
      imagensPorGuid[tokenSelecionado.guid] = url;
      ultimaBuscaImagens = Date.now();
      const campoUrl = document.getElementById('tts-imagem-token-url');
      if (campoUrl) campoUrl.value = url;
      redesenhar();
      if (status) status.textContent = `Imagem de "${tokenSelecionado.nome}" salva — vale já e nas próximas sessões.`;
    } catch (e) {
      if (status) status.textContent = ' ' + e.message;
    }
  }
  async function removerImagemTokenTts() {
    const sb = cliente(), id = campanhaId();
    const status = document.getElementById('tts-imagem-token-status');
    if (!ehMestre() || !tokenSelecionado || !sb || !id) {
      if (status) status.textContent = 'Selecione um token primeiro (só o mestre remove).';
      return;
    }
    const { error } = await sb.from('vtt_tokens').delete()
      .eq('campanha_id', id).eq('id', 'tts-guid:' + tokenSelecionado.guid);
    if (error) { if (status) status.textContent = ' ' + error.message; return; }
    delete imagensPorGuid[tokenSelecionado.guid];
    ultimaBuscaImagens = Date.now();
    const campoUrl = document.getElementById('tts-imagem-token-url');
    if (campoUrl) campoUrl.value = '';
    redesenhar();
    if (status) status.textContent = 'Imagem manual removida — token voltou à imagem automática (nome/textura).';
  }

  // ---- Escolher imagem do token na galeria da campanha (mestre) ----
  // Só entram imagens que a RLS deixa este usuário ler. Imagem privada
  // de nota, ao virar token, é copiada para a galeria da campanha com
  // aviso claro: quem vê o token passa a ver a imagem. A original da
  // nota continua privada.
  function imagemGaleriaPrivada(img) {
    return !!(img && (img.publico === false || img.chave_importacao || img.bucket === 'notas-imagens' || img.bucket === 'galeria-privada'));
  }
  async function urlImagemGaleria(img) {
    const sb = cliente();
    if (img.bucket && img.storage_path && img.bucket !== 'galeria') {
      const { data } = await sb.storage.from(img.bucket).createSignedUrl(img.storage_path, 3600);
      if (data && data.signedUrl) return data.signedUrl;
    }
    if (img.url && /^https?:\/\//i.test(img.url)) return img.url;
    if (img.storage_path) return sb.storage.from(img.bucket || 'galeria').getPublicUrl(img.storage_path).data.publicUrl;
    return '';
  }
  function fecharGaleriaTokenTts() {
    document.getElementById('tts-galeria-token')?.remove();
    galeriaTokenEscolhida = null;
  }
  async function abrirGaleriaTokenTts() {
    const sb = cliente(), id = campanhaId();
    const status = document.getElementById('tts-imagem-token-status');
    if (!ehMestre()) { if (status) status.textContent = 'Só o mestre muda a imagem dos tokens.'; return; }
    if (!tokenSelecionado) { if (status) status.textContent = 'Clique num token do mapa primeiro.'; return; }
    if (!sb || !id) return;
    fecharGaleriaTokenTts();
    const wrap = document.getElementById('tts-mapa-wrap');
    const modal = document.createElement('div');
    modal.id = 'tts-galeria-token';
    modal.className = 'tts-galeria-token';
    modal.innerHTML =
      '<div class="tts-galeria-token-caixa" role="dialog" aria-label="Escolher imagem da galeria">' +
      '<div class="tts-galeria-token-topo"><strong>Imagem para “' + esc(tokenSelecionado.nome) + '”</strong>' +
      '<button type="button" class="btn-secundario" onclick="fecharGaleriaTokenTts()">✕ Voltar</button></div>' +
      '<input id="tts-galeria-token-busca" type="search" placeholder="Procurar imagem pelo nome…" aria-label="Procurar imagem">' +
      '<div id="tts-galeria-token-pastas" class="tts-galeria-token-pastas"></div>' +
      '<div id="tts-galeria-token-grade" class="tts-galeria-token-grade"><p>Carregando galeria…</p></div>' +
      '<div id="tts-galeria-token-confirmar"></div></div>';
    (document.fullscreenElement === wrap ? wrap : document.body).appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) fecharGaleriaTokenTts(); });
    const { data, error } = await sb.from('galeria_imagens').select('*')
      .eq('campanha_id', id).order('criado_em', { ascending: false }).limit(600);
    const grade = document.getElementById('tts-galeria-token-grade');
    if (!grade) return;
    if (error) { grade.innerHTML = '<p> Não consegui carregar a galeria.</p>'; return; }
    galeriaTokenCache = data || [];
    await Promise.all(galeriaTokenCache.slice(0, 160).map(async img => { img._url = await urlImagemGaleria(img); }));
    galeriaTokenCache = galeriaTokenCache.filter(img => img._url);
    const pastas = ['Todas', ...new Set(galeriaTokenCache.map(i => i.pasta || 'Geral'))];
    const pastasEl = document.getElementById('tts-galeria-token-pastas');
    pastasEl.innerHTML = pastas.map((p, i) =>
      '<button type="button" class="btn-secundario' + (i === 0 ? ' ativo' : '') + '" data-pasta="' + esc(p) + '">' + esc(p) + '</button>').join('');
    let pastaAtual = 'Todas';
    const desenharGrade = () => {
      const busca = normalizarNome(document.getElementById('tts-galeria-token-busca')?.value || '');
      const lista = galeriaTokenCache.filter(img =>
        (pastaAtual === 'Todas' || (img.pasta || 'Geral') === pastaAtual) &&
        (!busca || normalizarNome(img.nome || '').includes(busca)));
      grade.innerHTML = lista.length ? lista.map(img =>
        '<button type="button" class="tts-galeria-token-item" data-imagem-id="' + esc(img.id) + '">' +
        '<span class="tts-galeria-token-redonda"><img src="' + esc(img._url) + '" alt="" loading="lazy"></span>' +
        '<small>' + esc(img.nome || 'Imagem da campanha') + '</small>' +
        '<small>' + esc(img.pasta || 'Geral') + (imagemGaleriaPrivada(img) ? ' ·  privada' : '') + '</small></button>').join('')
        : '<p>Nenhuma imagem aqui. Importe nas Notas ou envie pela galeria da campanha.</p>';
      grade.querySelectorAll('[data-imagem-id]').forEach(b => b.addEventListener('click', () => {
        const img = galeriaTokenCache.find(i => String(i.id) === b.dataset.imagemId);
        if (img) confirmarImagemGaleriaToken(img);
      }));
    };
    pastasEl.querySelectorAll('[data-pasta]').forEach(b => b.addEventListener('click', () => {
      pastaAtual = b.dataset.pasta;
      pastasEl.querySelectorAll('button').forEach(x => x.classList.toggle('ativo', x === b));
      desenharGrade();
    }));
    document.getElementById('tts-galeria-token-busca')?.addEventListener('input', desenharGrade);
    desenharGrade();
  }
  function confirmarImagemGaleriaToken(img) {
    galeriaTokenEscolhida = img;
    const box = document.getElementById('tts-galeria-token-confirmar');
    if (!box) return;
    box.innerHTML =
      '<div class="tts-galeria-token-previa"><span class="tts-galeria-token-redonda grande"><img src="' + esc(img._url) + '" alt=""></span>' +
      '<div><strong>' + esc(img.nome || 'Imagem da campanha') + '</strong>' +
      (imagemGaleriaPrivada(img)
        ? '<p> Esta imagem é privada. Ao usar no token, uma cópia fica visível para quem vê o token na campanha. A imagem original da nota continua privada.</p>'
        : '<p>Assim ela fica no token, redonda.</p>') +
      '<button type="button" class="btn-primario" onclick="usarImagemGaleriaTokenTts()"> Usar esta imagem</button></div></div>';
    box.scrollIntoView({ block: 'nearest' });
  }
  async function usarImagemGaleriaTokenTts() {
    const sb = cliente(), id = campanhaId();
    const img = galeriaTokenEscolhida;
    const status = document.getElementById('tts-imagem-token-status');
    if (!ehMestre() || !tokenSelecionado || !img || !sb || !id) return;
    try {
      let url = img._url;
      if (imagemGaleriaPrivada(img)) {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error('Não consegui copiar a imagem privada.');
        const blob = await resp.blob();
        const ext = ((img.nome || img.storage_path || 'png').split('.').pop() || 'png')
          .toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
        const caminho = `${id}/tts-token-${tokenSelecionado.guid}-${Date.now()}.${ext}`;
        const { error: erroUp } = await sb.storage.from('galeria')
          .upload(caminho, blob, { cacheControl: '3600', contentType: blob.type || img.mime || 'image/png' });
        if (erroUp) throw erroUp;
        url = sb.storage.from('galeria').getPublicUrl(caminho).data.publicUrl;
      }
      const { error } = await sb.from('vtt_tokens').upsert({
        campanha_id: id, id: 'tts-guid:' + tokenSelecionado.guid,
        nome: tokenSelecionado.nome, imagem_url: url, tipo: 'tts_imagem',
        imagem_storage_path: null, imagem_bucket: null, imagem_publico: true,
        x: -100, y: -100, tamanho: 45, atualizado_em: new Date().toISOString()
      }, { onConflict: 'campanha_id,id' });
      if (error) throw error;
      imagensPorGuid[tokenSelecionado.guid] = url;
      ultimaBuscaImagens = Date.now();
      const campoUrl = document.getElementById('tts-imagem-token-url');
      if (campoUrl) campoUrl.value = url;
      fecharGaleriaTokenTts();
      redesenhar();
      if (status) status.textContent = `Imagem da galeria salva em "${tokenSelecionado.nome}" — vale já e nas próximas sessões.`;
    } catch (e) {
      const box = document.getElementById('tts-galeria-token-confirmar');
      if (box) box.insertAdjacentHTML('beforeend', '<p> ' + esc(e.message) + '</p>');
    }
  }
  global.abrirGaleriaTokenTts = abrirGaleriaTokenTts;
  global.fecharGaleriaTokenTts = fecharGaleriaTokenTts;
  global.usarImagemGaleriaTokenTts = usarImagemGaleriaTokenTts;
  global.salvarImagemTokenTts = salvarImagemTokenTts;
  global.removerImagemTokenTts = removerImagemTokenTts;
  global.atualizarMesaAoVivo = atualizarMesaAoVivo;
  function ajustarCanvasTelaCheia() {
    const wrap = document.getElementById('tts-mapa-wrap');
    const canvas = document.getElementById('tts-canvas');
    if (!wrap || !canvas) return;
    if (document.fullscreenElement === wrap || document.body.classList.contains('mapa-mobile')) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const area = document.fullscreenElement === wrap ? null : wrap.getBoundingClientRect();
      canvas.width = Math.round((area ? area.width : window.innerWidth) * dpr);
      canvas.height = Math.round((area ? Math.max(area.height, 200) : window.innerHeight) * dpr);
    } else { canvas.width = 900; canvas.height = 560; }
    cancelarZoomRoda();
    limitarPan();
    if (ultimoEstado) desenhar(ultimoEstado.objetos || [], ultimoEstado.fundo || null);
    atualizarBarraFerramentas();
  }
  async function telaCheiaMesaAoVivo() {
    const wrap = document.getElementById('tts-mapa-wrap');
    if (!wrap) return;
    try {
      if (document.fullscreenElement === wrap) await document.exitFullscreen();
      else if (wrap.requestFullscreen) await wrap.requestFullscreen();
      else if (wrap.webkitRequestFullscreen) wrap.webkitRequestFullscreen();
      wrap.scrollIntoView({ block: 'center' });
    } catch (e) { wrap.scrollIntoView({ block: 'center' }); }
  }
  document.addEventListener('fullscreenchange', ajustarCanvasTelaCheia);
  global.telaCheiaMesaAoVivo = telaCheiaMesaAoVivo;
  global.ligarMesaAoVivo = ligarMesaAoVivo;
  global.pararMesaAoVivo = pararMesaAoVivo;
  global.sincronizarMesaAoVivo = sincronizarMesaAoVivo;
  global.gerarCodigoTts = gerarCodigoTts;
  global.abrirConectarTabletop = abrirConectarTabletop;
  global.copiarLuaTabletop = copiarLuaTabletop;
  global.baixarLuaTabletop = baixarLuaTabletop;
  global.testarConexaoTabletop = testarConexaoTabletop;
  global.spawnTokenTts = spawnTokenTts;
  global.publicarRolagemTts = publicarRolagemTts;
  global.carregarRolagensTts = carregarRolagensTts;
  global.receberPingMesaAoVivo = receberPingMesaAoVivo;
  global.centralizarVisaoMesaAoVivo = centralizarVisao;
})(window);
