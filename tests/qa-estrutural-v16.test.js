const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('style.css','utf8'),nav=fs.readFileSync('js/nav/nav.js','utf8'),
app=fs.readFileSync('app.js','utf8'),idx=fs.readFileSync('index.html','utf8'),
chars=fs.readFileSync('js/characters/characters.js','utf8'),sw=fs.readFileSync('service-worker.js','utf8');
assert(nav.includes('document.body.appendChild(mais)'),'Mais flyout fora da sidebar');
assert(css.includes('#nav-mais{position:fixed')&&css.includes('scrollbar-width:thin'),'flyout rolagem indicada');
assert(css.includes('#btn-nav-mais.aberto:not(.atual)'),'um ativo so');
assert(chars.includes('skeleton-linhas')&&chars.includes('12000'),'fichas skeleton+timeout');
assert(css.includes('min-height:100dvh'),'fundo altura total');
assert(idx.includes('data-tooltip="Notificações"')&&app.includes("setAttribute('data-tooltip', motivo)"),'tooltip sino/desabilitado');
assert(idx.includes('design-v59')&&idx.includes('nav-v22')&&idx.includes('marco6-characters-v8'),'versoes v16');
assert(sw.includes('mamus-cache-v130'),'cache v83');
const bloco=css.slice(css.indexOf('design-v16'),css.indexOf('design-v17'));
assert(!/#[0-9a-fA-F]{3,8}\b/.test(bloco.replace('#000','')),'sem cor fixa nova v16');
console.log('qa-estrutural-v16 ok');
