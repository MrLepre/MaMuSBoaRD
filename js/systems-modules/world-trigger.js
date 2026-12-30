// MaMuSBoaRD — módulo específico World Trigger
// Marco 8 — RPG Modules v1

let wtRecalculoVisibilidadeAgendado = false;

let worldTriggerEstado = {
  meuSquad: '', bagworm: false, chameleon: false, triggersAtivos: [], scans: {}, tokens: {}, squadNpcs: [],
  campoVisaoCelulas: 8, mapaTatico: { paredes: {}, coberturas: {} }, ultimaSincronizacaoTatica: 0
};

function obterConfiguracaoSistemaAtualWT() {
  const bruto = MAMUS_STATE.system.current?.configuracao;
  if (!bruto) return null;
  if (typeof bruto === 'object') return bruto;
  if (typeof bruto === 'string') {
    try { return JSON.parse(bruto); } catch (err) { return null; }
  }
  return null;
}

function worldTriggerAtivo() {
  const cfg = obterConfiguracaoSistemaAtualWT();
  const nome = String(MAMUS_STATE.system.current?.nome || '').trim().toLowerCase();

  // Compatibilidade com sistemas salvos antes da implantação do campo
  // configuracao.tipo. O nome do sistema continua sendo uma identificação
  // segura para esta ativação enquanto a campanha estiver vinculada a ele.
  if (cfg?.tipo === 'world_trigger') return true;
  if (nome.includes('world trigger')) return true;

  // Também reconhece uma configuração que tenha os módulos característicos
  // do sistema, mesmo que o tipo tenha sido perdido em uma migração antiga.
  const mod = cfg?.modulos || {};
  return !!(mod.trion?.ativo && mod.triggers?.ativo && mod.radar?.ativo);
}


// NPC salvo em versao antiga volta sem triggers_ativos (salvarEstado so
// gravava indice/bagworm/chameleon): normaliza sempre, nunca undefined.
function normalizarNPCRuntimeWT(n,i){
  n=(n&&typeof n==='object')?n:{};
  const lados=(n.trigger_lados&&typeof n.trigger_lados==='object')?n.trigger_lados:{};
  const lista=v=>Array.isArray(v)?v.map(String).filter(Boolean):[];
  return {...n,indice:i,nome:String(n.nome||`NPC ${i+1}`),funcao:String(n.funcao||''),
    trion:Number(n.trion)||0,hpMax:Number(n.hpMax||n.hp_max)||50,
    imagem:String(n.imagem||n.imagem_url||''),
    triggers_ativos:lista(n.triggers_ativos),
    trigger_lados:{principal:lista(lados.principal),secundario:lista(lados.secundario)},
    bagwormAtivo:!!n.bagwormAtivo,chameleonAtivo:!!n.chameleonAtivo};
}
function npcTemTriggerWT(n,nome){
  return (Array.isArray(n?.triggers_ativos)?n.triggers_ativos:[])
    .some(x=>String(x).toLowerCase()===String(nome).toLowerCase());
}

function carregarEstadoWorldTrigger() {
  if (!worldTriggerAtivo()) {
    worldTriggerEstado = { meuSquad:'', bagworm:false, chameleon:false, triggersAtivos:[], scans:{}, tokens:{}, squadNpcs:[], campoVisaoCelulas:8, mapaTatico:{paredes:{},coberturas:{}} };
    return;
  }
  try {
    const chave = `wt_estado_${obterCampanhaIdAtual() || 'sem-campanha'}`;
    const salvo = JSON.parse(localStorage.getItem(chave) || '{}');
    worldTriggerEstado = {
      meuSquad: String(salvo.meuSquad || ''),
      bagworm: !!salvo.bagworm,
      chameleon: !!salvo.chameleon,
      triggersAtivos: Array.isArray(salvo.triggersAtivos) ? salvo.triggersAtivos.map(String) : [],
      scans: salvo.scans || {},
      tokens: {},
      squadNpcs: Array.isArray(salvo.squadNpcs) ? salvo.squadNpcs.map((n,i)=>normalizarNPCRuntimeWT(n,i)) : [],
      campoVisaoCelulas: Math.max(3, Math.min(20, Number(salvo.campoVisaoCelulas) || 8)),
      mapaTatico: normalizarMapaTaticoWT(salvo.mapaTatico)
    };
  } catch (err) {
    worldTriggerEstado = { meuSquad:'', bagworm:false, chameleon:false, triggersAtivos:[], scans:{}, tokens:{}, squadNpcs:[], campoVisaoCelulas:8, mapaTatico:{paredes:{},coberturas:{}} };
  }
}

function salvarEstadoWorldTrigger() {
  if (!worldTriggerAtivo()) return;
  try {
    const chave = `wt_estado_${obterCampanhaIdAtual() || 'sem-campanha'}`;
    localStorage.setItem(chave, JSON.stringify({
      meuSquad: worldTriggerEstado.meuSquad,
      bagworm: worldTriggerEstado.bagworm,
      chameleon: worldTriggerEstado.chameleon,
      triggersAtivos: worldTriggerEstado.triggersAtivos,
      scans: worldTriggerEstado.scans,
      squadNpcs: (worldTriggerEstado.squadNpcs || []).map((n,i)=>{ const m=normalizarNPCRuntimeWT(n,i); return { indice:m.indice, nome:m.nome, funcao:m.funcao, trion:m.trion, hpMax:m.hpMax, imagem:m.imagem, triggers_ativos:m.triggers_ativos, trigger_lados:m.trigger_lados, bagwormAtivo:m.bagwormAtivo, chameleonAtivo:m.chameleonAtivo }; }),
      campoVisaoCelulas: worldTriggerEstado.campoVisaoCelulas,
      mapaTatico: worldTriggerEstado.mapaTatico || {paredes:{}, coberturas:{}}
    }));
  } catch (err) {}
}

function obterMeuNickWT() {
  return document.getElementById('user-nick-display')?.innerText || document.getElementById('auth-nick')?.value || 'Jogador';
}

function normalizarSquadWT(valor) {
  return String(valor || '').trim().toLowerCase();
}

function obterCoordenadasTokenWT(token) {
  if (!token) return null;
  const x = Number(token?.dataset?.tokenX ?? token?.x ?? token?.style?.left?.replace('%',''));
  const y = Number(token?.dataset?.tokenY ?? token?.y ?? token?.style?.top?.replace('%',''));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

function ehTokenDoMeuSquad(token) {
  if (!worldTriggerAtivo()) return false;
  const squad = normalizarSquadWT(token?.dataset?.tokenSquad ?? token?.squad);
  const meuSquad = normalizarSquadWT(worldTriggerEstado.meuSquad);
  return !!meuSquad && !!squad && squad === meuSquad;
}

function obterTokensDoMeuSquadWT() {
  const meuSquad = normalizarSquadWT(worldTriggerEstado.meuSquad);
  if (!meuSquad) return [];
  return Object.values(worldTriggerEstado.tokens || {}).filter(t => normalizarSquadWT(t?.squad) === meuSquad);
}

function obterMeuTokenWT() {
  const nick = obterMeuNickWT().trim().toLowerCase();
  const dom = Array.from(document.querySelectorAll('.vtt-token')).find(t => String(t.dataset.tokenNome || '').trim().toLowerCase() === nick);
  if (dom) return dom;
  const encontrado = Object.values(worldTriggerEstado.tokens || {}).find(t => String(t.nome || '').trim().toLowerCase() === nick);
  return encontrado || null;
}


function normalizarMapaTaticoWT(mapa) {
  const src = mapa && typeof mapa === 'object' ? mapa : {};
  const normalizar = (obj) => {
    const out = {};
    if (!obj || typeof obj !== 'object') return out;
    Object.keys(obj).forEach(k => {
      const v = obj[k];
      if (v) out[String(k)] = { tipo: String(v.tipo || 'parede'), atualizadoEm: Number(v.atualizadoEm || Date.now()) };
    });
    return out;
  };
  return { paredes: normalizar(src.paredes), coberturas: normalizar(src.coberturas), partida: normalizarPartidaWT(src.partida) };
}

function obterMapaTaticoWT() {
  if (!worldTriggerEstado.mapaTatico) worldTriggerEstado.mapaTatico = { paredes:{}, coberturas:{} };
  return worldTriggerEstado.mapaTatico;
}

function obterDimensoesGradeWT() {
  const scaler = document.getElementById('vtt-mapa-scaler');
  if (!scaler) return null;
  const largura = scaler.clientWidth || scaler.getBoundingClientRect().width;
  const altura = scaler.clientHeight || scaler.getBoundingClientRect().height;
  if (!largura || !altura) return null;
  return { largura, altura, cols: Math.max(1, Math.ceil(largura / MAMUS_STATE.tabletop.gridSize)), rows: Math.max(1, Math.ceil(altura / MAMUS_STATE.tabletop.gridSize)) };
}

function obterCelulaMapaWT(xPct, yPct) {
  const d = obterDimensoesGradeWT();
  if (!d) return null;
  const x = Math.max(0, Math.min(99.999, Number(xPct) || 0)) / 100 * d.largura;
  const y = Math.max(0, Math.min(99.999, Number(yPct) || 0)) / 100 * d.altura;
  return { cx: Math.floor(x / MAMUS_STATE.tabletop.gridSize), cy: Math.floor(y / MAMUS_STATE.tabletop.gridSize) };
}

function chaveCelulaWT(cx, cy) { return `${Math.max(0, Math.floor(cx))}:${Math.max(0, Math.floor(cy))}`; }

function obterCelulaDeTokenWT(token) {
  const p = obterCoordenadasTokenWT(token);
  return p ? obterCelulaMapaWT(p.x, p.y) : null;
}

function existeParedeWT(cx, cy) {
  const k = chaveCelulaWT(cx, cy);
  return !!obterMapaTaticoWT().paredes[k];
}

function existeCoberturaWT(cx, cy) {
  const k = chaveCelulaWT(cx, cy);
  return !!obterMapaTaticoWT().coberturas[k];
}

function linhaVisadaBloqueadaWT(a, b) {
  if (!a || !b) return true;
  let x0 = Math.floor(a.cx), y0 = Math.floor(a.cy);
  const x1 = Math.floor(b.cx), y1 = Math.floor(b.cy);
  const dx = Math.abs(x1-x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1-y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  while (true) {
    if (!(x0 === a.cx && y0 === a.cy) && !(x0 === b.cx && y0 === b.cy) && existeParedeWT(x0, y0)) return true;
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return false;
}

function alvoTemCoberturaWT(alvo) {
  const c = obterCelulaDeTokenWT(alvo);
  return !!c && existeCoberturaWT(c.cx, c.cy);
}

function calcularDistanciaCelulasWT(a, b) {
  if (!a || !b) return Infinity;
  return Math.hypot(b.cx-a.cx, b.cy-a.cy);
}

function tokenEstaNoCampoDeVisaoComLoSWT(alvo) {
  if (!alvo || !worldTriggerAtivo()) return false;
  const alvoPos = obterCoordenadasTokenWT(alvo);
  const alvoCel = alvoPos ? obterCelulaMapaWT(alvoPos.x, alvoPos.y) : null;
  // Origens: meu token + squad (DOM tem direcao/angulo/alcance do token).
  let origens = (typeof tokensOrigemVisao === 'function') ? tokensOrigemVisao() : [];
  if (!origens.length) {
    const aliados = obterTokensDoMeuSquadWT().slice();
    const meu = obterMeuTokenWT();
    if (!aliados.length && meu) aliados.push(meu);
    origens = aliados;
  }
  const dims = (typeof dimensoesVisaoMapa === 'function') ? dimensoesVisaoMapa() : null;
  return origens.some(aliado => {
    const p = obterCoordenadasTokenWT(aliado);
    if (!p) return false;
    const visao = (typeof visaoDoToken === 'function') ? visaoDoToken(aliado)
      : { direcao: 0, angulo: 360, alcance: worldTriggerEstado.campoVisaoCelulas || 8 };
    let dentro;
    if (dims && typeof pontoDentroVisaoToken === 'function') {
      dentro = pontoDentroVisaoToken({ x: p.x, y: p.y, ...visao }, alvoPos, dims);
    } else {
      // Sem mapa desenhado (teste/registro): cone em coordenadas de celula.
      const c = obterCelulaMapaWT(p.x, p.y);
      if (!c || !alvoCel) return false;
      dentro = pontoDentroVisaoToken(
        { x: c.cx, y: c.cy, ...visao }, { x: alvoCel.cx, y: alvoCel.cy },
        { largura: 100, altura: 100, grid: 1 });
    }
    if (!dentro) return false;
    const c = obterCelulaMapaWT(p.x, p.y);
    if (c && alvoCel && linhaVisadaBloqueadaWT(c, alvoCel)) return false;
    return true;
  });
}

function obterNivelInformacaoWT(token) {
  if (!token) return 'desconhecido';
  if (ehTokenDoMeuSquad(token)) return 'aliado';
  const scan = worldTriggerEstado.scans?.[token.id];
  if (scan?.analisado) return 'analisado';
  if (tokenEstaNoCampoDeVisaoComLoSWT(token)) return 'identificado';
  if (scan) return 'aproximado';
  if (!tokenEstaOcultoNoRadar(token)) return 'detectado';
  return 'desconhecido';
}

function serializarMapaTaticoWT() {
  return JSON.parse(JSON.stringify(obterMapaTaticoWT()));
}

function transmitirMapaTaticoWT() {
  if (!canalMesa || !obterCampanhaIdAtual()) return;
  canalMesa.send({ type:'broadcast', event:'wt_mapa_tatico', payload:{ campanha_id:obterCampanhaIdAtual(), mapaTatico:serializarMapaTaticoWT(), enviadoEm:Date.now() } });
  persistirMapaTaticoSupabaseWT();
}

async function persistirMapaTaticoSupabaseWT() {
  if (!supabaseClient || !obterCampanhaIdAtual()) return;
  if (!ehMestreDaCampanhaAtual() && !obterPartidaWT()?.ativa) return;
  try {
    await supabaseClient.from('mapas').update({ dados_taticos: serializarMapaTaticoWT() }).eq('campanha_id', obterCampanhaIdAtual());
  } catch (err) { console.warn('Mapa tático: coluna dados_taticos ainda não disponível ou atualização falhou.', err); }
}

async function carregarMapaTaticoSupabaseWT() {
  if (!supabaseClient || !obterCampanhaIdAtual()) return;
  try {
    const {data,error}=await supabaseClient.from('mapas').select('dados_taticos').eq('campanha_id',obterCampanhaIdAtual()).limit(1).maybeSingle();
    if (!error && data?.dados_taticos) {
      worldTriggerEstado.mapaTatico=normalizarMapaTaticoWT(data.dados_taticos);
      salvarEstadoWorldTrigger();
      aplicarPartidaNosTokensWT();
      renderizarPainelWTSeNecessario();
      renderizarObstaculosMapaWT();
      agendarRecalculoVisibilidadeWT();
    }
  } catch(err){ console.warn('Não foi possível carregar a geometria tática persistida.',err); }
}

function alternarEdicaoMapaTaticoWT() {
  if (!ehMestreDaCampanhaAtual()) return;
  const el=document.getElementById('wt-edicao-tatica');
  if (el) el.classList.toggle('ativo');
  const canvas=document.getElementById('vtt-canvas');
  if(canvas) canvas.dataset.taticaEditando=el?.classList.contains('ativo')?'true':'false';
  mostrarPopup(el?.classList.contains('ativo') ? 'Edição tática ativada: clique nas células do mapa.' : 'Edição tática desativada.');
}

function definirFerramentaMapaTaticoWT(tipo) {
  const host=document.getElementById('wt-edicao-tatica');
  if(!host) return;
  host.dataset.ferramenta=tipo;
  host.querySelectorAll('[data-ferramenta]').forEach(b=>b.classList.toggle('ativo',b.dataset.ferramenta===tipo));
}

function editarCelulaMapaTaticoWT(event) {
  if (!ehMestreDaCampanhaAtual()) return;
  const host=document.getElementById('wt-edicao-tatica');
  if (!host?.classList.contains('ativo')) return;
  const alvo=event.target.closest('#vtt-mapa-scaler');
  if (!alvo || event.target.closest('.vtt-token')) return;
  const rect=alvo.getBoundingClientRect();
  if(!rect.width || !rect.height) return;
  const x=((event.clientX-rect.left)/rect.width)*100;
  const y=((event.clientY-rect.top)/rect.height)*100;
  const c=obterCelulaMapaWT(x,y); if(!c) return;
  const k=chaveCelulaWT(c.cx,c.cy);
  const mapa=obterMapaTaticoWT();
  const ferramenta=host.dataset.ferramenta||'parede';
  if(ferramenta==='apagar'){ delete mapa.paredes[k]; delete mapa.coberturas[k]; }
  else if(ferramenta==='parede'){ mapa.paredes[k]={tipo:'parede',atualizadoEm:Date.now()}; delete mapa.coberturas[k]; }
  else if(ferramenta==='cobertura'){ mapa.coberturas[k]={tipo:'cobertura',atualizadoEm:Date.now()}; delete mapa.paredes[k]; }
  salvarEstadoWorldTrigger(); renderizarObstaculosMapaWT(); agendarRecalculoVisibilidadeWT(); transmitirMapaTaticoWT();
  event.preventDefault();
}

function limparMapaTaticoWT() {
  if(!ehMestreDaCampanhaAtual()) return;
  worldTriggerEstado.mapaTatico={paredes:{},coberturas:{}};
  salvarEstadoWorldTrigger(); renderizarObstaculosMapaWT(); agendarRecalculoVisibilidadeWT(); transmitirMapaTaticoWT();
  mostrarPopup('Geometria tática limpa.');
}

function renderizarObstaculosMapaWT() {
  const camada=document.getElementById('vtt-obstaculos-camada');
  const d=obterDimensoesGradeWT();
  if(!camada || !d || !worldTriggerAtivo()) return;
  const mapa=obterMapaTaticoWT();
  const cells=[];
  const add=(obj,tipo)=>Object.keys(obj||{}).forEach(k=>{
    const [cx,cy]=k.split(':').map(Number); if(!Number.isFinite(cx)||!Number.isFinite(cy)) return;
    const left=(cx*MAMUS_STATE.tabletop.gridSize/d.largura)*100, top=(cy*MAMUS_STATE.tabletop.gridSize/d.altura)*100;
    const w=(MAMUS_STATE.tabletop.gridSize/d.largura)*100, h=(MAMUS_STATE.tabletop.gridSize/d.altura)*100;
    cells.push(`<div class="wt-obstaculo ${tipo}" style="left:${left}%;top:${top}%;width:${w}%;height:${h}%;"></div>`);
  });
  add(mapa.paredes,'parede'); add(mapa.coberturas,'cobertura');
  camada.innerHTML=cells.join('');
}

function renderizarControlesMapaTaticoWT() {
  if(!ehMestreDaCampanhaAtual()) return '';
  return `<div id="wt-edicao-tatica" data-ferramenta="parede" class="wt-edicao-tatica">
 <strong> Geometria tática</strong>
 <button type="button" data-ferramenta="parede" class="ativo" onclick="definirFerramentaMapaTaticoWT('parede')"> Parede</button>
 <button type="button" data-ferramenta="cobertura" onclick="definirFerramentaMapaTaticoWT('cobertura')"> Cobertura</button>
 <button type="button" data-ferramenta="apagar" onclick="definirFerramentaMapaTaticoWT('apagar')"> Apagar</button>
 <button type="button" onclick="limparMapaTaticoWT()"> Limpar</button>
 <button type="button" onclick="alternarEdicaoMapaTaticoWT()"> Editar</button>
 </div>`;
}

function obterRaioCampoVisaoWT() {
  const scaler = document.getElementById('vtt-mapa-scaler');
  const largura = scaler?.clientWidth || scaler?.offsetWidth || 1000;
  const celulas = Math.max(3, Math.min(20, Number(worldTriggerEstado.campoVisaoCelulas) || 8));
  // O mapa usa coordenadas percentuais; convertemos a quantidade de casas
  // para o mesmo espaço para que o FOV acompanhe a escala do mapa.
  return Math.max(1, (celulas * MAMUS_STATE.tabletop.gridSize / largura) * 100);
}

function tokenEstaNoCampoDeVisaoWT(alvo) {
  if (!alvo || !worldTriggerAtivo()) return false;
  const alvoPos = obterCoordenadasTokenWT(alvo);
  if (!alvoPos) return false;

  // A visibilidade do World Trigger é compartilhada pelo Squad: se qualquer
  // agente aliado tiver o inimigo dentro do próprio FOV, o Squad o enxerga.
  const aliados = obterTokensDoMeuSquadWT();
  const meuToken = obterMeuTokenWT();
  if (!aliados.length && meuToken) aliados.push(meuToken);
  const raio = obterRaioCampoVisaoWT();

  return tokenEstaNoCampoDeVisaoComLoSWT(alvo);
}

function tokenFoiEscaneadoWT(token) {
  const id = typeof token === 'string' ? token : token?.id || token?.dataset?.tokenId;
  return !!id && !!worldTriggerEstado.scans?.[id];
}

function tokenEstaOcultoNoRadar(token) {
  if (!worldTriggerAtivo()) return false;
  if (ehMestreDaCampanhaAtual() && !(typeof VISAO_TOKEN !== 'undefined' && VISAO_TOKEN.preview)) return false;
  // Regra Marcelo: Bagworm NAO aparece no radar. Chameleon aparece no
  // radar (pulso), mesmo invisivel no campo de visao.
  if (token?.dataset) return token.dataset.tokenBagworm === 'true';
  return !!token?.bagworm;
}

// Radar em pulso: sinal aparece na posicao do ultimo pulso e some
// entre pulsos (nada de posicao continua perfeita). Aliado e mestre
// veem sempre; inimigo so durante o pulso, e Bagworm nunca.
const WT_RADAR_PULSO = { cicloMs: 7000, visivelMs: 3000, inicio: Date.now(), posicoes: {}, ativo: null, timer: null };
function radarPulsoAtivoWT(agora = Date.now()) {
  return ((agora - WT_RADAR_PULSO.inicio) % WT_RADAR_PULSO.cicloMs) < WT_RADAR_PULSO.visivelMs;
}
function capturarPulsoRadarWT() {
  const posicoes = {};
  Object.values(worldTriggerEstado.tokens || {}).forEach(t => {
    if (t && Number.isFinite(Number(t.x)) && Number.isFinite(Number(t.y))) {
      posicoes[t.id] = { x: Number(t.x), y: Number(t.y) };
    }
  });
  WT_RADAR_PULSO.posicoes = posicoes;
}
function garantirTimerRadarWT() {
  if (WT_RADAR_PULSO.timer || typeof setInterval !== 'function') return;
  WT_RADAR_PULSO.ativo = radarPulsoAtivoWT();
  if (WT_RADAR_PULSO.ativo) capturarPulsoRadarWT();
  WT_RADAR_PULSO.timer = setInterval(() => {
    if (!worldTriggerAtivo() || !document.getElementById('wt-radar-lista')) return;
    const ativo = radarPulsoAtivoWT();
    if (ativo !== WT_RADAR_PULSO.ativo) {
      WT_RADAR_PULSO.ativo = ativo;
      if (ativo) capturarPulsoRadarWT();
      atualizarRadarWorldTrigger();
      renderizarBlipsRadarWT();
    }
  }, 400);
}
function sinalRadarVisivelWT(token) {
  if (!token || agenteEliminadoWT(token?.dataset?.tokenId || token?.id)) return false;
  if (tokenEstaOcultoNoRadar(token)) return false;
  if (ehMestreDaCampanhaAtual() && !(typeof VISAO_TOKEN !== 'undefined' && VISAO_TOKEN.preview)) return true;
  if (ehTokenDoMeuSquad(token)) return true;
  const nome = String(token?.dataset?.tokenNome || token?.nome || '').trim().toLowerCase();
  if (nome && nome === obterMeuNickWT().trim().toLowerCase()) return true;
  return radarPulsoAtivoWT();
}
function renderizarBlipsRadarWT() {
  const camada = document.getElementById('vtt-radar-camada');
  if (!camada) return;
  if (!worldTriggerAtivo() || (ehMestreDaCampanhaAtual() && !(typeof VISAO_TOKEN !== 'undefined' && VISAO_TOKEN.preview))) {
    camada.innerHTML = ''; return;
  }
  if (!radarPulsoAtivoWT()) { camada.innerHTML = ''; return; }
  const blips = Object.values(worldTriggerEstado.tokens || {})
    .filter(t => t && !ehTokenDoMeuSquad(t) && sinalRadarVisivelWT(t))
    .map(t => {
      const pos = WT_RADAR_PULSO.posicoes[t.id] || { x: Number(t.x), y: Number(t.y) };
      if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return '';
      return `<span class="wt-radar-blip" style="left:${pos.x}%;top:${pos.y}%" aria-hidden="true"></span>`;
    }).join('');
  camada.innerHTML = blips;
}

function tokenVisivelParaMim(token) {
  if (!worldTriggerAtivo()) return true;
  if (agenteEliminadoWT(token?.dataset?.tokenId || token?.id) && !ehMestreDaCampanhaAtual()) return false;
  const previa = typeof VISAO_TOKEN !== 'undefined' && VISAO_TOKEN.preview;
  if (ehMestreDaCampanhaAtual() && !previa) return true;
  if (previa && VISAO_TOKEN.previewTokenId) {
    if (String(token?.dataset?.tokenId || token?.id || '') === VISAO_TOKEN.previewTokenId) return true;
    const alvoPrevia = document.getElementById(VISAO_TOKEN.previewTokenId);
    const squadPrevia = normalizarSquadWT(alvoPrevia?.dataset?.tokenSquad);
    if (squadPrevia && normalizarSquadWT(token?.dataset?.tokenSquad ?? token?.squad) === squadPrevia) return true;
  } else {
    const nome = String(token?.dataset?.tokenNome || token?.nome || '').trim().toLowerCase();
    if (nome === obterMeuNickWT().trim().toLowerCase()) return true;
    if (ehTokenDoMeuSquad(token)) return true;
  }
  // Chameleon: invisivel no campo de visao; so Scan revela o token.
  // (No radar ele pulsa normalmente, ver sinalRadarVisivelWT.)
  if ((token?.dataset?.tokenChameleon === 'true') || token?.chameleon) {
    return tokenFoiEscaneadoWT(token);
  }
  // Visao limitada desligada pelo mestre: mapa aberto (Chameleon segue oculto).
  if (typeof visaoLimitadaAtiva === 'function' && !visaoLimitadaAtiva()) return true;
  // Bagworm: fora do radar, mas visivel normalmente dentro do cone.
  return tokenEstaNoCampoDeVisaoComLoSWT(token) || tokenFoiEscaneadoWT(token);
}

function atualizarVisibilidadeTodosTokensWT() {
  if (!worldTriggerAtivo()) return;
  garantirTimerRadarWT();
  document.querySelectorAll('.vtt-token').forEach(token => aplicarVisibilidadeTokenWT(token));
  atualizarRadarWorldTrigger();
  renderizarFovWorldTrigger();
  renderizarBlipsRadarWT();
  renderizarEfeitosNoMapaWT();
}

function agendarRecalculoVisibilidadeWT() {
  if (!worldTriggerAtivo() || wtRecalculoVisibilidadeAgendado) return;
  wtRecalculoVisibilidadeAgendado = true;
  requestAnimationFrame(() => {
    wtRecalculoVisibilidadeAgendado = false;
    atualizarVisibilidadeTodosTokensWT();
  });
}

function atualizarRadarWorldTrigger() {
  const painel = document.getElementById('wt-radar-lista');
  const contador = document.getElementById('wt-radar-contador');
  if (!painel) return;
  garantirTimerRadarWT();
  const elementos = Object.values(worldTriggerEstado.tokens || {});
  const visiveis = elementos.filter(t => t && sinalRadarVisivelWT(t));
  if (contador) contador.textContent = `${visiveis.length} detectado${visiveis.length === 1 ? '' : 's'}`;
  if (!visiveis.length) {
    painel.innerHTML = '<div class="wt-radar-vazio">Nenhum sinal detectado.</div>';
    return;
  }
  painel.innerHTML = visiveis.map(t => {
    const aliado = ehTokenDoMeuSquad(t);
    const scan = worldTriggerEstado.scans[t.id];
    const fov = !aliado && tokenEstaNoCampoDeVisaoComLoSWT(t)
      && !(t.chameleon && !scan);
    const identificado = aliado || !!scan || fov || ehMestreDaCampanhaAtual();
    const nome = identificado ? escaparHTML(t.nome || 'Agente') : 'Sinal inimigo';
    const squad = identificado ? escaparHTML(t.squad || 'Sem Squad') : 'identidade oculta';
    const tipo = aliado ? 'Aliado' : 'Sinal inimigo';
    const detalhe = aliado ? 'Squad'
      : scan ? `Trion ${scan.trion ?? '?'} · ${scan.padrao || 'posição aproximada'}`
      : fov ? 'Posição exata · campo de visão'
      : 'Pulso do radar · posição do último pulso';
    return `<div class="wt-radar-item"><strong>${tipo}</strong><span>${nome} · ${squad}</span><small>${escaparHTML(detalhe)}${fov && alvoTemCoberturaWT(t) ? ' · cobertura' : ''}</small></div>`;
  }).join('');
}

function renderizarFovWorldTrigger() {
  const camada = document.getElementById('vtt-fov-camada');
  if (!worldTriggerAtivo()) { if (camada) camada.innerHTML = ''; return; }
  if (camada) {
    const previa = typeof VISAO_TOKEN !== 'undefined' && VISAO_TOKEN.preview;
    camada.innerHTML = (ehMestreDaCampanhaAtual() && !previa)
      ? '<div class="wt-fov-mestre">Visão tática do Mestre</div>' : '';
  }
  if (typeof desenharVisaoLimitadaVTT === 'function') desenharVisaoLimitadaVTT();
  renderizarObstaculosMapaWT();
  renderizarBlipsRadarWT();
}

function normalizarSquadNPCsFichaWT(dados){
  const lista = Array.isArray(dados?.wt_squad_npcs) ? dados.wt_squad_npcs : [];
  return [0,1,2].map(i=>{
    const n = lista[i] || {};
    const lados = n.trigger_lados || n.wt_trigger_lados || {};
    const ativos = Array.isArray(n.triggers_ativos) ? n.triggers_ativos.map(String).filter(Boolean) : [];
    const principal = Array.isArray(lados.principal) ? lados.principal.map(String).filter(Boolean) : [];
    const secundario = Array.isArray(lados.secundario) ? lados.secundario.map(String).filter(Boolean) : [];
    const unicos = [...new Set([...ativos,...principal,...secundario])];
    return {
      indice:i,
      nome:String(n.nome||`NPC ${i+1}`),
      funcao:String(n.funcao||''),
      trion:Number(n.trion)||0,
      hpMax:Number(n.hp_max)||50,
      imagem:String(n.imagem||n.imagem_url||''),
      triggers_ativos:unicos,
      trigger_lados:{principal,secundario},
      bagwormAtivo:!!n.bagworm_ativo,
      chameleonAtivo:!!n.chameleon_ativo
    };
  });
}
function sincronizarSquadNPCsEstadoWT(dados){
  if(!worldTriggerAtivo()) return [];
  const defs=normalizarSquadNPCsFichaWT(dados);
  const runtime=Array.isArray(worldTriggerEstado.squadNpcs)?worldTriggerEstado.squadNpcs:[];
  worldTriggerEstado.squadNpcs=defs.map((n,i)=>({
    ...n,
    bagwormAtivo: runtime[i]?.bagwormAtivo ?? n.bagwormAtivo,
    chameleonAtivo: runtime[i]?.chameleonAtivo ?? n.chameleonAtivo
  }));
  salvarEstadoWorldTrigger();
  return worldTriggerEstado.squadNpcs;
}
function obterSquadNPCsWorldTrigger(){
  if((worldTriggerEstado.squadNpcs||[]).length===3){ worldTriggerEstado.squadNpcs=worldTriggerEstado.squadNpcs.map((n,i)=>normalizarNPCRuntimeWT(n,i)); return worldTriggerEstado.squadNpcs; }
  if(Array.isArray(MAMUS_STATE.character.current?.wt_squad_npcs) && MAMUS_STATE.character.current.wt_squad_npcs.length===3) return sincronizarSquadNPCsEstadoWT(MAMUS_STATE.character.current);
  return [];
}
function normalizarTriggersFichaWT(dados){
  if(!dados) return [];
  if(Array.isArray(dados.wt_triggers_ativos)) return dados.wt_triggers_ativos.map(String).filter(Boolean);
  if(typeof dados.wt_triggers_ativos==='string') return dados.wt_triggers_ativos.split(/[,;\n|]+/).map(x=>x.trim()).filter(Boolean);
  if(typeof dados.triggers_equipados==='string') return dados.triggers_equipados.split(/[,;\n|]+/).map(x=>x.trim()).filter(Boolean);
  return [];
}
async function carregarTriggersDaFichaWorldTrigger(){
  if(!worldTriggerAtivo() || !supabaseClient) return [];
  const atuais=normalizarTriggersFichaWT(MAMUS_STATE.character.current);
  if(atuais.length){
    worldTriggerEstado.triggersAtivos=atuais;
    sincronizarSquadNPCsEstadoWT(MAMUS_STATE.character.current);
    salvarEstadoWorldTrigger();
    return atuais;
  }
  try{
    const {data}=await supabaseClient.auth.getSession();
    const uid=data?.session?.user?.id;
    if(!uid || !obterCampanhaIdAtual()) return [];
    const {data:ficha,error}=await supabaseClient.from('fichas').select('dados_ficha').eq('user_id',uid).eq('campanha_id',obterCampanhaIdAtual()).maybeSingle();
    if(error || !ficha?.dados_ficha) return [];
    const triggers=normalizarTriggersFichaWT(ficha.dados_ficha);
    if(triggers.length) MAMUS_STATE.character.current=ficha.dados_ficha;
    worldTriggerEstado.triggersAtivos=triggers;
    sincronizarSquadNPCsEstadoWT(ficha.dados_ficha);
    salvarEstadoWorldTrigger();
    return triggers;
  }catch(err){ console.warn('Não foi possível carregar os Triggers da ficha:',err); return []; }
}
const ARSENAL_WORLD_TRIGGER_FALLBACK=[
  {nome:'Kogetsu',categoria:'Atacante',custoBase:1},
  {nome:'Scorpion',categoria:'Atacante',custoBase:1},
  {nome:'Raygust',categoria:'Atacante',custoBase:1},
  {nome:'Asteroid',categoria:'Artilheiro',custo:1,efeito:'Dano bruto puro'},
  {nome:'Hound',categoria:'Artilheiro',custo:2,efeito:'Projéteis seguem o alvo'},
  {nome:'Viper',categoria:'Artilheiro',custo:'2–3',efeito:'Trajetória definida pelo jogador'},
  {nome:'Meteor',categoria:'Artilheiro',custo:3,efeito:'Dano em área'},
  {nome:'Lightning',categoria:'Sniper',custo:2,efeito:'Tiro rápido, difícil de evitar'},
  {nome:'Egret',categoria:'Sniper',custo:3,efeito:'Tiro equilibrado'},
  {nome:'Ibis',categoria:'Sniper',custo:4,efeito:'Destruição massiva'},
  {nome:'Shield',categoria:'Opcional',custo:'1–2',efeito:'Cria barreira de Trion'},
  {nome:'Bagworm',categoria:'Opcional',custo:'1 por turno',efeito:'Remove usuário do radar'},
  {nome:'Chameleon',categoria:'Opcional',custo:'2 por turno',efeito:'Invisibilidade total'},
  {nome:'Spider',categoria:'Opcional',custo:2,efeito:'Cria fios no cenário'},
  {nome:'Lead Bullet',categoria:'Opcional',custo:3,efeito:'Projétil que pesa o alvo'},
  {nome:'Thruster',categoria:'Opcional',custo:2,efeito:'Impulso de movimento'},
  {nome:'Bail Out',categoria:'Especial',custo:'especial',efeito:'Retirada automática do combate'}
];
function obterDefinicaoTriggerWT(nome){
  const cfg=obterConfiguracaoSistemaAtualWT()||{};
  const a=cfg.arsenal||cfg.especial?.arsenal||{};
  const todos=[...(a.atacantes||[]),...(a.armeiros||[]),...(a.snipers||[]),...(a.opcionais||[])];
  const lista=todos.length?todos:ARSENAL_WORLD_TRIGGER_FALLBACK;
  return lista.find(t=>String(t.nome||'').toLowerCase()===String(nome||'').toLowerCase())||null;
}
function renderizarTriggersAtivosNoMapa(){
  const triggers=worldTriggerEstado.triggersAtivos||[];
  if(!triggers.length) return `<p class="wt-sem-triggers">Sem Trigger equipado — selecione na sua ficha para usar aqui.</p>`;
  return `<div class="wt-triggers-mapa"><strong>Triggers</strong><div class="wt-triggers-mapa-lista">${triggers.map(nome=>{
    const t=obterDefinicaoTriggerWT(nome); const custo=t?.custo??t?.custoBase??'—';
    const n=escaparHTML(nome);
    if(String(nome).toLowerCase()==='bagworm') return `<button type="button" class="wt-trigger-btn ${worldTriggerEstado.bagworm?'ativo':''}" onclick="alternarBagwormWorldTrigger()"> ${n}${worldTriggerEstado.bagworm?' · ATIVO':''}</button>`;
    if(String(nome).toLowerCase()==='chameleon') return `<button type="button" class="wt-trigger-btn ${worldTriggerEstado.chameleon?'ativo':''}" onclick="alternarChameleonWorldTrigger()"> ${n}${worldTriggerEstado.chameleon?' · ATIVO':''}</button>`;
    return `<button type="button" class="wt-trigger-btn" onclick="usarTriggerWorldTrigger('${n}')"> ${n}<small>${escaparHTML(rotuloCustoAlcanceWT(nome))}</small></button>`;
  }).join('')}</div></div>`;
}
function usarTriggerWorldTrigger(nome){
  if(!worldTriggerAtivo()) return;
  if(!(worldTriggerEstado.triggersAtivos||[]).some(x=>String(x).toLowerCase()===String(nome).toLowerCase())) return mostrarPopup('Esse Trigger não está equipado na sua ficha.');
  armarUsoTriggerWT(nome);
}

function renderizarSquadNPCsNoMapaWT(){
  const npcs=obterSquadNPCsWorldTrigger();
  if(!npcs.length) return '';
  return `<div class="wt-squad-roster"><div class="wt-squad-roster-head"><strong>Seu squad</strong><small>3 NPCs sob seu controle</small></div><div class="wt-squad-roster-grid">${npcs.map((n,i)=>{
    const bag=npcTemTriggerWT(n,'bagworm');
    const cham=npcTemTriggerWT(n,'chameleon');
    const qtd=(n.triggers_ativos||[]).length;
    return `<div class="wt-npc-card"><div class="wt-npc-info"><strong>${escaparHTML(n.nome||`NPC ${i+1}`)}</strong><small>${escaparHTML(n.funcao||'Função não definida')} · ${escaparHTML(rotuloTrionNPCWT(i,n))}</small></div><div class="wt-npc-actions">${bag?`<button type="button" class="${n.bagwormAtivo?'ativo':''}" aria-pressed="${!!n.bagwormAtivo}" title="Bagworm do NPC" onclick="alternarBagwormNPCWorldTrigger(${i})">Bagworm ${n.bagwormAtivo?'ON':'OFF'}</button>`:''}${cham?`<button type="button" class="${n.chameleonAtivo?'ativo':''}" aria-pressed="${!!n.chameleonAtivo}" title="Chameleon do NPC" onclick="alternarChameleonNPCWorldTrigger(${i})">Chameleon ${n.chameleonAtivo?'ON':'OFF'}</button>`:''}<button type="button" aria-expanded="${wtNpcTriggersAberto===i}" onclick="usarTriggerNPCWorldTrigger(${i})">Triggers${qtd?` (${qtd})`:''}</button></div>${wtNpcTriggersAberto===i?`<div class="wt-npc-triggers-lista">${(n.triggers_ativos||[]).filter(t=>!['bagworm','chameleon'].includes(String(t).toLowerCase())).map(t=>`<button type="button" onclick="usarTriggerDoNPCWT(${i},'${escaparHTML(t)}')">${escaparHTML(t)}<small>${escaparHTML(rotuloCustoAlcanceWT(t))}</small></button>`).join('')||'<small>Sem Trigger de ação equipado.</small>'}</div>`:''}</div>`;
  }).join('')}</div></div>`;
}
function atualizarTokenNPCWorldTrigger(indice){
  const n=obterSquadNPCsWorldTrigger()[indice];
  if(!n) return;
  const nick=obterMeuNickWT(); const base=normalizarIdTokenWT(nick); const id=`token_${base}_npc_${indice+1}`;
  const token=document.getElementById(id);
  if(!token) return;
  token.dataset.tokenBagworm=String(!!n.bagwormAtivo);
  token.dataset.tokenChameleon=String(!!n.chameleonAtivo);
  token.dataset.tokenTriggers=JSON.stringify(n.triggers_ativos||[]);
  token.dataset.tokenTrion=String(n.trion||'');
  registrarTokenNoRadarWT(id,n.nome,parseFloat(token.style.left)||0,parseFloat(token.style.top)||0,worldTriggerEstado.meuSquad,!!n.bagwormAtivo,!!n.chameleonAtivo,n.trion||null,n.triggers_ativos||[]);
  aplicarVisibilidadeTokenWT(token);
  transmitirMovimentoToken(token,parseFloat(token.style.left)||0,parseFloat(token.style.top)||0);
  agendarPersistenciaToken(token, true);
}
function alternarBagwormNPCWorldTrigger(indice){
  const n=obterSquadNPCsWorldTrigger()[indice]; if(!n)return;
  if(!npcTemTriggerWT(n,'bagworm'))return mostrarPopup('Esse NPC não possui Bagworm equipado.');
  n.bagwormAtivo=!n.bagwormAtivo; salvarEstadoWorldTrigger(); atualizarTokenNPCWorldTrigger(indice); renderizarPainelWTSeNecessario(); mostrarPopup(` ${n.nome}: Bagworm ${n.bagwormAtivo?'ativado':'desativado'}.`);
}
function alternarChameleonNPCWorldTrigger(indice){
  const n=obterSquadNPCsWorldTrigger()[indice]; if(!n)return;
  if(!npcTemTriggerWT(n,'chameleon'))return mostrarPopup('Esse NPC não possui Chameleon equipado.');
  n.chameleonAtivo=!n.chameleonAtivo; salvarEstadoWorldTrigger(); atualizarTokenNPCWorldTrigger(indice); renderizarPainelWTSeNecessario(); mostrarPopup(` ${n.nome}: Chameleon ${n.chameleonAtivo?'ativado':'desativado'}.`);
}
let wtNpcTriggersAberto=null;
function usarTriggerNPCWorldTrigger(indice){
  const n=obterSquadNPCsWorldTrigger()[indice]; if(!n)return;
  wtNpcTriggersAberto = wtNpcTriggersAberto===indice ? null : indice;
  renderizarPainelWTSeNecessario();
}
function usarTriggerDoNPCWT(indice,nome){
  const n=obterSquadNPCsWorldTrigger()[indice]; if(!n)return;
  if(!npcTemTriggerWT(n,nome)) return mostrarPopup('Esse NPC não possui esse Trigger equipado.');
  const base=normalizarIdTokenWT(obterMeuNickWT());
  armarUsoTriggerWT(nome,`token_${base}_npc_${indice+1}`,n.nome);
}
window.usarTriggerDoNPCWT=usarTriggerDoNPCWT;
function normalizarIdTokenWT(valor){ return String(valor||'jogador').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'') || 'jogador'; }
function obterPosicaoFormacaoNPCWT(indice, baseX, baseY){
  const offsets=[[0,0],[6,0],[0,6],[6,6]];
  const o=offsets[indice+1]||[6,6];
  return {x:Math.max(2,Math.min(98,baseX+o[0])),y:Math.max(2,Math.min(98,baseY+o[1]))};
}
function sincronizarTokensSquadWorldTrigger(baseX=10,baseY=10,tamanho=45){
  if(!worldTriggerAtivo()) return;
  garantirSquadProprioWT();
  const fichaNpcs=Array.isArray(MAMUS_STATE.character.current?.wt_squad_npcs)?MAMUS_STATE.character.current.wt_squad_npcs:[];
  if(fichaNpcs.length!==3) return;
  const npcs=obterSquadNPCsWorldTrigger(); if(npcs.length!==3)return;
  const nick=obterMeuNickWT(); const base=normalizarIdTokenWT(nick);
  npcs.forEach((n,i)=>{
    const pos=obterPosicaoFormacaoNPCWT(i,baseX,baseY);
    const id=`token_${base}_npc_${i+1}`;
    criarElementoToken(id,n.nome,pos.x,pos.y,tamanho,n.imagem||'',Number(n.hpMax)||50,Number(n.hpMax)||50,true,{ownerNick:nick,squad:worldTriggerEstado.meuSquad,bagworm:!!n.bagwormAtivo,chameleon:!!n.chameleonAtivo,trion:n.trion||null,triggers:n.triggers_ativos||[],tipo:'npc_squad',npcIndex:i,ownerUserId:window.usuarioAtualId||''});
    const npcToken = document.getElementById(id); if(npcToken) agendarPersistenciaToken(npcToken, true);
    if(canalMesa) canalMesa.send({type:'broadcast',event:'vtt_mover_token',payload:{id,nome:n.nome,x:pos.x,y:pos.y,tamanho,imagem:n.imagem||'',hpAtual:Number(n.hpMax)||50,hpMax:Number(n.hpMax)||50,campanha_id:obterCampanhaIdAtual(),squad:worldTriggerEstado.meuSquad||'',bagworm:!!n.bagwormAtivo,chameleon:!!n.chameleonAtivo,trion:n.trion||null,triggers:n.triggers_ativos||[],ownerNick:nick,ownerUserId:window.usuarioAtualId||'',tipo:'npc_squad',npcIndex:i}});
  });
}
function wtPainelRecolhido(){
  try{ return localStorage.getItem('wt-painel-recolhido')==='1'; }catch(err){ return false; }
}
function alternarPainelWorldTrigger(){
  const painel=document.getElementById('wt-mesa-painel');
  if(!painel) return;
  const recolhido=painel.classList.toggle('recolhido');
  try{ localStorage.setItem('wt-painel-recolhido',recolhido?'1':'0'); }catch(err){}
  const btn=painel.querySelector('.wt-painel-alternar');
  if(btn){ btn.setAttribute('aria-expanded',String(!recolhido)); btn.textContent=recolhido?'Expandir':'Recolher'; }
}
function renderizarPainelWorldTrigger() {
  if (!worldTriggerAtivo()) return '';
  const recolhido=wtPainelRecolhido();
  return `
 <div class="wt-mesa-painel${recolhido?' recolhido':''}" id="wt-mesa-painel">
 <div class="wt-mesa-cabecalho">
 <div class="wt-mesa-titulo"><strong>World Trigger</strong><small>Campo tático</small></div>
 <span id="wt-radar-contador">0 detectados</span>
 <button type="button" class="wt-painel-alternar" aria-expanded="${!recolhido}" aria-controls="wt-mesa-corpo" onclick="alternarPainelWorldTrigger()">${recolhido?'Expandir':'Recolher'}</button>
 </div>
 <div class="wt-mesa-corpo" id="wt-mesa-corpo">
 <div class="wt-mesa-controles">
 <label class="wt-squad-campo"><span>Squad</span><input id="wt-meu-squad" type="text" maxlength="40" placeholder="Ex.: A-01" value="${escaparHTML(worldTriggerEstado.meuSquad || '')}"></label>
 <button type="button" onclick="salvarSquadWorldTrigger()">Salvar squad</button>
 <button type="button" onclick="scanWorldTrigger()">Scan</button>
 <button type="button" onclick="analysisWorldTrigger()">Analysis</button>
 <label class="wt-fov-controle"><span>Alcance</span><input id="wt-fov-range" type="range" min="3" max="20" step="1" value="${worldTriggerEstado.campoVisaoCelulas || 8}" oninput="alterarCampoVisaoWorldTrigger(this.value)"><span id="wt-fov-label">${worldTriggerEstado.campoVisaoCelulas || 8}c</span></label>
 <span class="wt-visao-girar" role="group" aria-label="Girar campo de visão">
 <button type="button" aria-label="Girar para a esquerda" title="Girar para a esquerda (Q)" onclick="girarTokenVisao(-15)">&#8634;</button>
 <button type="button" aria-label="Girar para a direita" title="Girar para a direita (E)" onclick="girarTokenVisao(15)">&#8635;</button>
 </span>
 <label class="wt-fov-controle"><span>Ângulo</span><input id="wt-visao-angulo" type="range" min="30" max="360" step="15" value="90" oninput="definirAnguloVisaoToken(this.value);document.getElementById('wt-visao-angulo-label').textContent=this.value+'°'" aria-label="Ângulo do campo de visão"><span id="wt-visao-angulo-label">90°</span></label>
 ${ehMestreDaCampanhaAtual() ? `<label class="wt-visao-mestre-linha"><input id="wt-visao-limitada" type="checkbox" ${typeof visaoLimitadaAtiva==='function'&&visaoLimitadaAtiva()?'checked':''} onchange="alternarVisaoLimitadaCampanha(this.checked)"> Visão limitada</label>
 <button type="button" aria-pressed="${typeof VISAO_TOKEN!=='undefined'&&VISAO_TOKEN.preview?'true':'false'}" onclick="alternarPreviaVisaoPlayer()">Prévia do player</button>` : ''}
 </div>
 ${renderizarPartidaWT()}
 ${renderizarControlesMapaTaticoWT()}
 ${renderizarTriggersAtivosNoMapa()}
 ${renderizarEfeitosTriggerWT()}
 ${renderizarSquadNPCsNoMapaWT()}
 <div class="wt-radar-lista" id="wt-radar-lista"><div class="wt-radar-vazio">Nenhum sinal detectado.</div></div>
 </div>
 </div>`;
}

function salvarSquadWorldTrigger() {
  const input = document.getElementById('wt-meu-squad');
  worldTriggerEstado.meuSquad = String(input?.value || '').trim();
  salvarEstadoWorldTrigger();
  atualizarVisibilidadeTodosTokensWT();
  mostrarPopup(worldTriggerEstado.meuSquad ? `Squad definido: ${worldTriggerEstado.meuSquad}` : 'Squad removido.');
}

function alterarCampoVisaoWorldTrigger(valor) {
  if (!worldTriggerAtivo()) return;
  worldTriggerEstado.campoVisaoCelulas = Math.max(3, Math.min(20, Number(valor) || 8));
  const label = document.getElementById('wt-fov-label');
  if (label) label.textContent = `${worldTriggerEstado.campoVisaoCelulas}c`;
  salvarEstadoWorldTrigger();
  if (typeof definirAlcanceVisaoToken === 'function') definirAlcanceVisaoToken(worldTriggerEstado.campoVisaoCelulas);
  atualizarVisibilidadeTodosTokensWT();
}

function alternarBagwormWorldTrigger() {
  if (!worldTriggerAtivo()) return;
  if (!(worldTriggerEstado.triggersAtivos || []).some(x => String(x).toLowerCase() === 'bagworm')) return mostrarPopup('Bagworm não está equipado na sua ficha.');
  worldTriggerEstado.bagworm = !worldTriggerEstado.bagworm;
  salvarEstadoWorldTrigger();
  atualizarEstadoTokenProprioWT();
  renderizarPainelWTSeNecessario();
  mostrarPopup(worldTriggerEstado.bagworm ? 'Bagworm ativado: você saiu do radar.' : 'Bagworm desativado.');
}

function alternarChameleonWorldTrigger() {
  if (!worldTriggerAtivo()) return;
  if (!(worldTriggerEstado.triggersAtivos || []).some(x => String(x).toLowerCase() === 'chameleon')) return mostrarPopup('Chameleon não está equipado na sua ficha.');
  worldTriggerEstado.chameleon = !worldTriggerEstado.chameleon;
  salvarEstadoWorldTrigger();
  atualizarEstadoTokenProprioWT();
  renderizarPainelWTSeNecessario();
  mostrarPopup(worldTriggerEstado.chameleon ? 'Chameleon ativado: você ficou invisível.' : 'Chameleon desativado.');
}

// Competitivo sessao unica: squad proprio nasce do nick, sem burocracia.
// Visao/radar sao do player+squad dele, nunca do grupo todo.
function garantirSquadProprioWT() {
  if (!worldTriggerEstado.meuSquad) {
    worldTriggerEstado.meuSquad = obterMeuNickWT();
    salvarEstadoWorldTrigger();
  }
  return worldTriggerEstado.meuSquad;
}
function atualizarEstadoTokenProprioWT() {
  if (!worldTriggerAtivo()) return;
  garantirSquadProprioWT();
  const nick = obterMeuNickWT().trim().toLowerCase();
  document.querySelectorAll('.vtt-token').forEach(token => {
    const nome = String(token.dataset.tokenNome || '').trim().toLowerCase();
    if (nome !== nick) return;
    token.dataset.tokenSquad = worldTriggerEstado.meuSquad;
    token.dataset.tokenBagworm = String(!!worldTriggerEstado.bagworm);
    token.dataset.tokenChameleon = String(!!worldTriggerEstado.chameleon);
    token.dataset.tokenX = token.style.left.replace('%','');
    token.dataset.tokenY = token.style.top.replace('%','');
    registrarTokenNoRadarWT(token.dataset.tokenId, token.dataset.tokenNome, parseFloat(token.style.left) || 0, parseFloat(token.style.top) || 0, token.dataset.tokenSquad, token.dataset.tokenBagworm === 'true', token.dataset.tokenChameleon === 'true', token.dataset.tokenTrion || null, (() => { try { return JSON.parse(token.dataset.tokenTriggers || '[]'); } catch (err) { return []; } })());
    aplicarVisibilidadeTokenWT(token);
    transmitirMovimentoToken(token, parseFloat(token.style.left) || 0, parseFloat(token.style.top) || 0);
  });
}

function aplicarVisibilidadeTokenWT(token) {
  if (!token || !worldTriggerAtivo()) return;
  const oculto = !tokenVisivelParaMim(token);
  token.style.visibility = oculto ? 'hidden' : 'visible';
  const eliminado = agenteEliminadoWT(token.dataset.tokenId);
  token.style.opacity = oculto ? '0' : (eliminado ? '0.35' : '1');
  token.style.filter = eliminado ? 'grayscale(1)' : '';
  token.style.pointerEvents = oculto ? 'none' : 'auto';
}

function registrarTokenNoRadarWT(id, nome, x, y, squad, bagworm, chameleon, trionAtual = null, triggers = []) {
  if (!worldTriggerAtivo()) return;
  const elVisao = document.getElementById(id);
  const visaoReg = (typeof visaoDoToken === 'function' && elVisao) ? visaoDoToken(elVisao) : {};
  worldTriggerEstado.tokens[id] = { id, nome, x, y, squad: squad || '', bagworm: !!bagworm, chameleon: !!chameleon, trion: trionAtual, triggers: Array.isArray(triggers) ? triggers : [], direcao: visaoReg.direcao, anguloVisao: visaoReg.angulo, alcanceVisao: visaoReg.alcance };
  agendarRecalculoVisibilidadeWT();
}

function scanWorldTrigger() {
  if (!worldTriggerAtivo()) return;
  const candidatos = Object.values(worldTriggerEstado.tokens || {}).filter(t => !ehTokenDoMeuSquad(t));
  if (!candidatos.length) return mostrarPopup('Scan: nenhum inimigo detectável na mesa.');

  // O Scan é a exceção que quebra o Chameleon e pode localizar um Bagworm
  // mesmo fora do campo de visão. A descoberta é local ao operador que fez o Scan.
  const ocultos = candidatos.filter(t => tokenEstaOcultoNoRadar(t));
  const alvo = (ocultos.length ? ocultos : candidatos)[Math.floor(Math.random() * (ocultos.length ? ocultos : candidatos).length)];
  worldTriggerEstado.scans[alvo.id] = { trion: alvo.trion ?? '?', padrao: 'posição aproximada', momento: Date.now() };
  salvarEstadoWorldTrigger();
  atualizarVisibilidadeTodosTokensWT();
  mostrarPopup(`Scan encontrou ${alvo.nome || 'um inimigo'} em posição aproximada.`);
  tocarSom('ping');
}

function analysisWorldTrigger() {
  if (!worldTriggerAtivo()) return;
  const candidatos = Object.values(worldTriggerEstado.tokens || {}).filter(t => !ehTokenDoMeuSquad(t));
  if (!candidatos.length) return mostrarPopup('Analysis: nenhum alvo disponível.');
  const alvo = candidatos.find(t => worldTriggerEstado.scans[t.id]) || candidatos[0];
  const trion = alvo.trion ?? '?';
  worldTriggerEstado.scans[alvo.id] = { ...(worldTriggerEstado.scans[alvo.id] || {}), trion, padrao: 'combate identificado', analisado: true, momento: Date.now() };
  salvarEstadoWorldTrigger();
  atualizarVisibilidadeTodosTokensWT();
  mostrarPopup(`Analysis: ${alvo.nome || 'alvo'} · Trion ${trion} · padrão de combate identificado.`);
}

function renderizarPainelWTSeNecessario() {
  const host = document.getElementById('wt-mesa-painel-host');
  if (host) host.innerHTML = renderizarPainelWorldTrigger();
  atualizarRadarWorldTrigger();
}

// --- FEEDBACK SONORO E TÁTIL (sem arquivos externos) ---


window.MAMUS_WT_MODULE = {
  getState: () => worldTriggerEstado,
  applyTacticalMap: (mapaTatico) => {
    if (!mapaTatico) return;
    worldTriggerEstado.mapaTatico = normalizarMapaTaticoWT(mapaTatico);
    worldTriggerEstado.ultimaSincronizacaoTatica = Date.now();
    renderizarObstaculosMapaWT();
    aplicarPartidaNosTokensWT();
    if (ehMestreDaCampanhaAtual()) persistirMapaTaticoSupabaseWT();
    renderizarPainelWTSeNecessario();
    agendarRecalculoVisibilidadeWT();
  },
  onFichaUpdated: (dados) => {
    if (!worldTriggerAtivo()) return;
    worldTriggerEstado.triggersAtivos = normalizarTriggersFichaWT(dados);
    sincronizarSquadNPCsEstadoWT(dados);
    atualizarVisibilidadeTodosTokensWT();
  },
  isActive: () => worldTriggerAtivo(),
  persist: () => salvarEstadoWorldTrigger()
};

window.MAMUS_RPG_MODULES?.register('world_trigger', window.MAMUS_WT_MODULE);

// --- USOS DE TRIGGER NO MAPA (a partir do arsenal cadastrado) ---
// Cada Trigger equipado vira um uso desenhado no mapa, compartilhado
// com a campanha e persistido (vtt_tokens tipo wt_efeito, dono =
// quem usou; mestre apaga qualquer um). Sem regra inventada: forma
// segue o efeito cadastrado no sistema.
const USOS_TRIGGER_WT = {
  'kogetsu':      { forma:'linha',  rotulo:'Corte', instrucao:'clique no alvo/direção do corte' },
  'scorpion':     { forma:'linha',  rotulo:'Lâmina', instrucao:'clique no alvo da lâmina' },
  'raygust':      { forma:'linha',  rotulo:'Avanço/escudo', instrucao:'clique na direção do avanço' },
  'asteroid':     { forma:'linha',  rotulo:'Disparo', instrucao:'clique no alvo do disparo' },
  'hound':        { forma:'curva',  rotulo:'Projéteis guiados', instrucao:'clique no alvo; os projéteis seguem até ele' },
  'viper':        { forma:'segmento', rotulo:'Trajetória', instrucao:'clique em 2 pontos da trajetória definida' },
  'meteor':       { forma:'area',   rotulo:'Dano em área', instrucao:'clique no centro da área' },
  'lightning':    { forma:'linha',  rotulo:'Tiro rápido', instrucao:'clique no alvo do tiro' },
  'egret':        { forma:'linha',  rotulo:'Tiro', instrucao:'clique no alvo do tiro' },
  'ibis':         { forma:'linha',  rotulo:'Tiro pesado', instrucao:'clique no alvo do tiro' },
  'shield':       { forma:'segmento', rotulo:'Barreira de Trion', instrucao:'clique nos 2 pontos da barreira' },
  'spider':       { forma:'segmento', rotulo:'Fio', instrucao:'clique nos 2 pontos onde o fio fica preso' },
  'lead bullet':  { forma:'marcador', rotulo:'Peso', instrucao:'clique no alvo que vai ficar pesado' },
  'thruster':     { forma:'marcador', rotulo:'Impulso', instrucao:'clique no destino do impulso' },
  'bail out':     { forma:'marcador', rotulo:'Retirada', instrucao:'clique onde o agente sai de combate' }
};
let wtUsoArmado = null; // {nome, forma, pontos:[]}
let wtEfeitosMapa = []; // [{id,nome,forma,x,y,x2,y2,autor,ownerUserId}]

function armarUsoTriggerWT(nome, origemTokenId, autorNome) {
  const uso = USOS_TRIGGER_WT[String(nome).toLowerCase()];
  if (!uso) return mostrarPopup(`${nome}: uso no mapa ainda não mapeado.`);
  if (String(nome).toLowerCase()==='bail out') return executarBailOutWT(origemTokenId || obterMeuTokenWT()?.dataset?.tokenId || obterMeuTokenWT()?.id);
  if (!document.getElementById('vtt-mapa-scaler')) return mostrarPopup('Publique/abre o mapa primeiro para usar o Trigger nele.');
  wtUsoArmado = { nome, forma: uso.forma, pontos: [], origemTokenId: origemTokenId||'', autorNome: autorNome||'' };
  mostrarPopup(`${nome} — ${uso.rotulo}: ${uso.instrucao}.`);
  renderizarPainelWTSeNecessario();
}
function cancelarUsoTriggerWT() { wtUsoArmado = null; renderizarPainelWTSeNecessario(); }
window.cancelarUsoTriggerWT = cancelarUsoTriggerWT;

function origemUsoTriggerWT() {
  const origemEl = wtUsoArmado?.origemTokenId ? document.getElementById(wtUsoArmado.origemTokenId) : null;
  const meu = origemEl || obterMeuTokenWT();
  const p = meu ? obterCoordenadasTokenWT(meu) : null;
  return p && Number.isFinite(p.x) ? { x:p.x, y:p.y } : { x:50, y:50 };
}

// Clique no mapa com uso armado (captura antes de pan/ferramentas).
document.addEventListener('click', (event) => {
  if (!wtUsoArmado || !worldTriggerAtivo()) return;
  const scaler = event.target.closest?.('#vtt-mapa-scaler');
  if (!scaler || event.target.closest('.vtt-token')) return;
  const rect = scaler.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const ponto = { x: Math.max(0,Math.min(100,((event.clientX-rect.left)/rect.width)*100)),
                  y: Math.max(0,Math.min(100,((event.clientY-rect.top)/rect.height)*100)) };
  event.preventDefault(); event.stopPropagation();
  wtUsoArmado.pontos.push(ponto);
  const precisa = wtUsoArmado.forma === 'segmento' ? 2 : 1;
  if (wtUsoArmado.pontos.length < precisa) { mostrarPopup(`${wtUsoArmado.nome}: clique no segundo ponto.`); return; }
  const armado = wtUsoArmado;
  const { nome, forma, pontos } = armado;
  const origem = forma === 'segmento' ? pontos[0] : origemUsoTriggerWT();
  const destino = forma === 'segmento' ? pontos[1] : pontos[0];
  const validacao = validarECobrarUsoTriggerWT(nome, armado, origem, destino, pontos);
  if (!validacao.ok) { wtUsoArmado.pontos = []; mostrarPopup(validacao.motivo); return; }
  wtUsoArmado = null;
  registrarEfeitoTriggerWT({ nome, forma, x:origem.x, y:origem.y, x2:destino.x, y2:destino.y, autor: armado.autorNome || obterMeuNickWT() });
}, true);

async function registrarEfeitoTriggerWT(efeito) {
  const id = 'wt_efeito_' + Date.now().toString(36) + Math.random().toString(36).slice(2,7);
  const registro = { ...efeito, id, autor: efeito.autor || obterMeuNickWT(), ownerUserId: window.usuarioAtualId || '' };
  wtEfeitosMapa.push(registro);
  renderizarEfeitosNoMapaWT(); renderizarPainelWTSeNecessario();
  mostrarPopup(`${efeito.nome} marcado no mapa para a campanha.`);
  if (canalMesa) canalMesa.send({ type:'broadcast', event:'wt_efeito', payload:{ campanha_id:obterCampanhaIdAtual(), efeito:registro } });
  if (supabaseClient && obterCampanhaIdAtual()) {
    const { error } = await supabaseClient.from('vtt_tokens').insert({
      campanha_id: obterCampanhaIdAtual(), id, nome: efeito.nome, tipo:'wt_efeito',
      owner_user_id: window.usuarioAtualId || null, owner_nick: registro.autor,
      x: efeito.x, y: efeito.y, tamanho: 0, hp_atual: 0, hp_max: 0,
      triggers: [registro], atualizado_em: new Date().toISOString()
    });
    if (error) mostrarPopup('Efeito visível agora, mas não salvou para depois: ' + error.message);
  }
}

function aplicarEfeitoRecebidoWT(efeito) {
  if (!efeito?.id || wtEfeitosMapa.some(e => e.id === efeito.id)) return;
  wtEfeitosMapa.push(efeito);
  renderizarEfeitosNoMapaWT(); renderizarPainelWTSeNecessario();
}
window.aplicarEfeitoRecebidoWT = aplicarEfeitoRecebidoWT;
function removerEfeitoRecebidoWT(id) {
  wtEfeitosMapa = wtEfeitosMapa.filter(e => e.id !== id);
  renderizarEfeitosNoMapaWT(); renderizarPainelWTSeNecessario();
}
window.removerEfeitoRecebidoWT = removerEfeitoRecebidoWT;

async function removerEfeitoTriggerWT(id) {
  const efeito = wtEfeitosMapa.find(e => e.id === id);
  if (!efeito) return;
  if (!ehMestreDaCampanhaAtual() && efeito.ownerUserId && efeito.ownerUserId !== window.usuarioAtualId) {
    return mostrarPopup('Só quem usou o Trigger (ou o mestre) apaga esse efeito.');
  }
  wtEfeitosMapa = wtEfeitosMapa.filter(e => e.id !== id);
  renderizarEfeitosNoMapaWT(); renderizarPainelWTSeNecessario();
  if (canalMesa) canalMesa.send({ type:'broadcast', event:'wt_efeito_remover', payload:{ campanha_id:obterCampanhaIdAtual(), id } });
  if (supabaseClient) {
    const { error } = await supabaseClient.from('vtt_tokens').delete().eq('campanha_id', obterCampanhaIdAtual()).eq('id', id);
    if (error) mostrarPopup('Efeito apagado da tela, mas não do banco: ' + error.message);
  }
}
window.removerEfeitoTriggerWT = removerEfeitoTriggerWT;

function carregarEfeitosTriggerWT(linhas) {
  wtEfeitosMapa = (linhas || []).map(t => {
    const e = Array.isArray(t.triggers) ? t.triggers[0] : null;
    return e?.id ? { ...e, ownerUserId: t.owner_user_id || e.ownerUserId || '' } : null;
  }).filter(Boolean);
  renderizarEfeitosNoMapaWT();
}
window.carregarEfeitosTriggerWT = carregarEfeitosTriggerWT;

function efeitoVisivelParaMimWT(e) {
  if (!e) return false;
  const previa = typeof VISAO_TOKEN !== 'undefined' && VISAO_TOKEN.preview;
  if (ehMestreDaCampanhaAtual() && !previa) return true;
  if (!previa && String(e.autor || '').trim().toLowerCase() === obterMeuNickWT().trim().toLowerCase()) return true;
  if (typeof visaoLimitadaAtiva === 'function' && !visaoLimitadaAtiva()) return true;
  if (typeof pontoVisivelParaMim !== 'function') return true;
  return pontoVisivelParaMim(Number(e.x), Number(e.y)) || pontoVisivelParaMim(Number(e.x2), Number(e.y2));
}
function renderizarEfeitosNoMapaWT() {
  const camada = document.getElementById('vtt-efeitos-camada');
  if (!camada) return;
  const formas = wtEfeitosMapa.filter(efeitoVisivelParaMimWT).map(e => {
    const n = escaparHTML(e.nome || 'Trigger');
    if (e.forma === 'area') return `<circle class="wt-efeito-area" cx="${e.x2}" cy="${e.y2}" r="8"/><text class="wt-efeito-rotulo" x="${e.x2}" y="${Math.max(2,e.y2-9)}">${n}</text>`;
    if (e.forma === 'marcador') return `<circle class="wt-efeito-marcador" cx="${e.x2}" cy="${e.y2}" r="2.2"/><text class="wt-efeito-rotulo" x="${e.x2}" y="${Math.max(2,e.y2-3.5)}">${n}</text>`;
    if (e.forma === 'curva') {
      const mx = (e.x+e.x2)/2, my = Math.min(e.y,e.y2)-12;
      return `<path class="wt-efeito-linha curva" d="M ${e.x} ${e.y} Q ${mx} ${my} ${e.x2} ${e.y2}"/><circle class="wt-efeito-marcador" cx="${e.x2}" cy="${e.y2}" r="1.6"/><text class="wt-efeito-rotulo" x="${e.x2}" y="${Math.max(2,e.y2-3)}">${n}</text>`;
    }
    return `<line class="wt-efeito-linha ${e.forma==='segmento'?'segmento':''}" x1="${e.x}" y1="${e.y}" x2="${e.x2}" y2="${e.y2}"/><circle class="wt-efeito-marcador" cx="${e.x2}" cy="${e.y2}" r="1.6"/><text class="wt-efeito-rotulo" x="${(e.x+e.x2)/2}" y="${Math.max(2,(e.y+e.y2)/2-2)}">${n}</text>`;
  }).join('');
  camada.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${formas}</svg>`;
}
window.renderizarEfeitosNoMapaWT = renderizarEfeitosNoMapaWT;

function renderizarEfeitosTriggerWT() {
  const armado = wtUsoArmado ? `<div class="wt-uso-armado">${escaparHTML(wtUsoArmado.nome)} armado: clique no mapa. <button type="button" onclick="cancelarUsoTriggerWT()">Cancelar</button></div>` : '';
  if (!wtEfeitosMapa.length) return armado;
  const visiveis = wtEfeitosMapa.filter(efeitoVisivelParaMimWT);
  if (!visiveis.length) return armado;
  return armado + `<div class="wt-efeitos-lista"><strong>Efeitos no mapa</strong>${visiveis.map(e =>
    `<span class="wt-efeito-item">${escaparHTML(e.nome)} · ${escaparHTML(e.autor||'')} <button type="button" aria-label="Apagar efeito ${escaparHTML(e.nome)}" onclick="removerEfeitoTriggerWT('${escaparHTML(e.id)}')">×</button></span>`).join('')}</div>`;
}

// --- PARTIDA RANK WARS: turno/Trion, alcance, NPC, placar/Bail Out,
// movimento limitado. Estado vive em dados_taticos.partida (mesma
// linha do mapa tatico): broadcast wt_mapa_tatico + persistencia na
// coluna existente, sem SQL novo. Mestre espectador comanda turno,
// config, spawn e placar manual; custo/movimento valem para todos.
const WT_PARTIDA_PADRAO = {
  movimentoCasas: 6,
  alcances: { atacante: 2, armeiro: 8, sniper: 20, opcional: 6, especial: 0 }
};
function normalizarPartidaWT(src) {
  if (!src || typeof src !== 'object') return null;
  const cfg = src.config && typeof src.config === 'object' ? src.config : {};
  const alc = cfg.alcances && typeof cfg.alcances === 'object' ? cfg.alcances : {};
  const num = (v, d, min, max) => { const n = Number(v); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : d; };
  const agentes = {};
  Object.entries(src.agentes && typeof src.agentes === 'object' ? src.agentes : {}).forEach(([id, a]) => {
    if (!a || typeof a !== 'object') return;
    agentes[String(id)] = {
      nome: String(a.nome || ''), squad: String(a.squad || ''),
      trionMax: num(a.trionMax, 30, 1, 1000),
      trionAtual: num(a.trionAtual, num(a.trionMax, 30, 1, 1000), 0, 1000),
      movimentoGasto: num(a.movimentoGasto, 0, 0, 999),
      gastoTurno: num(a.gastoTurno, 0, 0, 999),
      eliminado: !!a.eliminado
    };
  });
  const placar = {};
  Object.entries(src.placar && typeof src.placar === 'object' ? src.placar : {}).forEach(([sq, v]) => {
    placar[String(sq)] = { pontos: num(v?.pontos, 0, 0, 9999) };
  });
  return {
    ativa: !!src.ativa, encerrada: !!src.encerrada,
    turno: Math.max(1, Math.trunc(num(src.turno, 1, 1, 9999))),
    vencedor: String(src.vencedor || ''),
    firstBlood: !!src.firstBlood,
    config: {
      movimentoCasas: num(cfg.movimentoCasas, WT_PARTIDA_PADRAO.movimentoCasas, 1, 40),
      movimentoLivre: !!cfg.movimentoLivre,
      alcances: {
        atacante: num(alc.atacante, 2, 0, 60), armeiro: num(alc.armeiro, 8, 0, 60),
        sniper: num(alc.sniper, 20, 0, 80), opcional: num(alc.opcional, 6, 0, 60),
        especial: 0
      }
    },
    agentes, placar,
    spawns: (Array.isArray(src.spawns) ? src.spawns : []).slice(0, 8)
      .filter(sp => sp && Number.isFinite(Number(sp.x)) && Number.isFinite(Number(sp.y)))
      .map((sp, i) => ({ id: String(sp.id || 'spawn_' + i), nome: String(sp.nome || 'Spawn ' + (i + 1)), x: num(sp.x, 50, 0, 100), y: num(sp.y, 50, 0, 100) })),
    log: (Array.isArray(src.log) ? src.log : []).slice(-40).map(String)
  };
}
function obterPartidaWT() {
  const mapa = obterMapaTaticoWT();
  if (mapa.partida && !mapa.partida.config) mapa.partida = normalizarPartidaWT(mapa.partida);
  return mapa.partida || null;
}
function garantirPartidaWT() {
  const mapa = obterMapaTaticoWT();
  if (!mapa.partida) mapa.partida = normalizarPartidaWT({ ativa: false, turno: 1, config: {}, agentes: {}, placar: {}, spawns: [], log: [] });
  return mapa.partida;
}
function logPartidaWT(texto) {
  const partida = garantirPartidaWT();
  partida.log.push(`T${partida.turno} · ${texto}`);
  partida.log = partida.log.slice(-40);
}
function sincronizarPartidaWT() {
  salvarEstadoWorldTrigger();
  aplicarPartidaNosTokensWT();
  renderizarPainelWTSeNecessario();
  transmitirMapaTaticoWT();
}
function agenteEliminadoWT(tokenId) {
  if (!tokenId) return false;
  return !!obterPartidaWT()?.agentes?.[String(tokenId)]?.eliminado;
}
function tokensAgentesWT() {
  return Array.from(document.querySelectorAll('.vtt-token')).filter(t => {
    const tipo = t.dataset.tokenTipo || '';
    return tipo !== 'wt_efeito' && tipo !== 'bestiario' && !String(t.dataset.tokenId || '').startsWith('tts-guid:');
  });
}
function garantirAgenteWT(token) {
  const partida = garantirPartidaWT();
  const id = String(token?.dataset?.tokenId || token?.id || '');
  if (!id) return null;
  if (!partida.agentes[id]) {
    const trionFicha = Number(token?.dataset?.tokenTrion);
    const max = Number.isFinite(trionFicha) && trionFicha > 0 ? trionFicha : 30;
    partida.agentes[id] = {
      nome: String(token?.dataset?.tokenNome || 'Agente'),
      squad: String(token?.dataset?.tokenSquad || ''),
      trionMax: max, trionAtual: max, movimentoGasto: 0, gastoTurno: 0, eliminado: false
    };
  }
  const agente = partida.agentes[id];
  agente.nome = String(token?.dataset?.tokenNome || agente.nome);
  if (token?.dataset?.tokenSquad) agente.squad = String(token.dataset.tokenSquad);
  return agente;
}
function sincronizarAgentesWT() {
  const partida = garantirPartidaWT();
  tokensAgentesWT().forEach(t => garantirAgenteWT(t));
  Object.values(partida.agentes).forEach(a => {
    if (a.squad && !partida.placar[a.squad]) partida.placar[a.squad] = { pontos: 0 };
  });
  return partida;
}
function aplicarPartidaNosTokensWT() {
  const partida = obterPartidaWT();
  if (!partida) return;
  tokensAgentesWT().forEach(t => {
    const agente = partida.agentes[String(t.dataset.tokenId)];
    if (!agente) return;
    t.dataset.tokenTrion = String(agente.trionAtual);
    const reg = worldTriggerEstado.tokens?.[t.dataset.tokenId];
    if (reg) reg.trion = agente.trionAtual;
    aplicarVisibilidadeTokenWT(t);
  });
  agendarRecalculoVisibilidadeWT();
}
function custoTriggerWT(nome) {
  const t = obterDefinicaoTriggerWT(nome);
  const bruto = t?.custo ?? t?.custoBase ?? 1;
  if (typeof bruto === 'number') return bruto;
  const m = String(bruto).match(/\d+/);
  return m ? Number(m[0]) : 0; // faixa 2-3 cobra o minimo
}
function categoriaTriggerWT(nome) {
  const cfg = obterConfiguracaoSistemaAtualWT() || {};
  const a = cfg.arsenal || {};
  const busca = lista => (lista || []).some(t => String(t.nome || '').toLowerCase() === String(nome).toLowerCase());
  if (busca(a.atacantes)) return 'atacante';
  if (busca(a.armeiros)) return 'armeiro';
  if (busca(a.snipers)) return 'sniper';
  if (busca(a.opcionais)) return String(nome).toLowerCase() === 'bail out' ? 'especial' : 'opcional';
  const def = obterDefinicaoTriggerWT(nome);
  const cat = String(def?.categoria || '').toLowerCase();
  if (cat.includes('atacante')) return 'atacante';
  if (cat.includes('sniper')) return 'sniper';
  if (cat.includes('artilheiro') || cat.includes('armeiro')) return 'armeiro';
  if (cat.includes('especial')) return 'especial';
  return 'opcional';
}
function alcanceTriggerWT(nome) {
  const partida = obterPartidaWT();
  const alcances = partida?.config?.alcances || WT_PARTIDA_PADRAO.alcances;
  return Number(alcances[categoriaTriggerWT(nome)]) || 0;
}
function rotuloCustoAlcanceWT(nome) {
  return `custo ${custoTriggerWT(nome)} · alcance ${alcanceTriggerWT(nome)}c`;
}
function distanciaCasasWT(a, b) {
  const d = obterDimensoesGradeWT();
  const grid = Math.max(10, Number(MAMUS_STATE.tabletop.gridSize) || 45);
  const largura = d?.largura || 1000, altura = d?.altura || 1000;
  return Math.hypot((b.x - a.x) / 100 * largura / grid, (b.y - a.y) / 100 * altura / grid);
}
function validarECobrarUsoTriggerWT(nome, armado, origem, destino, pontos) {
  const partida = obterPartidaWT();
  if (!partida?.ativa) return { ok: true }; // fora de partida: desenho livre como antes
  if (partida.encerrada) return { ok: false, motivo: 'Partida encerrada. Mestre reinicia para jogar de novo.' };
  const tokenId = armado?.origemTokenId || obterMeuTokenWT()?.dataset?.tokenId || obterMeuTokenWT()?.id || '';
  const tokenEl = tokenId ? document.getElementById(tokenId) : obterMeuTokenWT();
  const agente = tokenEl ? garantirAgenteWT(tokenEl) : null;
  if (!agente) return { ok: false, motivo: 'Adicione seu token no mapa antes de usar Trigger na partida.' };
  if (agente.eliminado) return { ok: false, motivo: `${agente.nome} já fez Bail Out e está fora da partida.` };
  const custo = custoTriggerWT(nome);
  if (custo > 5) return { ok: false, motivo: `${nome} custa ${custo}, acima do limite de 5 por ação.` };
  const alcance = alcanceTriggerWT(nome);
  const alvos = (pontos && pontos.length ? pontos : [destino]);
  const origemAgente = tokenEl ? obterCoordenadasTokenWT(tokenEl) : origem;
  const distancia = Math.max(...alvos.map(p => distanciaCasasWT(origemAgente, p)));
  if (alcance > 0 && distancia > alcance + 0.01) {
    return { ok: false, motivo: `${nome} alcança ${alcance} casas (${categoriaTriggerWT(nome)}); alvo a ${distancia.toFixed(1)} casas. Clique mais perto.` };
  }
  if (agente.trionAtual < custo) {
    return { ok: false, motivo: `${agente.nome} tem ${agente.trionAtual} de Trion; ${nome} custa ${custo}.` };
  }
  agente.trionAtual -= custo;
  agente.gastoTurno += custo;
  logPartidaWT(`${agente.nome} usou ${nome} (-${custo} Trion, restam ${agente.trionAtual}).`);
  sincronizarPartidaWT();
  return { ok: true, custo };
}
function iniciarPartidaWT() {
  if (!ehMestreDaCampanhaAtual()) return mostrarPopup('Só o mestre inicia a partida.');
  const partida = sincronizarAgentesWT();
  if (!Object.keys(partida.agentes).length) return mostrarPopup('Nenhum token no mapa. Players adicionam token primeiro.');
  partida.ativa = true; partida.encerrada = false; partida.vencedor = ''; partida.turno = 1; partida.firstBlood = false;
  Object.values(partida.agentes).forEach(a => { a.trionAtual = a.trionMax; a.movimentoGasto = 0; a.gastoTurno = 0; a.eliminado = false; });
  Object.keys(partida.placar).forEach(sq => { partida.placar[sq].pontos = 0; });
  logPartidaWT('Partida iniciada pelo mestre.');
  sincronizarPartidaWT();
  mostrarPopup('Partida Rank Wars iniciada: turno 1.');
}
window.iniciarPartidaWT = iniciarPartidaWT;
function passarTurnoWT() {
  if (!ehMestreDaCampanhaAtual()) return mostrarPopup('Só o mestre passa o turno.');
  const partida = sincronizarAgentesWT();
  if (!partida.ativa || partida.encerrada) return mostrarPopup('Partida não está ativa.');
  const resumo = [];
  tokensAgentesWT().forEach(token => {
    const agente = garantirAgenteWT(token);
    if (!agente || agente.eliminado) return;
    let custoManutencao = 0;
    if (token.dataset.tokenBagworm === 'true') custoManutencao += 1;
    if (token.dataset.tokenChameleon === 'true') custoManutencao += 2;
    if (custoManutencao > 0) {
      if (agente.trionAtual >= custoManutencao) {
        agente.trionAtual -= custoManutencao;
        agente.gastoTurno += custoManutencao;
      } else {
        // Sem Trion pra manter: desliga o que nao consegue pagar.
        if (token.dataset.tokenChameleon === 'true' && agente.trionAtual < 2) {
          token.dataset.tokenChameleon = 'false'; custoManutencao -= 2;
          resumo.push(`${agente.nome} sem Trion: Chameleon caiu`);
        }
        if (token.dataset.tokenBagworm === 'true' && agente.trionAtual < custoManutencao) {
          token.dataset.tokenBagworm = 'false'; custoManutencao -= 1;
          resumo.push(`${agente.nome} sem Trion: Bagworm caiu`);
        }
        agente.trionAtual = Math.max(0, agente.trionAtual - custoManutencao);
        agente.gastoTurno += custoManutencao;
      }
      const reg = worldTriggerEstado.tokens?.[token.dataset.tokenId];
      if (reg) { reg.bagworm = token.dataset.tokenBagworm === 'true'; reg.chameleon = token.dataset.tokenChameleon === 'true'; }
      if (typeof transmitirMovimentoToken === 'function') transmitirMovimentoToken(token, parseFloat(token.style.left) || 0, parseFloat(token.style.top) || 0);
    }
    // Regeneracao +1; eficiencia (gasto <=2) +1 extra; sobrecarga (gasto >=5) -1.
    let regen = 1;
    if (agente.gastoTurno <= 2) regen += 1;
    if (agente.gastoTurno >= 5) regen -= 1;
    agente.trionAtual = Math.min(agente.trionMax, agente.trionAtual + regen);
    resumo.push(`${agente.nome} ${agente.trionAtual}/${agente.trionMax} Trion`);
    agente.movimentoGasto = 0;
    agente.gastoTurno = 0;
  });
  partida.turno += 1;
  logPartidaWT(`Turno ${partida.turno}: ${resumo.join(' · ')}`);
  sincronizarPartidaWT();
  mostrarPopup(`Turno ${partida.turno} — Trion e movimento renovados.`);
}
window.passarTurnoWT = passarTurnoWT;
function reiniciarPartidaWT() {
  if (!ehMestreDaCampanhaAtual()) return mostrarPopup('Só o mestre reinicia a partida.');
  const partida = sincronizarAgentesWT();
  partida.ativa = false; partida.encerrada = false; partida.vencedor = ''; partida.turno = 1; partida.firstBlood = false;
  Object.values(partida.agentes).forEach(a => { a.trionAtual = a.trionMax; a.movimentoGasto = 0; a.gastoTurno = 0; a.eliminado = false; });
  Object.keys(partida.placar).forEach(sq => { partida.placar[sq].pontos = 0; });
  partida.log = [];
  logPartidaWT('Partida reiniciada pelo mestre.');
  sincronizarPartidaWT();
  mostrarPopup('Partida reiniciada. Inicie quando os squads estiverem prontos.');
}
window.reiniciarPartidaWT = reiniciarPartidaWT;
function ajustarConfigPartidaWT(campo, valor) {
  if (!ehMestreDaCampanhaAtual()) return;
  const partida = garantirPartidaWT();
  const n = Number(valor);
  if (campo === 'movimentoLivre') partida.config.movimentoLivre = !!valor;
  else if (campo === 'movimentoCasas' && Number.isFinite(n)) partida.config.movimentoCasas = Math.max(1, Math.min(40, n));
  else if (campo.startsWith('alcance_') && Number.isFinite(n)) partida.config.alcances[campo.slice(8)] = Math.max(0, Math.min(80, n));
  sincronizarPartidaWT();
}
window.ajustarConfigPartidaWT = ajustarConfigPartidaWT;
const WT_PONTOS_RANK = { abate: 1, assistencia: 0.5, controle: 1, execucao: 1, limpa: 1, firstBlood: 1 };
function pontuarSquadWT(squad, tipo) {
  if (!ehMestreDaCampanhaAtual()) return mostrarPopup('Só o mestre pontua no placar.');
  const partida = sincronizarAgentesWT();
  if (!squad || !(tipo in WT_PONTOS_RANK)) return;
  if (tipo === 'firstBlood' && partida.firstBlood) return mostrarPopup('First blood já foi marcado nesta partida.');
  if (!partida.placar[squad]) partida.placar[squad] = { pontos: 0 };
  partida.placar[squad].pontos += WT_PONTOS_RANK[tipo];
  if (tipo === 'firstBlood') partida.firstBlood = true;
  logPartidaWT(`${squad} +${WT_PONTOS_RANK[tipo]} (${tipo}). Placar: ${partida.placar[squad].pontos}.`);
  sincronizarPartidaWT();
}
window.pontuarSquadWT = pontuarSquadWT;
function executarBailOutWT(tokenId) {
  const partida = obterPartidaWT();
  const token = tokenId ? document.getElementById(tokenId) : obterMeuTokenWT();
  if (!token) return mostrarPopup('Token não encontrado para Bail Out.');
  const id = String(token.dataset.tokenId || token.id);
  const meu = String(obterMeuTokenWT()?.dataset?.tokenId || '') === id
    || String(token.dataset.tokenOwnerNick || '').trim().toLowerCase() === obterMeuNickWT().trim().toLowerCase();
  if (!meu && !ehMestreDaCampanhaAtual()) return mostrarPopup('Só o dono do agente (ou o mestre) faz Bail Out dele.');
  if (!partida?.ativa) return mostrarPopup('Bail Out de verdade vale com a partida ativa. Mestre inicia a partida primeiro.');
  const agente = garantirAgenteWT(token);
  if (agente.eliminado) return mostrarPopup(`${agente.nome} já fez Bail Out.`);
  agente.eliminado = true;
  logPartidaWT(`${agente.nome} (${agente.squad || 'sem squad'}) fez Bail Out e saiu da partida.`);
  mostrarPopup(`${agente.nome} fez Bail Out e saiu da partida.`);
  verificarFimPartidaWT();
  sincronizarPartidaWT();
}
window.executarBailOutWT = executarBailOutWT;
function verificarFimPartidaWT() {
  const partida = obterPartidaWT();
  if (!partida?.ativa || partida.encerrada) return;
  const vivosPorSquad = {};
  Object.values(partida.agentes).forEach(a => {
    if (!a.eliminado && a.squad) vivosPorSquad[a.squad] = (vivosPorSquad[a.squad] || 0) + 1;
  });
  const squadsVivos = Object.keys(vivosPorSquad);
  const totalSquads = new Set(Object.values(partida.agentes).map(a => a.squad).filter(Boolean)).size;
  if (totalSquads >= 2 && squadsVivos.length === 1) {
    const vencedor = squadsVivos[0];
    partida.encerrada = true; partida.vencedor = vencedor;
    if (!partida.placar[vencedor]) partida.placar[vencedor] = { pontos: 0 };
    partida.placar[vencedor].pontos += 2;
    logPartidaWT(`${vencedor} é a última equipe de pé: +2. Fim da partida.`);
    mostrarPopup(`Fim da partida: ${vencedor} venceu (+2 última equipe).`);
  } else if (totalSquads >= 2 && squadsVivos.length === 0) {
    partida.encerrada = true; partida.vencedor = 'Empate';
    logPartidaWT('Nenhuma equipe de pé: empate.');
  }
}
// Movimento: orcamento em casas por turno + colisao com parede.
// Retorna posicao aceita (pode ser parcial) e cobra o gasto.
let wtUltimoAvisoMovimento = 0;
function validarMovimentoWT(token, de, para) {
  const partida = obterPartidaWT();
  if (!worldTriggerAtivo() || !partida?.ativa || partida.encerrada || partida.config.movimentoLivre) return { ok: true, x: para.x, y: para.y };
  if (ehMestreDaCampanhaAtual() && String(token?.dataset?.tokenOwnerNick || '').trim().toLowerCase() !== obterMeuNickWT().trim().toLowerCase()
      && token?.dataset?.tokenTipo !== 'npc_squad') return { ok: true, x: para.x, y: para.y }; // mestre reposiciona inimigo/NPC alheio livre
  const agente = garantirAgenteWT(token);
  if (!agente) return { ok: true, x: para.x, y: para.y };
  if (agente.eliminado) return { ok: false, x: de.x, y: de.y, motivo: 'Agente eliminado não se move.' };
  const restante = Math.max(0, partida.config.movimentoCasas - agente.movimentoGasto);
  let destino = { x: para.x, y: para.y };
  let distancia = distanciaCasasWT(de, destino);
  let motivo = '';
  if (distancia > restante) {
    if (restante <= 0.01) {
      motivo = `${agente.nome} já gastou o movimento do turno (${partida.config.movimentoCasas} casas).`;
      return { ok: false, x: de.x, y: de.y, motivo };
    }
    const fracao = restante / distancia;
    destino = { x: de.x + (para.x - de.x) * fracao, y: de.y + (para.y - de.y) * fracao };
    distancia = restante;
    motivo = `Movimento do turno esgotado (${partida.config.movimentoCasas} casas).`;
  }
  // Colisao: amostra o caminho; para antes da primeira parede.
  const passos = Math.max(1, Math.ceil(distancia * 4));
  for (let i = 1; i <= passos; i++) {
    const px = de.x + (destino.x - de.x) * (i / passos);
    const py = de.y + (destino.y - de.y) * (i / passos);
    const cel = obterCelulaMapaWT(px, py);
    if (cel && existeParedeWT(cel.cx, cel.cy)) {
      const fracao = (i - 1) / passos;
      destino = { x: de.x + (destino.x - de.x) * fracao, y: de.y + (destino.y - de.y) * fracao };
      distancia = distanciaCasasWT(de, destino);
      motivo = 'Parede no caminho: token parou antes dela.';
      break;
    }
  }
  agente.movimentoGasto += distancia;
  if (motivo && Date.now() - wtUltimoAvisoMovimento > 2500) {
    wtUltimoAvisoMovimento = Date.now();
    mostrarPopup(motivo);
    renderizarPainelWTSeNecessario();
  }
  return { ok: true, x: destino.x, y: destino.y, motivo };
}
window.validarMovimentoWT = validarMovimentoWT;
// Spawn: mestre clica no mapa para marcar pontos; aplicar distribui
// cada squad (ordem alfabetica) num spawn, agentes em formacao.
let wtArmandoSpawn = false;
function armarSpawnWT() {
  if (!ehMestreDaCampanhaAtual()) return;
  wtArmandoSpawn = true;
  mostrarPopup('Clique no mapa para marcar o ponto de spawn.');
}
window.armarSpawnWT = armarSpawnWT;
document.addEventListener('click', (event) => {
  if (!wtArmandoSpawn || !worldTriggerAtivo()) return;
  const scaler = event.target.closest?.('#vtt-mapa-scaler');
  if (!scaler || event.target.closest('.vtt-token')) return;
  const rect = scaler.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  event.preventDefault(); event.stopPropagation();
  wtArmandoSpawn = false;
  const partida = garantirPartidaWT();
  const n = partida.spawns.length + 1;
  partida.spawns.push({ id: 'spawn_' + Date.now().toString(36), nome: 'Spawn ' + n,
    x: Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100)),
    y: Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100)) });
  logPartidaWT(`Mestre marcou Spawn ${n}.`);
  sincronizarPartidaWT();
}, true);
function removerSpawnWT(id) {
  if (!ehMestreDaCampanhaAtual()) return;
  const partida = garantirPartidaWT();
  partida.spawns = partida.spawns.filter(sp => sp.id !== id);
  sincronizarPartidaWT();
}
window.removerSpawnWT = removerSpawnWT;
function aplicarSpawnsWT() {
  if (!ehMestreDaCampanhaAtual()) return;
  const partida = sincronizarAgentesWT();
  if (!partida.spawns.length) return mostrarPopup('Marque pelo menos um spawn no mapa primeiro.');
  const squads = [...new Set(Object.values(partida.agentes).map(a => a.squad).filter(Boolean))].sort();
  if (!squads.length) return mostrarPopup('Nenhum squad com token no mapa.');
  const offsets = [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [4, 4]];
  tokensAgentesWT().forEach(token => {
    const agente = garantirAgenteWT(token);
    const indiceSquad = Math.max(0, squads.indexOf(agente.squad));
    const spawn = partida.spawns[indiceSquad % partida.spawns.length];
    const irmaos = tokensAgentesWT().filter(t => garantirAgenteWT(t)?.squad === agente.squad);
    const ordem = Math.max(0, irmaos.indexOf(token));
    const o = offsets[ordem % offsets.length];
    const x = Math.max(2, Math.min(98, spawn.x + o[0]));
    const y = Math.max(2, Math.min(98, spawn.y + o[1]));
    if (typeof atualizarPosicaoTokenLocal === 'function') atualizarPosicaoTokenLocal(token, x, y);
    else { token.style.left = x + '%'; token.style.top = y + '%'; token.dataset.tokenX = x; token.dataset.tokenY = y; }
    if (typeof transmitirMovimentoToken === 'function') transmitirMovimentoToken(token, x, y);
    if (typeof agendarPersistenciaToken === 'function') agendarPersistenciaToken(token, true);
  });
  logPartidaWT('Squads posicionados nos spawns.');
  sincronizarPartidaWT();
  mostrarPopup('Squads posicionados nos spawns.');
}
window.aplicarSpawnsWT = aplicarSpawnsWT;
function rotuloTrionNPCWT(indice, npc) {
  const partida = obterPartidaWT();
  const base = normalizarIdTokenWT(obterMeuNickWT());
  const agente = partida?.agentes?.[`token_${base}_npc_${indice + 1}`];
  if (partida?.ativa && agente) {
    const restante = Math.max(0, partida.config.movimentoCasas - agente.movimentoGasto);
    return `Trion ${agente.trionAtual}/${agente.trionMax} · mov ${restante.toFixed(1)}c${agente.eliminado ? ' · Bail Out' : ''}`;
  }
  return `Trion ${npc.trion || '?'}`;
}
function renderizarPartidaWT() {
  if (!worldTriggerAtivo()) return '';
  const partida = obterPartidaWT();
  const mestre = ehMestreDaCampanhaAtual();
  if (!partida?.ativa && !mestre) return '';
  const cfg = partida?.config || { movimentoCasas: 6, movimentoLivre: false, alcances: WT_PARTIDA_PADRAO.alcances };
  const squads = Object.keys(partida?.placar || {}).sort();
  const placar = squads.length ? `<div class="wt-placar">${squads.map(sq => `
    <div class="wt-placar-linha"><strong>${escaparHTML(sq)}</strong><span>${partida.placar[sq].pontos} pts</span>
    ${mestre && partida.ativa && !partida.encerrada ? `<span class="wt-placar-botoes">
      <button type="button" title="Abate +1" onclick="pontuarSquadWT('${escaparHTML(sq)}','abate')">Abate</button>
      <button type="button" title="Assistência +0,5" onclick="pontuarSquadWT('${escaparHTML(sq)}','assistencia')">Assist</button>
      <button type="button" title="Controle de área +1" onclick="pontuarSquadWT('${escaparHTML(sq)}','controle')">Área</button>
      <button type="button" title="Execução tática +1" onclick="pontuarSquadWT('${escaparHTML(sq)}','execucao')">Execução</button>
      <button type="button" title="Eliminação limpa +1" onclick="pontuarSquadWT('${escaparHTML(sq)}','limpa')">Limpa</button>
      ${partida.firstBlood ? '' : `<button type="button" title="First blood +1" onclick="pontuarSquadWT('${escaparHTML(sq)}','firstBlood')">First blood</button>`}
    </span>` : ''}</div>`).join('')}</div>` : '';
  const meuToken = obterMeuTokenWT();
  const meuAgente = partida?.ativa && meuToken ? partida.agentes[String(meuToken.dataset.tokenId || meuToken.id)] : null;
  const meuStatus = meuAgente ? `<span class="wt-partida-meu">Você: Trion ${meuAgente.trionAtual}/${meuAgente.trionMax} · movimento ${Math.max(0, cfg.movimentoCasas - meuAgente.movimentoGasto).toFixed(1)}/${cfg.movimentoCasas}c${meuAgente.eliminado ? ' · Bail Out' : ''}</span>` : '';
  const agentesMestre = mestre && partida?.ativa ? `<div class="wt-agentes-lista">${Object.entries(partida.agentes).map(([id, a]) => `
    <span class="wt-agente-item">${escaparHTML(a.nome)} (${escaparHTML(a.squad || 'sem squad')}) · Trion ${a.trionAtual}/${a.trionMax}${a.eliminado ? ' · fora' : ` <button type="button" onclick="executarBailOutWT('${escaparHTML(id)}')">Bail Out</button>`}</span>`).join('')}</div>` : '';
  const spawns = mestre ? `<div class="wt-spawns"><strong>Spawns</strong> ${(partida?.spawns || []).map(sp => `<span class="wt-spawn-item">${escaparHTML(sp.nome)} <button type="button" aria-label="Remover ${escaparHTML(sp.nome)}" onclick="removerSpawnWT('${escaparHTML(sp.id)}')">×</button></span>`).join('') || '<small>nenhum marcado</small>'}
    <button type="button" onclick="armarSpawnWT()">Marcar spawn no mapa</button>
    <button type="button" onclick="aplicarSpawnsWT()">Posicionar squads</button></div>` : '';
  const configMestre = mestre ? `<div class="wt-partida-config">
    <label>Movimento/turno <input type="number" min="1" max="40" value="${cfg.movimentoCasas}" onchange="ajustarConfigPartidaWT('movimentoCasas',this.value)"> casas</label>
    <label><input type="checkbox" ${cfg.movimentoLivre ? 'checked' : ''} onchange="ajustarConfigPartidaWT('movimentoLivre',this.checked)"> Movimento livre</label>
    <label>Atacante <input type="number" min="0" max="60" value="${cfg.alcances.atacante}" onchange="ajustarConfigPartidaWT('alcance_atacante',this.value)">c</label>
    <label>Armeiro <input type="number" min="0" max="60" value="${cfg.alcances.armeiro}" onchange="ajustarConfigPartidaWT('alcance_armeiro',this.value)">c</label>
    <label>Sniper <input type="number" min="0" max="80" value="${cfg.alcances.sniper}" onchange="ajustarConfigPartidaWT('alcance_sniper',this.value)">c</label>
    <label>Opcional <input type="number" min="0" max="60" value="${cfg.alcances.opcional}" onchange="ajustarConfigPartidaWT('alcance_opcional',this.value)">c</label>
  </div>` : '';
  const log = partida?.log?.length ? `<div class="wt-partida-log">${partida.log.slice(-6).map(l => `<div>${escaparHTML(l)}</div>`).join('')}</div>` : '';
  return `<div class="wt-partida">
    <div class="wt-partida-cabecalho">
      <strong>Rank Wars</strong>
      <span>${partida?.ativa ? (partida.encerrada ? `Encerrada · ${escaparHTML(partida.vencedor || '')}` : `Turno ${partida.turno}`) : 'Partida não iniciada'}</span>
      ${meuStatus}
      ${mestre ? (partida?.ativa && !partida.encerrada
        ? `<button type="button" class="wt-partida-principal" onclick="passarTurnoWT()">Passar turno</button>
           <button type="button" onclick="reiniciarPartidaWT()">Reiniciar</button>`
        : `<button type="button" class="wt-partida-principal" onclick="iniciarPartidaWT()">Iniciar partida</button>
           ${partida?.encerrada ? `<button type="button" onclick="reiniciarPartidaWT()">Reiniciar</button>` : ''}`) : ''}
    </div>
    ${placar}${agentesMestre}${spawns}${configMestre}${log}
  </div>`;
}
