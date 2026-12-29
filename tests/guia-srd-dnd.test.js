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
assert(magias.blocos.some((b) => /bola de fogo/i.test(b)), 'busca acha Bola de Fogo');
assert(indice.idioma === 'pt-BR' && /Tradução e adaptação/.test(indice.atribuicao), 'tradução indicada na atribuição');
const combate = JSON.parse(fs.readFileSync('guias/srd-dnd5e/capitulos/combate.json', 'utf8'));
assert(combate.blocos.some((b) => /agarrado|iniciativa/i.test(b)), 'combate traduzido');

/* Detecção de sistema D&D: modelo novo, já salvo e nome; não D&D fora. */
const janela = {};
vm.runInNewContext(fs.readFileSync('js/systems/guia-srd-dnd.js', 'utf8'), { window: janela, console });
const eh = janela.MAMUS_GUIA_SRD_DND.sistemaEhDnd;
assert(janela.MAMUS_GUIA_SRD_DND.resolverBusca('fireball') === 'bola de fogo', 'alias fireball');
assert(janela.MAMUS_GUIA_SRD_DND.resolverBusca('grappled') === 'agarrado', 'alias grappled');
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
