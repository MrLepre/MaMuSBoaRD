/* MaMuSBoaRD — navegação principal simples (nav-v1).
   Principal: Jogar, Campanha, Notas, Galeria, Perfil.
   Todo o resto continua existindo atrás de "Mais" (sidebar) e do
   botão Mais dentro de Perfil (mobile). Nenhuma função é apagada:
   os botões antigos são apenas agrupados, com ids e regras intactos. */
(function (global) {
  'use strict';

  var PRINCIPAIS = [
    { id: 'jogar', nome: 'Jogar' },
    { id: 'campanha', nome: 'Campanha', aba: 'campanhas' },
    { id: 'notas', nome: 'Notas', aba: 'notas' },
    { id: 'galeria', nome: 'Galeria', aba: 'galeria' },
    { id: 'perfil', nome: 'Perfil', aba: 'comunidade' }
  ];

  /* Aba -> item principal que acende. Secundária acende o Mais. */
  var ABA_PRINCIPAL = {
    mapa: 'jogar', inicio: 'jogar',
    campanhas: 'campanha', grupo: 'campanha', sessoes: 'campanha',
    notas: 'notas', diario: 'notas',
    galeria: 'galeria',
    comunidade: 'perfil'
  };

  function destinoJogar(temCampanha) {
    return temCampanha ? 'mapa' : 'inicio';
  }
  function principalDaAba(aba) {
    return ABA_PRINCIPAL[aba] || 'mais';
  }

  var ICONES = {
    jogar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 4v5c0 4.4-3 7.4-7 9-4-1.6-7-4.6-7-9V7l7-4z"/><path d="M9.5 9.5l5 2.5-5 2.5z"/></svg>',
    campanha: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V8l3-2V4h3v2h2V4h3v2l3 2v13"/><path d="M3 21h18M10 21v-5a2 2 0 0 1 4 0v5"/></svg>',
    notas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h6M9 16h6"/></svg>',
    galeria: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4 4 3 3-2 4 3"/></svg>',
    perfil: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1.4-3.4 4.2-5 7.5-5s6.1 1.6 7.5 5"/></svg>',
    mais: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>'
  };

  function temCampanhaAtiva() {
    try {
      if (typeof global.obterCampanhaIdAtual === 'function' && global.obterCampanhaIdAtual()) return true;
    } catch (e) {}
    return !!(global.MAMUS_STATE && global.MAMUS_STATE.campaign && global.MAMUS_STATE.campaign.current);
  }

  function irPrincipal(id) {
    if (id === 'jogar') {
      global.mudarAba(destinoJogar(temCampanhaAtiva()));
      return;
    }
    var item = PRINCIPAIS.find(function (p) { return p.id === id; });
    if (item && item.aba) global.mudarAba(item.aba);
  }

  function atualizarAtivos(aba) {
    var principal = principalDaAba(aba);
    document.querySelectorAll('[data-nav-principal]').forEach(function (btn) {
      var ativo = btn.dataset.navPrincipal === principal;
      btn.classList.toggle('ativo', ativo);
      if (ativo) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
    });
    document.querySelectorAll('#nav-mais button.ativo').forEach(function(b){ if(principal!=='mais') b.classList.remove('ativo'); });
    var mais = document.getElementById('btn-nav-mais');
    if (mais) mais.classList.toggle('ativo', principal === 'mais');
  }

  function alternarMais(abrir) {
    var caixa = document.getElementById('nav-mais');
    var btn = document.getElementById('btn-nav-mais');
    if (!caixa || !btn) return;
    var aberto = typeof abrir === 'boolean' ? abrir : caixa.hidden;
    caixa.hidden = !aberto;
    btn.setAttribute('aria-expanded', String(aberto));
    if (aberto) {
      /* Limpa marca antiga de grupo vazio antes de recalcular: grupo
         escondido não pode se esconder para sempre (bug do Mais vazio). */
      caixa.querySelectorAll('.nav-grupo.grupo-vazio').forEach(function (grupo) {
        grupo.classList.remove('grupo-vazio');
      });
      if (typeof global.atualizarGruposNavegacao === 'function') {
        global.atualizarGruposNavegacao();
        requestAnimationFrame(global.atualizarGruposNavegacao);
      }
    }
  }

  function montarSidebar() {
    var nav = document.querySelector('.abas-navegacao');
    if (!nav || document.getElementById('nav-principal')) return;

    var principal = document.createElement('div');
    principal.id = 'nav-principal';
    principal.className = 'nav-principal-lista';
    principal.innerHTML = PRINCIPAIS.map(function (item) {
      return '<button type="button" class="nav-item-principal" data-nav-principal="' + item.id + '" data-rotulo="' + item.nome + '" aria-label="' + item.nome + '">' +
        '<span class="nav-icone">' + ICONES[item.id] + '</span><span>' + item.nome + '</span></button>';
    }).join('') +
      '<button type="button" id="btn-nav-mais" class="nav-item-principal nav-item-mais" data-rotulo="Mais" aria-label="Mais" aria-expanded="false" aria-controls="nav-mais">' +
      '<span class="nav-icone">' + ICONES.mais + '</span><span>Mais</span></button>';
    nav.insertBefore(principal, nav.firstChild);

    /* Grupos antigos vão para dentro do Mais, sem mudar ids/onclick. */
    var mais = document.createElement('div');
    mais.id = 'nav-mais';
    mais.hidden = true;
    nav.querySelectorAll(':scope > .nav-grupo').forEach(function (grupo) { mais.appendChild(grupo); });
    nav.appendChild(mais);

    principal.querySelectorAll('[data-nav-principal]').forEach(function (btn) {
      btn.addEventListener('click', function () { irPrincipal(btn.dataset.navPrincipal); });
    });
    var btnMais = document.getElementById('btn-nav-mais');
    btnMais.addEventListener('click', function () { alternarMais(); });
    /* Teclado: Enter/Espaço já são nativos do button; Esc fecha e devolve o foco. */
    nav.addEventListener('keydown', function (evento) {
      if (evento.key !== 'Escape') return;
      var caixa = document.getElementById('nav-mais');
      if (caixa && !caixa.hidden) {
        alternarMais(false);
        btnMais.focus();
      }
    });
  }

  function montarBarraMobile() {
    var barra = document.getElementById('mobile-bottom-nav');
    if (!barra || barra.dataset.navV1) return;
    barra.dataset.navV1 = '1';
    barra.innerHTML = PRINCIPAIS.map(function (item) {
      return '<button type="button" class="mobile-nav-item" data-nav-principal="' + item.id + '">' +
        '<span class="nav-icone">' + ICONES[item.id] + '</span><small>' + item.nome + '</small></button>';
    }).join('');
    barra.querySelectorAll('[data-nav-principal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (typeof global.fecharMenuMobileMais === 'function') global.fecharMenuMobileMais();
        irPrincipal(btn.dataset.navPrincipal);
      });
    });
    var folha = document.querySelector('#mobile-more-menu .mobile-more-cabecalho strong');
    if (folha) folha.textContent = 'Mais';
  }

  /* Campanha reúne membros, convite, como jogar e agenda. */
  function montarHubCampanha() {
    var painel = document.getElementById('aba-campanhas');
    if (!painel || document.getElementById('campanha-hub')) return;
    var hub = document.createElement('section');
    hub.id = 'campanha-hub';
    hub.className = 'card-secao nav-hub';
    hub.innerHTML =
      '<h3>Sua campanha</h3>' +
      '<div class="nav-hub-acoes">' +
      '<button type="button" class="btn-secundario nav-hub-btn" data-hub="membros">Membros e fichas</button>' +
      '<button type="button" class="btn-secundario nav-hub-btn" data-hub="convite">Copiar link de convite</button>' +
      '<button type="button" class="btn-secundario nav-hub-btn" data-hub="site">Jogar no site</button>' +
      '<button type="button" class="btn-secundario nav-hub-btn" data-hub="tabletop">Conectar Tabletop</button>' +
      '<button type="button" class="btn-secundario nav-hub-btn" data-hub="sessoes">Sessões</button>' +
      '</div>' +
      '<p class="nav-hub-nota">Tabletop é opcional. A mesa funciona inteira no site.</p>' +
      '<div id="campanha-hub-agenda"></div>';
    var cabecalho = painel.querySelector('.cabecalho-campanhas');
    if (cabecalho && cabecalho.nextSibling) painel.insertBefore(hub, cabecalho.nextSibling);
    else painel.insertBefore(hub, painel.firstChild);

    /* Agenda mora dentro de Campanha agora (mesmo nó, mesmos ids). */
    var agenda = document.getElementById('agenda-card');
    if (agenda) document.getElementById('campanha-hub-agenda').appendChild(agenda);

    hub.querySelectorAll('[data-hub]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var acao = btn.dataset.hub;
        if (acao === 'membros') global.mudarAba('grupo');
        else if (acao === 'sessoes') global.mudarAba('sessoes');
        else if (acao === 'convite') {
          if (temCampanhaAtiva() && typeof global.mamusOnboardingCopiarConvite === 'function') {
            global.mamusOnboardingCopiarConvite(btn);
          } else {
            global.mudarAba('inicio');
          }
        } else if (acao === 'site') {
          if (typeof global.mamusOnboardingJogarNoSite === 'function') global.mamusOnboardingJogarNoSite();
          else global.mudarAba('mapa');
        } else if (acao === 'tabletop') {
          if (typeof global.mamusOnboardingConectar === 'function') global.mamusOnboardingConectar();
          else global.mudarAba('mapa');
        }
      });
    });
  }

  /* Perfil reúne conta, social, mensagens, mural, Mais e resets (master). */
  function montarHubPerfil() {
    var painel = document.getElementById('aba-comunidade');
    if (!painel || document.getElementById('perfil-hub')) return;
    var titulo = painel.querySelector('.comunidade-cabecalho h2');
    if (titulo) titulo.textContent = 'Perfil';
    var hub = document.createElement('section');
    hub.id = 'perfil-hub';
    hub.className = 'card-secao nav-hub';
    hub.innerHTML =
      '<div class="nav-hub-acoes">' +
      '<button type="button" class="btn-secundario nav-hub-btn" id="btn-perfil-mais">Mais: ficha, dados, chat e mundo</button>' +
      '<span id="perfil-resets-slot"></span>' +
      '</div>';
    var cabecalho = painel.querySelector('.comunidade-cabecalho');
    if (cabecalho && cabecalho.nextSibling) painel.insertBefore(hub, cabecalho.nextSibling);
    else painel.insertBefore(hub, painel.firstChild);
    document.getElementById('btn-perfil-mais').addEventListener('click', function () {
      if (window.innerWidth <= 900 && typeof global.alternarMenuMobileMais === 'function') {
        global.alternarMenuMobileMais();
      } else {
        alternarMais(true);
        var btn = document.getElementById('btn-nav-mais');
        if (btn) btn.scrollIntoView({ block: 'nearest' });
      }
    });
    moverResets();
  }

  /* Botão de resets sai do topo e mora em Perfil (só master global vê). */
  function moverResets() {
    var resets = document.getElementById('btn-pedidos-reset');
    var slot = document.getElementById('perfil-resets-slot');
    if (resets && slot && resets.parentNode !== slot) slot.appendChild(resets);
  }

  /* Chat atrás de um botão dentro da Galeria; Galeria abre limpa. */
  function montarChatGaleria() {
    var chat = document.querySelector('#aba-galeria .chat-campanha');
    if (!chat || document.getElementById('btn-abrir-chat')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'btn-abrir-chat';
    btn.className = 'btn-secundario nav-hub-btn';
    btn.setAttribute('aria-expanded', 'false');
    btn.textContent = 'Chat da campanha';
    chat.parentNode.insertBefore(btn, chat);
    chat.hidden = true;
    btn.addEventListener('click', function () {
      chat.hidden = !chat.hidden;
      btn.setAttribute('aria-expanded', String(!chat.hidden));
      btn.textContent = chat.hidden ? 'Chat da campanha' : 'Fechar chat';
      if (!chat.hidden && typeof global.carregarChatCampanha === 'function') global.carregarChatCampanha();
    });
  }

  /* Voltar do navegador volta de aba, não sai do site. */
  var navegandoPeloHistorico = false;
  function ligarHistorico() {
    if (typeof global.mudarAba !== 'function' || global.__mamusNavHistorico) return;
    global.__mamusNavHistorico = true;
    var mudarAbaOriginal = global.mudarAba;
    global.mudarAba = function (nomeAba, evento) {
      var antes = global.MAMUS_STATE && global.MAMUS_STATE.ui && global.MAMUS_STATE.ui.currentTab;
      mudarAbaOriginal(nomeAba, evento);
      var depois = global.MAMUS_STATE && global.MAMUS_STATE.ui && global.MAMUS_STATE.ui.currentTab;
      atualizarAtivos(depois);
      moverResets();
      if (!navegandoPeloHistorico && depois && depois !== antes) {
        try { history.pushState({ mamusAba: depois }, ''); } catch (e) {}
      }
    };
    try {
      var atual = global.MAMUS_STATE && global.MAMUS_STATE.ui && global.MAMUS_STATE.ui.currentTab;
      history.replaceState({ mamusAba: atual || 'inicio' }, '');
    } catch (e) {}
    global.addEventListener('popstate', function (evento) {
      var aba = evento.state && evento.state.mamusAba;
      if (!aba) return;
      navegandoPeloHistorico = true;
      try {
        if (aba === 'rolagens') {
          global.__cronicasPermitirAbaRolagens = { ate: Date.now() + 1500 };
          global.mudarAba('rolagens', { __navegacaoRolagensAutorizada: true, origem: 'historico' });
        } else {
          global.mudarAba(aba);
        }
      } finally {
        navegandoPeloHistorico = false;
      }
    });
  }

  function iniciar() {
    montarSidebar();
    montarBarraMobile();
    montarHubCampanha();
    montarHubPerfil();
    montarChatGaleria();
    ligarHistorico();
    var atual = global.MAMUS_STATE && global.MAMUS_STATE.ui && global.MAMUS_STATE.ui.currentTab;
    atualizarAtivos(atual || 'inicio');
    /* Resets é injetado pelo auth depois do login: recolhe quando aparecer. */
    if (typeof MutationObserver === 'function') {
      var observador = new MutationObserver(function () { moverResets(); });
      var status = document.getElementById('status-usuario');
      if (status) observador.observe(status, { childList: true });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
    else iniciar();
  }

  global.mamusNavIrPrincipal = irPrincipal;
  global.mamusNavAlternarMais = alternarMais;
  global.mamusAbrirChat = function () {
    if (typeof global.fecharMenuMobileMais === 'function') global.fecharMenuMobileMais();
    global.mudarAba('galeria');
    var chat = document.querySelector('#aba-galeria .chat-campanha');
    var btn = document.getElementById('btn-abrir-chat');
    if (chat && chat.hidden && btn) btn.click();
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { PRINCIPAIS, destinoJogar, principalDaAba, alternarMais };
  }
})(typeof window !== 'undefined' ? window : globalThis);
