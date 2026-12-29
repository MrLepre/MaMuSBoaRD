const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('style.css','utf8'),html=fs.readFileSync('index.html','utf8'),
cofre=fs.readFileSync('js/notas/cofre.js','utf8'),chars=fs.readFileSync('js/characters/characters.js','utf8');
const v22=css.slice(css.indexOf('design-v22'));
assert(html.includes('Personagens da mesa')&&html.includes('Seu personagem'),'cabecalho unico fichas');
assert(cofre.includes('Cofre da campanha'),'cabecalho unico notas');
assert(v22.includes('.cabecalho-campanhas::before'),'sem losango orfao');
assert(v22.includes('#btn-nav-mais.aberto{'),'mais aberto nao e ativo');
assert(v22.includes('.skeleton-grade')&&cofre.includes('skeleton-grade'),'skeleton galeria grade real');
assert(v22.includes('.skeleton-linhas')&&chars.includes('skeleton-linhas'),'skeleton fichas linhas reais');
assert(v22.includes('object-fit:cover'),'galeria retangular');
assert(!/:(#[0-9a-fA-F]{3,8})\b/.test(v22.replace(/\/\*[\s\S]*?\*\//g,'')),'sem cor fixa nova v22');
assert(html.includes('style.css?v=design-v63')&&html.includes('cofre-v26'),'cache bust v22');
console.log('qa-estrutural-v22 ok');
