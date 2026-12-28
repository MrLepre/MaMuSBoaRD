/* MaMuSBoaRD — Cofre de notas simples: ligar notas, assuntos e mapa.
   Notas são individuais por campanha: trocar de campanha troca o
   cofre inteiro. 3 níveis claros dentro da campanha ativa:
    Só eu (dono) ·  Campanha (membros leem) ·  Pública da
   campanha (membros atuais e futuros dela leem; visitante e player
   de outra campanha não). Sem HTML cru: tudo é escapado antes. */
(function(){
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const sb = () => window.MAMUS_SUPABASE || null;
  const TIPO_LABEL={ideia:'Ideia',npc:'NPC',lugar:'Lugar',item:'Item',sessao:'Sessão',campanha:'Campanha'};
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
    return html.join('\n') || '<p class="texto-vazio">Nota vazia ainda. Clique em  Voltar a escrever.</p>';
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


  /* ---------- assuntos do mapa (puro, testável) ---------- */
  // Assunto = pasta de cima do Obsidian, com nome que leigo entende.
  // Pública é um assunto só: "Públicas".
  const ASSUNTO_CONHECIDO=[
    [/bestiario/,'Bestiário'],[/personage|npc/,'Personagens'],
    [/mundo|lore|locais|reino|cidade/,'Mundo e lugares'],
    [/sistema|regra|classe/,'Sistema'],[/sessao|sessoes/,'Sessões'],
    [/item|itens|equipamento/,'Itens'],[/campanha/,'Campanha'],
    [/joia|luva/,'Luvas e joias'],[/ideia/,'Ideias']
  ];
  function assuntoDaNota(n){
    if(n&&n.publica) return {chave:'publicas',nome:'Públicas'};
    const cat=String((n&&n.categoria)||'').split('/')[0].trim();
    const limpo=cat.replace(/^\d+[_\-\s]*/,'').replace(/_/g,' ').trim();
    const alvo=norm(limpo);
    for(const [re,nome] of ASSUNTO_CONHECIDO) if(re.test(alvo)) return {chave:norm(nome),nome};
    if(limpo) return {chave:alvo,nome:limpo.charAt(0).toUpperCase()+limpo.slice(1)};
    const tipo=TIPO_LABEL[n&&n.tipo];
    return tipo?{chave:'tipo-'+n.tipo,nome:tipo}:{chave:'outras',nome:'Outras notas'};
  }
  function agruparAssuntos(lista){
    const mapa=new Map();
    (lista||[]).forEach(n=>{
      const a=assuntoDaNota(n);
      if(!mapa.has(a.chave)) mapa.set(a.chave,{chave:a.chave,nome:a.nome,notas:[]});
      mapa.get(a.chave).notas.push(n);
    });
    return [...mapa.values()].sort((a,b)=>b.notas.length-a.notas.length||a.nome.localeCompare(b.nome,'pt-BR'));
  }
  function vizinhasDe(lista,id){
    const {arestas}=montarGrafo(lista||[]);
    const ids=new Set();
    arestas.forEach(a=>{ if(a.de===id) ids.add(a.para); if(a.para===id) ids.add(a.de); });
    return (lista||[]).filter(n=>ids.has(n.id));
  }

  /* ---------- importar Obsidian (puro, testável) ---------- */
  const PASTAS_IGNORADAS=new Set(['.obsidian','_backup_ia','.trash','.git','node_modules']);
  function caminhoLimpo(caminho){
    return String(caminho||'').replace(/\\/g,'/').replace(/^\.\//,'').replace(/^\/+/,'');
  }
  // Tira a pasta-raiz comum: selecionar a pasta do cofre dá
  // "MeuCofre/03_Bestiario/X.md"; zip feito de dentro dá
  // "03_Bestiario/X.md". Sem tirar, reimportar do outro jeito duplicaria.
  function tirarRaizComum(caminhos){
    const limpos=caminhos.map(caminhoLimpo);
    if(limpos.length<2) return limpos;
    const primeira=limpos[0].split('/')[0];
    const todasComRaiz=limpos.every(c=>c.split('/').length>1&&c.split('/')[0]===primeira);
    return todasComRaiz?limpos.map(c=>c.split('/').slice(1).join('/')):limpos;
  }
  function caminhoIgnorado(caminho){
    const partes=caminhoLimpo(caminho).toLowerCase().split('/');
    return partes.some(p=>PASTAS_IGNORADAS.has(p));
  }
  function tipoDoCaminho(caminho){
    const c=norm(caminho);
    if(/personage|npc/.test(c)) return 'npc';
    if(/sessao|sessoes/.test(c)) return 'sessao';
    if(/item|itens|equipamento/.test(c)) return 'item';
    if(/lugar|locais|mundo|cidade|reino/.test(c)) return 'lugar';
    if(/campanha/.test(c)) return 'campanha';
    return 'ideia';
  }
  // Uma nota do cofre -> linha pronta para gravar. Privada sempre:
  // publica/compartilhada nem vão no objeto (default do banco é false,
  // e reimportar não mexe na visibilidade que o dono já escolheu).
  function prepararNotaImportada(caminho, texto){
    const rel=caminhoLimpo(caminho);
    const partes=rel.split('/');
    const arquivo=partes[partes.length-1]||'Sem nome';
    const titulo=arquivo.replace(/\.(md|markdown)$/i,'').trim().slice(0,120)||'Sem nome';
    const pasta=partes.slice(0,-1).join('/');
    let conteudo=String(texto??'').replace(/\r\n?/g,'\n');
    // Frontmatter do Obsidian: tags viram #assunto no fim, resto sai.
    const fm=conteudo.match(/^---\n([\s\S]*?)\n---\n?/);
    if(fm){
      const tags=[];
      const bloco=fm[1].match(/^tags?:\s*(.*)$/m);
      if(bloco){
        const resto=fm[1].slice(bloco.index+bloco[0].length);
        if(bloco[1].trim()) bloco[1].split(/[,\[\]]/).forEach(t=>{const v=t.trim().replace(/^#|['"]/g,''); if(v) tags.push(v);});
        resto.split('\n').forEach(l=>{ const m=l.match(/^\s*-\s*(.+)$/); if(m&&!/^\S/.test(l)) tags.push(m[1].trim().replace(/^#|['"]/g,'')); });
      }
      conteudo=conteudo.slice(fm[0].length);
      const limpas=[...new Set(tags.map(t=>t.replace(/^-\s*/,'').replace(/^#/,'').trim()).filter(Boolean))];
      const novas=limpas.filter(t=>!conteudo.includes('#'+t));
      if(novas.length) conteudo=conteudo.replace(/\s*$/,'')+'\n\n'+novas.map(t=>'#'+t.replace(/\s+/g,'-')).join(' ')+'\n';
    }
    // Imagem embutida não sobe nesta etapa: vira referência legível.
    let imagens=0;
    conteudo=conteudo.replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g,(_,nome)=>{ imagens++; return `🖼️ [imagem: ${nome.trim()}]`; });
    conteudo=conteudo.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,(todo,alt,src)=>{
      if(/^https?:\/\//i.test(src)) return todo;
      imagens++; return `🖼️ [imagem: ${alt||src}]`;
    });
    return {
      chave_importacao:'obsidian:'+rel,
      titulo,
      conteudo:conteudo.slice(0,199000),
      tipo:tipoDoCaminho(rel),
      categoria:pasta||'Obsidian',
      imagens
    };
  }
  // arquivos: [{caminho, texto}] já lidos. Separa o que entra, o que
  // atualiza e o que é ignorado, sem gravar nada.
  function planejarImportacao(arquivos, chavesExistentes){
    const existentes=chavesExistentes||new Set();
    const caminhos=tirarRaizComum(arquivos.map(a=>a.caminho));
    const prontas=[]; const vistas=new Set();
    let ignoradas=0, imagens=0;
    const detalhe={config:0,naoNota:0,duplicadas:0};
    arquivos.forEach((a,i)=>{
      const rel=caminhos[i];
      if(caminhoIgnorado(rel)){ ignoradas++; detalhe.config++; return; }
      if(!/\.(md|markdown)$/i.test(rel)){ ignoradas++; detalhe.naoNota++; return; }
      const nota=prepararNotaImportada(rel,a.texto);
      if(vistas.has(nota.chave_importacao)){ ignoradas++; detalhe.duplicadas++; return; }
      vistas.add(nota.chave_importacao);
      imagens+=nota.imagens;
      prontas.push(nota);
    });
    return {
      prontas,
      novas:prontas.filter(n=>!existentes.has(n.chave_importacao)).length,
      atualizar:prontas.filter(n=>existentes.has(n.chave_importacao)).length,
      ignoradas,
      detalhe,
      imagens
    };
  }

  /* ---------- imagens das notas (puro, testável) ---------- */
  const IMG_EXT=/\.(png|jpe?g|gif|webp|svg)$/i;
  const IMG_MAX_BYTES=12*1024*1024;
  const IMG_MIME={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml'};
  function extrairReferenciasImagem(texto){
    const refs=[]; const t=String(texto||'');
    let m; const re1=/(?: )?\[imagem: ([^\]]+)\]/g;
    while((m=re1.exec(t))) refs.push(m[1].trim());
    const re2=/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;
    while((m=re2.exec(t))) refs.push(m[1].trim());
    const re3=/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    while((m=re3.exec(t))){ if(!/^https?:\/\//i.test(m[1])) refs.push(decodeURIComponent(m[1]).trim()); }
    return [...new Set(refs.filter(Boolean))];
  }
  // Resolve referência da nota para um arquivo do cofre sem misturar
  // mesmo nome em pastas diferentes: caminho exato > mesma pasta da
  // nota > nome único. Ambíguo devolve null e entra no relatório.
  function resolverImagem(ref, caminhos, pastaNota){
    const alvo=caminhoLimpo(ref).toLowerCase();
    const nome=alvo.split('/').pop();
    const lista=(caminhos||[]).map(caminhoLimpo);
    const exato=lista.filter(c=>c.toLowerCase()===alvo||c.toLowerCase().endsWith('/'+alvo));
    if(exato.length===1) return exato[0];
    if(exato.length>1){
      const mesma=exato.filter(c=>c.split('/').slice(0,-1).join('/').toLowerCase()===String(pastaNota||'').toLowerCase());
      return mesma.length===1?mesma[0]:null;
    }
    const porNome=lista.filter(c=>c.split('/').pop().toLowerCase()===nome);
    if(porNome.length===1) return porNome[0];
    const mesma=porNome.filter(c=>c.split('/').slice(0,-1).join('/').toLowerCase()===String(pastaNota||'').toLowerCase());
    return mesma.length===1?mesma[0]:null;
  }
  // arquivos: [{caminho,tamanho}] imagens; notas: [{id,titulo,conteudo,chave_importacao}]
  function planejarImagens(arquivos, notasLista, chavesExistentes){
    const existentes=chavesExistentes||new Set();
    const caminhos=tirarRaizComum((arquivos||[]).map(a=>a.caminho));
    const imagens=[]; const vistas=new Set(); let ignoradas=0, grandes=0;
    (arquivos||[]).forEach((a,i)=>{
      const rel=caminhos[i];
      if(!IMG_EXT.test(rel)||caminhoIgnorado(rel)){ ignoradas++; return; }
      if((a.tamanho||0)>IMG_MAX_BYTES){ grandes++; return; }
      const chave='obsidian-img:'+rel;
      if(vistas.has(chave)){ ignoradas++; return; }
      vistas.add(chave);
      imagens.push({caminho:rel,chave_importacao:chave,nome:rel.split('/').pop(),
        tamanho:a.tamanho||0,existente:existentes.has(chave),notas:[]});
    });
    const porCaminho=new Map(imagens.map(x=>[x.caminho,x]));
    let referencias=0, faltando=0, ambiguas=0; const faltam=[];
    (notasLista||[]).forEach(n=>{
      const pastaNota=String(n.chave_importacao||'').replace(/^obsidian:/,'').split('/').slice(0,-1).join('/');
      extrairReferenciasImagem(n.conteudo).forEach(ref=>{
        referencias++;
        const achou=resolverImagem(ref,[...porCaminho.keys()],pastaNota);
        if(!achou){
          const nome=ref.split('/').pop().toLowerCase();
          const candidatas=imagens.filter(x=>x.nome.toLowerCase()===nome).length;
          if(candidatas>1) ambiguas++; else { faltando++; if(faltam.length<8) faltam.push(ref); }
          return;
        }
        porCaminho.get(achou).notas.push({id:n.id,titulo:n.titulo,referencia:ref});
      });
    });
    return {imagens,referencias,faltando,ambiguas,faltam,ignoradas,grandes,
      novas:imagens.filter(x=>!x.existente).length,
      existentes:imagens.filter(x=>x.existente).length,
      usadas:imagens.filter(x=>x.notas.length).length,
      tamanhoTotal:imagens.reduce((s,x)=>s+x.tamanho,0)};
  }

  // Leitor de .zip sem biblioteca: diretório central + DecompressionStream.
  async function lerZip(arrayBuffer, incluirImagens){
    const bytes=new Uint8Array(arrayBuffer);
    const dv=new DataView(arrayBuffer);
    let eocd=-1;
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-66000);i--){
      if(dv.getUint32(i,true)===0x06054b50){ eocd=i; break; }
    }
    if(eocd<0) throw new Error('zip-invalido');
    const total=dv.getUint16(eocd+10,true);
    let pos=dv.getUint32(eocd+16,true);
    const dec=new TextDecoder('utf-8');
    const entradas=[];
    for(let n=0;n<total&&pos+46<=bytes.length;n++){
      if(dv.getUint32(pos,true)!==0x02014b50) break;
      const metodo=dv.getUint16(pos+10,true);
      const tamComp=dv.getUint32(pos+20,true);
      const tamNome=dv.getUint16(pos+28,true);
      const tamExtra=dv.getUint16(pos+30,true);
      const tamComent=dv.getUint16(pos+32,true);
      const offsetLocal=dv.getUint32(pos+42,true);
      const nome=dec.decode(bytes.subarray(pos+46,pos+46+tamNome));
      entradas.push({nome,metodo,tamComp,offsetLocal});
      pos+=46+tamNome+tamExtra+tamComent;
    }
    const arquivos=[]; let ignoradas=0;
    for(const e of entradas){
      const ehNota=/\.(md|markdown)$/i.test(e.nome), ehImg=incluirImagens&&IMG_EXT.test(e.nome);
      if(e.nome.endsWith('/')||(!ehNota&&!ehImg)||caminhoIgnorado(e.nome)){ ignoradas++; continue; }
      const p=e.offsetLocal;
      if(dv.getUint32(p,true)!==0x04034b50){ ignoradas++; continue; }
      const ini=p+30+dv.getUint16(p+26,true)+dv.getUint16(p+28,true);
      const dados=bytes.subarray(ini,ini+e.tamComp);
      let bytesArq;
      if(e.metodo===0) bytesArq=dados;
      else if(e.metodo===8){
        if(typeof DecompressionStream==='undefined') throw new Error('zip-sem-suporte');
        const stream=new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        bytesArq=new Uint8Array(await new Response(stream).arrayBuffer());
      } else { ignoradas++; continue; }
      if(ehImg) arquivos.push({caminho:e.nome,blob:new Blob([bytesArq]),tamanho:bytesArq.length});
      else arquivos.push({caminho:e.nome,texto:dec.decode(bytesArq)});
    }
    return {arquivos,ignoradas};
  }


  /* ---------- estado ---------- */
  let notas=[]; let carregandoNotas=true; let abertaId=null; let filtroAssunto='';
  let filtroNivel='todas'; // todas | publicas | minhas
  let limiteLista=300;
  const ehMaster=()=>typeof ehMestreGlobal==='function'&&ehMestreGlobal();
  const nivelDe=n=>n.publica?'publica':(n.compartilhada?'campanha':'privada');
  const NIVEL_LABEL={publica:'Pública da campanha — quem está nesta campanha pode ler',campanha:'Campanha — quem está nesta campanha pode ler',privada:'Só eu'};
  let campanhaCarregadaId=null;
  const campanhaAtualId=()=>(typeof obterCampanhaIdAtual==='function'?obterCampanhaIdAtual():null)||null;
  const campanhaAtualNome=()=>window.MAMUS_STATE?.campaign?.current?.nome||'esta campanha';
  const CAT_ORDEM=['🚀 Comece aqui','🎲 Sistema','🏰 Reinos e lugares','🧬 Raças e povos','🧤 Luvas e joias','📖 Bestiário','🗺️ Mapa'];
  let tela='lista'; // lista | nota | mapa
  let lendo=false;
  let uid=null;
  let salvarTimer=null, salvando=false, pendente=false;
  const pinsKey=()=> 'mamus_cofre_pins_'+(uid||'anon');
  const pins=()=>{ try{ return new Set(JSON.parse(localStorage.getItem(pinsKey())||'[]')); }catch(_){ return new Set(); } };
  const salvarPins=s=>{ try{ localStorage.setItem(pinsKey(),JSON.stringify([...s])); }catch(_){} };
  const notaAberta=()=>notas.find(n=>n.id===abertaId)||null;
  const resolver=titulo=>{ const k=norm(titulo); return notas.find(n=>norm(n.titulo)===k)||null; };
  const previa=n=>String(n.conteudo||'').replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g,'$1').replace(/[#>*`_-]/g,' ').replace(/\s+/g,' ').trim().slice(0,110);

  const MODELOS={
    branco:{rotulo:'Em branco',tipo:'ideia',titulo:'Nova nota',texto:''},
    npc:{rotulo:'NPC',tipo:'npc',titulo:'Novo NPC',texto:'Quem é:\n\nO que quer:\n\nSegredo:\n\nOnde encontrar: '},
    lugar:{rotulo:'Lugar',tipo:'lugar',titulo:'Novo lugar',texto:'O que é:\n\nQuem fica lá:\n\nPerigo ou mistério:\n'},
    item:{rotulo:'Item',tipo:'item',titulo:'Novo item',texto:'O que faz:\n\nQuem está com ele:\n\nDe onde veio:\n'},
    sessao:{rotulo:'Sessão',tipo:'sessao',titulo:'Nova sessão',texto:'O que aconteceu:\n\nDecisões do grupo:\n\nFicou pendente:\n'},
    ideia:{rotulo:'Ideia',tipo:'ideia',titulo:'Nova ideia',texto:'A ideia:\n\nQuando usar:\n'}
  };

  function montarUI(){
    const sec=document.getElementById('aba-notas');
    if(!sec||sec.dataset.cofre) return !!sec;
    sec.dataset.cofre='1';
    sec.innerHTML=`
 <div class="cabecalho-campanhas"><div><span class="eyebrow-galeria">Cofre da campanha</span><h2>Notas</h2><p class="subtexto-galeria" id="cofre-subtitulo">Notas desta campanha. Ligue uma nota na outra e ache tudo depois.</p></div></div>
 <button type="button" class="cofre-mapa-topo" id="cofre-ver-mapa" data-requer-campanha>Ver mapa das notas</button>
 <div id="cofre-tela-lista">
 <div class="cofre-niveis" role="group" aria-label="Quais notas mostrar">
 <button type="button" class="cofre-nivel-btn ativo" data-cofre-nivel="todas" data-requer-campanha>Todas</button>
 <button type="button" class="cofre-nivel-btn" data-cofre-nivel="publicas" data-requer-campanha>Públicas</button>
 <button type="button" class="cofre-nivel-btn" data-cofre-nivel="minhas" data-requer-campanha>Minhas</button>
 </div>
 <button type="button" class="cofre-nova-grande" id="cofre-nova" data-requer-campanha>+ Nova nota</button>
 <button type="button" class="btn-secundario cofre-importar-btn" id="cofre-importar-abrir" data-requer-campanha aria-expanded="false">Importar meu Obsidian</button>
 <button type="button" class="btn-secundario cofre-importar-btn" id="cofre-imagens-abrir" data-requer-campanha aria-expanded="false">Importar imagens das notas</button>
 <div id="cofre-importar" class="cofre-importar" style="display:none">
 <p id="cofre-importar-intro-notas"><strong>Trazer todas as notas do seu Obsidian pra cá.</strong>
          Escolha a pasta do seu cofre (a pasta que guarda suas notas) ou um arquivo .zip dele.
          Elas entram  só suas — ninguém mais vê.</p>
 <p id="cofre-importar-intro-imagens" style="display:none"><strong>Trazer as imagens das suas notas.</strong>
          Escolha a mesma pasta do cofre ou o .zip. Elas vão para a galeria da campanha, no álbum
 <strong>Imagens das notas</strong>, e aparecem dentro das notas. Imagem de nota privada continua só sua.</p>
 <div class="cofre-importar-escolhas">
 <button type="button" class="btn-ficha-principal cofre-acao-grande" id="cofre-importar-pasta"> Escolher a pasta do cofre</button>
 <button type="button" class="btn-secundario cofre-acao-grande" id="cofre-importar-zip"> Escolher arquivo .zip</button>
 </div>
 <input type="file" id="cofre-importar-input-pasta" webkitdirectory multiple hidden>
 <input type="file" id="cofre-importar-input-zip" accept=".zip,application/zip" hidden>
 <div id="cofre-importar-previa" aria-live="polite"></div>
 </div>
 <div class="cofre-modelos" data-requer-campanha aria-label="Começar com um modelo">
 <span>Ou comece com modelo:</span>
          ${Object.entries(MODELOS).filter(([k])=>k!=='branco').map(([k,m])=>`<button type="button" class="cofre-chip cofre-chip-grande" data-cofre-modelo="${k}">${m.rotulo}</button>`).join('')}
 </div>
 <input id="cofre-busca" class="cofre-busca-grande" data-requer-campanha placeholder="Procurar nota…" aria-label="Procurar nota">
 <div id="cofre-assuntos" class="cofre-tags"></div>
 <div id="cofre-lista" class="cofre-lista" aria-busy="true"><div class="skeleton-linhas" role="status" aria-label="Carregando notas"><span></span><span></span><span></span><span></span><span></span></div></div>
 </div>
 <div id="cofre-tela-nota" style="display:none">
 <div class="cofre-nota-topo">
 <button type="button" class="btn-secundario cofre-voltar" id="cofre-voltar">← Todas as notas</button>
 <span id="cofre-status" class="cofre-status" aria-live="polite"></span>
 </div>
 <div id="cofre-editor"></div>
 <div id="cofre-leitura" style="display:none"></div>
 </div>
 <div id="cofre-tela-mapa" style="display:none">
 <div class="cofre-nota-topo">
 <button type="button" class="btn-secundario cofre-voltar" id="cofre-mapa-voltar">← Voltar</button>
 <button type="button" class="btn-secundario cofre-voltar" id="cofre-voltar-mapa">Todas as notas</button>
 </div>
 <p class="cofre-mapa-explica"><strong>Toque num assunto para abrir. Toque numa nota para ler.</strong></p>
 <input id="cofre-mapa-busca" class="cofre-busca-grande" placeholder="Procurar nota no mapa…" aria-label="Procurar nota no mapa">
 <div id="cofre-mapa-resultados" class="cofre-mapa-resultados"></div>
 <div class="cofre-mapa-modos" role="group" aria-label="Como ver o mapa">
 <button type="button" class="cofre-nivel-btn" data-cofre-mapa-modo="assuntos">Ver só assuntos</button>
 <button type="button" class="cofre-nivel-btn" data-cofre-mapa-modo="tudo">Ver tudo</button>
 </div>
 <div id="cofre-mapa-legenda" class="cofre-mapa-legenda" aria-label="Assuntos do mapa"></div>
 <p class="texto-vazio" id="cofre-mapa-aviso" aria-live="polite"></p>
 <div class="cofre-grafo-controles">
 <button type="button" class="btn-secundario" data-cofre-zoom="-" aria-label="Diminuir mapa">−</button>
 <button type="button" class="btn-secundario" data-cofre-zoom="+" aria-label="Aumentar mapa">＋</button>
 <button type="button" class="btn-secundario" data-cofre-zoom="0">Centralizar</button>
 </div>
 <canvas id="cofre-grafo" height="580" aria-label="Mapa das notas"></canvas>
 <div id="cofre-mapa-selecionada" class="cofre-mapa-selecionada" style="display:none"></div>
 </div>
 <div id="cofre-ligar" class="cofre-ligar" style="display:none" role="dialog" aria-label="Ligar com outra nota">
 <div class="cofre-ligar-caixa">
 <h3> Ligar com outra nota</h3>
 <p class="texto-vazio">Escolha a nota. O link entra no seu texto onde o cursor estava.</p>
 <input id="cofre-ligar-busca" class="cofre-busca-grande" placeholder="Procurar pelo nome…" aria-label="Procurar nota para ligar">
 <div id="cofre-ligar-lista"></div>
 <button type="button" class="btn-secundario cofre-voltar" id="cofre-ligar-fechar">Cancelar</button>
 </div>
 </div>`;
    sec.querySelector('#cofre-nova').addEventListener('click',()=>criarNota(MODELOS.branco));
    // Um importador de cada vez: abrir um fecha o outro (intro, modo e
    // previa do outro somem); clicar de novo no mesmo fecha o painel.
    let modoImportacao=null;
    const abrirImportador=modo=>{
      const painel=document.getElementById('cofre-importar');
      const jaAberto=painel.style.display!=='none'&&modoImportacao===modo;
      if(jaAberto){
        painel.style.display='none'; modoImportacao=null;
      }else{
        if(modoImportacao&&modoImportacao!==modo) previaImportacao('');
        modoImportacao=modo; painel.style.display='';
        document.getElementById('cofre-importar-intro-notas').style.display=modo==='notas'?'':'none';
        document.getElementById('cofre-importar-intro-imagens').style.display=modo==='imagens'?'':'none';
        painel.scrollIntoView({block:'nearest'});
      }
      document.getElementById('cofre-importar-abrir').setAttribute('aria-expanded',String(modoImportacao==='notas'));
      document.getElementById('cofre-imagens-abrir').setAttribute('aria-expanded',String(modoImportacao==='imagens'));
    };
    sec.querySelector('#cofre-importar-abrir').addEventListener('click',()=>abrirImportador('notas'));
    sec.querySelector('#cofre-imagens-abrir').addEventListener('click',()=>abrirImportador('imagens'));
    sec.querySelector('#cofre-importar-pasta').addEventListener('click',()=>document.getElementById('cofre-importar-input-pasta').click());
    sec.querySelector('#cofre-importar-zip').addEventListener('click',()=>document.getElementById('cofre-importar-input-zip').click());
    sec.querySelector('#cofre-importar-input-pasta').addEventListener('change',ev=>{const f=ev.target.files; ev.target.value=''; modoImportacao==='imagens'?prepararImagens(f,'pasta'):prepararImportacao(f,'pasta');});
    sec.querySelector('#cofre-importar-input-zip').addEventListener('change',ev=>{const f=ev.target.files; ev.target.value=''; modoImportacao==='imagens'?prepararImagens(f,'zip'):prepararImportacao(f,'zip');});
    sec.querySelectorAll('[data-cofre-nivel]').forEach(b=>b.addEventListener('click',()=>filtrarNivel(b.dataset.cofreNivel)));
    sec.querySelectorAll('[data-cofre-modelo]').forEach(b=>b.addEventListener('click',()=>criarNota(MODELOS[b.dataset.cofreModelo])));
    sec.querySelector('#cofre-busca').addEventListener('input',()=>{ limiteLista=300; renderLista(); });
    sec.querySelector('#cofre-ver-mapa').addEventListener('click',()=>irMapa('assuntos'));
    sec.querySelector('#cofre-voltar').addEventListener('click',async()=>{ await salvarAberta(); mostrarTela('lista'); });
    sec.querySelector('#cofre-voltar-mapa').addEventListener('click',()=>mostrarTela('lista'));
    sec.querySelector('#cofre-mapa-voltar').addEventListener('click',voltarMapa);
    sec.querySelectorAll('[data-cofre-mapa-modo]').forEach(b=>b.addEventListener('click',()=>irMapa(b.dataset.cofreMapaModo)));
    sec.querySelector('#cofre-mapa-busca').addEventListener('input',renderBuscaMapa);
    sec.querySelectorAll('[data-cofre-zoom]').forEach(b=>b.addEventListener('click',()=>zoomGrafo(b.dataset.cofreZoom)));
    sec.querySelector('#cofre-ligar-fechar').addEventListener('click',fecharLigar);
    sec.querySelector('#cofre-ligar-busca').addEventListener('input',renderLigarLista);
    sec.querySelector('#cofre-ligar').addEventListener('click',ev=>{ if(ev.target.id==='cofre-ligar') fecharLigar(); });
    sec.addEventListener('click',ev=>{
      const abrir=ev.target.closest('[data-cofre-abrir]');
      const criar=ev.target.closest('[data-cofre-criar]');
      const assunto=ev.target.closest('[data-cofre-assunto]');
      const ligar=ev.target.closest('[data-cofre-ligar-com]');
      const exemplo=ev.target.closest('[data-cofre-exemplo]');
      const maisLista=ev.target.closest('[data-cofre-mais-lista]');
      const mapaAssunto=ev.target.closest('[data-cofre-mapa-assunto]');
      const mapaNota=ev.target.closest('[data-cofre-mapa-nota]');
      const mapaAbrir=ev.target.closest('[data-cofre-mapa-abrir]');
      const mapaLigadas=ev.target.closest('[data-cofre-mapa-ligadas]');
      const imgGal=ev.target.closest('[data-cofre-imagem-galeria]');
      const retry=ev.target.closest('[data-cofre-retry]');
      if(retry){ ev.preventDefault(); carregar(); return; }
      if(imgGal){ ev.preventDefault(); abrirImagemNaGaleria(imgGal.dataset.cofreImagemGaleria); return; }
      if(mapaAbrir){ ev.preventDefault(); abrirNota(mapaAbrir.dataset.cofreMapaAbrir); return; }
      if(mapaLigadas){ ev.preventDefault(); irMapa('nota',null,mapaLigadas.dataset.cofreMapaLigadas); return; }
      if(mapaNota){ ev.preventDefault(); irMapa('nota',null,mapaNota.dataset.cofreMapaNota); return; }
      if(mapaAssunto){ ev.preventDefault(); irMapa('assunto',mapaAssunto.dataset.cofreMapaAssunto); return; }
      if(maisLista){ ev.preventDefault(); limiteLista+=300; renderLista(); }
      else if(ligar){ ev.preventDefault(); inserirLink(ligar.dataset.cofreLigarCom); }
      else if(exemplo){ ev.preventDefault(); criarExemplo(); }
      else if(abrir){ ev.preventDefault(); abrirNota(abrir.dataset.cofreAbrir); }
      else if(criar){ ev.preventDefault(); criarNota({titulo:criar.dataset.cofreCriar,tipo:'ideia',texto:''}); }
      else if(assunto){ ev.preventDefault(); filtrarAssunto(assunto.dataset.cofreAssunto); }
    });
    return true;
  }

  function mostrarTela(t){
    tela=t;
    document.getElementById('cofre-tela-lista').style.display=t==='lista'?'':'none';
    document.getElementById('cofre-tela-nota').style.display=t==='nota'?'':'none';
    document.getElementById('cofre-tela-mapa').style.display=t==='mapa'?'':'none';
    if(t==='lista'){ renderAssuntos(); renderLista(); }
    if(t==='mapa') desenharGrafo();
    document.getElementById('aba-notas')?.scrollIntoView({block:'start'});
  }

  // Rede/auth travada nunca pode virar skeleton eterno: toda espera
  // tem teto, falha vira erro honesto com "Tentar de novo" e uma
  // retentativa automática curta cobre soluço de conexão do player.
  const comTimeout=(promessa,ms,rotulo)=>Promise.race([
    Promise.resolve(promessa),
    new Promise((_,rej)=>setTimeout(()=>rej(new Error(rotulo||'tempo esgotado')),ms))
  ]);
  function erroCarregar(lista,msg){
    carregandoNotas=false;
    if(!lista) return;
    lista.removeAttribute&&lista.removeAttribute('aria-busy');
    lista.innerHTML=`<div class="cofre-vazio"><p><strong>${msg}</strong></p><p>Confira a conexão e tente de novo. Suas notas não foram apagadas.</p><button type="button" class="btn-ficha-principal" data-cofre-retry="1">Tentar de novo</button></div>`;
  }

  async function carregar(tentativa){
    tentativa=tentativa||0;
    carregandoNotas=true;
    if(!montarUI()){carregandoNotas=false;return;}
    renderLista();
    const c=sb(); const lista=document.getElementById('cofre-lista');
    if(!c){ erroCarregar(lista,'Sem conexão com o banco.'); return; }
    let campanhaId=null;
    try{
      // Sessão local primeiro; ida à rede travada segurava o
      // skeleton pra sempre.
      if(typeof c.auth.getSession==='function'){
        const {data:sess}=await comTimeout(c.auth.getSession(),8000,'sessão demorou demais');
        uid=sess?.session?.user?.id||null;
      }else{
        const {data:u}=await comTimeout(c.auth.getUser(),8000,'sessão demorou demais');
        uid=u?.user?.id||null;
      }
      campanhaId=uid?campanhaAtualId():null;
    }catch(e){
      if(tentativa<1){ await new Promise(r=>setTimeout(r,1500)); return carregar(tentativa+1); }
      erroCarregar(lista,'Não foi possível confirmar seu login.'); return;
    }
    const subtitulo=document.getElementById('cofre-subtitulo');
    if(subtitulo) subtitulo.textContent=campanhaId
      ? `Notas de ${campanhaAtualNome()} — só desta campanha. Ligue uma nota na outra e ache tudo depois.`
      : 'Escolha uma campanha para ver as notas dela. Cada campanha tem o seu cofre.';
    if(campanhaCarregadaId!==campanhaId){
      campanhaCarregadaId=campanhaId;
      notas=[]; abertaId=null; filtroAssunto=''; limiteLista=300;
      mapaAssunto=''; mapaNotaId=null; mapaSelecionada=null; grafo.assinatura='';
      imagensNotaCache.clear(); galeriaCache=[]; galeriaBusca=''; galeriaPasta='Todas';
      const busca=document.getElementById('cofre-busca'); if(busca) busca.value='';
      const buscaMapa=document.getElementById('cofre-mapa-busca'); if(buscaMapa) buscaMapa.value='';
      mostrarTela('lista');
    }
    if(!uid||!campanhaId){
      notas=[]; atualizarContagens(); renderAssuntos();
      carregandoNotas=false; lista.removeAttribute('aria-busy'); lista.innerHTML='<div class="cofre-vazio"><p><strong>Escolha uma campanha primeiro.</strong></p><p>As notas são de cada campanha: as de uma não aparecem na outra.</p></div>';
      return;
    }
    // Só notas da campanha ativa, paginando sem teto, numa consulta só:
    // públicas dela, minhas nela e compartilhadas dela (OR), sem baixar
    // a mesma nota duas vezes. Colunas nomeadas: nada de select('*').
    const buscarTudo=async(montar)=>{
      const todas=[]; const passo=1000;
      for(let de=0;;de+=passo){
        const r=await comTimeout(montar().range(de,de+passo-1),20000,'notas demoraram demais');
        if(r.error) return {data:todas,error:r.error};
        todas.push(...(r.data||[]));
        if(!r.data||r.data.length<passo) return {data:todas,error:null};
      }
    };
    let resultado;
    try{
      resultado = await buscarTudo(()=>c.from('notas_pessoais')
        .select('id,titulo,conteudo,tipo,categoria,publica,compartilhada,dono_id,campanha_id,chave_publica,atualizado_em')
        .eq('campanha_id',campanhaId)
        .or(`publica.eq.true,dono_id.eq.${uid},compartilhada.eq.true`)
        .order('atualizado_em',{ascending:false}).order('id',{ascending:true}));
    }catch(e){
      resultado={data:[],error:e};
    }
    if(campanhaCarregadaId!==campanhaId) return; // trocou no meio
    if(resultado.error&&!(resultado.data||[]).length){
      if(tentativa<1){ await new Promise(r=>setTimeout(r,1500)); return carregar(tentativa+1); }
      // Com notas já na tela, mantém a lista em vez de apagar tudo.
      if(notas.length){ carregandoNotas=false; renderLista(); return; }
      erroCarregar(lista,'Não foi possível carregar as notas.');
      return;
    }
    carregandoNotas=false;
    const porId=new Map();
    (resultado.data||[])
      .filter(n=>n.campanha_id===campanhaId)
      .forEach(n=>porId.set(n.id,n));
    notas=[...porId.values()];
    if(abertaId && !notaAberta()) abertaId=null;
    renderAssuntos(); renderLista();
    if(tela==='nota') renderEditor();
    if(tela==='mapa') desenharGrafo();
  }

  function filtrarNivel(nivel){
    filtroNivel=nivel;
    filtroAssunto='';
    limiteLista=300;
    if(nivel==='todas'){ const b=document.getElementById('cofre-busca'); if(b) b.value=''; }
    document.querySelectorAll('[data-cofre-nivel]').forEach(b=>b.classList.toggle('ativo',b.dataset.cofreNivel===nivel));
    renderAssuntos(); renderLista();
  }
  function atualizarContagens(){
    const q={
      todas:notas.length,
      publicas:notas.filter(n=>n.publica).length,
      minhas:uid?notas.filter(n=>n.dono_id===uid).length:0
    };
    const rotulo={todas:'Todas',publicas:'Públicas',minhas:'Minhas'};
    document.querySelectorAll('[data-cofre-nivel]').forEach(b=>{
      const n=b.dataset.cofreNivel;
      if(rotulo[n]) b.textContent=`${rotulo[n]} (${q[n]})`;
    });
  }
  function filtrarAssunto(a){
    filtroAssunto=(filtroAssunto===a)?'':a;
    renderAssuntos(); renderLista();
  }
  const tagsCache=new Map();
  function tagsDe(n){
    const chave=n.id+'|'+(n.atualizado_em||'')+'|'+String(n.conteudo||'').length;
    if(!tagsCache.has(chave)) tagsCache.set(chave,extrairTags(n.conteudo));
    return tagsCache.get(chave);
  }
  function renderAssuntos(){
    const el=document.getElementById('cofre-assuntos'); if(!el) return;
    const todas=new Map();
    notas.forEach(n=>tagsDe(n).forEach(t=>todas.set(t,(todas.get(t)||0)+1)));
    if(!todas.size){ el.innerHTML=''; return; }
    el.innerHTML='<span class="cofre-assuntos-rotulo">Assuntos:</span>'+[...todas.entries()].sort((a,b)=>b[1]-a[1]).slice(0,24)
      .map(([t,q])=>`<button type="button" class="cofre-chip cofre-chip-grande${filtroAssunto===t?' ativo':''}" data-cofre-assunto="${esc(t)}">${esc(t)} <small>${q}</small></button>`).join('');
  }
  function renderLista(){
    const el=document.getElementById('cofre-lista'); if(!el) return;
    if(carregandoNotas && !notas.length){ el.setAttribute&&el.setAttribute('aria-busy','true'); el.innerHTML='<div class="skeleton-linhas" role="status" aria-label="Carregando notas"><span></span><span></span><span></span><span></span><span></span></div>'; return; }
    el.removeAttribute&&el.removeAttribute('aria-busy');
    const busca=norm(document.getElementById('cofre-busca')?.value||'');
    const fixadas=pins();
    if(!notas.length && !busca && filtroNivel!=='publicas'){
      el.innerHTML=`<div class="cofre-vazio">
 <p><strong>Suas notas ficam aqui.</strong> É fácil:</p>
 <ol>
 <li>Clique em <strong>+ Nova nota</strong> e escreva.</li>
 <li>Dentro da nota, clique em <strong> Ligar com outra nota</strong> para conectar.</li>
 <li>Depois ache tudo na <strong>busca</strong> ou no <strong>mapa das notas</strong>.</li>
 </ol>
 <button type="button" class="btn-ficha-principal cofre-exemplo-btn" data-cofre-exemplo="1"> Criar um exemplo pra ver como fica</button>
 </div>`;
      return;
    }
    let lista=notas.filter(n=>{
      if(filtroNivel==='publicas' && !n.publica) return false;
      if(filtroNivel==='minhas' && n.dono_id!==uid) return false;
      if(filtroAssunto && !tagsDe(n).includes(filtroAssunto)) return false;
      if(!busca) return true;
      const b=busca.replace(/^#/,'');
      return norm(n.titulo).includes(b)||norm(n.conteudo).includes(b)||tagsDe(n).some(t=>t.includes(b));
    });
    atualizarContagens();
    const ordemCat=n=>{ const i=CAT_ORDEM.indexOf(n.categoria||''); return i<0?99:i; };
    // Em Todas, as MINHAS vêm primeiro (as públicas não enterram as suas):
    // minhas não-públicas, depois compartilhadas da campanha, depois públicas.
    const grupoDe=n=>n.publica?2:(n.dono_id===uid?0:1);
    lista.sort((a,b)=>(fixadas.has(b.id)-fixadas.has(a.id))
      ||(grupoDe(a)-grupoDe(b))
      ||(ordemCat(a)-ordemCat(b))
      ||(a.publica&&b.publica?String(a.titulo).localeCompare(String(b.titulo),'pt-BR')
        :String(b.atualizado_em).localeCompare(String(a.atualizado_em))));
    if(!lista.length){
      el.innerHTML='<div class="cofre-vazio"><p><strong>Nada com esse nome.</strong></p><p>Limpe a busca para ver todas as notas desta campanha ou crie uma nota nova.</p><button type="button" class="btn-secundario" data-cofre-limpar-busca="1">Limpar busca</button></div>';
      el.querySelector('[data-cofre-limpar-busca]')?.addEventListener('click',()=>{
        const b=document.getElementById('cofre-busca'); if(b) b.value='';
        filtroAssunto=''; renderAssuntos(); renderLista();
      });
      return;
    }
    const cabecalho={0:'Minhas notas',1:'Compartilhadas da campanha',2:'Públicas desta campanha'};
    let grupoAtual=-1;
    // Cofre inteiro na tela de uma vez pesa no celular: mostra em
    // blocos, contagem e busca continuam valendo para todas.
    const totalLista=lista.length;
    const visiveis=lista.slice(0,limiteLista);
    el.innerHTML=visiveis.map(n=>{
      const g=grupoDe(n);
      const cab=(filtroNivel==='todas'&&!busca&&g!==grupoAtual)
        ?`<h3 class="cofre-grupo-titulo">${cabecalho[g]} (${lista.filter(x=>grupoDe(x)===g).length})</h3>`:'';
      grupoAtual=g;
      return cab+`
 <button type="button" class="cofre-item" data-cofre-abrir="${esc(n.id)}">
 <strong>${fixadas.has(n.id)?' ':''}${esc(n.titulo)}</strong>
 <small>${n.publica?'Pública'+(n.categoria?' · '+esc(n.categoria):'')+' · ':n.dono_id!==uid?'Campanha · ':n.compartilhada?'Campanha · ':'Só eu · '}${esc(previa(n)||'Sem texto ainda')}</small>
 </button>`;
    }).join('')
    +(totalLista>visiveis.length
      ?`<button type="button" class="btn-secundario cofre-mais-lista" data-cofre-mais-lista="1">Mostrar mais notas (${visiveis.length} de ${totalLista} na tela — ou ache na busca)</button>`
      :'');
  }

  function renderEditor(){
    const el=document.getElementById('cofre-editor'); if(!el) return;
    const n=notaAberta();
    if(!n){ mostrarTela('lista'); return; }
    const minha=n.dono_id===uid;
    const fixada=pins().has(n.id);
    lendo=false;
    document.getElementById('cofre-leitura').style.display='none';
    el.style.display='';
    el.innerHTML=`
 <input id="cofre-titulo" maxlength="120" value="${esc(n.titulo)}" placeholder="Nome da nota" ${minha?'':'disabled'} aria-label="Nome da nota">
      ${minha?`<div class="cofre-acoes">
 <button type="button" class="btn-ficha-principal cofre-acao-grande" id="cofre-ligar-btn"> Ligar com outra nota</button>
 <button type="button" class="btn-secundario cofre-acao-grande" id="cofre-ler-btn"> Ver como fica</button>
 </div>`:''}
 <div class="cofre-texto-box">
 <textarea id="cofre-conteudo" rows="12" maxlength="20000" ${minha?'':'disabled'}
          placeholder="Escreva aqui do seu jeito. Não precisa formatar nada.">${esc(n.conteudo)}</textarea>
 <div id="cofre-autocomplete" class="cofre-autocomplete" style="display:none"></div>
 </div>
      ${minha?`<fieldset class="cofre-visibilidade">
 <legend>Quem pode ler esta nota?</legend>
 <label><input type="radio" name="cofre-nivel" value="privada" ${nivelDe(n)==='privada'?'checked':''}>
 <span><strong> Só eu</strong><br><small>Ninguém mais vê.</small></span></label>
 <label><input type="radio" name="cofre-nivel" value="campanha" ${nivelDe(n)==='campanha'?'checked':''}>
 <span><strong> Campanha</strong><br><small>Quem está na campanha ativa pode ler. Só você edita.</small></span></label>
        ${ehMaster()?`<label><input type="radio" name="cofre-nivel" value="publica" ${nivelDe(n)==='publica'?'checked':''}>
 <span><strong> Pública desta campanha</strong><br><small>Quem está nesta campanha, agora ou depois, pode ler. Outra campanha não vê. Só você edita.</small></span></label>`:''}
 </fieldset>`
      :`<p class="texto-vazio">${n.publica?'Nota pública desta campanha. Só quem criou edita.':'Nota da campanha. Você pode ler, só quem criou edita.'}</p>`}
 <details class="cofre-mais">
 <summary>Mais opções</summary>
 <div class="cofre-meta">
 <label>O que é:
 <select id="cofre-tipo" ${minha?'':'disabled'} aria-label="O que é esta nota">
              ${TIPO_ORDEM.map(t=>`<option value="${t}"${n.tipo===t?' selected':''}>${TIPO_LABEL[t]}</option>`).join('')}
 </select>
 </label>
 <button type="button" class="btn-secundario" id="cofre-pin">${fixada?'Tirar do topo':'Deixar no topo'}</button>
          ${minha?'<button type="button" class="btn-secundario cofre-apagar" id="cofre-apagar"> Apagar nota</button>':''}
 </div>
 <p class="texto-vazio">Dica: escreva <strong>#assunto</strong> no texto para agrupar notas do mesmo assunto.</p>
 </details>
 <div id="cofre-citam"></div>`;
    const status=document.getElementById('cofre-status');
    status.textContent=minha?'Salvo sozinho, pode escrever':'';
    if(minha){
      const agendar=()=>{ status.textContent='Escrevendo…'; clearTimeout(salvarTimer); salvarTimer=setTimeout(salvarAberta,1000); };
      el.querySelector('#cofre-titulo').addEventListener('input',agendar);
      const ta=el.querySelector('#cofre-conteudo');
      ta.addEventListener('input',()=>{ agendar(); autocomplete(ta); });
      ta.addEventListener('blur',()=>setTimeout(esconderAutocomplete,180));
      el.querySelector('#cofre-tipo').addEventListener('change',salvarAberta);
      el.querySelectorAll('input[name="cofre-nivel"]').forEach(r=>r.addEventListener('change',salvarAberta));
      el.querySelector('#cofre-apagar').addEventListener('click',apagarAberta);
      el.querySelector('#cofre-ligar-btn').addEventListener('click',abrirLigar);
      el.querySelector('#cofre-ler-btn').addEventListener('click',async()=>{
        await salvarAberta(); lendo=true;
        el.style.display='none';
        const leitura=document.getElementById('cofre-leitura');
        leitura.style.display=''; renderLeitura();
      });
    }
    el.querySelector('#cofre-pin').addEventListener('click',()=>{
      const s=pins(); s.has(n.id)?s.delete(n.id):s.add(n.id); salvarPins(s); renderEditor();
    });
    renderCitam();
  }
  function renderCitam(){
    const el=document.getElementById('cofre-citam'); const n=notaAberta();
    if(!el||!n) return;
    const backs=backlinksDe(notas,n);
    if(!backs.length){ el.innerHTML=''; return; }
    el.innerHTML=`<div class="cofre-backlinks"><h4> Notas que citam esta</h4>${
      backs.map(b=>`<button type="button" class="cofre-chip cofre-chip-grande" data-cofre-abrir="${esc(b.id)}">${esc(b.titulo)}</button>`).join(' ')}</div>`;
  }
  function renderLeitura(){
    const el=document.getElementById('cofre-leitura'); const n=notaAberta();
    if(!el||!n) return;
    const minha=n.dono_id===uid;
    el.innerHTML=`<article class="cofre-leitura-card">
 <p class="cofre-nivel-rotulo">${esc(NIVEL_LABEL[nivelDe(n)])}${n.categoria?' · '+esc(n.categoria):''}</p>
 <h3>${esc(n.titulo)}</h3><div id="cofre-leitura-corpo">${renderMarkdown(n.conteudo,resolver)}</div>
      ${minha?'<button type="button" class="btn-ficha-principal cofre-acao-grande" id="cofre-voltar-editar"> Voltar a escrever</button>':''}</article>
 <div id="cofre-citam-leitura"></div>`;
    el.querySelector('#cofre-voltar-editar')?.addEventListener('click',renderEditor);
    carregarImagensNota(n.id).then(imgs=>{
      const corpo=el.querySelector('#cofre-leitura-corpo'); if(!corpo||notaAberta()?.id!==n.id) return;
      imgs.forEach(img=>{
        if(!img.url) return;
        const fig=`<figure class="cofre-nota-imagem"><button type="button" data-cofre-imagem-galeria="${esc(img.id)}" title="Abrir na galeria"><img src="${esc(img.url)}" alt="${esc(img.nome)}" loading="lazy"></button><figcaption>${esc(img.nome)}</figcaption></figure>`;
        let trocou=false;
        corpo.querySelectorAll('p,li').forEach(bloco=>{
          if(trocou) return;
          const alvo='🖼️ [imagem: '+img.referencia+']';
          if(bloco.textContent.includes(alvo)){ bloco.innerHTML=bloco.innerHTML.replace(esc(alvo),fig); trocou=true; }
        });
        if(!trocou) corpo.insertAdjacentHTML('beforeend',fig);
      });
    });
    const backs=backlinksDe(notas,n);
    const citam=el.querySelector('#cofre-citam-leitura');
    if(citam&&backs.length) citam.innerHTML=`<div class="cofre-backlinks"><h4> Notas que citam esta</h4>${
      backs.map(b=>`<button type="button" class="cofre-chip cofre-chip-grande" data-cofre-abrir="${esc(b.id)}">${esc(b.titulo)}</button>`).join(' ')}</div>`;
  }

  /* ligar notas sem decorar sintaxe */
  let cursorSalvo=null;
  function abrirLigar(){
    const ta=document.getElementById('cofre-conteudo');
    cursorSalvo=ta?ta.selectionStart:null;
    document.getElementById('cofre-ligar').style.display='';
    document.getElementById('cofre-ligar-busca').value='';
    renderLigarLista();
    document.getElementById('cofre-ligar-busca').focus();
  }
  function fecharLigar(){ document.getElementById('cofre-ligar').style.display='none'; }
  function renderLigarLista(){
    const el=document.getElementById('cofre-ligar-lista'); if(!el) return;
    const busca=norm(document.getElementById('cofre-ligar-busca')?.value||'');
    const outras=notas.filter(n=>n.id!==abertaId && (!busca||norm(n.titulo).includes(busca)));
    el.innerHTML=(outras.length
      ? outras.map(n=>`<button type="button" class="cofre-item" data-cofre-ligar-com="${esc(n.titulo)}"><strong>${esc(n.titulo)}</strong><small>${esc(previa(n)||'Sem texto ainda')}</small></button>`).join('')
      : '<p class="texto-vazio">Nenhuma nota com esse nome ainda.</p>')
      + (busca?`<button type="button" class="cofre-item" data-cofre-ligar-com="${esc(document.getElementById('cofre-ligar-busca').value.trim())}"><strong>＋ Criar e ligar: ${esc(document.getElementById('cofre-ligar-busca').value.trim())}</strong><small>A nota nova nasce quando você tocar no link</small></button>`:'');
  }
  function inserirLink(titulo){
    const ta=document.getElementById('cofre-conteudo'); if(!ta||!titulo) return;
    const pos=cursorSalvo==null?ta.value.length:cursorSalvo;
    const link=`[[${titulo}]]`;
    ta.value=ta.value.slice(0,pos)+link+ta.value.slice(pos);
    fecharLigar();
    ta.focus();
    ta.setSelectionRange(pos+link.length,pos+link.length);
    ta.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function autocomplete(ta){
    const box=document.getElementById('cofre-autocomplete'); if(!box) return;
    const antes=ta.value.slice(0,ta.selectionStart);
    const m=antes.match(/\[\[([^\[\]\n]{0,60})$/);
    if(!m){ esconderAutocomplete(); return; }
    const busca=norm(m[1]);
    const opcoes=notas.filter(n=>n.id!==abertaId && (!busca||norm(n.titulo).includes(busca))).slice(0,6);
    if(!opcoes.length){ esconderAutocomplete(); return; }
    box.innerHTML=opcoes.map(n=>`<button type="button" data-cofre-auto="${esc(n.titulo)}"> ${esc(n.titulo)}</button>`).join('');
    box.style.display='';
    box.querySelectorAll('[data-cofre-auto]').forEach(b=>b.addEventListener('click',()=>{
      const pos=ta.selectionStart;
      const inicio=pos-m[0].length;
      const link=`[[${b.dataset.cofreAuto}]]`;
      ta.value=ta.value.slice(0,inicio)+link+ta.value.slice(pos);
      esconderAutocomplete(); ta.focus();
      ta.setSelectionRange(inicio+link.length,inicio+link.length);
      ta.dispatchEvent(new Event('input',{bubbles:true}));
    }));
  }
  function esconderAutocomplete(){
    const box=document.getElementById('cofre-autocomplete');
    if(box) box.style.display='none';
  }

  async function salvarAberta(){
    const c=sb(), n=notaAberta();
    if(!c||!n||n.dono_id!==uid) return;
    if(salvando){ pendente=true; return; }
    const tituloEl=document.getElementById('cofre-titulo');
    if(!tituloEl) return;
    const titulo=tituloEl.value.trim();
    const conteudo=document.getElementById('cofre-conteudo')?.value ?? n.conteudo;
    const tipo=document.getElementById('cofre-tipo')?.value || n.tipo;
    const nivel=document.querySelector('input[name="cofre-nivel"]:checked')?.value||nivelDe(n);
    const comp=nivel==='campanha';
    const publica=nivel==='publica'&&ehMaster();
    const status=document.getElementById('cofre-status');
    if(!titulo){ status.textContent='Dê um nome para a nota.'; return; }
    if(titulo===n.titulo&&conteudo===n.conteudo&&tipo===n.tipo&&comp===!!n.compartilhada&&publica===!!n.publica){
      status.textContent='Salvo'; return;
    }
    const campanhaId=n.campanha_id||campanhaAtualId();
    if(!campanhaId){ status.textContent='Escolha uma campanha primeiro.'; return; }
    salvando=true; status.textContent='Salvando…';
    const {error}=await c.from('notas_pessoais')
      .update({titulo,conteudo,tipo,compartilhada:comp,publica,campanha_id:campanhaId,atualizado_em:new Date().toISOString()})
      .eq('id',n.id).eq('dono_id',uid).eq('campanha_id',campanhaId);
    salvando=false;
    if(error){ status.textContent='Não salvou. Confira a internet e escreva de novo.'; return; }
    Object.assign(n,{titulo,conteudo,tipo,compartilhada:comp,publica,campanha_id:campanhaId,atualizado_em:new Date().toISOString()});
    status.textContent='Salvo '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
    renderCitam();
    if(pendente){ pendente=false; salvarAberta(); }
  }
  async function criarNota(modelo){
    const c=sb(); if(!c||!uid){ await carregar(); if(!uid){ alert('Faça login e escolha uma campanha para criar sua nota.'); return; } }
    const nome=(modelo?.titulo||'Nova nota').trim();
    if(modelo?.criarSeNaoExistir!==false && modelo?.texto==='' && resolver(nome) && nome!=='Nova nota'){
      abrirNota(resolver(nome).id); return;
    }
    const campanhaId=campanhaAtualId();
    if(!campanhaId){ alert('Escolha uma campanha primeiro: a nota nasce na campanha ativa.'); return; }
    const {data,error}=await c.from('notas_pessoais')
      .insert({dono_id:uid,campanha_id:campanhaId,titulo:nome.slice(0,120),conteudo:modelo?.texto||'',tipo:modelo?.tipo||'ideia'})
      .select('*').single();
    if(error){ alert('Não foi possível criar a nota. Confira a internet e tente de novo.'); return; }
    notas.unshift(data); abertaId=data.id;
    mostrarTela('nota'); renderEditor();
    const titulo=document.getElementById('cofre-titulo');
    titulo?.focus(); titulo?.select();
  }
  async function criarExemplo(){
    const c=sb(); if(!c||!uid){ await carregar(); if(!uid) return; }
    const campanhaId=campanhaAtualId();
    if(!campanhaId){ alert('Escolha uma campanha primeiro: a nota nasce na campanha ativa.'); return; }
    const {data,error}=await c.from('notas_pessoais').insert([
      {dono_id:uid,campanha_id:campanhaId,titulo:'Exemplo: Taverna do Javali',conteudo:'O que é: taverna barulhenta perto do porto.\n\nQuem fica lá: [[Exemplo: Mira, a taverneira]]\n\n#exemplo',tipo:'lugar'},
      {dono_id:uid,campanha_id:campanhaId,titulo:'Exemplo: Mira, a taverneira',conteudo:'Quem é: dona da [[Exemplo: Taverna do Javali]].\n\nSegredo: sabe quem roubou o sino da igreja.\n\n#exemplo',tipo:'npc'}
    ]).select('*');
    if(error){ alert('Não foi possível criar o exemplo. Confira a internet e tente de novo.'); return; }
    notas=[...(data||[]),...notas];
    abertaId=data?.[0]?.id||null;
    mostrarTela('nota'); renderEditor();
  }
  async function abrirNota(id){
    const alvo=notas.find(n=>n.id===id);
    if(!alvo) return;
    if(tela==='nota'&&abertaId&&abertaId!==id) await salvarAberta();
    abertaId=id;
    mostrarTela('nota');
    if(alvo.dono_id===uid){ renderEditor(); return; }
    // Membro lê nota pública/compartilhada desta campanha; não edita.
    lendo=true;
    document.getElementById('cofre-editor').style.display='none';
    document.getElementById('cofre-leitura').style.display='';
    document.getElementById('cofre-status').textContent='';
    renderLeitura();
  }
  async function apagarAberta(){
    const c=sb(), n=notaAberta(); if(!c||!n||n.dono_id!==uid) return;
    if(!confirm(`Apagar a nota “${n.titulo}” para sempre?`)) return;
    const {error}=await c.from('notas_pessoais').delete().eq('id',n.id).eq('dono_id',uid);
    if(error){ alert('Não foi possível apagar. Confira a internet e tente de novo.'); return; }
    notas=notas.filter(x=>x.id!==n.id);
    abertaId=null;
    mostrarTela('lista');
  }

  // Erro real em linguagem simples, sem vazar dado: código + causa provável.
  function descreverErroImportacao(error){
    const codigo=String(error?.code||error?.status||'').trim();
    const msg=String(error?.message||error||'');
    if(codigo==='42501'||/row-level security|permission denied/i.test(msg))
      return {codigo:codigo||'42501',mensagem:'o banco recusou por permissão: você precisa ser membro aceito desta campanha para importar notas nela. Peça para o mestre aceitar seu pedido de entrada e tente de novo.'};
    if(codigo==='42P10'||/on conflict|unique.*index|no unique/i.test(msg))
      return {codigo:codigo||'42P10',mensagem:'o banco ainda não tem o índice de importação sem duplicar. Avise o mestre do site para aplicar o SQL do importador.'};
    if(codigo==='PGRST204'||/column.*does not exist|schema cache/i.test(msg))
      return {codigo:codigo||'PGRST204',mensagem:'o banco está sem uma coluna que o importador usa. Avise o mestre do site para aplicar o SQL do importador.'};
    if(codigo==='23514'||/check constraint/i.test(msg))
      return {codigo:codigo||'23514',mensagem:'alguma nota passou do limite do banco (título ou tamanho do texto).'};
    if(codigo==='23505'||/duplicate key/i.test(msg))
      return {codigo:codigo||'23505',mensagem:'nota duplicada no banco.'};
    if(/failed to fetch|network|timeout|abort/i.test(msg))
      return {codigo:codigo||'rede',mensagem:'falha de conexão com o banco. Confira a internet e continue — não duplica.'};
    return {codigo:codigo||'desconhecido',mensagem:msg.slice(0,180)||'erro sem detalhe do banco.'};
  }

  /* ---------- importar Obsidian: prévia, lotes, progresso ---------- */
  let importacaoPendente=null; // {prontas, restantes}
  function previaImportacao(html){
    const el=document.getElementById('cofre-importar-previa');
    if(el) el.innerHTML=html;
  }
  async function prepararImportacao(fileList, origem){
    const arquivosEscolhidos=[...(fileList||[])];
    if(!arquivosEscolhidos.length) return;
    if(!uid){ await carregar(); }
    if(!uid){ previaImportacao('<p class="texto-vazio"> Faça login primeiro: as notas importadas ficam  só suas, na sua conta.</p>'); return; }
    const campanhaId=campanhaAtualId();
    if(!campanhaId){ previaImportacao('<p class="texto-vazio"> Escolha uma campanha primeiro: as notas importadas entram só nela.</p>'); return; }
    previaImportacao('<p class="texto-vazio">Lendo suas notas…</p>');
    try{
      let arquivos=[], ignoradasLeitura=0, recebidos=arquivosEscolhidos.length;
      if(origem==='zip'){
        const lido=await lerZip(await arquivosEscolhidos[0].arrayBuffer());
        arquivos=lido.arquivos; ignoradasLeitura=lido.ignoradas;
        recebidos=arquivos.length+ignoradasLeitura;
      } else {
        const mds=arquivosEscolhidos.filter(f=>/\.(md|markdown)$/i.test(f.name));
        ignoradasLeitura=arquivosEscolhidos.length-mds.length;
        for(const f of mds){
          arquivos.push({caminho:f.webkitRelativePath||f.name, texto:await f.text()});
        }
      }
      const chaves=new Set(notas.filter(n=>n.dono_id===uid&&n.chave_importacao).map(n=>n.chave_importacao));
      const plano=planejarImportacao(arquivos,chaves);
      plano.ignoradas+=ignoradasLeitura;
      if(!plano.prontas.length){
        previaImportacao(`<p class="texto-vazio"> Recebi ${recebidos} arquivo(s) e não achei nenhuma nota (.md) aí. Confira se escolheu a pasta do cofre certa — a que tem as pastas das notas dentro, não uma subpasta.</p>`);
        return;
      }
      // Pré-checagem de membro: sem vínculo aceito o banco recusa tudo (RLS).
      const c=sb();
      if(c&&!ehMaster()){
        try{
          const [mem,camp]=await Promise.all([
            c.from('campanha_membros').select('user_id').eq('campanha_id',campanhaId).eq('user_id',uid).limit(1),
            c.from('campanhas').select('mestre_id').eq('id',campanhaId).limit(1)
          ]);
          const ehMembro=!!mem.data?.length, ehDono=camp.data?.[0]?.mestre_id===uid;
          if(!mem.error&&!camp.error&&!ehMembro&&!ehDono){
            previaImportacao(`<p>Encontrei <strong>${plano.prontas.length} notas</strong>, mas você ainda <strong>não é membro aceito</strong> desta campanha, então o banco recusaria a importação. Peça para o mestre aceitar seu pedido de entrada e importe de novo.</p>`);
            return;
          }
        }catch(_){ /* pré-checagem falhou: segue e o erro real aparece na gravação */ }
      }
      importacaoPendente={prontas:plano.prontas, restantes:plano.prontas, campanhaId};
      previaImportacao(`
 <p>Recebi ${recebidos} arquivo(s) e encontrei <strong>${plano.prontas.length} notas</strong>:
 <strong>${plano.novas} novas</strong>${plano.atualizar?`, <strong>${plano.atualizar} já estavam aqui</strong> (vão ser atualizadas, sem duplicar)`:''}${plano.ignoradas?`, ${plano.ignoradas} ignorados (${plano.detalhe.config} de configuração .obsidian, ${plano.detalhe.naoNota+ignoradasLeitura} que não são nota .md${plano.detalhe.duplicadas?`, ${plano.detalhe.duplicadas} duplicados`:''})`:''}.</p>
        ${plano.prontas.length<10?'<p class="texto-vazio">Poucas notas? Confira se escolheu a pasta-raiz do cofre (a que guarda todas as pastas), não uma subpasta.</p>':''}
        ${plano.imagens?`<p class="texto-vazio"> ${plano.imagens} imagens embutidas viram referência no texto por enquanto — a imagem em si não sobe nesta etapa.</p>`:''}
 <p class="texto-vazio">Entram  só suas. Nota sua que já está no site e não está no cofre não é apagada.</p>
 <button type="button" class="btn-ficha-principal cofre-nova-grande" id="cofre-importar-confirmar"> Importar ${plano.prontas.length} notas</button>`);
      document.getElementById('cofre-importar-confirmar')?.addEventListener('click',executarImportacao);
    }catch(e){
      previaImportacao(e&&e.message==='zip-sem-suporte'
        ? '<p class="texto-vazio"> Este navegador não abre .zip aqui. Use o botão da pasta, ou tente no Chrome/Firefox atual.</p>'
        : '<p class="texto-vazio"> Não consegui ler isso. Confira se é a pasta do cofre ou um .zip dele e tente de novo.</p>');
    }
  }
  async function executarImportacao(){
    const c=sb(); if(!c||!uid||!importacaoPendente) return;
    const total=importacaoPendente.prontas.length;
    const botao=document.getElementById('cofre-importar-confirmar');
    if(botao) botao.disabled=true;
    const linha=n=>({
      dono_id:uid,
      campanha_id:importacaoPendente.campanhaId,
      chave_importacao:n.chave_importacao,
      titulo:n.titulo,
      conteudo:n.conteudo,
      tipo:n.tipo,
      categoria:n.categoria,
      atualizado_em:new Date().toISOString()
    });
    const gravar=async notasLote=>{
      // timeout de 30s por chamada: rede travada não congela a importação
      const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
      const timer=ctrl?setTimeout(()=>ctrl.abort(),30000):null;
      try{
        let q=c.from('notas_pessoais').upsert(notasLote.map(linha),{onConflict:'dono_id,campanha_id,chave_importacao'});
        if(ctrl&&q.abortSignal) q=q.abortSignal(ctrl.signal);
        return await q;
      }catch(e){ return {error:e}; }
      finally{ if(timer) clearTimeout(timer); }
    };
    const falhas=[]; let feitas=0;
    const pendentes=[...importacaoPendente.restantes];
    const jaSalvas=total-pendentes.length;
    const LOTE=20;
    for(let i=0;i<pendentes.length;i+=LOTE){
      const lote=pendentes.slice(i,i+LOTE);
      let {error}=await gravar(lote);
      if(error&&/failed to fetch|network|timeout|abort/i.test(String(error.message||error))){
        await new Promise(r=>setTimeout(r,1500));
        ({error}=await gravar(lote)); // uma retentativa em soluço de rede
      }
      if(!error){ feitas+=lote.length; }
      else{
        // Lote falhou: tenta nota a nota para uma nota ruim não travar todas
        // e para o erro real aparecer com nome e código.
        for(const n of lote){
          const r=await gravar([n]);
          if(r.error) falhas.push({nota:n,erro:descreverErroImportacao(r.error)});
          else feitas++;
        }
      }
      const processadas=Math.min(i+LOTE,pendentes.length);
      previaImportacao(`
 <p>Importando… <strong>${processadas} de ${pendentes.length}</strong> notas${falhas.length?` · ${falhas.length} com erro`:''}.</p>
 <div class="cofre-progresso" role="progressbar" aria-valuemin="0" aria-valuemax="${pendentes.length}" aria-valuenow="${processadas}">
 <div style="width:${Math.round(processadas/pendentes.length*100)}%"></div>
 </div>`);
      await new Promise(r=>setTimeout(r,0));
    }
    await carregar();
    if(falhas.length){
      importacaoPendente.restantes=falhas.map(f=>f.nota);
      const exemplos=falhas.slice(0,5).map(f=>`<li>“${esc(f.nota.titulo)}” — ${esc(f.erro.mensagem)} (código ${esc(f.erro.codigo)})</li>`).join('');
      previaImportacao(`
 <p><strong>${jaSalvas+feitas} de ${total}</strong> notas entraram e estão salvas. <strong>${falhas.length} falharam</strong>:</p>
 <ul>${exemplos}</ul>
 ${falhas.length>5?`<p class="texto-vazio">…e mais ${falhas.length-5} com o mesmo tipo de erro.</p>`:''}
 <button type="button" class="btn-ficha-principal cofre-nova-grande" id="cofre-importar-confirmar">▶ Tentar de novo as ${falhas.length} que faltam</button>`);
      document.getElementById('cofre-importar-confirmar')?.addEventListener('click',executarImportacao);
      return;
    }
    importacaoPendente=null;
    filtrarNivel('minhas');
    previaImportacao(`<p> Pronto! <strong>${total} notas</strong> do seu Obsidian estão aqui,  só suas.
      Ache qualquer uma na busca acima. Reimportar depois só atualiza, não duplica.</p>`);
  }

  /* ---------- importar imagens das notas -> galeria da campanha ---------- */
  let imagensPendentes=null;
  const fmtMB=b=>b>=1048576?(b/1048576).toFixed(1).replace('.',',')+'MB':Math.max(1,Math.round(b/1024))+'KB';
  async function hashBlob(blob){
    try{
      const buf=await blob.arrayBuffer();
      const dig=await crypto.subtle.digest('SHA-256',buf);
      return [...new Uint8Array(dig)].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,32);
    }catch(_){ return 'semhash'+blob.size+'-'+Date.now().toString(36); }
  }
  async function svgSeguro(blob){
    const texto=await blob.text();
    if(/<script|on\w+\s*=|javascript:/i.test(texto)) return null;
    return new Blob([texto],{type:'image/svg+xml'});
  }
  async function prepararImagens(fileList, origem){
    const escolhidos=[...(fileList||[])]; if(!escolhidos.length) return;
    if(!uid) await carregar();
    if(!uid){ previaImportacao('<p class="texto-vazio"> Faça login primeiro: imagem de nota privada fica só sua.</p>'); return; }
    const campanhaId=campanhaAtualId();
    if(!campanhaId){ previaImportacao('<p class="texto-vazio"> Selecione a campanha primeiro: as imagens entram na galeria dela.</p>'); return; }
    previaImportacao('<p class="texto-vazio">Lendo as imagens do cofre…</p>');
    try{
      let arquivos=[];
      if(origem==='zip'){
        const lido=await lerZip(await escolhidos[0].arrayBuffer(),true);
        arquivos=lido.arquivos.filter(a=>a.blob);
      } else {
        arquivos=escolhidos.filter(f=>IMG_EXT.test(f.name))
          .map(f=>({caminho:f.webkitRelativePath||f.name,blob:f,tamanho:f.size}));
      }
      const c=sb();
      const {data:existentes,error}=await c.from('galeria_imagens')
        .select('id,chave_importacao,storage_path,bucket,nome')
        .eq('dono_id',uid).eq('campanha_id',campanhaId).not('chave_importacao','is',null);
      if(error) throw error;
      const chaves=new Set((existentes||[]).map(x=>x.chave_importacao));
      const plano=planejarImagens(arquivos,notas.filter(n=>n.dono_id===uid),chaves);
      const blobPorCaminho=new Map();
      const caminhos=tirarRaizComum(arquivos.map(a=>a.caminho));
      arquivos.forEach((a,i)=>blobPorCaminho.set(caminhos[i],a.blob));
      plano.imagens.forEach(img=>{ img.blob=blobPorCaminho.get(img.caminho); });
      imagensPendentes={plano,restantes:plano.imagens,campanhaId,existentes:new Map((existentes||[]).map(x=>[x.chave_importacao,x])),feitas:0,falhas:[]};
      if(!plano.imagens.length){ previaImportacao('<p class="texto-vazio"> Não achei imagem aí. Confira se escolheu a pasta do cofre certa.</p>'); return; }
      previaImportacao(`
 <p>Encontrei <strong>${plano.imagens.length} imagens</strong> (${fmtMB(plano.tamanhoTotal)}):
 <strong>${plano.novas} novas</strong>${plano.existentes?`, <strong>${plano.existentes} já estavam aqui</strong> (não duplica)`:''}.
 <strong>${plano.usadas}</strong> são usadas em notas suas.</p>
        ${plano.faltando?`<p class="texto-vazio"> ${plano.faltando} imagem(ns) citadas nas notas não estão no cofre: ${esc(plano.faltam.join(', '))}</p>`:''}
        ${plano.ambiguas?`<p class="texto-vazio"> ${plano.ambiguas} referência(s) com mesmo nome em pastas diferentes ficaram de fora para não misturar.</p>`:''}
        ${plano.grandes?`<p class="texto-vazio"> ${plano.grandes} imagem(ns) acima de 12 MB ficam de fora.</p>`:''}
 <p class="texto-vazio">Vão para a galeria da campanha, álbum <strong>Imagens das notas</strong>. Quem vê segue a nota: privada só você, campanha os membros, pública quem está nesta campanha.</p>
 <button type="button" class="btn-ficha-principal cofre-nova-grande" id="cofre-imagens-confirmar"> Importar ${plano.imagens.length} imagens</button>`);
      document.getElementById('cofre-imagens-confirmar')?.addEventListener('click',executarImagens);
    }catch(e){
      previaImportacao('<p class="texto-vazio"> Não consegui ler as imagens. Confira a pasta/.zip e se o banco das imagens já foi ativado, e tente de novo.</p>');
    }
  }
  async function executarImagens(){
    const c=sb(); if(!c||!uid||!imagensPendentes) return;
    const {plano,campanhaId}=imagensPendentes;
    const total=plano.imagens.length;
    const botao=document.getElementById('cofre-imagens-confirmar'); if(botao) botao.disabled=true;
    const LOTE=8;
    while(imagensPendentes.restantes.length){
      const lote=imagensPendentes.restantes.slice(0,LOTE);
      for(const img of lote){
        try{
          let row=imagensPendentes.existentes.get(img.chave_importacao);
          if(!row){
            let blob=img.blob; if(!blob) throw new Error('sem arquivo');
            const ext=(img.nome.split('.').pop()||'png').toLowerCase();
            if(ext==='svg'){ blob=await svgSeguro(blob); if(!blob) throw new Error('svg inseguro'); }
            const hash=await hashBlob(blob);
            const storagePath=`${uid}/${campanhaId}/${hash}.${ext==='jpeg'?'jpg':ext}`;
            const up=await c.storage.from('notas-imagens').upload(storagePath,blob,
              {cacheControl:'3600',upsert:true,contentType:IMG_MIME[ext]||blob.type||'image/png'});
            if(up.error) throw up.error;
            const ins=await c.from('galeria_imagens').insert({
              campanha_id:campanhaId,nome:img.nome,pasta:'Imagens das notas',publico:false,
              url:'',storage_path:storagePath,bucket:'notas-imagens',criado_por:uid,dono_id:uid,
              chave_importacao:img.chave_importacao,hash,tamanho_bytes:img.tamanho,mime:IMG_MIME[ext]||blob.type
            }).select('id,chave_importacao,storage_path,bucket,nome').single();
            if(ins.error) throw ins.error;
            row=ins.data; imagensPendentes.existentes.set(img.chave_importacao,row);
          }
          if(img.notas.length){
            const links=img.notas.map(n=>({imagem_id:row.id,nota_id:n.id,referencia:n.referencia}));
            const lk=await c.from('galeria_nota_links').upsert(links,{onConflict:'imagem_id,nota_id'});
            if(lk.error) throw lk.error;
          }
        }catch(e){ imagensPendentes.falhas.push(img.nome+': '+(e.message||'erro')); }
        imagensPendentes.feitas++;
      }
      imagensPendentes.restantes=imagensPendentes.restantes.slice(LOTE);
      previaImportacao(`<p>Importando imagens… <strong>${imagensPendentes.feitas} de ${total}</strong>.</p>
 <div class="cofre-progresso" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${imagensPendentes.feitas}">
 <div style="width:${Math.round(imagensPendentes.feitas/total*100)}%"></div></div>`);
      await new Promise(r=>setTimeout(r,0));
    }
    const falhas=imagensPendentes.falhas; imagensPendentes=null;
    imagensNotaCache.clear();
    previaImportacao(`<p> Pronto! <strong>${total-falhas.length} de ${total} imagens</strong> na galeria da campanha, álbum <strong>Imagens das notas</strong>, aparecendo dentro das notas.</p>
      ${falhas.length?`<p class="texto-vazio"> ${falhas.length} não entraram: ${esc(falhas.slice(0,6).join(' · '))}. Importar de novo continua sem duplicar.</p>`:''}
      ${plano.faltando?`<p class="texto-vazio">${plano.faltando} imagem(ns) citadas não estavam no cofre.</p>`:''}`);
    if(tela==='nota') renderLeitura();
  }
  let imagensNotaCache=new Map();
  async function carregarImagensNota(notaId){
    if(imagensNotaCache.has(notaId)) return imagensNotaCache.get(notaId);
    const c=sb(); if(!c) return [];
    const {data,error}=await c.from('galeria_nota_links')
      .select('referencia,galeria_imagens(id,nome,storage_path,bucket,pasta)')
      .eq('nota_id',notaId);
    if(error||!data){ imagensNotaCache.set(notaId,[]); return []; }
    const out=[];
    for(const l of data){
      const g=l.galeria_imagens; if(!g) continue;
      let url='';
      if(g.bucket==='notas-imagens'&&g.storage_path){
        const s=await c.storage.from('notas-imagens').createSignedUrl(g.storage_path,3600);
        url=s.data?.signedUrl||'';
      }
      out.push({id:g.id,nome:g.nome,referencia:l.referencia,url});
    }
    imagensNotaCache.set(notaId,out);
    return out;
  }

  /* ---------- mapa das notas: simples primeiro ----------
     Abre só com os assuntos (bolinhas grandes nomeadas). Tocar num
     assunto abre as notas dele; buscar uma nota mostra ela e as
     ligadas. "Ver tudo" é o grafo grande, para quem quiser. */
  let grafo={nos:[],arestas:[],pos:new Map(),escala:1,ox:0,oy:0,assinatura:'',hoverId:null,ajustado:false};
  let mapaModo='assuntos'; // assuntos | assunto | nota | tudo
  let mapaAssunto=''; let mapaNotaId=null; let mapaSelecionada=null;
  const MAPA_MAX_NOS=300;
  const MAPA_MAX_ASSUNTO=48;
  const MAPA_MAX_VIZINHAS=24;
  const CORES_ASSUNTO=['var(--ds-accent)','#c21f32','#3fa7d6','#59c135','#b678e8','#e8873a','#3ad6c2','#e85d9e','#8bc34a','#f2e14c','#7a9e43','#d66a3a'];
  const corDoAssunto=chave=>{
    const grupos=agruparAssuntos(notas);
    const i=grupos.findIndex(g=>g.chave===chave);
    return CORES_ASSUNTO[(i<0?0:i)%CORES_ASSUNTO.length];
  };
  function grausDe(lista){
    const {arestas}=montarGrafo(lista);
    const grau=new Map(lista.map(n=>[n.id,0]));
    arestas.forEach(a=>{ grau.set(a.de,(grau.get(a.de)||0)+1); grau.set(a.para,(grau.get(a.para)||0)+1); });
    return {grau,arestas};
  }
  function notasDoMapa(){
    if(notas.length<=MAPA_MAX_NOS) return notas;
    const {grau}=grausDe(notas);
    return [...notas].sort((a,b)=>(grau.get(b.id)||0)-(grau.get(a.id)||0)).slice(0,MAPA_MAX_NOS);
  }
  function gradePosicoes(quantidade,espacoX,espacoY){
    const colunas=Math.max(1,Math.ceil(Math.sqrt(quantidade*1.4)));
    return Array.from({length:quantidade},(_,i)=>({
      x:(i%colunas-(colunas-1)/2)*espacoX,
      y:(Math.floor(i/colunas)-Math.ceil(quantidade/colunas)/2+0.5)*espacoY
    }));
  }
  function construirMapa(){
    const assinatura=[mapaModo,mapaAssunto,mapaNotaId,notas.length,
      notas.reduce((s,n)=>s+String(n.conteudo||'').length,0)].join('|');
    if(assinatura===grafo.assinatura&&grafo.nos.length) return;
    let nos=[],arestas=[],pos=new Map(),aviso='';
    const porId=new Map(notas.map(n=>[n.id,n]));
    if(mapaModo==='assuntos'){
      const grupos=agruparAssuntos(notas).slice(0,14);
      const posicoes=gradePosicoes(grupos.length,230,170);
      nos=grupos.map((g,i)=>({id:'assunto:'+g.chave,tipoNo:'assunto',chave:g.chave,
        titulo:g.nome,sub:g.notas.length+(g.notas.length===1?' nota':' notas'),
        cor:CORES_ASSUNTO[i%CORES_ASSUNTO.length],raio:44}));
      grupos.forEach((g,i)=>pos.set('assunto:'+g.chave,{...posicoes[i],grau:g.notas.length}));
      // linha entre assuntos que têm notas ligadas entre si
      const assuntoPorNota=new Map(notas.map(n=>[n.id,assuntoDaNota(n).chave]));
      const vistas=new Set();
      montarGrafo(notas).arestas.forEach(a=>{
        const de=assuntoPorNota.get(a.de), para=assuntoPorNota.get(a.para);
        if(!de||!para||de===para) return;
        const chave=[de,para].sort().join('>');
        if(vistas.has(chave)||!pos.has('assunto:'+de)||!pos.has('assunto:'+para)) return;
        vistas.add(chave); arestas.push({de:'assunto:'+de,para:'assunto:'+para});
      });
      aviso=notas.length?`Você tem ${notas.length} notas em ${grupos.length} assuntos. Toque num assunto para ver as notas dele.`:'';
    } else if(mapaModo==='assunto'){
      const grupo=agruparAssuntos(notas).find(g=>g.chave===mapaAssunto);
      const todas=grupo?grupo.notas:[];
      const {grau}=grausDe(notas);
      const mostradas=[...todas].sort((a,b)=>(grau.get(b.id)||0)-(grau.get(a.id)||0)).slice(0,MAPA_MAX_ASSUNTO);
      const ids=new Set(mostradas.map(n=>n.id));
      const posicoes=gradePosicoes(mostradas.length,190,130);
      nos=mostradas.map(n=>({id:n.id,tipoNo:'nota',notaId:n.id,titulo:n.titulo,
        sub:n.publica?'Pública':'',cor:corDoAssunto(mapaAssunto),raio:26}));
      mostradas.forEach((n,i)=>pos.set(n.id,{...posicoes[i],grau:grau.get(n.id)||0}));
      arestas=montarGrafo(mostradas).arestas.filter(a=>ids.has(a.de)&&ids.has(a.para));
      aviso=grupo
        ? (todas.length>mostradas.length
          ? `${grupo.nome}: mostrando as ${mostradas.length} notas mais ligadas, de ${todas.length}. Ache o resto na busca do mapa, aqui em cima.`
          : `${grupo.nome}: ${todas.length} nota(s). Toque numa nota para escolher, depois em Abrir nota.`)
        : 'Assunto não encontrado. Volte para os assuntos.';
    } else if(mapaModo==='nota'){
      const centro=porId.get(mapaNotaId);
      if(centro){
        const {grau}=grausDe(notas);
        const vizinhas=vizinhasDe(notas,centro.id)
          .sort((a,b)=>(grau.get(b.id)||0)-(grau.get(a.id)||0)).slice(0,MAPA_MAX_VIZINHAS);
        nos=[{id:centro.id,tipoNo:'nota',notaId:centro.id,titulo:centro.titulo,
          sub:'nota escolhida',cor:'#c21f32',raio:40},
          ...vizinhas.map(n=>({id:n.id,tipoNo:'nota',notaId:n.id,titulo:n.titulo,
            sub:n.publica?'Pública':'',cor:corDoAssunto(assuntoDaNota(n).chave),raio:26}))];
        pos.set(centro.id,{x:0,y:0,grau:grau.get(centro.id)||0});
        vizinhas.forEach((n,i)=>{
          const ang=(i/Math.max(1,vizinhas.length))*Math.PI*2-Math.PI/2;
          const raio=vizinhas.length>12?300:240;
          pos.set(n.id,{x:Math.cos(ang)*raio,y:Math.sin(ang)*raio*0.78,grau:grau.get(n.id)||0});
        });
        arestas=vizinhas.map(n=>({de:centro.id,para:n.id}));
        aviso=vizinhas.length
          ? `“${centro.titulo}” no meio, com ${vizinhas.length} nota(s) ligada(s) em volta. Toque numa para escolher.`
          : `“${centro.titulo}” ainda não está ligada a nenhuma nota.`;
      } else aviso='Nota não encontrada. Procure outra na busca do mapa.';
    } else { // tudo: grafo grande, só para quem pedir
      const lista=notasDoMapa();
      const {grau,arestas:ligacoes}=grausDe(lista);
      const ordenadas=[...lista].sort((a,b)=>(grau.get(b.id)||0)-(grau.get(a.id)||0));
      nos=ordenadas.map(n=>({id:n.id,tipoNo:'nota',notaId:n.id,titulo:n.titulo,sub:'',
        cor:corDoAssunto(assuntoDaNota(n).chave),raio:12}));
      ordenadas.forEach((n,i)=>{
        const ang=i*2.399963, raio=i===0?0:34*Math.sqrt(i);
        pos.set(n.id,{x:Math.cos(ang)*raio,y:Math.sin(ang)*raio,grau:grau.get(n.id)||0});
      });
      arestas=ligacoes;
      aviso=notas.length>MAPA_MAX_NOS
        ? `Ver tudo: as ${MAPA_MAX_NOS} notas mais ligadas, de ${notas.length}. Para entender fácil, volte em “Ver só assuntos”.`
        : 'Ver tudo: todas as notas ligadas. Para entender fácil, volte em “Ver só assuntos”.';
    }
    grafo={...grafo,nos,arestas,pos,assinatura,ajustado:false,aviso,hoverId:null};
  }
  function irMapa(modo,assunto,notaId){
    mapaModo=modo;
    if(assunto!=null) mapaAssunto=assunto;
    if(notaId!=null){ mapaNotaId=notaId; mapaSelecionada=notaId; }
    if(modo==='assuntos'){ mapaSelecionada=null; }
    grafo.assinatura='';
    const busca=document.getElementById('cofre-mapa-busca'); if(busca) busca.value='';
    const res=document.getElementById('cofre-mapa-resultados'); if(res) res.innerHTML='';
    mostrarTela('mapa');
  }
  function voltarMapa(){
    if(mapaModo==='nota'&&mapaAssunto) irMapa('assunto',mapaAssunto);
    else if(mapaModo!=='assuntos') irMapa('assuntos');
    else mostrarTela('lista');
  }
  function renderBuscaMapa(){
    const caixa=document.getElementById('cofre-mapa-resultados'); if(!caixa) return;
    const termo=norm(document.getElementById('cofre-mapa-busca')?.value||'');
    if(termo.length<2){ caixa.innerHTML=''; return; }
    const achadas=notas.filter(n=>norm(n.titulo).includes(termo)).slice(0,8);
    caixa.innerHTML=achadas.length
      ? achadas.map(n=>`<button type="button" class="cofre-mapa-resultado" data-cofre-mapa-nota="${esc(n.id)}">
 <span class="cofre-cor-ponto" style="background:${corDoAssunto(assuntoDaNota(n).chave)}"></span>
 <strong>${esc(n.titulo)}</strong><small>${esc(assuntoDaNota(n).nome)}${n.publica?' ·  Pública':''}</small>
 </button>`).join('')
      : '<p class="texto-vazio">Nenhuma nota com esse nome.</p>';
  }
  function renderLegendaMapa(){
    const el=document.getElementById('cofre-mapa-legenda'); if(!el) return;
    el.innerHTML=agruparAssuntos(notas).slice(0,14).map((g,i)=>
      `<button type="button" class="cofre-chip cofre-chip-grande${mapaModo==='assunto'&&mapaAssunto===g.chave?' ativo':''}" data-cofre-mapa-assunto="${esc(g.chave)}">
 <span class="cofre-cor-ponto" style="background:${CORES_ASSUNTO[i%CORES_ASSUNTO.length]}"></span>${esc(g.nome)} <small>${g.notas.length}</small>
 </button>`).join('');
    document.querySelectorAll('[data-cofre-mapa-modo]').forEach(b=>
      b.classList.toggle('ativo',b.dataset.cofreMapaModo===mapaModo||(b.dataset.cofreMapaModo==='assuntos'&&mapaModo==='assunto')));
  }
  function renderSelecionadaMapa(){
    const el=document.getElementById('cofre-mapa-selecionada'); if(!el) return;
    const n=notas.find(x=>x.id===mapaSelecionada);
    if(!n||mapaModo==='assuntos'){ el.style.display='none'; el.innerHTML=''; return; }
    el.style.display='';
    el.innerHTML=`<strong>${esc(n.titulo)}</strong>
 <small>${esc(assuntoDaNota(n).nome)}${n.publica?' ·  Pública — todo mundo lê':''}</small>
 <div class="cofre-acoes">
 <button type="button" class="btn-ficha-principal cofre-acao-grande" data-cofre-mapa-abrir="${esc(n.id)}"> Abrir nota</button>
 <button type="button" class="btn-secundario cofre-acao-grande" data-cofre-mapa-ligadas="${esc(n.id)}"> Ver notas ligadas</button>
 </div>`;
  }
  function alturaMapa(largura){ return largura<640?460:580; }
  function ajustarGrafo(largura,altura){
    if(!grafo.pos.size) return;
    let minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9;
    grafo.nos.forEach(n=>{ const p=grafo.pos.get(n.id); if(!p) return;
      minX=Math.min(minX,p.x-n.raio);maxX=Math.max(maxX,p.x+n.raio);
      minY=Math.min(minY,p.y-n.raio-24);maxY=Math.max(maxY,p.y+n.raio+30); });
    const margem=24;
    grafo.escala=Math.max(0.08,Math.min(1.4,Math.min((largura-margem*2)/Math.max(1,maxX-minX),(altura-margem*2)/Math.max(1,maxY-minY))));
    grafo.ox=-(minX+maxX)/2*grafo.escala;
    grafo.oy=-(minY+maxY)/2*grafo.escala;
    grafo.ajustado=true;
  }
  function quebrarNome(ctx,texto,larguraMax){
    const palavras=String(texto||'').split(/\s+/); const linhas=[]; let atual='';
    for(const palavra of palavras){
      const teste=atual?atual+' '+palavra:palavra;
      if(ctx.measureText(teste).width<=larguraMax||!atual) atual=teste;
      else { linhas.push(atual); atual=palavra; }
      if(linhas.length===2) break;
    }
    if(atual&&linhas.length<3) linhas.push(atual);
    return linhas.slice(0,3).map((l,i,arr)=>{
      if(i===arr.length-1&&palavras.join(' ').length>arr.join(' ').length+1) return l.replace(/…?$/,'…');
      return l;
    });
  }
  function desenharGrafo(){
    const cv=document.getElementById('cofre-grafo'); if(!cv) return;
    construirMapa(); renderLegendaMapa(); renderSelecionadaMapa();
    const aviso=document.getElementById('cofre-mapa-aviso');
    if(aviso) aviso.textContent=grafo.aviso||'';
    const largura=cv.parentElement.clientWidth||360;
    const altura=alturaMapa(largura);
    if(!grafo.ajustado) ajustarGrafo(largura,altura);
    const dpr=Math.min(2,window.devicePixelRatio||1);
    cv.width=largura*dpr; cv.height=altura*dpr; cv.style.width=largura+'px'; cv.style.height=altura+'px';
    const ctx=cv.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0);
    const estilo=getComputedStyle(document.documentElement);
    const corTexto=estilo.getPropertyValue('--cam-text').trim()||'#eadfd0';
    const corBorda=estilo.getPropertyValue('--cam-border').trim()||'#5b252b';
    ctx.clearRect(0,0,largura,altura);
    const cx=largura/2+grafo.ox, cy=altura/2+grafo.oy, e=grafo.escala;
    if(!grafo.nos.length){
      ctx.fillStyle=corTexto; ctx.font='15px sans-serif'; ctx.textAlign='center';
      ctx.fillText('Nenhuma nota ainda. Volte e clique em ＋ Nova nota.',cx,cy);
      return;
    }
    const foco=grafo.hoverId||mapaSelecionada;
    const vizinhos=new Set();
    if(foco) grafo.arestas.forEach(a=>{
      if(a.de===foco) vizinhos.add(a.para);
      if(a.para===foco) vizinhos.add(a.de);
    });
    ctx.lineWidth=mapaModo==='tudo'?1:2;
    for(const a of grafo.arestas){
      const p=grafo.pos.get(a.de), q=grafo.pos.get(a.para); if(!p||!q) continue;
      const destaque=foco&&(a.de===foco||a.para===foco);
      ctx.strokeStyle=destaque?'var(--ds-accent)':corBorda;
      ctx.globalAlpha=foco&&mapaModo==='tudo'?(destaque?0.95:0.12):(destaque?0.95:0.45);
      ctx.beginPath(); ctx.moveTo(cx+p.x*e,cy+p.y*e); ctx.lineTo(cx+q.x*e,cy+q.y*e); ctx.stroke();
    }
    ctx.globalAlpha=1;
    const hubs=new Set([...grafo.nos].sort((a,b)=>(grafo.pos.get(b.id)?.grau||0)-(grafo.pos.get(a.id)?.grau||0)).slice(0,18).map(n=>n.id));
    ctx.textAlign='center';
    for(const n of grafo.nos){
      const p=grafo.pos.get(n.id); if(!p) continue;
      const x=cx+p.x*e, y=cy+p.y*e;
      const r=Math.max(mapaModo==='tudo'?3:16,n.raio*Math.min(1.15,Math.max(0.55,e)));
      if(x<-90||x>largura+90||y<-90||y>altura+90){ p._sx=x;p._sy=y;p._r=0; continue; }
      const apagado=foco&&mapaModo==='tudo'&&n.id!==foco&&!vizinhos.has(n.id);
      ctx.globalAlpha=apagado?0.3:1;
      ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
      ctx.fillStyle=n.cor||'var(--ds-accent)'; ctx.fill();
      ctx.strokeStyle=n.id===foco?'#ffffff':corBorda;
      ctx.lineWidth=n.id===foco?3:1.2; ctx.stroke();
      // nome legível em tudo que está na tela; no "ver tudo", só hubs/foco
      const mostrarNome=mapaModo!=='tudo'||hubs.has(n.id)||n.id===foco||vizinhos.has(n.id)||e>=1;
      if(mostrarNome){
        const fonte=n.tipoNo==='assunto'?15:13;
        ctx.font='bold '+fonte+'px sans-serif';
        const linhas=quebrarNome(ctx,n.titulo,Math.max(90,r*3.4));
        const alturaTexto=linhas.length*(fonte+2)+(n.sub?15:0);
        const larguraTexto=Math.max(...linhas.map(l=>ctx.measureText(l).width),n.sub?ctx.measureText(n.sub).width:0);
        ctx.fillStyle='rgba(0,0,0,0.68)';
        ctx.fillRect(x-larguraTexto/2-6,y+r+4,larguraTexto+12,alturaTexto+8);
        ctx.fillStyle=corTexto;
        linhas.forEach((linha,i)=>ctx.fillText(linha,x,y+r+4+fonte+i*(fonte+2)));
        if(n.sub){ ctx.font='12px sans-serif'; ctx.fillText(n.sub,x,y+r+4+fonte+linhas.length*(fonte+2)+2); }
      }
      ctx.globalAlpha=1;
      p._sx=x; p._sy=y; p._r=Math.max(22,r+6);
    }
    if(!cv.dataset.ligado){
      cv.dataset.ligado='1';
      let arrastando=null, moveu=false;
      const ponto=ev=>{ const r=cv.getBoundingClientRect(); const t=ev.touches?ev.touches[0]:ev; return {x:t.clientX-r.left,y:t.clientY-r.top}; };
      const noEm=p=>{
        let melhor=null,menor=1e9;
        for(const n of grafo.nos){
          const q=grafo.pos.get(n.id); if(!q||!q._r) continue;
          const d=Math.hypot(p.x-q._sx,p.y-q._sy);
          if(d<=q._r&&d<menor){menor=d;melhor=n;}
        }
        return melhor;
      };
      cv.addEventListener('pointerdown',ev=>{ arrastando={...ponto(ev),ox:grafo.ox,oy:grafo.oy}; moveu=false; cv.setPointerCapture(ev.pointerId); });
      cv.addEventListener('pointermove',ev=>{
        const p=ponto(ev);
        if(arrastando){
          if(Math.hypot(p.x-arrastando.x,p.y-arrastando.y)>5) moveu=true;
          grafo.ox=arrastando.ox+(p.x-arrastando.x); grafo.oy=arrastando.oy+(p.y-arrastando.y);
          desenharGrafo(); return;
        }
        const n=noEm(p), id=n?n.id:null;
        if(id!==grafo.hoverId){ grafo.hoverId=id; cv.style.cursor=id?'pointer':'grab'; desenharGrafo(); }
      });
      cv.addEventListener('pointerleave',()=>{ if(grafo.hoverId){grafo.hoverId=null;desenharGrafo();} });
      cv.addEventListener('pointerup',ev=>{
        const p=ponto(ev); arrastando=null;
        if(moveu) return;
        const n=noEm(p); if(!n) return;
        if(n.tipoNo==='assunto') irMapa('assunto',n.chave);
        else { mapaSelecionada=n.notaId; desenharGrafo(); }
      });
      cv.addEventListener('wheel',ev=>{
        ev.preventDefault();
        const p=ponto(ev), larguraAtual=cv.parentElement.clientWidth||360, alturaAtual=alturaMapa(larguraAtual);
        const antes=grafo.escala;
        grafo.escala=Math.max(0.06,Math.min(3.2,grafo.escala*(ev.deltaY<0?1.16:0.86)));
        const fator=grafo.escala/antes;
        grafo.ox=(p.x-larguraAtual/2)-(p.x-larguraAtual/2-grafo.ox)*fator;
        grafo.oy=(p.y-alturaAtual/2)-(p.y-alturaAtual/2-grafo.oy)*fator;
        desenharGrafo();
      },{passive:false});
    }
  }
  function zoomGrafo(sinal){
    if(sinal==='0'){ grafo.ajustado=false; }
    else grafo.escala=Math.max(0.06,Math.min(3.2,grafo.escala*(sinal==='+'?1.35:0.74)));
    desenharGrafo();
  }

  /* ---------- galeria da campanha: álbum Imagens das notas ---------- */
  let galeriaCache=[], galeriaBusca='', galeriaPasta='Todas', galeriaDestaque=null;
  async function abrirImagemNaGaleria(id){
    galeriaDestaque=id; galeriaPasta='Imagens das notas';
    if(typeof window.mudarAba==='function') window.mudarAba('galeria');
    await carregarGaleria(true);
    document.querySelector('[data-galeria-imagem="'+id+'"]')?.scrollIntoView({block:'center'});
  }
  async function carregarGaleria(){
    const grid=document.getElementById('galeria-grid'); if(!grid) return;
    const c=sb(); if(!c){ const status=document.getElementById('status-galeria'); if(status)status.textContent=campanhaAtualId()?'Sem conexão com o banco':'Selecione uma campanha'; grid.innerHTML='<div class="estado-galeria">Sem conexão com o banco.</div>'; return; }
    const campanhaId=campanhaAtualId();
    if(!uid){ const {data:u}=await c.auth.getUser(); uid=u?.user?.id||null; }
    if(!campanhaId){
      galeriaCache=[]; galeriaBusca=''; galeriaPasta='Todas';
      const status=document.getElementById('status-galeria'); if(status)status.textContent='Selecione uma campanha';
      const pastas=document.getElementById('galeria-pastas'); if(pastas)pastas.innerHTML='<button type="button" class="pasta-galeria ativa" disabled>Todas</button><input id="galeria-busca" type="search" class="cofre-busca-grande" placeholder="Procurar imagem" aria-label="Procurar imagem" disabled>';
      grid.innerHTML='<div class="estado-galeria estado-vazio-desenhado"><span class="estado-vazio-losango" aria-hidden="true"></span><p>Escolha uma campanha para ver a galeria dela.</p><button type="button" class="btn-ficha-principal" onclick="mudarAba(\'campanhas\')">Escolher campanha</button></div>';
      window.aplicarEstadoCampanhaUI?.();
      return;
    }
    const statusCarga=document.getElementById('status-galeria'); if(statusCarga)statusCarga.textContent=''; /* skeleton no grid, sem texto duplicado */
    grid.setAttribute?.('aria-busy','true');
    if(!galeriaCache.length) grid.innerHTML='<div class="skeleton-grade" aria-live="polite" aria-label="Carregando galeria"><span></span><span></span><span></span><span></span><span></span><span></span></div>';
    let q=c.from('galeria_imagens').select('*').eq('campanha_id',campanhaId).order('criado_em',{ascending:false}).limit(600);
    const {data,error}=await q;
    grid.removeAttribute?.('aria-busy');
    if(error){ const st=document.getElementById('status-galeria'); if(st)st.textContent='Não foi possível carregar'; grid.innerHTML='<div class="estado-galeria" role="alert">Não foi possível carregar a galeria agora. <button type="button" class="btn-secundario" onclick="carregarGaleria(true)">Tentar de novo</button></div>'; return; }
    /* Sem duplicata de apresentacao: mesmo id/storage_path aparece uma vez.
       Oculta (publico=false, sem nota ligada) so o mestre ve. */
    const mestreGal=typeof window.ehMestreDaCampanhaAtual==='function'&&window.ehMestreDaCampanhaAtual();
    const vistosGal=new Set();
    galeriaCache=(data||[]).filter(g=>{
      const chave=String(g.id||g.storage_path||g.url||'');
      if(!chave||vistosGal.has(chave)) return false;
      vistosGal.add(chave);
      if(!mestreGal && g.publico===false && !g.chave_importacao) return false;
      return true;
    });
    /* URL assinada para os dois buckets privados: sem isso a imagem
       oculta/nota caia em "Imagem indisponivel" com URL vencida. */
    await Promise.all(galeriaCache.filter(g=>g.storage_path&&(g.bucket==='notas-imagens'||g.bucket==='galeria-privada'||g.publico===false)).slice(0,240).map(async g=>{
      const bucket=g.bucket||'galeria-privada';
      const s=await c.storage.from(bucket).createSignedUrl(g.storage_path,3600);
      g._url=s.data?.signedUrl||'';
    }));
    window.__mamusSyncGaleria?.(galeriaCache);
    const ids=galeriaCache.map(g=>g.id);
    let links=[];
    if(ids.length){
      const r=await c.from('galeria_nota_links').select('imagem_id,nota_id').in('imagem_id',ids);
      links=r.data||[];
    }
    if(campanhaCarregadaId!==campanhaId) await carregar();
    const notaPorId=new Map(notas.map(n=>[n.id,n]));
    galeriaCache.forEach(g=>{ g._notas=links.filter(l=>l.imagem_id===g.id)
      .map(l=>notaPorId.get(l.nota_id)).filter(Boolean); });
    grid.removeAttribute?.('aria-busy');
    renderGaleria();
  }
  function atualizarContadorGaleria(mostrando){
    const status=document.getElementById('status-galeria'); if(!status) return;
    if(!campanhaAtualId()){ status.textContent='Selecione uma campanha'; return; }
    const total=galeriaCache.length;
    if(!total){ status.textContent='Nenhuma imagem nesta campanha'; return; }
    const filtrando=typeof mostrando==='number'&&mostrando!==total;
    status.textContent=filtrando
      ? mostrando+' de '+total+(total===1?' imagem':' imagens')
      : total+(total===1?' imagem nesta campanha':' imagens nesta campanha');
  }
  function renderGaleria(){
    const grid=document.getElementById('galeria-grid'); if(!grid) return;
    atualizarContadorGaleria();
    const pastasEl=document.getElementById('galeria-pastas');
    const pastas=['Todas',...new Set(galeriaCache.map(g=>g.pasta||'Geral'))];
    if(pastasEl){
      pastasEl.innerHTML=pastas.map(p=>
        `<button type="button" class="pasta-galeria${galeriaPasta===p?' ativa':''}" data-galeria-pasta="${esc(p)}" ${galeriaCache.length?'':'disabled'}>${esc(p)}</button>`).join('')
        +`<input id="galeria-busca" type="search" class="cofre-busca-grande" placeholder="Procurar imagem" value="${esc(galeriaBusca)}" aria-label="Procurar imagem" ${galeriaCache.length?'':'disabled'}>`;
      pastasEl.querySelectorAll('[data-galeria-pasta]').forEach(b=>b.addEventListener('click',()=>{ galeriaPasta=b.dataset.galeriaPasta; renderGaleria(); }));
      pastasEl.querySelector('#galeria-busca')?.addEventListener('input',ev=>{ galeriaBusca=ev.target.value; renderGaleriaGrid(); });
    }
    renderGaleriaGrid();
  }
  // Lightbox simples: clicar na imagem amplia, com nome e atalho para
  // a nota ligada. Fecha no botao, no fundo ou com Esc. Mobile: imagem
  // inteira na tela, botao de fechar grande.
  function fecharLightboxGaleria(){
    document.getElementById('galeria-lightbox')?.remove();
    document.removeEventListener('keydown',escLightboxGaleria);
  }
  function escLightboxGaleria(ev){ if(ev.key==='Escape') fecharLightboxGaleria(); }
  function abrirLightboxGaleria(g){
    const url=g&&(g._url||g.url||''); if(!url) return;
    fecharLightboxGaleria();
    const nome=g.nome||'Imagem da campanha';
    const caixa=document.createElement('div');
    caixa.id='galeria-lightbox'; caixa.className='galeria-lightbox';
    caixa.setAttribute('role','dialog'); caixa.setAttribute('aria-modal','true');
    caixa.setAttribute('aria-label',nome);
    caixa.innerHTML=`<figure class="galeria-lightbox-caixa">
 <figcaption class="galeria-lightbox-nome"><strong>${esc(nome)}</strong><small>${esc(g.pasta||'Geral')}</small></figcaption>
 <button type="button" class="galeria-lightbox-fechar" data-lightbox-fechar aria-label="Fechar imagem ampliada">✕ Fechar</button>
 <img src="${esc(url)}" alt="${esc(nome)}">
 <figcaption class="galeria-lightbox-notas">
      ${(g._notas||[]).length?`<span class="galeria-aparece"><small>Aparece em:</small> ${g._notas.map(n=>`<button type="button" class="cofre-chip" data-lightbox-nota="${esc(n.id)}">${esc(n.titulo)}</button>`).join(' ')}`:''}
 </figcaption></figure>`;
    caixa.addEventListener('click',ev=>{
      if(ev.target===caixa||ev.target.closest('[data-lightbox-fechar]')){ fecharLightboxGaleria(); return; }
      const nota=ev.target.closest('[data-lightbox-nota]');
      if(nota){
        fecharLightboxGaleria();
        if(typeof window.mudarAba==='function') window.mudarAba('notas');
        abrirNota(nota.dataset.lightboxNota);
      }
    });
    document.body.appendChild(caixa);
    document.addEventListener('keydown',escLightboxGaleria);
    caixa.querySelector('[data-lightbox-fechar]')?.focus();
  }
  function renderGaleriaGrid(){
    const grid=document.getElementById('galeria-grid'); if(!grid) return;
    const busca=norm(galeriaBusca);
    const lista=galeriaCache.filter(g=>
      (galeriaPasta==='Todas'||(g.pasta||'Geral')===galeriaPasta)
      &&(!busca||norm(g.nome||'').includes(busca)||(g._notas||[]).some(n=>norm(n.titulo).includes(busca))));
    atualizarContadorGaleria(lista.length);
    if(!lista.length){ const mestre=typeof window.ehMestreDaCampanhaAtual==='function'&&window.ehMestreDaCampanhaAtual();
      grid.innerHTML='<div class="estado-galeria estado-vazio-desenhado"><span class="estado-vazio-losango" aria-hidden="true"></span><p>'+(galeriaCache.length?'Nenhuma imagem encontrada com essa busca ou pasta.':(mestre?'Nenhuma imagem aqui ainda. Envie a primeira imagem ou importe das notas.':'Nenhuma imagem aqui ainda. O mestre ainda não publicou imagens nesta campanha.'))+'</p>'+(galeriaCache.length?'<button type="button" class="btn-secundario" data-galeria-limpar>Limpar busca e pasta</button>':'')+'</div>';
      grid.querySelector('[data-galeria-limpar]')?.addEventListener('click',()=>{ galeriaBusca=''; galeriaPasta='Todas'; renderGaleria(); });
      return; }
    grid.innerHTML=lista.map(g=>{
      const url=g._url||g.url||'';
      const nivel=g.chave_importacao?((g._notas||[]).some(n=>n.publica)?'Pública':(g._notas||[]).some(n=>n.compartilhada)?'Campanha':'Só você'):(g.publico?'Jogadores':'Oculta');
      return `<figure class="galeria-item${galeriaDestaque===g.id?' galeria-destaque':''}" data-galeria-imagem="${esc(g.id)}">
        ${url?`<button type="button" class="galeria-item-abrir carregando" data-galeria-ampliar="${esc(g.id)}" aria-label="Ampliar ${esc(g.nome||'imagem')}"><img src="${esc(url)}" alt="${esc(g.nome||'Imagem da campanha')}" loading="lazy" onload="this.closest('button')?.classList.remove('carregando')" onerror="var b=this.closest('button');this.outerHTML='<span class=&quot;galeria-sem-previa&quot;>Imagem indisponível</span>';if(b){b.disabled=true;b.removeAttribute('data-galeria-ampliar');}"></button>`:'<span class="galeria-sem-previa">Imagem indisponível</span>'}
 <figcaption><strong>${esc(g.nome||'Imagem da campanha')}</strong><small class="galeria-meta">${esc(g.pasta||'Geral')} · ${nivel}</small>
        ${(g._notas||[]).length?`<span class="galeria-aparece"><small>Aparece em:</small> ${g._notas.map(n=>`<button type="button" class="cofre-chip" data-galeria-nota="${esc(n.id)}">${esc(n.titulo)}</button>`).join(' ')}</span>`:''}
        ${(url&&typeof window.ehMestreDaCampanhaAtual==='function'&&window.ehMestreDaCampanhaAtual())?`<button type="button" class="btn-secundario galeria-mostrar-todos" data-galeria-mostrar="${esc(g.id)}">Mostrar para todos</button>`:''}
 </figcaption></figure>`;
    }).join('');
    grid.querySelectorAll('[data-galeria-nota]').forEach(b=>b.addEventListener('click',()=>{
      if(typeof window.mudarAba==='function') window.mudarAba('notas');
      abrirNota(b.dataset.galeriaNota);
    }));
    grid.querySelectorAll('[data-galeria-mostrar]').forEach(b=>b.addEventListener('click',()=>{
      const g=galeriaCache.find(x=>String(x.id)===String(b.dataset.galeriaMostrar));
      if(g&&typeof window.mostrarImagemParaTodos==='function')
        window.mostrarImagemParaTodos({url:g._url||g.url,nome:g.nome||'Imagem da campanha',pasta:g.pasta||'Geral'});
    }));
    grid.querySelectorAll('[data-galeria-ampliar]').forEach(b=>b.addEventListener('click',()=>{
      const g=galeriaCache.find(x=>String(x.id)===String(b.dataset.galeriaAmpliar));
      if(g) abrirLightboxGaleria(g);
    }));
  }
  window.carregarGaleria=carregarGaleria;
  window.filtrarGaleriaPasta=p=>{ galeriaPasta=p; renderGaleria(); };

  /* Link antigo #luvas: cai nas notas públicas da campanha ativa.
     Se a campanha ativa não é Luvas & Dragões, não mostra nada dela. */
  async function abrirNotasPublicas(slug){
    montarUI();
    if(typeof window.mudarAba==='function') window.mudarAba('notas');
    filtrarNivel('publicas');
    mostrarTela('lista');
    await carregar();
    filtrarNivel('publicas');
    if(slug){
      const alvo=notas.find(n=>n.chave_publica==='luvas:'+slug);
      if(alvo) abrirNota(alvo.id);
    }
  }
  function abrirPorHashLuvas(){
    const m=String(location.hash||'').match(/^#luvas(?:\/([a-z0-9-]+))?$/);
    if(!m) return false;
    abrirNotasPublicas(m[1]||null);
    return true;
  }
  window.abrirNotasPublicasLuvas=abrirNotasPublicas;
  document.addEventListener('DOMContentLoaded',()=>{ montarUI(); window.aplicarEstadoCampanhaUI?.(); abrirPorHashLuvas(); });
  window.addEventListener('hashchange',abrirPorHashLuvas);

  // compatibilidade com chamadas antigas do site
  window.carregarNotas=carregar;
  window.carregarNotasCampanha=carregar;
  window.salvarNota=salvarAberta;
  window.limparNota=()=>criarNota(MODELOS.branco);
  window.editarNota=abrirNota;
  window.apagarNota=async id=>{ abertaId=id; await apagarAberta(); };
  window.__cofreTest={abrirLightboxGaleria,fecharLightboxGaleria,extrairReferenciasImagem,resolverImagem,planejarImagens,extrairWikilinks,extrairTags,renderMarkdown,montarGrafo,backlinksDe,norm,MODELOS,previa,nivelDe,NIVEL_LABEL,CAT_ORDEM,prepararNotaImportada,planejarImportacao,descreverErroImportacao,caminhoIgnorado,tirarRaizComum,lerZip,MAPA_MAX_NOS,assuntoDaNota,agruparAssuntos,vizinhasDe,MAPA_MAX_ASSUNTO};
})();
