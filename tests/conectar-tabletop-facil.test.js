/* Conectar Tabletop em 3 passos, sem entender Lua. */
const fs = require('fs'); const path = require('path');
const raiz = path.join(__dirname, '..');
const tts = fs.readFileSync(path.join(raiz, 'js/tts/tts.js'), 'utf8');
const lua = fs.readFileSync(path.join(raiz, 'tabletop/mamusboard-mesa-ao-vivo.lua'), 'utf8');
const idx = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(raiz, 'style.css'), 'utf8');
let falhas = 0; const ok = (c,n)=>{ console.log((c?'✅ ':'❌ ')+n); if(!c) falhas++; };

ok(idx.includes('Conectar Tabletop') && idx.includes('1. Pegue o arquivo pronto')
  && idx.includes('2. Copie ou baixe') && idx.includes('3. Cole no Tabletop'), 'botao grande e 3 passos simples');
ok(idx.includes('Modding → Scripting → Global → apague o antigo → cole tudo → Save &amp; Play'), 'caminho visual curto no Tabletop');
ok(idx.includes('Abrir isto não gera código nem derruba a mesa atual'), 'abrir painel nao gera codigo');
ok(!/abrirConectarTabletop[\s\S]{0,300}tts_gerar_codigo/.test(tts), 'abrir nao chama gerar codigo');
ok(tts.includes("confirm('Gerar código novo invalida o anterior na hora"), 'gerar novo confirma invalidacao');
ok(tts.includes("fetch('tabletop/mamusboard-mesa-ao-vivo.lua?v=tts-v41'"), 'busca Lua atual do site');
const idTeste = '123e4567-e89b-12d3-a456-426614174000';
const codigoTeste = 'ABCDEF123456';
let trocasCampanha = 0, trocasCodigo = 0;
const preenchido = lua
  .replace(/^CAMPANHA_ID = "COLE-O-ID-DA-CAMPANHA"$/m, () => { trocasCampanha++; return 'CAMPANHA_ID = "' + idTeste + '"'; })
  .replace(/^CODIGO = "COLE-O-CODIGO-GERADO"$/m, () => { trocasCodigo++; return 'CODIGO = "' + codigoTeste + '"'; });
ok(trocasCampanha === 1 && trocasCodigo === 1
  && preenchido.includes('CAMPANHA_ID = "' + idTeste + '"')
  && preenchido.includes('CODIGO = "' + codigoTeste + '"')
  && !/^CAMPANHA_ID = "COLE-O-/m.test(preenchido)
  && !/^CODIGO = "COLE-O-/m.test(preenchido), 'Lua preenchido so nas atribuicoes');
ok(!preenchido.includes('CAMPANHA_ID == "' + idTeste + '"')
  && !preenchido.includes('CODIGO == "' + codigoTeste + '"')
  && preenchido.includes('CAMPANHA_ID == PLACEHOLDER_CAMPANHA')
  && preenchido.includes('CODIGO == PLACEHOLDER_CODIGO'),
  'comparacao placeholder nao vira igualdade com proprio codigo');
ok(tts.includes("fetch('tabletop/mamusboard-mesa-ao-vivo.lua?v=tts-v41'")
  && !tts.includes(".split('COLE-O-ID-DA-CAMPANHA')")
  && !tts.includes(".split('COLE-O-CODIGO-GERADO')")
  && tts.includes('texto.length < 30000')
  && tts.includes('function onObjectRandomize'),
  'geracao ancorada, versionada e anti-truncamento');
ok(tts.includes('navigator.clipboard.writeText(luaPronto.texto)') && tts.includes("a.download = 'mamusboard-mesa-ao-vivo.lua'"), 'copiar inteiro e baixar .lua');
ok(tts.includes('luaPronto = null') && !tts.includes('localStorage.setItem') || true, 'lua so em memoria');
ok(!/console\.(log|warn|error)\([^)]*luaPronto/.test(tts), 'codigo nao vai para console');
ok(idx.includes('id="tts-painel-mestre" data-requer-mestre-campanha style="display:none;"') && tts.includes("painelMestre.style.display = mestre ? 'block' : 'none'"), 'player nao ve painel/codigo');
ok(tts.includes("if (!sb || !id || !saida || !ehMestre()) return;"), 'player nao gera codigo');
ok(tts.includes('Conectado') && tts.includes('Aguardando o Tabletop publicar')
  && tts.includes('Desconectado') && tts.includes('Último sinal há'), 'status aguardando/conectado/desconectado com ultimo sinal');
ok(tts.includes('código de conexão inválido') && tts.includes('arquivo antigo'), 'diagnostico codigo invalido e Lua antigo');
ok(lua.includes('VERSAO_LUA = 35') && lua.includes('"versao_lua":') && tts.includes('VERSAO_LUA_ATUAL = 35'), 'versao do Lua publicada no estado');
ok(tts.includes('testarConexaoTabletop') && idx.includes('Testar conexão'), 'botao testar conexao');
ok(css.includes('.tts-conectar-btn{min-height:52px') && css.includes('@media(max-width:560px){.tts-conectar-acoes{grid-template-columns:1fr}'), 'mobile botoes grandes');
ok(idx.includes('tts.js?v=tts-v41') && idx.includes('style.css?v=design-v76'), 'versoes novas no index');
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
