// Design profissional + tema por sistema/campanha manda na UI inteira.
const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('style.css','utf8'),app=fs.readFileSync('app.js','utf8'),html=fs.readFileSync('index.html','utf8');
const camada=css.slice(css.indexOf('Sistema visual profissional'),css.indexOf('Identidade visual (design-v3)'));
assert(camada.length>3000,'camada design-v1 presente');
// nenhuma cor fixa nova na camada (só #000/#fff como mistura neutra do tema)
const hexes=[...camada.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m=>m[0].toLowerCase());
assert(hexes.every(h=>['#000','#fff'].includes(h)),'cor fixa nova na camada: '+[...new Set(hexes)].join(','));
assert(!/linear-gradient|radial-gradient/.test(camada),'sem gradiente genérico na camada');
for(const t of ['--ds-surface:var(--cam-panel)','--ds-primary:var(--cam-primary)','--ds-text:var(--cam-text','color-mix','min-height:44px','prefers-reduced-motion','focus-visible','aspect-ratio:4/3'])assert(camada.includes(t),'falta '+t);
// tema sistema alimenta --cam-* inteiro e base limpa --tema-* velho
for(const v of ['--cam-bg','--cam-panel','--cam-panel-alt','--cam-primary','--cam-on-primary','--cam-gold','--cam-border','--cam-text'])assert(app.includes(`setProperty('${v}'`),v);
assert(app.includes('removeProperty'),'base limpa tema anterior');
assert(html.includes('style.css?v=design-v51')&&html.includes('app.js?v=design-v51'),'versão design-v4');
// contraste: texto sobre primária de cada tema conhecido + base
function lum(h){const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*c[0]+.7152*c[1]+.0722*c[2]}
function cr(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
function sobre(bg){const l=lum(bg);return (l+.05)/.055>1.05/(l+.05)?'#17130d':'#ffffff'}
for(const primaria of ['#c21f32','#8b1e3f','#39b8ff','#3f8cff','#c5a059']){
  const r=cr(primaria,sobre(primaria));assert(r>=4.5,`contraste botão ${primaria} = ${r.toFixed(2)}`);
}
for(const fundo of ['#100609','#080a10','#071018','#070b14'])assert(cr(fundo,'#eadfd0')>=4.5,'texto sobre fundo '+fundo);
console.log('design-tema OK');
