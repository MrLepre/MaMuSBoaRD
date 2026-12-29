const fs = require('fs'); const assert = require('assert'); const vm = require('vm');

const janela = {};
vm.runInNewContext(fs.readFileSync('js/systems/importador-guia.js', 'utf8'), { window: janela, console });
const imp = janela.MAMUS_IMPORTADOR_GUIA;
assert(imp, 'importador exposto');

const guia = `# Sistema Teste
Testes usam 2d10 + atributo. Dano usa 1d6.
Atributos: Força, Destreza, Inteligência
Perícias:
- Furtividade
- Percepção
- Medicina
Recursos: Vida, Mana
Classes:
- Guerreiro
- Mago
Itens:
- Espada longa
- Poção de cura
Vida máxima = 10 + CON`;
const p = imp.analisarTextoLocal(guia, 'guia-teste.md');
assert.strictEqual(p.nome, 'Sistema Teste');
assert.strictEqual(p.dados.sort().join(','), 'd10,d6');
assert(p.atributos.some((a) => a.nome === 'Força'), 'atributo extraído');
assert(p.pericias.some((a) => a.nome === 'Furtividade'), 'perícia extraída');
assert(p.recursos.some((r) => r.nome === 'Mana'), 'recurso extraído');
assert(p.classes.includes('Mago') && p.itens.includes('Espada longa'), 'classes/itens extraídos');
assert(p.campos.some((c) => c.nome === 'Classe' && c.opcoes.includes('Guerreiro')), 'campo classe com opções');

const suja = imp.sanitizarProposta({
  nome: '<script>alert(1)</script>', dados: ['d20', 'd999'],
  atributos: [{ nome: 'Força', formula: 'alert(1); DROP' }, { nome: 'Força' }],
  pericias: Array.from({ length: 200 }, (_, i) => 'Perícia ' + i)
}, 'x');
assert.strictEqual(suja.atributos.length, 1, 'dedupe');
assert.strictEqual(suja.atributos[0].formula, '', 'fórmula perigosa removida');
assert.strictEqual(suja.dados.join(','), 'd20');
assert(suja.pericias.length <= 30, 'teto realista de perícias');

const index = fs.readFileSync('index.html', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const css = fs.readFileSync('style.css', 'utf8');
const edge = fs.readFileSync('supabase/functions/importar-sistema-guia/index.ts', 'utf8');
const sql = fs.readFileSync('sql-sistemas-privados-campanha.sql', 'utf8');
assert(index.includes('btn-importar-guia') && index.includes('importador-guia-arquivo')
  && index.includes('importador-guia-direitos') && index.includes('sistema-visibilidade')
  && index.includes('importador-guia.js?v=importador-guia-v6'), 'UI do importador');
assert(app.includes('async function salvarSistema()'), 'salvarSistema existe (botão não é morto)');
assert(edge.includes('AI_API_KEY') && edge.includes('IA_NAO_CONFIGURADA') && !/sk-[A-Za-z0-9]/.test(edge), 'IA sem chave no código');
assert(sql.includes('privado_campanha') && sql.includes('eh_membro_da_campanha'), 'RLS privado por campanha');
assert(sql.includes('cm.user_id = auth.uid()') && !sql.includes('cm.usuario_id'), 'campanha_membros usa user_id');
assert(css.includes('@media(max-width:700px)') && css.includes('.importador-guia .builder-acoes button'), 'mobile do importador');
assert(index.includes('for="importador-guia-direitos"') && css.includes('.importador-direitos span{pointer-events:none}') && css.includes('padding:0!important;position:relative;z-index:4;pointer-events:auto!important'), 'checkbox direitos clicavel (label/for, sem padding, acima de overlay)');
console.log('importador-guia ok');

// Guia grande realista: sumário e frase quebrada não viram campo (regressão Blue Lock)
const guiaGrande = [
  'Sumário', 'Atributos ~ Pg 49', 'Perícias ~ Pg 108', 'Classes ~ Pg 10',
  'CLASSES', 'As Classes definem o papel do personagem. Todo personagem tem uma Classe entre às 5. As 5 Classes são:',
  'Atacante: linha de frente da equipe, responsáveis por atacar.',
  'Defensor: controla a bola após ataques e segurá-la.',
  'Goleiro: o último defensor, protege o Gol.',
  'Existem 5 Atributos, sendo eles:',
  'FÍSICO', 'Mede a capacidade física do personagem, força bruta e resistência.',
  'VELOCIDADE', 'Agilidade, coordenação motora e reflexos.',
  'INTELECTO', 'Capacidade de raciocínio e estratégias.',
  'CARISMA', 'Jeito descontraído e humor.',
  'EGOÍSMO', 'Capacidade de jogo individual.',
  'Distribua pontos entre os 5 Atributos para moldar seu personagem, definindo seu físico, sua velocidade e principalmente seu Egoísmo.',
  'Físico: -4 em Fortitude, Dominar e Cruzamento.',
  'Egoísmo: -4 em Roubar, Interceptar e Driblar.',
  'O Fôlego e os Pontos de Aura importam. '.repeat(12),
  'Força aparece como palavra comum no texto corrido. '.repeat(12)
].join('\n');
const grande = imp.analisarTextoLocal(guiaGrande, 'guia-grande.pdf');
assert.strictEqual(grande.atributos.map((a) => a.nome).join(','), 'Físico,Velocidade,Intelecto,Carisma,Egoísmo', '5 atributos reais, sem sumário nem palavra comum');
assert(grande.atributos.every((a) => a.tipo === 'numero'), 'atributo nunca checkbox');
assert.strictEqual(grande.classes.join(','), 'Atacante,Defensor,Goleiro', 'classes da enumeração');
assert(grande.pericias.length <= 8 && grande.pericias.some((x) => x.nome === 'Fortitude'), 'perícias da penalidade, sem parede');
assert(grande.recursos.some((r) => r.nome === 'Fôlego'), 'recurso citado de verdade');
assert(!JSON.stringify(grande).includes('Pg 49'), 'sumário fora da proposta');
assert(app.includes('builder-campo-chip') && !app.includes('builder-campo-toggle'), 'layout do builder sem parede de checkbox');
assert(app.includes("c.tipo==='select'") && app.includes('c.opcoes'), 'preview renderiza select com opções');
console.log('importador-guia guia-grande ok');

// Nome sai do texto, nao de arquivo generico; previa estilo outras fichas
const blueLock = imp.analisarTextoLocal(
  'CADEADO AZUL: SUMÁRIO\nCadeado Azul RPG é um sistema baseado em Blue Lock.\nExistem 5 Atributos, sendo eles:\nFÍSICO\nVELOCIDADE\nINTELECTO\nCARISMA\nEGOÍSMO\nAs 5 Classes são:\nAtacante: linha de frente.\nDefensor: segura a bola.\nO Fôlego e os Pontos de Aura importam. '.repeat(10),
  'adad.txt');
assert.strictEqual(blueLock.nome, 'Cadeado Azul', 'nome do guia, nao adad');
const semNome = imp.analisarTextoLocal('Atributos: Força, Destreza\nPerícias:\n- Furtividade', 'adad.txt');
assert.strictEqual(semNome.nome, 'Sistema importado', 'arquivo generico nao vira nome');
assert(app.includes("preview-identidade") && app.includes("preview-grupo-") && app.includes("campoClasse"), 'previa identidade unica com classe');
assert(!app.includes("{id:'sec_identidade'"), 'layout padrao sem identidade duplicada');
assert(app.includes("sec_recursos") && app.indexOf("sec_recursos") < app.indexOf("sec_atributos"), 'recursos em destaque antes dos atributos');
assert(css.includes('.preview-grid.cols-3{grid-template-columns:repeat(3') && css.includes('.preview-grupo-recurso .preview-numero'), 'grade compacta e recurso destaque');
assert(css.includes('@media(max-width:700px)') && css.includes('.preview-identidade .preview-nome{grid-column:span 2}'), 'mobile legivel 2 colunas');
console.log('importador-guia previa-ficha ok');

assert(css.includes('body input[type="checkbox"]:checked::before') && css.includes('clip-path:polygon(14% 44%') && css.includes('background:var(--ds-primary)!important') && css.includes('outline:3px solid var(--ds-accent)'), 'checkbox marcado nitido com check claro e foco');
console.log('checkbox-marcado ok');

// Guia completo: colecoes, identidade e evolucao viram campos com secao
const completo = imp.analisarTextoLocal([
  'CADEADO AZUL: SUMÁRIO', 'Cadeado Azul RPG é um sistema de futebol.',
  'Classes ~ Pg 10', 'Origens ~ Pg 17', 'Estilos ~ Pg 32', 'Arquétipos ~ Pg 55',
  'Armas ~ Pg 114', 'Habilidades Gerais ~ Pg 197', 'Auras ~ Pg 228',
  'Movimentos ~ Pg 246', 'Treinamentos ~ Pg 277', 'Fluxo ~ Pg 311',
  'Despertar ~ Pg 347', 'Condições ~ Pg 365',
  'As 5 Classes são:', 'Atacante: frente.', 'Goleiro: gol.',
  'Existem 5 Atributos, sendo eles:', 'FÍSICO', 'VELOCIDADE', 'INTELECTO', 'CARISMA', 'EGOÍSMO',
  'FUTEBOL POTENCIALIZADO', 'FUTEBOL LÓGICO', 'ARQUÉTIPO: PREDADOR', 'AURA DO PREDADOR',
  'O Fôlego e os Pontos de Aura importam. '.repeat(10),
  'A posição em campo importa. '.repeat(10)
].join('\n'), 'adad.txt');
const nomesCampos = completo.campos.map((c) => c.nome);
['Classe','Origem','Estilo','Arquétipo','Posição','Tipo de aura','Armas','Habilidades','Movimentos','Fluxo','Despertar','Treinamentos','Condições']
  .forEach((n) => assert(nomesCampos.includes(n), 'campo do guia completo: ' + n));
assert(completo.campos.find((c) => c.nome === 'Estilo').opcoes.length >= 2, 'estilo select com opcoes');
assert(completo.campos.find((c) => c.nome === 'Habilidades').tipo === 'area', 'habilidades lista repetivel');
assert(completo.secoes.some((s) => s.titulo === 'Poderes e técnicas') && completo.secoes.some((s) => s.titulo === 'Evolução e estado'), 'secoes poderes/evolucao');
const idsValidos = new Set([...completo.atributos, ...completo.recursos, ...completo.pericias, ...completo.campos].map((c) => c.id));
assert(completo.secoes.every((s) => s.campos.every((id) => idsValidos.has(id))), 'secoes apontam para campos reais');
assert(app.includes('camposPorSecao') && app.includes("secao: campo?.secao"), 'builder agrupa campos pela secao do guia');
console.log('importador-guia guia-completo ok');

// Texto colado com tabelas nome/descricao e titulos numerados (estrutura tipo guia narrativo)
const colado = imp.analisarTextoLocal([
  '📖 Guia Completo de Reino Teste',
  '1. Introdução ao Reino',
  'Texto de abertura do mundo fictício usado só para testar o parser.',
  '2. Criação de Personagem',
  '2.1 Nome & Nome Verdadeiro',
  'Nome Público: identidade usada nas feiras da capital fictícia.',
  'Nome Verdadeiro: essência secreta registrada no véu do mundo.',
  '2.2 Atributos (10 pontos)',
  'Distribua 10 pontos, sem exceder 4 em cada atributo:',
  'Atributo', 'Descrição',
  'Presença', 'Aura pessoal', 'Capacidade de impor respeito ou temor em outros personagens da cena.',
  'Vontade', 'Resiliência mental diante de provações e horrores do mundo fictício.',
  'Instinto', 'Reflexos rápidos e percepção sutil do ambiente ao redor do herói.',
  'Ocultismo', 'Entendimento de rituais, runas e pactos antigos do reino fictício.',
  'Corrupção', 'Grau de contaminação pelo véu; influencia desvantagens e loucuras.',
  '2.3 Fôlego & Sanidade',
  'Fôlego (5): reservas físicas e reflexos do personagem em cena.',
  'Sanidade (6): firmeza psíquica frente às visões do véu fictício.',
  '2.4 Ordens e Clãs',
  'Escolha ou crie sua afiliação entre:',
  'Ordem das Cinzas: vigia selos antigos nas fronteiras do reino.',
  'Clã das Chamas: mestres em pactos de fogo e juramentos antigos.',
  '3. Arquétipos do Reino',
  'Arquétipo', 'Descrição Detalhada', 'Habilidade Passiva', 'Habilidade Ativa', 'Fraqueza',
  'Vigilante', 'Caçador de traidores de pactos nas estradas do reino fictício inteiro.',
  'Sentença Gravada: pressente quebra de juramentos antigos.',
  'Golpe do Juramento: dano extra em adversários sem pacto.',
  'Sofre culpa paralisante se permite uma traição acontecer.',
  'Teurgo', 'Peregrino que dialoga com as névoas e visões do véu fictício antigo.',
  'Sinais da Névoa: detecta magia oculta ao redor do grupo.',
  'Sopro Primordial: manipula a corrente leve do véu fictício.',
  'Pesadelos diários minam a firmeza da mente do peregrino.',
  '4.2 Dano & Fôlego',
  'Dano físico reduz os círculos de Fôlego do personagem.',
  'Colapso Mental (0): escolha um trauma duradouro e retorne.',
  '5. Armamento & Defesa',
  'Armas e armaduras do reino fictício para os pactários.',
  '4.4 Feridas',
  'Leve', 'Dor moderada tratada com curativo simples e descanso curto no acampamento.',
  '4.5 Sanidade & Trauma',
  'Perda de Sanidade ocorre ao enfrentar horrores do véu fictício.',
  '7. Corrupção & Marcas do Véu',
  'Magias instáveis podem gerar marcas permanentes no personagem.',
  '8. Pactos Iniciais',
  'Voto da Lança: benefício em combate com risco de queimaduras eternas.',
  '9. Contratos do Reino',
  'Cada contrato inclui entidade, cláusula, preço e termo oculto.',
  '10. Grimórios Juramentados',
  'Artefatos vivos ligados a pactos antigos do reino fictício.',
  '11.1 Moedas do Reino',
  'Ganho ao cumprir contrato e manter o pacto por sessões.',
  '12. Mecânicas de Imersão',
  'Pontos de Imersão (máx 3): reroll e bônus narrativo na cena.'
].join('\n'), 'texto colado');
assert.strictEqual(colado.nome, 'Reino Teste', 'titulo Guia Completo de X');
assert.strictEqual(colado.atributos.map((a) => a.nome).join(','), 'Presença,Vontade,Instinto,Ocultismo,Corrupção', 'atributos da tabela colada');
assert(colado.recursos.some((r) => r.nome === 'Fôlego' && r.valor_maximo === '5'), 'folego recurso com maximo');
assert(colado.recursos.some((r) => r.nome === 'Sanidade' && r.valor_maximo === '6'), 'sanidade recurso com maximo');
assert(!colado.recursos.some((r) => r.nome === 'Corrupção'), 'corrupcao atributo nao duplica recurso');
const camposColado = colado.campos.map((c) => c.nome);
['Nome verdadeiro','Ordem ou clã','Classe','Pacto','Feridas','Trauma','Marcas','Contratos','Grimórios','Moedas','Pontos de imersão']
  .forEach((n) => assert(camposColado.includes(n), 'campo texto colado: ' + n));
assert(colado.campos.find((c) => c.nome === 'Ordem ou clã').opcoes.includes('Ordem das Cinzas'), 'ordem select com opcoes da secao');
assert.strictEqual(colado.classes.join(','), 'Vigilante,Teurgo', 'arquetipos viram classes, sem habilidade passiva/ativa');
assert(colado.campos.find((c) => c.nome === 'Classe').opcoes.join(',') === 'Vigilante,Teurgo', 'classe select com arquetipos');
assert(!camposColado.includes('Arquétipo'), 'arquetipo nao duplica campo quando vira classe');
assert.strictEqual(colado.recursos.map((r) => r.nome).join(','), 'Fôlego,Sanidade', 'recursos so evidencia forte, sem Nome/Dano/Trauma/Colapso/Armamento');
assert.strictEqual(colado.campos.filter((c) => c.nome === 'Nome verdadeiro').length, 1, 'nome verdadeiro um campo so');
assert(!camposColado.includes('Tipo de aura'), 'aura em frase nao vira tipo de aura');
const opcoesOrdem = colado.campos.find((c) => c.nome === 'Ordem ou clã').opcoes;
assert(opcoesOrdem.includes('Ordem das Cinzas') && opcoesOrdem.includes('Clã das Chamas')
  && !opcoesOrdem.some((o) => /escolha/i.test(o)), 'ordem select opcoes reais, instrucao fora: ' + opcoesOrdem.join('|'));
console.log('importador-guia texto-colado-tabelas ok');
