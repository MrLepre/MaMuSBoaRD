const fs = require('fs'); const assert = require('assert'); const vm = require('vm');

/* Índice e capítulos do SRD 5.1 (CC-BY-4.0) íntegros e lazy. */
const indice = JSON.parse(fs.readFileSync('guias/srd-dnd5e/indice.json', 'utf8'));
assert(indice.capitulos.length >= 20, 'capítulos do SRD');
assert(indice.atribuicao.includes('System Reference Document 5.1'), 'atribuição SRD');
assert(indice.atribuicao.includes('creativecommons.org/licenses/by/4.0'), 'link CC-BY');
let total = 0;
for (const cap of indice.capitulos) {
  const dados = JSON.parse(fs.readFileSync(cap.arquivo, 'utf8'));
  assert(dados.blocos.length > 0, 'capítulo com texto: ' + cap.id);
  total += cap.bytes;
}
assert(total < 1700000, 'payload total contido: ' + total);
const magias = JSON.parse(fs.readFileSync('guias/srd-dnd5e/capitulos/magias.json', 'utf8'));
const textoBloco = (b) => typeof b === 'string' ? b
  : [b.titulo || '', ...(b.cabecalho || []), ...(b.linhas || []).flat()].join(' ');
assert(magias.blocos.some((b) => /bola de fogo/i.test(textoBloco(b))), 'busca acha Bola de Fogo');
/* Tabelas reconstruídas: formato válido, acólito legível, sem dado solto. */
let tabelas = 0;
for (const cap of indice.capitulos) {
  const dados = JSON.parse(fs.readFileSync(cap.arquivo, 'utf8'));
  for (const b of dados.blocos) {
    if (typeof b === 'string') {
      assert(!/^d\d+( \d+[-–]?\d*)+$/i.test(b.trim()), 'sem tabela achatada em ' + cap.id + ': ' + b);
    } else {
      tabelas++;
      assert(b.tipo === 'tabela' && Array.isArray(b.cabecalho) && Array.isArray(b.linhas), 'tabela válida em ' + cap.id);
      for (const linha of b.linhas) assert(linha.length === b.cabecalho.length, 'linha completa em ' + cap.id);
    }
  }
}
assert(tabelas >= 250, 'tabelas reconstruídas: ' + tabelas);
const antecedentes = JSON.parse(fs.readFileSync('guias/srd-dnd5e/capitulos/antecedentes.json', 'utf8'));
const tracos = antecedentes.blocos.find((b) => b.tipo === 'tabela' && /Traço de Personalidade/.test((b.cabecalho || []).join(' ')));
assert(tracos && tracos.linhas.length === 8 && tracos.linhas[0][0] === '1', 'traços do acólito em tabela d8');
const classes = JSON.parse(fs.readFileSync('guias/srd-dnd5e/capitulos/classes.json', 'utf8'));
assert(classes.blocos.filter((b) => b.tipo === 'tabela').length === 12, '12 progressões de classe');
assert(classes.blocos.filter((b) => b.tipo === 'tabela').every((b) => b.linhas.length === 20), 'progressões com 20 níveis');
assert(indice.idioma === 'pt-BR' && /Tradução e adaptação/.test(indice.atribuicao), 'tradução indicada na atribuição');
const combate = JSON.parse(fs.readFileSync('guias/srd-dnd5e/capitulos/combate.json', 'utf8'));
assert(combate.blocos.some((b) => /agarrado|iniciativa/i.test(textoBloco(b))), 'combate traduzido');

/* Detecção de sistema D&D: modelo novo, já salvo e nome; não D&D fora. */
const janela = {};
vm.runInNewContext(fs.readFileSync('js/systems/guia-srd-dnd.js', 'utf8'), { window: janela, console });
const eh = janela.MAMUS_GUIA_SRD_DND.sistemaEhDnd;
assert(janela.MAMUS_GUIA_SRD_DND.resolverBusca('fireball') === 'bola de fogo', 'alias fireball');
assert(janela.MAMUS_GUIA_SRD_DND.resolverBusca('grappled') === 'agarrado', 'alias grappled');
const htmlTabela = janela.MAMUS_GUIA_SRD_DND.renderBlocos(
  [{ tipo: 'tabela', titulo: 'Teste', cabecalho: ['d6', 'Ideal'], linhas: [['1', 'Tradição']] }], 'tradição');
assert(htmlTabela.includes('<table class="srd-tabela">') && htmlTabela.includes('<mark>Tradição</mark>'), 'renderiza tabela com destaque');
assert(janela.MAMUS_GUIA_SRD_DND.textoDoBloco({ tipo: 'tabela', titulo: 'T', cabecalho: ['d6'], linhas: [['1', 'Tradição']] }).includes('Tradição'), 'busca lê tabela');
assert(eh({ nome: 'Minha mesa', configuracao: { importacao: { modelo: 'dnd5e' } } }), 'modelo marcado');
assert(eh({ nome: 'D&D 5e', configuracao: { importacao: { fonte: 'modelo padrão dnd5e' } } }), 'já salvo pela fonte');
assert(eh({ nome: 'Dungeons and Dragons caseiro', configuracao: {} }), 'pelo nome');
assert(!eh({ nome: 'Ordem Paranormal', configuracao: { importacao: { modelo: 'ordem-paranormal' } } }), 'Ordem fora');
assert(!eh({ nome: 'Elarion', configuracao: { tipo: 'elarion' } }), 'Elarion fora');
assert(!eh(null), 'sem sistema fora');

/* Modelo padrão marca origem; sanitizador preserva. */
const janela2 = {};
vm.runInNewContext(fs.readFileSync('js/systems/importador-guia.js', 'utf8'), { window: janela2, console, TextDecoder });
vm.runInNewContext(fs.readFileSync('js/systems/modelos-padroes.js', 'utf8'), { window: janela2, console });
const modeloDnd = janela2.MAMUS_MODELOS_PADROES.MODELOS.find((m) => m.id === 'dnd5e');
const proposta = janela2.MAMUS_MODELOS_PADROES.propostaDoModelo(modeloDnd);
assert(proposta.modelo === 'dnd5e', 'proposta marca modelo dnd5e');
const sanitizada = janela2.MAMUS_IMPORTADOR_GUIA.sanitizarProposta(proposta, proposta.fonte);
assert(sanitizada.modelo === 'dnd5e', 'sanitizador preserva modelo');
const app = fs.readFileSync('app.js', 'utf8');
assert(app.includes("tipo:'srd'") && app.includes('sistemaEhDnd'), 'aba Guia ligada ao SRD');
const index = fs.readFileSync('index.html', 'utf8');
assert(index.includes('guia-srd-dnd.js'), 'script no index');
console.log('guia-srd-dnd ok · capítulos', indice.capitulos.length, '· bytes', total);
