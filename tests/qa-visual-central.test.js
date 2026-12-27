// QA visual design-v5: regressão do print real 27/12 14:38.
const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('style.css','utf8');
const html=fs.readFileSync('index.html','utf8');
const app=fs.readFileSync('app.js','utf8');
const nav=fs.readFileSync('js/nav/nav.js','utf8');
const v5=css.slice(css.indexOf('QA visual (design-v5)'));
assert(v5.length>1000,'camada v5 presente');
// Grade dos atalhos: uma coluna, título sobre descrição (causa raiz)
assert(/\.central-acoes-rapidas button\{display:grid;grid-template-columns:minmax\(0,1fr\)/.test(v5),'atalho em uma coluna');
assert(!/grid-template-columns:34px/.test(v5),'sem coluna fantasma do emoji');
assert(v5.includes('.central-acoes-rapidas button strong{display:block'),'titulo em bloco');
assert(v5.includes('.central-acoes-rapidas button small{display:block'),'descricao em bloco');
// small genérico não é caixa alta com tracking
assert(v5.includes('small{letter-spacing:normal;text-transform:none}'),'small legivel');
// Estado vazio enxuto
assert(v5.includes('#aba-inicio.sem-campanha .central-kpis'),'kpi vazio oculto sem campanha');
assert(app.includes("classList.toggle('sem-campanha'"),'classe sem-campanha alternada');
// Ação principal sem emoji
assert(!app.includes('🏰 Escolher Campanha')&&app.includes('Escolher campanha'),'sem castelo emoji');
assert(!/<span>(👤|👥|⚔️|🎲)<\/span><strong>(Meu personagem|Meu grupo|Mesa tática|Salão de dados)/.test(html),'atalhos sem emoji');
// Sidebar recolhida com rótulo
assert(nav.includes('data-rotulo=')&&nav.includes('aria-label='),'nav com rotulo acessivel');
assert(v5.includes('content:attr(data-rotulo)'),'tooltip do rail recolhido');
// Tema: nenhuma cor fixa nova na camada
assert(!/:\s*#[0-9a-fA-F]{3,8}\b/.test(v5),'sem cor fixa nova v5');
assert(v5.includes('prefers-reduced-motion'),'reduced motion v5');
assert(v5.includes('@media(max-width:520px)'),'mobile estreito v5');
console.log('qa-visual-central OK');
