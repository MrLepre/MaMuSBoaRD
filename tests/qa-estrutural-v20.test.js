const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('style.css','utf8'),nav=fs.readFileSync('js/nav/nav.js','utf8'),
html=fs.readFileSync('index.html','utf8'),app=fs.readFileSync('app.js','utf8');
const v20=css.slice(css.indexOf('design-v20'),css.indexOf('design-v21'));
assert(app.includes("root.style.setProperty('--cam-primary', '#c5a059')"),'sem campanha dourado');
assert(!app.includes("'--cam-primary', '#c21f32'"),'sem vermelho base');
assert(v20.includes('--ds-danger:color-mix(in srgb,crimson'),'perigo semantico');
assert(v20.includes('.btn-ficha-principal,.btn-primario,.btn-nova-campanha'),'primario unico');
assert(v20.includes('.btn-secundario,.btn-contexto-trocar'),'secundario unico');
assert(v20.includes('--ds-medida:1520px'),'medida unica');
assert(v20.includes('.eyebrow-galeria::before,.onboarding-eyebrow::before{content:none}'),'sem losango orfao');
assert(nav.includes('trocarEmojisDoMais(mais)'),'icones do Mais nos grupos movidos');
assert(nav.includes("aba === 'inicio'"),'Central nao finge Jogar ativo');
assert(v20.includes('object-fit:contain'),'galeria ritmo unico');
assert(html.includes('arquivo-imagem-nome'),'nome do arquivo fora do input');
assert(!html.includes('<h3 id="social-perfil-nome">Carregando'),'perfil sem titulo carregando');
assert(/design-v[23456][0-9]/.test(html),'cache bust design');
console.log('qa-estrutural-v20 ok');
