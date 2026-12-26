-- MaMuSBoaRD — notas públicas globais no Cofre (Luvas & Dragões)
-- Marcelo, 26/12/2026: nada de guia separado. O conteúdo público do
-- Obsidian "Luvas & Dragões" vive como NOTAS públicas no Cofre, para
-- todos os players atuais e futuros (e visitante). Só o master global
-- cria/edita/torna pública; player lê. Nota pessoal segue só do dono;
-- compartilhada segue só da campanha.
-- Seed idempotente pela chave_publica: rodar de novo não duplica nem
-- sobrescreve edição feita depois no Cofre.

begin;

alter table public.notas_pessoais
  add column if not exists compartilhada boolean not null default false,
  add column if not exists publica boolean not null default false,
  add column if not exists categoria text,
  add column if not exists chave_publica text;

create unique index if not exists notas_pessoais_chave_publica_uidx
  on public.notas_pessoais (chave_publica)
  where chave_publica is not null;

alter table public.notas_pessoais enable row level security;

-- Dono gerencia as suas (como já era).
drop policy if exists "Dono gerencia suas notas" on public.notas_pessoais;
create policy "Dono gerencia suas notas" on public.notas_pessoais
  for all to authenticated
  using (dono_id = auth.uid())
  with check (dono_id = auth.uid());

-- Pública: todo mundo lê, logado ou visitante. Escrita continua só
-- do dono (master global), travada também pelo gatilho abaixo.
drop policy if exists "Notas publicas legiveis" on public.notas_pessoais;
create policy "Notas publicas legiveis" on public.notas_pessoais
  for select to anon, authenticated
  using (publica = true);

-- Compartilhada: só membro da campanha lê.
drop policy if exists "Campanha le nota compartilhada" on public.notas_pessoais;
create policy "Campanha le nota compartilhada" on public.notas_pessoais
  for select to authenticated
  using (compartilhada = true and campanha_id is not null
         and public.eh_membro_da_campanha(campanha_id));

grant select on public.notas_pessoais to anon;

-- Player comum não torna nota pública nem usa chave de seed:
-- só o master global. Sem isso, a policy do dono deixaria qualquer
-- um publicar a própria nota para todo mundo.
create or replace function public.notas_pessoais_proteger_publica()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and (new.publica or new.chave_publica is not null)
     and not public.eh_master_global() then
    raise exception 'Só o master global publica nota para todo mundo.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists notas_pessoais_proteger_publica on public.notas_pessoais;
create trigger notas_pessoais_proteger_publica
  before insert or update on public.notas_pessoais
  for each row execute function public.notas_pessoais_proteger_publica();

-- Seed: as 26 notas públicas de Luvas & Dragões (recorte público já
-- aprovado; Atlas corrigido é a fonte de verdade; sem segredo de
-- mestre; capital de Thôrdun sem nome inventado).
insert into public.notas_pessoais
  (dono_id, titulo, conteudo, tipo, categoria, publica, chave_publica)
values
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Bem-vindo a Elarion', 'O que é Luvas & Dragões, em 1 minuto.

Elarion é um mundo de fantasia onde o poder mora nas **Joias Místicas** e nas **Luvas de Canalização**.

Você joga com um personagem que usa uma Luva, coleta Joias e viaja entre reinos muito distantes uns dos outros, com florestas e terras selvagens no meio do caminho.

No centro do mundo fica a [[Vila dos Caçadores]], terra neutra onde todo mundo se encontra.

Novo na mesa? Leia nesta ordem: [[Como jogar, sem complicar]], [[Criar seu personagem]] e [[Mapa de Elarion]]. Só isso já te coloca no jogo.

#luvas-e-dragoes', 'campanha', '🚀 Comece aqui', true, 'luvas:bem-vindo'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Como jogar, sem complicar', 'Você diz o que quer fazer. O dado decide se deu certo.

1. O mestre descreve a cena: onde você está, quem está lá, o que está acontecendo.

2. Você diz o que seu personagem tenta fazer, com suas palavras. Não precisa decorar regra para falar.

3. Se houver risco de dar errado, o mestre pede um **teste**: você rola **2d10** e soma o atributo certo. Veja [[O teste: 2d10 + atributo]].

4. Deu certo ou não, a história continua. Errar também faz a história andar.

Na mesa pelo MaMuSBoaRD: sua ficha fica em **Minha Ficha**, os dados em **Rolagens** e o mapa da luta em **Mapa Tático**. Você pode arrastar seu token no mapa.

#luvas-e-dragoes', 'campanha', '🚀 Comece aqui', true, 'luvas:como-jogar'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Criar seu personagem', 'Passo a passo curto, na ordem da ficha.

1. **Quem é você?** Nome, aparência e uma frase sobre o que seu personagem quer da vida.

2. **Povo:** escolha entre [[Os povos de Elarion]] — humano, elfo, orc, khajiit, homem-lagarto, anão ou povo-fera.

3. **Classe:** o jeito que você luta e usa poder. Veja [[Classes: seu jeito de lutar]] e escolha a que combina com sua ideia.

4. **Atributos:** distribua os pontos entre [[Os 8 atributos]]. Comece com valor base 1 em cada um e suba os que importam para sua classe.

5. **Luva e Joias:** sua [[A Luva de Canalização]] e suas primeiras [[Joias: normais, ancestrais e míticas]] são o coração do personagem. Combine com o mestre as iniciais.

6. **História curta:** de onde veio, quem conhece e o que procura. Três frases já bastam para começar.

Travou em algum passo? Pergunte ao mestre antes da sessão. Ninguém precisa chegar sabendo tudo.

#luvas-e-dragoes', 'campanha', '🚀 Comece aqui', true, 'luvas:criar-personagem'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Palavras que você vai ouvir', 'Glossário rápido, sem jargão.

**CD** — o número que seu teste precisa alcançar ou passar.

**Teste** — rolar 2d10 + atributo para tentar algo arriscado. Veja [[O teste: 2d10 + atributo]].

**Joia** — pedra de poder que sua Luva canaliza. Veja [[Joias: normais, ancestrais e míticas]].

**Luva** — a Luva de Canalização, que liga você às Joias. Veja [[A Luva de Canalização]].

**Inspiração** — ponto de sorte, de 0 a 3. Veja [[Inspiração e Dados de Coração]].

**Fadiga** — cansaço do corpo; esforço demais cobra preço. Veja [[Vida, fadiga e defesa]].

**Token** — sua miniatura no mapa da mesa. Você pode arrastar o seu.

**NPC** — personagem controlado pelo mestre.

**Sessão** — cada encontro de jogo da campanha.

#luvas-e-dragoes', 'campanha', '🚀 Comece aqui', true, 'luvas:glossario'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'O teste: 2d10 + atributo', 'A regra que resolve quase tudo.

Quando algo pode dar errado, role **2d10** (dois dados de 10 lados), some o [[Os 8 atributos]] que o mestre indicar e compare com a **CD** (dificuldade).

Alcançou ou passou da CD: deu certo. Ficou abaixo: não deu — e a cena muda por causa disso.

Exemplo: escalar um muro é Agilidade. Você rola 2d10, tira 7 e 5, soma AGI 3: total 15. Se a CD era 14, você subiu.

Nem tudo pede teste. Coisa fácil ou sem risco, seu personagem simplesmente faz.

#luvas-e-dragoes', 'campanha', '🎲 Sistema', true, 'luvas:teste'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Os 8 atributos', 'O que cada sigla da ficha quer dizer.

**FOR — Força:** bater, empurrar, carregar, quebrar.

**CON — Constituição:** aguentar dano, veneno, cansaço e doença.

**AGI — Agilidade:** rapidez, mira, equilíbrio, furtividade.

**VON — Vontade:** resistir a medo, controle mental e pressão.

**INT — Inteligência:** lembrar, entender, investigar, criar.

**CAR — Carisma:** convencer, liderar, enganar, impressionar.

**PER — Percepção:** notar o escondido, ouvir, rastrear.

**FÉ — Fé:** ligação com o sagrado e com forças além do comum.

Todo atributo começa em 1 e pode chegar a 5 na criação. Suba os que combinam com sua [[Classes: seu jeito de lutar]] e seu jeito de jogar.

#luvas-e-dragoes', 'campanha', '🎲 Sistema', true, 'luvas:atributos'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Vida, fadiga e defesa', 'O que te mantém de pé na luta.

**Vida (PV):** sua saúde. Chegou a zero, você caiu — o grupo precisa te socorrer.

**Defesa (DF):** o quanto é difícil te acertar. Armadura e agilidade ajudam aqui.

**Fadiga:** esforço cobra do corpo. Usar poder demais, correr sem parar e apanhar muito cansam; descansar recupera.

**TF** é sua resistência total: **CON + VON + nível**. É o número usado quando algo tenta te derrubar de uma vez.

Os valores exatos ficam calculados na sua ficha. Você só precisa olhar os números atuais durante a sessão.

#luvas-e-dragoes', 'campanha', '🎲 Sistema', true, 'luvas:recursos'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Inspiração e Dados de Coração', 'Seus pontos de virada heroica.

**Inspiração** vai de **0 a 3**. Você ganha jogando bem o personagem e gasta para virar um momento importante a seu favor, conforme o mestre orientar na mesa.

**Dados de Coração** são 3 dados especiais do personagem. O **1d12** entra nos feitos quase impossíveis, aqueles que ninguém deveria conseguir — mas às vezes consegue.

Guarde para a hora certa: inspiração gasta em bobagem faz falta na hora do aperto.

#luvas-e-dragoes', 'campanha', '🎲 Sistema', true, 'luvas:inspiracao'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Classes: seu jeito de lutar', 'Oito caminhos principais, mais os portadores puros.

**Espadachim Rúnico** — espada e runas, técnica e precisão.

**Guardião Prismático** — escudo do grupo, protege quem está atrás.

**Arqueiro Elemental** — flechas carregadas com o poder das Joias.

**Teurgo Cristalino** — magia e cura pelo brilho dos cristais.

**Sombra Lapidada** — furtivo, rápido, aparece onde não devia.

**Berserker do Núcleo** — fúria bruta canalizada pela Luva.

**Bardo da Inspiração** — música, palavra e ânimo para o grupo.

**Místico Mentalista** — mente afiada, poder sem tocar.

Existem ainda os **portadores puros**, caminhos raros de quem dispensa o caminho comum: Punho Elemental, Condutor do Núcleo, Avatar do Vazio, Mestre da Luz Interior, Punho da Ruína e Tecedor Temporal. Fale com o mestre se um deles te chamou.

Não existe classe “errada”. Escolha a que você vai se divertir interpretando toda semana.

#luvas-e-dragoes', 'campanha', '🎲 Sistema', true, 'luvas:classes'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Subir de nível', 'XP, níveis 1 a 20 e evolução da Luva.

Você ganha **XP** jogando: vencendo desafios, resolvendo problemas e fazendo a história andar.

Os níveis vão de **1 a 20**. Cada nível novo deixa seu personagem mais forte e abre espaço para evoluir a [[A Luva de Canalização]] e dominar [[Joias: normais, ancestrais e míticas]] maiores.

A tabela de XP fica na ficha; o mestre avisa quando você sobe. Ao subir, combine com ele o que muda: atributo, habilidade ou evolução da Luva.

#luvas-e-dragoes', 'campanha', '🎲 Sistema', true, 'luvas:progressao'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Elarion em uma página', 'Sete reinos, uma vila neutra e muita terra selvagem.

Elarion tem **sete grandes reinos**, cada um de um povo, bem longe um do outro. Entre eles: florestas, montanhas e terras selvagens onde ninguém manda.

No centro, na encruzilhada das estradas, fica a [[Vila dos Caçadores]], neutra e aberta a todos.

A leste fica o **Mar das Estrelas Silenciosas**; a oeste, o **Oceano da Vigília Cinzenta**; ao sul, o **Mar das Dunas** e o **Golfo das Cinzas**.

O **Rio Véu-de-Prata** nasce nas terras de [[Thôrdun — reino dos anões]], atravessa [[Valenhall — reino dos humanos]] e a Vila, e deságua no mar do leste.

Veja tudo de uma vez no [[Mapa de Elarion]].

#luvas-e-dragoes', 'lugar', '🏰 Reinos e lugares', true, 'luvas:elarion'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Vila dos Caçadores', 'Terra neutra no centro do mundo. É aqui que a aventura costuma começar.

A Vila dos Caçadores não pertence a reino nenhum. É ponto de encontro de viajantes, caçadores, mercadores e aventureiros de todos os povos.

Nela fica a **Aethel-Drasil**, a grande árvore que marca a encruzilhada central de Elarion.

Para um personagem novo, a Vila é o lugar mais fácil de começar: tem trabalho, pousada, notícias de todos os reinos e gente procurando grupo.

#luvas-e-dragoes', 'lugar', '🏰 Reinos e lugares', true, 'luvas:vila-dos-cacadores'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Valenhall — reino dos humanos', 'Centro-oeste. Capital: Aurelia.

Valenhall fica no centro-oeste de Elarion e é o reino dos **humanos**. A capital é **Aurelia**.

O Rio Véu-de-Prata atravessa suas terras a caminho da Vila dos Caçadores e do mar do leste, então estrada e rio trazem viajante o tempo todo.

#luvas-e-dragoes', 'lugar', '🏰 Reinos e lugares', true, 'luvas:valenhall'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Elvanor — reino dos elfos', 'Leste, perto do Mar das Estrelas Silenciosas. Capital: Sylvan-Thalass.

Elvanor fica no leste de Elarion e é o reino dos **elfos**. A capital é **Sylvan-Thalass**.

É terra antiga e reservada: quem chega de fora é recebido com educação, mas confiança demora.

#luvas-e-dragoes', 'lugar', '🏰 Reinos e lugares', true, 'luvas:elvanor'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Thôrdun — reino dos anões', 'Norte gelado e montanhoso. Capital nas montanhas.

Thôrdun fica no norte de Elarion e é o reino dos **anões**, entre montanhas e frio.

É de lá que nasce o Rio Véu-de-Prata. Trabalho em pedra, metal e Joia é levado muito a sério por aqui.

#luvas-e-dragoes', 'lugar', '🏰 Reinos e lugares', true, 'luvas:thordun'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Zantal''Gor — homens-lagartos', 'Sudeste. Capital: Xal''Zantar.

Zantal''Gor fica no sudeste de Elarion e é a terra dos **homens-lagartos**. A capital é **Xal''Zantar**.

Calor, rios e pedra antiga marcam a região. Viajante despreparado sofre com o clima antes de sofrer com qualquer criatura.

#luvas-e-dragoes', 'lugar', '🏰 Reinos e lugares', true, 'luvas:zantal-gor'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Magh''Tar — reino dos orcs', 'Oeste, rumo ao Oceano da Vigília Cinzenta. Capital: Krag-Mûr.

Magh''Tar fica no oeste de Elarion e é o reino dos **orcs**. A capital é **Krag-Mûr**.

Terra dura, de gente que respeita força e palavra dada. Quem chega mostrando respeito costuma ser bem recebido.

#luvas-e-dragoes', 'lugar', '🏰 Reinos e lugares', true, 'luvas:magh-tar'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Feralis — povo-fera', 'Sudoeste selvagem. Capital: Thal-Vara.

Feralis fica no sudoeste de Elarion e é a terra do **povo-fera**. A capital é **Thal-Vara**.

Floresta e instinto mandam aqui. É o reino onde o lado animal de cada um aparece sem vergonha.

#luvas-e-dragoes', 'lugar', '🏰 Reinos e lugares', true, 'luvas:feralis'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Nym’Sharra — khajiits', 'Sul, entre dunas e comércio. Capital: Sharr''Keth.

Nym’Sharra fica no sul de Elarion e é a terra dos **khajiits**. A capital é **Sharr''Keth**.

Entre o Mar das Dunas e o Golfo das Cinzas, é terra de mercador, caravana e negociação. Preço fixo aqui é só o começo da conversa.

#luvas-e-dragoes', 'lugar', '🏰 Reinos e lugares', true, 'luvas:nym-sharra'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Grag''Thul — terra dos trolls', 'Entre Thôrdun e Magh''Tar.

Grag''Thul é a terra dos **trolls**, entre as montanhas de [[Thôrdun — reino dos anões]] e as terras de [[Magh''Tar — reino dos orcs]].

Não é um dos sete grandes reinos, mas ninguém atravessa aquela região sem pensar duas vezes.

#luvas-e-dragoes', 'lugar', '🏰 Reinos e lugares', true, 'luvas:grag-thul'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Os povos de Elarion', 'Sete povos jogáveis. Escolha pelo coração, não pelo número.

**Humanos** — de [[Valenhall — reino dos humanos]]. Adaptáveis, espalhados por todo o mundo.

**Elfos** — de [[Elvanor — reino dos elfos]]. Longevos, precisos, ligados à terra antiga.

**Anões** — de [[Thôrdun — reino dos anões]]. Firmes como a montanha, mestres de pedra e metal.

**Homens-lagartos** — de [[Zantal''Gor — homens-lagartos]]. Resistentes ao calor e aos rios do sudeste.

**Orcs** — de [[Magh''Tar — reino dos orcs]]. Fortes, diretos, de palavra pesada.

**Povo-fera** — de [[Feralis — povo-fera]]. Instinto e sentidos aguçados.

**Khajiits** — de [[Nym’Sharra — khajiits]]. Ágeis, negociadores natos do sul.

As características de jogo de cada povo estão na ficha. Na dúvida entre dois, escolha o que você quer interpretar — o resto a gente ajusta na mesa.

#luvas-e-dragoes', 'campanha', '🧬 Raças e povos', true, 'luvas:povos'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'A Luva de Canalização', 'Sua ligação com as Joias. Ela evolui com você.

A **Luva de Canalização** é o que permite ao seu personagem usar o poder das [[Joias: normais, ancestrais e míticas]]. Sem Luva, Joia é só pedra bonita.

A Luva tem **fases de evolução**: conforme você sobe de nível e vive momentos marcantes, ela muda de forma e libera poder novo.

Na ficha você registra a forma da Luva, o atributo dominante dela e o histórico de evolução. Capriche na descrição: a Luva é parte da identidade do personagem.

#luvas-e-dragoes', 'item', '🧤 Luvas e joias', true, 'luvas:luvas'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Joias: normais, ancestrais e míticas', '60 Joias no catálogo. Sem limite de quantidade.

O catálogo conhecido tem **60 Joias**: 20 **Normais**, 20 **Ancestrais** e 20 **Míticas**. Não há limite de quantas Joias seu personagem pode carregar — o limite é conseguir e dominar.

**Normais:** Rubi Ígneo, Safira Gélida, Topázio Rúnico, Esmeralda Viva, Ônix Sombrio, Lápis-Lazúli, Citrino, Âmbar Solar, Opala Lunar, Ametista Mental, Jade Etérea, Coral Rubro, Cristal de Quartzo, Zircônio, Pérola Cinza, Espinélio, Granito Sagrado, Fluorita, Calcita e Obsidiana.

**Ancestrais:** Rubi de Vulkar, Safira Glacial, Topázio Tempestuoso, Esmeralda Ancestral, Ônix do Vazio, Lazurita Tidal, Citrino Sísmico, Ametista Visionária, Jade Tempestuosa, Coral de Sangreal, Quartzo Vibrante, Zircônio Vivo, Pérola da Ilusão, Granito Celeste, Fluorita Intemporal, Calcita Vital, Obsidiana Negra, Olho de Onírica, Tectonita Viva e Prisma da Aurora.

**Míticas:** Coração de Ignis, Lótus do Vazio, Crânio de Zaltor, Alma Estelar, Prisma da Criação, Relíquia Temporal, Raiz do Primeiro Mundo, Véu da Mente Total, Lamento de Astralis, Olho de Taric, Cálice da Entropia, Pedra do Fim, Gema da Origem, Nexo Celestial, Alma de um Dragão, Espelho de Thalor, Coroa do Juízo, Pluma de Seraphim, Cristal do Infinito e Essência Primordial.

Joia mítica não se compra em feira: é lenda, conquista e história. Se uma aparecer na campanha, preste atenção.

#luvas-e-dragoes', 'item', '🧤 Luvas e joias', true, 'luvas:joias'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Ofícios do mundo das Joias', 'Trabalhos de quem vive de Joia e aventura.

**Caçadores de Dungeons** — entram em ruína e masmorra atrás de Joia e tesouro.

**Caçadores de Dragões** — o ofício mais perigoso e mais famoso.

**Curandeiros e Alquimistas de Joias** — tratam corpo e pedra.

**Guardas e Protetores** — protegem caravana, vila e portador de Joia.

**Mercadores de Joias** — compram, vendem e avaliam pedra em todo reino.

**Iniciados e Aprendizes** — quem está aprendendo o caminho da Luva.

Seu personagem pode ter um ofício além da [[Classes: seu jeito de lutar]]. Ajuda a ganhar a vida entre uma aventura e outra — e rende contato em cidade estranha.

#luvas-e-dragoes', 'item', '🧤 Luvas e joias', true, 'luvas:oficios'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Bestiário: o que se sabe', 'Criaturas conhecidas por região. Detalhe de luta é com o mestre.

O mundo é grande e cheio de criatura. O bestiário conhecido organiza as espécies por região de origem: **Altherion, Astra, Dragões, Frostheim, Humanóides, Kael’Thir, Sombrio-Etéreos e Zerathis**.

Exemplos que qualquer caçador já ouviu falar: Lobo de Musgo, Raposa de Raiz, Esquilo Luminoso, Coruja das Nuvens Verdes, Javali de Casca e Aranha Cipó, das matas de Kael’Thir.

Esta página é o que o povo sabe. Como ela luta e o que carrega você descobre jogando — ou perguntando a um caçador experiente na [[Vila dos Caçadores]].

Regra de sobrevivência: criatura desconhecida, distância primeiro. Curiosidade sem plano vira lápide.

#luvas-e-dragoes', 'campanha', '📖 Bestiário', true, 'luvas:bestiario'),
  ('74205e44-2c46-42ff-8ad7-4bf1881fc6af'::uuid, 'Mapa de Elarion', 'Onde fica cada reino. Toque num nome para abrir a página.

Mapa simples para se localizar: norte em cima, reinos longe um do outro, [[Vila dos Caçadores]] no centro.

Viagem entre reinos leva dias ou semanas de estrada, com terra selvagem no meio. Planeje comida, montaria e companhia antes de sair.

**Norte:** [[Thôrdun — reino dos anões]] e [[Grag''Thul — terra dos trolls]].

**Oeste:** [[Magh''Tar — reino dos orcs]] e [[Valenhall — reino dos humanos]].

**Centro:** [[Vila dos Caçadores]].

**Leste:** [[Elvanor — reino dos elfos]].

**Sul:** [[Feralis — povo-fera]], [[Nym’Sharra — khajiits]] e [[Zantal''Gor — homens-lagartos]].

#luvas-e-dragoes', 'lugar', '🗺️ Mapa', true, 'luvas:mapa-elarion')
on conflict (chave_publica) where chave_publica is not null do nothing;

notify pgrst, 'reload schema';

commit;
