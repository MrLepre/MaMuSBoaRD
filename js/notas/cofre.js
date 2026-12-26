/* MaMuSBoaRD — Cofre de notas conectado: wikilinks, backlinks, tags e grafo.
   Usa a tabela notas_pessoais existente (dono vê as suas; compartilhada
   aparece para a campanha ativa). Sem HTML cru: tudo é escapado antes. */
(function(){
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const sb = () => window.MAMUS_SUPABASE || null;
  const TIPO_LABEL={ideia:'💡 Ideias',npc:'🧑 NPCs',lugar:'📍 Lugares',item:'🎒 Itens',sessao:'🎬 Sessões',campanha:'🏰 Campanha'};
  const TIPO_ORDEM=['npc','lugar','item','sessao','campanha','ideia'];

  /* ---------- parsing puro (testável) ---------- */
  function extrairWikilinks(texto){
    const out=[]; const re=/\[\[([^\[\]|]{1,120})(?:\|([^\[\]]{1,120}))?\]\]/g; let m;
    while((m=re.exec(String(texto||'')))) out.push({alvo:m[1].trim(), rotulo:(m[2]||m[1]).trim()});
    return out;
  }
  function extrairTags(texto){
    const out=new Set(); const re=/(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_\/-]{0,40})/gu; let m;
    while((m=re.exec(String(texto||'')))) out.add(m[2].toLowerCase());
    return [...out];
  }
  function renderMarkdown(texto, resolver){
    // resolver(alvo) -> {id} ou null (nota inexistente)
    const linhas=String(texto||'').split('\n'); const html=[]; let lista=null;
    const inline=s=>{
      let t=esc(s);
      t=t.replace(/`([^`]+)`/g,'<code>$1</code>');
      t=t.replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
      t=t.replace(/(^|[^*])\*([^*\n]+)\*/g,'$1<em>$2</em>');
      t=t.replace(/\[\[([^\[\]|]{1,120})(?:\|([^\[\]]{1,120}))?\]\]/g,(todo,alvo,rotulo)=>{
        const nome=alvo.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
        const achou=resolver?resolver(nome):null;
        const texto2=rotulo||alvo;
        return achou
          ? `<a href="#" class="cofre-wikilink" data-cofre-abrir="${esc(achou.id)}">${texto2}</a>`
          : `<a href="#" class="cofre-wikilink cofre-wikilink-novo" data-cofre-criar="${esc(nome)}" title="Criar nota “${esc(nome)}”">${texto2}</a>`;
      });
      t=t.replace(/(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_\/-]{0,40})/gu,
        '$1<a href="#" class="cofre-tag" data-cofre-tag="$2">#$2</a>');
      t=t.replace(/\[([^\]]{1,120})\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
      return t;
    };
    const fecharLista=()=>{ if(lista){ html.push(lista==='ul'?'</ul>':'</ol>'); lista=null; } };
    for(const linha of linhas){
      const h=linha.match(/^(#{1,4})\s+(.*)$/);
      const ul=linha.match(/^\s*[-*]\s+(.*)$/);
      const ol=linha.match(/^\s*\d+[.)]\s+(.*)$/);
      if(h){ fecharLista(); const n=h[1].length+2; html.push(`<h${n}>${inline(h[2])}</h${n}>`); }
      else if(/^\s*(---|\*\*\*)\s*$/.test(linha)){ fecharLista(); html.push('<hr>'); }
      else if(ul){ if(lista!=='ul'){ fecharLista(); html.push('<ul>'); lista='ul'; } html.push(`<li>${inline(ul[1])}</li>`); }
      else if(ol){ if(lista!=='ol'){ fecharLista(); html.push('<ol>'); lista='ol'; } html.push(`<li>${inline(ol[1])}</li>`); }
      else if(/^\s*>\s?/.test(linha)){ fecharLista(); html.push(`<blockquote>${inline(linha.replace(/^\s*>\s?/,''))}</blockquote>`); }
      else if(!linha.trim()){ fecharLista(); }
      else { fecharLista(); html.push(`<p>${inline(linha)}</p>`); }
    }
    fecharLista();
    return html.join('\n') || '<p class="texto-vazio">Nota vazia. Escreva algo e ligue com [[outra nota]].</p>';
  }
  function montarGrafo(notas){
    const porTitulo=new Map();
    notas.forEach(n=>{ const k=norm(n.titulo); if(k&&!porTitulo.has(k)) porTitulo.set(k,n); });
    const arestas=[]; const vistos=new Set();
    for(const n of notas){
      for(const w of extrairWikilinks(n.conteudo)){
        const alvo=porTitulo.get(norm(w.alvo));
        if(!alvo||alvo.id===n.id) continue;
        const chave=n.id+'>'+alvo.id;
        if(vistos.has(chave)) continue; vistos.add(chave);
        arestas.push({de:n.id,para:alvo.id});
      }
    }
    return {nos:notas.map(n=>({id:n.id,titulo:n.titulo,tipo:n.tipo})), arestas};
  }
  function backlinksDe(notas, nota){
    if(!nota) return [];
    const alvo=norm(nota.titulo);
    return notas.filter(n=>n.id!==nota.id && extrairWikilinks(n.conteudo).some(w=>norm(w.alvo)===alvo));
  }

  /* ---------- estado ---------- */
  let notas=[];           // visíveis: minhas + compartilhadas da campanha ativa
  let abertaId=null;
  let filtroTag='';
  let modo='editar';      // editar | ler | grafo
  let uid=null;
  let salvarTimer=null, salvando=false, pendente=false;
  const pinsKey=()=> 'mamus_cofre_pins_'+(uid||'anon');
  const pins=()=>{ try{ return new Set(JSON.parse(localStorage.getItem(pinsKey())||'[]')); }catch(_){ return new Set(); } };
  const salvarPins=s=>{ try{ localStorage.setItem(pinsKey(),JSON.stringify([...s])); }catch(_){} };
  const notaAberta=()=>notas.find(n=>n.id===abertaId)||null;
  const resolver=titulo=>{ const k=norm(titulo); return notas.find(n=>norm(n.titulo)===k)||null; };

  function montarUI(){
    const sec=document.getElementById('aba-notas');
    if(!sec||sec.dataset.cofre) return !!sec;
    sec.dataset.cofre='1';
    sec.innerHTML=`
      <h2>🕸️ Cofre de Notas</h2>
      <p class="texto-vazio">Suas notas ligadas entre si: use <strong>[[nome da nota]]</strong> para conectar, <strong>#tag</strong> para agrupar. Só você vê as suas; compartilhada aparece para a campanha ativa.</p>
      <div class="cofre">
        <aside class="cofre-lateral">
          <div class="cofre-busca-linha">
            <input id="cofre-busca" placeholder="Buscar título, texto ou #tag..." aria-label="Buscar nas notas">
            <button type="button" class="btn-ficha-principal" id="cofre-nova">＋ Nova</button>
          </div>
          <div id="cofre-tags" class="cofre-tags"></div>
          <div id="cofre-lista" class="cofre-lista"><p class="texto-vazio">Carregando...</p></div>
        </aside>
        <div class="cofre-principal">
          <div class="cofre-abas" role="tablist">
            <button type="button" data-cofre-modo="editar">✏️ Editar</button>
            <button type="button" data-cofre-modo="ler">📖 Ler</button>
            <button type="button" data-cofre-modo="grafo">🕸️ Grafo</button>
            <span id="cofre-status" class="cofre-status" aria-live="polite"></span>
          </div>
          <div id="cofre-editor"></div>
          <div id="cofre-leitura" style="display:none"></div>
          <div id="cofre-grafo-box" style="display:none">
            <div class="cofre-grafo-controles">
              <button type="button" class="btn-secundario" data-cofre-zoom="-">−</button>
              <button type="button" class="btn-secundario" data-cofre-zoom="+">＋</button>
              <button type="button" class="btn-secundario" data-cofre-zoom="0">Centralizar</button>
              <small>Arraste para mover, toque num nó para abrir a nota.</small>
            </div>
            <canvas id="cofre-grafo" height="420" aria-label="Grafo das notas"></canvas>
          </div>
        </div>
      </div>`;
    sec.querySelector('#cofre-nova').addEventListener('click',()=>criarNota(''));
    sec.querySelector('#cofre-busca').addEventListener('input',renderLista);
    sec.querySelectorAll('[data-cofre-modo]').forEach(b=>b.addEventListener('click',()=>trocarModo(b.dataset.cofreModo)));
    sec.querySelectorAll('[data-cofre-zoom]').forEach(b=>b.addEventListener('click',()=>zoomGrafo(b.dataset.cofreZoom)));
    sec.addEventListener('click',ev=>{
      const abrir=ev.target.closest('[data-cofre-abrir]');
      const criar=ev.target.closest('[data-cofre-criar]');
      const tag=ev.target.closest('[data-cofre-tag]');
      if(abrir){ ev.preventDefault(); abrirNota(abrir.dataset.cofreAbrir); }
      else if(criar){ ev.preventDefault(); criarNota(criar.dataset.cofreCriar); }
      else if(tag){ ev.preventDefault(); filtrarTag(tag.dataset.cofreTag); }
    });
    return true;
  }

  async function carregar(){
    if(!montarUI()) return;
    const c=sb(); const lista=document.getElementById('cofre-lista');
    if(!c){ lista.innerHTML='<p class="texto-vazio">Sem conexão com o banco.</p>'; return; }
    const {data:u}=await c.auth.getUser(); uid=u?.user?.id||null;
    if(!uid){ lista.innerHTML='<p class="texto-vazio">Faça login para ver suas notas.</p>'; return; }
    const campanhaId=(typeof obterCampanhaIdAtual==='function'?obterCampanhaIdAtual():null)||localStorage.getItem('cronicas_camelot_campanha');
    const [minhas, comp] = await Promise.all([
      c.from('notas_pessoais').select('*').eq('dono_id',uid).order('atualizado_em',{ascending:false}).limit(300),
      campanhaId
        ? c.from('notas_pessoais').select('*').eq('campanha_id',campanhaId).eq('compartilhada',true).neq('dono_id',uid).order('atualizado_em',{ascending:false}).limit(200)
        : Promise.resolve({data:[]})
    ]);
    if(minhas.error){ lista.innerHTML='<p class="texto-vazio">Não foi possível carregar as notas.</p>'; return; }
    notas=[...(minhas.data||[]), ...((comp&&comp.data)||[])];
    if(abertaId && !notaAberta()) abertaId=null;
    if(!abertaId && notas.length) abertaId=notas[0].id;
    renderTudo();
  }

  function renderTudo(){ renderTags(); renderLista(); renderEditor(); renderLeitura(); if(modo==='grafo') desenharGrafo(); }
  function trocarModo(m){
    modo=m;
    document.querySelectorAll('[data-cofre-modo]').forEach(b=>b.classList.toggle('ativo',b.dataset.cofreModo===m));
    document.getElementById('cofre-editor').style.display=m==='editar'?'':'none';
    document.getElementById('cofre-leitura').style.display=m==='ler'?'':'none';
    document.getElementById('cofre-grafo-box').style.display=m==='grafo'?'':'none';
    if(m==='ler') renderLeitura();
    if(m==='grafo') desenharGrafo();
  }
  function filtrarTag(tag){
    filtroTag=(filtroTag===tag)?'':tag;
    renderTags(); renderLista();
  }
  function renderTags(){
    const el=document.getElementById('cofre-tags'); if(!el) return;
    const todas=new Map();
    notas.forEach(n=>extrairTags(n.conteudo).forEach(t=>todas.set(t,(todas.get(t)||0)+1)));
    el.innerHTML=[...todas.entries()].sort((a,b)=>b[1]-a[1]).slice(0,24)
      .map(([t,q])=>`<button type="button" class="cofre-chip${filtroTag===t?' ativo':''}" data-cofre-tag="${esc(t)}">#${esc(t)} <small>${q}</small></button>`).join('');
  }
  function renderLista(){
    const el=document.getElementById('cofre-lista'); if(!el) return;
    const busca=norm(document.getElementById('cofre-busca')?.value||'');
    const fixadas=pins();
    let lista=notas.filter(n=>{
      if(filtroTag && !extrairTags(n.conteudo).includes(filtroTag)) return false;
      if(!busca) return true;
      const b=busca.replace(/^#/,'');
      return norm(n.titulo).includes(b)||norm(n.conteudo).includes(b)||extrairTags(n.conteudo).some(t=>t.includes(b));
    });
    lista.sort((a,b)=>(fixadas.has(b.id)-fixadas.has(a.id))||String(b.atualizado_em).localeCompare(String(a.atualizado_em)));
    if(!lista.length){
      el.innerHTML='<p class="texto-vazio">Nenhuma nota aqui ainda. Toque em ＋ Nova e crie a primeira: um NPC, um lugar, uma ideia.</p>';
      return;
    }
    const grupos=new Map();
    for(const n of lista){
      const g=fixadas.has(n.id)?'📌 Fixadas':(TIPO_LABEL[n.tipo]||'💡 Ideias');
      if(!grupos.has(g)) grupos.set(g,[]);
      grupos.get(g).push(n);
    }
    const ordem=['📌 Fixadas',...TIPO_ORDEM.map(t=>TIPO_LABEL[t])];
    el.innerHTML=ordem.filter(g=>grupos.has(g)).map(g=>`
      <div class="cofre-grupo"><h4>${esc(g)}</h4>
      ${grupos.get(g).map(n=>`
        <button type="button" class="cofre-item${n.id===abertaId?' ativo':''}" data-cofre-abrir="${esc(n.id)}">
          <strong>${esc(n.titulo)}</strong>
          <small>${n.dono_id!==uid?'👥 compartilhada · ':''}${extrairTags(n.conteudo).slice(0,3).map(t=>'#'+esc(t)).join(' ')}</small>
        </button>`).join('')}
      </div>`).join('');
  }

  function renderEditor(){
    const el=document.getElementById('cofre-editor'); if(!el) return;
    const n=notaAberta();
    if(!n){ el.innerHTML='<p class="texto-vazio">Nenhuma nota aberta. Crie uma em ＋ Nova ou toque numa nota da lista.</p>'; return; }
    const minha=n.dono_id===uid;
    const fixada=pins().has(n.id);
    el.innerHTML=`
      <input id="cofre-titulo" maxlength="120" value="${esc(n.titulo)}" placeholder="Título da nota" ${minha?'':'disabled'} aria-label="Título da nota">
      <div class="cofre-meta">
        <select id="cofre-tipo" ${minha?'':'disabled'} aria-label="Tipo da nota">
          ${TIPO_ORDEM.map(t=>`<option value="${t}"${n.tipo===t?' selected':''}>${TIPO_LABEL[t]}</option>`).join('')}
        </select>
        ${minha?`<label><input type="checkbox" id="cofre-compartilhar" ${n.compartilhada?'checked':''}> Compartilhar com a campanha ativa</label>`
               :'<span class="social-badge">👥 Nota compartilhada (só leitura)</span>'}
        <button type="button" class="btn-secundario" id="cofre-pin">${fixada?'📌 Desfixar':'📌 Fixar'}</button>
        ${minha?'<button type="button" class="btn-secundario" id="cofre-apagar">Apagar</button>':''}
      </div>
      <textarea id="cofre-conteudo" rows="14" maxlength="20000" ${minha?'':'disabled'}
        placeholder="Escreva em markdown simples. Ligue notas com [[Nome da nota]] e agrupe com #tag.">${esc(n.conteudo)}</textarea>
      <div id="cofre-backlinks"></div>`;
    const status=document.getElementById('cofre-status');
    if(minha){
      const agendar=()=>{ status.textContent='Editando…'; clearTimeout(salvarTimer); salvarTimer=setTimeout(salvarAberta,1200); };
      el.querySelector('#cofre-titulo').addEventListener('input',agendar);
      el.querySelector('#cofre-conteudo').addEventListener('input',agendar);
      el.querySelector('#cofre-tipo').addEventListener('change',salvarAberta);
      el.querySelector('#cofre-compartilhar').addEventListener('change',salvarAberta);
      el.querySelector('#cofre-apagar').addEventListener('click',apagarAberta);
    }
    el.querySelector('#cofre-pin').addEventListener('click',()=>{
      const s=pins(); s.has(n.id)?s.delete(n.id):s.add(n.id); salvarPins(s); renderLista(); renderEditor();
    });
    renderBacklinks();
  }
  function renderBacklinks(){
    const el=document.getElementById('cofre-backlinks'); const n=notaAberta();
    if(!el||!n) return;
    const backs=backlinksDe(notas,n);
    el.innerHTML=`<div class="cofre-backlinks"><h4>🔗 Quem aponta para esta nota (${backs.length})</h4>${
      backs.length?backs.map(b=>`<button type="button" class="cofre-chip" data-cofre-abrir="${esc(b.id)}">${esc(b.titulo)}</button>`).join(' ')
                  :'<p class="texto-vazio">Ninguém ainda. Cite [[<span></span>'+esc(n.titulo)+']] em outra nota.</p>'}</div>`;
  }
  function renderLeitura(){
    const el=document.getElementById('cofre-leitura'); const n=notaAberta();
    if(!el) return;
    if(!n){ el.innerHTML='<p class="texto-vazio">Nenhuma nota aberta.</p>'; return; }
    el.innerHTML=`<article class="cofre-leitura-card"><h3>${esc(n.titulo)}</h3>${renderMarkdown(n.conteudo,resolver)}</article>`;
  }

  async function salvarAberta(){
    const c=sb(), n=notaAberta();
    if(!c||!n||n.dono_id!==uid) return;
    if(salvando){ pendente=true; return; }
    const titulo=document.getElementById('cofre-titulo')?.value.trim();
    const conteudo=document.getElementById('cofre-conteudo')?.value ?? n.conteudo;
    const tipo=document.getElementById('cofre-tipo')?.value || n.tipo;
    const comp=document.getElementById('cofre-compartilhar')?.checked||false;
    const status=document.getElementById('cofre-status');
    if(!titulo){ status.textContent='⚠️ Dê um título para salvar.'; return; }
    const campanhaId=(typeof obterCampanhaIdAtual==='function'?obterCampanhaIdAtual():null)||localStorage.getItem('cronicas_camelot_campanha');
    salvando=true; status.textContent='Salvando…';
    const {error}=await c.from('notas_pessoais')
      .update({titulo,conteudo,tipo,compartilhada:comp,campanha_id:comp?campanhaId:null,atualizado_em:new Date().toISOString()})
      .eq('id',n.id).eq('dono_id',uid);
    salvando=false;
    if(error){ status.textContent='⚠️ Não salvou: '+error.message; return; }
    Object.assign(n,{titulo,conteudo,tipo,compartilhada:comp,campanha_id:comp?campanhaId:null,atualizado_em:new Date().toISOString()});
    status.textContent='✅ Salvo '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
    renderTags(); renderLista(); renderBacklinks(); if(modo==='ler') renderLeitura();
    if(pendente){ pendente=false; salvarAberta(); }
  }
  async function criarNota(titulo){
    const c=sb(); if(!c||!uid){ await carregar(); if(!uid) return; }
    const nome=(titulo||'').trim()||'Nova nota';
    const existente=resolver(nome);
    if(existente&&titulo){ abrirNota(existente.id); return; }
    const {data,error}=await c.from('notas_pessoais')
      .insert({dono_id:uid,titulo:nome.slice(0,120),conteudo:'',tipo:'ideia'})
      .select('*').single();
    if(error){ alert('Não foi possível criar a nota: '+error.message); return; }
    notas.unshift(data); abertaId=data.id; trocarModo('editar'); renderTudo();
    document.getElementById('cofre-conteudo')?.focus();
  }
  function abrirNota(id){
    if(!notas.some(n=>n.id===id)) return;
    abertaId=id;
    if(modo==='grafo') trocarModo('ler');
    renderLista(); renderEditor(); renderLeitura();
  }
  async function apagarAberta(){
    const c=sb(), n=notaAberta(); if(!c||!n||n.dono_id!==uid) return;
    if(!confirm(`Apagar a nota “${n.titulo}”?`)) return;
    const {error}=await c.from('notas_pessoais').delete().eq('id',n.id).eq('dono_id',uid);
    if(error){ alert('Não foi possível apagar: '+error.message); return; }
    notas=notas.filter(x=>x.id!==n.id);
    abertaId=notas[0]?.id||null;
    renderTudo();
  }

  /* ---------- grafo (canvas, sem biblioteca) ---------- */
  let grafo={nos:[],arestas:[],pos:new Map(),escala:1,ox:0,oy:0};
  function layoutGrafo(){
    const {nos,arestas}=montarGrafo(notas);
    const grau=new Map(nos.map(n=>[n.id,0]));
    arestas.forEach(a=>{ grau.set(a.de,grau.get(a.de)+1); grau.set(a.para,grau.get(a.para)+1); });
    const pos=new Map();
    nos.forEach((n,i)=>{
      const ang=(i/Math.max(1,nos.length))*Math.PI*2;
      const raio=nos.length===1?0:150+((i*37)%60);
      pos.set(n.id,{x:Math.cos(ang)*raio,y:Math.sin(ang)*raio,grau:grau.get(n.id)||0});
    });
    // relaxamento simples: mola nas arestas + repulsão leve, poucas iterações
    for(let it=0;it<90;it++){
      for(const a of arestas){
        const p=pos.get(a.de), q=pos.get(a.para); if(!p||!q) continue;
        const dx=q.x-p.x, dy=q.y-p.y, d=Math.max(24,Math.hypot(dx,dy));
        const f=(d-130)/d*0.02;
        p.x+=dx*f; p.y+=dy*f; q.x-=dx*f; q.y-=dy*f;
      }
      const arr=[...pos.values()];
      for(let i=0;i<arr.length;i++) for(let j=i+1;j<arr.length;j++){
        const p=arr[i],q=arr[j]; let dx=q.x-p.x, dy=q.y-p.y; let d=Math.hypot(dx,dy);
        if(d<54){ if(d<0.01){dx=1;dy=0;d=1;} const f=(54-d)/d*0.08; p.x-=dx*f; p.y-=dy*f; q.x+=dx*f; q.y+=dy*f; }
      }
      arr.forEach(p=>{ p.x*=0.995; p.y*=0.995; });
    }
    grafo={...grafo,nos,arestas,pos};
  }
  function desenharGrafo(){
    const cv=document.getElementById('cofre-grafo'); if(!cv) return;
    layoutGrafo();
    const largura=cv.parentElement.clientWidth||360;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    cv.width=largura*dpr; cv.height=420*dpr; cv.style.width=largura+'px'; cv.style.height='420px';
    const ctx=cv.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0);
    const estilo=getComputedStyle(document.documentElement);
    const corTexto=estilo.getPropertyValue('--cam-text').trim()||'#eadfd0';
    const corOuro=estilo.getPropertyValue('--cam-gold').trim()||'#d4af37';
    const corBorda=estilo.getPropertyValue('--cam-border').trim()||'#5b252b';
    const corPrimaria=estilo.getPropertyValue('--cam-primary').trim()||'#c21f32';
    ctx.clearRect(0,0,largura,420);
    const cx=largura/2+grafo.ox, cy=210+grafo.oy, e=grafo.escala;
    if(!grafo.nos.length){
      ctx.fillStyle=corTexto; ctx.font='14px sans-serif'; ctx.textAlign='center';
      ctx.fillText('Nenhuma nota ainda. Crie a primeira e ligue com [[outra nota]].',cx,cy);
      return;
    }
    ctx.strokeStyle=corBorda; ctx.lineWidth=1.4;
    for(const a of grafo.arestas){
      const p=grafo.pos.get(a.de), q=grafo.pos.get(a.para); if(!p||!q) continue;
      ctx.beginPath(); ctx.moveTo(cx+p.x*e,cy+p.y*e); ctx.lineTo(cx+q.x*e,cy+q.y*e); ctx.stroke();
    }
    ctx.textAlign='center';
    for(const n of grafo.nos){
      const p=grafo.pos.get(n.id); const x=cx+p.x*e, y=cy+p.y*e;
      const r=(7+Math.min(9,p.grau*2.2))*Math.max(0.7,Math.min(1.4,e));
      ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
      ctx.fillStyle=n.id===abertaId?corPrimaria:corOuro; ctx.fill();
      ctx.strokeStyle=corBorda; ctx.stroke();
      ctx.fillStyle=corTexto; ctx.font='12px sans-serif';
      const rotulo=n.titulo.length>22?n.titulo.slice(0,21)+'…':n.titulo;
      ctx.fillText(rotulo,x,y+r+14);
      p._sx=x; p._sy=y; p._r=Math.max(16,r+4);
    }
    if(!cv.dataset.ligado){
      cv.dataset.ligado='1';
      let arrastando=null, moveu=false;
      const ponto=ev=>{ const r=cv.getBoundingClientRect(); const t=ev.touches?ev.touches[0]:ev; return {x:t.clientX-r.left,y:t.clientY-r.top}; };
      cv.addEventListener('pointerdown',ev=>{ arrastando={...ponto(ev),ox:grafo.ox,oy:grafo.oy}; moveu=false; cv.setPointerCapture(ev.pointerId); });
      cv.addEventListener('pointermove',ev=>{
        if(!arrastando) return; const p=ponto(ev);
        if(Math.hypot(p.x-arrastando.x,p.y-arrastando.y)>5) moveu=true;
        grafo.ox=arrastando.ox+(p.x-arrastando.x); grafo.oy=arrastando.oy+(p.y-arrastando.y);
        desenharGrafo();
      });
      cv.addEventListener('pointerup',ev=>{
        const p=ponto(ev); arrastando=null;
        if(moveu) return;
        for(const n of grafo.nos){
          const q=grafo.pos.get(n.id);
          if(q&&Math.hypot(p.x-q._sx,p.y-q._sy)<=q._r){ abrirNota(n.id); return; }
        }
      });
      cv.addEventListener('wheel',ev=>{
        ev.preventDefault();
        grafo.escala=Math.max(0.35,Math.min(2.6,grafo.escala*(ev.deltaY<0?1.12:0.89)));
        desenharGrafo();
      },{passive:false});
    }
  }
  function zoomGrafo(sinal){
    if(sinal==='0'){ grafo.escala=1; grafo.ox=0; grafo.oy=0; }
    else grafo.escala=Math.max(0.35,Math.min(2.6,grafo.escala*(sinal==='+'?1.2:0.83)));
    desenharGrafo();
  }

  // compatibilidade com chamadas antigas do site
  window.carregarNotas=carregar;
  window.carregarNotasCampanha=carregar;
  window.salvarNota=salvarAberta;
  window.limparNota=()=>criarNota('');
  window.editarNota=abrirNota;
  window.apagarNota=async id=>{ abertaId=id; await apagarAberta(); };
  window.__cofreTest={extrairWikilinks,extrairTags,renderMarkdown,montarGrafo,backlinksDe,norm};
})();
