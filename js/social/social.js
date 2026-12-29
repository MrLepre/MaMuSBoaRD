// MaMuSBoaRD — Marco 11 — Comunidade RPG
(function(global){
  'use strict';
  const state = global.MAMUS_STATE;
  const client = () => global.MAMUS_SUPABASE || null;
  function ensureSocialState(){
    if(!global.MAMUS_STATE) return null;
    if(!global.MAMUS_STATE.social) global.MAMUS_STATE.social={profile:null,friends:[],friendRequests:[],discovery:[],searchResults:[],loading:false};
    return global.MAMUS_STATE.social;
  }
  const esc = value => typeof global.escaparHTML === 'function' ? global.escaparHTML(value ?? '') : String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let mesasCache = [];
  let buscaRealizada=false;

  function uid(){ return global.MAMUS_STATE?.auth?.user?.id || global.usuarioAtualId || null; }
  async function currentUser(){
    const id=uid();
    if(id) return global.MAMUS_STATE?.auth?.user || null;
    const sb=client();
    if(!sb) return null;
    try{
      const {data}=await sb.auth.getSession();
      const user=data?.session?.user||null;
      if(user){
        global.MAMUS_STATE.auth.session=data.session;
        global.MAMUS_STATE.auth.user=user;
        global.usuarioAtualId=user.id;
      }
      return user;
    }catch(error){
      console.error('[Social] sessão:',error);
      return null;
    }
  }
  function nick(){ return state?.auth?.user?.user_metadata?.display_name || document.getElementById('user-nick-display')?.innerText || 'Jogador'; }
  function toast(msg){ global.mostrarPopup?.(msg); }

  async function ensureProfile(){
    ensureSocialState();
    const sb=client(), user=await currentUser(), id=user?.id||uid(); if(!sb||!id) return null;
    let {data,error}=await sb.from('perfis').select('id,username,display_name,bio,avatar_url,papel,cidade,sistemas_joga,sistemas_mestra,disponibilidade,procurando_mesa,procurando_jogadores').eq('id',id).maybeSingle();
    if(error){ console.error('[Social] perfil:',error); const st=document.getElementById('social-perfil-status'); if(st)st.textContent='—'; return null; }
    if(!data){
      const display=nick();
      const base=String(display).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9_]+/g,'_').replace(/^_+|_+$/g,'').slice(0,24)||'jogador';
      const payload={id,username:base,display_name:display,bio:''};
      const result=await sb.from('perfis').upsert(payload,{onConflict:'id'}).select().single();
      if(result.error){ console.error('[Social] criar perfil:',result.error); return null; }
      data=result.data;
    }
    state.social.profile=data; renderProfile(data); return data;
  }

    const PAPEL_LABEL={jogador:'JOGADOR',mestre:'MESTRE',ambos:'MESTRE E JOGADOR'};
  function selosPerfil(p, incluirPapel=true){
    const selos=[];
    if(incluirPapel && p?.papel && PAPEL_LABEL[p.papel]) selos.push(PAPEL_LABEL[p.papel]);
    if(p?.procurando_mesa) selos.push('PROCURANDO MESA');
    if(p?.procurando_jogadores) selos.push('PROCURANDO JOGADORES');
    if(p?.cidade) selos.push(p.cidade);
    if(p?.disponibilidade) selos.push(p.disponibilidade);
    return selos;
  }
  function renderProfile(p){
    const n=document.getElementById('social-perfil-nome'), b=document.getElementById('social-perfil-bio');
    if(n) n.textContent=p?.display_name||p?.username||'Jogador';
    if(b) b.textContent=p?.bio||'Seu perfil ainda não possui uma bio.';
    const img=document.getElementById('social-avatar'), fb=document.getElementById('social-avatar-fallback');
    if(img && fb){
      if(p?.avatar_url){ img.src=p.avatar_url; img.style.display='block'; fb.style.display='none'; }
      else { img.removeAttribute('src'); img.style.display='none'; fb.style.display='flex'; }
    }
    const status=document.getElementById('social-perfil-status');
    if(status) status.textContent=global.ehMestreGlobal?.()?'MASTER GLOBAL':(PAPEL_LABEL[p?.papel]||'PERFIL');
    if(fb) fb.textContent=String(p?.display_name||p?.username||'?').trim().charAt(0).toUpperCase()||'?';
    const selosEl=document.getElementById('social-perfil-selos');
    if(selosEl) selosEl.innerHTML=selosPerfil(p,false).map(x=>`<span class="social-badge">${esc(x)}</span>`).join('');
    const campos={
      'social-username':p?.username||'',
      'social-display-name':p?.display_name||'',
      'social-bio-input':p?.bio||'',
      'social-papel':global.ehMestreGlobal?.()?'ambos':(p?.papel||'jogador'),
      'social-cidade':p?.cidade||'',
      'social-sistemas-joga':(p?.sistemas_joga||[]).join(', '),
      'social-sistemas-mestra':(p?.sistemas_mestra||[]).join(', '),
      'social-disponibilidade':p?.disponibilidade||''
    };
    Object.entries(campos).forEach(([id,valor])=>{
      const el=document.getElementById(id);
      if(el && document.activeElement!==el) el.value=valor;
    });
    const pm=document.getElementById('social-procurando-mesa'), pj=document.getElementById('social-procurando-jogadores');
    if(pm) pm.checked=!!p?.procurando_mesa;
    if(pj) pj.checked=!!p?.procurando_jogadores;
  }
  function listaSistemas(id){
    return String(document.getElementById(id)?.value||'')
      .split(',').map(x=>x.trim()).filter(Boolean).slice(0,12);
  }
  async function enviarAvatarSocial(input){
    const file=input?.files?.[0];
    if(!file) return;
    const sb=client(), user=await currentUser(), id=user?.id||uid();
    if(!sb||!id){ toast('Faça login para trocar a foto.'); input.value=''; return; }
    if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type)){ toast('Use imagem PNG, JPG, WEBP ou GIF.'); input.value=''; return; }
    if(file.size>2*1024*1024){ toast('Foto de até 2 MB.'); input.value=''; return; }
    const ext={ 'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif' }[file.type];
    const path=`${id}/avatar.${ext}`;
    const up=await sb.storage.from('avatares').upload(path,file,{cacheControl:'3600',upsert:true,contentType:file.type});
    if(up.error){ toast('Não foi possível enviar a foto: '+up.error.message); input.value=''; return; }
    const pub=sb.storage.from('avatares').getPublicUrl(path);
    const avatar_url=(pub.data?.publicUrl||'')+'?v='+Date.now();
    const {data,error}=await sb.from('perfis').update({avatar_url,updated_at:new Date().toISOString()}).eq('id',id).select().single();
    input.value='';
    if(error) return toast('Foto enviada, mas não foi possível salvar no perfil: '+error.message);
    ensureSocialState(); state.social.profile=data; renderProfile(data); toast('Foto do perfil atualizada.');
  }
  async function salvarPerfilSocial(){
    ensureSocialState();
    const sb=client(), user=await currentUser(), id=user?.id||uid(); if(!sb||!id) return toast('Faça login para editar seu perfil.');
    const username=String(document.getElementById('social-username')?.value||'').trim().toLowerCase().replace(/\s+/g,'_');
    const display_name=String(document.getElementById('social-display-name')?.value||'').trim();
    const bio=String(document.getElementById('social-bio-input')?.value||'').trim();
    if(!/^[a-z0-9_]{3,32}$/.test(username)) return toast('Username: use 3–32 caracteres, letras, números ou _.');
    if(!display_name) return toast('Informe um nome de exibição.');
    const papel=global.ehMestreGlobal?.()?'ambos':(document.getElementById('social-papel')?.value||'jogador');
    const cidade=String(document.getElementById('social-cidade')?.value||'').trim();
    const disponibilidade=String(document.getElementById('social-disponibilidade')?.value||'').trim();
    const payload={
      username,display_name,bio,papel,cidade,disponibilidade,
      sistemas_joga:listaSistemas('social-sistemas-joga'),
      sistemas_mestra:listaSistemas('social-sistemas-mestra'),
      procurando_mesa:!!document.getElementById('social-procurando-mesa')?.checked,
      procurando_jogadores:!!document.getElementById('social-procurando-jogadores')?.checked,
      updated_at:new Date().toISOString()
    };
    const {data,error}=await sb.from('perfis').update(payload).eq('id',id).select().single();
    if(error) return toast('Não foi possível salvar: '+(error.message||'erro'));
    state.social.profile=data; renderProfile(data); toast('Perfil atualizado.');
  }

  async function buscarUsuariosSocial(){
    ensureSocialState();
    const sb=client(), user=await currentUser(), id=user?.id||uid(); if(!sb||!id) return toast('Faça login primeiro.');
    const q=String(document.getElementById('social-busca-usuario')?.value||'').trim().replace(/[^a-zA-Z0-9_ áéíóúãõçÁÉÍÓÚÃÕÇ-]/g,'');
    const papel=document.getElementById('social-filtro-papel')?.value||'';
    const procura=document.getElementById('social-filtro-procura')?.value||'';
    if(q.length<2 && !papel && !procura) return toast('Digite pelo menos 2 caracteres ou escolha um filtro.');
    let consulta=sb.from('perfis').select('id,username,display_name,bio,avatar_url,papel,cidade,sistemas_joga,sistemas_mestra,disponibilidade,procurando_mesa,procurando_jogadores').neq('id',id);
    if(q.length>=2) consulta=consulta.or(`username.ilike.%${q}%,display_name.ilike.%${q}%`);
    if(papel) consulta=consulta.eq('papel',papel);
    if(procura==='mesa') consulta=consulta.eq('procurando_mesa',true);
    if(procura==='jogadores') consulta=consulta.eq('procurando_jogadores',true);
    const {data,error}=await consulta.limit(24);
    if(error) return toast('Busca indisponível: '+error.message);
    state.social.searchResults=data||[]; buscaRealizada=true; renderSearchResults();
  }

  function renderSearchResults(){
    const el=document.getElementById('social-resultados-busca'); if(!el) return;
    if(!state.social.searchResults.length){ el.innerHTML=buscaRealizada?'<div class="estado-galeria estado-vazio-desenhado"><span class="estado-vazio-losango" aria-hidden="true"></span><p>Nenhum jogador encontrado para essa busca.</p></div>':'<div class="estado-galeria estado-vazio-desenhado"><span class="estado-vazio-losango" aria-hidden="true"></span><p>Procure jogadores para adicionar à sua rede.</p></div>'; return; }
    const friendIds=new Set((state.social.friends||[]).map(x=>x.id));
    el.innerHTML=state.social.searchResults.map(p=>`<div class="social-user-row"><div class="social-user-info" onclick="abrirPerfilPublico('${p.id}')" role="button" tabindex="0"><strong>${esc(p.display_name||p.username)}</strong><small>@${esc(p.username)}${p.cidade?' · '+esc(p.cidade):''}</small><span class="social-selos">${selosPerfil(p).map(x=>`<span class="social-badge">${esc(x)}</span>`).join('')}</span></div>${friendIds.has(p.id)?'<span class="social-badge">AMIGO</span>':`<button type="button" class="btn-secundario btn-social" onclick="enviarSolicitacaoAmizade('${p.id}')">Adicionar</button>`}</div>`).join('');
  }

  async function loadFriends(){
    ensureSocialState();
    const sb=client(), user=await currentUser(), id=user?.id||uid(); if(!sb||!id) return;
    const {data:rels,error}=await sb.from('amizades').select('id,user_a,user_b,created_at').or(`user_a.eq.${id},user_b.eq.${id}`);
    if(error){console.error('[Social] amizades:',error);const c=document.getElementById('social-amigos-count');if(c)c.textContent='—';const el=document.getElementById('social-amigos');if(el)el.innerHTML='<p class="texto-vazio" role="alert">Não foi possível carregar sua rede agora.</p>';return;}
    const ids=(rels||[]).map(r=>r.user_a===id?r.user_b:r.user_a);
    let profiles=[];
    if(ids.length){ const r=await sb.from('perfis').select('id,username,display_name,bio,avatar_url,papel,cidade,sistemas_joga,sistemas_mestra,disponibilidade,procurando_mesa,procurando_jogadores').in('id',ids); if(r.error){const c=document.getElementById('social-amigos-count');if(c)c.textContent='—';const el=document.getElementById('social-amigos');if(el)el.innerHTML='<p class="texto-vazio" role="alert">Não foi possível carregar sua rede agora.</p>';return;} profiles=r.data||[]; }
    state.social.friends=profiles; renderFriends(); renderSearchResults();
  }

  async function loadRequests(){
    ensureSocialState();
    const sb=client(), user=await currentUser(), id=user?.id||uid(); if(!sb||!id) return;
    const {data,error}=await sb.from('solicitacoes_amizade').select('id,de_usuario,para_usuario,status,created_at').eq('para_usuario',id).eq('status','pendente').order('created_at',{ascending:false});
    if(error){console.error('[Social] requests:',error);return;}
    const ids=(data||[]).map(r=>r.de_usuario); let profiles=[];
    if(ids.length){ const r=await sb.from('perfis').select('id,username,display_name').in('id',ids); if(!r.error) profiles=r.data||[]; }
    state.social.friendRequests=(data||[]).map(r=>({...r,profile:profiles.find(p=>p.id===r.de_usuario)||null})); renderRequests();
  }

  function renderRequests(){
    const el=document.getElementById('social-solicitacoes'); if(!el)return;
    const req=state.social.friendRequests||[];
    el.innerHTML=req.length?`<div class="social-subtitulo">SOLICITAÇÕES RECEBIDAS</div>`+req.map(r=>`<div class="social-user-row"><div><strong>${esc(r.profile?.display_name||'Jogador')}</strong><small>@${esc(r.profile?.username||'')}</small></div><span><button type="button" class="btn-ficha-principal btn-social" onclick="resolverSolicitacaoAmizade('${r.id}',true)">Aceitar</button> <button type="button" class="btn-secundario btn-social" onclick="resolverSolicitacaoAmizade('${r.id}',false)">Recusar</button></span></div>`).join(''):'';
  }

  function renderFriends(){
    const el=document.getElementById('social-amigos'); if(!el)return;
    const f=state.social.friends||[];
    const contador=document.getElementById('social-amigos-count');
    if(contador) contador.textContent=String(f.length);
    el.innerHTML=f.length?f.map(p=>`<div class="social-user-row"><div class="social-user-info" onclick="abrirPerfilPublico('${p.id}')" role="button" tabindex="0"><strong>${esc(p.display_name||p.username)}</strong><small>@${esc(p.username)} · ${esc(PAPEL_LABEL[p.papel]||'Jogador')}${p.cidade?' · '+esc(p.cidade):''}</small></div><button type="button" class="btn-secundario btn-social" data-ver-mesas="${esc(p.id)}">Ver mesas</button></div>`).join(''):'<div class="estado-galeria estado-vazio-desenhado"><span class="estado-vazio-losango" aria-hidden="true"></span><p>Você ainda não adicionou amigos.</p></div>';
    el.querySelectorAll('[data-ver-mesas]').forEach(btn=>btn.addEventListener('click',()=>{
      const p=f.find(x=>String(x.id)===btn.dataset.verMesas);
      if(p) verCampanhasAmigoSocial(p.id,p.display_name||p.username);
    }));
  }

  function fecharPerfilPublico(){
    const modal=document.getElementById('modal-perfil-publico');
    if(modal) modal.style.display='none';
  }
  async function abrirPerfilPublico(id){
    const sb=client(), me=uid();
    const modal=document.getElementById('modal-perfil-publico');
    const box=document.getElementById('perfil-publico-conteudo');
    if(!sb||!modal||!box) return;
    modal.style.display='block';
    const card=modal.querySelector('.modal-perfil-card'); if(card) card.scrollTop=0; box.scrollTop=0;
    box.innerHTML='<p class="texto-vazio">Carregando perfil...</p>';
    modal.querySelector('.modal-perfil-fechar')?.focus({preventScroll:true});
    const {data:p,error}=await sb.from('perfis')
      .select('id,username,display_name,bio,avatar_url,papel,cidade,sistemas_joga,sistemas_mestra,disponibilidade,procurando_mesa,procurando_jogadores,created_at')
      .eq('id',id).maybeSingle();
    if(error||!p){ box.innerHTML='<p class="texto-vazio">Não foi possível carregar este perfil.</p>'; return; }
    const {data:mesas}=await sb.from('campanhas')
      .select('id,nome,descricao,sistema_id,procurando_jogadores,vagas_jogadores,horario_texto,status')
      .eq('mestre_id',id).eq('publica',true).neq('status','encerrada')
      .order('created_at',{ascending:false}).limit(12);
    let systems=[];
    const sysIds=[...new Set((mesas||[]).map(c=>c.sistema_id).filter(Boolean))];
    if(sysIds.length){ const r=await sb.from('sistemas').select('id,nome').in('id',sysIds); if(!r.error) systems=r.data||[]; }
    const amigo=(state.social.friends||[]).some(x=>x.id===id);
    const sistemas=(titulo,lista)=>lista?.length
      ? `<div class="perfil-publico-sistemas"><strong>${titulo}</strong><span class="social-selos">${lista.map(x=>`<span class="social-badge">${esc(x)}</span>`).join('')}</span></div>` : '';
    box.innerHTML=`
 <div class="social-perfil-topo">
        ${p.avatar_url?`<img class="social-avatar" src="${esc(p.avatar_url)}" alt="Foto de ${esc(p.display_name||p.username)}">`:`<div class="social-avatar social-avatar-fallback" aria-hidden="true">${esc(String(p.display_name||p.username||'?').trim().charAt(0).toUpperCase()||'?')}</div>`}
 <div class="social-perfil-resumo">
 <h3 class="perfil-publico-nome">${esc(p.display_name||p.username)}</h3>
 <small>@${esc(p.username)}</small>
 <div class="social-selos">${selosPerfil(p).map(x=>`<span class="social-badge">${esc(x)}</span>`).join('')}</div>
 </div>
 </div>
 <p class="social-bio">${esc(p.bio||'Este jogador ainda não escreveu uma bio.')}</p>
      ${sistemas('Sistemas que mestra',p.sistemas_mestra)}
      ${sistemas('Sistemas que joga',p.sistemas_joga)}
 <div class="perfil-publico-acoes">
        ${id===me?'<span class="social-badge">SEU PERFIL</span>':`${amigo?'<span class="social-badge">AMIGO</span>':`<button type="button" class="btn-ficha-principal" onclick="enviarSolicitacaoAmizade('${p.id}')">Adicionar amigo</button>`} <button type="button" class="btn-secundario" data-mensagem-direta="1"> Mensagem</button> <button type="button" class="btn-secundario" onclick="alternarSeguir('${p.id}',this)">+ Seguir</button> <button type="button" class="btn-secundario" onclick="alternarElogio('${p.id}',this)"> Elogiar</button>`}
 </div>
 <h4 class="perfil-publico-subtitulo">Mesas públicas</h4>
      ${(mesas||[]).length?(mesas||[]).map(c=>`<article class="social-mesa"><div class="social-mesa-top"><div><span class="social-mesa-sistema">${esc(systems.find(x=>x.id===c.sistema_id)?.nome||'Sistema não informado')}</span><h4>${esc(c.nome)}</h4></div>${c.procurando_jogadores?`<span class="social-vagas">${Number(c.vagas_jogadores)||0} vaga(s)</span>`:''}</div><p>${esc(c.descricao||'Uma nova aventura está procurando jogadores.')}</p><div class="social-mesa-meta"><span> ${esc(c.horario_texto||'Horário a combinar')}</span></div>${c.procurando_jogadores&&id!==me?`<button type="button" class="btn-ficha-principal" onclick="solicitarEntradaMesaSocial('${c.id}')">Quero jogar</button>`:''}</article>`).join(''):'<p class="texto-vazio">Nenhuma mesa pública por aqui.</p>'}`;
    if(card) card.scrollTop=0; box.scrollTop=0;
    box.querySelector('[data-mensagem-direta]')?.addEventListener('click',()=>{
      fecharPerfilPublico();
      abrirConversaDireta(p.id,p.display_name||p.username);
    });
  }
  async function enviarSolicitacaoAmizade(id){
    const sb=client(), me=uid(); if(!sb||!me||id===me)return;
    const {error}=await sb.from('solicitacoes_amizade').insert({de_usuario:me,para_usuario:id,status:'pendente'});
    if(error) return toast(error.code==='23505'?'Solicitação já enviada ou amizade existente.':' '+error.message);
    toast('Solicitação de amizade enviada.');
  }

  async function resolverSolicitacaoAmizade(requestId,accept){
    const sb=client(); if(!sb)return;
    const {error}=await sb.rpc('resolver_solicitacao_amizade',{p_solicitacao:requestId,p_aceitar:accept});
    if(error) return toast(' '+error.message);
    await loadFriends(); await loadRequests(); toast(accept?'Amizade adicionada.':'Solicitação recusada.');
  }

  let conversaAtual=null;
  let dmCanal=null;
  function horaMensagem(iso){
    try{ return new Date(iso).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}); }
    catch(e){ return ''; }
  }
  async function carregarConversas(){
    ensureSocialState();
    const sb=client(), me=uid(), el=document.getElementById('dm-lista');
    if(!sb||!me||!el) return;
    const {data,error}=await sb.from('mensagens_diretas')
      .select('id,de_usuario,para_usuario,texto,lida_em,criado_em')
      .or(`de_usuario.eq.${me},para_usuario.eq.${me}`)
      .order('criado_em',{ascending:false}).limit(200);
    if(error){ console.error('[Social] conversas:',error); return; }
    const porPessoa=new Map();
    let naoLidas=0;
    (data||[]).forEach(m=>{
      const outro=m.de_usuario===me?m.para_usuario:m.de_usuario;
      if(m.para_usuario===me && !m.lida_em) naoLidas++;
      if(!porPessoa.has(outro)) porPessoa.set(outro,{ultima:m,naoLidas:0});
      if(m.para_usuario===me && !m.lida_em) porPessoa.get(outro).naoLidas++;
    });
    const badge=document.getElementById('dm-nao-lidas');
    if(badge){ badge.textContent=String(naoLidas); badge.style.display=naoLidas?'inline-flex':'none'; }
    const ids=[...porPessoa.keys()];
    if(!ids.length){
      el.innerHTML='<p class="texto-vazio">Nenhuma conversa ainda. Abra o perfil de um jogador e clique em Mensagem.</p>';
      return;
    }
    const r=await sb.from('perfis').select('id,username,display_name,avatar_url').in('id',ids);
    const perfis=r.error?[]:(r.data||[]);
    el.innerHTML=ids.map(id=>{
      const perfil=perfis.find(x=>x.id===id);
      const nome=perfil?.display_name||perfil?.username||'Jogador';
      const conv=porPessoa.get(id);
      const previa=(conv.ultima.de_usuario===me?'Você: ':'')+conv.ultima.texto;
      return `<div class="social-user-row"><div class="social-user-info" data-conversa-id="${esc(id)}" role="button" tabindex="0"><strong>${esc(nome)}</strong><small>${esc(previa.slice(0,80))}</small></div>${conv.naoLidas?`<span class="social-badge">${conv.naoLidas} nova(s)</span>`:''}</div>`;
    }).join('');
    el.querySelectorAll('[data-conversa-id]').forEach(div=>div.addEventListener('click',()=>{
      const perfil=perfis.find(x=>String(x.id)===div.dataset.conversaId);
      abrirConversaDireta(div.dataset.conversaId,perfil?.display_name||perfil?.username||'Jogador');
    }));
  }
  async function abrirConversaDireta(id,nome){
    const sb=client(), me=uid();
    if(!sb||!me||id===me) return;
    conversaAtual={id,nome:nome||'Conversa'};
    const lista=document.getElementById('dm-lista'), box=document.getElementById('dm-conversa');
    if(lista) lista.style.display='none';
    if(box) box.style.display='block';
    const titulo=document.getElementById('dm-titulo');
    if(titulo) titulo.textContent=conversaAtual.nome;
    box?.scrollIntoView({behavior:'smooth',block:'start'});
    await carregarThreadDireta();
    await sb.from('mensagens_diretas').update({lida_em:new Date().toISOString()})
      .eq('de_usuario',id).eq('para_usuario',me).is('lida_em',null);
    carregarConversas();
  }
  function fecharConversaDireta(){
    conversaAtual=null;
    const lista=document.getElementById('dm-lista'), box=document.getElementById('dm-conversa');
    if(box) box.style.display='none';
    if(lista) lista.style.display='grid';
    carregarConversas();
  }
  async function carregarThreadDireta(){
    const sb=client(), me=uid(), el=document.getElementById('dm-thread');
    if(!sb||!me||!el||!conversaAtual) return;
    const outro=conversaAtual.id;
    const {data,error}=await sb.from('mensagens_diretas')
      .select('id,de_usuario,para_usuario,texto,criado_em')
      .or(`and(de_usuario.eq.${me},para_usuario.eq.${outro}),and(de_usuario.eq.${outro},para_usuario.eq.${me})`)
      .order('criado_em',{ascending:true}).limit(200);
    if(error){ el.innerHTML='<p class="texto-vazio">Não foi possível carregar a conversa.</p>'; return; }
    el.innerHTML=(data||[]).length?(data||[]).map(m=>`<div class="chat-msg${m.de_usuario===me?' minha':''}"><div class="chat-msg-meta"><strong>${m.de_usuario===me?'Você':esc(conversaAtual.nome)}</strong><span>${horaMensagem(m.criado_em)}</span></div><div class="chat-msg-texto">${esc(m.texto)}</div></div>`).join('')
      :'<p class="texto-vazio">Nenhuma mensagem ainda. Puxe a conversa!</p>';
    el.scrollTop=el.scrollHeight;
  }
  async function enviarMensagemDireta(){
    const sb=client(), me=uid(), input=document.getElementById('dm-texto');
    const texto=String(input?.value||'').trim();
    if(!sb||!me||!conversaAtual||!texto) return;
    const {error}=await sb.from('mensagens_diretas')
      .insert({de_usuario:me,para_usuario:conversaAtual.id,texto});
    if(error) return toast('Não foi possível enviar: '+error.message);
    if(input) input.value='';
    await carregarThreadDireta();
    carregarConversas();
  }
  function assinarMensagensDiretas(){
    const sb=client(), me=uid();
    if(!sb||!me||dmCanal) return;
    dmCanal=sb.channel('mensagens-diretas-'+me)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'mensagens_diretas',filter:`para_usuario=eq.${me}`},async payload=>{
        const m=payload.new;
        if(conversaAtual && m.de_usuario===conversaAtual.id){
          await carregarThreadDireta();
          await sb.from('mensagens_diretas').update({lida_em:new Date().toISOString()}).eq('id',m.id);
        } else {
          toast('Nova mensagem recebida na Comunidade.');
        }
        carregarConversas();
      })
      .subscribe();
  }
  async function carregarNovidadesSocial(){
    const sb=client(), el=document.getElementById('social-novidades');
    if(!sb||!el) return;
    const vazio='<p class="texto-vazio">Nada novo por aqui ainda. Quando alguém procurar mesa ou jogadores, aparece neste mural.</p>';
    try{
    let me=uid();
    if(!me){ const u=await currentUser(); me=u?.id||uid(); }
    if(!me){ el.innerHTML=vazio; return; }
    const [mesas,procurando]=await Promise.all([
      sb.from('campanhas').select('id,nome,mestre_id,horario_texto,vagas_jogadores,created_at')
        .eq('publica',true).eq('procurando_jogadores',true).neq('status','encerrada')
        .order('created_at',{ascending:false}).limit(5),
      sb.from('perfis').select('id,username,display_name,papel,cidade,procurando_mesa,procurando_jogadores')
        .neq('id',me).or('procurando_mesa.eq.true,procurando_jogadores.eq.true').limit(8)
    ]);
    const itens=[];
    (mesas.data||[]).forEach(c=>itens.push(
      `<div class="social-user-row"><div><strong> ${esc(c.nome)}</strong><small>Procurando jogadores · ${Number(c.vagas_jogadores)||0} vaga(s) · ${esc(c.horario_texto||'horário a combinar')}</small></div><button type="button" class="btn-secundario btn-social" onclick="abrirPerfilPublico('${c.mestre_id}')">Ver mestre</button></div>`));
    (procurando.data||[]).forEach(p=>itens.push(
      `<div class="social-user-row"><div class="social-user-info" onclick="abrirPerfilPublico('${p.id}')" role="button" tabindex="0"><strong>${esc(p.display_name||p.username)}</strong><small>${p.procurando_mesa?'Procurando mesa':''}${p.procurando_mesa&&p.procurando_jogadores?' · ':''}${p.procurando_jogadores?'Procurando jogadores':''}${p.cidade?' · '+esc(p.cidade):''}</small></div><span class="social-badge">${esc(PAPEL_LABEL[p.papel]||'Jogador').toUpperCase()}</span></div>`));
    el.innerHTML=itens.length?itens.join('')
      :'<p class="texto-vazio">Nada novo por aqui ainda. Quando alguém procurar mesa ou jogadores, aparece neste mural.</p>';
    }catch(e){ el.innerHTML=vazio; }
  }
  async function carregarDescobertaSocial(){
    ensureSocialState();
    const sb=client(), user=await currentUser(), me=user?.id||uid(); if(!sb||!me)return;
    const {data,error}=await sb.from('campanhas').select('id,nome,descricao,sistema_id,mestre_id,publica,procurando_jogadores,vagas_jogadores,horario_texto,status,created_at').eq('publica',true).eq('procurando_jogadores',true).neq('mestre_id',me).neq('status','encerrada').order('created_at',{ascending:false}).limit(50);
    if(error){console.error('[Social] mesas:',error); const el=document.getElementById('social-mesas-lista');if(el)el.innerHTML='<p class="texto-vazio">Não foi possível carregar as mesas.</p>';return;}
    const ownerIds=[...new Set((data||[]).map(c=>c.mestre_id).filter(Boolean))]; const sysIds=[...new Set((data||[]).map(c=>c.sistema_id).filter(Boolean))];
    let owners=[],systems=[];
    if(ownerIds.length){const r=await sb.from('perfis').select('id,username,display_name,papel,cidade,disponibilidade,procurando_jogadores').in('id',ownerIds);if(!r.error)owners=r.data||[];}
    if(sysIds.length){const r=await sb.from('sistemas').select('id,nome').in('id',sysIds);if(!r.error)systems=r.data||[];}
    mesasCache=(data||[]).map(c=>({...c,owner:owners.find(o=>o.id===c.mestre_id),system:systems.find(x=>x.id===c.sistema_id)}));
    state.social.discovery=mesasCache; renderMesas(mesasCache);
  }

  function filtrarMesasSocial(){
    const q=String(document.getElementById('social-filtro-mesas')?.value||'').toLowerCase(); const only=document.getElementById('social-filtro-vagas')?.value==='vagas';
    const list=mesasCache.filter(c=>(!q||`${c.nome} ${c.system?.nome||''} ${c.owner?.display_name||''}`.toLowerCase().includes(q))&&(!only||(Number(c.vagas_jogadores)||0)>0)); renderMesas(list);
  }

  function renderMesas(list){
    const el=document.getElementById('social-mesas-lista'); if(!el)return;
    if(!list.length){el.innerHTML='<p class="texto-vazio">Nenhuma mesa encontrada com esses filtros.</p>';return;}
    el.innerHTML=list.map(c=>`<article class="social-mesa"><div class="social-mesa-top"><div><span class="social-mesa-sistema">${esc(c.system?.nome||'Sistema não informado')}</span><h4>${esc(c.nome)}</h4></div><span class="social-vagas">${Number(c.vagas_jogadores)||0} vaga(s)</span></div><p>${esc(c.descricao||'Uma nova aventura está procurando jogadores.')}</p><div class="social-mesa-meta"><span class="social-user-info" onclick="abrirPerfilPublico('${c.mestre_id}')" role="button" tabindex="0"> ${esc(c.owner?.display_name||'Mestre')}${c.owner?.cidade?' · '+esc(c.owner.cidade):''}</span><span> ${esc(c.horario_texto||'Horário a combinar')}</span></div><button type="button" class="btn-ficha-principal" onclick="solicitarEntradaMesaSocial('${c.id}')">Quero jogar</button></article>`).join('');
  }

  async function solicitarEntradaMesaSocial(campanhaId){
    const sb=client(), user=await currentUser(), me=user?.id||uid(); if(!sb||!me)return;
    const {data:existing}=await sb.from('campanha_pedidos').select('id,status').eq('campanha_id',campanhaId).eq('user_id',me).in('status',['pendente','aceito']).maybeSingle();
    if(existing) return toast(existing.status==='aceito'?'Você já está nesta campanha.':'Você já enviou um pedido para esta mesa.');
    const {error}=await sb.from('campanha_pedidos').insert({campanha_id:campanhaId,user_id:me,status:'pendente'});
    if(error)return toast('Não foi possível enviar: '+error.message);
    toast('Pedido enviado ao Mestre.');
  }

  async function verCampanhasAmigoSocial(friendId,nome){
    const sb=client(); if(!sb)return;
    const {data,error}=await sb.from('campanhas').select('id,nome,descricao,sistema_id,mestre_id,publica,procurando_jogadores,vagas_jogadores,horario_texto,status').eq('mestre_id',friendId).neq('status','encerrada').order('created_at',{ascending:false});
    if(error)return toast(' '+error.message);
    const sysIds=[...new Set((data||[]).map(c=>c.sistema_id).filter(Boolean))]; let systems=[];
    if(sysIds.length){const r=await sb.from('sistemas').select('id,nome').in('id',sysIds);if(!r.error)systems=r.data||[];}
    const list=(data||[]).map(c=>({...c,system:systems.find(s=>s.id===c.sistema_id)}));
    mesasCache=list; document.getElementById('social-filtro-mesas').value=''; renderMesas(list);
    document.getElementById('social-mesas-lista')?.scrollIntoView({behavior:'smooth',block:'start'});
    toast(` ${nome}: ${list.length} mesa(s) pública(s).`);
  }

  async function carregarPublicacaoAtual(){
    const c=state.campaign.current, el=document.getElementById('social-campanha-atual');
    if(!el)return;
    if(!c){el.textContent='Nenhuma campanha ativa.';global.aplicarEstadoCampanhaUI?.();return;}
    el.innerHTML=`<strong>${esc(c.nome)}</strong><small>${esc(state.system.current?.nome||'Sistema não informado')}</small>`;
    const sb=client(); if(!sb)return;
    const {data,error}=await sb.from('campanhas').select('publica,procurando_jogadores,vagas_jogadores,horario_texto').eq('id',c.id).maybeSingle();
    if(error||!data)return;
    const pub=document.getElementById('social-campanha-publica'), proc=document.getElementById('social-mesa-procurando-jogadores'), vagas=document.getElementById('social-vagas'), hora=document.getElementById('social-horario');
    if(pub)pub.checked=!!data.publica;if(proc)proc.checked=!!data.procurando_jogadores;if(vagas)vagas.value=Number(data.vagas_jogadores)||0;if(hora)hora.value=data.horario_texto||'';global.aplicarEstadoCampanhaUI?.();
  }

  async function salvarPublicacaoMesaSocial(){
    const sb=client(), c=state.campaign.current, me=uid(); if(!sb||!c||!me)return toast('Selecione uma campanha que você administra.');
    if(c.mestre_id!==me && !global.ehMestreGlobal?.()) return toast('Apenas o Mestre pode publicar a mesa.');
    const payload={publica:!!document.getElementById('social-campanha-publica')?.checked,procurando_jogadores:!!document.getElementById('social-mesa-procurando-jogadores')?.checked,vagas_jogadores:Math.max(0,Number(document.getElementById('social-vagas')?.value)||0),horario_texto:String(document.getElementById('social-horario')?.value||'').trim()};
    const {error}=await sb.from('campanhas').update(payload).eq('id',c.id);
    if(error)return toast(' '+error.message);
    Object.assign(c,payload); toast(payload.publica&&payload.procurando_jogadores?'Mesa publicada na comunidade.':'Publicação atualizada.'); await carregarDescobertaSocial();
  }

  async function load(){
    const aviso=document.getElementById('comunidade-login-aviso'), conteudo=document.getElementById('comunidade-conteudo'), nome=document.getElementById('social-perfil-nome'), bio=document.getElementById('social-perfil-bio');
    const social=ensureSocialState();
    social.loading=true;
    const user=await currentUser();
    const id=user?.id||uid();
    if(aviso)aviso.style.display=id?'none':'block';
    if(conteudo)conteudo.style.display=id?'grid':'none';
    if(conteudo && id && !social.profile){
      conteudo.classList.add('comunidade-conteudo-carregando');
      conteudo.setAttribute('aria-busy','true');
    }
    if(!id){
      if(nome)nome.textContent='Entre na rede';
      if(bio)bio.textContent='Faça login para carregar seu perfil.';
      social.loading=false;
      return;
    }
    const statusEl=document.getElementById('social-perfil-status');
    if(statusEl && !(social.profile)) statusEl.textContent=global.ehMestreGlobal?.()?'MASTER GLOBAL':'Carregando…';
    const amigosEl=document.getElementById('social-amigos'), contador=document.getElementById('social-amigos-count');
    if(amigosEl && !(social.friends||[]).length) amigosEl.innerHTML='<p class="texto-vazio" aria-live="polite">Carregando sua rede…</p>';
    if(contador && !(social.friends||[]).length) contador.textContent='0';
    try{
      assinarMensagensDiretas();
      const results=await Promise.allSettled([ensureProfile(),loadFriends(),loadRequests(),carregarDescobertaSocial(),carregarNovidadesSocial(),carregarPublicacaoAtual(),carregarConversas(),global.carregarSugestoesDiscord?.()]);
      const failed=results.filter(r=>r.status==='rejected');
      if(failed.length){
        console.error('[Social] falhas ao carregar comunidade:',failed);
        if(nome && nome.textContent==='Carregando...') nome.textContent='Comunidade';
        if(bio) bio.textContent='Alguns dados não puderam ser carregados. Verifique o console para detalhes.';
      }
    }finally{
      social.loading=false;
      if(conteudo){
        conteudo.classList.remove('comunidade-conteudo-carregando');
        conteudo.removeAttribute('aria-busy');
      }
    }
  }

  global.MAMUS_SOCIAL={load,buscarUsuarios:buscarUsuariosSocial,salvarPerfil:salvarPerfilSocial,carregarDescoberta:carregarDescobertaSocial};
  global.salvarPerfilSocial=salvarPerfilSocial; global.enviarAvatarSocial=enviarAvatarSocial; global.buscarUsuariosSocial=buscarUsuariosSocial; global.enviarSolicitacaoAmizade=enviarSolicitacaoAmizade; global.abrirPerfilPublico=abrirPerfilPublico; global.fecharPerfilPublico=fecharPerfilPublico; global.abrirConversaDireta=abrirConversaDireta; global.fecharConversaDireta=fecharConversaDireta; global.enviarMensagemDireta=enviarMensagemDireta; global.resolverSolicitacaoAmizade=resolverSolicitacaoAmizade; global.carregarDescobertaSocial=carregarDescobertaSocial; global.filtrarMesasSocial=filtrarMesasSocial; global.solicitarEntradaMesaSocial=solicitarEntradaMesaSocial; global.verCampanhasAmigoSocial=verCampanhasAmigoSocial; global.salvarPublicacaoMesaSocial=salvarPublicacaoMesaSocial;
})(window);
