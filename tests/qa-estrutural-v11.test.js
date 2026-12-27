/* QA estrutural design-v19: SW update, gate global, sessao mestre,
   sistemas logado, sair visivel, nav, azul domado, 1180, truncamento,
   emoji atividade, galeria, grupo, diario, perfil. */
const fs=require('fs');const assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const css=fs.readFileSync('style.css','utf8');
const app=fs.readFileSync('app.js','utf8');
const sw=fs.readFileSync('service-worker.js','utf8');
const nav=fs.readFileSync('js/nav/nav.js','utf8');
const sys=fs.readFileSync('js/systems/systems.js','utf8');
const chars=fs.readFileSync('js/characters/characters.js','utf8');
const social=fs.readFileSync('js/social/social.js','utf8');
const cofre=fs.readFileSync('js/notas/cofre.js','utf8');

/* SW: network-first no-cache, skipWaiting/claim, registro com update+reload unico */
assert(sw.includes('mamus-cache-v95')&&sw.includes("cache:'no-cache'")&&sw.includes('skipWaiting')&&sw.includes('clients.claim')&&sw.includes('SKIP_WAITING'),'SW v78');
assert(html.includes('design-v28')&&html.includes('updateViaCache:"none"')&&html.includes('reg.update()')&&html.includes('controllerchange')&&html.includes('mamus_sw_reload_v15'),'registro SW update');
assert(html.includes('nav-v20')&&html.includes('cofre-v22')&&html.includes('social-v6'),'assets versionados');

/* Sessao: campo certo nos dois consumidores + alias */
assert(app.includes("nomeAba==='sessoes'&&!estadoGate.mestre"),'sessoes usa estado.mestre');
assert(app.includes("item.aba==='sessoes') return estado.mestre;"),'menu mobile sessões mestre');
assert(app.includes('mestreCampanha: ehMestreDaCampanhaAtual()'),'alias mestreCampanha');

/* Sistemas/perfil: estado inicial honesto */
assert(html.includes('Carregando sistemas…')&&!html.includes('Faça login para carregar os sistemas'),'sistemas inicial');
assert(sys.includes('Carregando sistemas…')&&sys.includes('comTimeout')&&sys.includes('Tentar de novo'),'sistemas timeout/retry');
assert(html.includes('id="social-perfil-status" class="social-badge" aria-live="polite">Carregando…'),'perfil papel inicial');
assert(html.includes('Carregando sua rede…'),'rede inicial');
assert(social.includes("c.textContent='—'"),'erro de rede nao vira 0');

/* Sair visivel + nav um ativo */
assert(nav.includes('data-hub="sair"')&&nav.includes('Sair da campanha'),'sair no hub');
assert(nav.includes("querySelectorAll('.abas-navegacao .nav-grupo button"),'nav limpa ativo dos grupos');
const v11=css.slice(css.indexOf('Estrutural (design-v11)'));
assert(v11.includes('max-width:1180px')&&v11.includes('.btn-contexto-sair'),'container 1180 + sair');
assert(v11.includes('text-overflow:clip')&&v11.includes('overflow-wrap:anywhere'),'truncamento');
assert(!/#[0-9a-f]{6}/i.test(v11),'sem cor fixa nova v11');

/* Galeria/grupo/diario */
assert(cofre.includes('vistosGal')&&cofre.includes('galeria-privada')&&cofre.includes('__mamusSyncGaleria')&&cofre.includes('data-galeria-mostrar'),'galeria dedupe/assinada/apresentacao');
assert(chars.includes('__grupoCargaSeq')&&chars.includes("aria-busy")&&chars.includes('Nenhuma ficha encontrada no grupo ainda'),'grupo timeout/erro/vazio');
assert(app.includes('mensagemAmigavelDiario')&&!app.includes("mostrarPopup('Execute o SQL das sessões para ativar o diário.')"),'diario amigavel');

/* Comportamento: varredura global limpa qualquer controle liberado */
const ini=app.indexOf('const MOTIVOS_GATE');
const fim=app.indexOf('let aplicandoGate');
assert(ini>=0&&fim>ini);
function el(attrs,title,disabled){
  const e={attrs:{...attrs},dataset:{},parentElement:null,disabled:!!disabled,
    hasAttribute(k){return k in this.attrs},
    getAttribute(k){return k==='title'?(this._title??null):(this.attrs[k]??null)},
    setAttribute(k,v){if(k==='title')this._title=v;else this.attrs[k]=v},
    removeAttribute(k){if(k==='title')this._title=null;else delete this.attrs[k]}};
  e._title=title??null; return e;
}
const livre=el({},'Selecione uma campanha primeiro');
const livreLogin=el({},'Faça login primeiro');
const vazio=el({},'');
const gated=el({'data-requer-campanha':''},'Selecione uma campanha primeiro',true);
const real=el({},'Recolher menu lateral');
const todos=[livre,livreLogin,vazio,gated,real];
global.document={body:{},querySelectorAll:()=>todos};
eval(app.slice(ini,fim));
const estado={logado:true,carregando:false,temCampanha:true,mestre:true,mestreGlobal:false};
assert.strictEqual(limparTitulosGatePresos(estado),3,'limpa 3 presos');
assert.strictEqual(livre._title,null);assert.strictEqual(livreLogin._title,null);
assert.strictEqual(vazio._title,null);assert.strictEqual(real._title,'Recolher menu lateral');
const estadoSem={logado:true,carregando:false,temCampanha:false,mestre:false,mestreGlobal:false};
assert.strictEqual(limparTitulosGatePresos(estadoSem),0,'gated desabilitado mantem motivo');
assert.strictEqual(gated._title,'Selecione uma campanha primeiro');

/* Comportamento: azul vivo domado, cor sobria intacta */
const dIni=app.indexOf('function domarCorTema');
const dFim=app.indexOf('function aplicarTemaMesa');
eval(app.slice(dIni,dFim));
function hsl(hex){const[r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;
  return{sat:d?(l>0.5?d/(2-mx-mn):d/(mx+mn)):0,l};}
for(const vivo of ['#39b8ff','#3f8cff']){
  const domado=domarCorTema(vivo),h=hsl(domado);
  assert(h.sat<=0.60&&h.l<=0.53,`${vivo} domado -> ${domado} sat=${h.sat} l=${h.l}`);
  assert(parseInt(domado.slice(5,7),16)>parseInt(domado.slice(1,3),16),'continua azul');
}
assert.strictEqual(domarCorTema('#6b5a44'),'#6b5a44','sobria intacta');

/* Comportamento: atividade sem emoji + diario amigavel */
const aIni=app.indexOf('function semEmojiAtividade');
eval(app.slice(aIni,app.indexOf('function carregarAtividadesCentral')));
assert.strictEqual(semEmojiAtividade('🎲 Sessão 🔥 iniciada'),'Sessão iniciada');
global.window={};
const mIni=app.indexOf('function mensagemAmigavelDiario');
eval(app.slice(mIni,app.indexOf('window.mensagemAmigavelDiario')));
assert(!/SQL|PGRST|relation/.test(mensagemAmigavelDiario({code:'42P01',message:'relation "sessao_diarios" does not exist'})));
assert(/permissão/.test(mensagemAmigavelDiario({code:'42501',message:'row-level security'})));
assert(/sessão expirou/.test(mensagemAmigavelDiario({message:'JWT expired'})));
console.log('qa-estrutural-v11 ok');
