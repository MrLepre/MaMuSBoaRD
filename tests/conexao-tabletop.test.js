/* Codigo de conexao invalido: sem spam, status honesto, reconecta. */
const fs = require('fs'); const path = require('path');
const raiz = path.join(__dirname, '..');
const tts = fs.readFileSync(path.join(raiz, 'js/tts/tts.js'), 'utf8');
const lua = fs.readFileSync(path.join(raiz, 'tabletop/mamusboard-mesa-ao-vivo.lua'), 'utf8');
const idx = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
let falhas = 0; const ok = (c,n)=>{ console.log((c?'✅ ':'❌ ')+n); if(!c) falhas++; };
ok(tts.includes('Tabletop desconectado há') && tts.includes('esta imagem é a última recebida'), 'site diz desconectado e imagem velha');
ok(tts.includes('Gerar código novo invalida o anterior na hora'), 'gerar codigo avisa antes e confirma');
ok(tts.includes('Reconecta sozinho quando o código estiver certo'), 'instrucao de reconexao no site');
ok(lua.includes('codigoInvalidoAvisado') && lua.includes('ciclosAguardandoCodigo = 7'), 'Lua avisa uma vez e espera ~15s');
ok(lua.includes('Desconectado: codigo de conexao invalido'), 'console instrucao curta');
ok(lua.includes('Reconectado: mesa publicada no site'), 'sucesso limpa aviso e reconecta');
ok(lua.includes('CODIGO == "COLE-O-CODIGO-GERADO"'), 'placeholder nao publica nem spamma');
ok(lua.includes('detectarFundo()') && lua.includes('fundoJson()'), 'troca manual do fundo publica no ciclo');
ok(idx.includes('tts.js?v=tts-v31'), 'versao nova servida');
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
