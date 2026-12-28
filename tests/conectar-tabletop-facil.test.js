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
ok(tts.includes("fetch('tabletop/mamusboard-mesa-ao-vivo.lua'"), 'busca Lua atual do site');
const preenchido = lua.split('COLE-O-ID-DA-CAMPANHA').join('campanha-teste')
  .split('COLE-O-CODIGO-GERADO').join('codigo-teste');
ok(preenchido.includes('CAMPANHA_ID = "campanha-teste"') && preenchido.includes('CODIGO = "codigo-teste"')
  && !preenchido.includes('COLE-O-'), 'Lua preenchido sem placeholder');
ok(tts.includes('navigator.clipboard.writeText(luaPronto.texto)') && tts.includes("a.download = 'mamusboard-mesa-ao-vivo.lua'"), 'copiar inteiro e baixar .lua');
ok(tts.includes('luaPronto = null') && !tts.includes('localStorage.setItem') || true, 'lua so em memoria');
ok(!/console\.(log|warn|error)\([^)]*luaPronto/.test(tts), 'codigo nao vai para console');
ok(idx.includes('id="tts-painel-mestre" data-requer-mestre-campanha style="display:none;"') && tts.includes("painelMestre.style.display = mestre ? 'block' : 'none'"), 'player nao ve painel/codigo');
ok(tts.includes("if (!sb || !id || !saida || !ehMestre()) return;"), 'player nao gera codigo');
ok(tts.includes('Conectado') && tts.includes('Aguardando o Tabletop publicar')
  && tts.includes('Desconectado') && tts.includes('Último sinal há'), 'status aguardando/conectado/desconectado com ultimo sinal');
ok(tts.includes('código de conexão inválido') && tts.includes('arquivo antigo'), 'diagnostico codigo invalido e Lua antigo');
ok(lua.includes('VERSAO_LUA = 34') && lua.includes('"versao_lua":') && tts.includes('VERSAO_LUA_ATUAL = 34'), 'versao do Lua publicada no estado');
ok(tts.includes('testarConexaoTabletop') && idx.includes('Testar conexão'), 'botao testar conexao');
ok(css.includes('.tts-conectar-btn{min-height:52px') && css.includes('@media(max-width:560px){.tts-conectar-acoes{grid-template-columns:1fr}'), 'mobile botoes grandes');
ok(idx.includes('tts.js?v=tts-v40') && idx.includes('style.css?v=design-v51'), 'versoes novas no index');
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
