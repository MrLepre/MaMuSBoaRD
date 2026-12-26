/* MaMuSBoaRD — Luvas & Dragões: Guia do Player (público, estático).
   Recriação pública e simples do cofre "Luvas & Dragões" para a mesa.
   Fontes: Atlas corrigido de Elarion (19/12/2026), GUIA-ELARION.html,
   configuração pública do sistema Elarion no app e ficha-elarion.html.
   Sem segredo de mestre: nada de trama oculta, fraqueza, loot ou sessão
   futura. Conteúdo versionado no repo; não lê nota privada nem campanha. */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const CATEGORIAS = [
    { id: 'comece', rotulo: '🚀 Comece aqui' },
    { id: 'sistema', rotulo: '🎲 Sistema' },
    { id: 'reinos', rotulo: '🏰 Reinos e lugares' },
    { id: 'povos', rotulo: '🧬 Raças e povos' },
    { id: 'luvas', rotulo: '🧤 Luvas e joias' },
    { id: 'bestiario', rotulo: '📖 Bestiário' },
    { id: 'mapa', rotulo: '🗺️ Mapa' }
  ];

  /* corpo: linhas simples. [[id|texto]] vira link interno. */
  const PAGINAS = [
    // ---------- Comece aqui ----------
    { id: 'bem-vindo', cat: 'comece', titulo: 'Bem-vindo a Elarion', resumo: 'O que é Luvas & Dragões, em 1 minuto.',
      corpo: [
        'Elarion é um mundo de fantasia onde o poder mora nas **Joias Místicas** e nas **Luvas de Canalização**.',
        'Você joga com um personagem que usa uma Luva, coleta Joias e viaja entre reinos muito distantes uns dos outros, com florestas e terras selvagens no meio do caminho.',
        'No centro do mundo fica a [[vila-dos-cacadores|Vila dos Caçadores]], terra neutra onde todo mundo se encontra.',
        'Novo na mesa? Leia nesta ordem: [[como-jogar|Como jogar]], [[criar-personagem|Criar seu personagem]] e [[mapa-elarion|o Mapa]]. Só isso já te coloca no jogo.'
      ] },
    { id: 'como-jogar', cat: 'comece', titulo: 'Como jogar, sem complicar', resumo: 'Você diz o que quer fazer. O dado decide se deu certo.',
      corpo: [
        '1. O mestre descreve a cena: onde você está, quem está lá, o que está acontecendo.',
        '2. Você diz o que seu personagem tenta fazer, com suas palavras. Não precisa decorar regra para falar.',
        '3. Se houver risco de dar errado, o mestre pede um **teste**: você rola **2d10** e soma o atributo certo. Veja [[teste|como funciona o teste]].',
        '4. Deu certo ou não, a história continua. Errar também faz a história andar.',
        'Na mesa pelo MaMuSBoaRD: sua ficha fica em **Minha Ficha**, os dados em **Rolagens** e o mapa da luta em **Mapa Tático**. Você pode arrastar seu token no mapa.'
      ] },
    { id: 'criar-personagem', cat: 'comece', titulo: 'Criar seu personagem', resumo: 'Passo a passo curto, na ordem da ficha.',
      corpo: [
        '1. **Quem é você?** Nome, aparência e uma frase sobre o que seu personagem quer da vida.',
        '2. **Povo:** escolha entre [[povos|os povos de Elarion]] — humano, elfo, orc, khajiit, homem-lagarto, anão ou povo-fera.',
        '3. **Classe:** o jeito que você luta e usa poder. Veja [[classes|as classes]] e escolha a que combina com sua ideia.',
        '4. **Atributos:** distribua os pontos entre [[atributos|os 8 atributos]]. Comece com valor base 1 em cada um e suba os que importam para sua classe.',
        '5. **Luva e Joias:** sua [[luvas|Luva de Canalização]] e suas primeiras [[joias|Joias]] são o coração do personagem. Combine com o mestre as iniciais.',
        '6. **História curta:** de onde veio, quem conhece e o que procura. Três frases já bastam para começar.',
        'Travou em algum passo? Pergunte ao mestre antes da sessão. Ninguém precisa chegar sabendo tudo.'
      ] },
    { id: 'glossario', cat: 'comece', titulo: 'Palavras que você vai ouvir', resumo: 'Glossário rápido, sem jargão.',
      corpo: [
        '**CD** — o número que seu teste precisa alcançar ou passar.',
        '**Teste** — rolar 2d10 + atributo para tentar algo arriscado. Veja [[teste|Teste]].',
        '**Joia** — pedra de poder que sua Luva canaliza. Veja [[joias|Joias]].',
        '**Luva** — a Luva de Canalização, que liga você às Joias. Veja [[luvas|Luvas]].',
        '**Inspiração** — ponto de sorte, de 0 a 3. Veja [[inspiracao|Inspiração e Coração]].',
        '**Fadiga** — cansaço do corpo; esforço demais cobra preço. Veja [[recursos|Vida, fadiga e defesa]].',
        '**Token** — sua miniatura no mapa da mesa. Você pode arrastar o seu.',
        '**NPC** — personagem controlado pelo mestre.',
        '**Sessão** — cada encontro de jogo da campanha.'
      ] },

    // ---------- Sistema ----------
    { id: 'teste', cat: 'sistema', titulo: 'O teste: 2d10 + atributo', resumo: 'A regra que resolve quase tudo.',
      corpo: [
        'Quando algo pode dar errado, role **2d10** (dois dados de 10 lados), some o [[atributos|atributo]] que o mestre indicar e compare com a **CD** (dificuldade).',
        'Alcançou ou passou da CD: deu certo. Ficou abaixo: não deu — e a cena muda por causa disso.',
        'Exemplo: escalar um muro é Agilidade. Você rola 2d10, tira 7 e 5, soma AGI 3: total 15. Se a CD era 14, você subiu.',
        'Nem tudo pede teste. Coisa fácil ou sem risco, seu personagem simplesmente faz.'
      ] },
    { id: 'atributos', cat: 'sistema', titulo: 'Os 8 atributos', resumo: 'O que cada sigla da ficha quer dizer.',
      corpo: [
        '**FOR — Força:** bater, empurrar, carregar, quebrar.',
        '**CON — Constituição:** aguentar dano, veneno, cansaço e doença.',
        '**AGI — Agilidade:** rapidez, mira, equilíbrio, furtividade.',
        '**VON — Vontade:** resistir a medo, controle mental e pressão.',
        '**INT — Inteligência:** lembrar, entender, investigar, criar.',
        '**CAR — Carisma:** convencer, liderar, enganar, impressionar.',
        '**PER — Percepção:** notar o escondido, ouvir, rastrear.',
        '**FÉ — Fé:** ligação com o sagrado e com forças além do comum.',
        'Todo atributo começa em 1 e pode chegar a 5 na criação. Suba os que combinam com sua [[classes|classe]] e seu jeito de jogar.'
      ] },
    { id: 'recursos', cat: 'sistema', titulo: 'Vida, fadiga e defesa', resumo: 'O que te mantém de pé na luta.',
      corpo: [
        '**Vida (PV):** sua saúde. Chegou a zero, você caiu — o grupo precisa te socorrer.',
        '**Defesa (DF):** o quanto é difícil te acertar. Armadura e agilidade ajudam aqui.',
        '**Fadiga:** esforço cobra do corpo. Usar poder demais, correr sem parar e apanhar muito cansam; descansar recupera.',
        '**TF** é sua resistência total: **CON + VON + nível**. É o número usado quando algo tenta te derrubar de uma vez.',
        'Os valores exatos ficam calculados na sua ficha. Você só precisa olhar os números atuais durante a sessão.'
      ] },
    { id: 'inspiracao', cat: 'sistema', titulo: 'Inspiração e Dados de Coração', resumo: 'Seus pontos de virada heroica.',
      corpo: [
        '**Inspiração** vai de **0 a 3**. Você ganha jogando bem o personagem e gasta para virar um momento importante a seu favor, conforme o mestre orientar na mesa.',
        '**Dados de Coração** são 3 dados especiais do personagem. O **1d12** entra nos feitos quase impossíveis, aqueles que ninguém deveria conseguir — mas às vezes consegue.',
        'Guarde para a hora certa: inspiração gasta em bobagem faz falta na hora do aperto.'
      ] },
    { id: 'classes', cat: 'sistema', titulo: 'Classes: seu jeito de lutar', resumo: 'Oito caminhos principais, mais os portadores puros.',
      corpo: [
        '**Espadachim Rúnico** — espada e runas, técnica e precisão.',
        '**Guardião Prismático** — escudo do grupo, protege quem está atrás.',
        '**Arqueiro Elemental** — flechas carregadas com o poder das Joias.',
        '**Teurgo Cristalino** — magia e cura pelo brilho dos cristais.',
        '**Sombra Lapidada** — furtivo, rápido, aparece onde não devia.',
        '**Berserker do Núcleo** — fúria bruta canalizada pela Luva.',
        '**Bardo da Inspiração** — música, palavra e ânimo para o grupo.',
        '**Místico Mentalista** — mente afiada, poder sem tocar.',
        'Existem ainda os **portadores puros**, caminhos raros de quem dispensa o caminho comum: Punho Elemental, Condutor do Núcleo, Avatar do Vazio, Mestre da Luz Interior, Punho da Ruína e Tecedor Temporal. Fale com o mestre se um deles te chamou.',
        'Não existe classe “errada”. Escolha a que você vai se divertir interpretando toda semana.'
      ] },
    { id: 'progressao', cat: 'sistema', titulo: 'Subir de nível', resumo: 'XP, níveis 1 a 20 e evolução da Luva.',
      corpo: [
        'Você ganha **XP** jogando: vencendo desafios, resolvendo problemas e fazendo a história andar.',
        'Os níveis vão de **1 a 20**. Cada nível novo deixa seu personagem mais forte e abre espaço para evoluir a [[luvas|Luva]] e dominar [[joias|Joias]] maiores.',
        'A tabela de XP fica na ficha; o mestre avisa quando você sobe. Ao subir, combine com ele o que muda: atributo, habilidade ou evolução da Luva.'
      ] },

    // ---------- Reinos e lugares ----------
    { id: 'elarion', cat: 'reinos', titulo: 'Elarion em uma página', resumo: 'Sete reinos, uma vila neutra e muita terra selvagem.',
      corpo: [
        'Elarion tem **sete grandes reinos**, cada um de um povo, bem longe um do outro. Entre eles: florestas, montanhas e terras selvagens onde ninguém manda.',
        'No centro, na encruzilhada das estradas, fica a [[vila-dos-cacadores|Vila dos Caçadores]], neutra e aberta a todos.',
        'A leste fica o **Mar das Estrelas Silenciosas**; a oeste, o **Oceano da Vigília Cinzenta**; ao sul, o **Mar das Dunas** e o **Golfo das Cinzas**.',
        'O **Rio Véu-de-Prata** nasce nas terras de [[thordun|Thôrdun]], atravessa [[valenhall|Valenhall]] e a Vila, e deságua no mar do leste.',
        'Veja tudo de uma vez no [[mapa-elarion|Mapa de Elarion]].'
      ] },
    { id: 'vila-dos-cacadores', cat: 'reinos', titulo: 'Vila dos Caçadores', resumo: 'Terra neutra no centro do mundo. É aqui que a aventura costuma começar.',
      corpo: [
        'A Vila dos Caçadores não pertence a reino nenhum. É ponto de encontro de viajantes, caçadores, mercadores e aventureiros de todos os povos.',
        'Nela fica a **Aethel-Drasil**, a grande árvore que marca a encruzilhada central de Elarion.',
        'Para um personagem novo, a Vila é o lugar mais fácil de começar: tem trabalho, pousada, notícias de todos os reinos e gente procurando grupo.'
      ] },
    { id: 'valenhall', cat: 'reinos', titulo: 'Valenhall — reino dos humanos', resumo: 'Centro-oeste. Capital: Aurelia.',
      corpo: [
        'Valenhall fica no centro-oeste de Elarion e é o reino dos **humanos**. A capital é **Aurelia**.',
        'O Rio Véu-de-Prata atravessa suas terras a caminho da Vila dos Caçadores e do mar do leste, então estrada e rio trazem viajante o tempo todo.'
      ] },
    { id: 'elvanor', cat: 'reinos', titulo: 'Elvanor — reino dos elfos', resumo: 'Leste, perto do Mar das Estrelas Silenciosas. Capital: Sylvan-Thalass.',
      corpo: [
        'Elvanor fica no leste de Elarion e é o reino dos **elfos**. A capital é **Sylvan-Thalass**.',
        'É terra antiga e reservada: quem chega de fora é recebido com educação, mas confiança demora.'
      ] },
    { id: 'thordun', cat: 'reinos', titulo: 'Thôrdun — reino dos anões', resumo: 'Norte gelado e montanhoso. Capital nas montanhas.',
      corpo: [
        'Thôrdun fica no norte de Elarion e é o reino dos **anões**, entre montanhas e frio.',
        'É de lá que nasce o Rio Véu-de-Prata. Trabalho em pedra, metal e Joia é levado muito a sério por aqui.'
      ] },
    { id: 'zantal-gor', cat: 'reinos', titulo: "Zantal'Gor — homens-lagartos", resumo: "Sudeste. Capital: Xal'Zantar.",
      corpo: [
        "Zantal'Gor fica no sudeste de Elarion e é a terra dos **homens-lagartos**. A capital é **Xal'Zantar**.",
        'Calor, rios e pedra antiga marcam a região. Viajante despreparado sofre com o clima antes de sofrer com qualquer criatura.'
      ] },
    { id: 'magh-tar', cat: 'reinos', titulo: "Magh'Tar — reino dos orcs", resumo: 'Oeste, rumo ao Oceano da Vigília Cinzenta. Capital: Krag-Mûr.',
      corpo: [
        "Magh'Tar fica no oeste de Elarion e é o reino dos **orcs**. A capital é **Krag-Mûr**.",
        'Terra dura, de gente que respeita força e palavra dada. Quem chega mostrando respeito costuma ser bem recebido.'
      ] },
    { id: 'feralis', cat: 'reinos', titulo: 'Feralis — povo-fera', resumo: 'Sudoeste selvagem. Capital: Thal-Vara.',
      corpo: [
        'Feralis fica no sudoeste de Elarion e é a terra do **povo-fera**. A capital é **Thal-Vara**.',
        'Floresta e instinto mandam aqui. É o reino onde o lado animal de cada um aparece sem vergonha.'
      ] },
    { id: 'nym-sharra', cat: 'reinos', titulo: "Nym’Sharra — khajiits", resumo: "Sul, entre dunas e comércio. Capital: Sharr'Keth.",
      corpo: [
        "Nym’Sharra fica no sul de Elarion e é a terra dos **khajiits**. A capital é **Sharr'Keth**.",
        'Entre o Mar das Dunas e o Golfo das Cinzas, é terra de mercador, caravana e negociação. Preço fixo aqui é só o começo da conversa.'
      ] },
    { id: 'grag-thul', cat: 'reinos', titulo: "Grag'Thul — terra dos trolls", resumo: "Entre Thôrdun e Magh'Tar.",
      corpo: [
        "Grag'Thul é a terra dos **trolls**, entre as montanhas de [[thordun|Thôrdun]] e as terras de [[magh-tar|Magh'Tar]].",
        'Não é um dos sete grandes reinos, mas ninguém atravessa aquela região sem pensar duas vezes.'
      ] },

    // ---------- Povos ----------
    { id: 'povos', cat: 'povos', titulo: 'Os povos de Elarion', resumo: 'Sete povos jogáveis. Escolha pelo coração, não pelo número.',
      corpo: [
        '**Humanos** — de [[valenhall|Valenhall]]. Adaptáveis, espalhados por todo o mundo.',
        '**Elfos** — de [[elvanor|Elvanor]]. Longevos, precisos, ligados à terra antiga.',
        '**Anões** — de [[thordun|Thôrdun]]. Firmes como a montanha, mestres de pedra e metal.',
        '**Homens-lagartos** — de [[zantal-gor|Zantal’Gor]]. Resistentes ao calor e aos rios do sudeste.',
        '**Orcs** — de [[magh-tar|Magh’Tar]]. Fortes, diretos, de palavra pesada.',
        '**Povo-fera** — de [[feralis|Feralis]]. Instinto e sentidos aguçados.',
        '**Khajiits** — de [[nym-sharra|Nym’Sharra]]. Ágeis, negociadores natos do sul.',
        'As características de jogo de cada povo estão na ficha. Na dúvida entre dois, escolha o que você quer interpretar — o resto a gente ajusta na mesa.'
      ] },

    // ---------- Luvas e joias ----------
    { id: 'luvas', cat: 'luvas', titulo: 'A Luva de Canalização', resumo: 'Sua ligação com as Joias. Ela evolui com você.',
      corpo: [
        'A **Luva de Canalização** é o que permite ao seu personagem usar o poder das [[joias|Joias]]. Sem Luva, Joia é só pedra bonita.',
        'A Luva tem **fases de evolução**: conforme você sobe de nível e vive momentos marcantes, ela muda de forma e libera poder novo.',
        'Na ficha você registra a forma da Luva, o atributo dominante dela e o histórico de evolução. Capriche na descrição: a Luva é parte da identidade do personagem.'
      ] },
    { id: 'joias', cat: 'luvas', titulo: 'Joias: normais, ancestrais e míticas', resumo: '60 Joias no catálogo. Sem limite de quantidade.',
      corpo: [
        'O catálogo conhecido tem **60 Joias**: 20 **Normais**, 20 **Ancestrais** e 20 **Míticas**. Não há limite de quantas Joias seu personagem pode carregar — o limite é conseguir e dominar.',
        '**Normais:** Rubi Ígneo, Safira Gélida, Topázio Rúnico, Esmeralda Viva, Ônix Sombrio, Lápis-Lazúli, Citrino, Âmbar Solar, Opala Lunar, Ametista Mental, Jade Etérea, Coral Rubro, Cristal de Quartzo, Zircônio, Pérola Cinza, Espinélio, Granito Sagrado, Fluorita, Calcita e Obsidiana.',
        '**Ancestrais:** Rubi de Vulkar, Safira Glacial, Topázio Tempestuoso, Esmeralda Ancestral, Ônix do Vazio, Lazurita Tidal, Citrino Sísmico, Ametista Visionária, Jade Tempestuosa, Coral de Sangreal, Quartzo Vibrante, Zircônio Vivo, Pérola da Ilusão, Granito Celeste, Fluorita Intemporal, Calcita Vital, Obsidiana Negra, Olho de Onírica, Tectonita Viva e Prisma da Aurora.',
        '**Míticas:** Coração de Ignis, Lótus do Vazio, Crânio de Zaltor, Alma Estelar, Prisma da Criação, Relíquia Temporal, Raiz do Primeiro Mundo, Véu da Mente Total, Lamento de Astralis, Olho de Taric, Cálice da Entropia, Pedra do Fim, Gema da Origem, Nexo Celestial, Alma de um Dragão, Espelho de Thalor, Coroa do Juízo, Pluma de Seraphim, Cristal do Infinito e Essência Primordial.',
        'Joia mítica não se compra em feira: é lenda, conquista e história. Se uma aparecer na campanha, preste atenção.'
      ] },
    { id: 'oficios', cat: 'luvas', titulo: 'Ofícios do mundo das Joias', resumo: 'Trabalhos de quem vive de Joia e aventura.',
      corpo: [
        '**Caçadores de Dungeons** — entram em ruína e masmorra atrás de Joia e tesouro.',
        '**Caçadores de Dragões** — o ofício mais perigoso e mais famoso.',
        '**Curandeiros e Alquimistas de Joias** — tratam corpo e pedra.',
        '**Guardas e Protetores** — protegem caravana, vila e portador de Joia.',
        '**Mercadores de Joias** — compram, vendem e avaliam pedra em todo reino.',
        '**Iniciados e Aprendizes** — quem está aprendendo o caminho da Luva.',
        'Seu personagem pode ter um ofício além da [[classes|classe]]. Ajuda a ganhar a vida entre uma aventura e outra — e rende contato em cidade estranha.'
      ] },

    // ---------- Bestiário ----------
    { id: 'bestiario', cat: 'bestiario', titulo: 'Bestiário: o que se sabe', resumo: 'Criaturas conhecidas por região. Detalhe de luta é com o mestre.',
      corpo: [
        'O mundo é grande e cheio de criatura. O bestiário conhecido organiza as espécies por região de origem: **Altherion, Astra, Dragões, Frostheim, Humanóides, Kael’Thir, Sombrio-Etéreos e Zerathis**.',
        'Exemplos que qualquer caçador já ouviu falar: Lobo de Musgo, Raposa de Raiz, Esquilo Luminoso, Coruja das Nuvens Verdes, Javali de Casca e Aranha Cipó, das matas de Kael’Thir.',
        'Esta página é o que o povo sabe. Como ela luta e o que carrega você descobre jogando — ou perguntando a um caçador experiente na [[vila-dos-cacadores|Vila]].',
        'Regra de sobrevivência: criatura desconhecida, distância primeiro. Curiosidade sem plano vira lápide.'
      ] },

    // ---------- Mapa ----------
    { id: 'mapa-elarion', cat: 'mapa', titulo: 'Mapa de Elarion', resumo: 'Onde fica cada reino. Toque num nome para abrir a página.',
      corpo: [
        'Mapa simples para se localizar: norte em cima, reinos longe um do outro, [[vila-dos-cacadores|Vila dos Caçadores]] no centro.',
        'Viagem entre reinos leva dias ou semanas de estrada, com terra selvagem no meio. Planeje comida, montaria e companhia antes de sair.'
      ], mapa: true }
  ];

  const porId = id => PAGINAS.find(p => p.id === id) || null;
  function buscar(termo) {
    const t = norm(termo).trim();
    if (!t) return PAGINAS.slice();
    return PAGINAS.filter(p => norm(p.titulo + ' ' + p.resumo + ' ' + p.corpo.join(' ')).includes(t));
  }
  function citadosEm(id) {
    return PAGINAS.filter(p => p.id !== id && p.corpo.join(' ').includes('[[' + id));
  }
  function renderCorpo(pagina) {
    return pagina.corpo.map(linha => {
      let t = esc(linha);
      t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      t = t.replace(/\[\[([a-z0-9-]+)\|([^\]]+)\]\]/g, (todo, id, rotulo) =>
        porId(id) ? `<a href="#" class="guia-link" data-guia-abrir="${id}">${rotulo}</a>` : rotulo);
      return `<p>${t}</p>`;
    }).join('');
  }
  /* Mapa esquemático pelo Atlas: posições relativas, texto mínimo. */
  const LUGARES_MAPA = [
    { id: 'thordun', nome: 'Thôrdun', x: 50, y: 10 },
    { id: 'grag-thul', nome: "Grag'Thul", x: 30, y: 24 },
    { id: 'magh-tar', nome: "Magh'Tar", x: 12, y: 42 },
    { id: 'valenhall', nome: 'Valenhall', x: 32, y: 48 },
    { id: 'vila-dos-cacadores', nome: 'Vila dos Caçadores', x: 50, y: 52 },
    { id: 'elvanor', nome: 'Elvanor', x: 82, y: 42 },
    { id: 'feralis', nome: 'Feralis', x: 24, y: 78 },
    { id: 'nym-sharra', nome: "Nym’Sharra", x: 52, y: 86 },
    { id: 'zantal-gor', nome: "Zantal'Gor", x: 80, y: 76 }
  ];
  function renderMapa() {
    const pontos = LUGARES_MAPA.map(l =>
      `<button type="button" class="guia-mapa-ponto" style="left:${l.x}%;top:${l.y}%" data-guia-abrir="${l.id}" aria-label="Abrir ${esc(l.nome)}"><span class="guia-mapa-bolinha"></span>${esc(l.nome)}</button>`).join('');
    return `<div class="guia-mapa" role="group" aria-label="Mapa esquemático de Elarion">
      <span class="guia-mapa-mar guia-mapa-mar-oeste">Oceano da<br>Vigília Cinzenta</span>
      <span class="guia-mapa-mar guia-mapa-mar-leste">Mar das Estrelas<br>Silenciosas</span>
      <span class="guia-mapa-mar guia-mapa-mar-sul">Mar das Dunas · Golfo das Cinzas</span>
      <span class="guia-mapa-rio" aria-hidden="true"></span>
      <span class="guia-mapa-norte" aria-hidden="true">N ↑</span>
      ${pontos}
    </div>`;
  }

  /* ---------- interface ---------- */
  let catAtual = '';
  function montar() {
    const sec = document.getElementById('aba-luvas');
    if (!sec || sec.dataset.guiaLuvas) return !!sec;
    sec.dataset.guiaLuvas = '1';
    sec.innerHTML = `
      <h2>🧤 Luvas &amp; Dragões — Guia do Player</h2>
      <p class="texto-vazio">Tudo que player precisa saber para jogar em Elarion. Público para quem já joga e para quem vai entrar. Sem precisar de campanha.</p>
      <div id="guia-luvas-lista-tela">
        <input id="guia-luvas-busca" class="cofre-busca-grande" placeholder="🔎 Procurar no guia… (ex.: joia, elfo, teste)" aria-label="Procurar no guia">
        <div class="guia-cats" role="group" aria-label="Categorias do guia">
          <button type="button" class="cofre-chip cofre-chip-grande ativo" data-guia-cat="">Tudo</button>
          ${CATEGORIAS.map(c => `<button type="button" class="cofre-chip cofre-chip-grande" data-guia-cat="${c.id}">${c.rotulo}</button>`).join('')}
        </div>
        <div id="guia-luvas-lista" class="cofre-lista"></div>
        <button type="button" class="btn-secundario cofre-mapa-btn" id="guia-luvas-mapa-notas">🕸️ Ver mapa das páginas</button>
        <div id="guia-luvas-grafo" style="display:none">
          <p class="texto-vazio">Cada bolinha é uma página. Linha entre bolinhas = páginas ligadas. Toque numa bolinha para abrir.</p>
          <canvas id="guia-luvas-canvas" height="420" aria-label="Mapa das páginas do guia"></canvas>
        </div>
      </div>
      <div id="guia-luvas-pagina-tela" style="display:none">
        <div class="cofre-nota-topo">
          <button type="button" class="btn-secundario cofre-voltar" id="guia-luvas-voltar">← Todas as páginas</button>
          <button type="button" class="btn-secundario cofre-voltar" id="guia-luvas-copiar">🔗 Copiar link desta página</button>
        </div>
        <article id="guia-luvas-artigo" class="guia-artigo"></article>
      </div>`;
    sec.querySelector('#guia-luvas-busca').addEventListener('input', renderLista);
    sec.querySelectorAll('[data-guia-cat]').forEach(b => b.addEventListener('click', () => {
      catAtual = b.dataset.guiaCat;
      sec.querySelectorAll('[data-guia-cat]').forEach(x => x.classList.toggle('ativo', x === b));
      renderLista();
    }));
    sec.querySelector('#guia-luvas-voltar').addEventListener('click', () => mostrarLista());
    sec.querySelector('#guia-luvas-mapa-notas').addEventListener('click', () => {
      const g = sec.querySelector('#guia-luvas-grafo');
      const abrir = g.style.display === 'none';
      g.style.display = abrir ? '' : 'none';
      if (abrir) desenharGrafo();
    });
    sec.addEventListener('click', ev => {
      const abrir = ev.target.closest('[data-guia-abrir]');
      if (abrir) { ev.preventDefault(); abrirPagina(abrir.dataset.guiaAbrir); }
    });
    renderLista();
    return true;
  }
  function renderLista() {
    const lista = document.getElementById('guia-luvas-lista');
    if (!lista) return;
    const termo = document.getElementById('guia-luvas-busca')?.value || '';
    let paginas = buscar(termo);
    if (catAtual) paginas = paginas.filter(p => p.cat === catAtual);
    if (!paginas.length) {
      lista.innerHTML = '<div class="cofre-vazio"><strong>Não achei nada com esse nome.</strong><br>Tente uma palavra só, tipo “joia”, “elfo” ou “mapa”. Ou toque em <strong>Tudo</strong> para ver todas as páginas.</div>';
      return;
    }
    lista.innerHTML = paginas.map(p => {
      const cat = CATEGORIAS.find(c => c.id === p.cat);
      return `<button type="button" class="cofre-item" data-guia-abrir="${p.id}"><strong>${esc(p.titulo)}</strong><small>${esc(cat ? cat.rotulo : '')} · ${esc(p.resumo)}</small></button>`;
    }).join('');
  }
  function mostrarLista() {
    document.getElementById('guia-luvas-lista-tela').style.display = '';
    document.getElementById('guia-luvas-pagina-tela').style.display = 'none';
    try { history.replaceState(null, '', '#luvas'); } catch (_) {}
  }
  function abrirPagina(id) {
    const p = porId(id);
    if (!p || !montar()) return;
    document.getElementById('guia-luvas-lista-tela').style.display = 'none';
    document.getElementById('guia-luvas-pagina-tela').style.display = '';
    const cat = CATEGORIAS.find(c => c.id === p.cat);
    const citam = citadosEm(p.id);
    document.getElementById('guia-luvas-artigo').innerHTML = `
      <p class="guia-cat-rotulo">${esc(cat ? cat.rotulo : '')}</p>
      <h3>${esc(p.titulo)}</h3>
      ${renderCorpo(p)}
      ${p.mapa ? renderMapa() : ''}
      ${citam.length ? `<div class="cofre-backlinks"><h4>🔗 Páginas que citam esta</h4>${citam.map(c => `<button type="button" class="cofre-chip cofre-chip-grande" data-guia-abrir="${c.id}">${esc(c.titulo)}</button>`).join(' ')}</div>` : ''}`;
    const copiar = document.getElementById('guia-luvas-copiar');
    copiar.textContent = '🔗 Copiar link desta página';
    copiar.onclick = () => {
      const url = location.origin + location.pathname + '#luvas/' + p.id;
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => { copiar.textContent = '✅ Link copiado!'; });
    };
    try { history.replaceState(null, '', '#luvas/' + p.id); } catch (_) {}
    document.getElementById('aba-luvas')?.scrollIntoView({ block: 'start' });
  }
  function desenharGrafo() {
    const canvas = document.getElementById('guia-luvas-canvas');
    if (!canvas) return;
    const largura = canvas.clientWidth || 640;
    canvas.width = largura; canvas.height = 420;
    const ctx = canvas.getContext('2d');
    const estilo = getComputedStyle(document.documentElement);
    const corTexto = estilo.getPropertyValue('--cam-text').trim() || '#eee';
    const corLinha = estilo.getPropertyValue('--cam-border').trim() || '#555';
    const corNo = estilo.getPropertyValue('--cam-gold').trim() || '#c89b3c';
    const pos = new Map();
    PAGINAS.forEach((p, i) => {
      const ang = (i / PAGINAS.length) * Math.PI * 2;
      const raio = Math.min(largura, 420) * 0.36;
      pos.set(p.id, { x: largura / 2 + Math.cos(ang) * raio * (largura > 500 ? 1.35 : 1), y: 210 + Math.sin(ang) * raio });
    });
    ctx.strokeStyle = corLinha; ctx.lineWidth = 1;
    for (const p of PAGINAS) {
      const alvos = [...p.corpo.join(' ').matchAll(/\[\[([a-z0-9-]+)\|/g)].map(m => m[1]);
      for (const alvo of new Set(alvos)) {
        if (!pos.has(alvo)) continue;
        ctx.beginPath(); ctx.moveTo(pos.get(p.id).x, pos.get(p.id).y);
        ctx.lineTo(pos.get(alvo).x, pos.get(alvo).y); ctx.stroke();
      }
    }
    ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
    for (const p of PAGINAS) {
      const { x, y } = pos.get(p.id);
      ctx.fillStyle = corNo; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = corTexto;
      ctx.fillText(p.titulo.length > 22 ? p.titulo.slice(0, 21) + '…' : p.titulo, x, y - 10);
    }
    canvas.onclick = ev => {
      const r = canvas.getBoundingClientRect();
      const mx = (ev.clientX - r.left) * (canvas.width / r.width);
      const my = (ev.clientY - r.top) * (canvas.height / r.height);
      let melhor = null, dist = 28;
      for (const p of PAGINAS) {
        const { x, y } = pos.get(p.id);
        const d = Math.hypot(mx - x, my - y);
        if (d < dist) { dist = d; melhor = p.id; }
      }
      if (melhor) abrirPagina(melhor);
    };
  }
  function abrirPorHash() {
    const m = String(location.hash || '').match(/^#luvas(?:\/([a-z0-9-]+))?$/);
    if (!m) return false;
    if (typeof window.mudarAba === 'function') window.mudarAba('luvas');
    montar();
    if (m[1] && porId(m[1])) abrirPagina(m[1]); else mostrarLista();
    return true;
  }

  const api = { PAGINAS, CATEGORIAS, buscar, porId, citadosEm, renderCorpo, renderMapa, montar, abrirPagina, abrirPorHash };
  if (typeof window !== 'undefined') {
    window.MAMUS_GUIA_LUVAS = api;
    document.addEventListener('DOMContentLoaded', () => {
      montar(); abrirPorHash();
      const btn = document.getElementById('btn-aba-luvas');
      if (btn) btn.addEventListener('click', () => {
        // Rede de segurança: se um app.js antigo em cache não conhecer a
        // aba 'luvas', troca o painel na mão em vez de o clique morrer.
        const sec = document.getElementById('aba-luvas');
        if (sec && !sec.classList.contains('ativo')) {
          document.querySelectorAll('.painel').forEach(x => x.classList.remove('ativo'));
          sec.classList.add('ativo');
          document.querySelectorAll('.abas-navegacao button').forEach(x => x.classList.remove('ativo'));
          btn.classList.add('ativo');
          montar();
        }
      });
    });
    window.addEventListener('hashchange', abrirPorHash);
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
