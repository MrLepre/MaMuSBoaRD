const fs=require('fs'),assert=require('assert'),vm=require('vm');
const t=fs.readFileSync('js/tabletop/tabletop.js','utf8');
const m=fs.readFileSync('js/mapa-mobile/mapa-mobile.js','utf8');
const css=fs.readFileSync('style.css','utf8');
const idx=fs.readFileSync('index.html','utf8');
assert(idx.includes('design-v75'),'versao v75');
// 1 OAuth visivel mesmo <=620px (regra antiga escondia .btn-secundario)
assert(css.includes('#form-login .auth-oauth-botoes button{display:block!important'),'oauth visivel mobile');
// 2 painel WT mobile sem sobreposicao
assert(css.includes('.wt-mesa-controles{display:grid;grid-template-columns:1fr 1fr'),'wt controles grade mobile');
assert(css.includes('.wt-fov-controle{grid-column:1/-1'),'slider linha inteira');
// 3 centralizar por pan, nao scrollIntoView
assert(t.includes('function centralizarMapaNoToken')&&t.includes('MAMUS_STATE.tabletop.panX = -escala'),'centraliza pan');
assert(!t.includes("meu.scrollIntoView"),'sem scrollIntoView token');
assert(m.includes("acao === 'centralizar'")&&m.includes('acaoBotaoTokenMapa'),'centralizar mobile site');
// matematica: token 25%/75%, scaler 800x600, zoom100 -> pan 200/-150
const trecho=t.slice(t.indexOf('function centralizarMapaNoToken'),t.indexOf('window.centralizarMapaNoToken'));
const token={dataset:{tokenX:'25',tokenY:'75'},classList:{add(){},remove(){}}};
const ctx={document:{getElementById:id=>id==='vtt-mapa-scaler'?{clientWidth:800,clientHeight:600}:{}},MAMUS_STATE:{tabletop:{zoom:100,panX:0,panY:0}},atualizarTransformMapaVTT(){},setTimeout:()=>{}};
vm.createContext(ctx);vm.runInContext(trecho,ctx);
assert(ctx.centralizarMapaNoToken(token)===true);
assert(ctx.MAMUS_STATE.tabletop.panX===200&&ctx.MAMUS_STATE.tabletop.panY===-150,'pan centraliza token');
// 4 previa fallback
assert(t.includes('meuTokenNoMapa() : null) || todos[0]'),'previa fallback token mestre');
assert(!t.includes('Nenhum token de player no mapa para prévia'),'sem erro previa antiga');
// 5 selecao token
assert(t.includes('function selecionarTokenMapa')&&t.includes('vtt-token-info'),'selecao com info');
assert(t.includes("jaSelecionado !== '1'"),'primeiro clique seleciona');
// 6 render inicial overlay + cached
assert(t.includes('vtt-mapa-carregando')&&t.includes('function mapaImagemCarregada'),'overlay carga');
assert(t.includes('imgMapa.complete && imgMapa.naturalWidth'),'imagem cache desenha');
console.log('fix-live-v75 ok');
