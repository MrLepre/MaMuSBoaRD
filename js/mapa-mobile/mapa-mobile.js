/* MaMuSBoaRD — mapa mobile real (mapa-mobile-v1)
   No celular o mapa manda: tela cheia, barra inferior de 5 ações
   (Mover, Ping, Régua, Notas, Mais) e painéis por cima, sem sair
   do mapa. Desktop não muda. VTT normal e Tabletop são iguais
   para o player; status de conexão só aparece se o mestre
   escolheu Tabletop nesta campanha. */
(function (global) {
  'use strict';
  var mq = global.matchMedia ? global.matchMedia('(max-width: 900px)') : { matches: false };
  var folhaAberta = null; // 'notas' | 'mais' | null

  function ehMestre() {
    return typeof global.ehMestreDaCampanhaAtual === 'function' && global.ehMestreDaCampanhaAtual();
  }
  function campanhaId() {
    try { return typeof global.obterCampanhaIdAtual === 'function' ? global.obterCampanhaIdAtual() : null; }
    catch (e) { return null; }
  }
  function modoJogo() {
    var id = campanhaId();
    if (!id) return '';
    try { return localStorage.getItem('mamus_modo_jogo_' + id) || ''; } catch (e) { return ''; }
  }
  function mapaAtivo() {
    var aba = document.getElementById('aba-mapa');
    return !!(aba && aba.classList.contains('ativo'));
  }
  function ativo() { return mq.matches && mapaAtivo() && !!campanhaId(); }

  function montar() {
    var aba = document.getElementById('aba-mapa');
    if (!aba || document.getElementById('mapa-mobile-barra')) return;
    var barra = document.createElement('nav');
    barra.id = 'mapa-mobile-barra';
    barra.className = 'mapa-mobile-barra';
    barra.setAttribute('aria-label', 'Ações do mapa');
    barra.innerHTML =
      '<button type="button" data-mapa-mobile="mover" aria-pressed="false"><span aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3M21 12l-3-3m3 3-3 3"/></svg></span><small>Mover</small></button>' +
      '<button type="button" data-mapa-mobile="ping" aria-pressed="false"><span aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/></svg></span><small>Ping</small></button>' +
      '<button type="button" data-mapa-mobile="regua" aria-pressed="false"><span aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17L17 3l4 4L7 21zM8 16l2 2M11 13l2 2M14 10l2 2"/></svg></span><small>Régua</small></button>' +
      '<button type="button" data-mapa-mobile="notas" aria-expanded="false"><span aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM15 3v4h4M9 12h6M9 16h6"/></svg></span><small>Notas</small></button>' +
      '<button type="button" data-mapa-mobile="mais" aria-expanded="false"><span aria-hidden="true">⋯</span><small>Mais</small></button>';
    aba.appendChild(barra);
    var folha = document.createElement('section');
    folha.id = 'mapa-mobile-folha';
    folha.className = 'mapa-mobile-folha';
    folha.hidden = true;
    folha.setAttribute('role', 'dialog');
    folha.setAttribute('aria-label', 'Painel do mapa');
    aba.appendChild(folha);
    var chip = document.createElement('p');
    chip.id = 'mapa-mobile-status';
    chip.className = 'mapa-mobile-status';
    chip.setAttribute('aria-live', 'polite');
    chip.hidden = true;
    aba.appendChild(chip);
    barra.addEventListener('click', function (evento) {
      var botao = evento.target.closest('[data-mapa-mobile]');
      if (!botao) return;
      var acao = botao.dataset.mapaMobile;
      if (acao === 'notas' || acao === 'mais') alternarFolha(acao);
      else {
        fecharFolha();
        var alvo = document.querySelector('[data-tts-ferramenta="' + acao + '"]');
        if (alvo && !document.body.classList.contains('mapa-mobile-visao-site')) alvo.click();
        else if (global.definirFerramentaVTT) global.definirFerramentaVTT(acao);
        sincronizarBarra();
      }
    });
    folha.addEventListener('click', function (evento) {
      var botao = evento.target.closest('[data-mapa-mobile-acao]');
      if (!botao) return;
      acaoFolha(botao.dataset.mapaMobileAcao);
    });
    folha.addEventListener('input', function (evento) {
      if (evento.target.id === 'mapa-mobile-nota-rapida') {
        try { localStorage.setItem('mamus_nota_rapida_' + (campanhaId() || 'geral'), evento.target.value); } catch (e) {}
        var salvo = document.getElementById('mapa-mobile-nota-salvo');
        if (salvo) salvo.textContent = 'Rascunho salvo neste aparelho.';
      }
    });
  }

  function sincronizarBarra() {
    document.querySelectorAll('#mapa-mobile-barra [data-mapa-mobile]').forEach(function (botao) {
      botao.disabled=!campanhaId();
      if(campanhaId()) botao.removeAttribute('title'); else botao.title='Selecione uma campanha primeiro';
      var acao = botao.dataset.mapaMobile;
      if (acao === 'notas' || acao === 'mais') {
        var aberta = folhaAberta === acao;
        botao.classList.toggle('ativo', aberta);
        botao.setAttribute('aria-expanded', aberta ? 'true' : 'false');
      } else {
        var alvo = document.querySelector('[data-tts-ferramenta="' + acao + '"]');
        var alvoVtt = document.querySelector('[data-vtt-ferramenta="' + acao + '"]');
        var ativa = document.body.classList.contains('mapa-mobile-visao-site')
          ? !!(alvoVtt && alvoVtt.classList.contains('ativo'))
          : !!(alvo && alvo.classList.contains('ativo'));
        botao.classList.toggle('ativo', ativa);
        botao.setAttribute('aria-pressed', ativa ? 'true' : 'false');
      }
    });
  }

  function fecharFolha() {
    folhaAberta = null;
    var folha = document.getElementById('mapa-mobile-folha');
    if (folha) folha.hidden = true;
    document.body.classList.remove('mapa-mobile-painel-mestre');
    sincronizarBarra();
  }
  function alternarFolha(tipo) {
    if (folhaAberta === tipo) { fecharFolha(); return; }
    folhaAberta = tipo;
    var folha = document.getElementById('mapa-mobile-folha');
    if (!folha) return;
    folha.innerHTML = tipo === 'notas' ? htmlNotas() : htmlMais();
    folha.hidden = false;
    sincronizarBarra();
    var campo = folha.querySelector('textarea');
    if (campo) campo.focus({ preventScroll: true });
  }
  function htmlNotas() {
    var rascunho = '';
    try { rascunho = localStorage.getItem('mamus_nota_rapida_' + (campanhaId() || 'geral')) || ''; } catch (e) {}
    return '<div class="mapa-mobile-folha-topo"><strong>Nota rápida</strong>' +
      '<button type="button" data-mapa-mobile-acao="fechar" aria-label="Fechar">✕</button></div>' +
      '<textarea id="mapa-mobile-nota-rapida" rows="4" maxlength="4000" placeholder="Anote sem sair do mapa…">' +
      rascunho.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</textarea>' +
      '<p id="mapa-mobile-nota-salvo" class="mapa-mobile-dica">Rascunho fica neste aparelho até você passar para as Notas.</p>' +
      '<button type="button" class="mapa-mobile-acao-grande" data-mapa-mobile-acao="abrir-notas">Abrir Notas da campanha</button>';
  }
  function htmlMais() {
    var token = document.getElementById('tts-imagem-token-nome');
    var nomeToken = token ? token.textContent.trim() : 'Nenhum token selecionado.';
    var mestre = ehMestre();
    return '<div class="mapa-mobile-folha-topo"><strong>Mais no mapa</strong>' +
      '<button type="button" data-mapa-mobile-acao="fechar" aria-label="Fechar">✕</button></div>' +
      '<p class="mapa-mobile-dica">' + nomeToken.replace(/</g, '&lt;') + '</p>' +
      '<div class="mapa-mobile-grade">' +
      '<button type="button" data-mapa-mobile-acao="zoom-menos">− Zoom</button>' +
      '<button type="button" data-mapa-mobile-acao="zoom-mais">+ Zoom</button>' +
      '<button type="button" data-mapa-mobile-acao="centralizar"> Centralizar</button>' +
      '<button type="button" data-mapa-mobile-acao="trocar-visao"> Mapa do site / ao vivo</button>' +
      '<button type="button" data-mapa-mobile-acao="meu-token">Adicionar / meu token</button>' +
      '<button type="button" data-mapa-mobile-acao="area">Área de efeito</button>' +
      (mestre ? '<button type="button" data-mapa-mobile-acao="fog">Fog (caneta)</button>' : '') +
      (mestre && nomeToken.indexOf('Nenhum') !== 0
        ? '<button type="button" data-mapa-mobile-acao="imagem-token">Imagem do token</button>' : '') +
      (mestre ? '<button type="button" data-mapa-mobile-acao="trocar-mapa"> Trocar mapa da mesa</button>' : '') +
      (mestre ? '<button type="button" data-mapa-mobile-acao="conectar"> Conectar Tabletop</button>' : '') +
      (mestre ? '<button type="button" data-mapa-mobile-acao="enviar-mapa"> Enviar mapa do site</button>' : '') +
      '<button type="button" data-mapa-mobile-acao="sair">← Sair do mapa</button>' +
      '</div>';
  }
  function acaoFolha(acao) {
    if (acao === 'fechar') { fecharFolha(); return; }
    if (acao === 'abrir-notas') { fecharFolha(); global.mudarAba && global.mudarAba('notas'); return; }
    if (acao === 'sair') { fecharFolha(); global.mudarAba && global.mudarAba('inicio'); return; }
    if (acao === 'trocar-visao') {
      document.body.classList.toggle('mapa-mobile-visao-site');
      fecharFolha();
      ajustarCanvas();
      return;
    }
    if (acao === 'centralizar') {
      fecharFolha();
      if (document.body.classList.contains('mapa-mobile-visao-site') || !document.querySelector('[data-tts-acao="centralizar"]')) {
        document.body.classList.add('mapa-mobile-visao-site');
        if (global.acaoBotaoTokenMapa) global.acaoBotaoTokenMapa();
      } else {
        document.querySelector('[data-tts-acao="centralizar"]').click();
      }
      return;
    }
    if (acao === 'zoom-mais' || acao === 'zoom-menos') {
      var alvo = document.querySelector('[data-tts-acao="' + acao + '"]');
      if (alvo) alvo.click();
      return;
    }
    if (acao === 'area' || acao === 'fog') {
      document.body.classList.add('mapa-mobile-visao-site');
      fecharFolha();
      if (global.definirFerramentaVTT) global.definirFerramentaVTT(acao);
      return;
    }
    if (acao === 'meu-token') { fecharFolha(); document.body.classList.add('mapa-mobile-visao-site'); global.acaoBotaoTokenMapa && global.acaoBotaoTokenMapa(); return; }
    if (acao === 'imagem-token') { fecharFolha(); global.abrirGaleriaTokenTts && global.abrirGaleriaTokenTts(); return; }
    if (acao === 'trocar-mapa') { fecharFolha(); global.abrirGaleriaMapaTts && global.abrirGaleriaMapaTts(); return; }
    if (acao === 'conectar') {
      fecharFolha();
      document.body.classList.add('mapa-mobile-painel-mestre');
      global.abrirConectarTabletop && global.abrirConectarTabletop();
      return;
    }
    if (acao === 'enviar-mapa') {
      fecharFolha();
      document.body.classList.add('mapa-mobile-painel-mestre');
      var painel = document.getElementById('painel-upload-mestre');
      if (painel) { painel.open = true; painel.scrollIntoView({ block: 'start' }); }
    }
  }

  function atualizarStatus() {
    var chip = document.getElementById('mapa-mobile-status');
    if (!chip) return;
    if (!ativo() || modoJogo() !== 'tabletop') { chip.hidden = true; return; }
    /* Campanha pode carregar/trocar depois de entrar no Jogar:
       sem isto o modo tela cheia nunca ligava (print 27/12). */
    var contexto = document.getElementById('contexto-campanha');
    if (contexto && global.MutationObserver) {
      new MutationObserver(sincronizar).observe(contexto,
        { attributes: true, attributeFilter: ['style', 'class'], childList: true, subtree: true, characterData: true });
    }
    var status = document.getElementById('tts-status');
    var texto = status ? status.textContent.trim() : '';
    chip.textContent = /ao vivo/i.test(texto) ? 'Tabletop conectado'
      : /desconectado/i.test(texto) ? 'Tabletop desconectado'
      : 'Aguardando o Tabletop';
    chip.hidden = false;
  }

  function ajustarCanvas() {
    // Reaproveita o ajuste de tela cheia do tts.js: ele reconhece a
    // classe mapa-mobile e dimensiona o canvas para a área real.
    try { document.dispatchEvent(new Event('fullscreenchange')); } catch (e) {}
  }

  function sincronizar() {
    montar();
    var ligado = ativo();
    var tinha = document.body.classList.contains('mapa-mobile');
    document.body.classList.toggle('mapa-mobile', ligado);
    if (ligado && !tinha) {
      // Visão inicial: Tabletop escolhido ou mesa ao vivo -> ao vivo;
      // senão mapa do site (VTT normal) manda.
      /* Campanha pode carregar/trocar depois de entrar no Jogar:
       sem isto o modo tela cheia nunca ligava (print 27/12). */
    var contexto = document.getElementById('contexto-campanha');
    if (contexto && global.MutationObserver) {
      new MutationObserver(sincronizar).observe(contexto,
        { attributes: true, attributeFilter: ['style', 'class'], childList: true, subtree: true, characterData: true });
    }
    var status = document.getElementById('tts-status');
      var aoVivo = status && /ao vivo/i.test(status.textContent);
      document.body.classList.toggle('mapa-mobile-visao-site', !(modoJogo() === 'tabletop' || aoVivo));
      ajustarCanvas();
    }
    if (!ligado && tinha) { fecharFolha(); ajustarCanvas(); }
    atualizarStatus();
    sincronizarBarra();
  }

  function iniciar() {
    montar();
    sincronizar();
    var aba = document.getElementById('aba-mapa');
    if (aba && global.MutationObserver) {
      new MutationObserver(sincronizar).observe(aba, { attributes: true, attributeFilter: ['class'] });
    }
    /* Campanha pode carregar/trocar depois de entrar no Jogar:
       sem isto o modo tela cheia nunca ligava (print 27/12). */
    var contexto = document.getElementById('contexto-campanha');
    if (contexto && global.MutationObserver) {
      new MutationObserver(sincronizar).observe(contexto,
        { attributes: true, attributeFilter: ['style', 'class'], childList: true, subtree: true, characterData: true });
    }
    var status = document.getElementById('tts-status');
    if (status && global.MutationObserver) {
      new MutationObserver(function () { atualizarStatus(); }).observe(status, { childList: true, characterData: true, subtree: true });
    }
    if (mq.addEventListener) mq.addEventListener('change', sincronizar);
    global.addEventListener('resize', function () { if (ativo()) ajustarCanvas(); });
    document.addEventListener('keydown', function (evento) {
      if (evento.key === 'Escape' && folhaAberta) fecharFolha();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

  global.MAMUS_MAPA_MOBILE = { sincronizar: sincronizar, fecharFolha: fecharFolha, ativo: ativo };
})(window);
