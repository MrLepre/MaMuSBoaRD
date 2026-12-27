// Identidade Távola Viva (design-v3): assinatura sem cor fixa nova.
const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('style.css','utf8');
const html=fs.readFileSync('index.html','utf8');
const sw=fs.readFileSync('service-worker.js','utf8');
const doc=fs.readFileSync('docs/identidade-visual.md','utf8');
const camada=css.slice(css.indexOf('Identidade visual (design-v3)'));
assert(camada.length>5000,'camada design-v3 presente');
assert(doc.includes('Távola Viva')&&doc.includes('Recusa'),'filosofia documentada');
assert(camada.includes('background-size')&&camada.includes('56px 56px'),'grade de mapa no canvas');
assert(camada.includes('rotate(45deg)'),'losango do dado');
assert(camada.includes('var(--ds-primary)')&&camada.includes('var(--ds-accent)'),'cor do tema sistema/campanha');
assert(!/#[0-9a-fA-F]{3,8}\b/.test(camada),'nenhuma cor fixa nova na camada');
assert(camada.includes('prefers-reduced-motion'),'reduced motion');
assert(camada.includes('@media(max-width:430px)'),'mobile estreito');
assert(html.includes('style.css?v=design-v3'),'style design-v3');
assert(sw.includes('mamus-cache-v70'),'cache v70');
console.log('identidade-visual OK');
