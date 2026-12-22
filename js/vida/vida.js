/* MaMuSBoaRD — vida da rede: notificações, notas, seguir, posts e vitrine */
(function(){
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sb = () => window.MAMUS_SUPABASE || null;
  async function me(){ const c=sb(); if(!c) return null; const {data}=await c.auth.getUser(); return data?.user?.id || null; }

  /* ---------- Notificações ---------- */
  async function atualizarNotificacoes(){
    const c=sb(), uid=await me(), badge=document.getElementById('notif-badge');
    if(!c||!badge) return;
    if(!uid){ badge.style.display='none'; return; }
    try{
      const [sol, dm, minhas] = await Promise.all([
        c.from('solicitacoes_amizade').select('id',{count:'exact',head:true}).eq('para_usuario',uid).eq('status','pendente'),
        c.from('mensagens_diretas').select('id',{count:'exact',head:true}).eq('para_usuario',uid).is('lida_em',null),
        c.from('campanhas').select('id').eq('mestre_id',uid)
      ]);
      let pedidos=0;
      const ids=(minhas.data||[]).map(x=>x.id);
      if(ids.length){
        const r=await c.from('campanha_pedidos').select('id',{count:'exact',head:true}).in('campanha_id',ids).eq('status','pendente');
        pedidos=r.count||0;
      }
      const total=(sol.count||0)+(dm.count||0)+pedidos;
      badge.textContent=total>99?'99+':String(total);
      badge.style.display=total?'inline-flex':'none';
      const btn=document.getElementById('btn-notificacoes');
      if(btn) btn.title=total?`${total} novidade(s): ${sol.count||0} solicitação(ões), ${dm.count||0} mensagem(ns), ${pedidos} pedido(s) de mesa`:'Sem novidades';
    }catch(_){ /* silencioso */ }
  }

  /* ---------- Notas pessoais (cofre simples) ---------- */
  const TIPO_LABEL={ideia:'💡 Ideia',npc:'🧑 NPC',lugar:'📍 Lugar',item:'🎒 Item',sessao:'🎬 Sessão',campanha:'🏰 Campanha'};
  let notasCache=[];
  async function carregarNotas(){
    const c=sb(), uid=await me(), el=document.getElementById('notas-lista');
    if(!c||!el) return;
    if(!uid){ el.innerHTML='<p class="texto-vazio">Faça login para ver suas notas.</p>'; return; }
    const busca=(document.getElementById('notas-busca')?.value||'').trim().toLowerCase();
    const {data,error}=await c.from('notas_pessoais').select('*').eq('mestre_id',uid).order('atualizado_em',{ascending:false}).limit(100);
    if(error){ el.innerHTML='<p class="texto-vazio">Não foi possível carregar as notas.</p>'; return; }
    notasCache=data||[];
    const lista=notasCache.filter(n=>!busca||n.titulo.toLowerCase().includes(busca)||n.conteudo.toLowerCase().includes(busca));
    el.innerHTML=lista.length?lista.map(n=>`
      <article class="nota-card">
        <header><strong>${esc(n.titulo)}</strong><span class="social-badge">${esc(TIPO_LABEL[n.tipo]||n.tipo)}</span></header>
        <p>${esc(n.conteudo.slice(0,280))}${n.conteudo.length>280?'…':''}</p>
        <div class="nota-acoes">
          <button type="button" class="btn-secundario btn-social" onclick="editarNota('${n.id}')">Editar</button>
          <button type="button" class="btn-secundario btn-social" onclick="apagarNota('${n.id}')">Apagar</button>
        </div>
      </article>`).join('')
      :'<p class="texto-vazio">Nenhuma nota ainda. Crie a primeira: um NPC, um lugar, uma ideia solta.</p>';
  }
  async function salvarNota(){
    const c=sb(), uid=await me(); if(!c||!uid) return;
    const id=document.getElementById('nota-id').value;
    const titulo=document.getElementById('nota-titulo').value.trim();
    const conteudo=document.getElementById('nota-conteudo').value;
    const tipo=document.getElementById('nota-tipo').value;
    if(!titulo){ alert('Dê um título à nota.'); return; }
    const payload={dono_id:uid,titulo,conteudo,tipo,atualizado_em:new Date().toISOString()};
    const r=id?await c.from('notas_pessoais').update(payload).eq('id',id).eq('mestre_id',uid)
              :await c.from('notas_pessoais').insert(payload);
    if(r.error){ alert('Não foi possível salvar: '+r.error.message); return; }
    limparNota(); carregarNotas();
  }
  function limparNota(){
    ['nota-id','nota-titulo','nota-conteudo'].forEach(i=>{const e=document.getElementById(i); if(e)e.value='';});
  }
  function editarNota(id){
    const n=notasCache.find(x=>x.id===id); if(!n) return;
    document.getElementById('nota-id').value=n.id;
    document.getElementById('nota-titulo').value=n.titulo;
    document.getElementById('nota-conteudo').value=n.conteudo;
    document.getElementById('nota-tipo').value=n.tipo;
    document.getElementById('nota-titulo').focus();
  }
  async function apagarNota(id){
    const c=sb(), uid=await me(); if(!c||!uid) return;
    if(!confirm('Apagar esta nota?')) return;
    await c.from('notas_pessoais').delete().eq('id',id).eq('mestre_id',uid);
    carregarNotas();
  }

  /* ---------- Seguir + posts no mural ---------- */
  async function alternarSeguir(seguidoId, btn){
    const c=sb(), uid=await me(); if(!c||!uid||uid===seguidoId) return;
    const {data}=await c.from('seguidores').select('seguidor_id').eq('seguidor_id',uid).eq('seguido_id',seguidoId).maybeSingle();
    if(data){ await c.from('seguidores').delete().eq('seguidor_id',uid).eq('seguido_id',seguidoId); if(btn)btn.textContent='＋ Seguir'; }
    else { await c.from('seguidores').insert({seguidor_id:uid,seguido_id:seguidoId}); if(btn)btn.textContent='✓ Seguindo'; }
  }
  async function publicarPost(){
    const c=sb(), uid=await me(); if(!c||!uid) return;
    const campanhaId=typeof obterCampanhaIdAtual==='function'?obterCampanhaIdAtual():null;
    const titulo=document.getElementById('post-titulo').value.trim();
    const texto=document.getElementById('post-texto').value.trim();
    if(!campanhaId){ alert('Selecione uma campanha para publicar.'); return; }
    if(!titulo||!texto){ alert('Preencha título e texto do post.'); return; }
    const {error}=await c.from('posts_campanha').insert({campanha_id:campanhaId,autor_id:uid,titulo,texto});
    if(error){ alert('Não foi possível publicar: '+error.message); return; }
    document.getElementById('post-titulo').value=''; document.getElementById('post-texto').value='';
    carregarPosts(); if(typeof mostrarPopup==='function') mostrarPopup('📣 Post publicado no mural!');
  }
  async function carregarPosts(){
    const c=sb(), el=document.getElementById('posts-lista'); if(!c||!el) return;
    const {data,error}=await c.from('posts_campanha').select('id,titulo,texto,criado_em,campanha_id').order('criado_em',{ascending:false}).limit(10);
    if(error||!data?.length){ el.innerHTML='<p class="texto-vazio">Nenhum post ainda. Mestres: contem o que rolou na sessão!</p>'; return; }
    el.innerHTML=data.map(p=>`
      <article class="nota-card">
        <header><strong>📣 ${esc(p.titulo)}</strong><small>${new Date(p.criado_em).toLocaleDateString('pt-BR')}</small></header>
        <p>${esc(p.texto)}</p>
      </article>`).join('');
  }

  /* ---------- Vitrine deslogada ---------- */
  async function carregarVitrine(){
    const c=sb(), el=document.getElementById('vitrine'); if(!c||!el) return;
    const uid=await me();
    if(uid){ el.style.display='none'; return; }
    el.style.display='';
    const [mesas,posts]=await Promise.all([
      c.from('campanhas').select('nome,horario_texto,vagas_jogadores').eq('publica',true).eq('procurando_jogadores',true).limit(6),
      c.from('posts_campanha').select('titulo,texto').order('criado_em',{ascending:false}).limit(3)
    ]);
    const m=(mesas.data||[]).map(x=>`<li>🎲 <strong>${esc(x.nome)}</strong> — ${Number(x.vagas_jogadores)||0} vaga(s) · ${esc(x.horario_texto||'horário a combinar')}</li>`).join('');
    const p=(posts.data||[]).map(x=>`<li>📣 <strong>${esc(x.titulo)}</strong> — ${esc(x.texto.slice(0,120))}</li>`).join('');
    el.innerHTML=`<h2>🎲 A casa do RPG de mesa</h2>
      <p>Ache uma mesa, recrute jogadores, jogue com mapa, ficha e dados — e conte a história da campanha.</p>
      ${m?`<h3>Mesas procurando jogadores</h3><ul>${m}</ul>`:''}
      ${p?`<h3>Histórias recentes</h3><ul>${p}</ul>`:''}
      <p><strong>Crie sua conta no topo da página</strong> para entrar numa mesa.</p>`;
  }


  /* ---------- Primeiros passos (onboarding) ---------- */
  async function carregarPrimeirosPassos(){
    const c=sb(), el=document.getElementById('primeiros-passos'); if(!c||!el) return;
    const uid=await me(); if(!uid){ el.style.display='none'; return; }
    const [perfil,mesas,amigos,notas]=await Promise.all([
      c.from('perfis').select('bio,cidade,sistemas_joga,sistemas_mestra,avatar_url').eq('id',uid).single(),
      c.from('campanhas').select('id').eq('mestre_id',uid).eq('publica',true).eq('procurando_jogadores',true),
      c.from('amizades').select('id').or(`user_a.eq.${uid},user_b.eq.${uid}`),
      c.from('notas_pessoais').select('id').eq('mestre_id',uid)
    ]);
    const pf=perfil.data||{};
    const passos=[
      {ok:!!(pf.cidade||pf.sistemas_joga?.length||pf.sistemas_mestra?.length), txt:'Complete seu perfil de jogador/mestre', aba:'comunidade'},
      {ok:!!pf.avatar_url, txt:'Coloque uma foto no perfil', aba:'comunidade'},
      {ok:(mesas.data||[]).length>0, txt:'Publique sua mesa procurando jogadores', aba:'comunidade'},
      {ok:(amigos.data||[]).length>0, txt:'Adicione um amigo da mesa', aba:'comunidade'},
      {ok:(notas.data||[]).length>0, txt:'Crie sua primeira nota no cofre', aba:'notas'}
    ];
    if(passos.every(x=>x.ok)){ el.style.display='none'; return; }
    el.style.display='';
    el.innerHTML='<h3>🚀 Primeiros passos</h3>'+passos.map(x=>`<p>${x.ok?'✅':'⬜'} ${x.ok?esc(x.txt):`<a href="#" onclick="mudarAba('${x.aba}');return false;">${esc(x.txt)}</a>`}</p>`).join('');
  }

  function iniciar(){
    atualizarNotificacoes(); carregarVitrine(); carregarPosts(); carregarPrimeirosPassos();
    setInterval(atualizarNotificacoes, 60000);
  }
  document.addEventListener('DOMContentLoaded', ()=>setTimeout(iniciar, 800));
  Object.assign(window,{atualizarNotificacoes,carregarNotas,salvarNota,limparNota,editarNota,apagarNota,alternarSeguir,publicarPost,carregarPosts,carregarVitrine,carregarPrimeirosPassos});
})();
