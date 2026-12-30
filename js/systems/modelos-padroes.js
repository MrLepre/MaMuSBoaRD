/* MaMuSBoaRD — Modelos padrões de sistema (D&D, Ordem Paranormal etc.).
 * Estrutura genérica própria, só nomes curtos de referência (atributos,
 * perícias, classes): nenhum texto de regra, descrição, tabela ou arte dos
 * livros. Modelo não oficial, sem afiliação. Nada é gravado no banco ao
 * abrir: o usuário revisa no builder e salva a cópia dele. */
(function (global) {
  'use strict';

  const slug = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'campo';
  const atr = (nome, sigla) => ({ nome, sigla, tipo: 'numero' });
  const rec = (nome, sigla) => ({ nome, sigla, tipo: 'numero' });
  const per = (nome, atributo) => ({ nome, atributo: atributo || '', tipo: 'numero' });
  const campo = (nome, tipo, secao, extra) => ({ nome, tipo, secao, ...(extra || {}) });

  function secoesDe(modelo) {
    const ids = (lista) => lista.map((x) => slug(x.nome));
    const porSecao = new Map();
    const empurrar = (titulo, colunas, lista) => { if (lista.length) porSecao.set(titulo, { titulo, colunas, campos: lista }); };
    empurrar('Recursos', 3, ids(modelo.recursos));
    empurrar('Atributos', 3, [...ids(modelo.atributos), ...ids(modelo.campos.filter((c) => c.secao === 'Atributos'))]);
    empurrar('Perícias', 3, ids(modelo.pericias));
    const ordem = ['Identidade e estilo', 'Combate', 'Magias e poderes', 'Evolução e estado', 'Registro'];
    const perfil = [];
    if (modelo.classes?.length) perfil.push('classe');
    modelo.campos.filter((c) => c.secao === 'Identidade e estilo').forEach((c) => perfil.push(slug(c.nome)));
    empurrar('Identidade e estilo', 2, perfil);
    ordem.slice(1).forEach((titulo) =>
      empurrar(titulo, 2, ids(modelo.campos.filter((c) => c.secao === titulo))));
    return [...porSecao.values()];
  }

  const MODELOS = [
    {
      id: 'dnd5e', nome: 'D&D 5e', dados: ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'],
      resumo: 'Atributos clássicos, perícias, salvaguardas, espaços de magia e testes contra a morte.',
      atributos: [atr('Força', 'FOR'), atr('Destreza', 'DES'), atr('Constituição', 'CON'), atr('Inteligência', 'INT'), atr('Sabedoria', 'SAB'), atr('Carisma', 'CAR')],
      recursos: [rec('Pontos de vida', 'PV'), rec('Pontos de vida temporários', 'PVT'), rec('Dados de vida restantes', 'DV')],
      pericias: [
        per('Acrobacia', 'Destreza'), per('Arcanismo', 'Inteligência'), per('Atletismo', 'Força'),
        per('Atuação', 'Carisma'), per('Enganação', 'Carisma'), per('Furtividade', 'Destreza'),
        per('História', 'Inteligência'), per('Intimidação', 'Carisma'), per('Intuição', 'Sabedoria'),
        per('Investigação', 'Inteligência'), per('Lidar com Animais', 'Sabedoria'), per('Medicina', 'Sabedoria'),
        per('Natureza', 'Inteligência'), per('Percepção', 'Sabedoria'), per('Persuasão', 'Carisma'),
        per('Prestidigitação', 'Destreza'), per('Religião', 'Inteligência'), per('Sobrevivência', 'Sabedoria')
      ],
      classes: ['Bárbaro', 'Bardo', 'Bruxo', 'Clérigo', 'Druida', 'Feiticeiro', 'Guerreiro', 'Ladino', 'Mago', 'Monge', 'Paladino', 'Patrulheiro'],
      campos: [
        campo('Mod. de Força', 'numero', 'Atributos', { calculado: true, formula: 'piso((FOR-10)/2)' }),
        campo('Mod. de Destreza', 'numero', 'Atributos', { calculado: true, formula: 'piso((DES-10)/2)' }),
        campo('Mod. de Constituição', 'numero', 'Atributos', { calculado: true, formula: 'piso((CON-10)/2)' }),
        campo('Mod. de Inteligência', 'numero', 'Atributos', { calculado: true, formula: 'piso((INT-10)/2)' }),
        campo('Mod. de Sabedoria', 'numero', 'Atributos', { calculado: true, formula: 'piso((SAB-10)/2)' }),
        campo('Mod. de Carisma', 'numero', 'Atributos', { calculado: true, formula: 'piso((CAR-10)/2)' }),
        campo('Raça / espécie', 'texto', 'Identidade e estilo'),
        campo('Antecedente', 'texto', 'Identidade e estilo'),
        campo('Alinhamento', 'select', 'Identidade e estilo', { opcoes: ['Leal e Bom', 'Neutro e Bom', 'Caótico e Bom', 'Leal e Neutro', 'Neutro', 'Caótico e Neutro', 'Leal e Mau', 'Neutro e Mau', 'Caótico e Mau'] }),
        campo('Experiência', 'numero', 'Identidade e estilo'),
        campo('Classe de armadura', 'numero', 'Combate'),
        campo('Iniciativa', 'numero', 'Combate'),
        campo('Deslocamento', 'texto', 'Combate', { placeholder: 'Ex.: 9 m' }),
        campo('Bônus de proficiência', 'numero', 'Combate'),
        campo('Percepção passiva', 'numero', 'Combate'),
        campo('Salvaguarda de Força', 'checkbox', 'Combate'),
        campo('Salvaguarda de Destreza', 'checkbox', 'Combate'),
        campo('Salvaguarda de Constituição', 'checkbox', 'Combate'),
        campo('Salvaguarda de Inteligência', 'checkbox', 'Combate'),
        campo('Salvaguarda de Sabedoria', 'checkbox', 'Combate'),
        campo('Salvaguarda de Carisma', 'checkbox', 'Combate'),
        campo('Inspiração', 'checkbox', 'Combate'),
        campo('Testes contra a morte — sucessos', 'numero', 'Combate'),
        campo('Testes contra a morte — falhas', 'numero', 'Combate'),
        campo('Ataques e conjuração', 'area', 'Combate', { placeholder: 'Arma, bônus de ataque e dano, um por linha' }),
        campo('Atributo de conjuração', 'select', 'Magias e poderes', { opcoes: ['Inteligência', 'Sabedoria', 'Carisma'] }),
        campo('CD de magia', 'numero', 'Magias e poderes'),
        campo('Bônus de ataque mágico', 'numero', 'Magias e poderes'),
        campo('Truques', 'area', 'Magias e poderes', { placeholder: 'Um truque por linha' }),
        campo('Espaços de magia', 'area', 'Magias e poderes', { placeholder: 'Ex.: 1º círculo 4/4, 2º círculo 3/3' }),
        campo('Magias conhecidas / preparadas', 'area', 'Magias e poderes', { placeholder: 'Uma magia por linha' }),
        campo('Traços, talentos e características', 'area', 'Magias e poderes', { placeholder: 'Um por linha, resumido por você' }),
        campo('Idiomas e outras proficiências', 'area', 'Registro'),
        campo('Equipamentos e itens', 'area', 'Registro'),
        campo('Moedas', 'texto', 'Registro', { placeholder: 'Ex.: 120 po, 35 pp' }),
        campo('História do personagem', 'area', 'Registro'),
        campo('Anotações', 'area', 'Registro')
      ]
    },
    {
      id: 'ordem-paranormal', nome: 'Ordem Paranormal', dados: ['d20'],
      resumo: 'Cinco atributos, PV/PE/Sanidade, perícias de investigação e rituais.',
      atributos: [atr('Força', 'FOR'), atr('Agilidade', 'AGI'), atr('Intelecto', 'INT'), atr('Presença', 'PRE'), atr('Vigor', 'VIG')],
      recursos: [rec('Pontos de vida', 'PV'), rec('Pontos de esforço', 'PE'), rec('Sanidade', 'SAN')],
      pericias: [
        per('Acrobacia', 'Agilidade'), per('Adestramento', 'Presença'), per('Artes', 'Presença'),
        per('Atletismo', 'Força'), per('Atualidades', 'Intelecto'), per('Ciências', 'Intelecto'),
        per('Crime', 'Agilidade'), per('Diplomacia', 'Presença'), per('Enganação', 'Presença'),
        per('Fortitude', 'Vigor'), per('Furtividade', 'Agilidade'), per('Iniciativa', 'Agilidade'),
        per('Intimidação', 'Presença'), per('Intuição', 'Presença'), per('Investigação', 'Intelecto'),
        per('Luta', 'Força'), per('Medicina', 'Intelecto'), per('Ocultismo', 'Intelecto'),
        per('Percepção', 'Presença'), per('Pilotagem', 'Agilidade'), per('Pontaria', 'Agilidade'),
        per('Profissão', 'Intelecto'), per('Reflexos', 'Agilidade'), per('Religião', 'Presença'),
        per('Sobrevivência', 'Intelecto'), per('Tática', 'Intelecto'), per('Tecnologia', 'Intelecto'),
        per('Vontade', 'Presença')
      ],
      classes: ['Combatente', 'Especialista', 'Ocultista'],
      campos: [
        campo('Origem', 'texto', 'Identidade e estilo'),
        campo('Trilha', 'texto', 'Identidade e estilo'),
        campo('NEX', 'numero', 'Identidade e estilo', { placeholder: 'Ex.: 15' }),
        campo('Deslocamento', 'texto', 'Combate', { placeholder: 'Ex.: 9 m' }),
        campo('Defesa', 'numero', 'Combate'),
        campo('Proteção', 'texto', 'Combate'),
        campo('Resistências', 'area', 'Combate', { placeholder: 'Uma por linha' }),
        campo('Ataques', 'area', 'Combate', { placeholder: 'Arma, teste e dano, um por linha' }),
        campo('Rituais', 'area', 'Magias e poderes', { placeholder: 'Um ritual por linha, resumido por você' }),
        campo('Poderes', 'area', 'Magias e poderes', { placeholder: 'Um poder por linha' }),
        campo('Equipamentos e itens', 'area', 'Registro'),
        campo('História', 'area', 'Registro'),
        campo('Anotações', 'area', 'Registro')
      ]
    },
    {
      id: 'tormenta20', nome: 'Tormenta20', dados: ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'],
      resumo: 'Atributos clássicos, PV/PM, perícias, magias e poderes de Arton.',
      atributos: [atr('Força', 'FOR'), atr('Destreza', 'DES'), atr('Constituição', 'CON'), atr('Inteligência', 'INT'), atr('Sabedoria', 'SAB'), atr('Carisma', 'CAR')],
      recursos: [rec('Pontos de vida', 'PV'), rec('Pontos de mana', 'PM')],
      pericias: [
        per('Acrobacia', 'Destreza'), per('Adestramento', 'Carisma'), per('Atletismo', 'Força'),
        per('Atuação', 'Carisma'), per('Cavalgar', 'Destreza'), per('Conhecimento', 'Inteligência'),
        per('Cura', 'Sabedoria'), per('Diplomacia', 'Carisma'), per('Enganação', 'Carisma'),
        per('Fortitude', 'Constituição'), per('Furtividade', 'Destreza'), per('Guerra', 'Inteligência'),
        per('Iniciativa', 'Destreza'), per('Intimidação', 'Carisma'), per('Intuição', 'Sabedoria'),
        per('Investigação', 'Inteligência'), per('Jogatina', 'Carisma'), per('Ladinagem', 'Destreza'),
        per('Luta', 'Força'), per('Misticismo', 'Inteligência'), per('Nobreza', 'Inteligência'),
        per('Ofício', 'Inteligência'), per('Percepção', 'Sabedoria'), per('Pilotagem', 'Destreza'),
        per('Pontaria', 'Destreza'), per('Reflexos', 'Destreza'), per('Religião', 'Sabedoria'),
        per('Sobrevivência', 'Sabedoria'), per('Vontade', 'Sabedoria')
      ],
      classes: ['Arcanista', 'Bárbaro', 'Bardo', 'Bucaneiro', 'Caçador', 'Cavaleiro', 'Clérigo', 'Druida', 'Guerreiro', 'Inventor', 'Ladino', 'Lutador', 'Nobre', 'Paladino'],
      campos: [
        campo('Raça', 'texto', 'Identidade e estilo'),
        campo('Origem', 'texto', 'Identidade e estilo'),
        campo('Divindade', 'texto', 'Identidade e estilo'),
        campo('Defesa', 'numero', 'Combate'),
        campo('Deslocamento', 'texto', 'Combate', { placeholder: 'Ex.: 9 m' }),
        campo('Ataques', 'area', 'Combate', { placeholder: 'Arma, bônus de ataque e dano, um por linha' }),
        campo('Magias', 'area', 'Magias e poderes', { placeholder: 'Uma magia por linha' }),
        campo('Poderes e habilidades', 'area', 'Magias e poderes', { placeholder: 'Um por linha, resumido por você' }),
        campo('Equipamentos e itens', 'area', 'Registro'),
        campo('Tibares', 'numero', 'Registro'),
        campo('História', 'area', 'Registro'),
        campo('Anotações', 'area', 'Registro')
      ]
    },
    {
      id: 'cthulhu7e', nome: 'Chamado de Cthulhu 7e', dados: ['d4', 'd6', 'd10', 'd100'],
      resumo: 'Percentuais, Sanidade, Sorte, ocupação e perícias de investigação.',
      atributos: [atr('Força', 'FOR'), atr('Constituição', 'CON'), atr('Tamanho', 'TAM'), atr('Destreza', 'DES'), atr('Aparência', 'APA'), atr('Inteligência', 'INT'), atr('Poder', 'POD'), atr('Educação', 'EDU')],
      recursos: [rec('Pontos de vida', 'PV'), rec('Pontos de magia', 'PM'), rec('Sanidade', 'SAN'), rec('Sorte', 'SOR')],
      pericias: [
        per('Antropologia'), per('Arqueologia'), per('Arremessar'), per('Arte / Ofício'),
        per('Avaliar'), per('Biblioteca'), per('Charlatanismo'), per('Ciência'),
        per('Contabilidade'), per('Direito'), per('Dirigir Automóvel'), per('Disfarce'),
        per('Eletricidade'), per('Encontrar'), per('Escalar'), per('Esquiva'),
        per('Furtividade'), per('História'), per('Intimidação'), per('Lábia'),
        per('Língua Nativa'), per('Lutar (Briga)'), per('Medicina'), per('Mundo Natural'),
        per('Natação'), per('Ocultismo'), per('Persuasão'), per('Primeiros Socorros'),
        per('Psicologia'), per('Rastrear')
      ],
      classes: [],
      campos: [
        campo('Ocupação', 'texto', 'Identidade e estilo'),
        campo('Idade', 'numero', 'Identidade e estilo'),
        campo('Local de nascimento', 'texto', 'Identidade e estilo'),
        campo('Local de residência', 'texto', 'Identidade e estilo'),
        campo('Nível de crédito', 'numero', 'Identidade e estilo'),
        campo('Bônus de dano', 'texto', 'Combate', { placeholder: 'Ex.: +1D4' }),
        campo('Corpo', 'numero', 'Combate'),
        campo('Movimento', 'numero', 'Combate'),
        campo('Ferimento grave', 'checkbox', 'Evolução e estado'),
        campo('Inconsciente', 'checkbox', 'Evolução e estado'),
        campo('Loucura temporária', 'checkbox', 'Evolução e estado'),
        campo('Loucura indefinida', 'checkbox', 'Evolução e estado'),
        campo('Armas', 'area', 'Combate', { placeholder: 'Arma, dano e alcance, uma por linha' }),
        campo('Equipamentos e itens', 'area', 'Registro'),
        campo('História', 'area', 'Registro'),
        campo('Anotações', 'area', 'Registro')
      ]
    }
  ];

  function propostaDoModelo(modelo) {
    return {
      nome: modelo.nome,
      descricao: `Modelo padrão não oficial, sem afiliação com os detentores do sistema. Estrutura genérica para você revisar e salvar a sua cópia.`,
      dados: modelo.dados, atributos: modelo.atributos, recursos: modelo.recursos,
      pericias: modelo.pericias, classes: modelo.classes, campos: modelo.campos,
      secoes: secoesDe(modelo),
      avisos: ['Modelo pronto: revise nomes e campos e salve a sua cópia. O modelo em si não é apagável nem fica duplicado no banco.'],
      fonte: 'modelo padrão ' + modelo.id, modelo: modelo.id
    };
  }

  function usarModeloPadrao(id) {
    const modelo = MODELOS.find((m) => m.id === id);
    if (!modelo) return;
    if (!global.usuarioAutenticado?.()) return global.mostrarPopup?.('Faça login para usar um modelo.');
    const aplicar = global.MAMUS_IMPORTADOR_GUIA?.aplicarProposta;
    if (!aplicar) return global.mostrarPopup?.('Importador indisponível agora. Recarregue a página.');
    aplicar(propostaDoModelo(modelo), 'modelo padrão ' + modelo.nome);
  }

  function renderizarModelos() {
    const lista = document.getElementById('lista-modelos-padroes');
    if (!lista || lista.dataset.pronto) return;
    lista.dataset.pronto = '1';
    const safe = global.escaparHTML || ((v) => String(v ?? ''));
    lista.innerHTML = MODELOS.map((m) => `
      <article class="modelo-padrao">
        <div class="modelo-padrao-texto">
          <h4>${safe(m.nome)} <span class="modelo-selo">modelo não oficial</span></h4>
          <p>${safe(m.resumo)}</p>
          <p class="modelo-meta">${m.atributos.length} atributos · ${m.recursos.length} recursos · ${m.pericias.length} perícias${m.classes.length ? ' · ' + m.classes.length + ' classes' : ''} · dados ${safe(m.dados.join(', '))}</p>
        </div>
        <button type="button" class="btn-secundario modelo-usar" data-modelo="${safe(m.id)}">Usar modelo</button>
      </article>`).join('');
    lista.querySelectorAll('[data-modelo]').forEach((botao) =>
      botao.addEventListener('click', () => usarModeloPadrao(botao.dataset.modelo)));
  }

  function abrirModelosPadroes() {
    if (!global.usuarioAutenticado?.()) return global.mostrarPopup?.('Faça login para ver os modelos.');
    const painel = document.getElementById('painel-modelos-padroes');
    if (!painel) return;
    renderizarModelos();
    painel.style.display = painel.style.display === 'block' ? 'none' : 'block';
    if (painel.style.display === 'block') painel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  global.MAMUS_MODELOS_PADROES = { MODELOS, propostaDoModelo, usarModeloPadrao, renderizarModelos };
  global.abrirModelosPadroes = abrirModelosPadroes;
  global.usarModeloPadrao = usarModeloPadrao;
})(window);
