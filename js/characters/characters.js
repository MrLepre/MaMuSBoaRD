// ==========================================
// MaMuSBoaRD - CHARACTERS / FICHAS
// Marco 6 - domínio de personagens e fichas
// ==========================================
(function (global) {
  'use strict';

  const state = global.MAMUS_STATE;

  function supabase() { return global.MAMUS_SUPABASE || null; }
  function fichaAtual() { return state.character.current; }
  function setFicha(valor) { state.character.current = valor; return valor; }
  function campanhaAtual() { return state.campaign.current; }
  function sistemaAtual() { return state.system.current; }
  function userIdAtual() { return global.usuarioAtualId || state.auth.user?.id || null; }

  // Abre ficha no iframe e entrega sistema+dados ao carregar.
  // Sem isto a ficha generica (World Trigger) dependia so da query
  // propria ao Supabase e ficava em "Carregando configuracao".
  global.abrirFichaGenericaNoIframe = function (iframe, url, sistema, dados, modo) {
    if (!iframe) return;
    iframe.addEventListener('load', function enviarSistemaUmaVez() {
      try {
        iframe.contentWindow.postMessage({ type: 'cronicas-camelot-carregar-sistema', sistema }, window.location.origin);
        if (dados) iframe.contentWindow.postMessage({ type: 'cronicas-camelot-carregar-ficha', dados, modo: modo || 'edicao' }, window.location.origin);
      } catch (e) { /* iframe trocou; query propria da ficha cobre */ }
    }, { once: true });
    iframe.src = url;
  };

// --- FICHA DO PERSONAGEM ---
function importarArquivoJSON(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      MAMUS_STATE.character.current = JSON.parse(e.target.result);
      MAMUS_STATE.character.lastSavedAt = null;
      MAMUS_STATE.character.saveStatus = 'nao_salva';
      renderizarFichaNaTela(MAMUS_STATE.character.current);
      renderizarCentralCampanha();
      mostrarPopup('Ficha JSON lida com sucesso! Clique em "Salvar na Nuvem".');
    } catch (err) {
      alert('Arquivo JSON inválido.');
    }
  };
  reader.readAsText(file);
}

async function salvarFichaNoSupabase(userIdDestino = null) {
  if (!supabase()) return alert('Supabase não conectado.');

  const { data: { session } } = await supabase().auth.getSession();
  if (!session) return alert('Você precisa estar logado para salvar sua ficha!');
  if (!MAMUS_STATE.character.current) return alert('Nenhuma ficha carregada para salvar.');

  const campanhaId = obterCampanhaIdAtual();
  if (!campanhaId) return alert('Selecione uma campanha antes de salvar a ficha.');

  const nomeChar = MAMUS_STATE.character.current.nome || MAMUS_STATE.character.current.personagem_nome || 'Personagem';
  const idDestino = userIdDestino || session.user.id;
  const ehEdicaoMestre = Boolean(ehMestreDaCampanhaAtual() && userIdDestino && userIdDestino !== session.user.id);
  const agora = new Date().toISOString();

  /*
   * IMPORTANTE:
   * Não usamos mais upsert com onConflict aqui.
   * O banco possui histórico de versões antigas da tabela `fichas` e algumas
   * instalações podem ainda ter constraints UNIQUE legadas em `user_id`.
   * O fluxo explícito SELECT -> UPDATE/INSERT é mais tolerante a esse cenário
   * e evita que o PostgREST dependa de uma constraint específica para resolver
   * o conflito.
   */
  const consultaExistente = await supabase()
    .from('fichas')
    .select('id')
    .eq('user_id', idDestino)
    .eq('campanha_id', campanhaId)
    .maybeSingle();

  if (consultaExistente.error) {
    console.error('Erro ao localizar ficha antes de salvar:', consultaExistente.error);
    mostrarPopup('Não foi possível localizar sua ficha: ' + consultaExistente.error.message);
    return;
  }

  let resultado;

  if (consultaExistente.data?.id) {
    // Ficha desta campanha já existe: atualizamos exatamente aquela linha.
    resultado = await supabase()
      .from('fichas')
      .update({
        nome_personagem: nomeChar,
        dados_ficha: MAMUS_STATE.character.current,
        updated_at: agora
      })
      .eq('id', consultaExistente.data.id)
      .eq('campanha_id', campanhaId)
      .select('id')
      .single();
  } else {
    // Primeira ficha deste jogador nesta campanha.
    resultado = await supabase()
      .from('fichas')
      .insert({
        user_id: idDestino,
        nome_personagem: nomeChar,
        dados_ficha: MAMUS_STATE.character.current,
        updated_at: agora,
        campanha_id: campanhaId
      })
      .select('id')
      .single();

    /*
     * Se uma instalação antiga ainda possuir UNIQUE(user_id), o INSERT acima
     * continuará sendo bloqueado pelo banco. Nesse caso mostramos uma mensagem
     * específica em vez de um erro genérico/"duplicate key".
     */
    if (resultado.error && /duplicate key|unique constraint|violates unique/i.test(resultado.error.message || '')) {
      console.error('Constraint UNIQUE legada detectada em fichas:', resultado.error);
      mostrarPopup('O Supabase ainda possui uma regra UNIQUE antiga em fichas. Execute o SQL de correção de fichas no projeto e tente novamente.');
      return;
    }
  }

  if (resultado.error) {
    console.error('Erro ao salvar ficha:', resultado.error);
    mostrarPopup('Erro ao salvar: ' + resultado.error.message);
    return;
  }

  MAMUS_STATE.character.lastSavedAt = agora;
  MAMUS_STATE.character.saveStatus = 'salva';
  centralAdicionarAtividade('◆', `${nomeChar} atualizou a ficha`, ehEdicaoMestre ? 'Mestre' : 'Meu personagem');
  renderizarCentralCampanha();
  mostrarPopup(
    ehEdicaoMestre
      ? 'Ficha do jogador atualizada pelo Mestre!'
      : 'Ficha salva na nuvem com sucesso!'
  );
}

async function carregarFichaDoUsuario(userId) {
  if (!supabase()) return;
  MAMUS_STATE.character.loading = true;
  if (typeof renderizarCentralCampanha === 'function') renderizarCentralCampanha();
  try {
  const { data, error } = await supabase()
    .from('fichas')
    .select('*')
    .eq('user_id', userId)
    .eq('campanha_id', obterCampanhaIdAtual())
    .maybeSingle();

  if (error) {
    console.warn('Aviso ao carregar ficha:', error.message);
    return;
  }

  if (!data?.dados_ficha) {
    const c=document.getElementById('container-ficha-carregada');
    if(c) c.innerHTML='<div class="estado-galeria estado-vazio-desenhado"><span class="estado-vazio-losango" aria-hidden="true"></span><p>'+(obterCampanhaIdAtual()?'Você ainda não tem ficha nesta campanha. Crie uma acima ou importe o JSON.':'Escolha uma campanha para carregar sua ficha.')+'</p></div>';
    return;
  }
  if (data && data.dados_ficha) {
    MAMUS_STATE.character.current = data.dados_ficha;
    MAMUS_STATE.character.lastSavedAt = data.updated_at || null;
    MAMUS_STATE.character.saveStatus = 'salva';
    renderizarFichaNaTela(MAMUS_STATE.character.current);
    renderizarCentralCampanha();
    if (worldTriggerAtivo()) { worldTriggerEstado.triggersAtivos = normalizarTriggersFichaWT(MAMUS_STATE.character.current); sincronizarSquadNPCsEstadoWT(MAMUS_STATE.character.current); salvarEstadoWorldTrigger(); renderizarPainelWTSeNecessario(); }
  }
  } finally {
    MAMUS_STATE.character.loading = false;
    if (typeof renderizarCentralCampanha === 'function') renderizarCentralCampanha();
  }
}

function escaparHTML(valor) {
  return String(valor ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function renderizarFichaNaTela(dados) {
  const container = document.getElementById('container-ficha-carregada');
  if (!container) return;
  const nome = dados?.nome || dados?.personagem_nome || 'Sem Nome';
  const nivel = dados?.nivel || 1;
  const xp = dados?.xp_atual ?? 0;
  const sistemaTipo = MAMUS_STATE.system.current?.configuracao?.tipo;
  const resumoContexto = sistemaTipo === 'sobreviventes_fronteira'
    ? `<p><strong>Classe:</strong> ${escaparHTML(dados?.classe || '-')} &nbsp;|&nbsp; <strong>Raça:</strong> ${escaparHTML(dados?.raca || '-')} &nbsp;|&nbsp; <strong>Grau:</strong> ${escaparHTML(dados?.grau_linhagem || 1)}</p>`
    : sistemaTipo === 'olimpia_pangeia'
    ? `<p><strong>Classe:</strong> ${escaparHTML(dados?.classe || '-')} &nbsp;|&nbsp; <strong>Raça:</strong> ${escaparHTML(dados?.raca || '-')} &nbsp;|&nbsp; <strong>Reino:</strong> ${escaparHTML(dados?.reino || '-')}</p>`
    : `<p><strong>Tipo Humano:</strong> ${escaparHTML(dados?.tipo_humano || dados?.raca || '-')} &nbsp;|&nbsp; <strong>Antecedente:</strong> ${escaparHTML(dados?.antecedente || '-')}</p>`;
  container.innerHTML = `
 <div style="background:linear-gradient(135deg,var(--ds-bg),var(--ds-surface));padding:1rem;border-radius:6px;border:1px solid var(--ds-accent);">
 <h3 style="color:var(--ds-accent);font-family:Cinzel,serif;">${escaparHTML(nome)}</h3>
 <p><strong>Nível:</strong> ${escaparHTML(nivel)} &nbsp;|&nbsp; <strong>XP:</strong> ${escaparHTML(xp)}</p>
      ${resumoContexto}
 <p style="color:var(--ds-muted);">Ficha carregada. Abra a ficha completa para visualizar todos os campos e detalhes.</p>
 <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
 <button onclick="abrirFichaAtualCompleta()"> Abrir Ficha Completa</button>
 <button onclick="abrirEditorFichaAtual()" style="background:var(--ds-raised);color:var(--ds-text);border:1px solid var(--ds-accent);"> Editar Ficha</button>
 </div>
 </div>`;
}

function ehFichaLegadaAtual() {
  return MAMUS_STATE.system.current?.configuracao?.tipo === 'legado' || MAMUS_STATE.system.current?.configuracao?.ficha === 'ficha-editor.html';
}

function abrirCriadorFicha() {
  MAMUS_STATE.character.editingUserId = null;
  const modal = document.getElementById('modal-criador-ficha');
  const iframe = document.getElementById('iframe-criador-ficha');
  if (!modal || !iframe) return;
  if (!MAMUS_STATE.campaign.current) return mostrarPopup('Selecione uma campanha antes de criar a ficha.');
  if (!MAMUS_STATE.system.current) return mostrarPopup('Esta campanha está sem um sistema RPG vinculado.');
  if (ehFichaLegadaAtual()) {
    iframe.src = 'ficha-editor.html?modo=criacao&t=' + Date.now();
  } else {
    const arquivo = MAMUS_STATE.system.current?.configuracao?.tipo === 'elarion' ? 'ficha-elarion.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'eter_brasas' ? 'ficha-eter-brasas.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'noctavell' ? 'ficha-noctavell.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'olimpia_pangeia' ? 'ficha-olimpia.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'sobreviventes_fronteira' ? 'ficha-sobreviventes.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'noites_em_tokyo' ? 'ficha-noites-em-tokyo.html' : 'ficha-generica.html')))));
    abrirFichaGenericaNoIframe(iframe, arquivo + '?modo=criacao&sistema=' + encodeURIComponent(MAMUS_STATE.system.current.id) + '&t=' + Date.now(), MAMUS_STATE.system.current, null, 'criacao');
  }
  const titulo = document.querySelector('#modal-criador-ficha .modal-ficha-cabecalho h2');
  if (titulo) titulo.textContent = `Criar Nova Ficha — ${MAMUS_STATE.system.current?.nome || 'Sistema RPG'}`;
  modal.style.display = 'flex';
}

function abrirEditorFichaAtual() {
  MAMUS_STATE.character.editingUserId = null;
  if (!MAMUS_STATE.character.current) return mostrarPopup('Nenhuma ficha carregada para editar.');
  const modal = document.getElementById('modal-criador-ficha');
  const iframe = document.getElementById('iframe-criador-ficha');
  if (!modal || !iframe) return;
  if (ehFichaLegadaAtual()) {
    iframe.src = 'ficha-editor.html?modo=edicao&t=' + Date.now();
    iframe.addEventListener('load', function carregarEdicaoLegadaUmaVez() {
      iframe.contentWindow.postMessage({ type: 'cronicas-camelot-carregar-ficha', dados: MAMUS_STATE.character.current, modo: 'edicao', userId: null }, window.location.origin);
    }, { once: true });
  } else {
    const arquivo = MAMUS_STATE.system.current?.configuracao?.tipo === 'elarion' ? 'ficha-elarion.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'eter_brasas' ? 'ficha-eter-brasas.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'noctavell' ? 'ficha-noctavell.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'olimpia_pangeia' ? 'ficha-olimpia.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'sobreviventes_fronteira' ? 'ficha-sobreviventes.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'noites_em_tokyo' ? 'ficha-noites-em-tokyo.html' : 'ficha-generica.html')))));
    abrirFichaGenericaNoIframe(iframe, arquivo + '?modo=edicao&sistema=' + encodeURIComponent(MAMUS_STATE.system.current.id) + '&t=' + Date.now(), MAMUS_STATE.system.current, MAMUS_STATE.character.current, 'edicao');
  }
  modal.style.display = 'flex';
}

function abrirEditorFicha(dados, userId = null) {
  if (!dados) return mostrarPopup('Dados da ficha não encontrados.');
  const modal = document.getElementById('modal-criador-ficha');
  const iframe = document.getElementById('iframe-criador-ficha');
  if (!modal || !iframe) return;

  MAMUS_STATE.character.editingUserId = userId;
  if (ehFichaLegadaAtual()) {
    iframe.src = 'ficha-editor.html?modo=edicao&t=' + Date.now();
    iframe.addEventListener('load', function carregarEdicaoUmaVez() {
      iframe.contentWindow.postMessage({ type: 'cronicas-camelot-carregar-ficha', dados, modo: 'edicao', userId }, window.location.origin);
    }, { once: true });
  } else {
    const arquivo = MAMUS_STATE.system.current?.configuracao?.tipo === 'elarion' ? 'ficha-elarion.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'eter_brasas' ? 'ficha-eter-brasas.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'noctavell' ? 'ficha-noctavell.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'olimpia_pangeia' ? 'ficha-olimpia.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'sobreviventes_fronteira' ? 'ficha-sobreviventes.html' : (MAMUS_STATE.system.current?.configuracao?.tipo === 'noites_em_tokyo' ? 'ficha-noites-em-tokyo.html' : 'ficha-generica.html')))));
    abrirFichaGenericaNoIframe(iframe, arquivo + '?modo=edicao&sistema=' + encodeURIComponent(MAMUS_STATE.system.current.id) + '&t=' + Date.now(), MAMUS_STATE.system.current, dados, 'edicao');
  }
  modal.style.display = 'flex';
}

function fecharCriadorFicha() {
  const modal = document.getElementById('modal-criador-ficha');
  const iframe = document.getElementById('iframe-criador-ficha');
  if (modal) modal.style.display = 'none';
  if (iframe) iframe.src = 'about:blank';
}

function abrirFichaCompletaNoIframe(dados) {
  const conteudoModal = document.getElementById('modal-conteudo-ficha');
  if (!conteudoModal) return;
  const tipo = MAMUS_STATE.system.current?.configuracao?.tipo;
  const arquivo = tipo === 'elarion' ? 'ficha-elarion.html' : (tipo === 'eter_brasas' ? 'ficha-eter-brasas.html' : (tipo === 'noctavell' ? 'ficha-noctavell.html' : (tipo === 'olimpia_pangeia' ? 'ficha-olimpia.html' : (tipo === 'sobreviventes_fronteira' ? 'ficha-sobreviventes.html' : (tipo === 'noites_em_tokyo' ? 'ficha-noites-em-tokyo.html' : 'ficha-editor.html')))));
  const src = arquivo === 'ficha-editor.html' ? `${arquivo}?modo=visualizacao&t=${Date.now()}` : `${arquivo}?modo=visualizacao&sistema=${encodeURIComponent(MAMUS_STATE.system.current?.id||'')}&t=${Date.now()}`;
  conteudoModal.innerHTML = `<iframe id="iframe-ficha-visualizacao" title="Ficha completa do personagem" src="${src}"></iframe>`;
  const iframe = document.getElementById('iframe-ficha-visualizacao');
  iframe.addEventListener('load', () => {
    iframe.contentWindow.postMessage({ type: 'cronicas-camelot-carregar-sistema', sistema: MAMUS_STATE.system.current }, window.location.origin);
    iframe.contentWindow.postMessage({ type: 'cronicas-camelot-carregar-ficha', dados: dados, modo: 'visualizacao' }, window.location.origin);
  }, { once: true });
}

function abrirFichaAtualCompleta() {
  if (!MAMUS_STATE.character.current) return mostrarPopup('Nenhuma ficha carregada.');
  const tituloElem = document.getElementById('modal-titulo-personagem');
  if (tituloElem) tituloElem.innerText = MAMUS_STATE.character.current.nome || MAMUS_STATE.character.current.personagem_nome || 'Ficha do Cavaleiro';
  abrirFichaCompletaNoIframe(MAMUS_STATE.character.current);
  const modal = document.getElementById('modal-ficha-grupo');
  if (modal) modal.style.display = 'flex';
}


// --- FICHAS DO GRUPO ---
/* Lista leve: dados_ficha pode carregar avatar em base64; select('*')
   de todas as fichas estourava o timeout. A lista busca so metadados
   (campos do JSON via ->>) e a ficha completa vem ao abrir/editar. */
let __grupoCargaSeq = 0;
let __grupoCache = null;
const __comTimeoutGrupo = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('tempo esgotado')), ms))]);

async function buscarDadosFichaGrupo(item, botao) {
  if (item.dados_ficha) return item.dados_ficha;
  const textoOriginal = botao ? botao.innerText : '';
  if (botao) { botao.disabled = true; botao.innerText = 'Abrindo…'; }
  try {
    const { data, error } = await __comTimeoutGrupo(
      supabase().from('fichas').select('dados_ficha').eq('id', item.id).single(), 15000);
    if (error || !data?.dados_ficha) throw error || new Error('sem dados');
    item.dados_ficha = data.dados_ficha;
    return item.dados_ficha;
  } catch (e) {
    mostrarPopup('Não consegui abrir esta ficha agora. Tente de novo.');
    return null;
  } finally {
    if (botao) { botao.disabled = false; botao.innerText = textoOriginal; }
  }
}

function renderizarFichasGrupo(lista, data, meuUserId) {
  if (!data || data.length === 0) {
    lista.innerHTML = '<div class="estado-galeria estado-vazio-desenhado"><span class="estado-vazio-losango" aria-hidden="true"></span><p>Nenhuma ficha encontrada no grupo ainda.</p></div>';
    return;
  }
  lista.innerHTML = '';
  data.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'ficha-grupo-linha';
    const infoDiv = document.createElement('div');
    const nomeCavaleiro = item.nome_personagem || 'Cavaleiro Desconhecido';
    const meta = [item.classe || item.classe_alt, item.arquetipo && item.arquetipo !== item.classe ? item.arquetipo : '',
      (item.nivel || item.nivel_alt) ? 'Nível ' + (item.nivel || item.nivel_alt) : '',
      item.raca, item.autor_nick || (item.user_id === meuUserId ? 'Sua ficha' : '')]
      .filter(Boolean).join(' · ');
    infoDiv.innerHTML = `<strong>${escaparHTML(nomeCavaleiro)}</strong>` + (meta ? `<span class="ficha-grupo-meta">${escaparHTML(meta)}</span>` : '');
    const acoesDiv = document.createElement('div');
    acoesDiv.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;';
    const botaoVer = document.createElement('button');
    botaoVer.innerText = 'Ver Ficha';
    botaoVer.className = 'btn-secundario';
    botaoVer.onclick = async () => {
      const dados = await buscarDadosFichaGrupo(item, botaoVer);
      if (dados) abrirFichaGrupo(dados);
    };
    acoesDiv.appendChild(botaoVer);
    if ((meuUserId && item.user_id === meuUserId) || ehMestreDaCampanhaAtual()) {
      const botaoEditar = document.createElement('button');
      botaoEditar.innerText = ehMestreDaCampanhaAtual() && item.user_id !== meuUserId ? 'Editar como Mestre' : 'Editar';
      botaoEditar.className = 'btn-secundario';
      botaoEditar.onclick = async () => {
        const dados = await buscarDadosFichaGrupo(item, botaoEditar);
        if (dados) abrirEditorFicha(dados, item.user_id);
      };
      acoesDiv.appendChild(botaoEditar);
    }
    if (ehMestreDaCampanhaAtual()) {
      const botaoExcluir = document.createElement('button');
      botaoExcluir.innerText = 'Apagar';
      botaoExcluir.className = 'btn-perigo';
      botaoExcluir.onclick = () => excluirFichaDoGrupo(item.id, nomeCavaleiro);
      acoesDiv.appendChild(botaoExcluir);
    }
    card.appendChild(infoDiv);
    card.appendChild(acoesDiv);
    lista.appendChild(card);
  });
}

async function carregarFichasDoGrupo() {
  const lista = document.getElementById('lista-fichas-grupo');
  if (!lista) return;
  const seq = ++__grupoCargaSeq;
  const campanhaId = obterCampanhaIdAtual();
  const falhar = () => {
    if (seq !== __grupoCargaSeq) return;
    lista.removeAttribute('aria-busy');
    if (__grupoCache && __grupoCache.campanhaId === campanhaId) return; /* cache ja na tela */
    lista.innerHTML = '<p class="texto-vazio" role="alert">Não consegui carregar as fichas agora (demorou ou a conexão caiu). <button type="button" class="btn-secundario" onclick="carregarFichasDoGrupo()">Tentar de novo</button></p>';
  };
  if (!campanhaId) {
    lista.removeAttribute('aria-busy');
    lista.innerHTML = '<div class="estado-galeria estado-vazio-desenhado"><span class="estado-vazio-losango" aria-hidden="true"></span><p>Selecione uma campanha para ver as fichas do grupo.</p></div>';
    return;
  }
  if (!supabase()) return falhar();
  /* Cache da mesma campanha entra na hora; refresh acontece atras. */
  const temCache = __grupoCache && __grupoCache.campanhaId === campanhaId;
  if (temCache) renderizarFichasGrupo(lista, __grupoCache.data, __grupoCache.meuUserId);
  else {
    lista.setAttribute('aria-busy', 'true');
    lista.innerHTML = '<div class="skeleton-linhas" aria-live="polite" aria-label="Carregando fichas do grupo"><span></span><span></span><span></span><span></span></div>';
  }
  let meuUserId = global.usuarioAtualId || null;
  const consulta = () => supabase().from('fichas')
    .select('id,user_id,nome_personagem,updated_at,classe:dados_ficha->>classe,classe_alt:dados_ficha->>class,arquetipo:dados_ficha->>arquetipo,nivel:dados_ficha->>nivel,nivel_alt:dados_ficha->>level,raca:dados_ficha->>raca,autor_nick:dados_ficha->>autor_nick')
    .eq('campanha_id', campanhaId)
    .order('nome_personagem', { ascending: true });
  let data, error;
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      if (!meuUserId) {
        const { data: { session } } = await __comTimeoutGrupo(supabase().auth.getSession(), 5000);
        meuUserId = session?.user?.id || null;
      }
      ({ data, error } = await __comTimeoutGrupo(consulta(), 12000));
      if (!error) break;
    } catch (e) { error = e; }
    if (seq !== __grupoCargaSeq) return;
  }
  if (seq !== __grupoCargaSeq || obterCampanhaIdAtual() !== campanhaId) return;
  lista.removeAttribute('aria-busy');
  if (error) { console.error('[Grupo] fichas:', error); return falhar(); }
  /* Preserva dados ja abertos nesta sessao ao atualizar a lista. */
  if (__grupoCache && __grupoCache.campanhaId === campanhaId) {
    const abertos = new Map(__grupoCache.data.filter(i => i.dados_ficha).map(i => [i.id, i.dados_ficha]));
    (data || []).forEach(i => { if (abertos.has(i.id)) i.dados_ficha = abertos.get(i.id); });
  }
  __grupoCache = { campanhaId, data: data || [], meuUserId };
  renderizarFichasGrupo(lista, __grupoCache.data, meuUserId);
}

async function excluirFichaDoGrupo(fichaId, nomePersonagem = 'esta ficha') {
  if (!ehMestreDaCampanhaAtual() || !supabase()) return mostrarPopup('Apenas o Mestre pode apagar fichas.');
  if (!fichaId) return mostrarPopup('ID da ficha não encontrado.');
  const campanhaId = obterCampanhaIdAtual();
  if (!campanhaId) return mostrarPopup('Selecione uma campanha antes de apagar a ficha.');
  if (!confirm(`Apagar a ficha de "${String(nomePersonagem).replace(/"/g, '\"')}" desta campanha?\n\nOs dados da ficha serão removidos da nuvem.`)) return;

  const { error } = await supabase()
    .from('fichas')
    .delete()
    .eq('id', fichaId)
    .eq('campanha_id', campanhaId);

  if (error) {
    console.error('Erro ao apagar ficha:', error);
    return mostrarPopup('Não foi possível apagar a ficha: ' + error.message);
  }

  if (MAMUS_STATE.character.current && (MAMUS_STATE.character.current.nome === nomePersonagem || MAMUS_STATE.character.current.personagem_nome === nomePersonagem)) {
    MAMUS_STATE.character.current = null;
    const container = document.getElementById('container-ficha-carregada');
    if (container) container.innerHTML = '<p class="texto-vazio">A ficha foi removida pelo Mestre.</p>';
  }

  tocarSom('success');
  mostrarPopup('Ficha apagada da campanha.');
  await carregarFichasDoGrupo();
  if (typeof carregarFichaDoUsuario === 'function') {
    const session = (await supabase().auth.getSession()).data.session;
    if (session?.user?.id) await carregarFichaDoUsuario(session.user.id);
  }
}

function abrirFichaGrupo(dados) {
  if (!dados) return mostrarPopup('Dados da ficha não encontrados.');
  const tituloElem = document.getElementById('modal-titulo-personagem');
  if (tituloElem) tituloElem.innerText = dados.nome || dados.personagem_nome || 'Ficha do Cavaleiro';
  abrirFichaCompletaNoIframe(dados);
  const modalGrupo = document.getElementById('modal-ficha-grupo');
  if (modalGrupo) modalGrupo.style.display = 'flex';
}


function fecharModalFichaGrupo() {
  const modalGrupo = document.getElementById('modal-ficha-grupo');
  if (modalGrupo) modalGrupo.style.display = 'none';
}


  // API pública do domínio. Mantemos os nomes legados para compatibilidade
  // com os onclicks existentes e com os módulos que ainda estão em transição.
  global.MAMUS_CHARACTERS = Object.freeze({
    get: fichaAtual,
    set: setFicha,
    salvar: salvarFichaNoSupabase,
    carregar: carregarFichaDoUsuario,
    importar: importarArquivoJSON,
    abrirCriador: abrirCriadorFicha,
    fecharCriador: fecharCriadorFicha,
    abrirEditorAtual: abrirEditorFichaAtual,
    abrirEditor: abrirEditorFicha,
    abrirFichaCompleta: abrirFichaAtualCompleta,
    carregarGrupo: carregarFichasDoGrupo,
    excluirGrupo: excluirFichaDoGrupo,
    abrirGrupo: abrirFichaGrupo,
    fecharGrupo: fecharModalFichaGrupo
  });

  global.salvarFichaNoSupabase = salvarFichaNoSupabase;
  global.carregarFichaDoUsuario = carregarFichaDoUsuario;
  global.importarArquivoJSON = importarArquivoJSON;
  global.abrirCriadorFicha = abrirCriadorFicha;
  global.fecharCriadorFicha = fecharCriadorFicha;
  global.abrirFichaAtualCompleta = abrirFichaAtualCompleta;
  global.abrirEditorFichaAtual = abrirEditorFichaAtual;
  global.abrirEditorFicha = abrirEditorFicha;
  global.carregarFichasDoGrupo = carregarFichasDoGrupo;
  global.excluirFichaDoGrupo = excluirFichaDoGrupo;
  global.abrirFichaGrupo = abrirFichaGrupo;
  global.fecharModalFichaGrupo = fecharModalFichaGrupo;
  global.escaparHTML = escaparHTML;
  global.renderizarFichaNaTela = renderizarFichaNaTela;

  // A mensagem de criação/edição pertence ao domínio de fichas, não ao app shell.
  global.addEventListener('message', async (event) => {
    if (event.origin !== global.location.origin) return;
    if (!event.data || event.data.type !== 'cronicas-camelot-ficha-pronta') return;
    if (!event.data.dados) return;

    const foiEdicao = event.data.modo === 'edicao';
    const editandoOutro = !!(state.character.editingUserId && state.character.editingUserId !== global.usuarioAtualId);
    if (!editandoOutro) setFicha(event.data.dados);
    global.MAMUS_WT_HOOKS?.onFichaUpdated?.(event.data.dados);
    if (foiEdicao && event.data.userId) state.character.editingUserId = event.data.userId;
    state.character.saveStatus = 'salvando';
    if (!editandoOutro) { global.renderizarFichaNaTela(event.data.dados); global.renderizarCentralCampanha(); }
    fecharCriadorFicha();

    const nome = event.data.dados.nome || event.data.dados.personagem_nome || 'Personagem';
    global.mostrarPopup(foiEdicao ? `Ficha de ${nome} atualizada!` : `Ficha de ${nome} criada na mesa!`);

    const client = supabase();
    if (client) {
      const { data: { session } } = await client.auth.getSession();
      if (session) { await salvarFichaNoSupabase(state.character.editingUserId); state.character.editingUserId = null; }
    }
  });
})(window);
