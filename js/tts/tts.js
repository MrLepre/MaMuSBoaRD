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
  function desenhar(objetos, fundo) {
    const canvas = document.getElementById('tts-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const lista = (objetos || []).filter(o => Number.isFinite(Number(o.x)) && Number.isFinite(Number(o.z)));
    const fundoOk = fundo && fundo.url && Number(fundo.largura) > 0 && Number(fundo.altura) > 0;
    if (!lista.length && !fundoOk) {
      const estiloVazio = getComputedStyle(document.documentElement);
      ctx.fillStyle = estiloVazio.getPropertyValue('--cam-muted').trim() || 'rgba(255,255,255,.55)';
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Nenhum objeto recebido ainda.', W / 2, H / 2);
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
      escala = Math.min(W / larg, H / alt);
      px = lx => W / 2 + lx * escala;
      pz = lz => H / 2 + lz * escala;
      grade = { minX: -larg / 2, maxX: larg / 2, minZ: -alt / 2, maxZ: alt / 2 };
      const imgFundo = imagem(fundo.url);
      if (imgFundo) {
        ctx.drawImage(imgFundo, px(-larg / 2), pz(-alt / 2), larg * escala, alt * escala);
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
      escala = Math.min(W / (maxX - minX || 1), H / (maxZ - minZ || 1));
      px = x => (x - minX) * escala + (W - (maxX - minX) * escala) / 2;
      pz = z => (z - minZ) * escala + (H - (maxZ - minZ) * escala) / 2;
      grade = { minX, maxX, minZ, maxZ };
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
    const corBorda = estilo.getPropertyValue('--cam-gold').trim() || '#c5a059';
    const corTexto = estilo.getPropertyValue('--cam-text').trim() || '#f3e9d2';
    visiveis.forEach(o => {
      const x = px(o.lx !== undefined ? o.lx : Number(o.x));
      const y = pz(o.lz !== undefined ? o.lz : Number(o.z));
      const urlImg = o.imagem || imagensPorNome[normalizarNome(o.nome)] || '';
      const img = imagem(urlImg);
      const raioBase = Number(o.largura) > 0 ? (Number(o.largura) * escala) / 2 : escala * 0.7; const raio = img ? Math.max(18, Math.min(64, raioBase)) : Math.max(12, Math.min(30, escala * 0.45));
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, raio, 0, Math.PI * 2); ctx.clip();
      if (img) {
        const lado = raio * 2, corte = Math.min(img.naturalWidth, img.naturalHeight);
        ctx.drawImage(img, (img.naturalWidth - corte) / 2, 0, corte, corte, x - raio, y - raio, lado, lado);
      } else { ctx.fillStyle = corToken; ctx.fillRect(x - raio, y - raio, raio * 2, raio * 2); }
      ctx.restore();
      ctx.beginPath(); ctx.arc(x, y, raio, 0, Math.PI * 2);
      ctx.lineWidth = 2; ctx.strokeStyle = corBorda; ctx.stroke();
      const nome = String(o.nome || 'Objeto').slice(0, 24);
      ctx.font = '600 12px sans-serif'; ctx.textAlign = 'center';
      const larguraNome = ctx.measureText(nome).width + 12;
      ctx.fillStyle = estilo.getPropertyValue('--cam-panel').trim() || corToken;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x - larguraNome / 2, y + raio + 4, larguraNome, 18, 9);
      else ctx.rect(x - larguraNome / 2, y + raio + 4, larguraNome, 18);
      ctx.fill(); ctx.strokeStyle = corBorda; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = corTexto;
      ctx.fillText(nome, x, y + raio + 17);
    });
    if (nevoaT.length) {
      // Camada de nevoa por cima de tudo, furada onde um revelador alcanca.
      const camada = document.createElement('canvas');
      camada.width = W; camada.height = H;
      const g = camada.getContext('2d');
      g.fillStyle = mestre ? 'rgba(12,12,22,.45)' : 'rgba(8,8,16,.94)';
      nevoaT.forEach(n => {
        g.save();
        g.translate(px(n.lx), pz(n.lz));
        g.rotate(-(n.rot || 0) * Math.PI / 180);
        const lw = n.largura * escala, lh = n.altura * escala;
        g.fillRect(-lw / 2, -lh / 2, lw, lh);
        // Asset de nuvem: desenha a propria imagem do objeto por cima
        // do escuro (que garante a cobertura mesmo com borda transparente).
        const imgNuvem = n.asset ? imagem(n.imagem) : null;
        if (imgNuvem) {
          g.globalAlpha = mestre ? 0.55 : 0.95;
          g.drawImage(imgNuvem, -lw / 2, -lh / 2, lw, lh);
          g.globalAlpha = 1;
        }
        g.restore();
      });
      g.globalCompositeOperation = 'destination-out';
      revT.forEach(r => {
        const raio = r.alcance * escala;
        if (raio <= 0) return;
        const grad = g.createRadialGradient(px(r.lx), pz(r.lz), raio * 0.55, px(r.lx), pz(r.lz), raio);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(px(r.lx), pz(r.lz), raio, 0, Math.PI * 2); g.fill();
      });
      ctx.drawImage(camada, 0, 0);
    }
    if (fundoOk) ctx.restore();
    return visiveis.length;
  }
  async function atualizarMesaAoVivo() {
    const sb = cliente(), id = campanhaId();
    const status = document.getElementById('tts-status');
    if (!sb || !id) {
      if (status) status.textContent = 'Selecione uma campanha para ver a mesa ao vivo.';
      return;
    }
    let { data, error } = await sb.from('tts_estado')
      .select('objetos,fundo,atualizado_em').eq('campanha_id', id).maybeSingle();
    if (error) { // banco ainda sem coluna fundo
      ({ data, error } = await sb.from('tts_estado')
        .select('objetos,atualizado_em').eq('campanha_id', id).maybeSingle());
    }
    try {
      const { data: tokens } = await sb.from('vtt_tokens')
        .select('nome,imagem_url').eq('campanha_id', id);
      imagensPorNome = {};
      (tokens || []).forEach(t => { if (t.nome && t.imagem_url) imagensPorNome[normalizarNome(t.nome)] = t.imagem_url; });
    } catch (e) { /* sem associação por nome, segue só com imagem do TTS */ }
    if (error) {
      if (status) status.textContent = 'Não foi possível carregar a mesa ao vivo.';
      return;
    }
    if (!data) {
      if (status) status.textContent = 'A mesa do Tabletop ainda não enviou nada. O mestre precisa ligar a conexão no jogo.';
      desenhar([]);
      return;
    }
    ultimoEstado = data;
    carregarRolagensTts();
    const noMapa = desenhar(data.objetos || [], data.fundo || null);
    const quando = new Date(data.atualizado_em);
    const segundos = Math.max(0, Math.round((Date.now() - quando.getTime()) / 1000));
    if (status) {
      status.textContent = segundos < 15
        ? `🔴 Ao vivo · atualizado há ${segundos}s · ${noMapa} objeto(s) no mapa${data.fundo && data.fundo.nevoa && data.fundo.nevoa.length ? ' · 🌫️ fog of war' : ''}`
        : `Último envio há ${segundos}s — o Tabletop pode estar pausado ou fechado.`;
    }
  }
  function ligarMesaAoVivo() {
    atualizarMesaAoVivo();
    if (timer) clearInterval(timer);
    timer = setInterval(atualizarMesaAoVivo, 3000);
    const painelMestre = document.getElementById('tts-painel-mestre');
    if (painelMestre) painelMestre.style.display = ehMestre() ? 'block' : 'none';
  }
  async function gerarCodigoTts() {
    const sb = cliente(), id = campanhaId();
    const saida = document.getElementById('tts-codigo');
    if (!sb || !id || !saida) return;
    saida.textContent = 'Gerando...';
    const { data, error } = await sb.rpc('tts_gerar_codigo', { p_campanha: id });
    if (error) { saida.textContent = '❌ ' + error.message; return; }
    saida.innerHTML =
      'Cole no script do Tabletop:<br>' +
      `<code>CAMPANHA_ID = "${esc(id)}"</code><br>` +
      `<code>CODIGO = "${esc(data)}"</code><br>` +
      '<small>Gerar de novo invalida o código anterior.</small>';
  }
  async function enfileirarComandoTts(tipo, dados) {
    const sb = cliente(), id = campanhaId();
    if (!sb || !id) return null;
    const { data, error } = await sb.from('tts_comandos')
      .insert({ campanha_id: id, tipo, dados }).select('id').single();
    if (error) throw error;
    return data;
  }

  async function spawnTokenTts() {
    const nome = document.getElementById('tts-token-nome')?.value.trim();
    const imagem = document.getElementById('tts-token-imagem')?.value.trim();
    const saida = document.getElementById('tts-comando-status');
    if (!nome) { if (saida) saida.textContent = 'Dê um nome ao token.'; return; }
    try {
      await enfileirarComandoTts('spawn_token', { nome, imagem: imagem || '', x: 0, z: 0, escala: 1 });
      if (saida) saida.textContent = `⏳ Token "${nome}" na fila — aparece no Tabletop em até 5s com a mesa ligada.`;
    } catch (e) {
      if (saida) saida.textContent = '❌ ' + e.message;
    }
  }

  async function carregarRolagensTts() {
    const sb = cliente(), id = campanhaId();
    const el = document.getElementById('tts-rolagens');
    if (!sb || !id || !el) return;
    const { data, error } = await sb.from('tts_rolagens')
      .select('nick,descricao,resultado,origem,criado_em')
      .eq('campanha_id', id).order('criado_em', { ascending: false }).limit(12);
    if (error || !data?.length) {
      el.innerHTML = '<p class="texto-vazio">Nenhuma rolagem compartilhada ainda.</p>';
      return;
    }
    el.innerHTML = data.map(r => {
      const hora = new Date(r.criado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const onde = r.origem === 'tabletop' ? 'Tabletop' : 'MaMuSBoaRD';
      return `<div class="tts-rolagem"><span>🎲 <strong>${esc(r.nick)}</strong> · ${esc(r.descricao)} <small>(${onde} · ${hora})</small></span><strong>${esc(r.resultado)}</strong></div>`;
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
        dados: { texto: `🎲 ${resultado}` }
      });
      carregarRolagensTts();
    } catch (e) { console.warn('[TTS] rolagem não compartilhada:', e); }
  }

  global.atualizarMesaAoVivo = atualizarMesaAoVivo;
  function ajustarCanvasTelaCheia() {
    const wrap = document.getElementById('tts-mapa-wrap');
    const canvas = document.getElementById('tts-canvas');
    if (!wrap || !canvas) return;
    if (document.fullscreenElement === wrap) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
    } else { canvas.width = 900; canvas.height = 560; }
    if (ultimoEstado) desenhar(ultimoEstado.objetos || [], ultimoEstado.fundo || null);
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
  global.gerarCodigoTts = gerarCodigoTts;
  global.spawnTokenTts = spawnTokenTts;
  global.publicarRolagemTts = publicarRolagemTts;
})(window);
