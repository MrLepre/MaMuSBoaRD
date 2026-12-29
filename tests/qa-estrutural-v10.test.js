/* QA estrutural design-v19: gate sem titulo preso, desselecionar,
   um ativo, container unico, botao contido, vazio desenhado. */
const fs=require('fs');const assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const css=fs.readFileSync('style.css','utf8');
const app=fs.readFileSync('app.js','utf8');
const nav=fs.readFileSync('js/nav/nav.js','utf8');
const camp=fs.readFileSync('js/campaigns/campaigns.js','utf8');
const social=fs.readFileSync('js/social/social.js','utf8');
const cofre=fs.readFileSync('js/notas/cofre.js','utf8');
const tts=fs.readFileSync('js/tts/tts.js','utf8');
assert(html.includes('design-v62')&&html.includes('nav-v22')&&html.includes('cofre-v26'),'versoes v10');
assert(app.includes('MOTIVOS_GATE')&&app.includes('capturarTituloOriginal')&&app.includes('motivoGateDoControle'),'gate fonte unica');
assert(app.includes('MutationObserver')&&app.includes('agendarGate'),'gate conteudo dinamico');
assert(app.includes('function desselecionarCampanha')&&app.includes('mamus_sem_campanha_explicito'),'desselecionar explicito');
assert(camp.includes('__mamusCampanhasCarregando')&&camp.includes('semExplicito'),'loading e sem restaurar explicito');
assert(html.includes('Sair da campanha'),'sair no contexto');
assert(nav.includes("mais.classList.remove('ativo')")&&nav.includes("classList.toggle('aberto'"),'Mais nao e segundo ativo');
assert(app.includes('carregarFichasDoGrupo()')&&app.includes("nomeAba === 'grupo'"),'grupo carrega ao abrir');
assert(app.includes('aoTopo')&&app.includes('document.documentElement.scrollTop = 0'),'scroll topo');
assert(!app.includes('escaparHTML(a.icone)'),'atividade sem emoji armazenado');
assert(social.includes('Carregando sua rede'),'perfil loading honesto');
assert(cofre.includes('data-galeria-limpar')&&cofre.includes('estado-vazio-desenhado'),'galeria vazio com acao');
assert(tts.includes('data-tts-acao="centralizar"')&&tts.includes('<circle cx="12" cy="12" r="3.2"/>'),'centralizar com icone');
const v10=css.slice(css.indexOf('Estrutural (design-v10)'));
assert(v10.includes('#conteudo-aplicacao main,#contexto-campanha'),'container unico');
assert(v10.includes('max-width:min(360px,100%)'),'primario contido');
assert(v10.includes('button{background:transparent'),'generico nao primario');
assert(!/#[0-9a-f]{6}/i.test(v10),'sem cor fixa nova no design-v19');
console.log('qa-estrutural-v10 ok');

/* Comportamento: titulo de gate nao sobrevive a liberacao,
   inclusive em filho de container gated (bug da auditoria v9). */
const ini=app.indexOf('const MOTIVOS_GATE');
const fim=app.indexOf('let aplicandoGate');
assert(ini>=0&&fim>ini,'funcoes gate encontradas');
global.document={body:{}};
eval(app.slice(ini,fim));
function el(attrs,title){
  const e={attrs:{...attrs},dataset:{},parentElement:null,
    hasAttribute(k){return k in this.attrs},
    getAttribute(k){return k==='title'?(this._title??null):(this.attrs[k]??null)},
    setAttribute(k,v){if(k==='title')this._title=v;else this.attrs[k]=v},
    removeAttribute(k){if(k==='title')this._title=null;else delete this.attrs[k]}};
  e._title=title||null; return e;
}
const estadoSem={logado:true,carregando:false,temCampanha:false,mestre:false,mestreGlobal:false};
const estadoCom={logado:true,carregando:false,temCampanha:true,mestre:true,mestreGlobal:false};
const container=el({'data-requer-campanha':''});
const filho=el({},'Titulo real'); filho.parentElement=container;
let motivo=motivoGateDoControle(filho,estadoSem);
assert.strictEqual(motivo,'Selecione uma campanha primeiro');
aplicarTituloGate(filho,false,motivo);
assert.strictEqual(filho._title,'Selecione uma campanha primeiro');
motivo=motivoGateDoControle(filho,estadoCom);
assert.strictEqual(motivo,'');
aplicarTituloGate(filho,true,'');
assert.strictEqual(filho._title,'Titulo real','titulo original volta, gate some');
const preso=el({'data-requer-login':''},'Faça login primeiro');
aplicarTituloGate(preso,true,'');
assert.strictEqual(preso._title,null,'titulo preso de sessao anterior some');
console.log('qa-estrutural-v10 comportamento ok');
