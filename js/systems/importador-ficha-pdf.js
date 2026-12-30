/* MaMuSBoaRD — Importar ficha PDF editável (AcroForm).
 * Lê os campos do PDF no navegador (nome, tipo, padrão, opções) e propõe a
 * estrutura no builder para revisão. O arquivo não é guardado e nenhum
 * JavaScript embutido no PDF é executado: é só leitura de dicionários. */
(function (global) {
  'use strict';

  const LIMITE_ARQUIVO = 12 * 1024 * 1024;
  const textoLimpo = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const slug = (v) => textoLimpo(v, 60).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'campo';
  const chave = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '');

  async function inflar(bytes) {
    if (typeof DecompressionStream === 'undefined') return null;
    for (const formato of ['deflate', 'deflate-raw']) {
      try {
        const ds = new DecompressionStream(formato);
        const escritor = ds.writable.getWriter();
        escritor.write(bytes); escritor.close();
        const leitor = ds.readable.getReader();
        const partes = []; let total = 0;
        for (;;) {
          const { done, value } = await leitor.read();
          if (done) break;
          partes.push(value); total += value.length;
          if (total > 32 * 1024 * 1024) return null;
        }
        const saida = new Uint8Array(total); let pos = 0;
        partes.forEach((p) => { saida.set(p, pos); pos += p.length; });
        return saida;
      } catch (_) { /* tenta o próximo formato */ }
    }
    return null;
  }

  function decodificarLiteral(s) {
    const bytes = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '\\' && i + 1 < s.length) {
        const n = s[++i];
        if (/[0-7]/.test(n)) {
          let oct = n;
          while (oct.length < 3 && /[0-7]/.test(s[i + 1] || '')) oct += s[++i];
          bytes.push(parseInt(oct, 8));
        } else bytes.push({ n: 10, r: 13, t: 9, b: 8, f: 12 }[n] ?? n.charCodeAt(0));
      } else bytes.push(c.charCodeAt(0) & 0xff);
    }
    return decodificarBytes(bytes);
  }

  function decodificarBytes(bytes) {
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      let s = '';
      for (let i = 2; i + 1 < bytes.length; i += 2) s += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      return s;
    }
    return new TextDecoder('latin1').decode(new Uint8Array(bytes));
  }

  function decodificarHex(hex) {
    const limpo = hex.replace(/\s/g, '');
    const bytes = [];
    for (let i = 0; i + 1 < limpo.length; i += 2) bytes.push(parseInt(limpo.slice(i, i + 2), 16));
    return decodificarBytes(bytes);
  }

  /* Valor de uma chave do dicionário: literal, hex, nome, número ou array. */
  function valorChave(dict, chaveNome) {
    const re = new RegExp('/' + chaveNome + '\\b\\s*');
    const m = re.exec(dict);
    if (!m) return null;
    let i = m.index + m[0].length;
    const resto = dict.slice(i);
    if (resto[0] === '(') {
      let profundidade = 1; let j = 1;
      while (j < resto.length && profundidade > 0) {
        if (resto[j] === '\\') j++;
        else if (resto[j] === '(') profundidade++;
        else if (resto[j] === ')') profundidade--;
        j++;
      }
      return { tipo: 'texto', valor: decodificarLiteral(resto.slice(1, j - 1)) };
    }
    if (resto[0] === '<' && resto[1] !== '<') {
      const fim = resto.indexOf('>');
      return { tipo: 'texto', valor: decodificarHex(resto.slice(1, fim)) };
    }
    if (resto[0] === '/') {
      const nome = resto.match(/^\/([^\s/<>()[\]{}%]+)/);
      return { tipo: 'nome', valor: nome ? nome[1].replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) : '' };
    }
    if (resto[0] === '[') {
      let profundidade = 1; let j = 1;
      while (j < resto.length && profundidade > 0) {
        if (resto[j] === '\\') j++;
        else if (resto[j] === '(') { let p = 1; j++; while (j < resto.length && p > 0) { if (resto[j] === '\\') j++; else if (resto[j] === '(') p++; else if (resto[j] === ')') p--; j++; } continue; }
        else if (resto[j] === '[') profundidade++;
        else if (resto[j] === ']') profundidade--;
        j++;
      }
      return { tipo: 'array', valor: resto.slice(0, j) };
    }
    const ref = resto.match(/^(\d+)\s+\d+\s+R\b/);
    if (ref) return { tipo: 'ref', valor: Number(ref[1]) };
    const numero = resto.match(/^-?\d+(?:\.\d+)?/);
    if (numero) return { tipo: 'numero', valor: Number(numero[0]) };
    return null;
  }

  function opcoesDoArray(arrayTexto) {
    const opcoes = [];
    const re = /\((?:\\.|[^\\()])*\)|<([0-9A-Fa-f\s]+)>|\/([^\s/<>()[\]{}%]+)/g;
    let m;
    const itens = [];
    while ((m = re.exec(arrayTexto || '')) && itens.length < 120) {
      if (m[0][0] === '(') itens.push(decodificarLiteral(m[0].slice(1, -1)));
      else if (m[1]) itens.push(decodificarHex(m[1]));
      else if (m[2]) itens.push(m[2]);
    }
    // /Opt pode ser [(export)(exibição) ...]: fica a exibição.
    const pares = /\[\s*\(/.test(arrayTexto || '') && itens.length >= 2 && itens.length % 2 === 0
      && (arrayTexto.match(/\[/g) || []).length > 1;
    for (let i = pares ? 1 : 0; i < itens.length; i += pares ? 2 : 1) {
      const nome = textoLimpo(itens[i], 60);
      if (nome && !opcoes.includes(nome)) opcoes.push(nome);
    }
    return opcoes.slice(0, 60);
  }

  function primeiroDict(corpo) {
    const inicio = corpo.indexOf('<<');
    if (inicio < 0) return '';
    let profundidade = 0;
    for (let i = inicio; i < corpo.length - 1; i++) {
      if (corpo[i] === '(') { let p = 1; i++; while (i < corpo.length && p > 0) { if (corpo[i] === '\\') i++; else if (corpo[i] === '(') p++; else if (corpo[i] === ')') p--; i++; } i--; continue; }
      if (corpo[i] === '<' && corpo[i + 1] === '<') { profundidade++; i++; }
      else if (corpo[i] === '>' && corpo[i + 1] === '>') { profundidade--; i++; if (!profundidade) return corpo.slice(inicio, i + 1); }
    }
    return corpo.slice(inicio);
  }

  async function coletarObjetos(bytes) {
    const latin = new TextDecoder('latin1').decode(bytes);
    const objetos = new Map();
    let sintetico = 900000;
    const guardar = (numero, corpo) => { if (corpo && !objetos.has(numero)) objetos.set(numero, corpo); };

    for (const m of latin.matchAll(/(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g)) guardar(Number(m[1]), m[2]);

    const reStream = /stream\r?\n/g;
    let m; let fluxos = 0;
    while ((m = reStream.exec(latin)) && fluxos < 600) {
      fluxos++;
      const inicioDados = m.index + m[0].length;
      const fim = latin.indexOf('endstream', inicioDados);
      if (fim < 0) break;
      let fimDados = fim;
      while (fimDados > inicioDados && /[\r\n]/.test(latin[fimDados - 1])) fimDados--;
      const cabecalho = latin.slice(Math.max(0, m.index - 900), m.index);
      const dict = primeiroDict(cabecalho.slice(cabecalho.lastIndexOf('obj')));
      let dados = bytes.slice(inicioDados, fimDados);
      if (/FlateDecode/.test(dict)) dados = await inflar(dados) || dados;
      const conteudo = new TextDecoder('latin1').decode(dados);
      if (/\/ObjStm\b/.test(dict)) {
        const first = Number((dict.match(/\/First\s+(\d+)/) || [])[1] || 0);
        const cab = conteudo.slice(0, first).trim().split(/\s+/).map(Number);
        for (let i = 0; i + 1 < cab.length; i += 2) {
          const numero = cab[i]; const desloc = cab[i + 1];
          const proximo = i + 3 < cab.length ? cab[i + 3] : conteudo.length - first;
          guardar(numero, conteudo.slice(first + desloc, first + proximo));
        }
      } else if (/\/FT\s*\//.test(conteudo)) {
        guardar(sintetico++, conteudo);
      }
      reStream.lastIndex = fim + 9;
    }
    return { objetos, latin };
  }

  async function extrairCamposPdf(entrada) {
    const bytes = ArrayBuffer.isView(entrada) ? new Uint8Array(entrada.buffer, entrada.byteOffset, entrada.byteLength) : new Uint8Array(await entrada.arrayBuffer());
    const { objetos, latin } = await coletarObjetos(bytes);
    const dicts = new Map();
    objetos.forEach((corpo, numero) => dicts.set(numero, primeiroDict(corpo)));

    const tituloBruto = (latin.match(/\/Title\s*(\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>)/) || [])[1] || '';
    const titulo = tituloBruto
      ? textoLimpo(tituloBruto[0] === '(' ? decodificarLiteral(tituloBruto.slice(1, -1)) : decodificarHex(tituloBruto.slice(1, -1)), 100)
      : '';

    const refDe = (dict, nome) => {
      const v = valorChave(dict, nome);
      return v?.tipo === 'ref' ? v.valor : null;
    };
    const textoDe = (dict, nome) => {
      const v = valorChave(dict, nome);
      return v && (v.tipo === 'texto' || v.tipo === 'nome') ? v.valor : '';
    };

    // Widgets filhos: opções de radio pelo /AS e estado marcado.
    const opcoesFilhos = new Map();
    dicts.forEach((dict) => {
      if (!/\/Widget\b/.test(dict)) return;
      const pai = refDe(dict, 'Parent');
      const estado = textoDe(dict, 'AS');
      if (pai && estado && estado !== 'Off') {
        if (!opcoesFilhos.has(pai)) opcoesFilhos.set(pai, []);
        const lista = opcoesFilhos.get(pai);
        if (!lista.includes(estado)) lista.push(estado);
      }
    });

    const campos = [];
    const ignorados = { semNome: 0, botao: 0, assinatura: 0 };
    dicts.forEach((dict, numero) => {
      let ft = textoDe(dict, 'FT');
      let nome = textoDe(dict, 'T');
      let atual = dict; let pai = refDe(dict, 'Parent'); let voltas = 0;
      let ffHerdado = valorChave(dict, 'Ff')?.valor;
      const partesNome = nome ? [nome] : [];
      while (pai && dicts.has(pai) && voltas++ < 8) {
        atual = dicts.get(pai);
        if (!ft) ft = textoDe(atual, 'FT');
        if (ffHerdado === undefined) ffHerdado = valorChave(atual, 'Ff')?.valor;
        const nomePai = textoDe(atual, 'T');
        if (nomePai) partesNome.unshift(nomePai);
        pai = refDe(atual, 'Parent');
      }
      if (!ft) return;
      if (ft === 'Sig') { ignorados.assinatura++; return; }
      const ff = Number(ffHerdado ?? 0);
      if (ft === 'Btn' && (ff & 65536)) { ignorados.botao++; return; }
      if (!partesNome.length) { ignorados.semNome++; return; }
      const valor = valorChave(dict, 'V') || valorChave(dict, 'DV');
      const opt = valorChave(dict, 'Opt');
      campos.push({
        nomeCompleto: partesNome.join('.'),
        nome: partesNome[partesNome.length - 1],
        rotulo: textoDe(dict, 'TU'),
        ft, ff,
        valor: valor && (valor.tipo === 'texto' || valor.tipo === 'nome' || valor.tipo === 'numero') ? String(valor.valor) : '',
        opcoes: opt?.tipo === 'array' ? opcoesDoArray(opt.valor) : (opcoesFilhos.get(numero) || [])
      });
    });

    // Mesmo campo repetido em várias páginas/widgets: um só, opções unidas.
    const porNome = new Map();
    campos.forEach((c) => {
      const existente = porNome.get(c.nomeCompleto);
      if (!existente) porNome.set(c.nomeCompleto, c);
      else c.opcoes.forEach((o) => { if (!existente.opcoes.includes(o)) existente.opcoes.push(o); });
    });
    return { campos: [...porNome.values()].slice(0, 400), titulo, ignorados };
  }

  const ATRIBUTOS = {
    str: ['Força', 'FOR'], forca: ['Força', 'FOR'], strength: ['Força', 'FOR'],
    dex: ['Destreza', 'DES'], destreza: ['Destreza', 'DES'], dexterity: ['Destreza', 'DES'],
    con: ['Constituição', 'CON'], constituicao: ['Constituição', 'CON'], constitution: ['Constituição', 'CON'],
    int: ['Inteligência', 'INT'], inteligencia: ['Inteligência', 'INT'], intelligence: ['Inteligência', 'INT'],
    intelecto: ['Inteligência', 'INT'],
    wis: ['Sabedoria', 'SAB'], sabedoria: ['Sabedoria', 'SAB'], wisdom: ['Sabedoria', 'SAB'],
    cha: ['Carisma', 'CAR'], carisma: ['Carisma', 'CAR'], charisma: ['Carisma', 'CAR'],
    agi: ['Agilidade', 'AGI'], agilidade: ['Agilidade', 'AGI'],
    pre: ['Presença', 'PRE'], presenca: ['Presença', 'PRE'],
    vig: ['Vigor', 'VIG'], vigor: ['Vigor', 'VIG'],
    tam: ['Tamanho', 'TAM'], tamanho: ['Tamanho', 'TAM'],
    apa: ['Aparência', 'APA'], aparencia: ['Aparência', 'APA'],
    pod: ['Poder', 'POD'], poder: ['Poder', 'POD'],
    edu: ['Educação', 'EDU'], educacao: ['Educação', 'EDU']
  };
  const PERICIAS = {
    acrobatics: 'Acrobacia', acrobacia: 'Acrobacia', animalhandling: 'Lidar com Animais',
    arcana: 'Arcanismo', arcanismo: 'Arcanismo', athletics: 'Atletismo', atletismo: 'Atletismo',
    deception: 'Enganação', enganacao: 'Enganação', history: 'História', historia: 'História',
    insight: 'Intuição', intuicao: 'Intuição', intimidation: 'Intimidação', intimidacao: 'Intimidação',
    investigation: 'Investigação', investigacao: 'Investigação', medicine: 'Medicina', medicina: 'Medicina',
    nature: 'Natureza', natureza: 'Natureza', perception: 'Percepção', percepcao: 'Percepção',
    performance: 'Atuação', atuacao: 'Atuação', persuasion: 'Persuasão', persuasao: 'Persuasão',
    religion: 'Religião', religiao: 'Religião', sleightofhand: 'Prestidigitação',
    stealth: 'Furtividade', furtividade: 'Furtividade', survival: 'Sobrevivência', sobrevivencia: 'Sobrevivência',
    ocultismo: 'Ocultismo', investigacao2: 'Investigação', luta: 'Luta', pontaria: 'Pontaria',
    fortitude: 'Fortitude', reflexos: 'Reflexos', vontade: 'Vontade', crime: 'Crime',
    diplomacia: 'Diplomacia', tecnologia: 'Tecnologia', tatica: 'Tática', pilotagem: 'Pilotagem'
  };

  function humanizar(bruto) {
    const limpo = String(bruto || '')
      .replace(/[_-]+/g, ' ')
      .replace(/([a-zà-ÿ])([A-ZÀ-Ý])/g, '$1 $2')
      .replace(/([A-ZÀ-Ý]+)([A-ZÀ-Ý][a-zà-ÿ])/g, '$1 $2')
      .replace(/\s+/g, ' ').trim();
    return limpo ? limpo.charAt(0).toUpperCase() + limpo.slice(1) : '';
  }

  function classificar(campoPdf) {
    const rotulo = textoLimpo(campoPdf.rotulo, 60);
    const base = rotulo && /[a-zà-ÿ]{3}/i.test(rotulo) ? rotulo : campoPdf.nome;
    const k = chave(base);
    const kNome = chave(campoPdf.nome);
    const nome = humanizar(base);

    if (/^(charactername|nome|nomedopersonagem|playername|nomedojogador|level|nivel|classlevelnivel)$/.test(kNome)
      || /^(nome|n[íi]vel)$/i.test(nome))
      return { grupo: 'ignorar', motivo: 'identidade fixa da ficha (nome/nível já existem)' };
    if (/^checkbox\d*$/.test(kNome) && !rotulo)
      return { grupo: 'ignorar', motivo: 'caixinha sem nome legível no PDF' };

    const atributo = ATRIBUTOS[k] || ATRIBUTOS[kNome];
    if (atributo && campoPdf.ft === 'Tx') return { grupo: 'atributos', nome: atributo[0], sigla: atributo[1], tipo: 'numero' };
    const mod = kNome.match(/^(str|dex|con|int|wis|cha)mod$/);
    if (mod) return { grupo: 'campos', nome: 'Mod. de ' + ATRIBUTOS[mod[1]][0], tipo: 'numero', secao: 'Atributos' };
    if (PERICIAS[k] || PERICIAS[kNome]) return { grupo: 'pericias', nome: PERICIAS[k] || PERICIAS[kNome], tipo: 'numero' };

    if (/^(hpmax|hpcurrent|hp|pv|pontosdevida|hitpoints|vida|mana|pm|pontosdemana|sanidade|sanity|san|sorte|luck|esforco|pontosdeesforco|pe|aura|folego|energia|estamina)$/.test(kNome)
      || /\b(pontos? de vida|pontos? de mana|sanidade|pontos? de esfor[çc]o)\b/i.test(nome))
      return { grupo: 'recursos', nome: /hp|vida/i.test(nome + kNome) ? 'Pontos de vida' : nome, tipo: 'numero' };

    let secao = 'Registro';
    if (/classe|class|raca|race|especie|antecedente|background|alinhamento|alignment|origem|ocupacao|occupation|idade|age|experiencia|experience|xp|trilha|nex|faccao|faction|divindade|religiao do personagem/i.test(nome + ' ' + kNome)) secao = 'Identidade e estilo';
    else if (/\bac\b|armorclass|classedearmadura|defesa|iniciativa|initiative|deslocamento|speed|proficiencia|proficiency|ataque|attack|arma|weapon|dano|damage|deathsaves|testescontraamorte|inspiracao|inspiration|protecao|resistencia/i.test(nome + ' ' + kNome)) secao = 'Combate';
    else if (/magia|spell|ritual|poder|habilidade|talento|feat|trait|caracteristica|truque|cantrip|espacosdemagia/i.test(nome + ' ' + kNome)) secao = 'Magias e poderes';
    else if (/equipamento|equipment|inventario|inventory|moeda|gold|item|tesouro|treasure/i.test(nome + ' ' + kNome)) secao = 'Registro';

    let tipo = 'texto';
    if (campoPdf.ft === 'Btn') tipo = (campoPdf.ff & 32768) && campoPdf.opcoes.length >= 2 ? 'select' : 'checkbox';
    else if (campoPdf.ft === 'Ch') tipo = campoPdf.opcoes.length >= 2 ? 'select' : 'texto';
    else if ((campoPdf.ff & 4096) || /historia|anotac|notas|notes|backstory|personalidade|personality|ideais|ideals|vinculos|bonds|defeitos|flaws|aparencia|appearance|magias|equipamentos|tracos|idiomas|proficiencias/i.test(nome)) tipo = 'area';
    else if (/mod|bonus|total|valor|pontos|idade|xp|experiencia|cd|dc|classe de armadura|iniciativa|defesa|nex|credito/i.test(nome) || /^-?\d+$/.test(campoPdf.valor)) tipo = 'numero';

    const nomes = {
      classlevel: 'Classe', classe: 'Classe', race: 'Raça / espécie', background: 'Antecedente',
      alignment: 'Alinhamento', experiencepoints: 'Experiência', ac: 'Classe de armadura',
      armorclass: 'Classe de armadura', initiative: 'Iniciativa', speed: 'Deslocamento',
      proficiencybonus: 'Bônus de proficiência', passiveperception: 'Percepção passiva',
      spellcastingability: 'Atributo de conjuração', spellsavedc: 'CD de magia',
      spellattackbonus: 'Bônus de ataque mágico', equipment: 'Equipamentos e itens',
      featuresandtraits: 'Traços e características', otherproficienciesandlanguages: 'Idiomas e outras proficiências',
      personalitytraits: 'Traços de personalidade', ideals: 'Ideais', bonds: 'Vínculos', flaws: 'Defeitos',
      characterbackstory: 'História do personagem', backstory: 'História do personagem', alliesandorganizations: 'Aliados e organizações',
      treasure: 'Tesouro', age: 'Idade', height: 'Altura', weight: 'Peso', eyes: 'Olhos', skin: 'Pele', hair: 'Cabelo'
    };
    return { grupo: 'campos', nome: nomes[kNome] || nome, tipo, secao, opcoes: campoPdf.opcoes };
  }

  /* Dado do sistema sai da ficha, nao de chute: titulo/campos citando
   * d100/percentual (Cthulhu) ou outro dado explicito vencem o padrao d20.
   * Sanidade+Sorte+Ocupacao juntas tambem denunciam percentual. */
  function detectarDados(camposPdf, titulo) {
    const texto = [titulo || '', ...(camposPdf || []).flatMap((c) => [c.nome, c.rotulo, c.valor])].join(' ');
    const achados = [...new Set([...texto.matchAll(/\bd(4|6|8|10|12|20|100)\b/gi)].map((m) => 'd' + m[1]))];
    const percentual = /\bd100\b|percentual|call of cthulhu|chamado de cthulhu/i.test(texto)
      || (/sanidade|sanity/i.test(texto) && /sorte|luck/i.test(texto) && /ocupa|occupation/i.test(texto));
    if (percentual && !achados.includes('d100')) achados.push('d100');
    if (!achados.length) return ['d20'];
    // d100 detectado nao pode ser engolido por um d20 generico citado junto
    return achados.includes('d100') ? achados.filter((d) => d !== 'd20') : achados;
  }

  function propostaDeCampos(camposPdf, titulo) {
    const proposta = { atributos: [], recursos: [], pericias: [], campos: [], classes: [], dados: detectarDados(camposPdf, titulo) };
    const vistos = new Set();
    const ignorados = [];
    const repetidos = new Map();

    // Campos numerados em série (Spell Name 1..30, Atk Name 1..3) viram uma
    // lista só, em vez de dezenas de caixinhas iguais na ficha.
    camposPdf.forEach((c) => {
      const m = chave(c.nome).match(/^(.*?[a-z])(\d+)$/);
      if (m && c.ft === 'Tx') {
        if (!repetidos.has(m[1])) repetidos.set(m[1], []);
        repetidos.get(m[1]).push(c);
      }
    });
    const colapsados = new Set();
    repetidos.forEach((lista, base) => {
      if (lista.length < 3) return;
      lista.forEach((c) => colapsados.add(c.nomeCompleto));
      const nomeBase = /spell/.test(base) ? 'Magias' : /atk|attack|weapon|arma/.test(base) ? 'Ataques'
        : humanizar(lista[0].nome.replace(/\d+$/, ''));
      const secao = /spell/.test(base) ? 'Magias e poderes' : /atk|attack|weapon|arma/.test(base) ? 'Combate' : 'Registro';
      const chaveNome = chave(nomeBase);
      if (!vistos.has(chaveNome)) {
        vistos.add(chaveNome);
        proposta.campos.push({ nome: nomeBase, tipo: 'area', secao, placeholder: 'Um por linha (' + lista.length + ' campos do PDF reunidos aqui)' });
      }
    });

    camposPdf.forEach((c) => {
      if (colapsados.has(c.nomeCompleto)) return;
      const destino = classificar(c);
      if (destino.grupo === 'ignorar') { ignorados.push(destino.motivo); return; }
      const chaveNome = chave(destino.nome);
      if (!destino.nome || vistos.has(chaveNome)) { ignorados.push('duplicado'); return; }
      vistos.add(chaveNome);
      const padrao = textoLimpo(c.valor, 40);
      const item = { nome: destino.nome, tipo: destino.tipo, sigla: destino.sigla || '', secao: destino.secao || '', opcoes: destino.opcoes || [] };
      if (padrao && !/^(off|yes|sim)$/i.test(padrao) && destino.tipo !== 'checkbox') item.valor_padrao = padrao;
      if (destino.tipo === 'checkbox' && /^(yes|sim|1|true)$/i.test(padrao)) item.valor_padrao = '1';
      proposta[destino.grupo].push(item);
    });

    const secoes = [];
    const ids = (lista) => lista.map((x) => slug(x.nome));
    const empurrar = (tituloSecao, colunas, lista) => { if (lista.length) secoes.push({ titulo: tituloSecao, colunas, campos: lista }); };
    empurrar('Recursos', 3, ids(proposta.recursos));
    empurrar('Atributos', 3, [...ids(proposta.atributos), ...ids(proposta.campos.filter((c) => c.secao === 'Atributos'))]);
    empurrar('Perícias', 3, ids(proposta.pericias));
    ['Identidade e estilo', 'Combate', 'Magias e poderes', 'Evolução e estado', 'Registro'].forEach((tituloSecao) =>
      empurrar(tituloSecao, 2, ids(proposta.campos.filter((c) => c.secao === tituloSecao))));

    const tituloLimpo = textoLimpo(titulo, 100);
    const tituloUtil = tituloLimpo && tituloLimpo.length >= 3 && !/^(untitled|sem t[íi]tulo|documento|ficha|character sheet)$/i.test(tituloLimpo)
      ? tituloLimpo : '';
    const contagemIgnorados = ignorados.length;
    return {
      ...proposta,
      nome: tituloUtil || 'Sistema da ficha PDF',
      descricao: 'Sistema criado a partir de ficha PDF editável importada. Revise os campos antes de salvar; o arquivo não foi guardado.',
      secoes,
      avisos: [
        `${camposPdf.length} campos editáveis lidos do PDF; ${proposta.atributos.length + proposta.recursos.length + proposta.pericias.length + proposta.campos.length} viraram campo da ficha` +
        (colapsados.size ? `, ${colapsados.size} campos em série reunidos em listas` : '') +
        (contagemIgnorados ? ` e ${contagemIgnorados} foram ignorados (nome/nível fixos, caixinha sem nome ou duplicado)` : '') + '.',
        tituloUtil ? '' : 'O PDF não traz título útil: renomeie o sistema na revisão.'
      ].filter(Boolean),
      fonte: 'ficha PDF editável'
    };
  }

  function status(mensagem, erro) {
    const el = document.getElementById('ficha-pdf-status');
    if (el) { el.textContent = mensagem; el.classList.toggle('erro', !!erro); }
  }

  async function analisarFichaPdf() {
    try {
      const arquivo = document.getElementById('ficha-pdf-arquivo')?.files?.[0];
      if (!document.getElementById('ficha-pdf-direitos')?.checked)
        throw new Error('Confirme que você tem direito de usar esta ficha na sua mesa.');
      if (!arquivo) throw new Error('Escolha o arquivo PDF da ficha editável.');
      if (arquivo.size > LIMITE_ARQUIVO) throw new Error('Arquivo acima de 12 MB. Envie uma ficha menor.');
      if (!/\.pdf$/i.test(arquivo.name || '') && arquivo.type !== 'application/pdf')
        throw new Error('Aqui entra só PDF editável. Para guia em texto, use Importar guia.');
      status('Lendo os campos editáveis da ficha neste aparelho…');
      const { campos, titulo } = await extrairCamposPdf(arquivo);
      if (!campos.length) {
        status('Este PDF não tem campos editáveis (é um PDF comum). Para transformar o conteúdo em sistema, use Importar guia com o texto/PDF do livro.', true);
        global.abrirImportadorGuia?.();
        return;
      }
      const visibilidade = document.getElementById('ficha-pdf-visibilidade')?.value;
      const destino = document.getElementById('importador-guia-visibilidade');
      if (destino && visibilidade) destino.value = visibilidade;
      const aplicar = global.MAMUS_IMPORTADOR_GUIA?.aplicarProposta;
      if (!aplicar) throw new Error('Importador indisponível agora. Recarregue a página.');
      aplicar(propostaDeCampos(campos, titulo), 'ficha PDF editável');
      status('Proposta pronta abaixo. Revise e só salve quando estiver certo. O arquivo não foi guardado.');
    } catch (e) { status(e.message || 'Não foi possível ler a ficha.', true); }
  }

  function abrirImportadorFichaPdf() {
    if (!global.usuarioAutenticado?.()) return global.mostrarPopup?.('Faça login para importar uma ficha.');
    const painel = document.getElementById('painel-importar-ficha-pdf');
    if (!painel) return;
    painel.style.display = painel.style.display === 'block' ? 'none' : 'block';
    if (painel.style.display === 'block') painel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  global.MAMUS_IMPORTADOR_FICHA_PDF = { extrairCamposPdf, propostaDeCampos, classificar, LIMITE_ARQUIVO };
  global.abrirImportadorFichaPdf = abrirImportadorFichaPdf;
  global.analisarFichaPdf = analisarFichaPdf;
})(window);
