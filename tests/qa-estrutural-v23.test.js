const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('style.css','utf8'),html=fs.readFileSync('index.html','utf8'),
nav=fs.readFileSync('js/nav/nav.js','utf8'),social=fs.readFileSync('js/social/social.js','utf8'),
cofre=fs.readFileSync('js/notas/cofre.js','utf8');
const v23=css.slice(css.indexOf('design-v23'));
assert(v23.includes('--ds-container')&&v23.includes('.central-personagem-card'),'container central');
assert(v23.includes('.card-secao .card-secao'),'sem box-in-box');
assert(v23.includes('#btn-nav-mais.aberto:not(.atual)'),'um ativo');
assert(nav.includes("logo.classList.toggle('atual'"),'central no logo');
assert(v23.includes('.cofre-nivel-btn.ativo')&&v23.includes('border-bottom:3px solid transparent'),'abas notas');
assert(v23.includes('.galeria-item{')&&v23.includes('.ficha-grupo-linha{')&&v23.includes('.card-sistema{'),'objetos com container');
assert(v23.includes('comunidade-conteudo-carregando')&&social.includes('comunidade-conteudo-carregando'),'skeleton perfil');
assert(cofre.includes('skeleton-linhas')&&cofre.includes('aria-label="Carregando notas"'),'skeleton notas');
assert(v23.includes('input[type="range"]::-webkit-slider-thumb'),'slider tema');
assert(v23.includes('*::-webkit-scrollbar-thumb'),'scrollbar tema');
assert(v23.includes('input[type="datetime-local"]'),'data tema');
assert(v23.includes('summary::after'),'details tema');
assert(!html.includes('id="social-amigos-count" class="social-badge" aria-live="polite">…'),'rede sem reticencias');
assert(!/:(#[0-9a-fA-F]{3,8})\b/.test(v23.replace(/\/\*[\s\S]*?\*\//g,'')),'sem cor fixa nova v23');
assert(html.includes('style.css?v=design-v74')&&html.includes('nav-v22')&&html.includes('cofre-v26')&&html.includes('social-v10'),'cache bust v23');
console.log('qa-estrutural-v23 ok');
