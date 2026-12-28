// Sem box-in-box (design-v4): canvas contínuo, divisor fino, card só mídia.
const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('style.css','utf8'),html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('service-worker.js','utf8');
const camada=css.slice(css.indexOf('Sem caixas (design-v2)'),css.indexOf('Identidade visual (design-v3)'));
assert(camada.length>2000,'camada design-v4 presente');
// nenhuma cor fixa nova
const hexes=[...camada.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m=>m[0].toLowerCase());
assert(hexes.every(h=>['#000','#fff'].includes(h)),'cor fixa nova: '+[...new Set(hexes)].join(','));
assert(!/linear-gradient|radial-gradient/.test(camada),'sem gradiente');
// superfícies achatadas
for(const t of ['.card-secao','.card-campanha{','.cofre-lateral','.nota-card','.card-sistema','.abas-navegacao button{','border:none','border-bottom:1px solid var(--ds-linha)','background:transparent'])
  assert(camada.includes(t),'falta '+t);
// campanha ativa dominante + ações secundárias texto
assert(camada.includes('.card-campanha.ativa{')&&camada.includes('inset 3px 0 0 var(--ds-primary)'),'ativa dominante');
assert(camada.includes('.card-campanha .btn-perigo-campanha'),'perigo discreto');
// elevação só modal/folha/toast: sombra na camada só via variável de elevação
const sombras=[...camada.matchAll(/box-shadow:([^;}]+)/g)].map(m=>m[1].trim());
assert(sombras.every(s=>s==='none'||s.startsWith('inset')||s==='var(--ds-shadow)'),'sombra fora de modal/folha/toast: '+sombras.join(' | '));
// tema continua mandando
assert(camada.includes('var(--ds-primary)')&&camada.includes('var(--ds-bg)'),'variáveis do tema');
// versões
assert(html.includes('style.css?v=design-v47'),'style design-v4');
assert(sw.includes('mamus-cache-v117'),'cache v75');
console.log('sem-caixas OK');
