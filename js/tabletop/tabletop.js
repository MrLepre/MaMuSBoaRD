/**
 * MaMuSBoaRD - Tabletop / VTT
 * Marco 7: mapa, pan/zoom, grid, ping e tokens.
 */

// --- MAPA E MINI-VTT (OTIMIZADO PARA MOBILE) ---
function mostrarArquivoMapaEscolhido(input) {
  const rotulo = document.getElementById('arquivo-mapa-nome');
  const f = input?.files?.[0];
  if (rotulo) rotulo.textContent = f ? `${f.name} · ${(f.size/1048576).toFixed(1)} MB` : 'PNG, JPG, WEBP ou GIF.';
  definirStatusPublicarMapa('');
}
window.mostrarArquivoMapaEscolhido = mostrarArquivoMapaEscolhido;

function definirStatusPublicarMapa(texto, erro) {
  const el = document.getElementById('status-publicar-mapa');
  if (!el) return;
  el.textContent = texto || '';
  el.classList.toggle('erro', !!erro);
}

// Imagem grande demais: reduz no navegador (GIF fica como está, para
// não perder animação). Devolve Blob pronto ou lança com causa clara.
async function prepararArquivoMapa(file) {
  const LIMITE = 12 * 1024 * 1024;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const tipo = file.type || ({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'}[ext] || '');
  if (!['image/png','image/jpeg','image/webp','image/gif'].includes(tipo)) {
    throw new Error('Formato não aceito. Envie PNG, JPG, WEBP ou GIF.');
  }
  if (file.size <= LIMITE) return { blob: file, extensao: ext === 'jpeg' ? 'jpg' : (ext || tipo.split('/')[1]), tipo };
  if (tipo === 'image/gif') throw new Error(`GIF com ${(file.size/1048576).toFixed(1)} MB passa do limite de 12 MB e não pode ser comprimido sem perder a animação. Envie um GIF menor ou PNG/JPG.`);
  definirStatusPublicarMapa(`Mapa com ${(file.size/1048576).toFixed(1)} MB: comprimindo para caber nos 12 MB…`);
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('Não consegui ler essa imagem para comprimir. Tente exportar como JPG ou PNG.');
  const escala = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * escala));
  canvas.height = Math.max(1, Math.round(bmp.height * escala));
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85));
  if (!blob || blob.size > LIMITE) throw new Error('Mesmo comprimido o mapa passou de 12 MB. Reduza a resolução e tente de novo.');
  return { blob, extensao: 'jpg', tipo: 'image/jpeg' };
}

// Salva o mapa da campanha sem colidir com a linha legada de outra
// campanha: mapas.id nasceu como mapa único (default fixo), então insert
// sem id numa campanha nova viola mapas_pkey. Existente nesta campanha
// atualiza (tokens/fog/efeitos ficam); nova insere e, se o default
// colidir, repete com id único explícito.
async function salvarMapaCampanha(publicUrl, campanhaId) {
  const { data: existente, error: erroBusca } = await supabaseClient.from('mapas')
    .select('id').eq('campanha_id', campanhaId).limit(1).maybeSingle();
  if (erroBusca) throw new Error('Imagem enviada, mas falhou ao consultar o mapa atual: ' + erroBusca.message);
  if (existente?.id != null) {
    return supabaseClient.from('mapas').update({ url_mapa: publicUrl })
      .eq('id', existente.id).eq('campanha_id', campanhaId).select('id,url_mapa').maybeSingle();
  }
  let gravacao = await supabaseClient.from('mapas')
    .insert({ url_mapa: publicUrl, campanha_id: campanhaId }).select('id,url_mapa').maybeSingle();
  for (let tentativa = 0; gravacao.error && /duplicate key|mapas_pkey/i.test(gravacao.error.message || '') && tentativa < 5; tentativa++) {
    const idUnico = 1 + Math.floor(Math.random() * 2147483646); // mapas.id é integer: timestamp estoura a faixa
    gravacao = await supabaseClient.from('mapas')
      .insert({ id: idUnico, url_mapa: publicUrl, campanha_id: campanhaId }).select('id,url_mapa').maybeSingle();
    if (gravacao.error && /invalid input syntax for type uuid/i.test(gravacao.error.message || '')) {
      gravacao = await supabaseClient.from('mapas')
        .insert({ id: crypto.randomUUID(), url_mapa: publicUrl, campanha_id: campanhaId }).select('id,url_mapa').maybeSingle();
    }
  }
  return gravacao;
}

async function fazerUploadMapa() {
  const botao = document.getElementById('btn-publicar-mapa');
  try {
    if (!supabaseClient) throw new Error('Supabase não conectado. Recarregue a página e tente de novo.');
    const input = document.getElementById('arquivo-mapa');
    const file = input?.files?.[0];
    if (!file) throw new Error('Nenhum arquivo escolhido. Toque em Procurar, escolha a imagem do mapa e só depois publique.');
    const campanhaId = obterCampanhaIdAtual();
    if (!campanhaId) throw new Error('Nenhuma campanha selecionada. Escolha a campanha antes de publicar o mapa.');
    if (botao) { botao.disabled = true; botao.textContent = 'Publicando mapa…'; }
    definirStatusPublicarMapa(`Enviando ${file.name}…`);

    const { blob, extensao, tipo } = await prepararArquivoMapa(file);
    const caminho = `${campanhaId}/mapa_${Date.now()}_${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)}.${extensao}`;
    const { error: erroUpload } = await supabaseClient.storage.from('galeria')
      .upload(caminho, blob, { contentType: tipo, upsert: false });
    if (erroUpload) throw new Error('Falha ao enviar a imagem: ' + (erroUpload.message || erroUpload) + (/row-level|policy|permission/i.test(erroUpload.message||'') ? ' (só o mestre da campanha pode publicar mapa)' : ''));

    const publicUrl = supabaseClient.storage.from('galeria').getPublicUrl(caminho).data.publicUrl;
    if (!urlMapaValida(publicUrl)) throw new Error('O storage não devolveu uma URL pública válida do mapa. Tente publicar de novo.');
    definirStatusPublicarMapa('Imagem enviada. Vinculando à campanha…');

    const gravacao = await salvarMapaCampanha(publicUrl, campanhaId);
    if (gravacao.error) throw new Error('Imagem enviada, mas o mapa não foi salvo na campanha: ' + gravacao.error.message + (/row-level|policy|permission/i.test(gravacao.error.message||'') ? ' (permissão de mestre da campanha)' : ''));
    if (!gravacao.data?.url_mapa) throw new Error('O banco não confirmou o mapa salvo (nenhuma linha alterada). Confira se você é mestre desta campanha e tente de novo.');

    // Confirma relendo: sucesso só com o mapa gravado de verdade.
    const { data: conferido } = await supabaseClient.from('mapas')
      .select('id,url_mapa').eq('campanha_id', campanhaId).limit(1).maybeSingle();
    const urlFinal = conferido?.url_mapa || gravacao.data.url_mapa;
    try { exibirMapaNaTela(urlFinal, [], conferido?.id || gravacao.data.id); }
    catch (e) { console.error('Mapa salvo, mas a tela falhou ao desenhar:', e); carregarMapaAtual(); }
    if (canalMesa) canalMesa.send({ type: 'broadcast', event: 'novo_mapa', payload: { url: urlFinal, campanha_id: campanhaId } });
    definirStatusPublicarMapa('Mapa publicado para o grupo.');
    mostrarPopup('Mapa atualizado com sucesso!');
  } catch (e) {
    console.error('Publicar mapa falhou:', e);
    definirStatusPublicarMapa(e.message || 'Não foi possível publicar o mapa.', true);
    mostrarPopup(e.message || 'Não foi possível publicar o mapa.');
  } finally {
    if (botao) { botao.disabled = false; botao.textContent = 'Publicar mapa para o grupo'; }
  }
}


// URL de mapa so vale publica https (storage/CDN). file://, blob: de outra
// sessao ou texto solto no banco nao desenham: erro claro, sem skeleton eterno.
function urlMapaValida(url){
  try{ const u=new URL(String(url||'')); return u.protocol==='https:'; }catch(e){ return false; }
}
function comTimeoutMapa(promessa, ms, mensagem){
  return Promise.race([promessa, new Promise((_,rej)=>setTimeout(()=>rej(new Error(mensagem)), ms||15000))]);
}
function mapaImagemCarregada(img){
  const canvas=document.getElementById('vtt-canvas');
  const overlay=document.getElementById('vtt-mapa-carregando');
  if(overlay) overlay.hidden=true;
  if(canvas) canvas.removeAttribute('aria-busy');
  requestAnimationFrame(()=>{
    try{ renderizarObstaculosMapaWT(); }catch(e){}
    try{ renderizarFovWorldTrigger(); }catch(e){}
    try{ desenharFogVTT(); }catch(e){}
    try{ desenharSobreposicaoVTT(); }catch(e){}
    desenharVisaoLimitadaVTT();
    if(typeof atualizarVisibilidadeTodosTokensWT==='function') atualizarVisibilidadeTodosTokensWT();
    atualizarBotaoTokenMapa();
  });
}
window.mapaImagemCarregada=mapaImagemCarregada;
function erroCarregarImagemMapa(img){
  const overlay=document.getElementById('vtt-mapa-carregando');
  if(overlay) overlay.hidden=true;
  const canvas=document.getElementById('vtt-canvas');
  if(!canvas || canvas.querySelector('.mapa-erro-carga')) return;
  const div=document.createElement('div');
  div.className='mapa-erro-carga estado-galeria';
  div.innerHTML='<strong>Não foi possível carregar a imagem do mapa.</strong><br><small>A URL salva não respondeu. Tente de novo ou publique o mapa outra vez no painel do Mestre.</small><br><button type="button" class="btn-ficha-principal" onclick="carregarMapaAtual()">Tentar de novo</button>';
  canvas.appendChild(div);
}
window.erroCarregarImagemMapa=erroCarregarImagemMapa;
// Botao/clique de movimento: ativa a ferramenta Mover (arrastar mapa/token).
function alternarMovimentoMapa(){
  definirFerramentaVTT('mover');
  return VTT_FERRAMENTAS.ferramenta;
}
window.alternarMovimentoMapa=alternarMovimentoMapa;

let _carregarMapaSeq = 0;
async function carregarMapaAtual() {
  const _seq = ++_carregarMapaSeq;
  if (!supabaseClient) return;
  const campanhaId = obterCampanhaIdAtual();
  const container = document.getElementById('container-mapa');
  if (!campanhaId) {
    if (container) container.innerHTML = '<div class="mapa-vazio"><span class="mapa-vazio-icone" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/></svg></span><strong>Escolha uma campanha para abrir o mapa.</strong><button type="button" class="btn-ficha-principal" onclick="mudarAba(\'campanhas\')">Escolher campanha</button></div>';
    return;
  }
  if (container && !container.querySelector('#vtt-canvas')) {
    container.setAttribute('aria-busy', 'true');
    container.innerHTML = '<div class="skeleton-mapa" role="status" aria-label="Carregando mapa"><span>Carregando mapa…</span></div>';
  }

  // Sempre consulta o mapa vinculado explicitamente à campanha atual.
  let data, error;
  try {
    ({ data, error } = await comTimeoutMapa(supabaseClient
      .from('mapas')
      .select('id,url_mapa,fog,visao_limitada')
      .eq('campanha_id', campanhaId)
      .limit(1)
      .maybeSingle(), 15000, 'A consulta do mapa demorou demais (15s). Confira a conexão e tente de novo.'));
  } catch (e) { data = null; error = e; }
  if (error && /fog|visao_limitada/.test(error.message || '')) {
    // sql-mapa-normal-fog.sql ainda nao aplicado: mapa carrega sem fog.
    try {
      ({ data, error } = await comTimeoutMapa(supabaseClient
        .from('mapas')
        .select('id,url_mapa')
        .eq('campanha_id', campanhaId)
        .limit(1)
        .maybeSingle(), 15000, 'A consulta do mapa demorou demais (15s). Confira a conexão e tente de novo.'));
    } catch (e) { data = null; error = e; }
  }

  if (_seq !== _carregarMapaSeq) return; // carga antiga não apaga mapa recém-publicado
  if (error) {
    console.error('Erro ao carregar mapa da campanha:', error);
    if (container) {
      container.innerHTML = `
 <div class="estado-galeria">
 <strong>Não foi possível carregar o mapa.</strong><br>
 <small>${escaparHTML(error.message || 'Erro desconhecido do Supabase.')}</small><br>
 <button type="button" class="btn-ficha-principal" onclick="carregarMapaAtual()">Tentar de novo</button>
 </div>`;
    }
    return;
  }

  if (data?.url_mapa && !urlMapaValida(data.url_mapa)) {
    console.error('url_mapa invalida salva na campanha (nao e https publica):', String(data.url_mapa).slice(0,80));
    if (container) {
      container.removeAttribute('aria-busy');
      container.innerHTML = `<div class="estado-galeria"><strong>O mapa salvo nesta campanha tem um endereço inválido.</strong><br><small>Ele não é uma URL pública (https), então o navegador não consegue abrir. Publique o mapa de novo no painel do Mestre; campanha e tokens não foram apagados.</small><br><button type="button" class="btn-ficha-principal" onclick="carregarMapaAtual()">Tentar de novo</button></div>`;
    }
    return;
  }
  if (data?.url_mapa) {
    if (typeof data.visao_limitada === 'boolean') VISAO_TOKEN.ligado = data.visao_limitada;
    exibirMapaNaTela(data.url_mapa, data.fog, data.id);
    setTimeout(() => carregarTokensCampanha(true), 80);
    return;
  }

  // Compatibilidade com mapas antigos criados antes da arquitetura multicampanha:
  // se uma campanha de World Trigger ainda não tiver seu próprio mapa, procura
  // um único registro legado sem campanha. Não grava esse vínculo automaticamente.
  // Assim não há risco de mover um mapa entre campanhas silenciosamente.
  if (worldTriggerAtivo()) {
    const { data: legado, error: erroLegado } = await supabaseClient
      .from('mapas')
      .select('id,url_mapa')
      .is('campanha_id', null)
      .limit(2);

    if (!erroLegado && Array.isArray(legado) && legado.length === 1 && legado[0]?.url_mapa) {
      exibirMapaNaTela(legado[0].url_mapa);
      setTimeout(() => carregarTokensCampanha(true), 80);
      if (ehMestreDaCampanhaAtual()) mostrarPopup('Mapa legado carregado. Publique um novo mapa para vinculá-lo a esta campanha World Trigger.');
      return;
    }
  }

  if (container) {
    container.removeAttribute('aria-busy');
    container.innerHTML = `
 <div class="mapa-vazio">
 <span class="mapa-vazio-icone" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/></svg></span>
 <strong>Nenhum mapa publicado nesta campanha.</strong>
        ${ehMestreDaCampanhaAtual() ? '<small>Use o painel do Mestre acima para publicar o mapa desta campanha.</small>' : '<small>Aguarde o Mestre publicar o mapa da campanha.</small>'}
 </div>`;
  }
}

function exibirMapaNaTela(url, fog, mapaId) {
  const container = document.getElementById('container-mapa');
  if (!container) return;
  if (!urlMapaValida(url)) {
    container.removeAttribute('aria-busy');
    container.innerHTML = `<div class="estado-galeria"><strong>O mapa salvo nesta campanha tem um endereço inválido.</strong><br><small>Ele não é uma URL pública (https). Publique o mapa de novo no painel do Mestre.</small><br><button type="button" class="btn-ficha-principal" onclick="carregarMapaAtual()">Tentar de novo</button></div>`;
    return;
  }
  container.removeAttribute('aria-busy');

  resgatarDadosMapa(container);
  const mestreMapa = ehMestreDaCampanhaAtual();
  const zoomControlHTML = `
 <div class="mapa-controle-slider"><span>Zoom:</span><input id="vtt-zoom-slider" type="range" min="50" max="300" value="${MAMUS_STATE.tabletop.zoom}" oninput="alterarZoomVTT(this.value)" aria-label="Zoom do mapa">
 <span id="zoom-label" class="mapa-slider-valor">${MAMUS_STATE.tabletop.zoom}%</span>
 </div>`;
  const ferramentasHTML = `
 <div class="vtt-ferramentas" role="toolbar" aria-label="Ferramentas do mapa">
 <button type="button" data-vtt-ferramenta="mover" aria-pressed="true" title="Mover mapa" onclick="definirFerramentaVTT('mover')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3M21 12l-3-3m3 3-3 3"/></svg><span>Mover</span></button>
 <button type="button" data-vtt-ferramenta="ping" aria-pressed="false" title="Ping para a campanha" onclick="definirFerramentaVTT('ping')"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/></svg><span>Ping</span></button>
 <button type="button" data-vtt-ferramenta="regua" aria-pressed="false" title="Régua" onclick="definirFerramentaVTT('regua')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17L17 3l4 4L7 21zM8 16l2 2M11 13l2 2M14 10l2 2"/></svg><span>Régua</span></button>
 <button type="button" data-vtt-ferramenta="area" aria-pressed="false" title="Área de efeito" onclick="definirFerramentaVTT('area')"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/></svg><span>Área</span></button>
 <button type="button" id="vtt-btn-meu-token" title="Adicionar seu token ao mapa" onclick="acaoBotaoTokenMapa()"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8"/></svg><span>Adicionar token</span></button>
 ${mestreMapa ? '<button type="button" data-vtt-ferramenta="fog" aria-pressed="false" title="Caneta de fog (mestre)" onclick="definirFerramentaVTT(\'fog\')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18c3-6 5 2 8-4s5 2 8-4M4 21c3-6 5 2 8-4s5 2 8-4"/></svg><span>Fog</span></button>' : ''}
 </div>
 <div id="vtt-sub-area" class="vtt-subferramentas" hidden>
 <button type="button" data-vtt-area-forma="circulo" aria-pressed="true" onclick="definirFormaAreaVTT('circulo')">Círculo</button>
 <button type="button" data-vtt-area-forma="cone" aria-pressed="false" onclick="definirFormaAreaVTT('cone')">Cone</button>
 <button type="button" data-vtt-area-forma="linha" aria-pressed="false" onclick="definirFormaAreaVTT('linha')">Linha</button>
 <button type="button" onclick="limparAreaVTT()">Limpar área</button>
 </div>
 ${mestreMapa ? `<div id="vtt-sub-fog" class="vtt-subferramentas" hidden>
 <button type="button" data-vtt-fog-modo="esconder" aria-pressed="true" onclick="definirModoFogVTT('esconder')">Esconder</button>
 <button type="button" data-vtt-fog-modo="revelar" aria-pressed="false" onclick="definirModoFogVTT('revelar')">Revelar</button>
 <label class="mapa-controle-slider"><span>Pincel:</span><input type="range" min="2" max="20" value="6" oninput="VTT_FERRAMENTAS.fogRaio=Number(this.value)" aria-label="Tamanho do pincel de fog"></label>
 <button type="button" onclick="desfazerFogVTT()">Desfazer</button>
 <button type="button" onclick="limparFogVTT()">Limpar fog</button>
 </div>` : ''}
 <p id="vtt-ferramentas-dica" class="vtt-ferramentas-dica" aria-live="polite"></p>`;

  const alturaMapa = MAMUS_STATE.tabletop.immersive ? 'calc(100dvh - 96px)' : 'calc(100dvh - 148px)';

  container.innerHTML = `
    ${worldTriggerAtivo() ? '<div id="wt-mesa-painel-host">' + renderizarPainelWorldTrigger() + '</div>' : ''}
 <div class="vtt-mapa-palco">
 <div class="mapa-toolbar-vtt" id="vtt-toolbar">
 <button type="button" class="vtt-toolbar-alternar" aria-expanded="true" aria-controls="vtt-toolbar-corpo" aria-label="Recolher ferramentas do mapa" title="Ferramentas" onclick="alternarToolbarVTT()">‹</button>
 <div class="vtt-toolbar-corpo" id="vtt-toolbar-corpo">
      ${ferramentasHTML}
 <details class="vtt-ajustes">
 <summary>Ajustes</summary>
 <div class="vtt-ajustes-painel">
      ${zoomControlHTML}
 <div class="mapa-controle-slider"><span>Grade:</span><input type="range" min="20" max="80" value="${MAMUS_STATE.tabletop.gridSize}" oninput="ajustarGridTamanhoVTT(this.value)" aria-label="Tamanho da grade">
 <span id="grid-size-label" class="mapa-slider-valor" aria-hidden="true"></span>
 </div>
 <div class="vtt-ajustes-acoes">
 <button type="button" onclick="alternarGridVTT()">Grelha</button>
 <button type="button" onclick="abrirModalConfigToken()">Meu Token</button>
 </div>
 <div class="vtt-visao-controles" aria-label="Campo de visão do token">
 <strong>Campo de visão</strong>
 <div class="vtt-visao-linha">
 <button type="button" class="vtt-visao-girar" aria-label="Girar token para a esquerda" title="Girar para a esquerda (Q)" onclick="girarTokenVisao(-15)">&#8634;</button>
 <button type="button" class="vtt-visao-girar" aria-label="Girar token para a direita" title="Girar para a direita (E)" onclick="girarTokenVisao(15)">&#8635;</button>
 <small>arrastar também gira</small>
 </div>
 <label class="mapa-controle-slider"><span>Ângulo:</span><input id="vtt-visao-angulo" type="range" min="30" max="360" step="15" value="90" oninput="definirAnguloVisaoToken(this.value)" aria-label="Ângulo do campo de visão"><span id="vtt-visao-angulo-label" class="mapa-slider-valor">90°</span></label>
 <label class="mapa-controle-slider"><span>Alcance:</span><input id="vtt-visao-alcance" type="range" min="2" max="20" step="1" value="8" oninput="definirAlcanceVisaoToken(this.value)" aria-label="Alcance do campo de visão em casas"><span id="vtt-visao-alcance-label" class="mapa-slider-valor">8c</span></label>
 ${mestreMapa ? `<label class="vtt-visao-mestre-linha"><input id="vtt-visao-limitada" type="checkbox" onchange="alternarVisaoLimitadaCampanha(this.checked)"> Visão limitada nesta campanha</label>
 <button type="button" id="vtt-visao-previa" aria-pressed="false" onclick="alternarPreviaVisaoPlayer()">Prévia do player</button>` : ''}
 </div>
 </div>
 </details>
 </div>
 </div>
    
 <div id="vtt-canvas" class="vtt-wrapper" style="overflow: hidden; position: relative; width: 100%; height: ${alturaMapa}; border: 1px solid var(--ds-border); border-radius: 6px; background: var(--ds-sunken); display: flex; justify-content: center; align-items: center; touch-action: none; cursor: grab; transition: height 0.3s ease;">
 <div id="vtt-mapa-scaler" style="position: relative; width: 100%; transform: translate(${MAMUS_STATE.tabletop.panX}px, ${MAMUS_STATE.tabletop.panY}px) scale(${MAMUS_STATE.tabletop.zoom / 100}); transform-origin: center center; transition: transform 0.05s ease-out; display: flex; justify-content: center; align-items: center;">
 <img src="${escaparHTML(url)}" class="vtt-mapa-img" alt="Mapa Tático" decoding="async" fetchpriority="high" onerror="erroCarregarImagemMapa(this)" onload="mapaImagemCarregada(this)" style="width: 100%; display: block; height: auto; pointer-events: none;">
 <canvas id="vtt-visao-camada" class="vtt-visao-camada" aria-hidden="true" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:4;"></canvas>
 <div id="vtt-fov-camada" class="wt-fov-camada" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;z-index:2;"></div>
 <div id="vtt-obstaculos-camada" class="wt-obstaculos-camada" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;z-index:3;"></div>
 <div id="vtt-grid-camada" class="vtt-grid ${MAMUS_STATE.tabletop.gridAtivo ? 'ativo' : ''}" style="background-size: ${MAMUS_STATE.tabletop.gridSize}px ${MAMUS_STATE.tabletop.gridSize}px; position: absolute; top:0; left:0; width:100%; height:100%; pointer-events: none;"></div>
 <canvas id="vtt-fog-camada" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:4;"></canvas>
 <div id="vtt-efeitos-camada" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:3;"></div>
 <div id="vtt-tokens-camada" style="position: absolute; top:0; left:0; width:100%; height:100%; pointer-events: none;z-index:5;"></div>
 <div id="vtt-mapa-carregando" class="vtt-mapa-carregando" role="status"><strong>Carregando mapa…</strong><span>Buscando a imagem da campanha.</span></div>
 <div id="vtt-token-info" class="vtt-token-info" hidden></div>
 <div id="vtt-sem-token" class="vtt-sem-token" hidden><strong>Você ainda não tem token neste mapa.</strong><span>Adicione seu token para entrar na mesa — não precisa de squad nem ficha pronta.</span><button type="button" onclick="acaoBotaoTokenMapa()">Adicionar meu token</button></div>
 <div id="vtt-radar-camada" aria-hidden="true" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:6;overflow:hidden;"></div>
 <canvas id="vtt-sobreposicao-camada" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:6;"></canvas>
 </div>
 </div>
 </div>
  `;

  configurarPanMapa();
  montarDadosSobreMapa();
  try { if (localStorage.getItem('mamus_vtt_toolbar_recolhida') === '1') alternarToolbarVTT(false); } catch (e) {}
  aplicarFogCarregadoVTT(mapaId || null, fog);
  definirFerramentaVTT(VTT_FERRAMENTAS.ferramenta);
  definirFormaAreaVTT(VTT_FERRAMENTAS.areaForma);
  definirModoFogVTT(VTT_FERRAMENTAS.fogModo);
  sincronizarControlesVisao();
  atualizarBotaoTokenMapa();
  requestAnimationFrame(() => {
    const imgMapa = container.querySelector('.vtt-mapa-img');
    if (imgMapa && imgMapa.complete && imgMapa.naturalWidth) mapaImagemCarregada(imgMapa);
    else desenharVisaoLimitadaVTT();
  });
  [120, 600, 1500].forEach(ms => setTimeout(() => {
    const imgMapa = container.querySelector('.vtt-mapa-img');
    if (imgMapa && imgMapa.complete && imgMapa.naturalWidth) mapaImagemCarregada(imgMapa);
  }, ms));
  if (worldTriggerAtivo()) {
    const scalerTatico=document.getElementById('vtt-mapa-scaler');
    if(scalerTatico && !scalerTatico.dataset.taticaListener){ scalerTatico.dataset.taticaListener='true'; scalerTatico.addEventListener('click', editarCelulaMapaTaticoWT, true); }
    setTimeout(carregarMapaTaticoSupabaseWT, 50);
    renderizarPainelWTSeNecessario();
    atualizarEstadoTokenProprioWT();
    renderizarFovWorldTrigger();
    setTimeout(atualizarVisibilidadeTodosTokensWT, 0);
  }
  setTimeout(() => { const img = container.querySelector('.vtt-mapa-img'); if (img && (!img.complete || !img.naturalWidth)) erroCarregarImagemMapa(img); }, 20000);
  setTimeout(() => carregarTokensCampanha(), 40);
  if (worldTriggerAtivo()) setTimeout(() => window.renderizarEfeitosNoMapaWT?.(), 60);
}

// Interacao do mapa normal: pan/zoom/pinca + ferramentas.
function configurarPanMapa() { configurarInteracaoMapaVTT(); }

function alterarZoomVTT(valor) {
  MAMUS_STATE.tabletop.zoom = Math.max(50, Math.min(300, parseInt(valor) || 100));
  atualizarTransformMapaVTT();
}
window.alterarZoomVTT = alterarZoomVTT;


function alternarGridVTT() {
  MAMUS_STATE.tabletop.gridAtivo = !MAMUS_STATE.tabletop.gridAtivo;
  const gridDiv = document.getElementById('vtt-grid-camada');
  if (gridDiv) {
    gridDiv.classList.toggle('ativo', MAMUS_STATE.tabletop.gridAtivo);
  }
}

function alterarZoomMaster(valor) { alterarZoomVTT(valor); }

function atualizarTransformMapaVTT() {
  const label = document.getElementById('zoom-label');
  if (label) label.innerText = `${MAMUS_STATE.tabletop.zoom}%`;

  const scaler = document.getElementById('vtt-mapa-scaler');
  if (scaler) {
    scaler.style.transform = `translate(${MAMUS_STATE.tabletop.panX}px, ${MAMUS_STATE.tabletop.panY}px) scale(${MAMUS_STATE.tabletop.zoom / 100})`;
  }
}

function ajustarGridTamanhoVTT(valor) {
  MAMUS_STATE.tabletop.gridSize = parseInt(valor);

  const gridDiv = document.getElementById('vtt-grid-camada');
  if (gridDiv) {
    gridDiv.style.backgroundSize = `${MAMUS_STATE.tabletop.gridSize}px ${MAMUS_STATE.tabletop.gridSize}px`;
  }
}

function darPingNoMapa(event) {
  const ponto = pontoMapaVTT(event.clientX, event.clientY);
  if (!ponto) return;
  const nick = document.getElementById('user-nick-display')?.innerText || 'Jogador';
  transmitirVTT('vtt_ping', { x: ponto.x, y: ponto.y, nick });
  criarEfeitoPing(ponto.x, ponto.y, nick);
}

function criarEfeitoPing(x, y, nick) {
  if (!pontoVisivelParaMim(x, y)) return;
  tocarSom('ping');
  vibrarPadrao([12]);
  const scaler = document.getElementById('vtt-mapa-scaler');
  if (!scaler) return;
  const ping = document.createElement('div');
  ping.className = 'vtt-ping';
  ping.style.left = `${x}%`;
  ping.style.top = `${y}%`;
  if (nick) {
    const rotulo = document.createElement('span');
    rotulo.className = 'vtt-ping-nick';
    rotulo.textContent = String(nick).slice(0, 24);
    ping.appendChild(rotulo);
  }
  scaler.appendChild(ping);
  setTimeout(() => ping.remove(), 1600);
}

// URL de imagem vinda do banco: so https (nada de javascript:/data:/http).
function urlImagemHttpsSegura(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'https:' ? u.href : '';
  } catch (_) { return ''; }
}

// --- MODAL DE CONFIGURAÇÃO DE TOKEN ---
function meuTokenNoMapa() {
  const nick = (typeof obterMeuNickWT === 'function' ? obterMeuNickWT() : '').trim().toLowerCase();
  const id = 'token_' + nick.replace(/[^a-z0-9]/g, '_');
  return document.getElementById(id) || Array.from(document.querySelectorAll('.vtt-token')).find(t =>
    String(t.dataset.tokenOwnerNick || t.dataset.tokenNome || '').trim().toLowerCase() === nick &&
    (t.dataset.tokenTipo || 'player') === 'player') || null;
}
function atualizarBotaoTokenMapa() {
  const btn = document.getElementById('vtt-btn-meu-token');
  const vazio = document.getElementById('vtt-sem-token');
  const meu = meuTokenNoMapa();
  if (btn) {
    btn.querySelector('span').textContent = meu ? 'Meu token' : 'Adicionar token';
    btn.title = meu ? 'Centralizar no seu token' : 'Adicionar seu token ao mapa';
  }
  if (vazio) vazio.hidden = !!meu;
}
function acaoBotaoTokenMapa() {
  const meu = meuTokenNoMapa();
  if (!meu) {
    Promise.resolve(abrirModalConfigToken()).catch(err => {
      console.error('Erro ao abrir criação de token:', err);
      mostrarPopup('Não foi possível abrir a criação do token: ' + (err?.message || err));
    });
    return;
  }
  selecionarTokenMapa(meu);
  centralizarMapaNoToken(meu);
  mostrarPopup('Seu token está aqui. Para trocar imagem/tamanho: Ajustes → Meu Token.');
}
window.acaoBotaoTokenMapa = acaoBotaoTokenMapa;
function centralizarMapaNoToken(token) {
  const scaler = document.getElementById('vtt-mapa-scaler');
  const canvas = document.getElementById('vtt-canvas');
  if (!token || !scaler || !canvas) return false;
  const largura = scaler.clientWidth, altura = scaler.clientHeight;
  if (!largura || !altura) return false;
  const escala = (MAMUS_STATE.tabletop.zoom || 100) / 100;
  const x = Number(token.dataset.tokenX), y = Number(token.dataset.tokenY);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  MAMUS_STATE.tabletop.panX = -escala * (x / 100 * largura - largura / 2);
  MAMUS_STATE.tabletop.panY = -escala * (y / 100 * altura - altura / 2);
  atualizarTransformMapaVTT();
  token.classList.add('vtt-token-destaque');
  setTimeout(() => token.classList.remove('vtt-token-destaque'), 1600);
  return true;
}
window.centralizarMapaNoToken = centralizarMapaNoToken;
function selecionarTokenMapa(token) {
  if (!token) return null;
  document.querySelectorAll('.vtt-token-selecionado').forEach(t => t.classList.remove('vtt-token-selecionado'));
  token.classList.add('vtt-token-selecionado');
  MAMUS_STATE.tabletop.lastInteractedToken = token;
  const info = document.getElementById('vtt-token-info');
  if (info) {
    const nome = token.dataset.tokenNome || 'Token';
    const hp = `${Number(token.dataset.tokenHpAtual) || 0}/${Number(token.dataset.tokenHpMax) || 50} HP`;
    const squad = token.dataset.tokenSquad ? ` · Squad ${token.dataset.tokenSquad}` : '';
    const dono = token.dataset.tokenOwnerNick ? ` · ${token.dataset.tokenOwnerNick}` : '';
    info.textContent = `${nome} — ${hp}${squad}${dono}. Clique de novo para ajustar HP.`;
    info.hidden = false;
  }
  sincronizarControlesVisao();
  return token;
}
window.selecionarTokenMapa = selecionarTokenMapa;
async function abrirModalConfigToken() {
  let modal = document.getElementById('modal-config-token');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-config-token';
    modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.85); display: flex; justify-content: center; align-items: center; z-index: 9999; padding: 15px; box-sizing: border-box;';
    document.body.appendChild(modal);
  }
  // Feedback imediato do clique: modal abre antes de qualquer await.
  modal.innerHTML = '<div style="background: var(--ds-surface); border: 2px solid var(--ds-primary); padding: 18px; border-radius: 8px; color: var(--ds-text); font-family: serif;">Abrindo criação do token…</div>';
  modal.style.display = 'flex';
  try { if (worldTriggerAtivo()) { await carregarTriggersDaFichaWorldTrigger(); } } catch (e) { console.warn('Triggers WT não carregaram:', e); }

  let imagensHtml = '<p style="color: var(--ds-muted); font-size: 0.85rem;">Carregando galeria...</p>';
  if (supabaseClient) {
    let data = null;
    try { ({ data } = await supabaseClient.from('galeria_imagens').select('*').eq('campanha_id', obterCampanhaIdAtual()).order('criado_em', { ascending: false })); } catch (e) { console.warn('Galeria do token não carregou:', e); }
    if (data && data.length > 0) {
      imagensHtml = `
 <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; max-height: 120px; overflow-y: auto; background: var(--ds-sunken); padding: 6px; border-radius: 4px; border: 1px solid var(--ds-border);">
          ${data.map(img => {
            const urlSegura = urlImagemHttpsSegura(img.url);
            if (!urlSegura && !img.storage_path) return '';
            return `
 <div class="opcao-img-token" data-storage-path="${escaparAtributoHTML(img.storage_path || '')}" data-publico="${img.publico ? 'true' : 'false'}" data-url="${escaparAtributoHTML(urlSegura)}" role="button" tabindex="0" style="cursor: pointer; border: 2px solid transparent; border-radius: 4px; overflow: hidden; height: 45px;">
 ${urlSegura ? `<img src="${escaparAtributoHTML(urlSegura)}" alt="" style="width: 100%; height: 100%; object-fit: cover;">` : ''}
 </div>
          `; }).join('')}
 </div>
      `;
    } else {
      imagensHtml = '<p style="color: var(--ds-muted); font-size: 0.85rem;">Nenhuma imagem na galeria.</p>';
    }
  }

  modal.innerHTML = `
 <div style="background: var(--ds-surface); border: 2px solid var(--ds-primary); padding: 15px; border-radius: 8px; width: 100%; max-width: 380px; color: #fff; font-family: 'EB Garamond', serif; box-sizing: border-box;">
 <h3 style="color: var(--ds-accent); font-family: 'Cinzel', serif; margin-bottom: 10px; text-align: center; font-size: 1.2rem;">Configurar Meu Token</h3>
      
 <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
 <div>
 <label style="display: block; font-size: 0.8rem; color: #e6ca88; margin-bottom: 2px;">Tamanho:</label>
 <select id="token-tamanho-select" style="width: 100%; padding: 6px; background: var(--ds-sunken); color: #fff; border: 1px solid #4a3d24; border-radius: 4px; font-size: 0.85rem;">
 <option value="35">Pequeno</option>
 <option value="45" selected>Padrão</option>
 <option value="65">Médio</option>
 <option value="90">Gigante</option>
 </select>
 </div>
 <div>
 <label style="display: block; font-size: 0.8rem; color: #e6ca88; margin-bottom: 2px;">HP Máximo:</label>
 <input type="number" id="token-hp-input" value="50" style="width: 100%; padding: 6px; background: var(--ds-sunken); color: #fff; border: 1px solid #4a3d24; border-radius: 4px; font-size: 0.85rem; box-sizing: border-box;">
 </div>
 </div>
      ${worldTriggerAtivo() ? `<div style="display:grid; gap:7px; margin-bottom:10px; padding:9px; background:#08141e; border:1px solid #1e4f68; border-radius:5px;">
 <strong style="color:#69d3ff; font-size:.9rem;"> Configuração World Trigger</strong>
 <label style="color:#e6ca88; font-size:.85rem;">Squad
 <input id="wt-token-squad-input" type="text" maxlength="40" value="${escaparHTML(worldTriggerEstado.meuSquad || '')}" placeholder="Ex.: A-01" style="width:100%; margin-top:3px; padding:6px; background:var(--ds-sunken); color:#fff; border:1px solid #4a3d24; border-radius:4px; box-sizing:border-box;">
 </label>
 <label style="display:flex;align-items:center;gap:7px;color:#e6ca88;font-size:.85rem;"><input id="wt-token-bagworm" type="checkbox" ${worldTriggerEstado.bagworm?'checked':''} ${!worldTriggerEstado.triggersAtivos.some(x=>String(x).toLowerCase()==='bagworm')?'disabled':''}> Bagworm — fora do radar</label>
 <label style="display:flex;align-items:center;gap:7px;color:#e6ca88;font-size:.85rem;"><input id="wt-token-chameleon" type="checkbox" ${worldTriggerEstado.chameleon?'checked':''} ${!worldTriggerEstado.triggersAtivos.some(x=>String(x).toLowerCase()==='chameleon')?'disabled':''}> Chameleon — invisível</label>
 <div style="padding:7px;background:#071018;border:1px solid #1e4f68;border-radius:4px;"><strong style="color:#69d3ff;font-size:.82rem;"> Triggers da ficha</strong><div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:5px;">${(worldTriggerEstado.triggersAtivos||[]).length ? worldTriggerEstado.triggersAtivos.map(x=>`<span style="padding:4px 6px;border:1px solid #2d91bd;border-radius:4px;color:#d7f3ff;font-size:.78rem;">${escaparHTML(x)}</span>`).join('') : '<span style="color:#ffca70;font-size:.78rem;">Nenhum Trigger selecionado na ficha.</span>'}</div></div>
 </div>` : ''}

 <div style="margin-bottom: 8px;">
 <label style="display: block; font-size: 0.8rem; color: #e6ca88; margin-bottom: 2px;">Escolher Imagem:</label>
 <input type="hidden" id="token-url-escolhida" value="">
 <input type="hidden" id="token-imagem-storage-path" value="">
 <input type="hidden" id="token-imagem-bucket" value="">
 <input type="hidden" id="token-imagem-publico" value="true">
        ${imagensHtml}
 </div>

 <div style="margin-bottom: 12px;">
 <label style="display: block; font-size: 0.8rem; color: #e6ca88; margin-bottom: 2px;">Ou Link Direto:</label>
 <input type="text" id="token-url-input" placeholder="https://..." oninput="document.getElementById('token-url-escolhida').value=this.value; document.getElementById('token-imagem-storage-path').value=''; document.getElementById('token-imagem-bucket').value=''; document.getElementById('token-imagem-publico').value='true'" style="width: 100%; padding: 6px; background: var(--ds-sunken); color: #fff; border: 1px solid #4a3d24; border-radius: 4px; font-size: 0.85rem; box-sizing: border-box;">
 </div>

 <div style="display: flex; gap: 8px; justify-content: flex-end;">
 <button onclick="document.getElementById('modal-config-token').style.display='none'" style="background: var(--ds-border); color: #fff; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 0.85rem;">Cancelar</button>
 <button onclick="confirmarCriacaoToken()" style="background: var(--ds-primary); color: #fff; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-weight: bold; font-size: 0.85rem;">Salvar</button>
 </div>
 </div>
  `;
  modal.querySelectorAll('.opcao-img-token').forEach(el => {
    el.addEventListener('click', () => selecionarImgToken(el.dataset.url || '', el));
  });
  modal.style.display = 'flex';
}

function selecionarImgToken(url, elem) {
  document.querySelectorAll('.opcao-img-token').forEach(el => el.style.border = '2px solid transparent');
  elem.style.border = '2px solid var(--ds-accent)';
  document.getElementById('token-url-escolhida').value = url;
  const storagePath = elem.dataset.storagePath || '';
  const bucket = elem.dataset.publico === 'false' ? 'galeria-privada' : 'galeria';
  const pathInput = document.getElementById('token-imagem-storage-path');
  const bucketInput = document.getElementById('token-imagem-bucket');
  const publicoInput = document.getElementById('token-imagem-publico');
  if (pathInput) pathInput.value = storagePath;
  if (bucketInput) bucketInput.value = bucket;
  if (publicoInput) publicoInput.value = elem.dataset.publico === 'false' ? 'false' : 'true';
  document.getElementById('token-url-input').value = url;
}

function confirmarCriacaoToken() {
  const tamanho = parseInt(document.getElementById('token-tamanho-select').value) || 45;
  const hpMax = parseInt(document.getElementById('token-hp-input').value) || 50;
  const imagem = document.getElementById('token-url-escolhida').value.trim();
  const imagemStoragePath = document.getElementById('token-imagem-storage-path')?.value || '';
  const imagemBucket = document.getElementById('token-imagem-bucket')?.value || '';
  const imagemPublico = document.getElementById('token-imagem-publico')?.value !== 'false';
  if (worldTriggerAtivo()) {
    worldTriggerEstado.meuSquad = String(document.getElementById('wt-token-squad-input')?.value || '').trim() || obterMeuNickWT();
    worldTriggerEstado.bagworm = !!document.getElementById('wt-token-bagworm')?.checked && worldTriggerEstado.triggersAtivos.some(x=>String(x).toLowerCase()==='bagworm');
    worldTriggerEstado.chameleon = !!document.getElementById('wt-token-chameleon')?.checked && worldTriggerEstado.triggersAtivos.some(x=>String(x).toLowerCase()==='chameleon');
    salvarEstadoWorldTrigger();
  }
  document.getElementById('modal-config-token').style.display = 'none';
  
  executarAdicionarTokenMesa(tamanho, imagem, hpMax, hpMax, { storagePath: imagemStoragePath, bucket: imagemBucket, publico: imagemPublico });
}

async function executarAdicionarTokenMesa(tamanho = 45, imagem = '', hpMax = 50, hpAtual = 50, imagemMeta = {}) {
  const userNick = document.getElementById('user-nick-display')?.innerText || document.getElementById('auth-nick')?.value || 'Cavaleiro';
  const tokenID = 'token_' + (userNick.toLowerCase().replace(/[^a-z0-9]/g, '_'));

  if (worldTriggerAtivo()) { carregarEstadoWorldTrigger(); await carregarTriggersDaFichaWorldTrigger(); }
  criarElementoToken(tokenID, userNick, 10, 10, tamanho, imagem, hpAtual, hpMax, true, {
    squad: worldTriggerEstado.meuSquad,
    bagworm: worldTriggerEstado.bagworm,
    chameleon: worldTriggerEstado.chameleon,
    triggers: [...worldTriggerEstado.triggersAtivos], ownerNick: userNick, ownerUserId: window.usuarioAtualId || '', tipo:'player', imagemStoragePath: imagemMeta.storagePath || '', imagemBucket: imagemMeta.bucket || '', imagemPublico: imagemMeta.publico !== false
  });
  const tokenCriado = document.getElementById(tokenID);
  if (tokenCriado) await salvarTokenNoSupabase(tokenCriado);
  if (worldTriggerAtivo()) sincronizarTokensSquadWorldTrigger(10,10,tamanho);
  
  if (canalMesa) {
    canalMesa.send({
      type: 'broadcast',
      event: 'vtt_mover_token',
      payload: { id: tokenID, nome: userNick, x: 10, y: 10, tamanho, imagem: imagemMeta.storagePath ? '' : imagem, imagemStoragePath: imagemMeta.storagePath || '', imagemBucket: imagemMeta.bucket || '', imagemPublico: imagemMeta.publico !== false, hpAtual, hpMax, campanha_id: obterCampanhaIdAtual(), squad: worldTriggerEstado.meuSquad || '', bagworm: !!worldTriggerEstado.bagworm, chameleon: !!worldTriggerEstado.chameleon, triggers: [...worldTriggerEstado.triggersAtivos], ownerNick: userNick, ownerUserId: window.usuarioAtualId || '', tipo:'player' }
    });
  }
  atualizarBotaoTokenMapa();
  mostrarPopup('Token posicionado na Távola!');
}


function tokenImagemMetaDoElemento(token) {
  if (!token) return { storagePath: '', bucket: '', publico: true };
  return {
    storagePath: token.dataset.tokenImagemStoragePath || '',
    bucket: token.dataset.tokenImagemBucket || '',
    publico: token.dataset.tokenImagemPublico !== 'false'
  };
}

async function resolverImagemTokenURL(storagePath, bucket, publico = true, fallbackUrl = '') {
  if (!storagePath) return fallbackUrl || '';
  try {
    const nomeBucket = bucket || (publico ? 'galeria' : 'galeria-privada');
    if (nomeBucket === 'galeria' || publico) {
      const { data } = supabaseClient.storage.from(nomeBucket).getPublicUrl(storagePath);
      return data?.publicUrl || fallbackUrl || '';
    }
    const { data, error } = await supabaseClient.storage.from(nomeBucket).createSignedUrl(storagePath, 3600);
    if (!error && data?.signedUrl) return data.signedUrl;
  } catch (err) {
    console.warn('Não foi possível resolver imagem do token:', err);
  }
  return fallbackUrl || '';
}

async function aplicarImagemStorageAoToken(token, storagePath, bucket, publico = true, fallbackUrl = '') {
  if (!token || !storagePath || !supabaseClient) return;
  const url = await resolverImagemTokenURL(storagePath, bucket, publico, fallbackUrl);
  if (!url || !document.body.contains(token)) return;
  token.dataset.tokenImagemStoragePath = storagePath;
  token.dataset.tokenImagemBucket = bucket || (publico ? 'galeria' : 'galeria-privada');
  token.dataset.tokenImagemPublico = String(publico);
  token.dataset.tokenImagem = url;
  token.style.backgroundImage = `url(${url})`;
  token.style.backgroundSize = 'cover';
  token.style.backgroundPosition = 'center';
  token.innerText = '';
}

function tokenParaPersistencia(token) {
  if (!token) return null;
  const campanhaId = obterCampanhaIdAtual();
  if (!campanhaId) return null;
  const imagemMeta = tokenImagemMetaDoElemento(token);
  return {
    campanha_id: campanhaId,
    id: token.dataset.tokenId,
    nome: token.dataset.tokenNome || 'Personagem',
    owner_user_id: token.dataset.tokenOwnerUserId || window.usuarioAtualId || null,
    x: Number(token.dataset.tokenX ?? parseFloat(token.style.left) ?? 10),
    y: Number(token.dataset.tokenY ?? parseFloat(token.style.top) ?? 10),
    tamanho: Number(token.dataset.tokenTamanho) || 45,
    imagem_url: imagemMeta.storagePath ? null : (token.dataset.tokenImagem || null),
    imagem_storage_path: imagemMeta.storagePath || null,
    imagem_bucket: imagemMeta.storagePath ? (imagemMeta.bucket || (imagemMeta.publico ? 'galeria' : 'galeria-privada')) : null,
    imagem_publico: imagemMeta.publico,
    hp_atual: Number(token.dataset.tokenHpAtual) || 0,
    hp_max: Number(token.dataset.tokenHpMax) || 50,
    squad: token.dataset.tokenSquad || '',
    bagworm: token.dataset.tokenBagworm === 'true',
    chameleon: token.dataset.tokenChameleon === 'true',
    trion: token.dataset.tokenTrion || null,
    triggers: (() => { try { return JSON.parse(token.dataset.tokenTriggers || '[]'); } catch (err) { return []; } })(),
    owner_nick: token.dataset.tokenOwnerNick || '',
    tipo: token.dataset.tokenTipo || '',
    npc_index: token.dataset.tokenNpcIndex !== '' ? Number(token.dataset.tokenNpcIndex) : null,
    direcao: Number(token.dataset.tokenDirecao) || 0,
    angulo_visao: Number(token.dataset.tokenAnguloVisao) || 90,
    alcance_visao: Number(token.dataset.tokenAlcanceVisao) || 8,
    atualizado_em: new Date().toISOString()
  };
}

async function salvarTokenNoSupabase(token) {
  if (!supabaseClient || !token || !obterCampanhaIdAtual()) return;
  const registro = tokenParaPersistencia(token);
  if (!registro) return;
  let { error } = await supabaseClient.from('vtt_tokens').upsert(registro, { onConflict: 'campanha_id,id' });
  if (error && /direcao|angulo_visao|alcance_visao/.test(error.message || '')) {
    // sql-campo-visao-tokens.sql ainda nao aplicado: salva sem as colunas
    // novas (direcao vale na sessao/realtime) em vez de perder o token.
    const { direcao, angulo_visao, alcance_visao, ...semVisao } = registro;
    ({ error } = await supabaseClient.from('vtt_tokens').upsert(semVisao, { onConflict: 'campanha_id,id' }));
  }
  if (error) console.error('Erro ao persistir token:', error);
}

function agendarPersistenciaToken(token, imediato = false) {
  if (!token || !supabaseClient || !obterCampanhaIdAtual()) return;
  const id = `${obterCampanhaIdAtual()}:${token.dataset.tokenId}`;
  if (imediato) {
    const timer = timersPersistenciaTokens.get(id);
    if (timer) clearTimeout(timer);
    timersPersistenciaTokens.delete(id);
    salvarTokenNoSupabase(token);
    return;
  }
  const anterior = timersPersistenciaTokens.get(id);
  if (anterior) clearTimeout(anterior);
  const timer = setTimeout(() => {
    timersPersistenciaTokens.delete(id);
    salvarTokenNoSupabase(token);
  }, 250);
  timersPersistenciaTokens.set(id, timer);
}

async function carregarTokensCampanha(forcar = false) {
  if (!supabaseClient) return;
  const campanhaId = obterCampanhaIdAtual();
  const camada = document.getElementById('vtt-tokens-camada');
  if (!campanhaId || !camada) return;
  if (!forcar && MAMUS_STATE.tabletop.tokensLoadedCampaignId === campanhaId) return;
  if (carregandoTokensCampanhaId === campanhaId) return;
  carregandoTokensCampanhaId = campanhaId;
  try {
    const { data, error } = await supabaseClient
      .from('vtt_tokens')
      .select('*')
      .eq('campanha_id', campanhaId)
      .order('atualizado_em', { ascending: true });
    if (error) throw error;

    // Registros tipo 'tts_imagem' guardam a imagem manual que o mestre
    // definiu para um token da mesa ao vivo do Tabletop; nao sao tokens
    // do Mapa Tatico e nao devem ser desenhados aqui.
    const tokensDoMapa = (data || []).filter(t =>
      t.tipo !== 'tts_imagem' && t.tipo !== 'wt_efeito' && !String(t.id || '').startsWith('tts-guid:'));
    if (worldTriggerAtivo()) window.carregarEfeitosTriggerWT?.((data || []).filter(t => t.tipo === 'wt_efeito'));

    const idsDoBanco = new Set(tokensDoMapa.map(t => String(t.id)));
    Array.from(camada.querySelectorAll('.vtt-token')).forEach(el => {
      if (!idsDoBanco.has(String(el.dataset.tokenId || ''))) el.remove();
    });

    for (const t of tokensDoMapa) {
      const souDono = String(t.owner_nick || '').trim().toLowerCase() === obterMeuNickWT().trim().toLowerCase();
      const podeMover = souDono || ehMestreDaCampanhaAtual();
      const imagemInicial = t.imagem_storage_path ? '' : (t.imagem_url || '');
      const token = criarElementoToken(
        t.id, t.nome, Number(t.x), Number(t.y), Number(t.tamanho) || 45,
        imagemInicial, Number(t.hp_atual) || 0, Number(t.hp_max) || 50, podeMover,
        {
          ownerNick: t.owner_nick || '', tipo: t.tipo || '', npcIndex: t.npc_index,
          squad: t.squad || '', bagworm: !!t.bagworm, chameleon: !!t.chameleon,
          trion: t.trion ?? null, triggers: Array.isArray(t.triggers) ? t.triggers : [],
          imagemStoragePath: t.imagem_storage_path || '', imagemBucket: t.imagem_bucket || '', imagemPublico: t.imagem_publico !== false,
          direcao: t.direcao, anguloVisao: t.angulo_visao, alcanceVisao: t.alcance_visao
        }
      );
      if (token && t.imagem_storage_path) {
        aplicarImagemStorageAoToken(token, t.imagem_storage_path, t.imagem_bucket || '', t.imagem_publico !== false, t.imagem_url || '');
      }
    }
    MAMUS_STATE.tabletop.tokensLoadedCampaignId = campanhaId;
    atualizarBotaoTokenMapa();
  } catch (error) {
    console.error('Erro ao carregar tokens da campanha:', error);
    mostrarPopup('Não foi possível carregar os tokens desta campanha.');
  } finally {
    carregandoTokensCampanhaId = null;
  }
}

function limparEstadoPersistenciaTokens() {
  MAMUS_STATE.tabletop.tokensLoadedCampaignId = null;
  carregandoTokensCampanhaId = null;
  timersPersistenciaTokens.forEach(timer => clearTimeout(timer));
  timersPersistenciaTokens.clear();
}

function criarElementoToken(id, nome, x, y, tamanho = 45, imagem = '', hpAtual = 50, hpMax = 50, ehMeu = false, metadados = {}) {
  const camada = document.getElementById('vtt-tokens-camada');
  if (!camada) return;

  let token = document.getElementById(id);
  if (!token) {
    token = document.createElement('div');
    token.id = id;
    token.className = 'vtt-token';
    camada.appendChild(token);
  }

  token.dataset.tokenId = id;
  token.dataset.tokenNome = nome;
  token.dataset.tokenTamanho = tamanho;
  token.dataset.tokenImagem = imagem;
  token.dataset.tokenImagemStoragePath = metadados.imagemStoragePath ?? token.dataset.tokenImagemStoragePath ?? '';
  token.dataset.tokenImagemBucket = metadados.imagemBucket ?? token.dataset.tokenImagemBucket ?? '';
  token.dataset.tokenImagemPublico = String(metadados.imagemPublico !== undefined ? !!metadados.imagemPublico : token.dataset.tokenImagemPublico !== 'false');
  token.dataset.tokenHpAtual = hpAtual;
  token.dataset.tokenHpMax = hpMax;
  token.dataset.tokenX = x;
  token.dataset.tokenY = y;
  token.dataset.tokenSquad = metadados.squad !== undefined ? String(metadados.squad || '') : (token.dataset.tokenSquad || '');
  token.dataset.tokenBagworm = String(metadados.bagworm !== undefined ? !!metadados.bagworm : token.dataset.tokenBagworm === 'true');
  token.dataset.tokenChameleon = String(metadados.chameleon !== undefined ? !!metadados.chameleon : token.dataset.tokenChameleon === 'true');
  token.dataset.tokenTriggers = JSON.stringify(Array.isArray(metadados.triggers) ? metadados.triggers : (token.dataset.tokenTriggers ? JSON.parse(token.dataset.tokenTriggers) : []));
  token.dataset.tokenTrion = metadados.trion ?? token.dataset.tokenTrion ?? '';
  token.dataset.tokenOwnerNick = metadados.ownerNick ?? token.dataset.tokenOwnerNick ?? '';
  token.dataset.tokenOwnerUserId = metadados.ownerUserId ?? token.dataset.tokenOwnerUserId ?? window.usuarioAtualId ?? '';
  token.dataset.tokenTipo = metadados.tipo ?? token.dataset.tokenTipo ?? '';
  token.dataset.tokenNpcIndex = metadados.npcIndex != null ? String(metadados.npcIndex) : (token.dataset.tokenNpcIndex || '');
  const visaoToken = normalizarVisaoToken({
    direcao: metadados.direcao !== undefined && metadados.direcao !== null ? metadados.direcao : token.dataset.tokenDirecao,
    angulo: metadados.anguloVisao !== undefined && metadados.anguloVisao !== null ? metadados.anguloVisao : token.dataset.tokenAnguloVisao,
    alcance: metadados.alcanceVisao !== undefined && metadados.alcanceVisao !== null ? metadados.alcanceVisao : token.dataset.tokenAlcanceVisao
  });
  token.dataset.tokenDirecao = visaoToken.direcao;
  token.dataset.tokenAnguloVisao = visaoToken.angulo;
  token.dataset.tokenAlcanceVisao = visaoToken.alcance;
  token.style.setProperty('--fov-dir', `${visaoToken.direcao}deg`);

  token.style.width = `${tamanho}px`;
  token.style.height = `${tamanho}px`;
  token.style.borderRadius = '50%';
  token.style.position = 'absolute';
  token.style.transform = 'translate(-50%, -50%)';
  token.style.cursor = 'grab';
  token.style.boxShadow = '0 2px 6px rgba(0,0,0,0.6)';
  token.style.border = '2px solid var(--ds-accent)';
  token.style.display = 'flex';
  token.style.alignItems = 'center';
  token.style.justifyContent = 'center';
  token.style.fontWeight = 'bold';
  token.style.fontSize = '0.75rem';
  token.style.color = '#fff';
  token.style.overflow = 'visible';
  token.style.touchAction = 'none';
  token.style.pointerEvents = 'auto';
  token.style.zIndex = '5';

  if (imagem) {
    token.style.backgroundImage = `url(${imagem})`;
    token.style.backgroundSize = 'cover';
    token.style.backgroundPosition = 'center';
    token.innerText = '';
  } else {
    token.style.backgroundImage = 'none';
    token.style.backgroundColor = 'var(--ds-surface)';
    token.innerText = String(nome || '').substring(0, 3).toUpperCase();
  }

  token.style.left = `${x}%`;
  token.style.top = `${y}%`;

  let hpTag = token.querySelector('.vtt-token-hp');
  if (!hpTag) {
    hpTag = document.createElement('div');
    hpTag.className = 'vtt-token-hp';
    hpTag.style.cssText = 'position: absolute; bottom: -16px; left: 50%; transform: translateX(-50%); background: var(--ds-sunken); border: 1px solid #4a3d24; color: var(--ds-accent); font-size: 0.6rem; padding: 1px 4px; border-radius: 4px; white-space: nowrap; pointer-events: none; font-family: sans-serif; font-weight: bold;';
    token.appendChild(hpTag);
  }
  if (!token.querySelector('.vtt-token-direcao')) {
    const seta = document.createElement('span');
    seta.className = 'vtt-token-direcao';
    seta.setAttribute('aria-hidden', 'true');
    token.appendChild(seta);
  }
  hpTag.innerText = `${hpAtual}/${hpMax}`;
  hpTag.style.color = hpAtual <= (hpMax * 0.25) ? 'var(--ds-primary)' : (hpAtual <= (hpMax * 0.5) ? '#ffab40' : 'var(--ds-accent)');
  if (!worldTriggerAtivo()) atualizarVisibilidadeTokensVisao();
  if (worldTriggerAtivo()) {
    registrarTokenNoRadarWT(id, nome, x, y, token.dataset.tokenSquad, token.dataset.tokenBagworm === 'true', token.dataset.tokenChameleon === 'true', token.dataset.tokenTrion || null, JSON.parse(token.dataset.tokenTriggers || '[]'));
    aplicarVisibilidadeTokenWT(token);
  }

  // O listener é instalado apenas uma vez. Antes, cada atualização realtime
  // adicionava novos listeners ao window, causando atraso e movimento pesado.
  if ((ehMeu || ehMestreDaCampanhaAtual()) && !token.dataset.arrastoConfigurado) {
    token.dataset.arrastoConfigurado = 'true';
    ativarArrastoToken(token);
  }
  return token;
}

function obterCoordenadasTokenPeloCursor(clientX, clientY) {
  const scaler = document.getElementById('vtt-mapa-scaler');
  const canvas = document.getElementById('vtt-canvas');
  if (!scaler || !canvas) return null;

  const rect = scaler.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  // Usa a caixa REAL do elemento já transformado. Assim o cálculo acompanha
  // zoom e pan e o token fica exatamente sob o cursor.
  let x = ((clientX - rect.left) / rect.width) * 100;
  let y = ((clientY - rect.top) / rect.height) * 100;

  return {
    x: Math.max(0, Math.min(100, x)),
    y: Math.max(0, Math.min(100, y))
  };
}

function atualizarPosicaoTokenLocal(token, x, y) {
  token.style.left = `${x}%`;
  token.style.top = `${y}%`;
  token.dataset.tokenX = x;
  token.dataset.tokenY = y;
  if (worldTriggerAtivo()) {
    registrarTokenNoRadarWT(token.dataset.tokenId, token.dataset.tokenNome, x, y, token.dataset.tokenSquad, token.dataset.tokenBagworm === 'true', token.dataset.tokenChameleon === 'true', token.dataset.tokenTrion || null, (() => { try { return JSON.parse(token.dataset.tokenTriggers || '[]'); } catch (err) { return []; } })());
  }
  agendarPersistenciaToken(token, false);
}

function transmitirMovimentoToken(token, x, y) {
  if (!canalMesa) return;

  const agora = performance.now();
  const ultimo = Number(token.dataset.ultimoBroadcast || 0);
  const intervalo = 35;

  token.dataset.broadcastX = x;
  token.dataset.broadcastY = y;

  if (agora - ultimo < intervalo) {
    if (!token._broadcastAgendado) {
      token._broadcastAgendado = requestAnimationFrame(() => {
        token._broadcastAgendado = null;
        const bx = Number(token.dataset.broadcastX);
        const by = Number(token.dataset.broadcastY);
        transmitirMovimentoToken(token, bx, by);
      });
    }
    return;
  }

  token.dataset.ultimoBroadcast = String(agora);

  canalMesa.send({
    type: 'broadcast',
    event: 'vtt_mover_token',
    payload: {
      id: token.dataset.tokenId,
      nome: token.dataset.tokenNome,
      x,
      y,
      tamanho: Number(token.dataset.tokenTamanho) || 45,
      imagem: token.dataset.tokenImagemStoragePath ? '' : (token.dataset.tokenImagem || ''),
      imagemStoragePath: token.dataset.tokenImagemStoragePath || '',
      imagemBucket: token.dataset.tokenImagemBucket || '',
      imagemPublico: token.dataset.tokenImagemPublico !== 'false',
      hpAtual: Number(token.dataset.tokenHpAtual) || 0,
      hpMax: Number(token.dataset.tokenHpMax) || 50,
      campanha_id: obterCampanhaIdAtual(),
      squad: token.dataset.tokenSquad || '',
      bagworm: token.dataset.tokenBagworm === 'true',
      chameleon: token.dataset.tokenChameleon === 'true',
      trion: token.dataset.tokenTrion || null,
      triggers: (() => { try { return JSON.parse(token.dataset.tokenTriggers || '[]'); } catch (err) { return []; } })(),
      ownerNick: token.dataset.tokenOwnerNick || '',
      ownerUserId: token.dataset.tokenOwnerUserId || '',
      tipo: token.dataset.tokenTipo || '',
      npcIndex: token.dataset.tokenNpcIndex !== '' ? Number(token.dataset.tokenNpcIndex) : null,
      direcao: Number(token.dataset.tokenDirecao) || 0,
      anguloVisao: Number(token.dataset.tokenAnguloVisao) || 90,
      alcanceVisao: Number(token.dataset.tokenAlcanceVisao) || 8
    }
  });
}

function ativarArrastoToken(token) {
  let arrastando = false;
  let moveuDeFato = false;
  let ponteiroAtivo = null;
  let ultimoX = 0;
  let ultimoY = 0;

  const iniciarArrasto = (e) => {
    if (typeof VTT_FERRAMENTAS !== 'undefined' && VTT_FERRAMENTAS.ferramenta !== 'mover') return;
    // Apenas botão esquerdo no mouse.
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    token.dataset.jaSelecionado = token.classList.contains('vtt-token-selecionado') ? '1' : '';
    selecionarTokenMapa(token);

    arrastando = true;
    moveuDeFato = false;
    ponteiroAtivo = e.pointerId;
    ultimoX = e.clientX;
    ultimoY = e.clientY;

    token.setPointerCapture?.(e.pointerId);
    token.style.cursor = 'grabbing';
    token.classList.add('arrastando');

    e.stopPropagation();
    e.preventDefault();
  };

  const mover = (e) => {
    if (!arrastando) return;
    if (ponteiroAtivo !== null && e.pointerId !== ponteiroAtivo) return;

    // Ignora microscopicamente o mesmo ponto e reduz trabalho desnecessário.
    if (e.clientX === ultimoX && e.clientY === ultimoY) return;
    ultimoX = e.clientX;
    ultimoY = e.clientY;

    const pos = obterCoordenadasTokenPeloCursor(e.clientX, e.clientY);
    if (!pos) return;

    moveuDeFato = true;
    const posAnterior = { x: Number(token.dataset.tokenX), y: Number(token.dataset.tokenY) };
    // World Trigger em partida: orcamento de movimento + parede.
    let destinoArrasto = pos;
    if (typeof validarMovimentoWT === 'function' && worldTriggerAtivo()) {
      const validacao = validarMovimentoWT(token, posAnterior, pos);
      destinoArrasto = { x: validacao.x, y: validacao.y };
    }
    atualizarPosicaoTokenLocal(token, destinoArrasto.x, destinoArrasto.y);
    const scalerArrasto = document.getElementById('vtt-mapa-scaler');
    if (scalerArrasto && Number.isFinite(posAnterior.x)) {
      const dxPx = (destinoArrasto.x - posAnterior.x) / 100 * (scalerArrasto.clientWidth || 1);
      const dyPx = (destinoArrasto.y - posAnterior.y) / 100 * (scalerArrasto.clientHeight || 1);
      if (Math.hypot(dxPx, dyPx) > 6) definirDirecaoTokenVisao(token, Math.atan2(dyPx, dxPx) * 180 / Math.PI, false);
    }
    agendarDesenhoVisaoLimitada();
    transmitirMovimentoToken(token, destinoArrasto.x, destinoArrasto.y);

    e.stopPropagation();
    e.preventDefault();
  };

  const pararArrasto = (e) => {
    if (!arrastando) return;
    if (ponteiroAtivo !== null && e.pointerId !== ponteiroAtivo) return;

    arrastando = false;
    token.releasePointerCapture?.(ponteiroAtivo);
    ponteiroAtivo = null;
    token.style.cursor = 'grab';
    token.classList.remove('arrastando');

    if (!moveuDeFato && token.dataset.jaSelecionado !== '1') {
      selecionarTokenMapa(token);
    } else if (!moveuDeFato) {
      const nome = token.dataset.tokenNome || 'Personagem';
      let hpAtual = Number(token.dataset.tokenHpAtual) || 0;
      const hpMax = Number(token.dataset.tokenHpMax) || 50;

      const novoHpStr = prompt(`Gerenciar HP de ${nome} (${hpAtual}/${hpMax}):\nDigite o novo valor ou ajuste com + / - (ex: -5, +5):`, hpAtual);
      if (novoHpStr !== null) {
        const valorTrim = novoHpStr.trim();
        let calculado = hpAtual;

        if (valorTrim.startsWith('+') || valorTrim.startsWith('-')) {
          calculado = Math.max(0, Math.min(hpMax, hpAtual + (parseInt(valorTrim, 10) || 0)));
        } else {
          calculado = Math.max(0, Math.min(hpMax, parseInt(valorTrim, 10) || 0));
        }

        hpAtual = calculado;
        token.dataset.tokenHpAtual = String(hpAtual);

        const hpTag = token.querySelector('.vtt-token-hp');
        if (hpTag) {
          hpTag.innerText = `${hpAtual}/${hpMax}`;
          hpTag.style.color = hpAtual <= (hpMax * 0.25) ? 'var(--ds-primary)' : (hpAtual <= (hpMax * 0.5) ? '#ffab40' : 'var(--ds-accent)');
        }

        const x = parseFloat(token.style.left) || 0;
        const y = parseFloat(token.style.top) || 0;
        transmitirMovimentoToken(token, x, y);
        agendarPersistenciaToken(token, true);
        mostrarPopup(`HP de ${nome} atualizado: ${hpAtual}/${hpMax}`);
      }
    }

    agendarPersistenciaToken(token, true);
    atualizarTokensSobFogVTT();
    e.stopPropagation();
    e.preventDefault();
  };

  token.addEventListener('pointerdown', iniciarArrasto);
  token.addEventListener('pointermove', mover);
  token.addEventListener('pointerup', pararArrasto);
  token.addEventListener('pointercancel', pararArrasto);
}

// --- CONTROLE DE MODO IMERSIVO E ESPAÇO DO MAPA ---
function alternarModoImersivoMapa() {
  const abaMapa = document.getElementById('aba-mapa');
  const alvoTelaCheia = abaMapa || document.documentElement;
  if (document.fullscreenElement) {
    document.exitFullscreen?.().catch?.(() => {});
  } else if (alvoTelaCheia.requestFullscreen) {
    Promise.resolve(alvoTelaCheia.requestFullscreen({ navigationUI: 'hide' }))
      .catch(() => Promise.resolve(alvoTelaCheia.requestFullscreen()).catch(() => {
        mostrarPopup('Este navegador não liberou tela cheia; modo maximizado ativo.');
      }));
  }
  MAMUS_STATE.tabletop.immersive = !MAMUS_STATE.tabletop.immersive;
  const topo = document.getElementById('topo-geral');
  const painelMestre = document.getElementById('painel-upload-mestre');
  const canvas = document.getElementById('vtt-canvas');
  const btn = document.getElementById('btn-modo-imersivo');

  if (MAMUS_STATE.tabletop.immersive) {
    if (topo) topo.style.display = 'none';
    if (painelMestre) painelMestre.removeAttribute('open');
    if (canvas) canvas.style.height = '80vh';
    if (btn) {
      btn.innerText = 'Restaurar Interface';
      btn.style.background = 'var(--ds-accent)';
      btn.style.color = 'var(--ds-sunken)';
    }
    mostrarPopup('Modo Imersivo: Interface recolhida!');
  } else {
    if (topo) topo.style.display = 'block';
    if (canvas) canvas.style.height = '55vh';
    if (btn) {
      btn.innerText = 'Tela cheia';
      btn.style.background = 'var(--ds-primary)';
      btn.style.color = '#fff';
    }
    mostrarPopup('Interface restaurada.');
  }
}

// --- SISTEMA DE TOASTS ---
function mostrarPopup(texto) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.style.cssText = 'position: fixed; top: 10px; right: 10px; z-index: 99999; display: flex; flex-direction: column; gap: 5px;';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.style.cssText = 'background: var(--ds-surface); color: #fff; border: 1px solid var(--ds-primary); padding: 8px 12px; border-radius: 6px; font-size: 0.85rem; box-shadow: 0 4px 12px rgba(0,0,0,0.5); display: flex; align-items: center; gap: 8px;';
  const icone = document.createElement('span');
  icone.textContent = '';
  const mensagem = document.createElement('span');
  mensagem.textContent = texto;
  toast.append(icone, mensagem);
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}




// --- CAMPO DE VISAO DOS TOKENS ---
// Cada token enxerga um cone: direcao (graus, 0 = direita, sentido
// horario na tela), angulo (30-360, padrao 90) e alcance em casas
// (padrao 8). Com a visao limitada ligada (padrao no World Trigger,
// desligado nos outros sistemas ate o mestre ligar), o player so ve
// mapa/tokens/efeitos dentro do cone do token dele (e do squad, no
// WT); fora fica escuro. Mestre ve tudo e tem previa do player.
const VISAO_TOKEN = { ligado: null, preview: false, previewTokenId: null };
let visaoDesenhoAgendado = false;

function visaoLimitadaAtiva() {
  if (VISAO_TOKEN.ligado !== null) return !!VISAO_TOKEN.ligado;
  return typeof worldTriggerAtivo === 'function' && worldTriggerAtivo();
}
function normalizarVisaoToken(v) {
  v = v || {};
  let direcao = Number(v.direcao);
  if (!Number.isFinite(direcao)) direcao = 0;
  direcao = ((direcao % 360) + 360) % 360;
  let angulo = Number(v.angulo);
  if (!Number.isFinite(angulo) || angulo <= 0) angulo = 90;
  angulo = Math.max(30, Math.min(360, angulo));
  let alcance = Number(v.alcance);
  if (!Number.isFinite(alcance) || alcance <= 0) {
    alcance = (typeof worldTriggerEstado !== 'undefined' && Number(worldTriggerEstado.campoVisaoCelulas)) || 8;
  }
  alcance = Math.max(2, Math.min(20, alcance));
  return { direcao, angulo, alcance };
}
function visaoDoToken(token) {
  if (!token) return normalizarVisaoToken(null);
  if (token.dataset) return normalizarVisaoToken({
    direcao: token.dataset.tokenDirecao, angulo: token.dataset.tokenAnguloVisao, alcance: token.dataset.tokenAlcanceVisao
  });
  return normalizarVisaoToken({ direcao: token.direcao, angulo: token.anguloVisao ?? token.angulo_visao, alcance: token.alcanceVisao ?? token.alcance_visao });
}
function diferencaAngularVisao(a, b) {
  let d = Math.abs(((a - b) % 360 + 360) % 360);
  return d > 180 ? 360 - d : d;
}
// origem/ponto em % do mapa; dims em px do scaler + tamanho da casa.
function pontoDentroVisaoToken(origem, ponto, dims) {
  if (!origem || !ponto || !dims?.largura || !dims?.altura) return false;
  const visao = normalizarVisaoToken(origem);
  const dxPx = (Number(ponto.x) - Number(origem.x)) / 100 * dims.largura;
  const dyPx = (Number(ponto.y) - Number(origem.y)) / 100 * dims.altura;
  const distCasas = Math.hypot(dxPx, dyPx) / Math.max(1, dims.grid || 45);
  if (distCasas > visao.alcance) return false;
  if (distCasas < 0.6 || visao.angulo >= 360) return true;
  const anguloPonto = Math.atan2(dyPx, dxPx) * 180 / Math.PI;
  return diferencaAngularVisao(anguloPonto, visao.direcao) <= visao.angulo / 2;
}
function dimensoesVisaoMapa() {
  const scaler = document.getElementById('vtt-mapa-scaler');
  if (!scaler) return null;
  const largura = scaler.clientWidth, altura = scaler.clientHeight;
  if (!largura || !altura) return null;
  return { largura, altura, grid: MAMUS_STATE.tabletop.gridSize || 45 };
}
function tokenEhMeuVisao(token) {
  const nick = (typeof obterMeuNickWT === 'function' ? obterMeuNickWT() : '').trim().toLowerCase();
  if (nick && String(token?.dataset?.tokenNome || '').trim().toLowerCase() === nick) return true;
  if (nick && String(token?.dataset?.tokenOwnerNick || '').trim().toLowerCase() === nick) return true;
  return !!(window.usuarioAtualId && token?.dataset?.tokenOwnerUserId && token.dataset.tokenOwnerUserId === window.usuarioAtualId);
}
// Tokens cujos cones o player usa: o dele e, no WT, os do squad dele.
function tokensOrigemVisao() {
  const tokens = Array.from(document.querySelectorAll('.vtt-token'));
  if (VISAO_TOKEN.preview && VISAO_TOKEN.previewTokenId) {
    const alvo = tokens.find(t => t.dataset.tokenId === VISAO_TOKEN.previewTokenId);
    if (alvo) return [alvo];
  }
  const meus = tokens.filter(tokenEhMeuVisao);
  if (typeof worldTriggerAtivo === 'function' && worldTriggerAtivo()
      && typeof ehTokenDoMeuSquad === 'function') {
    tokens.forEach(t => { if (!meus.includes(t) && ehTokenDoMeuSquad(t)) meus.push(t); });
  }
  return meus;
}
function pontoVisivelParaMim(x, y) {
  if (!visaoLimitadaAtiva()) return true;
  if (ehMestreDaCampanhaAtual() && !VISAO_TOKEN.preview) return true;
  const dims = dimensoesVisaoMapa();
  if (!dims) return true;
  return tokensOrigemVisao().some(t => pontoDentroVisaoToken(
    { x: Number(t.dataset.tokenX), y: Number(t.dataset.tokenY), ...visaoDoToken(t) }, { x, y }, dims));
}
function tokenSelecionadoVisao() {
  const sel = MAMUS_STATE.tabletop.lastInteractedToken;
  if (sel && document.contains(sel) && (ehMestreDaCampanhaAtual() || tokenEhMeuVisao(sel))) return sel;
  return tokensOrigemVisao()[0] || null;
}
function definirDirecaoTokenVisao(token, direcao, persistir = true) {
  if (!token) return;
  const visao = normalizarVisaoToken({ ...visaoDoToken(token), direcao });
  token.dataset.tokenDirecao = visao.direcao;
  token.style.setProperty('--fov-dir', `${visao.direcao}deg`);
  if (persistir) {
    transmitirMovimentoToken(token, Number(token.dataset.tokenX) || 0, Number(token.dataset.tokenY) || 0);
    agendarPersistenciaToken(token, true);
  }
  agendarDesenhoVisaoLimitada();
  if (typeof agendarRecalculoVisibilidadeWT === 'function') agendarRecalculoVisibilidadeWT();
}
function aplicarVisaoNoTokenSelecionado(campo, valor) {
  const token = tokenSelecionadoVisao();
  if (!token) return mostrarPopup('Coloque seu token no mapa primeiro para ajustar o campo de visão.');
  const visao = normalizarVisaoToken({ ...visaoDoToken(token), [campo]: valor });
  token.dataset.tokenDirecao = visao.direcao;
  token.dataset.tokenAnguloVisao = visao.angulo;
  token.dataset.tokenAlcanceVisao = visao.alcance;
  token.style.setProperty('--fov-dir', `${visao.direcao}deg`);
  transmitirMovimentoToken(token, Number(token.dataset.tokenX) || 0, Number(token.dataset.tokenY) || 0);
  agendarPersistenciaToken(token, false);
  sincronizarControlesVisao();
  agendarDesenhoVisaoLimitada();
  if (typeof agendarRecalculoVisibilidadeWT === 'function') agendarRecalculoVisibilidadeWT();
}
function girarTokenVisao(delta) {
  const token = tokenSelecionadoVisao();
  if (!token) return mostrarPopup('Coloque seu token no mapa primeiro para girar.');
  definirDirecaoTokenVisao(token, visaoDoToken(token).direcao + Number(delta || 0));
}
window.girarTokenVisao = girarTokenVisao;
function definirAnguloVisaoToken(valor) { aplicarVisaoNoTokenSelecionado('angulo', Number(valor)); }
window.definirAnguloVisaoToken = definirAnguloVisaoToken;
function definirAlcanceVisaoToken(valor) {
  aplicarVisaoNoTokenSelecionado('alcance', Number(valor));
  if (typeof worldTriggerAtivo === 'function' && worldTriggerAtivo()) {
    worldTriggerEstado.campoVisaoCelulas = Math.max(3, Math.min(20, Number(valor) || 8));
    salvarEstadoWorldTrigger();
    const label = document.getElementById('wt-fov-label');
    if (label) label.textContent = `${worldTriggerEstado.campoVisaoCelulas}c`;
    const range = document.getElementById('wt-fov-range');
    if (range) range.value = worldTriggerEstado.campoVisaoCelulas;
  }
}
window.definirAlcanceVisaoToken = definirAlcanceVisaoToken;
function sincronizarControlesVisao() {
  const token = tokenSelecionadoVisao();
  const visao = visaoDoToken(token);
  const ang = document.getElementById('vtt-visao-angulo');
  const angLabel = document.getElementById('vtt-visao-angulo-label');
  const alc = document.getElementById('vtt-visao-alcance');
  const alcLabel = document.getElementById('vtt-visao-alcance-label');
  if (ang) ang.value = visao.angulo;
  if (angLabel) angLabel.textContent = `${Math.round(visao.angulo)}°`;
  if (alc) alc.value = visao.alcance;
  if (alcLabel) alcLabel.textContent = `${Math.round(visao.alcance)}c`;
  const ligada = document.getElementById('vtt-visao-limitada');
  if (ligada) ligada.checked = visaoLimitadaAtiva();
  const previa = document.getElementById('vtt-visao-previa');
  if (previa) previa.setAttribute('aria-pressed', String(!!VISAO_TOKEN.preview));
}
async function alternarVisaoLimitadaCampanha(ligado) {
  if (!ehMestreDaCampanhaAtual()) return;
  VISAO_TOKEN.ligado = !!ligado;
  if (!ligado) VISAO_TOKEN.preview = false;
  transmitirVTT('vtt_visao_config', { ligado: !!ligado });
  if (supabaseClient && obterCampanhaIdAtual()) {
    const { error } = await supabaseClient.from('mapas')
      .update({ visao_limitada: !!ligado }).eq('campanha_id', obterCampanhaIdAtual());
    if (error && /visao_limitada/.test(error.message || '')) {
      mostrarPopup('Visão limitada vale agora para quem está online; persistir exige aplicar sql-campo-visao-tokens.sql.');
    } else if (error) mostrarPopup('Não salvou a visão limitada: ' + error.message);
  }
  mostrarPopup(ligado ? 'Visão limitada ligada: player só vê dentro do cone do token.' : 'Visão limitada desligada: todo mundo vê o mapa inteiro.');
  sincronizarControlesVisao();
  desenharVisaoLimitadaVTT();
  if (typeof atualizarVisibilidadeTodosTokensWT === 'function') atualizarVisibilidadeTodosTokensWT();
  atualizarVisibilidadeTokensVisao();
}
window.alternarVisaoLimitadaCampanha = alternarVisaoLimitadaCampanha;
function aplicarConfigVisaoRecebida(cfg) {
  if (typeof cfg?.ligado !== 'boolean') return;
  VISAO_TOKEN.ligado = cfg.ligado;
  if (!cfg.ligado) VISAO_TOKEN.preview = false;
  sincronizarControlesVisao();
  desenharVisaoLimitadaVTT();
  if (typeof atualizarVisibilidadeTodosTokensWT === 'function') atualizarVisibilidadeTodosTokensWT();
  atualizarVisibilidadeTokensVisao();
}
window.aplicarConfigVisaoRecebida = aplicarConfigVisaoRecebida;
function alternarPreviaVisaoPlayer() {
  if (!ehMestreDaCampanhaAtual()) return;
  if (!VISAO_TOKEN.preview) {
    const sel = MAMUS_STATE.tabletop.lastInteractedToken;
    const todos = Array.from(document.querySelectorAll('.vtt-token'));
    const candidatos = todos
      .filter(t => String(t.dataset.tokenOwnerNick || '').trim().toLowerCase() !== obterMeuNickWT().trim().toLowerCase());
    const alvo = (sel && document.contains(sel)) ? sel
      : (candidatos[0] || (typeof meuTokenNoMapa === 'function' ? meuTokenNoMapa() : null) || todos[0]);
    if (!alvo) return mostrarPopup('Nenhum token no mapa para prévia. Adicione um token primeiro.');
    VISAO_TOKEN.previewTokenId = alvo.dataset.tokenId;
    VISAO_TOKEN.preview = true;
    selecionarTokenMapa(alvo); mostrarPopup(`Prévia do player: vendo como ${alvo.dataset.tokenNome || 'player'} (referência).`);
  } else {
    VISAO_TOKEN.preview = false;
    VISAO_TOKEN.previewTokenId = null;
    mostrarPopup('Prévia desligada: visão do mestre.');
  }
  sincronizarControlesVisao();
  desenharVisaoLimitadaVTT();
  if (typeof atualizarVisibilidadeTodosTokensWT === 'function') atualizarVisibilidadeTodosTokensWT();
  atualizarVisibilidadeTokensVisao();
}
window.alternarPreviaVisaoPlayer = alternarPreviaVisaoPlayer;
// Fora do WT: token fora do cone some para o player (o WT tem a
// regra propria com squad/Bagworm/Chameleon/scan).
function atualizarVisibilidadeTokensVisao() {
  if (typeof worldTriggerAtivo === 'function' && worldTriggerAtivo()) return;
  document.querySelectorAll('.vtt-token').forEach(token => {
    const meu = tokenEhMeuVisao(token);
    const visivel = meu || pontoVisivelParaMim(Number(token.dataset.tokenX), Number(token.dataset.tokenY));
    token.style.visibility = visivel ? 'visible' : 'hidden';
    token.style.opacity = visivel ? '1' : '0';
    token.style.pointerEvents = visivel ? 'auto' : 'none';
  });
}
function agendarDesenhoVisaoLimitada() {
  if (visaoDesenhoAgendado) return;
  visaoDesenhoAgendado = true;
  requestAnimationFrame(() => {
    visaoDesenhoAgendado = false;
    desenharVisaoLimitadaVTT();
    atualizarVisibilidadeTokensVisao();
  });
}
function desenharVisaoLimitadaVTT() {
  const canvas = prepararCanvasVTT('vtt-visao-camada');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!visaoLimitadaAtiva()) return;
  const dims = dimensoesVisaoMapa();
  if (!dims) return;
  const escalaX = canvas.width / dims.largura, escalaY = canvas.height / dims.altura;
  const origens = (ehMestreDaCampanhaAtual() && !VISAO_TOKEN.preview)
    ? Array.from(document.querySelectorAll('.vtt-token'))
    : tokensOrigemVisao();
  const cones = origens.map(t => ({
    x: Number(t.dataset.tokenX) / 100 * canvas.width,
    y: Number(t.dataset.tokenY) / 100 * canvas.height,
    ...visaoDoToken(t)
  })).filter(c => Number.isFinite(c.x) && Number.isFinite(c.y));
  const tracarCone = (c) => {
    const raio = c.alcance * dims.grid * escalaX;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    if (c.angulo >= 360) ctx.arc(c.x, c.y, raio, 0, Math.PI * 2);
    else ctx.arc(c.x, c.y, raio, (c.direcao - c.angulo / 2) * Math.PI / 180, (c.direcao + c.angulo / 2) * Math.PI / 180);
    ctx.closePath();
  };
  if (ehMestreDaCampanhaAtual() && !VISAO_TOKEN.preview) {
    // Mestre ve tudo: cone so como contorno translucido.
    const cor = getComputedStyle(document.documentElement).getPropertyValue('--ds-accent').trim() || '#c5a059';
    ctx.strokeStyle = cor; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5;
    cones.forEach(c => { tracarCone(c); ctx.stroke(); });
    ctx.globalAlpha = 1;
    return;
  }
  // Player (ou previa): escuro fora do cone, recorte dentro.
  ctx.fillStyle = 'rgba(2,6,12,0.92)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'destination-out';
  cones.forEach(c => {
    tracarCone(c); ctx.fill();
    ctx.beginPath(); ctx.arc(c.x, c.y, dims.grid * 0.9 * escalaX, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalCompositeOperation = 'source-over';
  const cor = getComputedStyle(document.documentElement).getPropertyValue('--ds-accent').trim() || '#c5a059';
  ctx.strokeStyle = cor; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.5;
  cones.forEach(c => { tracarCone(c); ctx.stroke(); });
  ctx.globalAlpha = 1;
}
window.desenharVisaoLimitadaVTT = desenharVisaoLimitadaVTT;
document.addEventListener('keydown', (event) => {
  if (event.repeat || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  if (!document.getElementById('vtt-canvas')) return;
  const tecla = String(event.key || '').toLowerCase();
  if (tecla === 'q') girarTokenVisao(-15);
  else if (tecla === 'e') girarTokenVisao(15);
});

// --- FERRAMENTAS DO MAPA NORMAL (VTT do site, sem Tabletop) ---
// Mover/Ping/Régua/Área para todos; caneta de fog só mestre.
// Fog aqui é pintura no canvas do site (esconder/revelar), nunca
// objeto/placa no Tabletop. Traços persistem em mapas.fog (jsonb)
// e viajam pelo canal privado da campanha.
const VTT_FERRAMENTAS = {
  ferramenta: 'mover', // mover | ping | regua | area | fog
  areaForma: 'circulo', // circulo | cone | linha
  areaAtual: null,      // {forma,x,y,x2,y2} em % do mapa
  reguaAtual: null,     // {x,y,x2,y2} em % do mapa
  fogModo: 'esconder',  // esconder | revelar
  fogRaio: 6,           // % da largura do mapa
  fogTracos: [],        // [{modo,raio,pontos:[[x,y],...]}] em %
  mapaId: null,
  fogSqlAvisado: false,
  fogSalvarTimer: null
};

window.VTT_FERRAMENTAS = VTT_FERRAMENTAS;

function alternarToolbarVTT(forcarAberta) {
  const barra = document.getElementById('vtt-toolbar');
  if (!barra) return;
  const recolher = typeof forcarAberta === 'boolean' ? !forcarAberta : !barra.classList.contains('recolhida');
  barra.classList.toggle('recolhida', recolher);
  const botao = barra.querySelector('.vtt-toolbar-alternar');
  if (botao) {
    botao.setAttribute('aria-expanded', recolher ? 'false' : 'true');
    botao.setAttribute('aria-label', recolher ? 'Mostrar ferramentas do mapa' : 'Recolher ferramentas do mapa');
    botao.textContent = recolher ? 'Ferramentas' : '‹';
  }
  try { localStorage.setItem('mamus_vtt_toolbar_recolhida', recolher ? '1' : '0'); } catch (e) {}
}
window.alternarToolbarVTT = alternarToolbarVTT;

// Dados recolhiveis sobre o mapa, como no ao vivo: pilula pequena no
// canto, sem barra de pagina roubando altura do mapa.
function resgatarDadosMapa(container) {
  const dados = document.querySelector('.mapa-dados-barra');
  if (dados && container && container.contains(dados)) container.after(dados);
}
function montarDadosSobreMapa() {
  const palco = document.querySelector('#container-mapa .vtt-mapa-palco');
  const dados = document.querySelector('.mapa-dados-barra');
  if (!palco || !dados) return;
  if (!dados.querySelector('.mapa-dados-alternar')) {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'mapa-dados-alternar';
    botao.setAttribute('aria-expanded', 'false');
    botao.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.4"/><circle cx="15" cy="15" r="1.4"/><circle cx="15" cy="9" r="1.4"/><circle cx="9" cy="15" r="1.4"/></svg><span>Dados</span>';
    botao.onclick = () => alternarDadosMapa();
    dados.prepend(botao);
  }
  palco.appendChild(dados);
  let aberta = false;
  try { aberta = localStorage.getItem('mamus_mapa_dados_abertos') === '1'; } catch (e) {}
  dados.classList.toggle('recolhida', !aberta);
  dados.querySelector('.mapa-dados-alternar')?.setAttribute('aria-expanded', aberta ? 'true' : 'false');
}
function alternarDadosMapa() {
  const dados = document.querySelector('.mapa-dados-barra');
  if (!dados) return;
  const recolher = !dados.classList.contains('recolhida');
  dados.classList.toggle('recolhida', recolher);
  dados.querySelector('.mapa-dados-alternar')?.setAttribute('aria-expanded', recolher ? 'false' : 'true');
  try { localStorage.setItem('mamus_mapa_dados_abertos', recolher ? '0' : '1'); } catch (e) {}
}
window.alternarDadosMapa = alternarDadosMapa;

function definirFerramentaVTT(nome) {
  if (nome === 'fog' && !ehMestreDaCampanhaAtual()) nome = 'mover';
  VTT_FERRAMENTAS.ferramenta = ['mover', 'ping', 'regua', 'area', 'fog'].includes(nome) ? nome : 'mover';
  document.querySelectorAll('[data-vtt-ferramenta]').forEach(b => {
    const ativa = b.dataset.vttFerramenta === VTT_FERRAMENTAS.ferramenta;
    b.classList.toggle('ativo', ativa);
    b.setAttribute('aria-pressed', ativa ? 'true' : 'false');
  });
  const subArea = document.getElementById('vtt-sub-area');
  if (subArea) subArea.hidden = VTT_FERRAMENTAS.ferramenta !== 'area';
  const subFog = document.getElementById('vtt-sub-fog');
  if (subFog) subFog.hidden = VTT_FERRAMENTAS.ferramenta !== 'fog';
  if (VTT_FERRAMENTAS.ferramenta === 'area' || VTT_FERRAMENTAS.ferramenta === 'fog') alternarToolbarVTT(true);
  const canvas = document.getElementById('vtt-canvas');
  if (canvas) canvas.style.cursor = VTT_FERRAMENTAS.ferramenta === 'mover' ? 'grab' : 'crosshair';
  const dica = document.getElementById('vtt-ferramentas-dica');
  if (dica) dica.textContent = {
    mover: 'Mover: arraste o mapa ou um token. Roda do mouse ou pinça dá zoom.',
    ping: 'Ping: toque no mapa para marcar o lugar para a campanha.',
    regua: 'Régua: arraste para medir em casas (1 casa = 1,5 m).',
    area: 'Área: arraste a partir do centro/origem. Esc ou Limpar apaga.',
    fog: 'Fog: pinte para esconder; Revelar apaga a névoa. Jogador não vê token sob a névoa.'
  }[VTT_FERRAMENTAS.ferramenta];
}
window.definirFerramentaVTT = definirFerramentaVTT;

function definirFormaAreaVTT(forma) {
  VTT_FERRAMENTAS.areaForma = ['circulo', 'cone', 'linha'].includes(forma) ? forma : 'circulo';
  document.querySelectorAll('[data-vtt-area-forma]').forEach(b => {
    const ativa = b.dataset.vttAreaForma === VTT_FERRAMENTAS.areaForma;
    b.classList.toggle('ativo', ativa);
    b.setAttribute('aria-pressed', ativa ? 'true' : 'false');
  });
}
window.definirFormaAreaVTT = definirFormaAreaVTT;

function definirModoFogVTT(modo) {
  VTT_FERRAMENTAS.fogModo = modo === 'revelar' ? 'revelar' : 'esconder';
  document.querySelectorAll('[data-vtt-fog-modo]').forEach(b => {
    const ativa = b.dataset.vttFogModo === VTT_FERRAMENTAS.fogModo;
    b.classList.toggle('ativo', ativa);
    b.setAttribute('aria-pressed', ativa ? 'true' : 'false');
  });
}
window.definirModoFogVTT = definirModoFogVTT;

function pontoMapaVTT(clientX, clientY) {
  const scaler = document.getElementById('vtt-mapa-scaler');
  if (!scaler) return null;
  const rect = scaler.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return {
    x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
    y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100))
  };
}

function tamanhoMapaVTT() {
  const scaler = document.getElementById('vtt-mapa-scaler');
  return { w: scaler?.clientWidth || 0, h: scaler?.clientHeight || 0 };
}

// Distância em casas da grade: gridSize é px no mapa sem zoom.
function distanciaCasasVTT(a, b) {
  const { w, h } = tamanhoMapaVTT();
  const grade = Math.max(10, Number(MAMUS_STATE.tabletop.gridSize) || 40);
  const dx = ((b.x - a.x) / 100) * w;
  const dy = ((b.y - a.y) / 100) * h;
  return Math.hypot(dx, dy) / grade;
}

function prepararCanvasVTT(id) {
  const canvas = document.getElementById(id);
  const { w, h } = tamanhoMapaVTT();
  if (!canvas || !w || !h) return null;
  const escala = Math.min(1, 1600 / w);
  const largura = Math.max(2, Math.round(w * escala));
  const altura = Math.max(2, Math.round(h * escala));
  if (canvas.width !== largura || canvas.height !== altura) {
    canvas.width = largura;
    canvas.height = altura;
  }
  return canvas;
}

function desenharFogVTT() {
  const canvas = prepararCanvasVTT('vtt-fog-camada');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const mestre = ehMestreDaCampanhaAtual();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const traco of VTT_FERRAMENTAS.fogTracos) {
    if (!traco || !Array.isArray(traco.pontos) || !traco.pontos.length) continue;
    ctx.globalCompositeOperation = traco.modo === 'revelar' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = mestre ? 'rgba(12,10,24,0.55)' : 'rgba(8,6,16,0.97)';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(2, (Number(traco.raio) || 6) / 100 * canvas.width * 2);
    ctx.beginPath();
    traco.pontos.forEach(([x, y], i) => {
      const px = x / 100 * canvas.width;
      const py = y / 100 * canvas.height;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    if (traco.pontos.length === 1) {
      const [x, y] = traco.pontos[0];
      ctx.arc(x / 100 * canvas.width, y / 100 * canvas.height, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  atualizarTokensSobFogVTT(canvas);
}

// Jogador não vê token sob a névoa; mestre vê tudo.
function atualizarTokensSobFogVTT(canvasFog) {
  const camada = document.getElementById('vtt-tokens-camada');
  if (!camada) return;
  const mestre = ehMestreDaCampanhaAtual();
  const canvas = canvasFog || document.getElementById('vtt-fog-camada');
  let ctx = null;
  try { ctx = canvas && canvas.width ? canvas.getContext('2d', { willReadFrequently: true }) : null; } catch (_) {}
  camada.querySelectorAll('.vtt-token').forEach(token => {
    if (mestre || !ctx || !VTT_FERRAMENTAS.fogTracos.length) {
      token.style.visibility = '';
      return;
    }
    const x = Math.max(0, Math.min(canvas.width - 1, Math.floor((Number(token.dataset.tokenX) || 0) / 100 * canvas.width)));
    const y = Math.max(0, Math.min(canvas.height - 1, Math.floor((Number(token.dataset.tokenY) || 0) / 100 * canvas.height)));
    let alfa = 0;
    try { alfa = ctx.getImageData(x, y, 1, 1).data[3]; } catch (_) {}
    token.style.visibility = alfa > 128 ? 'hidden' : '';
  });
}

function desenharSobreposicaoVTT() {
  const canvas = prepararCanvasVTT('vtt-sobreposicao-camada');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const px = p => [p.x / 100 * canvas.width, p.y / 100 * canvas.height];
  const cor = getComputedStyle(document.documentElement).getPropertyValue('--ds-accent').trim() || '#c5a059';

  const area = VTT_FERRAMENTAS.areaAtual;
  if (area) {
    const [x, y] = px(area);
    const [x2, y2] = px({ x: area.x2, y: area.y2 });
    const raio = Math.hypot(x2 - x, y2 - y);
    ctx.save();
    ctx.fillStyle = 'rgba(197,160,89,0.25)';
    ctx.strokeStyle = cor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (area.forma === 'circulo') {
      ctx.arc(x, y, raio, 0, Math.PI * 2);
    } else if (area.forma === 'cone') {
      const ang = Math.atan2(y2 - y, x2 - x);
      const abertura = Math.PI / 3;
      ctx.moveTo(x, y);
      ctx.arc(x, y, raio, ang - abertura / 2, ang + abertura / 2);
      ctx.closePath();
    } else {
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.lineWidth = Math.max(6, canvas.width * 0.012);
      ctx.strokeStyle = 'rgba(197,160,89,0.55)';
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = cor;
    }
    if (area.forma !== 'linha') ctx.fill();
    ctx.stroke();
    const casas = distanciaCasasVTT(area, { x: area.x2, y: area.y2 });
    rotuloSobreposicaoVTT(ctx, `${casas.toFixed(1)} casas · ${(casas * 1.5).toFixed(1)} m`, x2, y2);
    ctx.restore();
  }

  const regua = VTT_FERRAMENTAS.reguaAtual;
  if (regua) {
    const [x, y] = px(regua);
    const [x2, y2] = px({ x: regua.x2, y: regua.y2 });
    ctx.save();
    ctx.strokeStyle = cor;
    ctx.fillStyle = cor;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
    [[x, y], [x2, y2]].forEach(([cx, cy]) => {
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
    });
    const casas = distanciaCasasVTT(regua, { x: regua.x2, y: regua.y2 });
    rotuloSobreposicaoVTT(ctx, `${casas.toFixed(1)} casas · ${(casas * 1.5).toFixed(1)} m`, x2, y2);
    ctx.restore();
  }
}

function rotuloSobreposicaoVTT(ctx, texto, x, y) {
  ctx.save();
  ctx.font = 'bold 15px sans-serif';
  const largura = ctx.measureText(texto).width + 16;
  const rx = Math.max(2, Math.min(ctx.canvas.width - largura - 2, x + 10));
  const ry = Math.max(2, Math.min(ctx.canvas.height - 26, y - 30));
  ctx.fillStyle = 'rgba(10,8,18,0.88)';
  ctx.fillRect(rx, ry, largura, 24);
  ctx.fillStyle = '#fff';
  ctx.fillText(texto, rx + 8, ry + 17);
  ctx.restore();
}

function transmitirVTT(evento, payload) {
  if (window.MAMUS_REALTIME?.send) window.MAMUS_REALTIME.send(evento, payload);
  else if (canalMesa) canalMesa.send({ type: 'broadcast', event: evento, payload: { ...payload, campanha_id: obterCampanhaIdAtual() } });
}

function limparAreaVTT(transmitir = true) {
  VTT_FERRAMENTAS.areaAtual = null;
  desenharSobreposicaoVTT();
  if (transmitir) transmitirVTT('vtt_area', { forma: 'limpar', x: 0, y: 0, x2: 0, y2: 0 });
}
window.limparAreaVTT = limparAreaVTT;

function receberAreaVTT(dados) {
  if (!dados || dados.forma === 'limpar') { VTT_FERRAMENTAS.areaAtual = null; }
  else VTT_FERRAMENTAS.areaAtual = dados;
  desenharSobreposicaoVTT();
}
window.receberAreaVTT = receberAreaVTT;

function receberReguaVTT(dados) {
  VTT_FERRAMENTAS.reguaAtual = dados && dados.ativo ? dados : null;
  desenharSobreposicaoVTT();
}
window.receberReguaVTT = receberReguaVTT;

function sanitizarTracoFogVTT(traco) {
  if (!traco || !Array.isArray(traco.pontos)) return null;
  const pontos = traco.pontos.slice(0, 400)
    .filter(p => Array.isArray(p) && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
    .map(p => [Math.max(0, Math.min(100, Number(p[0]))), Math.max(0, Math.min(100, Number(p[1])))]);
  if (!pontos.length) return null;
  return {
    modo: traco.modo === 'revelar' ? 'revelar' : 'esconder',
    raio: Math.max(1, Math.min(25, Number(traco.raio) || 6)),
    pontos
  };
}

function receberFogVTT(tracos) {
  VTT_FERRAMENTAS.fogTracos = (Array.isArray(tracos) ? tracos : [])
    .slice(-300).map(sanitizarTracoFogVTT).filter(Boolean);
  desenharFogVTT();
}
window.receberFogVTT = receberFogVTT;

function receberTracoFogVTT(traco) {
  const limpo = sanitizarTracoFogVTT(traco);
  if (!limpo) return;
  VTT_FERRAMENTAS.fogTracos.push(limpo);
  if (VTT_FERRAMENTAS.fogTracos.length > 300) VTT_FERRAMENTAS.fogTracos.splice(0, VTT_FERRAMENTAS.fogTracos.length - 300);
  desenharFogVTT();
}
window.receberTracoFogVTT = receberTracoFogVTT;

async function salvarFogVTT() {
  if (!supabaseClient || !ehMestreDaCampanhaAtual()) return;
  const campanhaId = obterCampanhaIdAtual();
  if (!campanhaId) return;
  let consulta = supabaseClient.from('mapas').update({ fog: VTT_FERRAMENTAS.fogTracos }).eq('campanha_id', campanhaId);
  if (VTT_FERRAMENTAS.mapaId) consulta = consulta.eq('id', VTT_FERRAMENTAS.mapaId);
  const { error } = await consulta;
  if (error && !VTT_FERRAMENTAS.fogSqlAvisado) {
    VTT_FERRAMENTAS.fogSqlAvisado = true;
    mostrarPopup('Fog vale nesta sessão e para quem está online; persistir exige aplicar sql-mapa-normal-fog.sql no Supabase.');
    console.error('Erro ao salvar fog do mapa:', error);
  }
}

function agendarSalvarFogVTT() {
  clearTimeout(VTT_FERRAMENTAS.fogSalvarTimer);
  VTT_FERRAMENTAS.fogSalvarTimer = setTimeout(salvarFogVTT, 600);
}

function desfazerFogVTT() {
  if (!ehMestreDaCampanhaAtual() || !VTT_FERRAMENTAS.fogTracos.length) return;
  VTT_FERRAMENTAS.fogTracos.pop();
  desenharFogVTT();
  transmitirVTT('vtt_fog', { tracos: VTT_FERRAMENTAS.fogTracos });
  agendarSalvarFogVTT();
}
window.desfazerFogVTT = desfazerFogVTT;

function limparFogVTT() {
  if (!ehMestreDaCampanhaAtual()) return;
  VTT_FERRAMENTAS.fogTracos = [];
  desenharFogVTT();
  transmitirVTT('vtt_fog', { tracos: [] });
  agendarSalvarFogVTT();
  mostrarPopup('Névoa limpa.');
}
window.limparFogVTT = limparFogVTT;

function aplicarFogCarregadoVTT(mapaId, fog) {
  VTT_FERRAMENTAS.mapaId = mapaId || null;
  VTT_FERRAMENTAS.fogTracos = (Array.isArray(fog) ? fog : [])
    .slice(-300).map(sanitizarTracoFogVTT).filter(Boolean);
  requestAnimationFrame(() => { desenharFogVTT(); desenharSobreposicaoVTT(); });
}
window.aplicarFogCarregadoVTT = aplicarFogCarregadoVTT;

function configurarInteracaoMapaVTT() {
  const canvas = document.getElementById('vtt-canvas');
  if (!canvas || canvas.dataset.interacaoVtt) return;
  canvas.dataset.interacaoVtt = 'true';
  const ponteiros = new Map();
  let gesto = null; // {tipo, inicio, ultimoClient, traco, distanciaPinca, zoomInicial}
  let ultimoEnvio = 0;

  const enviarThrottled = (evento, payload) => {
    const agora = performance.now();
    if (agora - ultimoEnvio < 60) return;
    ultimoEnvio = agora;
    transmitirVTT(evento, payload);
  };

  canvas.addEventListener('pointerdown', e => {
    if (e.target.closest('.vtt-token, .vtt-sem-token, button, a, input, select, textarea, label, summary')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture?.(e.pointerId);
    const ponto = pontoMapaVTT(e.clientX, e.clientY);
    if (!ponto) return;
    if (ponteiros.size === 2) {
      const [a, b] = [...ponteiros.values()];
      gesto = { tipo: 'pinca', distancia: Math.hypot(a.x - b.x, a.y - b.y), zoom: MAMUS_STATE.tabletop.zoom };
      return;
    }
    const ferramenta = VTT_FERRAMENTAS.ferramenta;
    if (ferramenta === 'ping') {
      darPingNoMapa(e);
      gesto = { tipo: 'ping' };
    } else if (ferramenta === 'regua') {
      VTT_FERRAMENTAS.reguaAtual = { ...ponto, x2: ponto.x, y2: ponto.y };
      gesto = { tipo: 'regua' };
      desenharSobreposicaoVTT();
    } else if (ferramenta === 'area') {
      VTT_FERRAMENTAS.areaAtual = { forma: VTT_FERRAMENTAS.areaForma, ...ponto, x2: ponto.x, y2: ponto.y };
      gesto = { tipo: 'area' };
      desenharSobreposicaoVTT();
    } else if (ferramenta === 'fog' && ehMestreDaCampanhaAtual()) {
      const traco = { modo: VTT_FERRAMENTAS.fogModo, raio: VTT_FERRAMENTAS.fogRaio, pontos: [[ponto.x, ponto.y]] };
      VTT_FERRAMENTAS.fogTracos.push(traco);
      gesto = { tipo: 'fog', traco };
      desenharFogVTT();
    } else {
      gesto = { tipo: 'pan', inicioX: e.clientX - MAMUS_STATE.tabletop.panX, inicioY: e.clientY - MAMUS_STATE.tabletop.panY };
      canvas.style.cursor = 'grabbing';
    }
    e.preventDefault();
  });

  canvas.addEventListener('pointermove', e => {
    if (!ponteiros.has(e.pointerId)) return;
    ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!gesto) return;
    if (gesto.tipo === 'pinca' && ponteiros.size === 2) {
      const [a, b] = [...ponteiros.values()];
      const distancia = Math.hypot(a.x - b.x, a.y - b.y);
      if (gesto.distancia > 0) {
        MAMUS_STATE.tabletop.zoom = Math.max(50, Math.min(300, Math.round(gesto.zoom * distancia / gesto.distancia)));
        atualizarTransformMapaVTT();
        const slider = document.getElementById('vtt-zoom-slider');
        if (slider) slider.value = MAMUS_STATE.tabletop.zoom;
      }
      e.preventDefault();
      return;
    }
    const ponto = pontoMapaVTT(e.clientX, e.clientY);
    if (gesto.tipo === 'pan') {
      MAMUS_STATE.tabletop.panX = e.clientX - gesto.inicioX;
      MAMUS_STATE.tabletop.panY = e.clientY - gesto.inicioY;
      atualizarTransformMapaVTT();
    } else if (!ponto) return;
    else if (gesto.tipo === 'regua' && VTT_FERRAMENTAS.reguaAtual) {
      VTT_FERRAMENTAS.reguaAtual.x2 = ponto.x;
      VTT_FERRAMENTAS.reguaAtual.y2 = ponto.y;
      desenharSobreposicaoVTT();
      enviarThrottled('vtt_regua', { ...VTT_FERRAMENTAS.reguaAtual, ativo: true });
    } else if (gesto.tipo === 'area' && VTT_FERRAMENTAS.areaAtual) {
      VTT_FERRAMENTAS.areaAtual.x2 = ponto.x;
      VTT_FERRAMENTAS.areaAtual.y2 = ponto.y;
      desenharSobreposicaoVTT();
      enviarThrottled('vtt_area', { ...VTT_FERRAMENTAS.areaAtual });
    } else if (gesto.tipo === 'fog' && gesto.traco) {
      const ultimo = gesto.traco.pontos[gesto.traco.pontos.length - 1];
      if (!ultimo || Math.hypot(ponto.x - ultimo[0], ponto.y - ultimo[1]) > 0.4) {
        gesto.traco.pontos.push([ponto.x, ponto.y]);
        if (gesto.traco.pontos.length > 400) gesto.traco.pontos.splice(0, gesto.traco.pontos.length - 400);
        desenharFogVTT();
      }
    }
    e.preventDefault();
  });

  const terminar = e => {
    ponteiros.delete(e.pointerId);
    if (!gesto) return;
    if (gesto.tipo === 'regua' && VTT_FERRAMENTAS.reguaAtual) {
      transmitirVTT('vtt_regua', { ...VTT_FERRAMENTAS.reguaAtual, ativo: true });
    } else if (gesto.tipo === 'area' && VTT_FERRAMENTAS.areaAtual) {
      transmitirVTT('vtt_area', { ...VTT_FERRAMENTAS.areaAtual });
    } else if (gesto.tipo === 'fog' && gesto.traco) {
      transmitirVTT('vtt_fog_traco', { traco: gesto.traco });
      agendarSalvarFogVTT();
    }
    if (ponteiros.size === 0) {
      gesto = null;
      canvas.style.cursor = VTT_FERRAMENTAS.ferramenta === 'mover' ? 'grab' : 'crosshair';
    }
  };
  canvas.addEventListener('pointerup', terminar);
  canvas.addEventListener('pointercancel', terminar);

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    const fator = Math.exp(-Math.max(-120, Math.min(120, delta)) * 0.0015);
    MAMUS_STATE.tabletop.zoom = Math.max(50, Math.min(300, Math.round(MAMUS_STATE.tabletop.zoom * fator)));
    atualizarTransformMapaVTT();
    const slider = document.getElementById('vtt-zoom-slider');
    if (slider) slider.value = MAMUS_STATE.tabletop.zoom;
  }, { passive: false });

  if (!window.__vttEscConfigurado) {
    window.__vttEscConfigurado = true;
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (VTT_FERRAMENTAS.areaAtual) limparAreaVTT();
      if (VTT_FERRAMENTAS.reguaAtual) {
        VTT_FERRAMENTAS.reguaAtual = null;
        desenharSobreposicaoVTT();
        transmitirVTT('vtt_regua', { x: 0, y: 0, x2: 0, y2: 0, ativo: false });
      }
    });
  }
}
