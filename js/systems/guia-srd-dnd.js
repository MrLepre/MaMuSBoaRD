/* MaMuSBoaRD — Guia SRD 5.1 (D&D 5e) em português brasileiro na aba Guia.
 * Tradução/adaptação própria do System Reference Document 5.1, licenciado
 * CC-BY-4.0 (atribuição e alteração indicadas no rodapé do leitor).
 * Capítulos JSON lazy; busca aceita português e alias comum em inglês. */
(function (global) {
  'use strict';
  const BASE = 'guias/srd-dnd5e/';
  let indice = null;
  const cacheCapitulos = new Map();
  let capituloAtual = null;

  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const semAcento = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ALIAS_BUSCA = {
    fireball: 'bola de fogo', grappled: 'agarrado', grapple: 'agarrar',
    blinded: 'cego', charmed: 'enfeiticado', deafened: 'surdo', frightened: 'amedrontado',
    incapacitated: 'incapacitado', invisible: 'invisivel', paralyzed: 'paralisado',
    petrified: 'petrificado', poisoned: 'envenenado', prone: 'caido', restrained: 'restrito',
    stunned: 'atordoado', unconscious: 'inconsciente', exhaustion: 'exaustao',
    'long rest': 'descanso longo', 'short rest': 'descanso curto', initiative: 'iniciativa',
    'armor class': 'classe de armadura', 'hit points': 'pontos de vida',
    'saving throw': 'teste de resistencia', 'ability check': 'teste de atributo',
    'spell slot': 'espaco de magia', cantrip: 'truque', advantage: 'vantagem',
    disadvantage: 'desvantagem', barbarian: 'barbaro', bard: 'bardo', cleric: 'clerigo',
    druid: 'druida', fighter: 'guerreiro', monk: 'monge', paladin: 'paladino',
    ranger: 'patrulheiro', rogue: 'ladino', sorcerer: 'feiticeiro', warlock: 'bruxo',
    wizard: 'mago', dwarf: 'anao', elf: 'elfo', human: 'humano', dragonborn: 'draconato',
    gnome: 'gnomo', 'half-elf': 'meio-elfo', 'half-orc': 'meio-orc'
  };
  function resolverBusca(termo) {
    const t = semAcento(String(termo || '').trim());
    return ALIAS_BUSCA[t] || t;
  }

  function sistemaEhDnd(sistema) {
    const cfg = sistema?.configuracao || {};
    const imp = cfg.importacao || cfg.especial?.importacao || {};
    if (imp.modelo === 'dnd5e') return true;
    if (/modelo padr[aã]o dnd5e/i.test(String(imp.fonte || ''))) return true;
    return /d\s*&\s*d|\bdnd\b|dungeons\s*(and|&)\s*dragons/i.test(String(sistema?.nome || ''));
  }

  async function carregarIndice() {
    if (indice) return indice;
    const r = await fetch(BASE + 'indice.json');
    if (!r.ok) throw new Error('Não consegui carregar o índice do guia SRD.');
    indice = await r.json();
    return indice;
  }
  async function carregarCapitulo(id) {
    if (cacheCapitulos.has(id)) return cacheCapitulos.get(id);
    const meta = indice.capitulos.find((c) => c.id === id);
    const r = await fetch(meta.arquivo);
    if (!r.ok) throw new Error('Não consegui carregar o capítulo ' + meta.titulo + '.');
    const dados = await r.json();
    cacheCapitulos.set(id, dados);
    return dados;
  }

  function ehTitulo(bloco) {
    return bloco.length <= 70 && !/[.!?;:]$/.test(bloco) && !/^\d/.test(bloco);
  }
  function renderBlocos(blocos, termo) {
    const alvo = termo ? semAcento(termo) : '';
    return blocos.map((b) => {
      let html = esc(b);
      if (alvo) {
        const pos = semAcento(b).indexOf(alvo);
        if (pos >= 0) html = esc(b.slice(0, pos)) + '<mark>' + esc(b.slice(pos, pos + termo.length)) + '</mark>' + esc(b.slice(pos + termo.length));
      }
      return ehTitulo(b) ? `<h4 class="srd-titulo">${html}</h4>` : `<p>${html}</p>`;
    }).join('');
  }

  async function mostrarCapitulo(id, termo) {
    const corpo = document.getElementById('srd-corpo');
    const titulo = document.getElementById('srd-capitulo-titulo');
    if (!corpo) return;
    corpo.innerHTML = '<p class="estado-galeria">Carregando capítulo…</p>';
    try {
      const dados = await carregarCapitulo(id);
      capituloAtual = id;
      if (titulo) titulo.textContent = dados.titulo + ' · ' + dados.tituloOriginal;
      corpo.innerHTML = renderBlocos(dados.blocos, termo);
      document.querySelectorAll('[data-srd-capitulo]').forEach((b) =>
        b.classList.toggle('ativo', b.dataset.srdCapitulo === id));
      corpo.scrollTop = 0;
    } catch (e) {
      corpo.innerHTML = `<p class="estado-galeria">${esc(e.message)}</p>`;
    }
  }

  async function buscar(termo) {
    const corpo = document.getElementById('srd-corpo');
    const titulo = document.getElementById('srd-capitulo-titulo');
    if (!corpo || termo.trim().length < 3) return;
    corpo.innerHTML = '<p class="estado-galeria">Buscando no guia inteiro…</p>';
    const alvo = resolverBusca(termo);
    const resultados = [];
    for (const meta of indice.capitulos) {
      const dados = await carregarCapitulo(meta.id);
      dados.blocos.forEach((b, i) => {
        if (semAcento(b).includes(alvo)) resultados.push({ meta, bloco: b, i });
      });
    }
    if (titulo) titulo.textContent = `Busca: “${termo.trim()}” — ${resultados.length} trecho(s)`;
    corpo.innerHTML = resultados.length
      ? resultados.slice(0, 120).map((r) =>
          `<article class="srd-resultado"><button type="button" class="btn-secundario" data-srd-ir="${esc(r.meta.id)}">${esc(r.meta.titulo)}</button>${renderBlocos([r.bloco], alvo)}</article>`).join('')
        + (resultados.length > 120 ? '<p class="estado-galeria">Mostrando os primeiros 120 trechos. Refine a busca.</p>' : '')
      : '<p class="estado-galeria">Nada encontrado no SRD para esse termo.</p>';
    corpo.querySelectorAll('[data-srd-ir]').forEach((b) =>
      b.addEventListener('click', () => mostrarCapitulo(b.dataset.srdIr, alvo)));
  }

  async function abrirGuiaSrdDnd() {
    const lista = document.getElementById('guias-lista');
    if (!lista) return;
    lista.style.display = 'block';
    lista.innerHTML = '<p class="estado-galeria">Carregando guia SRD…</p>';
    try {
      await carregarIndice();
    } catch (e) {
      lista.innerHTML = `<p class="estado-galeria">${esc(e.message)} <button type="button" class="btn-secundario" onclick="abrirGuiaSrdDnd()">Tentar de novo</button></p>`;
      return;
    }
    lista.innerHTML = `
      <div class="srd-leitor">
        <div class="srd-barra">
          <strong>D&amp;D 5e — Guia SRD 5.1 em português</strong>
          <span class="srd-nota">Tradução MaMuSBoaRD do SRD 5.1 · CC-BY-4.0</span>
          <label class="srd-busca"><span>Buscar no guia</span>
            <input id="srd-busca" type="search" placeholder="Ex.: bola de fogo, agarrado, descanso longo (fireball também acha)" autocomplete="off">
          </label>
        </div>
        <div class="srd-layout">
          <nav class="srd-indice" aria-label="Capítulos do SRD">
            ${indice.capitulos.map((c) => `<button type="button" data-srd-capitulo="${esc(c.id)}">${esc(c.titulo)}<small>${esc(c.tituloOriginal)}</small></button>`).join('')}
          </nav>
          <div class="srd-pagina">
            <h3 id="srd-capitulo-titulo"></h3>
            <div id="srd-corpo" class="srd-corpo" lang="pt-BR"></div>
          </div>
        </div>
        <footer class="srd-atribuicao">${esc(indice.atribuicao)}
          <a href="${esc(indice.licenca)}" target="_blank" rel="noopener">CC-BY-4.0</a> ·
          <a href="${esc(indice.fonte)}" target="_blank" rel="noopener">PDF oficial</a>
        </footer>
      </div>`;
    lista.querySelectorAll('[data-srd-capitulo]').forEach((b) =>
      b.addEventListener('click', () => mostrarCapitulo(b.dataset.srdCapitulo)));
    const busca = document.getElementById('srd-busca');
    let timer = null;
    busca.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (busca.value.trim().length >= 3) buscar(busca.value);
        else if (capituloAtual) mostrarCapitulo(capituloAtual);
      }, 350);
    });
    mostrarCapitulo(capituloAtual || 'racas');
  }

  global.MAMUS_GUIA_SRD_DND = { sistemaEhDnd, abrirGuiaSrdDnd, resolverBusca };
  global.abrirGuiaSrdDnd = abrirGuiaSrdDnd;
})(window);
