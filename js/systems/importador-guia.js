/* MaMuSBoaRD — Importador de sistema por guia.
 * O arquivo é lido no navegador. Nada do guia é salvo: só a estrutura
 * revisada pelo usuário entra em sistemas.configuracao. A IA é opcional e
 * roda numa Edge Function (chave só no servidor); sem chave, cai no parser
 * local com aviso honesto. */
(function (global) {
  'use strict';

  const LIMITE_ARQUIVO = 12 * 1024 * 1024;
  const LIMITE_TEXTO = 500000;
  const LIMITE_TEXTO_IA = 120000;
  const DADOS_VALIDOS = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];

  const textoLimpo = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const slug = (v) => textoLimpo(v, 60).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'campo';
  const formulaSegura = (v) => {
    const f = textoLimpo(v, 120);
    return /^[A-Za-zÀ-ÿ0-9_+\-*/().\s]+$/.test(f) ? f : '';
  };

  function listaLimpa(itens, max, montar) {
    const vistos = new Set(); const saida = [];
    for (const item of Array.isArray(itens) ? itens : []) {
      const pronto = montar(item);
      if (!pronto || !pronto.nome) continue;
      const chave = pronto.nome.toLowerCase();
      if (vistos.has(chave)) continue;
      vistos.add(chave); saida.push(pronto);
      if (saida.length >= max) break;
    }
    return saida;
  }

  function campoBase(item, tipoPadrao) {
    const nome = textoLimpo(typeof item === 'string' ? item : item?.nome, 60);
    if (!nome) return null;
    const tipo = ['numero', 'texto', 'area', 'select', 'checkbox'].includes(item?.tipo) ? item.tipo : tipoPadrao;
    return {
      id: slug(item?.id || nome), nome,
      sigla: textoLimpo(item?.sigla, 8).toUpperCase(), tipo,
      atributo: textoLimpo(item?.atributo, 40), largura: tipo === 'area' ? 2 : 1,
      obrigatorio: !!item?.obrigatorio, placeholder: textoLimpo(item?.placeholder, 80),
      valor_padrao: textoLimpo(item?.valor_padrao, 40),
      opcoes: (Array.isArray(item?.opcoes) ? item.opcoes : []).map((x) => textoLimpo(x, 60)).filter((x) => x && !/^(escolha|selecione|crie|marque|distribua|defina|informe|preencha)\b/i.test(x) && !/:$/.test(x)).slice(0, 60),
      formula: formulaSegura(item?.formula), calculado: !!item?.calculado && !!formulaSegura(item?.formula),
      rolagem: /^[0-9dD+\-*/().\sA-Za-zÀ-ÿ_]{0,60}$/.test(textoLimpo(item?.rolagem, 60)) ? textoLimpo(item?.rolagem, 60) : '',
      valor_maximo: textoLimpo(item?.valor_maximo, 20), ajuda: textoLimpo(item?.ajuda, 240),
      secao: textoLimpo(item?.secao, 60)
    };
  }

  function sanitizarProposta(bruta, fonte) {
    const p = bruta && typeof bruta === 'object' ? bruta : {};
    const classes = listaLimpa(p.classes, 40, (x) => campoBase(x, 'texto')).map((x) => x.nome);
    const itens = listaLimpa(p.itens, 24, (x) => campoBase(x, 'texto')).map((x) => x.nome);
    const campos = listaLimpa(p.campos, 80, (x) => campoBase(x, x?.tipo || 'texto'));
    if (classes.length && !campos.some((c) => /^classe$/i.test(c.nome)))
      campos.unshift(campoBase({ nome: 'Classe', tipo: 'select', opcoes: classes, secao: 'Identidade e estilo' }, 'select'));
    if (itens.length && !campos.some((c) => /equipamento|inventário|inventario|itens/i.test(c.nome)))
      campos.push(campoBase({ nome: 'Equipamentos e itens', tipo: 'area', ajuda: 'Sugestões do guia: ' + itens.slice(0, 12).join(', ') }, 'area'));
    const proposta = {
      nome: textoLimpo(p.nome, 100) || 'Sistema importado',
      descricao: textoLimpo(p.descricao, 500),
      dados: [...new Set((Array.isArray(p.dados) ? p.dados : []).map((d) => String(d).toLowerCase()).filter((d) => DADOS_VALIDOS.includes(d)))].slice(0, 7),
      atributos: listaLimpa(p.atributos, 12, (x) => campoBase({ ...(typeof x === 'object' ? x : { nome: x }), tipo: 'numero' }, 'numero')),
      recursos: listaLimpa(p.recursos, 8, (x) => campoBase({ ...(typeof x === 'object' ? x : { nome: x }), tipo: 'numero' }, 'numero')),
      pericias: listaLimpa(p.pericias, 30, (x) => campoBase({ ...(typeof x === 'object' ? x : { nome: x }), tipo: 'numero' }, 'numero')),
      campos: campos.slice(0, 80), classes, itens,
      secoes: Array.isArray(p.secoes) ? p.secoes.slice(0, 12).map((sec) => ({ titulo: textoLimpo(sec?.titulo, 60), colunas: Math.min(4, Math.max(1, Number(sec?.colunas || 2))), campos: (Array.isArray(sec?.campos) ? sec.campos : []).map((x) => textoLimpo(x, 60)).filter(Boolean).slice(0, 60) })).filter((sec) => sec.titulo && sec.campos.length) : [],
      regras: (Array.isArray(p.regras) ? p.regras : []).map((x) => textoLimpo(x, 300)).filter(Boolean).slice(0, 40),
      avisos: (Array.isArray(p.avisos) ? p.avisos : []).map((x) => textoLimpo(x, 240)).filter(Boolean).slice(0, 12),
      fonte: textoLimpo(fonte || p.fonte, 120),
      modelo: textoLimpo(p.modelo, 40) || null
    };
    // Um nome, um campo: recurso/pericia nao duplica atributo nem campo de
    // identidade (Nome Verdadeiro numerico + texto era o sintoma).
    const chaveNome = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const nomesAtributos = new Set(proposta.atributos.map((c) => chaveNome(c.nome)));
    proposta.campos = proposta.campos.filter((c) => !nomesAtributos.has(chaveNome(c.nome)) && !/^(nome|n[íi]vel)$/i.test(c.nome));
    const nomesCampos = new Set(proposta.campos.map((c) => chaveNome(c.nome)));
    const recursoLixo = /^(nome|nome verdadeiro|nome p[úu]blico|dano|armamento|defesa|colapso( mental)?|tipo|efeito|classe|n[íi]vel)$/i;
    proposta.recursos = proposta.recursos.filter((c) => !recursoLixo.test(c.nome) && !nomesAtributos.has(chaveNome(c.nome)) && !nomesCampos.has(chaveNome(c.nome)));
    const nomesRecursos = new Set(proposta.recursos.map((c) => chaveNome(c.nome)));
    proposta.pericias = proposta.pericias.filter((c) => !nomesAtributos.has(chaveNome(c.nome)) && !nomesCampos.has(chaveNome(c.nome)) && !nomesRecursos.has(chaveNome(c.nome)));
    proposta.campos.forEach((c) => { if (c.tipo === 'select' && c.opcoes.length < 2) c.tipo = 'texto'; });
    const idsUsados = new Set();
    [...proposta.atributos, ...proposta.recursos, ...proposta.pericias, ...proposta.campos].forEach((c) => {
      let id = c.id || slug(c.nome); let n = 2;
      while (idsUsados.has(id)) id = `${c.id}_${n++}`;
      c.id = id; idsUsados.add(id);
    });
    if (!proposta.dados.length) proposta.dados = ['d20'];
    if (!proposta.atributos.length) {
      proposta.atributos = ['Força', 'Destreza', 'Constituição', 'Inteligência', 'Sabedoria', 'Carisma']
        .map((nome) => campoBase({ nome, sigla: nome.slice(0, 3) }, 'numero'));
      proposta.avisos.push('Atributos não foram identificados com segurança; usei um conjunto padrão para você corrigir na revisão.');
    }
    if (!proposta.recursos.length)
      proposta.recursos = [campoBase({ nome: 'Vida', sigla: 'PV' }, 'numero')];
    return proposta;
  }

  /* Heurística por evidência, não por seção aberta: item só entra com sinal
   * forte (enumeração "sendo eles", definição "Nome:", lista explícita,
   * bullet em seção exata ou dicionário muito citado). Guia de 368 páginas
   * não pode virar 270 campos de sumário e frase quebrada. */
  const TETOS = { atributos: 12, recursos: 8, pericias: 30, classes: 40, itens: 24 };
  const PALAVRA_SECAO = {
    atributos: 'atributos?|attributes?|caracter[íi]sticas',
    pericias: 'per[íi]cias?|skills?',
    recursos: 'recursos?|resources?',
    classes: 'classes?|profiss[õo]es',
    itens: 'itens?|equipamentos?|armas?|armaduras?|invent[áa]rio'
  };
  const semAcento = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const tituloBonito = (v) => v === v.toUpperCase()
    ? v.toLowerCase().replace(/(^|\s)([a-zà-ÿ])/g, (_, a, b) => a + b.toUpperCase()) : v;

  function nomeValido(bruto) {
    const nome = textoLimpo(String(bruto || '').replace(/[\u200b-\u200f\ufeff\u3164\u00a0]/g, ' '), 40)
      .replace(/^[\s>*#\-–—•·\d.)\]]+/, '').replace(/[:;,]+$/, '').trim();
    if (nome.length < 2 || nome.length > 40) return '';
    if (/\d|~|\bpg\.?\b|p[áa]gina|cap[íi]tulo/i.test(nome)) return '';
    const palavras = nome.split(/\s+/);
    if (palavras.length > 4) return '';
    if (!/^[A-ZÀ-Ý]/.test(nome)) return '';
    if (/[.!?]$/.test(nome)) return '';
    const minusculas = palavras.filter((w) => /^[a-zà-ÿ]/.test(w) && !/^(de|da|do|das|dos|e|em|a|o)$/i.test(w));
    if (minusculas.length > 1) return '';
    if (/^(o|a|os|as|um|uma|quando|se|para|com|sem|que|em|no|na|ao|à)$/i.test(palavras[0])) return '';
    if (/[()/]/.test(nome)) return '';
    if (/^(per[íi]cias|estilos|arqu[ée]tipo|habilidade especial|atributo de|talento nato)\b/i.test(nome)) return '';
    if (/^(guia|classes?|atributos?|per[íi]cias?|recursos?|itens?|habilidades?|estat[íi]sticas|gerais|cr[ée]ditos|funcionamento|subclasses?|multiclasse|arqu[ée]tipo|sum[áa]rio|introdu[çc][ãa]o|conclus[ãa]o)$/i.test(nome)) return '';
    return tituloBonito(nome);
  }

  /* Nome do sistema sai do texto do guia ("Cadeado Azul RPG e um sistema",
   * "CADEADO AZUL: SUMARIO"), nunca de arquivo generico tipo adad.txt. */
  function extrairTituloGuia(linhas, bruto, nomeArquivo) {
    const md = linhas.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, '');
    if (md && nomeValido(md)) return textoLimpo(md, 100);
    for (const l of linhas.slice(0, 6)) {
      const limpa = l.replace(/^[^A-Za-zÀ-ÿ]+/, '').trim();
      const guia = limpa.match(/^guia\s+(?:completo\s+)?(?:de|do|da)\s+(.+)$/i);
      const candidato = guia ? guia[1].trim() : '';
      if (candidato && candidato.length >= 3 && candidato.length <= 60 && /[A-ZÀ-Ý]/.test(candidato)) return textoLimpo(candidato, 100);
    }
    const padroes = [
      /([A-ZÀ-Ý][\wÀ-ÿ'& -]{2,40}?)\s+RPG\s+(?:é|e)\s+um\s+sistema/,
      /([A-ZÀ-Ý][\wÀ-ÿ'& -]{2,40}?)\s+(?:é|e)\s+um\s+RPG\b/,
      /^([A-ZÀ-Ý][A-ZÀ-Ý'& -]{2,40}?):\s*SUM[ÁA]RIO/m,
      /(?:sistema|jogo)\s+(?:chamado|de)\s+([A-ZÀ-Ý][\wÀ-ÿ'& -]{2,40}?)(?:[.,]|\s+é\b)/
    ];
    for (const re of padroes) {
      const m = bruto.match(re);
      const nome = m && nomeValido(m[1].replace(/\s+RPG$/i, ''));
      if (nome && nome.split(/\s+/).length >= 1 && nome.length >= 3) return nome;
    }
    const arquivo = textoLimpo(String(nomeArquivo || '').replace(/\.[^.]+$/, '')
      .replace(/^(ilide\.info|ilovepdf|ilovepdf merged)[-_ ]*/i, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\b(compressed|comprimido|final|v\d+|copy|copia)\b/gi, '')
      .replace(/\b[0-9a-f]{16,}\b/gi, ''), 100);
    const generico = /^(adad|guia|sistema|texto|documento|arquivo|rascunho|novo|sem titulo|untitled|download|pdf|txt|regras?|manual)(\s|$)/i;
    if (arquivo.length >= 6 && !generico.test(arquivo) && /[a-zà-ÿ]{3}/i.test(arquivo))
      return tituloBonito(arquivo.charAt(0).toUpperCase() + arquivo.slice(1));
    return 'Sistema importado';
  }

  function analisarTextoLocal(texto, nomeArquivo) {
    const bruto = String(texto || '').slice(0, LIMITE_TEXTO);
    const linhas = bruto.split(/\r?\n/)
      .map((l) => l.replace(/[\u200b-\u200f\ufeff\u3164\u00a0]/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const candidatos = { atributos: new Map(), pericias: new Map(), recursos: new Map(), classes: new Map(), itens: new Map() };
    let ordem = 0;
    const somar = (grupo, brutoNome, pontos, extra) => {
      const nome = nomeValido(brutoNome);
      if (!nome) return;
      const chave = semAcento(nome);
      const atual = candidatos[grupo].get(chave);
      if (atual) { atual.score += pontos; if (extra?.forte) atual.forte = true; if (extra?.sigla && !atual.sigla) atual.sigla = extra.sigla; if (extra?.valor_maximo && !atual.valor_maximo) atual.valor_maximo = extra.valor_maximo; }
      else candidatos[grupo].set(chave, { nome, score: pontos, ordem: ordem++, sigla: extra?.sigla || '', valor_maximo: extra?.valor_maximo || '', forte: !!extra?.forte });
    };
    const ehRuido = (l) => /^---\s*p[áa]gina/i.test(l) || /~\s*pg\.?\s*\d+/i.test(l) || /^cap[íi]tulo\s+\d+/i.test(l);
    const nomeDefinicao = (l) => {
      const m = l.match(/^([A-ZÀ-Ý][A-Za-zÀ-ÿ' -]{1,38}?)(?:\s*\(\d+\))?\s*:\s+\S/);
      return m ? nomeValido(m[1]) : '';
    };
    const semNumeracao = (l) => l.replace(/^#{1,4}\s*/, '').replace(/^\d+(?:\.\d+)*\.?\s+/, '').trim();
    const ehTituloNumerado = (l) => /^\d+(?:\.\d+)*\.?\s+[A-ZÀ-Ý]/.test(l) && l.length <= 70;
    const CABECALHO_TABELA = /^(atributo|descri[çc][ãa]o|nome|tipo|dano|vantagem|desvantagem|efeito|tratamento|habilidade passiva|habilidade ativa|fraqueza|absor[çc][ãa]o|benef[íi]cio|penalidade|dom[íi]nio|promessa.*|risco.*|sinal.*|grau|perigo|recompensas?|pacto imposto|efeito principal|conseq[üu][êe]ncia.*)$/i;
    const nomeCaixaAlta = (l) => {
      const limpa = l.replace(/[:.]+$/, '').trim();
      return limpa.length <= 32 && limpa === limpa.toUpperCase() && /[A-ZÀ-Ý]{3}/.test(limpa)
        && limpa.split(/\s+/).length <= 3 ? nomeValido(limpa) : '';
    };
    const coletarJanela = (grupo, inicio, esperado) => {
      let achados = 0;
      const consumidas = new Set();
      const nomeTabela = (n) => n && n.split(/\s+/).every((w) => /^[A-ZÀ-Ý]/.test(w) || /^(de|da|do|das|dos|e|ou)$/i.test(w));
      for (let j = inicio; j < Math.min(linhas.length, inicio + 48); j++) {
        if (consumidas.has(j)) continue;
        const l = linhas[j];
        if (ehRuido(l)) continue;
        const outraSecao = Object.values(PALAVRA_SECAO).some((palavra) =>
          new RegExp('^(?:#{1,4}\\s*)?(?:' + palavra + ')\\s*:.*$', 'i').test(l)
          || new RegExp('^(?:#{1,4}\\s*)?(?:' + palavra + ')$', 'i').test(l)
          || new RegExp('\\d+\\s*(?:' + palavra + ')\\b[^.]{0,50}?(?:sendo eles|sendo elas|s[ãa]o|seguintes)\\s*:?\\s*$', 'i').test(l));
        if (outraSecao && achados) break;
        if (achados && ehTituloNumerado(l)) break;
        const bullet = l.match(/^[-*•·]\s+(.+)$/);
        const def = nomeDefinicao(l);
        const caixa = nomeCaixaAlta(l);
        if (bullet) { const n = nomeValido(bullet[1].split(/\s+(?:—|–|-)\s+|:\s+/)[0]); if (n) { somar(grupo, n, 4, { forte: grupo === 'recursos' }); achados++; } }
        else if (def && !/^(nota|exemplo|obs|aten[çc][ãa]o|regra|teste|dano|custo|efeito|posi[çc][õo]es)$/i.test(def)) { somar(grupo, def, 5, { forte: grupo === 'recursos' }); achados++; }
        else if (caixa && !/^(cap[íi]tulo|p[áa]gina|sum[áa]rio|índice|indice)$/i.test(caixa)) { somar(grupo, caixa, 5, { forte: grupo === 'recursos' }); achados++; }
        else {
          const nome = nomeValido(l);
          const proxima = linhas[j + 1] || '';
          const seguinte = linhas[j + 2] || '';
          // Descricao de tabela quebrada em fragmento curto + resto longo:
          // o nome e a linha de cima, o fragmento nao vira campo.
          const fragmento = proxima.length < 30 && seguinte.length >= 30 && !nomeTabela(nomeValido(proxima));
          if (nome && nomeTabela(nome) && !CABECALHO_TABELA.test(nome)
            && (proxima.length >= 30 || fragmento) && !ehTituloNumerado(proxima)) {
            somar(grupo, nome, 5, { forte: grupo === 'recursos' }); achados++;
            if (fragmento) consumidas.add(j + 1);
          }
        }
        if (esperado && achados >= esperado) break;
      }
    };

    linhas.forEach((linha, i) => {
      if (ehRuido(linha)) return;
      for (const [grupo, palavra] of Object.entries(PALAVRA_SECAO)) {
        // "Atributos: Força, Destreza, Inteligência" na mesma linha
        const inline = linha.match(new RegExp('^(?:' + palavra + ')\\s*:\\s*(.+)$', 'i'));
        if (inline && inline[1].includes(',')) {
          inline[1].split(/[,;]/).forEach((x) => somar(grupo, x.replace(/\s+e\s+[^,]+$/, (m) => m), 5, { forte: grupo === 'recursos' }));
          inline[1].split(/[,;]/).forEach((x) => x.split(/\s+e\s+/).forEach((y) => somar(grupo, y, 1)));
          continue;
        }
        // "Existem 5 Atributos, sendo eles:" / "As 5 Classes são:"
        const intro = linha.match(new RegExp('(\\d+)\\s*(?:' + palavra + ')\\b[^.]{0,50}?(?:sendo eles|sendo elas|s[ãa]o|seguintes)\\s*:?\\s*$', 'i'))
          || linha.match(new RegExp('(?:' + palavra + ')\\b[^.]{0,50}?(?:sendo eles|sendo elas|seguintes)\\s*:?\\s*$', 'i'));
        if (intro) { coletarJanela(grupo, i + 1, intro[1] ? Number(intro[1]) : 0); continue; }
        // Título de seção exato: "3. Atributos" / "Perícias:" sozinho na linha
        const secaoExata = linha.match(new RegExp('^(#{1,4}\\s*)?(?:' + palavra + ')(\\s*:)?$', 'i'));
        if (secaoExata && (secaoExata[1] || secaoExata[2] || linha === linha.toUpperCase()))
          coletarJanela(grupo, i + 1, 0);
        else if (ehTituloNumerado(linha) || /^#{1,4}\s/.test(linha)) {
          const titulo = semNumeracao(linha).replace(/\s*\([^)]*\)\s*$/, '');
          if (new RegExp('^(?:' + palavra + ')\\b', 'i').test(titulo) && titulo.split(/\s+/).length <= 5)
            coletarJanela(grupo, i + 1, 0);
        }
      }
      // "-4 em Fortitude, Dominar e Cruzamento." revela perícias ligadas
      // Recurso exige evidencia forte: nome conhecido de recurso, secao
      // Recursos, ou definicao com valor/reserva. Titulo "X & Y" sozinho
      // nao basta (Nome & Nome Verdadeiro, Dano & Folego, Armamento &
      // Defesa viravam recurso lixo) e "Colapso Mental (0):" nao e recurso.
      const RECURSO_CONHECIDO = /^(vida|pontos? de vida|pv|hp|mana|energia|f[ôo]lego|sanidade|aura|pontos? de aura|estamina|foco|pontos? de foco|chakra|ki|sa[úu]de|ess[êe]ncia|sangue|humanidade|estresse|determina[çc][ãa]o)$/i;
      const recursoValor = linha.match(/^([A-ZÀ-Ý][A-Za-zÀ-ÿ' -]{1,30}?)\s*\((\d+)\)\s*:\s*(.*)$/);
      if (recursoValor && Number(recursoValor[2]) > 0
        && (RECURSO_CONHECIDO.test(recursoValor[1].trim()) || /reserva|pontos?|c[íi]rculos?|m[áa]ximo|medida|gasto|recupera/i.test(recursoValor[3])))
        somar('recursos', recursoValor[1], 5, { valor_maximo: recursoValor[2], forte: true });
      if (ehTituloNumerado(linha)) {
        const par = semNumeracao(linha).match(/^([A-ZÀ-Ý][A-Za-zÀ-ÿ' -]{1,24}?)\s*&\s*([A-ZÀ-Ý][A-Za-zÀ-ÿ' -]{1,24})$/);
        if (par) [par[1], par[2]].forEach((nomePar) => {
          if (RECURSO_CONHECIDO.test(nomePar.trim())) somar('recursos', nomePar, 5, { forte: true });
        });
      }
      const penalidade = linha.match(/-\d+\s+em\s+([A-ZÀ-Ý][^.]{2,80})\./);
      if (penalidade) penalidade[1].split(/,|\s+e\s+/).forEach((x) => somar('pericias', x, 4));
    });

    const contar = (re) => (bruto.match(re) || []).length;
    const atributosConhecidos = [
      ['Força', 'FOR'], ['Destreza', 'DES'], ['Agilidade', 'AGI'], ['Constituição', 'CON'],
      ['Inteligência', 'INT'], ['Intelecto', 'INT'], ['Sabedoria', 'SAB'], ['Carisma', 'CAR'],
      ['Vontade', 'VON'], ['Percepção', 'PER'], ['Físico', 'FIS'], ['Velocidade', 'VEL'],
      ['Egoísmo', 'EGO'], ['Espírito', 'ESP'], ['Vigor', 'VIG'], ['Sorte', 'SOR'], ['Mente', 'MEN']
    ];
    const atributosComEvidencia = [...candidatos.atributos.values()].filter((c) => c.score >= 4).length;
    atributosConhecidos.forEach(([nome, sigla]) => {
      const mencoes = contar(new RegExp('\\b' + nome + '\\b', 'gi'));
      if (mencoes < 4) return;
      const existente = candidatos.atributos.get(semAcento(nome));
      if (existente) { existente.score += Math.min(4, mencoes / 8); if (!existente.sigla) existente.sigla = sigla; }
      else if (atributosComEvidencia < 3) somar('atributos', nome, Math.min(6, mencoes / 3), { sigla });
    });
    const recursosConhecidos = [
      ['Vida', 'PV', /\b(pontos? de vida|pv|hp)\b/gi], ['Mana', 'MP', /\b(mana|mp)\b/gi],
      ['Energia', 'EN', /\benergia\b/gi], ['Fôlego', 'FOL', /\bf[ôo]lego\b/gi],
      ['Aura', 'AUR', /\bpontos? de aura\b/gi], ['Sanidade', 'SAN', /\bsanidade\b/gi],
      ['Estamina', 'EST', /\bestamina\b/gi], ['Foco', 'FOC', /\bpontos? de foco\b/gi],
      ['Chakra', 'CHA', /\bchakra\b/gi], ['Ki', 'KI', /\bpontos? de ki\b/gi]
    ];
    recursosConhecidos.forEach(([nome, sigla, re]) => {
      const mencoes = contar(re);
      if (mencoes >= 10) somar('recursos', nome, Math.min(6, 2 + mencoes / 3), { sigla, forte: true });
    });


    /* Colecoes e estado do personagem: guia completo nao e so atributo e
     * pericia. Secao com evidencia (titulo exato, capitulo ou sumario com
     * pagina) vira campo de verdade: escolha unica vira select com as
     * opcoes nomeadas no guia; lista repetivel (habilidades, armas,
     * movimentos...) vira area "uma por linha". So nomes curtos entram,
     * nunca descricao do guia. */
    const COLECOES = [
      { nome: 'Origem', secao: 'Identidade e estilo', tipo: 'texto', padrao: /origens?/i, placeholder: 'Origem do personagem' },
      { nome: 'Subclasse', secao: 'Identidade e estilo', tipo: 'select', padrao: /sub-?classes?/i },
      { nome: 'Especialidade', secao: 'Identidade e estilo', tipo: 'select', padrao: /especialidades?/i },
      { nome: 'Estilo', secao: 'Identidade e estilo', tipo: 'select', padrao: /estilos?/i },
      { nome: 'Arquétipo', secao: 'Identidade e estilo', tipo: 'select', padrao: /arqu[ée]tipos?/i },
      { nome: 'Posição', secao: 'Identidade e estilo', tipo: 'texto', padrao: /posi[çc][õo]es|posi[çc][ãa]o em campo/i, placeholder: 'Posição / função' },
      { nome: 'Tipo de aura', secao: 'Poderes e técnicas', tipo: 'select', padrao: /auras?/i },
      { nome: 'Armas', secao: 'Poderes e técnicas', tipo: 'area', padrao: /armas(?!\s+menores)/i, placeholder: 'Uma arma por linha (nome e efeito resumido por você)' },
      { nome: 'Armas menores', secao: 'Poderes e técnicas', tipo: 'area', padrao: /armas menores/i, placeholder: 'Uma por linha' },
      { nome: 'Habilidades', secao: 'Poderes e técnicas', tipo: 'area', padrao: /habilidades?(?!\s+ex[óo]ticas)/i, placeholder: 'Uma habilidade por linha' },
      { nome: 'Habilidades exóticas', secao: 'Poderes e técnicas', tipo: 'area', padrao: /habilidades ex[óo]ticas/i, placeholder: 'Uma por linha' },
      { nome: 'Movimentos', secao: 'Poderes e técnicas', tipo: 'area', padrao: /movimentos/i, placeholder: 'Um movimento por linha' },
      { nome: 'Técnicas', secao: 'Poderes e técnicas', tipo: 'area', padrao: /t[ée]cnicas/i, placeholder: 'Uma técnica por linha' },
      { nome: 'Talentos', secao: 'Poderes e técnicas', tipo: 'area', padrao: /talentos/i, placeholder: 'Um talento por linha' },
      { nome: 'Poderes', secao: 'Poderes e técnicas', tipo: 'area', padrao: /poderes/i, placeholder: 'Um poder por linha' },
      { nome: 'Magias', secao: 'Poderes e técnicas', tipo: 'area', padrao: /magias|feiti[çc]os/i, placeholder: 'Uma magia por linha' },
      { nome: 'Motivação', secao: 'Evolução e estado', tipo: 'texto', padrao: /motiva[çc][ãa]o/i, placeholder: 'O que move o personagem' },
      { nome: 'Fluxo', secao: 'Evolução e estado', tipo: 'area', padrao: /\bfluxo\b/i, placeholder: 'Foco, melhoria e recompensa do fluxo' },
      { nome: 'Despertar', secao: 'Evolução e estado', tipo: 'texto', padrao: /despertar/i, placeholder: 'Estado / gatilho do despertar' },
      { nome: 'Treinamentos', secao: 'Evolução e estado', tipo: 'numero', padrao: /treinamentos/i },
      { nome: 'Evolução', secao: 'Evolução e estado', tipo: 'area', padrao: /evolu[çc][ãa]o natural|progress[ãa]o/i, placeholder: 'Marcos, recompensas e próximos passos' },
      { nome: 'Condições', secao: 'Evolução e estado', tipo: 'area', padrao: /condi[çc][õo]es/i, placeholder: 'Condições ativas, uma por linha' },
      { nome: 'Sinergia e relações', secao: 'Evolução e estado', tipo: 'area', padrao: /sinergia|rela[çc][õo]es/i, placeholder: 'Aliados, tipo de relação e sinergia' },
      { nome: 'Aliados', secao: 'Evolução e estado', tipo: 'area', padrao: /\baliados\b/i, placeholder: 'Um aliado por linha' },
      { nome: 'Metas', secao: 'Evolução e estado', tipo: 'area', padrao: /\bmetas\b/i, placeholder: 'Metas atuais do personagem' },
      { nome: 'Nome verdadeiro', secao: 'Identidade e estilo', tipo: 'texto', padrao: /nome verdadeiro/i, placeholder: 'Nome verdadeiro (se o sistema usa)' },
      { nome: 'Ordem ou clã', secao: 'Identidade e estilo', tipo: 'select', padrao: /[óo]rdenes|ordens|cl[ãa]s|fac[çc][õo]es/i },
      { nome: 'Pacto', secao: 'Poderes e técnicas', tipo: 'area', padrao: /pactos?\b/i, placeholder: 'Pacto atual: declaração, risco e recompensa' },
      { nome: 'Armaduras', secao: 'Poderes e técnicas', tipo: 'area', padrao: /armaduras/i, placeholder: 'Uma armadura por linha' },
      { nome: 'Feridas', secao: 'Evolução e estado', tipo: 'area', padrao: /feridas/i, placeholder: 'Feridas atuais e tratamento' },
      { nome: 'Trauma', secao: 'Evolução e estado', tipo: 'area', padrao: /traumas?/i, placeholder: 'Traumas atuais' },
      { nome: 'Marcas', secao: 'Evolução e estado', tipo: 'area', padrao: /marcas\b/i, placeholder: 'Marcas atuais' },
      { nome: 'Contratos', secao: 'Evolução e estado', tipo: 'area', padrao: /contratos/i, placeholder: 'Contratos ativos, cláusulas e prazos' },
      { nome: 'Grimórios', secao: 'Poderes e técnicas', tipo: 'area', padrao: /grim[óo]rios/i, placeholder: 'Grimórios e efeitos' },
      { nome: 'Moedas', secao: 'Evolução e estado', tipo: 'numero', padrao: /moedas\b/i },
      { nome: 'Pontos de imersão', secao: 'Evolução e estado', tipo: 'numero', padrao: /pontos de imers[ãa]o|imers[ãa]o/i }
    ];
    const temSecao = (padrao) => linhas.some((l) => {
      const limpa = l.replace(/^#{1,4}\s*/, '').replace(/^\d+(?:\.\d+)*\.?\s+/, '').replace(/[:.]+$/, '').trim();
      if (new RegExp('^(?:' + padrao.source + ')\\b[^~]{0,40}~\\s*pg', 'i').test(limpa)) return true;
      if (!padrao.test(limpa) || limpa.length > 70) return false;
      if (/^\d+(?:\.\d+)*\.?\s+/.test(l) || /^#{1,4}\s/.test(l)) return true;
      const letras = limpa.replace(/[^A-Za-zÀ-ÿ]/g, '');
      if (letras.length >= 4 && letras === letras.toUpperCase()) return true;
      // Titulo curto comecando pela palavra da colecao, sem cara de frase:
      // "Habilidades Gerais" entra, "Aura pessoal" nao.
      const palavrasTitulo = limpa.split(/\s+/);
      if (palavrasTitulo.length <= 4 && !/[:;,]$/.test(limpa)
        && (palavrasTitulo.every((w) => /^[A-ZÀ-Ý]/.test(w) || /^(de|da|do|das|dos|e|ou)$/i.test(w))
          || /^tipos? de\s+/i.test(limpa))
        && new RegExp('^(?:tipos? de\\s+)?(?:' + padrao.source + ')\\b', 'i').test(limpa)) return true;
      return false;
    });
    const opcoesDaSecao = (nome) => {
      const opcoes = []; const vistos = new Set();
      const add = (brutoNome) => {
        const n = nomeValido(String(brutoNome || '').replace(/^[⚽•·\-*]\s*/, '').split(/\s*\(/)[0]);
        if (n && !vistos.has(semAcento(n)) && opcoes.length < 30) { vistos.add(semAcento(n)); opcoes.push(n); }
      };
      linhas.forEach((l) => {
        if (nome === 'Arquétipo') { const m = l.match(/^ARQU[ÉE]TIPO:\s*(.+)$/i); if (m) add(m[1]); }
        else if (nome === 'Estilo') { const m = l.match(/^FUTEBOL\s+(.+)$/); if (m && l === l.toUpperCase()) add('Futebol ' + m[1]); }
        else if (nome === 'Tipo de aura') { if (/^AURA\s+/i.test(l) && l === l.toUpperCase() && l.length <= 40) add(l); }
        else if (nome === 'Especialidade') { const m = l.match(/^⚽\s*(.+)$/); if (m) add(m[1]); }
        else if (nome === 'Subclasse') {
          const m = l.match(/subclasses s[ãa]o:\s*(.+)$/i);
          if (m) [...m[1].matchAll(/\(([^)]+)\)/g)].forEach((g) => g[1].split(/\s+e\s+|,\s*/).forEach(add));
        }
      });
      if (!opcoes.length) {
        const nomeOpcao = (brutoNome) => {
          const n = textoLimpo(String(brutoNome || ''), 60).replace(/[:;,]+$/, '').trim();
          if (/^(escolha|selecione|crie|marque|distribua|defina|informe|preencha|anote|registre)\b/i.test(n)) return '';
          if (/\bentre$/i.test(n) || /:$/.test(String(brutoNome || '').trim())) return '';
          return n.length >= 2 && n.length <= 60 && n.split(/\s+/).length <= 6 && /^[A-ZÀ-Ý]/.test(n) && !/\d/.test(n) ? n : '';
        };
        const padrao = COLECOES.find((c) => c.nome === nome)?.padrao;
        if (padrao) {
          for (let i = 0; i < linhas.length; i++) {
            const titulo = linhas[i].replace(/^#{1,4}\s*/, '').replace(/^\d+(?:\.\d+)*\.?\s+/, '').trim();
            if (!padrao.test(titulo) || titulo.length > 70) continue;
            const defs = []; const tabela = [];
            const vistosSecao = new Set();
            const addSecao = (lista, n) => {
              if (n && !CABECALHO_TABELA.test(n) && !vistosSecao.has(semAcento(n))) { vistosSecao.add(semAcento(n)); lista.push(n); }
            };
            for (let j = i + 1; j < Math.min(linhas.length, i + 90); j++) {
              const l = linhas[j];
              if (/^\d+(?:\.\d+)*\.?\s+[A-ZÀ-Ý]/.test(l) && l.length <= 70 && (defs.length || tabela.length)) break;
              const bullet = l.match(/^[-*•·]\s+(.+)$/);
              if (bullet) { addSecao(defs, nomeOpcao(bullet[1].split(/\s+(?:—|–|-)\s+|:\s+/)[0])); continue; }
              const def = l.match(/^([A-ZÀ-Ý][A-Za-zÀ-ÿ' -]{1,50}?)(?:\s*\(\d+\))?\s*:\s+\S/);
              if (def) { addSecao(defs, nomeOpcao(def[1])); continue; }
              const proxima = linhas[j + 1] || '';
              const n = nomeOpcao(l);
              if (n && n.split(/\s+/).every((w) => /^[A-ZÀ-Ý]/.test(w) || /^(de|da|do|das|dos|e|ou)$/i.test(w)) && proxima.length >= 35 && !/^\d+(?:\.\d+)*\.?\s+/.test(proxima)) addSecao(tabela, n);
            }
            // Arquétipo em tabela: nome+descricao sao as opcoes; as definicoes
            // seguintes sao habilidade passiva/ativa, nao opcao. Nas outras
            // colecoes (ordens, clas) a definicao "Nome: descricao" e a opcao.
            const escolhidas = nome === 'Arquétipo' && tabela.length >= 2 ? tabela
              : defs.length >= 2 ? defs : [...defs, ...tabela];
            escolhidas.slice(0, 30).forEach((n) => { if (!vistos.has(semAcento(n))) { vistos.add(semAcento(n)); opcoes.push(n); } });
            if (opcoes.length) break;
          }
        }
      }
      return opcoes;
    };
    const camposColecao = [];
    COLECOES.forEach((col) => {
      if (!temSecao(col.padrao) && !(col.nome === 'Posição' && contar(/posi[çc][ãa]o/gi) >= 8)) return;
      const opcoes = col.tipo === 'select' ? opcoesDaSecao(col.nome) : [];
      camposColecao.push({
        nome: col.nome, tipo: col.tipo === 'select' && !opcoes.length ? 'texto' : col.tipo,
        secao: col.secao, opcoes, placeholder: col.placeholder || '',
        ajuda: col.tipo === 'area' ? 'Lista repetível detectada no guia: escreva as suas, uma por linha.' : ''
      });
    });

    const escolher = (grupo) => [...candidatos[grupo].values()]
      .filter((c) => c.score >= 4)
      .sort((a, b) => b.score - a.score || a.ordem - b.ordem)
      .slice(0, TETOS[grupo])
      .sort((a, b) => a.ordem - b.ordem)
      .map((c) => (c.sigla || c.valor_maximo ? { nome: c.nome, sigla: c.sigla, valor_maximo: c.valor_maximo } : c.nome));
    const atributosColetados = escolher('atributos').filter((x) => !camposColecao.some((c) => semAcento(c.nome) === semAcento(x.nome || x)));
    let classesColetadas = escolher('classes').filter((x) => !/^futebol\b/i.test(x.nome || x) && !camposColecao.some((c) => semAcento(c.nome) === semAcento(x.nome || x)));
    // Sem classes mas com arquétipos nomeados: arquétipo e a classe do
    // sistema, vira Classe com opcoes e nao duplica campo Arquétipo.
    if (!classesColetadas.length) {
      const idxArq = camposColecao.findIndex((c) => c.nome === 'Arquétipo' && c.tipo === 'select' && c.opcoes.length >= 2);
      if (idxArq >= 0) { classesColetadas = camposColecao[idxArq].opcoes.slice(0, 40); camposColecao.splice(idxArq, 1); }
    }
    const coletado = {
      atributos: atributosColetados, pericias: escolher('pericias'),
      recursos: [...candidatos.recursos.values()].filter((c) => c.forte && c.score >= 4)
        .sort((a, b) => a.ordem - b.ordem).slice(0, TETOS.recursos)
        .map((c) => (c.sigla || c.valor_maximo ? { nome: c.nome, sigla: c.sigla, valor_maximo: c.valor_maximo } : c.nome))
        .filter((x) => !atributosColetados.some((a) => semAcento(a.nome || a) === semAcento(x.nome || x))
          && !camposColecao.some((c) => semAcento(c.nome) === semAcento(x.nome || x))),
      classes: classesColetadas, itens: escolher('itens')
    };

    const dados = [...new Set([...bruto.matchAll(/\b(?:\d+)?d(4|6|8|10|12|20|100)\b/gi)].map((m) => 'd' + m[1]))];
    const regras = linhas.filter((l) => /=/.test(l) && /d\d+|atributo|modificador|bônus|bonus/i.test(l)).slice(0, 12);
    const tituloGuia = extrairTituloGuia(linhas, bruto, nomeArquivo);
    const avisos = ['Leitura local é heurística: confira cada campo. Nada do texto do guia será salvo, só esta estrutura.'];
    if (!coletado.pericias.length) avisos.push('Não identifiquei perícias com segurança; adicione as do guia na revisão.');
    if (!coletado.classes.length) avisos.push('Não identifiquei classes com segurança; adicione na revisão se o sistema tiver.');
    return sanitizarProposta({
      nome: tituloGuia,
      descricao: 'Sistema criado a partir de guia importado. Revise atributos, perícias, recursos e fórmulas antes de salvar.',
      dados, ...coletado, regras,
      campos: [
        ...camposColecao,
        { nome: 'História', tipo: 'area', secao: 'Registro' },
        { nome: 'Anotações', tipo: 'area', secao: 'Registro' }
      ],
      secoes: (() => {
        const porSecao = new Map();
        const idDe = (nome) => slug(nome);
        const empurrar = (titulo, colunas, ids) => { if (ids.length) porSecao.set(titulo, { titulo, colunas, campos: ids }); };
        empurrar('Recursos', 3, coletado.recursos.map((x) => idDe(x.nome || x)));
        empurrar('Atributos', 3, coletado.atributos.map((x) => idDe(x.nome || x)));
        empurrar('Perícias', 3, coletado.pericias.map((x) => idDe(x.nome || x)));
        const perfil = [];
        if (coletado.classes.length) perfil.push('classe');
        camposColecao.filter((c) => c.secao === 'Identidade e estilo').forEach((c) => perfil.push(idDe(c.nome)));
        empurrar('Identidade e estilo', 2, perfil);
        ['Poderes e técnicas', 'Evolução e estado'].forEach((titulo) =>
          empurrar(titulo, 2, camposColecao.filter((c) => c.secao === titulo).map((c) => idDe(c.nome))));
        const registro = ['historia', 'anotacoes'];
        if (coletado.itens.length) registro.push('equipamentos_e_itens');
        empurrar('Registro', 2, registro);
        return [...porSecao.values()];
      })(),
      avisos
    }, nomeArquivo || 'texto colado');
  }

  function decodificarPdfString(s) {
    return s.replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[c] || c))
      .replace(/\\([0-7]{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
  }

  async function inflar(bytes) {
    if (typeof DecompressionStream === 'undefined') return null;
    for (const formato of ['deflate', 'deflate-raw']) {
      try {
        const fluxo = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(formato));
        return new Uint8Array(await new Response(fluxo).arrayBuffer());
      } catch (_) { /* tenta o próximo formato */ }
    }
    return null;
  }

  async function extrairTextoPdf(arquivo) {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const latin = new TextDecoder('latin1').decode(bytes);
    const partes = [];
    const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let m; let fluxos = 0;
    while ((m = re.exec(latin)) && fluxos < 400 && partes.join(' ').length < LIMITE_TEXTO) {
      fluxos++;
      const inicio = m.index + m[0].indexOf(m[1]);
      let dados = bytes.slice(inicio, inicio + m[1].length);
      const cabecalho = latin.slice(Math.max(0, m.index - 500), m.index);
      if (/FlateDecode/.test(cabecalho)) dados = await inflar(dados) || dados;
      const conteudo = new TextDecoder('latin1').decode(dados);
      for (const t of conteudo.matchAll(/\((?:\\.|[^\\()])*\)\s*Tj/g)) partes.push(decodificarPdfString(t[0].slice(1, t[0].lastIndexOf(')'))));
      for (const t of conteudo.matchAll(/\[([\s\S]*?)\]\s*TJ/g))
        for (const s of t[1].matchAll(/\((?:\\.|[^\\()])*\)/g)) partes.push(decodificarPdfString(s[0].slice(1, -1)));
      for (const t of conteudo.matchAll(/<([0-9A-Fa-f\s]{4,})>\s*Tj/g)) {
        const hex = t[1].replace(/\s/g, '');
        let s = '';
        for (let i = 0; i + 1 < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
        partes.push(s);
      }
    }
    return partes.join(' ').replace(/\s+/g, ' ').trim().slice(0, LIMITE_TEXTO);
  }

  async function lerArquivo(arquivo) {
    if (!arquivo) throw new Error('Escolha um arquivo PDF, TXT ou Markdown.');
    if (arquivo.size > LIMITE_ARQUIVO) throw new Error('Arquivo acima de 12 MB. Envie um guia menor ou cole o trecho das regras.');
    const nome = arquivo.name || '';
    if (/\.pdf$/i.test(nome) || arquivo.type === 'application/pdf') {
      const texto = await extrairTextoPdf(arquivo);
      if (texto.length < 200) throw new Error('Não achei texto legível neste PDF. Ele pode ser escaneado (imagem) ou protegido; cole o texto das regras ou use um PDF com texto selecionável.');
      return texto;
    }
    if (/\.(txt|md|markdown)$/i.test(nome) || /^text\//.test(arquivo.type || ''))
      return (await arquivo.text()).slice(0, LIMITE_TEXTO);
    throw new Error('Formato não aceito. Use PDF, TXT ou Markdown.');
  }

  function status(mensagem, erro) {
    const el = document.getElementById('importador-guia-status');
    if (el) { el.textContent = mensagem; el.classList.toggle('erro', !!erro); }
  }

  async function obterTexto() {
    const arquivo = document.getElementById('importador-guia-arquivo')?.files?.[0];
    const colado = document.getElementById('importador-guia-texto')?.value?.trim();
    if (arquivo) return { texto: await lerArquivo(arquivo), fonte: arquivo.name };
    if (colado) return { texto: colado.slice(0, LIMITE_TEXTO), fonte: 'texto colado' };
    throw new Error('Envie um arquivo ou cole o texto do guia.');
  }

  function conferirDireitos() {
    if (!document.getElementById('importador-guia-direitos')?.checked)
      throw new Error('Confirme que você tem direito de usar este guia na sua mesa.');
  }

  function aplicarProposta(proposta, origem) {
    const p = sanitizarProposta(proposta, proposta.fonte);
    global.abrirNovoSistema?.();
    const nome = document.getElementById('novo-sistema-nome');
    const descricao = document.getElementById('novo-sistema-descricao');
    if (nome) nome.value = p.nome;
    if (descricao) descricao.value = p.descricao;
    global.iniciarBuilderSistema?.({
      tipo: 'generico', dados: p.dados, atributos: p.atributos, recursos: p.recursos,
      pericias: p.pericias, campos: p.campos, secoes: p.secoes?.length ? p.secoes.map((sec) => ({ ...sec, icone: '◆' })) : undefined,
      especial: { importacao: { origem, fonte: p.fonte, modelo: p.modelo || null, classes: p.classes, itens: p.itens, regras: p.regras, importado_em: new Date().toISOString() } }
    });
    const visibilidade = document.getElementById('sistema-visibilidade');
    const escolha = document.getElementById('importador-guia-visibilidade')?.value;
    if (visibilidade && escolha) visibilidade.value = escolha;
    global.mudarEtapaBuilder?.(1);
    const extras = p.campos.filter((c) => c.secao && c.secao !== 'Registro').length;
    const resumo = `${p.atributos.length} atributos · ${p.recursos.length} recursos · ${p.pericias.length} perícias · ${p.classes.length} classes · ${extras} campos de identidade/poderes/evolução · dados ${p.dados.join(', ')}`;
    status(`Proposta pronta (${origem}): ${resumo}. Revise abaixo e só salve quando estiver certo.${p.avisos.length ? ' ' + p.avisos.join(' ') : ''}`);
    document.getElementById('painel-novo-sistema')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return p;
  }

  async function analisarLocal() {
    try {
      conferirDireitos(); status('Lendo o guia neste aparelho…');
      const { texto, fonte } = await obterTexto();
      aplicarProposta(analisarTextoLocal(texto, fonte), 'leitura local');
    } catch (e) { status(e.message || 'Não foi possível ler o guia.', true); }
  }

  async function analisarComIA() {
    try {
      conferirDireitos(); status('Lendo o guia e pedindo a proposta à IA…');
      const { texto, fonte } = await obterTexto();
      const sb = global.MAMUS_SUPABASE || global.supabaseClient;
      if (!sb?.functions?.invoke) throw new Error('SEM_IA');
      const { data, error } = await sb.functions.invoke('importar-sistema-guia', {
        body: { texto: texto.slice(0, LIMITE_TEXTO_IA), fonte }
      });
      if (error || !data?.proposta) throw new Error(data?.codigo || 'SEM_IA');
      aplicarProposta(data.proposta, 'IA');
    } catch (e) {
      if (/direito de usar|Envie um arquivo|Formato|12 MB|texto legível/.test(e.message || '')) return status(e.message, true);
      status('IA indisponível ou sem chave configurada. Usei a leitura local; revise com atenção.');
      try {
        const { texto, fonte } = await obterTexto();
        aplicarProposta(analisarTextoLocal(texto, fonte), 'leitura local (fallback)');
      } catch (e2) { status(e2.message || 'Não foi possível ler o guia.', true); }
    }
  }

  function testarPersonagem() {
    global.mudarEtapaBuilder?.(3);
    const preview = document.getElementById('builder-preview');
    if (!preview) return;
    preview.querySelectorAll('input, textarea, select').forEach((campo, i) => {
      if (campo.tagName === 'SELECT') { if (campo.options.length) campo.selectedIndex = Math.min(1, campo.options.length - 1); return; }
      if (campo.type === 'checkbox') { campo.checked = true; return; }
      if (campo.type === 'number') { campo.value = String(8 + (i % 8)); return; }
      campo.value = i === 0 ? 'Personagem de teste' : 'Teste';
    });
    const dado = (global.builderSistema?.dados || ['d20'])[0] || 'd20';
    const faces = Number(dado.slice(1)) || 20;
    const rolagem = 1 + Math.floor(Math.random() * faces);
    let resultado = document.getElementById('importador-teste-resultado');
    if (!resultado) {
      resultado = document.createElement('p');
      resultado.id = 'importador-teste-resultado';
      resultado.className = 'importador-teste-resultado';
      preview.after(resultado);
    }
    resultado.textContent = `Personagem de teste preenchido na prévia. Rolagem de conferência: ${dado} = ${rolagem}. Se a ficha faz sentido, salve o sistema.`;
    preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function abrirImportador() {
    if (!global.usuarioAutenticado?.()) return global.mostrarPopup?.('Faça login para importar um sistema.');
    const painel = document.getElementById('painel-importador-guia');
    if (!painel) return;
    painel.style.display = painel.style.display === 'block' ? 'none' : 'block';
    if (painel.style.display === 'block') painel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  global.MAMUS_IMPORTADOR_GUIA = { analisarTextoLocal, sanitizarProposta, extrairTextoPdf, aplicarProposta, status, LIMITE_ARQUIVO, LIMITE_TEXTO_IA };
  global.abrirImportadorGuia = abrirImportador;
  global.analisarGuiaLocal = analisarLocal;
  global.analisarGuiaComIA = analisarComIA;
  global.testarPersonagemImportado = testarPersonagem;
})(window);
