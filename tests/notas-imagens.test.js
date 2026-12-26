/* Imagens das notas: repetida, mesmo nome em pastas diferentes,
   faltando, ambígua, reimportação sem duplicar, SQL de privacidade. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const raiz = path.join(__dirname, '..');
const codigo = fs.readFileSync(path.join(raiz, 'js/notas/cofre.js'), 'utf8');
const janela = { addEventListener() {}, MAMUS_SUPABASE: null };
const ctx = vm.createContext({
  window: janela,
  document: { addEventListener() {}, getElementById: () => null, querySelectorAll: () => [] },
  localStorage: { getItem: () => null, setItem() {} },
  location: { hash: '' }, console, Blob, Response, TextDecoder, DecompressionStream,
});
vm.runInContext(codigo, ctx);
const T = janela.__cofreTest;
let falhas = 0;
const ok = (c, n) => { console.log((c ? '✅ ' : '❌ ') + n); if (!c) falhas++; };

const notas = [
  { id: 'n1', titulo: 'Dragão', chave_importacao: 'obsidian:03_Bestiario/Dragao.md',
    conteudo: '🖼️ [imagem: dragao.png]\n🖼️ [imagem: mapa.png]' },
  { id: 'n2', titulo: 'Vila', chave_importacao: 'obsidian:01_Mundo/Vila.md',
    conteudo: '🖼️ [imagem: mapa.png]\n🖼️ [imagem: sumiu.png]' },
  { id: 'n3', titulo: 'Segredo', chave_importacao: 'obsidian:02_Personagens/Segredo.md',
    conteudo: '![[retrato.jpg]]' },
];
const arquivos = [
  { caminho: 'Cofre/99_Anexos/dragao.png', tamanho: 1000 },
  { caminho: 'Cofre/03_Bestiario/mapa.png', tamanho: 2000 },
  { caminho: 'Cofre/01_Mundo/mapa.png', tamanho: 3000 },
  { caminho: 'Cofre/99_Anexos/retrato.jpg', tamanho: 4000 },
  { caminho: 'Cofre/99_Anexos/retrato.jpg', tamanho: 4000 },
  { caminho: 'Cofre/.obsidian/lixo.png', tamanho: 10 },
  { caminho: 'Cofre/99_Anexos/enorme.png', tamanho: 13 * 1024 * 1024 },
];
const plano = T.planejarImagens(arquivos, notas, new Set());
ok(plano.imagens.length === 4, '4 imagens únicas (repetida e .obsidian fora)');
ok(plano.grandes === 1, 'imagem acima de 12 MB fora');
ok(plano.faltando === 1 && plano.faltam[0] === 'sumiu.png', 'faltando reportada');
const mapaBest = plano.imagens.find(i => i.caminho === '03_Bestiario/mapa.png');
const mapaMundo = plano.imagens.find(i => i.caminho === '01_Mundo/mapa.png');
ok(mapaBest.notas.map(n => n.id).join() === 'n1', 'mapa.png do bestiário liga só na nota da mesma pasta');
ok(mapaMundo.notas.map(n => n.id).join() === 'n2', 'mapa.png do mundo liga só na nota da mesma pasta');
ok(plano.usadas === 4, 'todas usadas ligadas');
ok(T.resolverImagem('mapa.png', ['a/mapa.png', 'b/mapa.png'], 'c') === null, 'ambígua não mistura');
ok(T.extrairReferenciasImagem('![[x.png|300]] ![alt](pasta/y.jpg)').join() === 'x.png,pasta/y.jpg', 'referências wikilink e markdown');

const deNovo = T.planejarImagens(arquivos, notas,
  new Set(plano.imagens.map(i => i.chave_importacao)));
ok(deNovo.novas === 0 && deNovo.existentes === 4, 'reimportar não duplica');

const sql = fs.readFileSync(path.join(raiz, 'sql-notas-imagens-galeria.sql'), 'utf8');
ok(sql.includes("'notas-imagens', 'notas-imagens', false"), 'bucket privado');
ok(sql.includes('publico = false') && sql.includes("pasta = 'Imagens das notas'"), 'álbum nasce não-público');
ok(sql.includes('nota_legivel') && sql.includes('imagem_nota_legivel'), 'leitura segue a nota');
ok(!/create policy[^;]*for select[^;]*using \(true\)/i.test(sql), 'nenhuma leitura aberta');
ok(codigo.includes('🖼️ Importar imagens das notas'), 'botão claro nas Notas');
ok(codigo.includes('window.carregarGaleria'), 'galeria carrega álbum');
ok(codigo.includes('data-cofre-imagem-galeria'), 'imagem na nota abre galeria');
ok(codigo.includes('data-galeria-nota'), 'galeria abre nota');

console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
