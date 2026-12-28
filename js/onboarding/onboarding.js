// MaMuSBoaRD — onboarding simples (produto para leigo).
// Uma ação principal por estado. Convite usa a regra atual: membro entra,
// quem não é membro pede entrada e o mestre aprova. Sem SQL novo.
(function (global) {
  'use strict';

  var UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  function parseConvite(texto) {
    var m = String(texto || '').match(UUID_RE);
    return m ? m[0].toLowerCase() : null;
  }

  function linkConvite(origem, caminho, campanhaId) {
    return String(origem || '') + String(caminho || '/') + '?convite=' + campanhaId;
  }

  // Estado puro, testável: decide a tela inicial sem tocar no DOM.
  function estadoOnboarding(d) {
    d = d || {};
    if (!d.logado) return { tipo: d.convite ? 'anon-convite' : 'anon' };
    if (d.campanhasCarregadas === false && !d.campanhaAtual) return { tipo: 'carregando' };
    if (d.campanhaAtual) return { tipo: d.mestre ? 'mestre' : 'player' };
    if (d.pedidoPendente) return { tipo: 'aguardando', campanha: d.pedidoPendente };
    if ((d.quantidadeAcessiveis||0) > 1) return { tipo: 'escolher' };
    if (d.temCampanhaMembro) return { tipo: 'continuar' };
    return { tipo: 'sem-campanha' };
  }

  // Tabletop é opcional: o passo fecha jogando no site OU com Tabletop conectado.
  function escolhaFeita(modo, mesaConectada) {
    return modo === 'site' || !!mesaConectada;
  }

  var api = { parseConvite: parseConvite, linkConvite: linkConvite, estadoOnboarding: estadoOnboarding, escolhaFeita: escolhaFeita };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  global.MAMUS_ONBOARDING = api;

  var conviteErro = '';
  var conviteProcessado = false;
  var ultimaAssinatura = '';

  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function conviteGuardado() {
    try { return sessionStorage.getItem('mamus_convite') || ''; } catch (e) { return ''; }
  }
  function guardarConvite(id) {
    try {
      if (id) sessionStorage.setItem('mamus_convite', id);
      else sessionStorage.removeItem('mamus_convite');
    } catch (e) {}
  }

  function capturarConviteDaUrl() {
    var id = parseConvite(global.location.search) || parseConvite(global.location.hash);
    if (id) guardarConvite(id);
    return conviteGuardado();
  }

  function limparConviteDaUrl() {
    try {
      var url = new URL(global.location.href);
      if (url.searchParams.has('convite')) {
        url.searchParams.delete('convite');
        global.history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
    } catch (e) {}
  }

  function dados() {
    var st = global.MAMUS_STATE || {};
    var campanhas = (st.campaign && st.campaign.available) || [];
    var atual = (st.campaign && st.campaign.current) || null;
    var pedidos = Array.isArray(global.pedidosCampanhaUsuario) ? global.pedidosCampanhaUsuario : [];
    var pendente = pedidos.find(function (p) { return p.status === 'pendente'; });
    var membroIds = global.campanhasMembroIds instanceof Set ? global.campanhasMembroIds : new Set();
    var uid = global.usuarioAtualId || null;
    var acessiveis = campanhas.filter(function (c) {
      return membroIds.has(c.id) || c.mestre_id === uid || (global.ehMestreGlobal && global.ehMestreGlobal());
    });
    var salva = null;
    try { salva = localStorage.getItem('cronicas_camelot_campanha'); } catch (e) {}
    var membro = acessiveis.find(function (c) { return c.id === salva; }) ||
      (acessiveis.length === 1 ? acessiveis[0] : null);
    return {
      logado: !!uid,
      uid: uid,
      campanhas: campanhas,
      atual: atual,
      pedidos: pedidos,
      pendente: pendente ? (campanhas.find(function (c) { return c.id === pendente.campanha_id; }) || { id: pendente.campanha_id, nome: 'sua campanha' }) : null,
      membro: membro,
      acessiveis: acessiveis,
      mestre: !!(atual && global.ehMestreDaCampanhaAtual && global.ehMestreDaCampanhaAtual()),
      convite: conviteGuardado(),
      campanhasCarregadas: Array.isArray(global.pedidosCampanhaUsuario)
    };
  }

  // Estado honesto sem oscilar: sinal recente (grace de 45s, acima da
  // cadencia de publicacao do Lua) conta como conectado; se ja conectou
  // nesta sessao e o sinal envelheceu, o passo nao volta a "aguardando"
  // a cada polling — mostra que conectou antes e pede conferencia.
  function statusMesa(campanhaId) {
    var info = global.__mamusMesaInfo || null;
    var idade = info && info.ultimoSinal ? Date.now() - info.ultimoSinal : null;
    var chave = campanhaId ? 'mamus_tabletop_ok_' + campanhaId : '';
    if (idade != null && idade < 45000) {
      if (chave) { try { sessionStorage.setItem(chave, '1'); } catch (e) {} }
      return { ok: true, texto: 'Mesa ao vivo conectada' };
    }
    var jaConectou = false;
    if (chave) { try { jaConectou = sessionStorage.getItem(chave) === '1'; } catch (e) {} }
    if (jaConectou) return { ok: true, antes: true, texto: 'Tabletop conectou nesta sessão, sem sinal recente' };
    var el = document.getElementById('tts-status');
    var texto = el ? el.textContent : '';
    if (/Ao vivo/i.test(texto)) return { ok: true, texto: 'Mesa ao vivo conectada' };
    if (/Desconectado/i.test(texto)) return { ok: false, texto: 'Tabletop desconectado' };
    return { ok: false, texto: 'Tabletop ainda não conectado' };
  }
  // Convite: so conta copia registrada com data/hora. Registro antigo
  // sem data ('1') nao prova copia nenhuma e e ignorado.
  function conviteCopiadoEm(campanhaId) {
    try {
      var bruto = localStorage.getItem('mamus_convidou_' + campanhaId) || '';
      var quando = Number(bruto);
      return Number.isFinite(quando) && quando > 0 ? quando : 0;
    } catch (e) { return 0; }
  }

  function hero() {
    var el = document.getElementById('onboarding-inicio');
    if (!el) {
      var inicio = document.getElementById('aba-inicio');
      if (!inicio) return null;
      el = document.createElement('section');
      el.id = 'onboarding-inicio';
      el.className = 'onboarding-inicio';
      inicio.insertBefore(el, inicio.firstChild);
    }
    return el;
  }

  function esconderAvancado(esconder) {
    ['vitrine', 'primeiros-passos', 'agenda-card'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.display = esconder ? 'none' : '';
    });
    var inicio = document.getElementById('aba-inicio');
    if (inicio) inicio.classList.toggle('onboarding-foco', !!esconder);
  }

  function botoesAuth() {
    return '<p class="onboarding-nota">Use o formulário de entrada no topo desta página.</p>';
  }

  function campoConvite() {
    return '<form class="onboarding-convite" onsubmit="return mamusOnboardingConviteManual(event)">' +
      '<label for="onboarding-convite-input">Recebeu um convite? Cole o link aqui</label>' +
      '<div class="onboarding-convite-linha">' +
      '<input id="onboarding-convite-input" type="text" inputmode="url" autocomplete="off" placeholder="Cole o link do convite">' +
      '<button type="submit" class="btn-secundario onboarding-btn">Entrar</button></div>' +
      (conviteErro ? '<p class="onboarding-erro" role="alert">' + esc(conviteErro) + '</p>' : '') +
      '</form>';
  }

  function modoJogo(campanhaId) {
    try { return localStorage.getItem('mamus_modo_jogo_' + campanhaId) || ''; } catch (e) { return ''; }
  }
  function guardarModoJogo(campanhaId, modo) {
    try { localStorage.setItem('mamus_modo_jogo_' + campanhaId, modo); } catch (e) {}
  }

  function checklistMestre(d) {
    var mesa = statusMesa(d.atual.id);
    var modo = modoJogo(d.atual.id);
    var convidouEm = conviteCopiadoEm(d.atual.id);
    var convidou = convidouEm > 0;
    function passo(ok, titulo, acao) {
      return '<li class="' + (ok ? 'feito' : 'pendente') + '"><span aria-hidden="true">' + (ok ? '✓' : '○') + '</span>' +
        '<div><strong>' + titulo + '</strong>' + (acao || '') + '</div></li>';
    }
    var escolha;
    if (mesa.ok && mesa.antes) {
      escolha = passo(true, 'Tabletop já conectou nesta sessão',
        '<span>Sem sinal recente. Se o Tabletop continua aberto, ele volta sozinho; se fechou, reconecte.</span>' +
        '<button type="button" class="btn-secundario onboarding-btn" onclick="mamusOnboardingConectar()">Reconectar Tabletop</button>');
    } else if (mesa.ok) {
      escolha = passo(true, 'Tabletop conectado');
    } else if (modo === 'site') {
      escolha = passo(true, 'Jogando no site',
        '<span>Mapa e tokens direto aqui, sem Tabletop.</span>' +
        '<button type="button" class="btn-secundario onboarding-btn" onclick="mamusOnboardingConectar()">Usar Tabletop mesmo assim</button>');
    } else if (modo === 'tabletop') {
      escolha = passo(false, 'Conectar o Tabletop',
        '<button type="button" class="btn-ficha-principal onboarding-btn" onclick="mamusOnboardingConectar()">Conectar Tabletop</button>' +
        '<button type="button" class="btn-secundario onboarding-btn" onclick="mamusOnboardingJogarNoSite()">Jogar no site mesmo assim</button>');
    } else {
      escolha = passo(false, 'Escolher como jogar',
        '<span>Tabletop é opcional. A mesa funciona inteira no site.</span>' +
        '<button type="button" class="btn-ficha-principal onboarding-btn" onclick="mamusOnboardingJogarNoSite()">Jogar no site</button>' +
        '<button type="button" class="btn-secundario onboarding-btn" onclick="mamusOnboardingConectar()">Conectar Tabletop</button>');
    }
    return '<ol class="onboarding-checklist">' +
      passo(true, 'Campanha criada') +
      escolha +
      passo(convidou, convidou
          ? 'Link de convite copiado em ' + new Date(convidouEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
          : 'Convidar os jogadores',
        '<button type="button" class="btn-secundario onboarding-btn" onclick="mamusOnboardingCopiarConvite(this)">' +
        (convidou ? 'Copiar link de novo' : 'Copiar link de convite') + '</button>') +
      '</ol>';
  }

  function renderizar() {
    var el = hero();
    if (!el) return;
    var d = dados();
    var estado = estadoOnboarding({
      logado: d.logado,
      convite: d.convite,
      campanhaAtual: d.atual,
      mestre: d.mestre,
      pedidoPendente: d.pendente,
      temCampanhaMembro: !!d.membro,
      quantidadeAcessiveis: d.acessiveis ? d.acessiveis.length : 0,
      campanhasCarregadas: d.campanhasCarregadas
    });
    var assinatura = [estado.tipo, d.logado, d.mestre, d.atual && d.atual.nome, d.campanhasCarregadas,
      d.acessiveis ? d.acessiveis.map(function(c){return c.id;}).join(',') : '',
      d.membro && d.membro.id, d.atual && d.atual.id, d.pendente && d.pendente.id,
      statusMesa(d.atual && d.atual.id).texto, d.atual ? modoJogo(d.atual.id) : '', d.atual ? conviteCopiadoEm(d.atual.id) : '', conviteErro].join('|');
    if (assinatura === ultimaAssinatura) return;
    ultimaAssinatura = assinatura;

    esconderAvancado(estado.tipo !== 'player' && estado.tipo !== 'mestre');
    var inicioEl = document.getElementById('aba-inicio');
    if (inicioEl) inicioEl.classList.toggle('com-campanha-ativa', estado.tipo === 'player' || estado.tipo === 'mestre');

    var html = '';
    if (estado.tipo === 'carregando') {
      html = '<div class="skeleton-lista" aria-busy="true" aria-label="Carregando suas campanhas"><span></span><span></span><span></span></div>';
    } else if (estado.tipo === 'anon' || estado.tipo === 'anon-convite') {
      html = '<p class="onboarding-eyebrow">RPG de mesa online</p>' +
        '<h2>' + (estado.tipo === 'anon-convite'
          ? 'Você foi convidado para uma mesa.'
          : 'Jogue RPG pelo celular. Tabletop se quiser.') + '</h2>' +
        '<p class="onboarding-frase">' + (estado.tipo === 'anon-convite'
          ? 'Crie sua conta ou entre. A gente te leva direto para a campanha do convite.'
          : 'Mapa e tokens direto no site, sem instalar nada. Se o mestre usa Tabletop Simulator, conecta e todo mundo acompanha pelo celular.') + '</p>' +
        botoesAuth() +
        '<p class="onboarding-nota">Conta nova pede e-mail real. Conta antiga entra pelo nick.</p>';
    } else if (estado.tipo === 'sem-campanha') {
      html = '<h2>Por onde você quer começar?</h2>' +
        '<p class="onboarding-frase">Crie sua mesa ou entre na campanha do seu mestre.</p>' +
        '<div class="onboarding-acoes">' +
        '<button type="button" class="btn-ficha-principal onboarding-btn" onclick="mamusOnboardingCriarCampanha()">Criar campanha</button></div>' +
        campoConvite();
    } else if (estado.tipo === 'aguardando') {
      html = '<h2>Pedido enviado.</h2>' +
        '<p class="onboarding-frase">Você pediu para entrar em <strong>' + esc(estado.campanha.nome || 'campanha') +
        '</strong>. Assim que o mestre aprovar, o mapa abre aqui. Pode fechar e voltar depois.</p>' +
        '<div class="onboarding-acoes"><button type="button" class="btn-secundario onboarding-btn" onclick="location.reload()">Ver se já aprovaram</button></div>';
    } else if (estado.tipo === 'escolher') {
      html = '<h2>Escolher campanha</h2>' +
        '<p class="onboarding-frase">Você participa de mais de uma campanha. Escolha qual mesa abrir agora.</p>' +
        '<div class="onboarding-acoes"><button type="button" class="btn-ficha-principal onboarding-btn" onclick="mudarAba(\'campanhas\')">Ver minhas campanhas</button></div>' +
        campoConvite();
    } else if (estado.tipo === 'continuar') {
      html = '<h2>Continuar jogando</h2>' +
        '<p class="onboarding-frase">Sua campanha: <strong>' + esc(d.membro.nome) + '</strong></p>' +
        '<div class="onboarding-acoes"><button type="button" class="btn-ficha-principal onboarding-btn" onclick="mamusOnboardingContinuar()">Abrir o mapa</button></div>' +
        campoConvite();
    } else if (estado.tipo === 'player') {
      html = '<h2>' + esc(d.atual.nome) + '</h2>' +
        '<p class="onboarding-frase">Arraste seu token, pingue onde importa.</p>' +
        '<div class="onboarding-acoes"><button type="button" class="btn-ficha-principal onboarding-btn" onclick="mamusOnboardingContinuar()">Continuar jogando</button></div>';
    } else if (estado.tipo === 'mestre') {
      html = '<h2>' + esc(d.atual.nome) + '</h2>' +
        '<p class="onboarding-frase">Sua mesa já funciona no site. Tabletop só se você quiser.</p>' +
        checklistMestre(d) +
        '<div class="onboarding-acoes"><button type="button" class="btn-ficha-principal onboarding-btn" onclick="mamusOnboardingContinuar()">Abrir o mapa</button></div>';
    }
    el.innerHTML = html;
  }

  function dicaPrimeiroMapa() {
    try {
      if (localStorage.getItem('mamus_dica_mapa_v1') === '1') return;
    } catch (e) {}
    var mapa = document.getElementById('aba-mapa');
    if (!mapa || document.getElementById('onboarding-dica')) return;
    var dica = document.createElement('div');
    dica.id = 'onboarding-dica';
    dica.className = 'onboarding-dica';
    dica.innerHTML = '<p><strong>Primeira vez aqui:</strong> arraste um token para mover, use Ping para apontar um lugar e Régua para medir.</p>' +
      '<button type="button" class="btn-ficha-principal onboarding-btn" onclick="mamusOnboardingFecharDica()">Entendi</button>';
    mapa.insertBefore(dica, mapa.firstChild);
  }

  global.mamusOnboardingFecharDica = function () {
    try { localStorage.setItem('mamus_dica_mapa_v1', '1'); } catch (e) {}
    document.getElementById('onboarding-dica')?.remove();
  };

  global.mamusOnboardingEntrar = function (modo) {
    if (global.mamusAuthModo) global.mamusAuthModo(modo);
    var form = document.getElementById('form-login');
    if (form) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    var campo = document.getElementById('auth-nick');
    if (campo) setTimeout(function () { campo.focus(); }, 350);
  };

  global.mamusOnboardingCriarCampanha = function () {
    if (global.mudarAba) global.mudarAba('campanhas');
    setTimeout(function () { if (global.abrirNovaCampanha) global.abrirNovaCampanha(); }, 150);
  };

  global.mamusOnboardingContinuar = async function () {
    var d = dados();
    if (!d.atual && d.membro && global.selecionarCampanha) {
      await global.selecionarCampanha(d.membro.id, false);
    }
    if (global.mudarAba) global.mudarAba('mapa');
    setTimeout(dicaPrimeiroMapa, 250);
  };

  global.mamusOnboardingJogarNoSite = function () {
    var d = dados();
    if (d.atual) guardarModoJogo(d.atual.id, 'site');
    ultimaAssinatura = '';
    renderizar();
    if (global.mudarAba) global.mudarAba('mapa');
    setTimeout(dicaPrimeiroMapa, 250);
  };

  global.mamusOnboardingConectar = function () {
    var d = dados();
    if (d.atual) guardarModoJogo(d.atual.id, 'tabletop');
    ultimaAssinatura = '';
    if (global.mudarAba) global.mudarAba('mapa');
    setTimeout(function () {
      var passos = document.getElementById('tts-conectar-passos');
      if (passos && passos.hidden && global.abrirConectarTabletop) global.abrirConectarTabletop();
      var painel = document.getElementById('tts-painel-mestre');
      if (painel) painel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 300);
  };

  global.mamusOnboardingCopiarConvite = async function (botao) {
    var d = dados();
    if (!d.atual) return;
    var link = linkConvite(global.location.origin, global.location.pathname, d.atual.id);
    try {
      await navigator.clipboard.writeText(link);
      if (botao) botao.textContent = 'Link copiado';
      try { localStorage.setItem('mamus_convidou_' + d.atual.id, String(Date.now())); } catch (e) {}
      ultimaAssinatura = '';
      setTimeout(renderizar, 600);
    } catch (e) {
      if (global.mostrarPopup) global.mostrarPopup('Copie o convite: ' + link);
    }
  };

  global.mamusOnboardingConviteManual = function (evento) {
    evento.preventDefault();
    var input = document.getElementById('onboarding-convite-input');
    var id = parseConvite(input && input.value);
    if (!id) {
      conviteErro = 'Esse link não parece um convite. Confira se copiou o link inteiro.';
      ultimaAssinatura = '';
      renderizar();
      return false;
    }
    conviteErro = '';
    guardarConvite(id);
    conviteProcessado = false;
    processarConvite();
    return false;
  };

  async function processarConvite() {
    if (conviteProcessado) return;
    var id = conviteGuardado();
    if (!id) return;
    var d = dados();
    if (!d.logado || !d.campanhasCarregadas) return; // espera login + lista
    conviteProcessado = true;
    var campanha = d.campanhas.find(function (c) { return c.id === id; });
    guardarConvite('');
    limparConviteDaUrl();
    if (!campanha) {
      conviteErro = 'Convite inválido ou campanha não existe mais. Peça um link novo ao mestre.';
      ultimaAssinatura = '';
      renderizar();
      return;
    }
    var membro = d.membro && d.membro.id === id;
    if (!membro && global.usuarioEhMembroDaCampanha) {
      membro = await global.usuarioEhMembroDaCampanha(id);
    }
    if (membro) {
      if (global.selecionarCampanha) await global.selecionarCampanha(id, false);
      if (global.mudarAba) global.mudarAba('mapa');
      setTimeout(dicaPrimeiroMapa, 250);
    } else if (global.solicitarEntradaCampanha) {
      await global.solicitarEntradaCampanha(id);
      if (global.mudarAba) global.mudarAba('inicio');
    }
    ultimaAssinatura = '';
    renderizar();
  }

  function iniciar() {
    capturarConviteDaUrl();
    renderizar();
    processarConvite();
    setInterval(function () { renderizar(); processarConvite(); }, 900);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar, { once: true });
  } else {
    iniciar();
  }
})(typeof window !== 'undefined' ? window : globalThis);
