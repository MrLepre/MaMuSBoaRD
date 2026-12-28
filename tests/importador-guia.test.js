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
assert(suja.pericias.length <= 80, 'teto de perícias');

const index = fs.readFileSync('index.html', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const css = fs.readFileSync('style.css', 'utf8');
const edge = fs.readFileSync('supabase/functions/importar-sistema-guia/index.ts', 'utf8');
const sql = fs.readFileSync('sql-sistemas-privados-campanha.sql', 'utf8');
assert(index.includes('btn-importar-guia') && index.includes('importador-guia-arquivo')
  && index.includes('importador-guia-direitos') && index.includes('sistema-visibilidade')
  && index.includes('importador-guia.js?v=importador-guia-v1'), 'UI do importador');
assert(app.includes('async function salvarSistema()'), 'salvarSistema existe (botão não é morto)');
assert(edge.includes('AI_API_KEY') && edge.includes('IA_NAO_CONFIGURADA') && !/sk-[A-Za-z0-9]/.test(edge), 'IA sem chave no código');
assert(sql.includes('privado_campanha') && sql.includes('eh_membro_da_campanha'), 'RLS privado por campanha');
assert(sql.includes('cm.user_id = auth.uid()') && !sql.includes('cm.usuario_id'), 'campanha_membros usa user_id');
assert(css.includes('@media(max-width:700px)') && css.includes('.importador-guia .builder-acoes button'), 'mobile do importador');
assert(index.includes('for="importador-guia-direitos"') && css.includes('.importador-direitos span{pointer-events:none}') && css.includes('padding:0!important;position:relative;z-index:4;pointer-events:auto!important'), 'checkbox direitos clicavel (label/for, sem padding, acima de overlay)');
console.log('importador-guia ok');
