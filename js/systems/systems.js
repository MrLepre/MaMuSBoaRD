/*
 * MaMuSBoaRD — Systems Module
 * Marco 5: extração do gerenciamento de sistemas do app.js.
 * Não altera o schema do Supabase; usa o cliente central e preserva a API legada.
 */
(function (global) {
  'use strict';

  let cargaEmCurso = null;
  const TIPOS_OFICIAIS = ['legado','elarion','eter_brasas','noctavell','olimpia_pangeia','noites_em_tokyo','sobreviventes_fronteira','world_trigger'];
  const API = {
    load() {
      if (cargaEmCurso) return cargaEmCurso;
      cargaEmCurso = this._load().finally(() => { cargaEmCurso = null; });
      return cargaEmCurso;
    },
    async _load() {
      const sb = global.MAMUS_SUPABASE;
      const lista = document.getElementById('lista-sistemas');
      if (!lista) return [];
      const logado = !!(global.usuarioAtualId || global.MAMUS_STATE?.auth?.user || global.usuarioAutenticado?.());
      if (!logado) {
        lista.innerHTML = '<div class="estado-galeria">Faça login para carregar os sistemas.</div>';
        return [];
      }
      if (!sb) {
        lista.innerHTML = '<div class="estado-galeria">Sem conexão com o banco agora. <button type="button" class="btn-secundario" onclick="carregarSistemas()">Tentar de novo</button></div>';
        return [];
      }
      lista.setAttribute('aria-busy', 'true');
      if (!lista.querySelector('.card-sistema'))
        lista.innerHTML = '<div class="skeleton-sistemas" aria-live="polite" aria-label="Carregando sistemas…"><span></span><span></span><span></span><span></span><span></span><span></span></div>';
      const comTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('tempo esgotado')), ms))]);
      const user = global.MAMUS_STATE?.auth?.user;
      if (user || logado) {
        const ensure = [
          'garantirSistemaElarion',
          'garantirSistemaEterBrasas',
          'garantirSistemaNoctavell',
          'garantirSistemaNoitesEmTokyo',
          'garantirSistemaOlimpia',
          'garantirSistemaSobreviventes'
        ];
        /* Garantias em paralelo com teto: uma lenta nao trava a lista. */
        await Promise.allSettled(ensure
          .filter((nome) => typeof global[nome] === 'function')
          .map((nome) => comTimeout(Promise.resolve().then(() => global[nome]()), 5000)));
      }

      let data, error;
      try {
        ({ data, error } = await comTimeout(sb.from('sistemas')
          .select('id,nome,descricao,configuracao,criado_por,created_at')
          .order('created_at', { ascending: true }), 10000));
      } catch (e) { error = e; }
      lista.removeAttribute('aria-busy');
      if (error) {
        lista.innerHTML = '<div class="estado-galeria">Não foi possível carregar os sistemas agora. <button type="button" class="btn-secundario" onclick="carregarSistemas()">Tentar de novo</button></div>';
        console.error('Erro ao carregar sistemas:', error);
        return [];
      }
      if (!(data || []).length) {
        lista.innerHTML = '<div class="estado-galeria">Nenhum sistema cadastrado ainda. Crie o primeiro acima.</div>';
        return [];
      }
      const visiveis = (data || []).filter((sistema) => podeVerSistema(sistema));
      render(visiveis);
      return visiveis;
    },

    async select(id) {
      const sb = global.MAMUS_SUPABASE;
      if (!sb || !id) return null;
      const { data, error } = await sb.from('sistemas').select('*').eq('id', id).single();
      if (error || !data) {
        global.mostrarPopup?.('Sistema não encontrado.');
        return null;
      }
      if (!podeVerSistema(data)) { global.mostrarPopup?.('Este sistema é privado de outra campanha.'); return null; }
      if (global.MAMUS_STATE?.system) global.MAMUS_STATE.system.current = data;
      return data;
    },

    async edit(id) {
      const sb = global.MAMUS_SUPABASE;
      if (!sb || !id) return;
      const { data, error } = await sb.from('sistemas').select('*').eq('id', id).single();
      if (error || !data) return;

      const userId = global.MAMUS_STATE?.auth?.user?.id || global.usuarioAtualId;
      if (data.criado_por !== userId && !global.ehMestreGlobal?.()) {
        return global.mostrarPopup?.('Você só pode editar sistemas que criou.');
      }

      const idEl = document.getElementById('sistema-editando-id');
      const title = document.getElementById('titulo-editor-sistema');
      const nome = document.getElementById('novo-sistema-nome');
      const descricao = document.getElementById('novo-sistema-descricao');
      const painel = document.getElementById('painel-novo-sistema');
      if (idEl) idEl.value = data.id;
      if (title) title.textContent = 'Editar sistema';
      if (nome) nome.value = data.nome || '';
      if (descricao) descricao.value = data.descricao || '';
      global.iniciarBuilderSistema?.(data.configuracao || {});

      const tema = data.configuracao?.tema || {};
      const primary = document.getElementById('sistema-cor-primaria');
      const fundo = document.getElementById('sistema-cor-fundo');
      const painelCor = document.getElementById('sistema-cor-painel');
      if (primary) primary.value = tema.corPrimaria || 'var(--ds-accent)';
      if (fundo) fundo.value = tema.corFundo || '#080a0f';
      if (painelCor) painelCor.value = tema.corPainel || 'var(--ds-surface)';
      const visibilidade = document.getElementById('sistema-visibilidade');
      if (visibilidade) visibilidade.value = data.configuracao?.visibilidade || 'publico';
      if (painel) painel.style.display = 'block';
      nome?.focus();
    },

    async remove(id) {
      const sb = global.MAMUS_SUPABASE;
      if (!sb || !id) return;
      const { data, error } = await sb.from('sistemas').select('id,nome,criado_por,configuracao').eq('id', id).single();
      if (error || !data) return global.mostrarPopup?.('Sistema não encontrado.');
      const userId = global.MAMUS_STATE?.auth?.user?.id || global.usuarioAtualId;
      if (data.criado_por !== userId && !global.ehMestreGlobal?.())
        return global.mostrarPopup?.('Você só pode apagar sistemas que criou.');
      if (TIPOS_OFICIAIS.includes(data.configuracao?.tipo))
        return global.mostrarPopup?.('Sistema oficial do MaMuSBoaRD não pode ser apagado.');
      let campanhas = 0;
      try {
        const r = await sb.from('campanhas').select('id', { count: 'exact', head: true }).eq('sistema_id', id);
        campanhas = r.count || 0;
      } catch (e) { /* aviso segue sem contagem */ }
      const aviso = campanhas
        ? `\n\n⚠ ${campanhas} campanha(s) usam este sistema e ficarão sem sistema vinculado. Fichas criadas com ele podem perder a referência.`
        : '\n\nFichas criadas com ele podem perder a referência.';
      const digitado = global.prompt?.(`Apagar o sistema "${data.nome}" para sempre?${aviso}\n\nDigite o nome do sistema para confirmar:`);
      if (digitado === null || digitado === undefined) return;
      if (digitado.trim() !== data.nome) return global.mostrarPopup?.('Nome não confere. Exclusão cancelada.');
      const { error: erroDelete } = await sb.from('sistemas').delete().eq('id', id);
      if (erroDelete) return global.mostrarPopup?.('Não foi possível apagar: ' + (erroDelete.message || erroDelete.code || 'erro no banco'));
      global.mostrarPopup?.(`Sistema "${data.nome}" apagado.`);
      API.load();
    },

    async openSheet(id) {
      const data = await this.select(id);
      if (!data) return;

      const modal = document.getElementById('modal-criador-ficha');
      const iframe = document.getElementById('iframe-criador-ficha');
      if (!modal || !iframe) return;

      const tipo = data.configuracao?.tipo;
      const src = {
        legado: 'ficha-editor.html',
        elarion: 'ficha-elarion.html',
        eter_brasas: 'ficha-eter-brasas.html',
        noctavell: 'ficha-noctavell.html',
        olimpia_pangeia: 'ficha-olimpia.html',
        noites_em_tokyo: 'ficha-noites-em-tokyo.html',
        sobreviventes_fronteira: 'ficha-sobreviventes.html'
      }[tipo] || 'ficha-generica.html';

      const url = `${src}?modo=criacao&sistema=${encodeURIComponent(id)}&t=${Date.now()}`;
      if (tipo === 'legado') iframe.src = `${src}?modo=criacao&t=${Date.now()}`;
      else if (typeof global.abrirFichaGenericaNoIframe === 'function') {
        global.abrirFichaGenericaNoIframe(iframe, url, data, null, 'criacao');
      } else {
        iframe.src = url;
      }

      const titulo = document.querySelector('#modal-criador-ficha .modal-ficha-cabecalho h2');
      if (titulo) titulo.textContent = `Ficha — ${data.nome}`;
      modal.style.display = 'flex';
    }
  };

  function podeVerSistema(sistema) {
    const cfg = sistema?.configuracao || {};
    const userId = global.MAMUS_STATE?.auth?.user?.id || global.usuarioAtualId;
    if (!cfg.visibilidade || cfg.visibilidade === 'publico') return true;
    if (sistema.criado_por === userId || global.ehMestreGlobal?.()) return true;
    if (cfg.visibilidade === 'privado_campanha')
      return !!cfg.campanha_id && cfg.campanha_id === global.MAMUS_STATE?.campaign?.current?.id;
    return false;
  }

  function render(sistemas) {
    const lista = document.getElementById('lista-sistemas');
    if (!lista) return;
    lista.innerHTML = '';

    sistemas.forEach((s) => {
      const card = document.createElement('article');
      const cfg = s.configuracao || {};
      card.className = 'card-sistema' + (cfg.tipo === 'legado' ? ' legado' : '');
      const modulos = {
        world_trigger: ['Trion','Squads','Radar','Stealth','Rank Wars'],
        elarion: ['Joias ilimitadas','Luvas','Inspiração','Fadiga',' 2d10'],
        eter_brasas: [' 2d10','Técnica Única','Reinos','Guildas','Bestiário','Calendário'],
        noctavell: ['Dado do Véu','Pactos','Entidades','Sanidade','Nome Verdadeiro'],
        olimpia_pangeia: ['Pangeia','Classes','Passiva + 3 Habilidades + Ultimate','Jóias','XP dobrando'],
        sobreviventes_fronteira: ['Grau de Linhagem','Combate letal','Ciclos temporais','Órbitas','Moldagem de Mana'],
        noites_em_tokyo: ['Ghouls','Kagunes','RC / Kakuja','CCG / Quinques','Fome / Sanidade']
      }[cfg.tipo];
      const resumo = modulos?.join(' · ') || [
        `${(cfg.dados || []).length} dados`,
        `${(cfg.atributos || []).length} atributos`,
        `${(cfg.recursos || []).length} recursos`,
        `${(cfg.pericias || []).length} perícias`
      ].join(' · ');
      const safe = global.escaparHTML || ((v) => String(v ?? ''));
      const userId = global.MAMUS_STATE?.auth?.user?.id || global.usuarioAtualId;
      const podeEditar = s.criado_por === userId || global.ehMestreGlobal?.();
      const podeApagar = podeEditar && !TIPOS_OFICIAIS.includes(cfg.tipo);

      card.innerHTML = `<div class="card-sistema-topo"><div><h3> ${safe(s.nome)}</h3><p>${safe(s.descricao || 'Sem descrição.')}</p><div class="card-sistema-meta">${safe(resumo)}</div></div>${cfg.tipo === 'legado' ? '<span class="badge-legado">LEGADO</span>' : ''}${cfg.visibilidade && cfg.visibilidade !== 'publico' ? '<span class="badge-legado">PRIVADO</span>' : ''}</div><div class="card-sistema-acoes"><button class="btn-sistema-acao" data-sistema-acao="ficha" data-id="${safe(s.id)}"> Abrir Ficha</button>${podeEditar ? `<button class="btn-sistema-acao" data-sistema-acao="editar" data-id="${safe(s.id)}"> Editar</button>` : ''}${podeApagar ? `<button class="btn-sistema-acao btn-sistema-apagar" data-sistema-acao="apagar" data-id="${safe(s.id)}"> Apagar</button>` : ''}</div>`;
      lista.appendChild(card);
    });

    lista.querySelectorAll('[data-sistema-acao]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.id;
        if (button.dataset.sistemaAcao === 'editar') API.edit(id);
        else if (button.dataset.sistemaAcao === 'apagar') API.remove(id);
        else API.openSheet(id);
      });
    });
  }

  global.MAMUS_SYSTEMS = API;
  global.carregarSistemas = API.load;
  global.editarSistema = API.edit;
  global.apagarSistema = API.remove;
  global.abrirFichaDoSistema = API.openSheet;
})(window);
