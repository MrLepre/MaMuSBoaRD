const fs=require('fs'),assert=require('assert');
const ficha=fs.readFileSync('ficha-generica.html','utf8');
const eter=fs.readFileSync('ficha-eter-brasas.html','utf8');
const chars=fs.readFileSync('js/characters/characters.js','utf8');
const html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('service-worker.js','utf8');
// chave publica correta (typo mJmFj travava a ficha generica/World Trigger)
assert(!ficha.includes('sb_publishable_mJmFj')&&!eter.includes('sb_publishable_mJmFj'),'sem chave com typo');
assert(ficha.includes('sb_publishable_mJmJf'),'chave correta na ficha generica');
// pai entrega sistema+dados ao iframe (funcao nao existia: WT dependia so da query)
assert(chars.includes('global.abrirFichaGenericaNoIframe = function'),'helper definido');
assert(chars.includes("postMessage({ type: 'cronicas-camelot-carregar-sistema', sistema }"),'envia sistema');
assert(chars.includes("postMessage({ type: 'cronicas-camelot-carregar-ficha', dados"),'envia dados');
// erro honesto com timeout e retry, botoes desabilitados carregando, sem emoji
assert(ficha.includes("setTimeout(()=>rej(new Error('tempo esgotado')),8000)"),'timeout 8s');
assert(ficha.includes('mostrarErroCarregamento')&&ficha.includes('Tentar novamente'),'erro com retry');
assert(ficha.includes('id="btn-enviar" onclick="enviar()" disabled'),'enviar desabilitado carregando');
assert(!/⚔️ Enviar|💾 Salvar|📜 Imprimir/.test(ficha),'sem emoji nos botoes de acao');
assert(html.includes('design-v60')&&html.includes('marco6-characters-v8')&&sw.includes('mamus-cache-v131'),'cache bust v33');
console.log('qa-estrutural-v33 ok');
