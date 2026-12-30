const fs=require('fs'),assert=require('assert'),vm=require('vm');
const wt=fs.readFileSync('js/systems-modules/world-trigger.js','utf8');
const tabletop=fs.readFileSync('js/tabletop/tabletop.js','utf8');
const idx=fs.readFileSync('index.html','utf8');
assert(idx.includes('design-v77')&&idx.includes('marco8-modules-v5')&&idx.includes('vtt-normal-v9'),'versoes v74');
assert(tabletop.includes('validarMovimentoWT'),'drag valida movimento');

function token(id,nome,x,y,extra={}){return{id,dataset:{tokenId:id,tokenNome:nome,tokenX:x,tokenY:y,tokenSquad:extra.squad||'',tokenOwnerNick:extra.ownerNick||nome,tokenTipo:extra.tipo||'player',tokenTrion:extra.trion??'',tokenBagworm:String(!!extra.bagworm),tokenChameleon:String(!!extra.chameleon),tokenDirecao:0,tokenAnguloVisao:90,tokenAlcanceVisao:8,tokenTriggers:'[]'},style:{left:x+'%',top:y+'%',setProperty(){}}}}
let mestre=true;
const eu=token('token_eu','Eu',10,50,{squad:'A-01',trion:30});
const npc=token('token_eu_npc_1','NPC 1',15,50,{squad:'A-01',ownerNick:'Eu',tipo:'npc_squad',trion:20});
const inimigo=token('token_inimigo','Inimigo',90,50,{squad:'B-02',trion:30});
const tokens=[eu,npc,inimigo];
const scaler={clientWidth:1000,clientHeight:1000,getBoundingClientRect:()=>({width:1000,height:1000,left:0,top:0})};
const popups=[];
const ctx={console,window:{},setTimeout,setInterval:()=>1,requestAnimationFrame:f=>f(),
 document:{getElementById:id=>id==='vtt-mapa-scaler'?scaler:id==='user-nick-display'?{innerText:'Eu'}:(tokens.find(t=>t.id===id)||null),
  querySelectorAll:s=>s==='.vtt-token'?tokens:[],addEventListener:()=>{},activeElement:null},
 localStorage:{getItem:()=>null,setItem:()=>{}},
 MAMUS_STATE:{system:{current:{nome:'World Trigger'}},character:{current:null},tabletop:{gridSize:50,zoom:100,panX:0,panY:0}},
 obterCampanhaIdAtual:()=>'camp-1',escaparHTML:s=>String(s??''),mostrarPopup:t=>popups.push(t),tocarSom:()=>{},
 ehMestreDaCampanhaAtual:()=>mestre,supabaseClient:null,canalMesa:null,
 transmitirMovimentoToken:()=>{},agendarPersistenciaToken:()=>{},atualizarPosicaoTokenLocal:(t,x,y)=>{t.style.left=x+'%';t.style.top=y+'%';t.dataset.tokenX=x;t.dataset.tokenY=y;}};
ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(wt,ctx);
const run=c=>vm.runInContext(c,ctx);
run(`worldTriggerEstado.meuSquad='A-01';worldTriggerEstado.triggersAtivos=['Kogetsu','Ibis','Bagworm','Chameleon','Bail Out'];
worldTriggerEstado.squadNpcs=[normalizarNPCRuntimeWT({nome:'NPC 1',trion:20,triggers_ativos:['Asteroid','Bagworm']},0)];`);

// 1+4: iniciar, placar, turno/Trion
run('iniciarPartidaWT()');
assert.strictEqual(run('obterPartidaWT().ativa'),true,'partida ativa');
assert.strictEqual(run(`obterPartidaWT().agentes['token_eu'].trionAtual`),30,'trion inicial');
// 3: alcance atacante 2c bloqueia longe (10%->90% = 16c), sniper 20c passa e cobra
let v=run(`validarECobrarUsoTriggerWT('Kogetsu',{origemTokenId:'token_eu'},{x:10,y:50},{x:90,y:50},[{x:90,y:50}])`);
assert.strictEqual(v.ok,false,'kogetsu longe bloqueado');assert.match(v.motivo,/alcança 2 casas/);
assert.strictEqual(run(`obterPartidaWT().agentes['token_eu'].trionAtual`),30,'bloqueio nao cobra');
v=run(`validarECobrarUsoTriggerWT('Ibis',{origemTokenId:'token_eu'},{x:10,y:50},{x:90,y:50},[{x:90,y:50}])`);
assert.strictEqual(v.ok,true,'ibis longe passa');assert.strictEqual(v.custo,4);
assert.strictEqual(run(`obterPartidaWT().agentes['token_eu'].trionAtual`),26,'cobrou 4');
// 2: NPC usa trigger origem dele, custo do pool dele
v=run(`validarECobrarUsoTriggerWT('Asteroid',{origemTokenId:'token_eu_npc_1'},{x:15,y:50},{x:50,y:50},[{x:50,y:50}])`);
assert.strictEqual(v.ok,true,'npc asteroid 7c dentro 8c');
assert.strictEqual(run(`obterPartidaWT().agentes['token_eu_npc_1'].trionAtual`),19,'npc pagou 1');
// sem Trion nao usa, nunca negativo
run(`obterPartidaWT().agentes['token_eu'].trionAtual=2;`);
v=run(`validarECobrarUsoTriggerWT('Ibis',{origemTokenId:'token_eu'},{x:10,y:50},{x:20,y:50},[{x:20,y:50}])`);
assert.strictEqual(v.ok,false,'sem trion bloqueia');
assert.strictEqual(run(`obterPartidaWT().agentes['token_eu'].trionAtual`),2,'nao negativou');
// turno: bagworm1+chameleon2 manutencao, eficiencia/sobrecarga, regen
run(`obterPartidaWT().agentes['token_eu'].trionAtual=20;obterPartidaWT().agentes['token_eu'].gastoTurno=0;`);
eu.dataset.tokenBagworm='true';eu.dataset.tokenChameleon='true';
run('passarTurnoWT()');
// 20-3 manutencao=17, gastoTurno vira 3 (sem eficiencia/sobrecarga), regen+1=18
assert.strictEqual(run(`obterPartidaWT().agentes['token_eu'].trionAtual`),18,'manutencao+regen');
assert.strictEqual(run('obterPartidaWT().turno'),2,'turno 2');
eu.dataset.tokenBagworm='false';eu.dataset.tokenChameleon='false';
// eficiencia gasto<=2: +2 total; sobrecarga >=5: regen 0
run(`obterPartidaWT().agentes['token_eu'].gastoTurno=1;passarTurnoWT();`);
assert.strictEqual(run(`obterPartidaWT().agentes['token_eu'].trionAtual`),20,'eficiencia +2');
run(`obterPartidaWT().agentes['token_eu'].gastoTurno=5;passarTurnoWT();`);
assert.strictEqual(run(`obterPartidaWT().agentes['token_eu'].trionAtual`),20,'sobrecarga regen 0');
// sem trion manutencao desliga chameleon
run(`obterPartidaWT().agentes['token_eu'].trionAtual=1;`);
eu.dataset.tokenChameleon='true';run('passarTurnoWT()');
assert.strictEqual(eu.dataset.tokenChameleon,'false','chameleon caiu sem trion');
// 5: movimento limite 6c: arrasto 10%->90% (16c) clampa 6c=30% => x=40
run(`obterPartidaWT().agentes['token_eu'].movimentoGasto=0;`);
let mv=run(`validarMovimentoWT(document.getElementById('token_eu'),{x:10,y:50},{x:90,y:50})`);
assert.strictEqual(Math.round(mv.x),40,'clampou 6 casas');
mv=run(`validarMovimentoWT(document.getElementById('token_eu'),{x:40,y:50},{x:50,y:50})`);
assert.strictEqual(mv.ok,false,'sem movimento restante');
// parede colide: parede celula x=8 (40-45%), movimento livre de orcamento via reset
run(`obterPartidaWT().agentes['token_eu'].movimentoGasto=0;obterMapaTaticoWT().paredes['8:10']={tipo:'parede'};`);
mv=run(`validarMovimentoWT(document.getElementById('token_eu'),{x:30,y:50},{x:60,y:50})`);
assert.ok(mv.x<40,'parou antes parede x='+mv.x);
run(`obterMapaTaticoWT().paredes={};`);
// placar manual + first blood uma vez
run(`pontuarSquadWT('A-01','abate');pontuarSquadWT('A-01','assistencia');pontuarSquadWT('A-01','firstBlood');pontuarSquadWT('B-02','firstBlood');`);
assert.strictEqual(run(`obterPartidaWT().placar['A-01'].pontos`),2.5,'placar 1+0.5+1');
assert.strictEqual(run(`obterPartidaWT().placar['B-02'].pontos`),0,'first blood nao repete');
// 4: bail out elimina, fim ultima equipe +2
run(`executarBailOutWT('token_inimigo')`);
assert.strictEqual(run(`obterPartidaWT().agentes['token_inimigo'].eliminado`),true,'eliminado');
assert.strictEqual(run('obterPartidaWT().encerrada'),true,'encerrou');
assert.strictEqual(run(`obterPartidaWT().vencedor`),'A-01');
assert.strictEqual(run(`obterPartidaWT().placar['A-01'].pontos`),4.5,'+2 ultima equipe');
// spawn aplicar distribui squads
run(`reiniciarPartidaWT();obterPartidaWT().spawns=[{id:'s1',nome:'Spawn 1',x:10,y:10},{id:'s2',nome:'Spawn 2',x:90,y:90}];aplicarSpawnsWT();`);
assert.ok(Number(eu.dataset.tokenX)<30&&Number(inimigo.dataset.tokenX)>70,'spawns separados');
// painel renderiza controles
const html=run('renderizarPartidaWT()');
assert(html.includes('Rank Wars')&&html.includes('Iniciar partida')&&html.includes('Movimento/turno'),'painel partida');
console.log('wt-partida-rank-wars ok');
