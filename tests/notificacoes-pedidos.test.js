/* Sino abre notificacoes; pedidos de campanha visiveis sem selecionar. */
const fs=require('fs'), assert=require('assert'), vm=require('vm');
const ler=p=>fs.readFileSync(p,'utf8');
const index=ler('index.html'), app=ler('app.js'), vida=ler('js/vida/vida.js'), camp=ler('js/campaigns/campaigns.js'), css=ler('style.css');

assert.ok(index.includes('onclick="abrirNotificacoes()"'),'sino abre notificacoes');
assert.ok(!index.includes('id="btn-notificacoes" class="btn-notificacoes" onclick="mudarAba'), 'sino nao abre perfil/comunidade');
assert.ok(index.includes('id="modal-notificacoes"')&&index.includes('id="lista-notificacoes-pedidos"'),'painel notificacoes');
assert.ok(index.includes('Solicitações para entrar nas suas campanhas'),'secao clara');
assert.ok(index.includes('id="pedidos-campanha-count"'),'badge campanhas');
assert.ok(index.includes('design-v75')&&index.includes('campaigns-v7')&&index.includes('vida-v10'),'cache bust');
assert.ok(!camp.includes('ehMestreDaCampanhaAtual?.()||!supabase'),'pedidos sem campanha atual');
assert.ok(!app.includes("painel-pedidos-campanha'); if (pp) pp.style.display='none'"),'sem esconder painel sem campanha');
assert.ok(app.includes("nomeAba === 'campanhas'")&&app.includes('carregarPedidosComoMestre'),'aba campanhas carrega pedidos');
assert.ok(vida.includes('p.user_id!==uid')&&vida.includes('campanhasQueMestroIds'),'badge so campanha que mestro');
assert.ok(css.includes('.modal-notificacoes-card')&&css.includes('@media(max-width:700px)'),'mobile folha cheia');

// Comportamento: renderiza nome (nao UUID), nas duas listas, aceita via RPC.
function el(){ return {style:{},innerHTML:'',textContent:'',querySelectorAll(){return this._btns||[];}}; }
const els={}; ['lista-pedidos-campanha','lista-notificacoes-pedidos','pedidos-campanha-count','notificacoes-pedidos-count','painel-pedidos-campanha'].forEach(id=>els[id]=el());
let rpc=null;
const pedido={id:'p1',campanha_id:'c1',user_id:'u2',status:'pendente',created_at:'2026-12-28T12:00:00Z',campanhas:{nome:'Noites Em Tokyo'}};
function query(data){ const q={select:()=>q,eq:()=>q,neq:()=>q,order:()=>Promise.resolve({data,error:null}),in:()=>Promise.resolve({data:[{id:'u2',username:'kise',display_name:'Kise',avatar_url:null}],error:null})}; return q; }
const ctx={console,document:{getElementById:id=>els[id]||null,addEventListener(){}}};
ctx.window=ctx; ctx.usuarioAtualId='u1';
ctx.MAMUS_STATE={campaign:{available:[{id:'c1',nome:'Noites Em Tokyo',mestre_id:'u1'}],current:null}};
ctx.MAMUS_SUPABASE={from:t=>query(t==='campanha_pedidos'?[pedido]:[]),rpc:(fn,args)=>{rpc=[fn,args];return Promise.resolve({error:null});}};
ctx.escaparHTML=s=>String(s).replace(/[&<>"]/g,'');
let badgeAtualizado=0; ctx.atualizarNotificacoes=()=>{badgeAtualizado++;};
vm.createContext(ctx); vm.runInContext(camp,ctx);
(async()=>{
  const lista=await ctx.carregarPedidosComoMestre();
  assert.strictEqual(lista.length,1,'um pedido');
  for(const id of ['lista-pedidos-campanha','lista-notificacoes-pedidos']){
    assert.ok(els[id].innerHTML.includes('Kise')&&els[id].innerHTML.includes('@kise'),'nome jogador em '+id);
    assert.ok(!els[id].innerHTML.includes('>u2<'),'sem UUID cru em '+id);
    assert.ok(els[id].innerHTML.includes('Noites Em Tokyo')&&els[id].innerHTML.includes('Aceitar')&&els[id].innerHTML.includes('Recusar'),'acoes em '+id);
  }
  assert.strictEqual(els['pedidos-campanha-count'].textContent,'1','count campanhas');
  assert.strictEqual(els['painel-pedidos-campanha'].style.display,'block','painel visivel sem campanha atual');
  await ctx.resolverPedidoCampanha('p1',true,null);
  assert.strictEqual(rpc[0],'resolver_pedido_campanha'); assert.strictEqual(rpc[1].p_pedido,'p1'); assert.strictEqual(rpc[1].p_aceitar,true);
  assert.ok(badgeAtualizado>=1,'badge atualizado apos resolver');
  console.log('notificacoes-pedidos ok');
})().catch(e=>{console.error(e);process.exit(1);});

// Particao dura: proprio pedido e pedido de campanha que nao mestro
// nunca entram na lista do mestre, mesmo se a RLS devolver.
{
  const pedidos=[
    {id:'meu',campanha_id:'c9',user_id:'u1'},
    {id:'alheio-minha',campanha_id:'c1',user_id:'u2'},
    {id:'alheio-outra',campanha_id:'c9',user_id:'u3'}
  ];
  const {meus,doMestre}=ctx.particionarPedidos(pedidos);
  assert.strictEqual(meus.map(p=>p.id).join(','),'meu','proprio separado');
  assert.strictEqual(doMestre.map(p=>p.id).join(','),'alheio-minha','so campanha que mestro');
}
const sqlPedidos=fs.readFileSync('sql-pedidos-campanha-so-mestre.sql','utf8');
assert.ok(sqlPedidos.includes('user_id = auth.uid() or public.eh_mestre_da_campanha(campanha_id)'),'RLS proprio ou mestre');
assert.ok(sqlPedidos.includes('v_user = auth.uid()'),'RPC barra proprio pedido');
assert.ok(sqlPedidos.includes('revoke update, delete'),'sem update direto');
console.log('particao pedidos ok');
