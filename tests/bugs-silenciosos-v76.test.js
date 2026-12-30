const fs = require('fs'); const assert = require('assert'); const vm = require('vm');
const janela = {}; const contexto = { window: janela, console, TextDecoder, DecompressionStream };
vm.runInNewContext(fs.readFileSync('js/systems/importador-guia.js', 'utf8'), contexto);
vm.runInNewContext(fs.readFileSync('js/systems/modelos-padroes.js', 'utf8'), contexto);
vm.runInNewContext(fs.readFileSync('js/systems/importador-ficha-pdf.js', 'utf8'), contexto);
const imp = janela.MAMUS_IMPORTADOR_GUIA, modelos = janela.MAMUS_MODELOS_PADROES, ficha = janela.MAMUS_IMPORTADOR_FICHA_PDF;

// Tormenta20: 14 classes sobrevivem ao sanitizar (Nobre/Paladino nao caem)
const tormenta = modelos.MODELOS.find((m) => m.id === 'tormenta20');
const propT = imp.sanitizarProposta(modelos.propostaDoModelo(tormenta), 'modelo');
assert.strictEqual(propT.classes.length, 14, 'Tormenta 14 classes: ' + propT.classes.join(','));
assert(propT.classes.includes('Nobre') && propT.classes.includes('Paladino'), 'Nobre e Paladino presentes');
assert(propT.campos.find((c) => c.nome === 'Classe').opcoes.length === 14, 'select Classe com 14 opcoes');

// PDF Cthulhu: d100 detectado, nao forcado d20
const camposCthulhu = [
  { nome: 'Sanidade', rotulo: 'Sanidade', valor: '55', ft: 'Tx', ff: 0, opcoes: [], nomeCompleto: 'Sanidade' },
  { nome: 'Sorte', rotulo: 'Sorte', valor: '40', ft: 'Tx', ff: 0, opcoes: [], nomeCompleto: 'Sorte' },
  { nome: 'Ocupacao', rotulo: 'Ocupação', valor: 'Detetive', ft: 'Tx', ff: 0, opcoes: [], nomeCompleto: 'Ocupacao' },
  { nome: 'Ocultismo', rotulo: 'Ocultismo %', valor: '40', ft: 'Tx', ff: 0, opcoes: [], nomeCompleto: 'Ocultismo' }
];
const propC = imp.sanitizarProposta(ficha.propostaDeCampos(camposCthulhu, 'Chamado de Cthulhu'), 'ficha PDF');
assert(propC.dados.includes('d100') && !propC.dados.includes('d20'), 'Cthulhu d100 sem d20 forcado: ' + propC.dados);
const propD20 = imp.sanitizarProposta(ficha.propostaDeCampos(
  [{ nome: 'STR', rotulo: '', valor: '16', ft: 'Tx', ff: 0, opcoes: [], nomeCompleto: 'STR' }], 'Ficha'), 'ficha PDF');
assert.strictEqual(propD20.dados.join(','), 'd20', 'sem sinal, padrao d20 continua');

// D&D: modificadores calculados com piso
const dnd = modelos.MODELOS.find((m) => m.id === 'dnd5e');
const propD = imp.sanitizarProposta(modelos.propostaDoModelo(dnd), 'modelo');
const modFor = propD.campos.find((c) => c.nome === 'Mod. de Força');
assert(modFor && modFor.calculado && modFor.formula === 'piso((FOR-10)/2)', 'modificador D&D calculado com piso');
assert(propD.secoes.find((s) => s.titulo === 'Atributos').campos.includes(modFor.id), 'modificador na secao Atributos');
const fichaGenerica = fs.readFileSync('ficha-generica.html', 'utf8');
assert(fichaGenerica.includes("replace(/\\bpiso\\s*\\(/gi,'Math.floor(')"), 'avaliarFormula entende piso()');
assert.strictEqual(Math.floor((9 - 10) / 2), -1, 'FOR 9 -> mod -1, nao -0.5');

// Sobreviventes: campos mortos preservam, Loucura reflete, PF/PM max exibidos
const sob = fs.readFileSync('ficha-sobreviventes.html', 'utf8');
assert(sob.includes('id="pf_max_calc"') && sob.includes('id="pm_max_calc"'), 'PF/PM maximos tem elemento na tela');
assert(sob.includes("set('loucura',num(val('loucura')"), 'Loucura da Orbita escreve no input');
assert(!sob.includes('dados.loucura=num(dados.loucura)+2'), 'Loucura nao fica so no objeto');
['saltos','friccao','tec_nome','tec_pm','tec_prop','tec_friccao','tec_desc','tec_limites','pp','maestria','dados_conceito_usados','caminho']
  .forEach((c) => assert(sob.includes(`antes.${c}`), 'campo morto preservado: ' + c));
assert(sob.includes("String(orbit)===k?'selected'"), 'orbita salva volta selecionada');

const idx = fs.readFileSync('index.html', 'utf8');
assert(idx.includes('design-v77'), 'versao v76');
console.log('bugs-silenciosos-v76 ok');
