const fs=require('fs'),assert=require('assert');
const t=fs.readFileSync('js/tabletop/tabletop.js','utf8');
const m=fs.readFileSync('js/mapa-mobile/mapa-mobile.js','utf8');
const idx=fs.readFileSync('index.html','utf8');
assert(t.includes('id="vtt-btn-meu-token"')&&t.includes('Adicionar token'),'botão visível toolbar');
assert(t.indexOf('vtt-btn-meu-token')<t.indexOf('<details class="vtt-ajustes">'),'fora de Ajustes');
assert(t.includes('vtt-sem-token')&&t.includes('não precisa de squad'),'estado vazio orienta sem squad');
assert(t.includes('function acaoBotaoTokenMapa')&&t.includes('abrirModalConfigToken()'),'sem token abre criação');
assert(t.includes("meu ? 'Meu token' : 'Adicionar token'"),'com token vira Meu token');
assert(t.includes('|| obterMeuNickWT()'),'squad automático pelo nick');
assert(m.includes('data-mapa-mobile-acao="meu-token"'),'mobile Mais tem token');
assert(idx.includes('design-v74'),'versão');
// Clique no card dentro do canvas nao pode ser roubado pelo pan:
assert(t.includes("closest('.vtt-token, .vtt-sem-token, button"),'pointerdown ignora interativos');
// Modal abre antes de qualquer await (feedback imediato):
assert(t.indexOf('Abrindo criação do token')<t.indexOf('await carregarTriggersDaFichaWorldTrigger(); } } catch'),'modal imediato');
// Inputs hidden com aspas validas:
assert(!t.includes('value=">'),'hidden sem aspa quebrada');
// Clique simulado em vm: sem token, acao chama abrirModalConfigToken
const vm=require('vm');
const trecho=t.slice(t.indexOf('function acaoBotaoTokenMapa()'),t.indexOf('window.acaoBotaoTokenMapa'));
let abriu=0;
const ctx={meuTokenNoMapa:()=>null,abrirModalConfigToken:async()=>{abriu++;},mostrarPopup:()=>{},console};
vm.createContext(ctx); vm.runInContext(trecho,ctx); ctx.acaoBotaoTokenMapa();
assert(abriu===1,'clique sem token abre criacao');
console.log('botao-token-mapa ok');
