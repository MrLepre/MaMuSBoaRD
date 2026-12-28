/* MaMuSBoaRD — vida da rede: notificações, notas, seguir, posts e vitrine */
(function(){
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sb = () => window.MAMUS_SUPABASE || null;
  async function me(){ const c=sb(); if(!c) return null; const {data}=await c.auth.getUser(); return data?.user?.id || null; }

  /* ---------- Notificações ---------- */
  let ultimoResumoNotificacoes={amizade:0,mensagens:0,pedidos:0};
  async function atualizarNotificacoes(){
    const c=sb(), uid=await me(), badge=document.getElementById('notif-badge');
    if(!c||!badge) return ultimoResumoNotificacoes;
    if(!uid){ badge.style.display='none'; ultimoResumoNotificacoes={amizade:0,mensagens:0,pedidos:0}; return ultimoResumoNotificacoes; }
    try{
      /* Pedidos: RLS devolve os das campanhas em que sou mestre
         (global ou dono, qualquer campanha, selecionada ou nao)
         mais os meus, excluidos pelo neq. */
      const [sol, dm, pedidosR] = await Promise.all([
        c.from('solicitacoes_amizade').select('id',{count:'exact',head:true}).eq('para_usuario',uid).eq('status','pendente'),
        c.from('mensagens_diretas').select('id',{count:'exact',head:true}).eq('para_usuario',uid).is('lida_em',null),
        c.from('campanha_pedidos').select('id,campanha_id,user_id').eq('status','pendente')
      ]);
      const mestro=window.campanhasQueMestroIds?window.campanhasQueMestroIds():new Set();
      const global=!!window.ehMestreGlobal?.();
      const pedidos=(pedidosR.data||[]).filter(p=>p.user_id!==uid&&(global||mestro.has(p.campanha_id))).length;
      ultimoResumoNotificacoes={amizade:sol.count||0,mensagens:dm.count||0,pedidos};
      const total=ultimoResumoNotificacoes.amizade+ultimoResumoNotificacoes.mensagens+pedidos;
      badge.textContent=total>99?'99+':String(total);
      badge.style.display=total?'inline-flex':'none';
      const btn=document.getElementById('btn-notificacoes');
      if(btn){
        btn.title=total?`${total} notificação(ões): ${pedidos} solicitação(ões) de campanha, ${ultimoResumoNotificacoes.amizade} de amizade, ${ultimoResumoNotificacoes.mensagens} mensagem(ns)`:'Sem notificações';
        btn.setAttribute('aria-label',btn.title);
        btn.removeAttribute('data-tooltip');
      }
      const resumo=document.getElementById('notificacoes-resumo-social');
      if(resumo) resumo.textContent=(ultimoResumoNotificacoes.amizade||ultimoResumoNotificacoes.mensagens)
        ? `${ultimoResumoNotificacoes.amizade} solicitação(ões) de amizade · ${ultimoResumoNotificacoes.mensagens} mensagem(ns) não lida(s).`
        : 'Nenhuma solicitação de amizade ou mensagem nova.';
      return ultimoResumoNotificacoes;
    }catch(_){ return ultimoResumoNotificacoes; }
  }
  async function abrirNotificacoes(){
    const modal=document.getElementById('modal-notificacoes'); if(!modal) return;
    modal.style.display='block';
    document.getElementById('btn-notificacoes')?.setAttribute('aria-expanded','true');
    modal.querySelector('.modal-perfil-fechar')?.focus();
    await Promise.all([atualizarNotificacoes(), window.carregarPedidosComoMestre?.()]);
  }
  function fecharNotificacoes(){
    const modal=document.getElementById('modal-notificacoes'); if(modal) modal.style.display='none';
    const btn=document.getElementById('btn-notificacoes');
    btn?.setAttribute('aria-expanded','false'); btn?.focus();
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&document.getElementById('modal-notificacoes')?.style.display==='block') fecharNotificacoes();
  });

  /* ---------- Notas pessoais (cofre simples) ---------- */
  const TIPO_LABEL={ideia:'Ideia',npc:'NPC',lugar:'Lugar',item:'Item',sessao:'Sessão',campanha:'Campanha'};
  let notasCache=[];
  async function carregarNotas(){
    const c=sb(), uid=await me(), el=document.getElementById('notas-lista');
    if(!c||!el) return;
    if(!uid){ el.innerHTML='<p class="texto-vazio">Faça login para ver suas notas.</p>'; return; }
    const busca=(document.getElementById('notas-busca')?.value||'').trim().toLowerCase();
    const {data,error}=await c.from('notas_pessoais').select('*').eq('dono_id',uid).order('atualizado_em',{ascending:false}).limit(100);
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
    const comp=document.getElementById('nota-compartilhar')?.checked||false; const campanhaId=(typeof obterCampanhaIdAtual==='function'?obterCampanhaIdAtual():null); const payload={dono_id:uid,titulo,conteudo,tipo,compartilhada:comp,campanha_id:comp?campanhaId:null,atualizado_em:new Date().toISOString()};
    const r=id?await c.from('notas_pessoais').update(payload).eq('id',id).eq('dono_id',uid)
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
    await c.from('notas_pessoais').delete().eq('id',id).eq('dono_id',uid);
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
    const campanhaId=(typeof obterCampanhaIdAtual==='function'?obterCampanhaIdAtual():null);
    const titulo=document.getElementById('post-titulo').value.trim();
    const texto=document.getElementById('post-texto').value.trim();
    if(!campanhaId){ alert('Selecione uma campanha para publicar.'); return; }
    if(!titulo||!texto){ alert('Preencha título e texto do post.'); return; }
    const {error}=await c.from('posts_campanha').insert({campanha_id:campanhaId,autor_id:uid,titulo,texto});
    if(error){ alert('Não foi possível publicar: '+error.message); return; }
    document.getElementById('post-titulo').value=''; document.getElementById('post-texto').value='';
    carregarPosts(); if(typeof mostrarPopup==='function') mostrarPopup('Post publicado no mural!');
  }
  async function carregarPosts(){
    const c=sb(), el=document.getElementById('posts-lista'); if(!c||!el) return;
    let q=c.from('posts_campanha').select('id,titulo,texto,criado_em,campanha_id,autor_id').order('criado_em',{ascending:false}).limit(20);
    if(document.getElementById('posts-so-seguindo')?.checked){ const uid=await me(); const {data:seg}=await c.from('seguidores').select('seguido_id').eq('seguidor_id',uid); const ids=(seg||[]).map(x=>x.seguido_id); if(!ids.length){ el.innerHTML='<p class="texto-vazio">Você ainda não segue ninguém. Abra o perfil de um mestre e clique em Seguir.</p>'; return; } q=q.in('autor_id',ids); }
    const {data,error}=await q;
    if(error||!data?.length){ el.innerHTML='<p class="texto-vazio">Nenhum post ainda. Mestres: contem o que rolou na sessão!</p>'; return; }
    el.innerHTML=data.map(p=>`
 <article class="nota-card">
 <header><strong> ${esc(p.titulo)}</strong><small>${new Date(p.criado_em).toLocaleDateString('pt-BR')}</small></header>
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
    const m=(mesas.data||[]).map(x=>`<li> <strong>${esc(x.nome)}</strong> — ${Number(x.vagas_jogadores)||0} vaga(s) · ${esc(x.horario_texto||'horário a combinar')}</li>`).join('');
    const p=(posts.data||[]).map(x=>`<li> <strong>${esc(x.titulo)}</strong> — ${esc(x.texto.slice(0,120))}</li>`).join('');
    el.innerHTML=`<h2> A casa do RPG de mesa</h2>
 <p>Ache uma mesa, recrute jogadores, jogue com mapa, ficha e dados — e conte a história da campanha.</p>
      ${m?`<h3>Mesas procurando jogadores</h3><ul>${m}</ul>`:''}
      ${p?`<h3>Histórias recentes</h3><ul>${p}</ul>`:''}
 <p><strong>Crie sua conta no topo da página</strong> para entrar numa mesa.</p>`;
  }


  /* ---------- Primeiros passos (onboarding) ---------- */
  async function carregarPrimeirosPassos(){
    const c=sb(), el=document.getElementById('primeiros-passos'); if(!c||!el) return;
    /* Onboarding em foco (sem campanha/escolher/aguardando) esconde o
       avancado; timer atrasado nao pode ressuscitar o checklist ao
       sair/reentrar na campanha. */
    const foco=()=>document.getElementById('aba-inicio')?.classList.contains('onboarding-foco');
    if(foco()){ el.style.display='none'; return; }
    const uid=await me(); if(!uid||foco()){ el.style.display='none'; return; }
    const [perfil,mesas,amigos,notas]=await Promise.all([
      c.from('perfis').select('bio,cidade,sistemas_joga,sistemas_mestra,avatar_url').eq('id',uid).single(),
      c.from('campanhas').select('id').eq('mestre_id',uid).eq('publica',true).eq('procurando_jogadores',true),
      c.from('amizades').select('id').or(`user_a.eq.${uid},user_b.eq.${uid}`),
      c.from('notas_pessoais').select('id').eq('dono_id',uid)
    ]);
    const pf=perfil.data||{};
    const passos=[
      {ok:!!(pf.cidade||pf.sistemas_joga?.length||pf.sistemas_mestra?.length), txt:'Complete seu perfil de jogador/mestre', aba:'comunidade'},
      {ok:!!pf.avatar_url, txt:'Coloque uma foto no perfil', aba:'comunidade'},
      {ok:(mesas.data||[]).length>0, txt:'Publique sua mesa procurando jogadores', aba:'comunidade'},
      {ok:(amigos.data||[]).length>0, txt:'Adicione um amigo da mesa', aba:'comunidade'},
      {ok:(notas.data||[]).length>0, txt:'Crie sua primeira nota no cofre', aba:'notas'}
    ];
    if(passos.every(x=>x.ok)||foco()){ el.style.display='none'; return; }
    el.style.display='';
    el.innerHTML='<h3> Primeiros passos</h3>'+passos.map(x=>`<p>${x.ok?'':''} ${x.ok?esc(x.txt):`<a href="#" onclick="mudarAba('${x.aba}');return false;">${esc(x.txt)}</a>`}</p>`).join('');
  }


  /* ---------- Agenda + presença ---------- */
  async function carregarAgenda(){
    const c=sb(), el=document.getElementById('agenda-lista'); if(!c||!el) return;
    const campanhaId=(typeof obterCampanhaIdAtual==='function'?obterCampanhaIdAtual():null) || window.MAMUS_STATE?.campaign?.current?.id || null;
    if(!campanhaId){ el.innerHTML='<p class="texto-vazio">Escolha uma campanha para ver a agenda dela.</p>'; return; }
    const uid=await me();
    const {data,error}=await c.from('sessoes_agendadas').select('id,titulo,quando').eq('campanha_id',campanhaId).gte('quando',new Date(Date.now()-864e5).toISOString()).order('quando').limit(5);
    if(error){ el.innerHTML='<p class="texto-vazio">Não foi possível carregar a agenda. <button type="button" class="btn-secundario" onclick="carregarAgenda()">Tentar de novo</button></p>'; return; }
    if(!data?.length){ el.innerHTML='<p class="texto-vazio">Nenhuma sessão agendada. Mestre: marque a próxima!</p>'; return; }
    const ids=data.map(x=>x.id);
    const {data:pres}=await c.from('presencas').select('sessao_id,usuario_id,vou').in('sessao_id',ids);
    el.innerHTML=data.map(x=>{
      const ps=(pres||[]).filter(y=>y.sessao_id===x.id);
      const vou=ps.filter(y=>y.vou).length, nao=ps.filter(y=>!y.vou).length;
      const minha=ps.find(y=>y.usuario_id===uid);
      return `<article class="nota-card"><header><strong> ${esc(x.titulo)}</strong><small>${new Date(x.quando).toLocaleString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</small></header>
 <p> ${vou} confirmado(s) ·  ${nao} não pode(m) ${minha?(minha.vou?'· você vai':'· você não vai'):''}</p>
 <p><button type="button" class="btn-secundario" onclick="confirmarPresenca('${x.id}',true)"> Eu vou</button>
 <button type="button" class="btn-secundario" onclick="confirmarPresenca('${x.id}',false)"> Não posso</button></p></article>`;
    }).join('');
  }
  async function agendarSessao(){
    const c=sb(), uid=await me(); if(!c||!uid) return;
    const campanhaId=(typeof obterCampanhaIdAtual==='function'?obterCampanhaIdAtual():null);
    const titulo=document.getElementById('agenda-titulo')?.value.trim()||'Sessão';
    const quando=document.getElementById('agenda-quando')?.value;
    if(!campanhaId) return alert('Selecione uma campanha primeiro.');
    if(!quando) return alert('Escolha data e hora.');
    const {error}=await c.from('sessoes_agendadas').insert({campanha_id:campanhaId,titulo,quando:new Date(quando).toISOString(),criado_por:uid});
    if(error) return alert('Não foi possível agendar: '+error.message);
    carregarAgenda(); carregarNotasCampanha(); [1500,4000].forEach(t=>setTimeout(()=>{carregarAgenda();carregarNotasCampanha();carregarPrimeirosPassos();},t)); if(typeof mostrarPopup==='function') mostrarPopup('Sessão agendada!');
  }
  async function confirmarPresenca(sessaoId,vou){
    const c=sb(), uid=await me(); if(!c||!uid) return;
    const {error}=await c.from('presencas').upsert({sessao_id:sessaoId,usuario_id:uid,vou});
    if(error) return alert(error.message);
    carregarAgenda(); carregarNotasCampanha(); [1500,4000].forEach(t=>setTimeout(()=>{carregarAgenda();carregarNotasCampanha();carregarPrimeirosPassos();},t));
  }
  /* ---------- Elogio (reputação leve) ---------- */
  async function alternarElogio(paraId,btn){
    const c=sb(), uid=await me(); if(!c||!uid) return;
    const {data}=await c.from('elogios').select('de_usuario').eq('de_usuario',uid).eq('para_usuario',paraId).maybeSingle();
    if(data){ await c.from('elogios').delete().eq('de_usuario',uid).eq('para_usuario',paraId); if(btn) btn.textContent='Elogiar'; }
    else { const {error}=await c.from('elogios').insert({de_usuario:uid,para_usuario:paraId}); if(!error&&btn) btn.textContent='Elogiado'; }
  }


  async function carregarNotasCampanha(){
    const c=sb(), el=document.getElementById('notas-campanha-lista'); if(!c||!el) return;
    const campanhaId=(typeof obterCampanhaIdAtual==='function'?obterCampanhaIdAtual():null);
    if(!campanhaId){ el.innerHTML='<p class="texto-vazio">Selecione uma campanha.</p>'; return; }
    const {data,error}=await c.from('notas_pessoais').select('titulo,conteudo,tipo').eq('campanha_id',campanhaId).eq('compartilhada',true).order('atualizado_em',{ascending:false}).limit(30);
    if(error||!data?.length){ el.innerHTML='<p class="texto-vazio">Nenhuma nota compartilhada ainda. Marque "Compartilhar com a campanha" ao salvar uma nota.</p>'; return; }
    el.innerHTML=data.map(n=>`<article class="nota-card"><header><strong>${esc(n.titulo)}</strong></header><p>${esc(n.conteudo.slice(0,400))}</p></article>`).join('');
  }

  function iniciar(){
    atualizarNotificacoes(); carregarVitrine(); carregarPosts(); carregarPrimeirosPassos(); carregarAgenda(); carregarNotasCampanha(); [1500,4000].forEach(t=>setTimeout(()=>{carregarAgenda();carregarNotasCampanha();carregarPrimeirosPassos();},t));
    setInterval(atualizarNotificacoes, 60000);
  }
  document.addEventListener('DOMContentLoaded', ()=>setTimeout(iniciar, 800));
  Object.assign(window,{atualizarNotificacoes,abrirNotificacoes,fecharNotificacoes,carregarNotas,salvarNota,limparNota,editarNota,apagarNota,alternarSeguir,publicarPost,carregarPosts,carregarVitrine,carregarPrimeirosPassos,carregarAgenda,agendarSessao,confirmarPresenca,alternarElogio,carregarNotasCampanha});
})();
