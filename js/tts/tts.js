/**
 * MaMuSBoaRD — Mesa ao vivo do Tabletop Simulator
 * O script Lua no TTS publica os objetos; aqui a gente desenha em 2D
 * para quem assiste pelo celular/site. Somente leitura.
 */
(function (global) {
  'use strict';
  let timer = null;
  let ultimoEstado = null;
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
  function desenhar(objetos) {
    const canvas = document.getElementById('tts-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const lista = (objetos || []).filter(o => Number.isFinite(Number(o.x)) && Number.isFinite(Number(o.z)));
    if (!lista.length) {
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Nenhum objeto recebido ainda.', W / 2, H / 2);
      return;
    }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    lista.forEach(o => {
      minX = Math.min(minX, o.x); maxX = Math.max(maxX, o.x);
      minZ = Math.min(minZ, o.z); maxZ = Math.max(maxZ, o.z);
    });
    const margem = 2;
    minX -= margem; maxX += margem; minZ -= margem; maxZ += margem;
    const escala = Math.min(W / (maxX - minX || 1), H / (maxZ - minZ || 1));
    const px = x => (x - minX) * escala + (W - (maxX - minX) * escala) / 2;
    const pz = z => (z - minZ) * escala + (H - (maxZ - minZ) * escala) / 2;
    ctx.strokeStyle = 'rgba(255,255,255,.07)';
    ctx.lineWidth = 1;
    for (let gx = Math.ceil(minX); gx <= maxX; gx++) {
      ctx.beginPath(); ctx.moveTo(px(gx), 0); ctx.lineTo(px(gx), H); ctx.stroke();
    }
    for (let gz = Math.ceil(minZ); gz <= maxZ; gz++) {
      ctx.beginPath(); ctx.moveTo(0, pz(gz)); ctx.lineTo(W, pz(gz)); ctx.stroke();
    }
    const estilo = getComputedStyle(document.documentElement);
    const corToken = estilo.getPropertyValue('--cam-primary').trim() || '#7a1f1f';
    const corBorda = estilo.getPropertyValue('--cam-gold').trim() || '#c5a059';
    const corTexto = estilo.getPropertyValue('--cam-text').trim() || '#f3e9d2';
    lista.forEach(o => {
      const x = px(Number(o.x)), y = pz(Number(o.z));
      const raio = Math.max(12, Math.min(30, escala * 0.45));
      ctx.beginPath();
      ctx.arc(x, y, raio, 0, Math.PI * 2);
      ctx.fillStyle = corToken;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = corBorda;
      ctx.stroke();
      const nome = String(o.nome || 'Objeto').slice(0, 24);
      ctx.font = '600 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = corTexto;
      ctx.fillText(nome, x, y + raio + 14);
    });
  }
  async function atualizarMesaAoVivo() {
    const sb = cliente(), id = campanhaId();
    const status = document.getElementById('tts-status');
    if (!sb || !id) {
      if (status) status.textContent = 'Selecione uma campanha para ver a mesa ao vivo.';
      return;
    }
    const { data, error } = await sb.from('tts_estado')
      .select('objetos,atualizado_em').eq('campanha_id', id).maybeSingle();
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
    desenhar(data.objetos || []);
    const quando = new Date(data.atualizado_em);
    const segundos = Math.max(0, Math.round((Date.now() - quando.getTime()) / 1000));
    if (status) {
      status.textContent = segundos < 15
        ? `🔴 Ao vivo · atualizado há ${segundos}s · ${(data.objetos || []).length} objeto(s)`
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
  global.ligarMesaAoVivo = ligarMesaAoVivo;
  global.gerarCodigoTts = gerarCodigoTts;
  global.spawnTokenTts = spawnTokenTts;
  global.publicarRolagemTts = publicarRolagemTts;
})(window);
