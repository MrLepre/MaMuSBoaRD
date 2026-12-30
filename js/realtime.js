/**
 * MaMuSBoaRD - Realtime
 *
 * Canal broadcast PRIVADO por campanha: topico 'campanha:<uuid>'
 * com config.private=true. As policies em realtime.messages
 * (sql-seguranca-varredura-2026-12-28.sql, aplicadas) so deixam
 * membro da campanha ouvir/enviar; anonimo e membro de outra
 * campanha sao recusados no servidor. Trocar/sair de campanha
 * remove o canal antigo e assina o novo. Mesmo assim TODO payload
 * recebido e tratado como nao confiavel (membro pode forjar):
 *  - sem campanha_id, ou campanha_id diferente da campanha atual:
 *    descartado (antes, payload sem campanha era aceito);
 *  - tipos validados e numeros limitados por evento;
 *  - URL de mapa/imagem/token so https.
 */
(function (global) {
  'use strict';

  const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  let channel = null;
  let client = null;
  let campanhaCanal = null;
  let geracao = 0;

  function topicoCampanha(campanhaId) {
    return typeof campanhaId === 'string' && UUID_RE.test(campanhaId)
      ? 'campanha:' + campanhaId
      : null;
  }

  function getCampaignId() {
    try {
      return typeof global.obterCampanhaIdAtual === 'function'
        ? global.obterCampanhaIdAtual()
        : null;
    } catch (_) {
      return null;
    }
  }

  function isCurrentCampaign(payload) {
    const data = payload?.payload;
    if (!data || typeof data !== 'object') return false;
    const atual = getCampaignId();
    return typeof data.campanha_id === 'string'
      && data.campanha_id.length > 0
      && !!atual
      && data.campanha_id === atual;
  }

  // --- validadores de payload (broadcast = entrada nao confiavel) ---
  function texto(valor, max) {
    return typeof valor === 'string' ? valor.slice(0, max) : '';
  }
  function numero(valor, min, max, padrao) {
    const n = Number(valor);
    if (!Number.isFinite(n)) return padrao;
    return Math.min(max, Math.max(min, n));
  }
  function urlHttps(valor) {
    try {
      const u = new URL(String(valor || ''));
      return u.protocol === 'https:' ? u.href : '';
    } catch (_) { return ''; }
  }
  function objetoSimples(valor, maxBytes) {
    if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return null;
    try {
      if (JSON.stringify(valor).length > maxBytes) return null;
    } catch (_) { return null; }
    return valor;
  }

  function call(name, ...args) {
    const fn = global[name];
    if (typeof fn !== 'function') return undefined;
    try {
      return fn(...args);
    } catch (err) {
      console.error(`[MaMuS Realtime] erro em ${name}:`, err);
      return undefined;
    }
  }

  function updateConnection(status, text) {
    call('atualizarStatusConexao', status, text);
    try {
      global.MAMUS_STATE_API?.set('realtime.connected', status === 'online');
      global.MAMUS_STATE_API?.set('realtime.channel', channel ? topicoCampanha(campanhaCanal) : null);
    } catch (_) {}
  }

  function registerHandlers(target) {
    target
      .on('broadcast', { event: 'novo_mapa' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const url = urlHttps(message.payload.url);
        if (!url) return;
        call('exibirMapaNaTela', url);
        call('centralAdicionarAtividade', '', 'O Mestre atualizou o mapa da campanha');
        setTimeout(() => call('carregarTokensCampanha', true), 120);
        call('mostrarPopup', 'O Mestre atualizou o Mapa de Batalha!');
      })
      .on('broadcast', { event: 'wt_efeito' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const e = message.payload.efeito;
        if (e && typeof e === 'object' && e.id) call('aplicarEfeitoRecebidoWT', e);
      })
      .on('broadcast', { event: 'wt_efeito_remover' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        if (message.payload.id) call('removerEfeitoRecebidoWT', String(message.payload.id));
      })
      .on('broadcast', { event: 'wt_mapa_tatico' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const mapaTatico = objetoSimples(message.payload.mapaTatico, 1000000);
        if (!mapaTatico) return;
        call('aplicarMapaTaticoRecebidoRealtime', mapaTatico);
      })
      .on('broadcast', { event: 'vtt_zoom' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const data = message.payload;
        call('aplicarZoomRecebidoRealtime',
          numero(data.zoom, 10, 400, 100),
          numero(data.panX, -100000, 100000, 0),
          numero(data.panY, -100000, 100000, 0));
      })
      .on('broadcast', { event: 'sessao_atualizada' }, async (message) => {
        if (!isCurrentCampaign(message)) return;
        const data = message.payload;
        const status = data.status === 'aberta' ? 'aberta' : 'encerrada';
        const numeroSessao = Math.trunc(numero(data.numero, 0, 100000, 0));
        await call('carregarSessaoAtual');
        call('centralAdicionarAtividade', '', `Sessão ${numeroSessao || ''} ${status === 'aberta' ? 'iniciada' : 'atualizada'}`, texto(data.nome, 120));
        call('renderizarCentralCampanha');
        const tab = call('obterAbaAtualRealtime') || global.MAMUS_STATE?.ui?.currentTab;
        if (tab === 'inicio') call('carregarResumoCentralCampanha', true);
        if (tab === 'diario') call('carregarDiarioAtual');
        if (tab === 'sessoes' && call('ehMestreDaCampanhaAtual')) call('carregarSessoesCampanha');
      })
      .on('broadcast', { event: 'nova_rolagem' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const data = message.payload;
        const descricao = texto(data.descricao, 500);
        const resultado = texto(String(data.resultado ?? ''), 200);
        if (!descricao && !resultado) return;
        call('registrarRolagemHistorico', descricao, resultado, true);
        call('centralAdicionarAtividade', '', descricao || 'Nova rolagem', resultado);
      })
      .on('broadcast', { event: 'galeria_mostrar_imagem' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const data = message.payload;
        const url = urlHttps(data.url);
        if (!url) return;
        call('abrirImagemMestre', url, texto(data.nome, 160) || 'Imagem da campanha', texto(data.pasta, 80) || 'Geral', true);
      })
      .on('broadcast', { event: 'galeria_fechar_imagem' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        call('fecharImagemMestre', true);
      })
      .on('broadcast', { event: 'vtt_ping' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const data = message.payload;
        if (!Number.isFinite(Number(data.x)) || !Number.isFinite(Number(data.y))) return;
        call('criarEfeitoPing', numero(data.x, 0, 100, 50), numero(data.y, 0, 100, 50), texto(data.nick, 24));
      })
      .on('broadcast', { event: 'vtt_area' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const data = message.payload;
        if (data.forma === 'limpar') { call('receberAreaVTT', null); return; }
        if (!['circulo', 'cone', 'linha'].includes(data.forma)) return;
        call('receberAreaVTT', {
          forma: data.forma,
          x: numero(data.x, 0, 100, 50), y: numero(data.y, 0, 100, 50),
          x2: numero(data.x2, 0, 100, 50), y2: numero(data.y2, 0, 100, 50)
        });
      })
      .on('broadcast', { event: 'vtt_regua' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const data = message.payload;
        call('receberReguaVTT', data.ativo === true ? {
          ativo: true,
          x: numero(data.x, 0, 100, 50), y: numero(data.y, 0, 100, 50),
          x2: numero(data.x2, 0, 100, 50), y2: numero(data.y2, 0, 100, 50)
        } : null);
      })
      .on('broadcast', { event: 'vtt_fog' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const tracos = Array.isArray(message.payload.tracos) ? message.payload.tracos.slice(-300) : null;
        if (!tracos || JSON.stringify(tracos).length > 500000) return;
        call('receberFogVTT', tracos);
      })
      .on('broadcast', { event: 'vtt_fog_traco' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const traco = objetoSimples(message.payload.traco, 60000);
        if (!traco) return;
        call('receberTracoFogVTT', traco);
      })
      .on('broadcast', { event: 'tts_ping' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const data = message.payload;
        if (!Number.isFinite(Number(data.lx)) || !Number.isFinite(Number(data.lz))) return;
        call('receberPingMesaAoVivo', {
          campanha_id: data.campanha_id,
          lx: numero(data.lx, -1000000, 1000000, 0),
          lz: numero(data.lz, -1000000, 1000000, 0),
          nick: texto(data.nick, 24) || 'Jogador',
          cor: texto(data.cor, 32),
          quando: numero(data.quando, 0, Number.MAX_SAFE_INTEGER, Date.now())
        });
      })
      .on('broadcast', { event: 'economia_atualizada' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const tab = call('obterAbaAtualRealtime') || global.MAMUS_STATE?.ui?.currentTab;
        if (tab === 'economia') call('carregarEconomiaAtual', true);
      })
      .on('broadcast', { event: 'jornal_atualizado' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const tab = call('obterAbaAtualRealtime') || global.MAMUS_STATE?.ui?.currentTab;
        if (tab === 'jornais') call('carregarJornaisAtual', true);
        if (tab === 'inicio') {
          call('centralAdicionarAtividade', '', 'Novo jornal publicado');
          call('carregarResumoCentralCampanha', true);
        }
      })
      .on('broadcast', { event: 'chat_nova_mensagem' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        call('chatAoReceberNovaMensagem');
      })
      .on('broadcast', { event: 'calendario_atualizado' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const data = message.payload;
        call('aplicarCalendarioRecebidoRealtime',
          Math.trunc(numero(data.ano, 1, 99999, 1)),
          Math.trunc(numero(data.dia_do_ano, 1, 365, 1)));
      })
      .on('broadcast', { event: 'vtt_visao_config' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        call('aplicarConfigVisaoRecebida', { ligado: message.payload.ligado === true });
      })
      .on('broadcast', { event: 'vtt_mover_token' }, (message) => {
        if (!isCurrentCampaign(message)) return;
        const data = message.payload;
        const id = texto(data.id, 128);
        if (!/^[A-Za-z0-9_.:-]+$/.test(id)) return;
        const nome = texto(data.nome, 80);
        const imagemStoragePath = texto(data.imagemStoragePath, 500);
        const imagemBucket = ['galeria', 'galeria-privada'].includes(data.imagemBucket) ? data.imagemBucket : '';
        const imagem = imagemStoragePath ? '' : urlHttps(data.imagem);
        const ownerNick = texto(data.ownerNick, 80);
        call(
          'criarElementoToken',
          id,
          nome,
          numero(data.x, -100, 200, 10),
          numero(data.y, -100, 200, 10),
          numero(data.tamanho, 10, 300, 45),
          imagem,
          numero(data.hpAtual, 0, 1000000, 50),
          numero(data.hpMax, 0, 1000000, 50),
          (String(ownerNick || nome).trim().toLowerCase() === String(call('obterMeuNickWT') || '').trim().toLowerCase()) || !!call('ehMestreDaCampanhaAtual'),
          {
            ownerNick,
            ownerUserId: texto(data.ownerUserId, 64),
            tipo: texto(data.tipo, 40),
            npcIndex: Number.isFinite(Number(data.npcIndex)) && data.npcIndex !== null
              ? Math.trunc(numero(data.npcIndex, 0, 100000, 0)) : null,
            squad: texto(data.squad, 40),
            bagworm: data.bagworm === true,
            chameleon: data.chameleon === true,
            trion: data.trion === null || data.trion === undefined || !Number.isFinite(Number(data.trion))
              ? null : numero(data.trion, 0, 1000000, 0),
            triggers: Array.isArray(data.triggers)
              ? data.triggers.slice(0, 20).map(t => texto(t, 60)).filter(Boolean) : [],
            imagemStoragePath,
            imagemBucket,
            imagemPublico: data.imagemPublico !== false,
            direcao: numero(data.direcao, 0, 360, 0),
            anguloVisao: numero(data.anguloVisao, 30, 360, 90),
            alcanceVisao: numero(data.alcanceVisao, 2, 20, 8)
          }
        );
        const token = document.getElementById(id);
        if (token && imagemStoragePath) {
          call('aplicarImagemStorageAoToken', token, imagemStoragePath, imagemBucket, data.imagemPublico !== false, imagem);
        }
      });
  }

  async function removerCanalAtual() {
    const antigo = channel;
    channel = null;
    campanhaCanal = null;
    if (antigo && client) {
      try { await client.removeChannel(antigo); } catch (err) { console.warn('[MaMuS Realtime] erro ao sair do canal:', err); }
    }
  }

  // Assina o canal privado da campanha (ou nenhum, sem campanha).
  // Retorna o canal atual para o shell guardar em canalMesa.
  async function trocarCampanha(campanhaId) {
    const alvo = topicoCampanha(campanhaId) ? campanhaId : null;
    if (!client) return null;
    if (channel && campanhaCanal === alvo) return channel;
    const minhaGeracao = ++geracao;
    await removerCanalAtual();
    if (minhaGeracao !== geracao) return channel;
    if (!alvo) {
      updateConnection('offline', 'Escolha uma campanha para sincronizar');
      return null;
    }
    try {
      // Canal privado exige JWT do usuario no realtime; garante o
      // token da sessao atual antes de assinar (login/troca de conta).
      try {
        const { data } = await client.auth.getSession();
        if (data?.session?.access_token) client.realtime?.setAuth?.(data.session.access_token);
      } catch (_) {}
      if (minhaGeracao !== geracao) return channel;
      campanhaCanal = alvo;
      channel = client.channel(topicoCampanha(alvo), { config: { private: true } });
      registerHandlers(channel);
      const meuCanal = channel;
      channel.subscribe((status) => {
        if (channel !== meuCanal) return;
        if (status === 'SUBSCRIBED') updateConnection('online', 'Távola sincronizada');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') updateConnection('offline', 'Sincronização indisponível');
      });
      return channel;
    } catch (err) {
      channel = null;
      campanhaCanal = null;
      updateConnection('offline', 'Erro de conexão');
      console.error('[MaMuS Realtime] erro ao conectar:', err);
      return null;
    }
  }

  async function connect(supabase, campanhaId) {
    if (!supabase) {
      updateConnection('offline', 'Modo local — Supabase indisponível.');
      return null;
    }
    client = supabase;
    return trocarCampanha(campanhaId === undefined ? getCampaignId() : campanhaId);
  }

  function send(event, payload) {
    if (!channel) return Promise.resolve(null);
    const dados = (payload && typeof payload === 'object') ? { ...payload } : {};
    if (!dados.campanha_id) dados.campanha_id = getCampaignId();
    // Sem campanha, ou campanha diferente da do canal privado
    // assinado, o servidor recusaria; nem envia.
    if (!dados.campanha_id || dados.campanha_id !== campanhaCanal) return Promise.resolve(null);
    return channel.send({ type: 'broadcast', event, payload: dados });
  }

  async function disconnect() {
    geracao++;
    await removerCanalAtual();
    client = null;
  }

  global.MAMUS_REALTIME = Object.freeze({
    topicoCampanha,
    connect,
    trocarCampanha,
    disconnect,
    send,
    getChannel: () => channel,
    getCampanhaCanal: () => campanhaCanal,
    isCurrentCampaign,
    _validar: Object.freeze({ texto, numero, urlHttps })
  });
})(window);
