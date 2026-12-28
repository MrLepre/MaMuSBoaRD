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
      opcoes: (Array.isArray(item?.opcoes) ? item.opcoes : []).map((x) => textoLimpo(x, 60)).filter(Boolean).slice(0, 60),
      formula: formulaSegura(item?.formula), calculado: !!item?.calculado && !!formulaSegura(item?.formula),
      rolagem: /^[0-9dD+\-*/().\sA-Za-zÀ-ÿ_]{0,60}$/.test(textoLimpo(item?.rolagem, 60)) ? textoLimpo(item?.rolagem, 60) : '',
      valor_maximo: textoLimpo(item?.valor_maximo, 20), ajuda: textoLimpo(item?.ajuda, 240)
    };
  }

  function sanitizarProposta(bruta, fonte) {
    const p = bruta && typeof bruta === 'object' ? bruta : {};
    const classes = listaLimpa(p.classes, 40, (x) => campoBase(x, 'texto')).map((x) => x.nome);
    const itens = listaLimpa(p.itens, 80, (x) => campoBase(x, 'texto')).map((x) => x.nome);
    const campos = listaLimpa(p.campos, 60, (x) => campoBase(x, x?.tipo || 'texto'));
    if (classes.length && !campos.some((c) => /classe|arquétipo|arquetipo/i.test(c.nome)))
      campos.unshift(campoBase({ nome: 'Classe', tipo: 'select', opcoes: classes }, 'select'));
    if (itens.length && !campos.some((c) => /equipamento|inventário|inventario|itens/i.test(c.nome)))
      campos.push(campoBase({ nome: 'Equipamentos e itens', tipo: 'area', ajuda: 'Sugestões do guia: ' + itens.slice(0, 20).join(', ') }, 'area'));
    const proposta = {
      nome: textoLimpo(p.nome, 100) || 'Sistema importado',
      descricao: textoLimpo(p.descricao, 500),
      dados: [...new Set((Array.isArray(p.dados) ? p.dados : []).map((d) => String(d).toLowerCase()).filter((d) => DADOS_VALIDOS.includes(d)))].slice(0, 7),
      atributos: listaLimpa(p.atributos, 40, (x) => campoBase(x, 'numero')),
      recursos: listaLimpa(p.recursos, 30, (x) => campoBase(x, 'numero')),
      pericias: listaLimpa(p.pericias, 80, (x) => campoBase(x, 'numero')),
      campos: campos.slice(0, 60), classes, itens,
      regras: (Array.isArray(p.regras) ? p.regras : []).map((x) => textoLimpo(x, 300)).filter(Boolean).slice(0, 40),
      avisos: (Array.isArray(p.avisos) ? p.avisos : []).map((x) => textoLimpo(x, 240)).filter(Boolean).slice(0, 12),
      fonte: textoLimpo(fonte || p.fonte, 120)
    };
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

  const SECOES = [
    ['atributos', /^(atributos?|attributes?|caracter[íi]sticas)\b/i],
    ['pericias', /^(per[íi]cias?|skills?|habilidades?)\b/i],
    ['recursos', /^(recursos?|pontos|resources?)\b/i],
    ['classes', /^(classes?|arqu[ée]tipos?|profiss[õo]es|origens?)\b/i],
    ['itens', /^(itens?|equipamentos?|armas?|armaduras?|invent[áa]rio)\b/i]
  ];

  function limparItemLista(linha) {
    let item = linha.replace(/^[\s>*#\-–—•·\d.)\]]+/, '').trim();
    item = item.split(/\s+(?:—|–|-)\s+|:\s+/)[0].replace(/\([^)]*\)/g, '').trim();
    if (item.length < 2 || item.length > 60 || /[.!?]$/.test(item)) return '';
    if (/^(o|a|os|as|um|uma|quando|se|para|com|sem)\b/i.test(item) && item.split(/\s+/).length > 4) return '';
    return item;
  }

  function analisarTextoLocal(texto, nomeArquivo) {
    const bruto = String(texto || '').slice(0, LIMITE_TEXTO);
    const linhas = bruto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const coletado = { atributos: [], pericias: [], recursos: [], classes: [], itens: [] };
    let secaoAtual = null;
    for (const linha of linhas) {
      const titulo = linha.replace(/^#+\s*/, '').replace(/:$/, '').trim();
      const achada = SECOES.find(([, re]) => re.test(titulo) && titulo.length <= 70);
      if (achada) {
        secaoAtual = achada[0];
        const depois = titulo.split(/[:—–-]/).slice(1).join(', ');
        depois.split(',').forEach((x) => { const i = limparItemLista(x); if (i) coletado[secaoAtual].push(i); });
        continue;
      }
      if (/^#{1,4}\s/.test(linha) || (/^[A-ZÀ-Ý0-9 /&-]{4,60}:?$/.test(linha) && linha === linha.toUpperCase())) { secaoAtual = null; continue; }
      if (!secaoAtual) continue;
      const partes = linha.includes(',') && !/^[-*•]/.test(linha) ? linha.split(',') : [linha];
      partes.forEach((parte) => { const i = limparItemLista(parte); if (i) coletado[secaoAtual].push(i); });
    }

    const dados = [...new Set([...bruto.matchAll(/\b(?:\d+)?d(4|6|8|10|12|20|100)\b/gi)].map((m) => 'd' + m[1]))];
    const conhecidos = [
      ['Força', 'FOR'], ['Destreza', 'DES'], ['Agilidade', 'AGI'], ['Constituição', 'CON'],
      ['Inteligência', 'INT'], ['Sabedoria', 'SAB'], ['Carisma', 'CAR'], ['Vontade', 'VON'], ['Percepção', 'PER']
    ];
    if (!coletado.atributos.length)
      coletado.atributos = conhecidos.filter(([nome]) => new RegExp('\\b' + nome + '\\b', 'i').test(bruto))
        .map(([nome, sigla]) => ({ nome, sigla }));
    const recursosConhecidos = [
      ['Vida', 'PV', /\b(pontos? de vida|vida|pv|hp)\b/i], ['Mana', 'MP', /\b(mana|mp)\b/i],
      ['Energia', 'EN', /\benergia\b/i], ['Sanidade', 'SAN', /\bsanidade\b/i], ['Fadiga', 'FAD', /\bfadiga\b/i]
    ];
    if (!coletado.recursos.length)
      coletado.recursos = recursosConhecidos.filter(([, , re]) => re.test(bruto)).map(([nome, sigla]) => ({ nome, sigla }));

    const regras = linhas.filter((l) => /=/.test(l) && /d\d+|atributo|modificador|bônus|bonus/i.test(l)).slice(0, 20);
    const tituloGuia = linhas.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, '')
      || textoLimpo(String(nomeArquivo || '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), 100)
      || 'Sistema importado';
    return sanitizarProposta({
      nome: tituloGuia,
      descricao: 'Sistema criado a partir de guia importado. Revise atributos, perícias, recursos e fórmulas antes de salvar.',
      dados, ...coletado, regras,
      campos: [{ nome: 'História', tipo: 'area' }, { nome: 'Anotações', tipo: 'area' }],
      avisos: ['Leitura local é heurística: confira cada campo. Nada do texto do guia será salvo, só esta estrutura.']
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
      pericias: p.pericias, campos: p.campos,
      especial: { importacao: { origem, fonte: p.fonte, classes: p.classes, itens: p.itens, regras: p.regras, importado_em: new Date().toISOString() } }
    });
    const visibilidade = document.getElementById('sistema-visibilidade');
    const escolha = document.getElementById('importador-guia-visibilidade')?.value;
    if (visibilidade && escolha) visibilidade.value = escolha;
    global.mudarEtapaBuilder?.(1);
    const resumo = `${p.atributos.length} atributos · ${p.recursos.length} recursos · ${p.pericias.length} perícias · ${p.classes.length} classes · ${p.itens.length} itens · dados ${p.dados.join(', ')}`;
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

  global.MAMUS_IMPORTADOR_GUIA = { analisarTextoLocal, sanitizarProposta, extrairTextoPdf, LIMITE_ARQUIVO, LIMITE_TEXTO_IA };
  global.abrirImportadorGuia = abrirImportador;
  global.analisarGuiaLocal = analisarLocal;
  global.analisarGuiaComIA = analisarComIA;
  global.testarPersonagemImportado = testarPersonagem;
})(window);
