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
    campanhas: 'campanha',
    notas: 'notas',
    galeria: 'galeria',
    comunidade: 'perfil', 'perfil-publico': 'perfil'
  };

  function destinoJogar(temCampanha) {
    return temCampanha ? 'mapa' : 'inicio';
  }
  function principalDaAba(aba) {
    return Object.prototype.hasOwnProperty.call(ABA_PRINCIPAL, aba) ? ABA_PRINCIPAL[aba] : 'mais';
  }

  var ICONES = {
    jogar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 4v5c0 4.4-3 7.4-7 9-4-1.6-7-4.6-7-9V7l7-4z"/><path d="M9.5 9.5l5 2.5-5 2.5z"/></svg>',
    campanha: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V8l3-2V4h3v2h2V4h3v2l3 2v13"/><path d="M3 21h18M10 21v-5a2 2 0 0 1 4 0v5"/></svg>',
    notas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h6M9 16h6"/></svg>',
    galeria: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4 4 3 3-2 4 3"/></svg>',
    perfil: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1.4-3.4 4.2-5 7.5-5s6.1 1.6 7.5 5"/></svg>',
    mais: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>'
  };


  /* Icones SVG do Mais: emoji nao e icone de navegacao. */
  var ICONES_SEC = {
    inicio:'<path d="M4 11l8-7 8 7v9H4z"/>',
    ficha:'<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1.4-3.4 4.2-5 7.5-5s6.1 1.6 7.5 5"/>',
    grupo:'<circle cx="9" cy="9" r="3.2"/><path d="M3 20c1-3 3.2-4.4 6-4.4s5 1.4 6 4.4M16 6.5a3.2 3.2 0 0 1 0 5.6M18.5 15.9c1.2.7 2 2 2.5 4.1"/>',
    mapa:'<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
    rolagens:'<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.3"/><circle cx="15" cy="15" r="1.3"/><circle cx="15" cy="9" r="1.3"/><circle cx="9" cy="15" r="1.3"/>',
    bestiario:'<path d="M5 4h13v16H5zM5 4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2M9 9h6M9 13h4"/>',
    guias:'<path d="M12 6c-2-1.6-4.5-2-8-2v14c3.5 0 6 .4 8 2 2-1.6 4.5-2 8-2V4c-3.5 0-6 .4-8 2zM12 6v14"/>',
    noctavell:'<path d="M19 14A8 8 0 1 1 10 5a6.5 6.5 0 0 0 9 9z"/>',
    economia:'<circle cx="12" cy="12" r="8"/><path d="M12 7v10M15 9.2c-.7-1-1.8-1.4-3-1.4-1.7 0-3 .9-3 2.2 0 3 6 1.6 6 4 0 1.3-1.3 2.2-3 2.2-1.2 0-2.3-.5-3-1.5"/>',
    jornais:'<path d="M4 5h13v14H6a2 2 0 0 1-2-2V5zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 13h7"/>',
    calendario:'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
    comunidade:'<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.3 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.3-3.8-8.5S9.4 5.9 12 3.5z"/>',
    campanhas:'<path d="M5 21V8l3-2V4h3v2h2V4h3v2l3 2v13M3 21h18M10 21v-5a2 2 0 0 1 4 0v5"/>',
    sessoes:'<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 6l2.5-3h13L21 6M8 3l2 3M14 3l2 3"/>',
    diario:'<path d="M6 3h13v18H6zM6 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2M10 8h6M10 12h6"/>',
    galeria:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4 4 3 3-2 4 3"/>',
    notas:'<path d="M6 3h9l4 4v14H6zM15 3v4h4M9 12h6M9 16h6"/>',
    sistemas:'<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>'
  };
  function svgSec(aba) {
    var d = ICONES_SEC[aba] || '<path d="M12 4l7 8-7 8-7-8z"/>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  }
  /* Troca o emoji dos botoes antigos do Mais por SVG, sem tocar
     id/onclick/regra de visibilidade de nenhum deles. */
  function trocarEmojisDoMais(nav) {
    nav.querySelectorAll('.nav-grupo button').forEach(function (btn) {
      var onclick = btn.getAttribute('onclick') || '';
      var m = onclick.match(/mudarAba\('([a-z]+)'/);
      var icone = btn.querySelector(':scope > span:first-child');
      if (!icone || icone.querySelector('svg')) return;
      icone.classList.add('nav-icone');
      icone.innerHTML = svgSec(m ? m[1] : '');
      var rotulo = (btn.textContent || '').trim();
      if (rotulo) { btn.dataset.rotulo = rotulo; btn.setAttribute('aria-label', rotulo); }
    });
  }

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
      /* Um ativo so: na Central quem reflete a tela e o logo;
         Jogar fica neutro (Central nao e a tela Jogar/mapa). */
      var naCentral = aba === 'inicio';
      btn.classList.toggle('ativo', ativo && !naCentral);
      btn.classList.remove('atual');
      if (ativo && !naCentral) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
    });
    document.querySelectorAll('.abas-navegacao .nav-grupo button, .mobile-nav-item[data-mobile-aba]').forEach(function(b){ b.classList.remove('ativo'); });
    document.querySelectorAll('#nav-mais button').forEach(function(b){
      b.classList.remove('ativo');
      var onclick=b.getAttribute('onclick')||'';
      var m=onclick.match(/mudarAba\('([a-z]+)'/);
      var atual=!!(m&&m[1]===aba);
      b.classList.toggle('atual', atual);
      if(atual) b.setAttribute('aria-current','page'); else if(b.getAttribute('aria-current')==='page') b.removeAttribute('aria-current');
    });
    var logo = document.querySelector('.logo-mamusboard');
    if (logo) {
      logo.classList.toggle('atual', aba === 'inicio');
      if (aba === 'inicio') logo.setAttribute('aria-current', 'page');
      else logo.removeAttribute('aria-current');
    }
    var mais = document.getElementById('btn-nav-mais');
    var caixaMais = document.getElementById('nav-mais');
    if (caixaMais) alternarMais(false); /* selecionar subitem fecha flyout e scrim, mesmo se dessincronizados */
    /* Mais aberto não é uma segunda tela ativa: só aria-expanded. */
    if (mais) { mais.classList.remove('ativo'); mais.classList.toggle('atual', principal === 'mais' && aba !== 'inicio'); }
  }

  function alternarMais(abrir) {
    var caixa = document.getElementById('nav-mais');
    var btn = document.getElementById('btn-nav-mais');
    if (!caixa || !btn) return;
    var aberto = typeof abrir === 'boolean' ? abrir : caixa.hidden;
    caixa.hidden = !aberto;
    var scrim = document.getElementById('nav-mais-scrim');
    if (scrim) scrim.hidden = !aberto;
    btn.classList && btn.classList.toggle('aberto', aberto);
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
      return '<button type="button" class="nav-item-principal" data-nav-principal="' + item.id + '" data-rotulo="' + item.nome + '" data-tooltip="' + item.nome + '" aria-label="' + item.nome + '">' +
        '<span class="nav-icone">' + ICONES[item.id] + '</span><span>' + item.nome + '</span></button>';
    }).join('') +
      '<button type="button" id="btn-nav-mais" class="nav-item-principal nav-item-mais" data-rotulo="Mais" data-tooltip="Mais" aria-label="Mais" aria-expanded="false" aria-controls="nav-mais">' +
      '<span class="nav-icone">' + ICONES.mais + '</span><span>Mais</span></button>';
    nav.insertBefore(principal, nav.firstChild);

    /* Grupos antigos vão para dentro do Mais, sem mudar ids/onclick. */
    var mais = document.createElement('div');
    mais.id = 'nav-mais';
    mais.hidden = true;
    nav.querySelectorAll(':scope > .nav-grupo').forEach(function (grupo) { mais.appendChild(grupo); });
    /* Cabecalho do flyout: titulo + fechar explicito (design-v19). */
    var cabecalho = document.createElement('div');
    cabecalho.className = 'nav-mais-cabecalho';
    cabecalho.innerHTML = '<strong>Mais</strong>' +
      '<button type="button" class="nav-mais-fechar" aria-label="Fechar menu Mais">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
    mais.insertBefore(cabecalho, mais.firstChild);
    var avisoMais = document.createElement('p');
    avisoMais.className = 'nav-mais-aviso';
    avisoMais.textContent = 'Sem campanha ativa: Fichas, Diário e os módulos da mesa liberam ao entrar numa campanha.';
    cabecalho.after(avisoMais);
    cabecalho.querySelector('.nav-mais-fechar').addEventListener('click', function () {
      alternarMais(false);
      var b = document.getElementById('btn-nav-mais'); if (b) b.focus();
    });
    /* Scrim: escurece o conteudo e fecha no clique, sem cobrir a sidebar. */
    var scrim = document.createElement('div');
    scrim.id = 'nav-mais-scrim';
    scrim.hidden = true;
    scrim.addEventListener('click', function () { alternarMais(false); });
    document.body.appendChild(scrim);
    document.body.appendChild(mais); /* flyout fora da sidebar: overflow dela prendia os subitens */
    trocarEmojisDoMais(mais); /* grupos ja sairam da nav: buscar neles, nao na sidebar */

    principal.querySelectorAll('[data-nav-principal]').forEach(function (btn) {
      btn.addEventListener('click', function () { irPrincipal(btn.dataset.navPrincipal); });
    });
    var btnMais = document.getElementById('btn-nav-mais');
    btnMais.addEventListener('click', function (e) { e.stopPropagation(); alternarMais(); var c=document.getElementById('nav-mais'); if(c&&!c.hidden)c.scrollTop=0; });
    document.addEventListener('click', function(e){ var c=document.getElementById('nav-mais'); if(c&&!c.hidden&&!c.contains(e.target)) alternarMais(false); });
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
    }).join('') +
      /* Mais na barra inferior (design-v35): sem ele Sistemas/Fichas/
         Diario e demais secundarios nao existiam no celular. Abre a
         folha #mobile-more-menu que ja existia. */
      '<button type="button" id="btn-mobile-mais" class="mobile-nav-item" data-nav-principal="mais" aria-label="Mais módulos" aria-expanded="false" aria-controls="mobile-more-menu">' +
      '<span class="nav-icone">' + ICONES.mais + '</span><small>Mais</small></button>';
    barra.querySelectorAll('[data-nav-principal]').forEach(function (btn) {
      btn.addEventListener('click', function (evento) {
        if (btn.dataset.navPrincipal === 'mais') {
          if (typeof global.alternarMenuMobileMais === 'function') global.alternarMenuMobileMais(evento);
          return;
        }
        if (typeof global.fecharMenuMobileMais === 'function') global.fecharMenuMobileMais();
        irPrincipal(btn.dataset.navPrincipal);
      });
    });
    /* Esc fecha a folha do Mais e devolve o foco ao botao. */
    if (!global.__mamusMobileMaisEsc) {
      global.__mamusMobileMaisEsc = true;
      document.addEventListener('keydown', function (evento) {
        if (evento.key !== 'Escape') return;
        var menu = document.getElementById('mobile-more-menu');
        if (menu && menu.classList.contains('aberto')) {
          if (typeof global.fecharMenuMobileMais === 'function') global.fecharMenuMobileMais();
          var b = document.getElementById('btn-mobile-mais'); if (b) b.focus();
        }
      });
    }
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
      '<button type="button" class="btn-secundario nav-hub-btn" data-hub="membros" data-requer-campanha>Membros e fichas</button>' +
      '<button type="button" class="btn-secundario nav-hub-btn" data-hub="convite" data-requer-campanha>Copiar link de convite</button>' +
      '<button type="button" class="btn-secundario nav-hub-btn" data-hub="site" data-requer-campanha>Jogar no site</button>' +
      '<button type="button" class="btn-secundario nav-hub-btn" data-hub="tabletop" data-requer-mestre-campanha>Conectar Tabletop</button>' +
      '<button type="button" class="btn-secundario nav-hub-btn" data-hub="sessoes" data-requer-mestre-campanha>Sessões</button>' +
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
        else if (acao === 'sair') { if (typeof global.desselecionarCampanha === 'function') global.desselecionarCampanha(); }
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
      '<p class="nav-hub-nota">Resets de senha: pedidos de jogadores aguardando sua aprovação (só master global).</p><div class="nav-hub-acoes">' +
      '<span id="perfil-resets-slot"></span>' +
      '</div>';
    var cabecalho = painel.querySelector('.comunidade-cabecalho');
    if (cabecalho && cabecalho.nextSibling) painel.insertBefore(hub, cabecalho.nextSibling);
    else painel.insertBefore(hub, painel.firstChild);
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
    btn.setAttribute('data-requer-campanha','');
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
    if (typeof global.aplicarEstadoCampanhaUI === 'function') global.aplicarEstadoCampanhaUI();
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

  global.mamusNavAtualizarAtivos = atualizarAtivos;
  global.mamusNavIrPrincipal = irPrincipal;
  global.mamusNavAlternarMais = alternarMais;
  global.mamusNavSvgSec = svgSec;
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
