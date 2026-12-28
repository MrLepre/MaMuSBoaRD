// MaMuSBoaRD — Marco 4 — Campaigns module
(function(){
  const state=()=>window.MAMUS_STATE; const db=()=>window.MAMUS_SUPABASE;
  async function carregarCampanhasDoUsuario(userId){
    const supabase=db(); if(!supabase||!userId) return;
    window.__mamusCampanhasCarregando=true; window.aplicarEstadoCampanhaUI?.();
    const lista=document.getElementById('lista-campanhas'); if(lista) lista.innerHTML='<div class="estado-galeria">Carregando campanhas disponíveis...</div>';
    const {data,error}=await supabase.from('campanhas').select('id,nome,descricao,sistema_id,mestre_id,status,encerrada_at,created_at,updated_at,sistemas!campanhas_sistema_id_fkey(id,nome,descricao,configuracao)').order('created_at',{ascending:true});
    if(error){ console.error('Erro ao carregar campanhas:',error); window.__mamusCampanhasCarregando=false; if(lista) lista.innerHTML='<div class="estado-galeria">Não foi possível carregar as campanhas. <button type="button" class="btn-secundario" onclick="carregarCampanhasDoUsuario(window.usuarioAtualId)">Tentar de novo</button></div>'; window.aplicarEstadoCampanhaUI?.(); return; }
    const pedidos=await supabase.from('campanha_pedidos').select('id,campanha_id,status,created_at,resolved_at').eq('user_id',userId).order('created_at',{ascending:false});
    const membros=await supabase.from('campanha_membros').select('campanha_id,papel').eq('user_id',userId);
    if(pedidos.error) console.warn('Pedidos de entrada indisponíveis:',pedidos.error); if(membros.error) console.warn('Vínculos de campanha indisponíveis:',membros.error);
    state().campaign.available=data||[]; window.pedidosCampanhaUsuario=pedidos.data||[]; window.campanhasMembroIds=new Set((membros.data||[]).map(m=>m.campanha_id)); window.campanhasPapelUsuario=Object.fromEntries((membros.data||[]).map(m=>[m.campanha_id,m.papel]));
    const acessiveis=(data||[]).filter(c=>window.campanhasMembroIds.has(c.id)||c.mestre_id===userId||window.ehMestreGlobal?.());
    let salva=null; try{ salva=localStorage.getItem('cronicas_camelot_campanha'); }catch(e){}
    let semExplicito=false; try{ semExplicito=localStorage.getItem('mamus_sem_campanha_explicito')==='1'; }catch(e){}
    const restaurar=semExplicito?null:(acessiveis.find(c=>c.id===salva)||(acessiveis.length===1?acessiveis[0]:null));
    state().campaign.current=null; state().system.current=null;
    window.atualizarContextoCampanha?.(); window.atualizarVisibilidadeAcoesRapidas?.(); window.renderizarListaCampanhas?.();
    if(restaurar&&window.selecionarCampanha) await window.selecionarCampanha(restaurar.id,false);
    window.__mamusCampanhasCarregando=false;
    window.aplicarEstadoCampanhaUI?.(); window.renderizarCentralCampanha?.(); window.renderizarListaCampanhas?.();
    const btn=document.getElementById('btn-nova-campanha'); if(btn) btn.style.display=window.usuarioAutenticado?.()?'inline-flex':'none'; carregarPedidosComoMestre(); window.atualizarNotificacoes?.();
  }
  function escPedido(v){ return window.escaparHTML ? window.escaparHTML(v) : String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function campanhasQueMestroIds(){
    const uid=window.usuarioAtualId, ids=new Set();
    if(!uid) return ids;
    (state().campaign.available||[]).forEach(c=>{ if(c.mestre_id===uid) ids.add(c.id); });
    Object.entries(window.campanhasPapelUsuario||{}).forEach(([id,papel])=>{ if(papel==='mestre') ids.add(id); });
    return ids;
  }
  function souMestreDeAlgumaCampanha(){ return !!window.ehMestreGlobal?.() || campanhasQueMestroIds().size>0; }
  /* Particao dura no front, alem da RLS: pedido so entra na lista do
     mestre se for de outra pessoa E de campanha que eu mestro (ou
     master global). Solicitante ve apenas o status do proprio. */
  function particionarPedidos(pedidos){
    const uid=window.usuarioAtualId, mestro=campanhasQueMestroIds(), global=!!window.ehMestreGlobal?.();
    const meus=[], doMestre=[];
    (pedidos||[]).forEach(p=>{
      if(p.user_id===uid) meus.push(p);
      else if(global||mestro.has(p.campanha_id)) doMestre.push(p);
    });
    return {meus,doMestre};
  }
  function htmlPedidoCampanha(p){
    const nome=p.perfil?.display_name||p.perfil?.username||'Jogador';
    const usuario=p.perfil?.username?'@'+p.perfil.username:'';
    const camp=p.campanhas?.nome||'Campanha';
    const d=p.created_at?new Date(p.created_at).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
    const inicial=String(nome).trim().charAt(0).toUpperCase()||'?';
    const avatar=p.perfil?.avatar_url&&/^https:\/\//.test(p.perfil.avatar_url)
      ? `<img class="pedido-campanha-avatar" src="${escPedido(p.perfil.avatar_url)}" alt="">`
      : `<span class="pedido-campanha-avatar pedido-campanha-avatar-fallback" aria-hidden="true">${escPedido(inicial)}</span>`;
    return `<article class="pedido-campanha-item">${avatar}<div class="pedido-campanha-texto"><strong>${escPedido(nome)}</strong>${usuario?`<small>${escPedido(usuario)}</small>`:''}<span>quer entrar em <b>${escPedido(camp)}</b>${d?' · '+escPedido(d):''}</span></div><div class="pedido-campanha-acoes"><button type="button" class="btn-selecionar-campanha" data-resolver-pedido="${escPedido(p.id)}" data-aceitar="1">Aceitar</button><button type="button" class="btn-secundario" data-resolver-pedido="${escPedido(p.id)}" data-aceitar="0">Recusar</button></div></article>`;
  }
  function htmlMeuPedido(p){
    const camp=p.campanhas?.nome||'Campanha';
    return `<article class="pedido-campanha-item pedido-campanha-proprio"><span class="pedido-campanha-avatar pedido-campanha-avatar-fallback" aria-hidden="true">…</span><div class="pedido-campanha-texto"><strong>Seu pedido</strong><span><b>${escPedido(camp)}</b> · aguardando aprovação do mestre</span></div><span class="social-badge">PENDENTE</span></article>`;
  }
  function renderizarPedidosCampanha(doMestre,meus){
    meus=meus||[];
    const vazio='<div class="estado-galeria estado-vazio-desenhado"><span class="estado-vazio-losango" aria-hidden="true"></span><p>Nenhuma solicitação pendente. Quando alguém pedir para entrar numa campanha sua, aparece aqui e no sino.</p></div>';
    const htmlMestre=doMestre.length?doMestre.map(htmlPedidoCampanha).join(''):vazio;
    const listaCamp=document.getElementById('lista-pedidos-campanha');
    if(listaCamp){ listaCamp.innerHTML=htmlMestre; ligarBotoesPedido(listaCamp); }
    const listaNotif=document.getElementById('lista-notificacoes-pedidos');
    if(listaNotif){
      listaNotif.innerHTML=(doMestre.length?doMestre.map(htmlPedidoCampanha).join(''):'')
        +(meus.length?meus.map(htmlMeuPedido).join(''):'')
        +(!doMestre.length&&!meus.length?vazio:'');
      ligarBotoesPedido(listaNotif);
    }
    for(const id of ['pedidos-campanha-count','notificacoes-pedidos-count']){
      const el=document.getElementById(id); if(el){ el.textContent=String(doMestre.length); el.style.display=doMestre.length?'inline-flex':'none'; }
    }
    const painel=document.getElementById('painel-pedidos-campanha');
    if(painel) painel.style.display=(window.usuarioAtualId&&souMestreDeAlgumaCampanha())?'block':'none';
  }
  function ligarBotoesPedido(lista){
    lista.querySelectorAll('[data-resolver-pedido]').forEach(btn=>btn.addEventListener('click',()=>resolverPedidoCampanha(btn.dataset.resolverPedido,btn.dataset.aceitar==='1',btn)));
  }
  async function carregarPedidosComoMestre(){
    const supabase=db(); if(!supabase||!window.usuarioAtualId){ window.pedidosPendentesMestre=[]; window.meusPedidosPendentes=[]; renderizarPedidosCampanha([],[]); return []; }
    const {data,error}=await supabase.from('campanha_pedidos').select('id,campanha_id,user_id,status,created_at,campanhas(nome)').eq('status','pendente').order('created_at',{ascending:true});
    if(error){ console.warn('Não foi possível carregar pedidos:',error); window.pedidosPendentesMestre=[]; window.meusPedidosPendentes=[]; renderizarPedidosCampanha([],[]); return []; }
    const {meus,doMestre}=particionarPedidos(data||[]);
    const ids=[...new Set(doMestre.map(p=>p.user_id).filter(Boolean))];
    if(ids.length){
      const r=await supabase.from('perfis').select('id,username,display_name,avatar_url').in('id',ids);
      const perfis=Object.fromEntries((r.data||[]).map(x=>[x.id,x]));
      doMestre.forEach(p=>{ p.perfil=perfis[p.user_id]||null; });
    }
    window.pedidosPendentesMestre=doMestre;
    window.meusPedidosPendentes=meus;
    renderizarPedidosCampanha(doMestre,meus);
    return doMestre;
  }
  async function resolverPedidoCampanha(pedidoId,aceitar,btn){
    const supabase=db(); if(!supabase||!pedidoId) return;
    /* So resolve pedido que esta na lista do mestre (outra pessoa,
       campanha que mestro). Proprio pedido nunca resolve aqui. */
    if(!(window.pedidosPendentesMestre||[]).some(p=>p.id===pedidoId))
      return window.mostrarPopup?.('Só o mestre da campanha pode aceitar ou recusar este pedido.');
    if(btn){ btn.disabled=true; btn.textContent=aceitar?'Aceitando…':'Recusando…'; }
    const {error}=await supabase.rpc('resolver_pedido_campanha',{p_pedido:pedidoId,p_aceitar:aceitar});
    if(error){ console.error(error); if(btn){btn.disabled=false;btn.textContent=aceitar?'Aceitar':'Recusar';} return window.mostrarPopup?.('Não foi possível resolver o pedido: '+error.message); }
    await carregarPedidosComoMestre();
    window.atualizarNotificacoes?.();
    window.renderizarListaCampanhas?.();
    window.mostrarPopup?.(aceitar?'Jogador aceito na campanha.':'Pedido recusado.');
  }
  async function usuarioEhMembroDaCampanha(campanhaId){ const supabase=db(); const uid=window.usuarioAtualId; if(!supabase||!campanhaId||!uid)return false; const c=state().campaign.available.find(x=>x.id===campanhaId); if(window.ehMestreGlobal?.()||c?.mestre_id===uid)return true; const {data,error}=await supabase.rpc('eh_membro_da_campanha',{p_campanha:campanhaId}); if(error){console.warn('Não foi possível verificar membro da campanha:',error);return false;} return data===true; }
  function obterPedidoCampanha(campanhaId){ return (Array.isArray(window.pedidosCampanhaUsuario)?window.pedidosCampanhaUsuario:[]).find(p=>p.campanha_id===campanhaId&&p.status==='pendente')||null; }
  async function solicitarEntradaCampanha(campanhaId){ const supabase=db(); if(!supabase||!campanhaId)return; const session=await window.MAMUS_AUTH?.getSession(); if(!session?.user)return window.mostrarPopup?.('Faça login para solicitar entrada.'); if(await usuarioEhMembroDaCampanha(campanhaId))return window.selecionarCampanha?.(campanhaId); if(obterPedidoCampanha(campanhaId))return window.mostrarPopup?.('Seu pedido de entrada já está pendente.'); const {error}=await supabase.from('campanha_pedidos').insert({campanha_id:campanhaId,user_id:session.user.id,status:'pendente'}); if(error){console.error(error);return window.mostrarPopup?.('Não foi possível enviar o pedido: '+error.message);} window.pedidosCampanhaUsuario=[{campanha_id:campanhaId,user_id:session.user.id,status:'pendente',created_at:new Date().toISOString()},...(window.pedidosCampanhaUsuario||[])]; window.renderizarListaCampanhas?.(); window.mostrarPopup?.('Pedido enviado ao Mestre. Aguarde a aprovação.'); }
  window.MAMUS_CAMPAIGNS={carregarCampanhasDoUsuario,carregarPedidosComoMestre,resolverPedidoCampanha,souMestreDeAlgumaCampanha,campanhasQueMestroIds,particionarPedidos,usuarioEhMembroDaCampanha,obterPedidoCampanha,solicitarEntradaCampanha};
  for(const [k,v] of Object.entries(window.MAMUS_CAMPAIGNS)) window[k]=v;
})();
