// MaMuSBoaRD — Auth + segurança da conta.
// Contas antigas: login por nick (nick@rpg.local legado).
// Contas novas: cadastro com e-mail real; login pelo e-mail.
// Recuperação: pedido aprovado pelo master global, sem e-mail automático.
(function(){
  let verificacaoSegurancaEmCurso = null;
  let usuarioBloqueadoId = null;
  let perfilOAuthEmCurso = null;
  const PROVEDORES_OAUTH = { google: 'Google', discord: 'Discord' };

  function client(){ return window.MAMUS_SUPABASE || null; }
  function nickParaEmail(nick){
    const tratado = String(nick || '').trim().toLowerCase().replace(/\s+/g, '');
    return `${tratado}@rpg.local`;
  }
  function identificadorParaEmail(identificador){
    const valor = String(identificador || '').trim().toLowerCase();
    return valor.includes('@') ? valor : nickParaEmail(valor);
  }
  function emailValido(email){
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
  }
  function popup(texto){ window.mostrarPopup?.(texto); }
  let authModoAtual = 'login';
  function erroAuth(mensagem, campoId){
    const erro = document.getElementById('auth-erro');
    if (erro) erro.textContent = mensagem || '';
    ['auth-nick','auth-email','auth-senha'].forEach(id=>{
      const c=document.getElementById(id);
      if(c) c.setAttribute('aria-invalid', id===campoId ? 'true' : 'false');
    });
    if (campoId) document.getElementById(campoId)?.focus();
  }
  function mamusAuthModo(modo){
    authModoAtual = modo === 'cadastro' ? 'cadastro' : 'login';
    garantirCamposLogin();
    const email = document.getElementById('auth-email');
    const ajuda = document.getElementById('auth-ajuda');
    const nick = document.getElementById('auth-nick');
    if (email) email.style.display = authModoAtual === 'cadastro' ? '' : 'none';
    const aceite=document.getElementById('auth-aceite-lgpd'); if(aceite) aceite.style.display='flex';
    if (nick) nick.placeholder = authModoAtual === 'cadastro' ? 'Seu nick (sem @)' : 'Nick ou e-mail';
    if (ajuda) ajuda.textContent = authModoAtual === 'cadastro'
      ? 'Conta nova: nick, e-mail real e senha de 8+ caracteres. Depois você entra pelo e-mail.'
      : 'Conta antiga entra pelo nick. Conta nova entra pelo e-mail cadastrado.';
    document.querySelectorAll('[data-auth-modo]').forEach(b=>{
      const ativo = b.dataset.authModo === authModoAtual;
      b.classList.toggle('ativo', ativo);
      b.setAttribute('aria-pressed', ativo ? 'true' : 'false');
    });
    erroAuth('');
  }

  function garantirEstilosSeguranca(){
    if (document.getElementById('mamus-seguranca-estilos')) return;
    const estilo = document.createElement('style');
    estilo.id = 'mamus-seguranca-estilos';
    estilo.textContent = `
      .mamus-seguranca-overlay{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(3,3,5,.88);backdrop-filter:blur(5px)}
      .mamus-seguranca-card{width:min(520px,100%);max-height:min(92dvh,760px);overflow:auto;padding:24px;border:1px solid var(--mamus-line-strong,rgba(217,165,46,.36));border-radius:var(--mamus-radius-lg,16px);background:linear-gradient(150deg,#171017,#09080a 72%);color:var(--mamus-ivory,#f0e8d8);box-shadow:var(--mamus-shadow,0 16px 40px rgba(0,0,0,.45))}
      .mamus-seguranca-card h2{margin:0 0 8px;font-family:'Cinzel',serif;color:var(--mamus-gold-bright,#f4cf68);letter-spacing:.04em}
      .mamus-seguranca-card p{color:var(--mamus-muted,#a69e91);line-height:1.5}
      .mamus-seguranca-card label{display:block;margin:14px 0 6px;font-weight:700}
      .mamus-seguranca-linha{display:flex;gap:8px}.mamus-seguranca-linha input{flex:1;min-width:0}
      .mamus-seguranca-card input{width:100%;box-sizing:border-box;padding:12px;border-radius:9px}
      .mamus-seguranca-acoes{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}.mamus-seguranca-acoes button{flex:1;min-height:44px}
      .mamus-seguranca-erro{min-height:1.4em;color:#ff8b96!important}
      .mamus-reset-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 0;border-bottom:1px solid var(--mamus-line,rgba(217,165,46,.18))}
      .mamus-reset-item small{display:block;color:var(--mamus-muted,#a69e91);margin-top:3px}
      .mamus-reset-botoes{display:flex;gap:7px;flex-wrap:wrap;justify-content:flex-end}
      .mamus-senha-temporaria{display:block;width:100%;box-sizing:border-box;padding:14px;margin:14px 0;border:1px dashed var(--mamus-gold,#d9a52e);border-radius:10px;background:rgba(217,165,46,.08);color:var(--mamus-gold-bright,#f4cf68);font:700 1.05rem ui-monospace,monospace;text-align:center;overflow-wrap:anywhere}
      .btn-esqueci-senha{background:none;border:0;color:var(--mamus-gold-bright,#f4cf68);text-decoration:underline;cursor:pointer;padding:6px}
      @media(max-width:560px){.mamus-seguranca-card{padding:19px}.mamus-reset-item{align-items:flex-start;flex-direction:column}.mamus-reset-botoes{justify-content:flex-start}}
    `;
    document.head.appendChild(estilo);
  }

  function fecharOverlay(id){
    document.getElementById(id)?.remove();
  }

  function criarOverlay(id, html){
    garantirEstilosSeguranca();
    fecharOverlay(id);
    const overlay = document.createElement('div');
    overlay.id = id;
    overlay.className = 'mamus-seguranca-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `<div class="mamus-seguranca-card">${html}</div>`;
    document.body.appendChild(overlay);
    return overlay;
  }

  function garantirCamposLogin(){
    const form = document.getElementById('form-login');
    if (!form || document.getElementById('auth-email')) return;
    const nick = document.getElementById('auth-nick');
    const senha = document.getElementById('auth-senha');
    if (nick) {
      nick.placeholder = 'Nick ou e-mail';
      nick.setAttribute('autocomplete', 'username');
      nick.setAttribute('aria-label', 'Nick ou e-mail');
    }
    if (senha) senha.setAttribute('autocomplete', 'current-password');

    const email = document.createElement('input');
    email.type = 'email';
    email.id = 'auth-email';
    email.placeholder = 'E-mail real (só conta nova)';
    email.autocomplete = 'email';
    email.setAttribute('aria-label', 'E-mail real para conta nova');
    email.style.display = 'none';
    if (senha) form.insertBefore(email, senha);
    else form.appendChild(email);

    const modos = document.createElement('div');
    modos.className = 'auth-modos';
    modos.innerHTML = '<button type="button" data-auth-modo="login">Entrar</button><button type="button" data-auth-modo="cadastro">Criar conta</button>';
    modos.querySelectorAll('[data-auth-modo]').forEach(b=>b.addEventListener('click',()=>mamusAuthModo(b.dataset.authModo)));
    form.insertBefore(modos, form.firstChild);
    const aceite=document.createElement('label'); aceite.id='auth-aceite-lgpd'; aceite.className='auth-aceite-lgpd'; aceite.style.display='none';
    aceite.innerHTML='<input type="checkbox" id="auth-aceite-termos"> <span>Para criar conta ou entrar com Google/Discord, li e aceito os <a href="termos.html" target="_blank" rel="noopener">Termos</a> e a <a href="privacidade.html" target="_blank" rel="noopener">Privacidade</a>. Tenho 18 anos ou autorização do responsável.</span>';
    form.appendChild(aceite);
    const oauth = document.createElement('div');
    oauth.className = 'auth-oauth';
    oauth.innerHTML = '<span class="auth-oauth-rotulo">ou entre com</span><div class="auth-oauth-botoes"><button type="button" class="btn-secundario" data-oauth-provedor="google">Google</button><button type="button" class="btn-secundario" data-oauth-provedor="discord">Discord</button></div>';
    oauth.querySelectorAll('[data-oauth-provedor]').forEach(b=>b.addEventListener('click',()=>entrarComOAuth(b.dataset.oauthProvedor)));
    form.appendChild(oauth);
    const ajuda = document.createElement('p');
    ajuda.id = 'auth-ajuda'; ajuda.className = 'auth-ajuda';
    form.appendChild(ajuda);
    const erro = document.createElement('p');
    erro.id = 'auth-erro'; erro.className = 'auth-erro'; erro.setAttribute('role','alert');
    form.appendChild(erro);
    form.addEventListener('keydown', (e)=>{
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (authModoAtual === 'cadastro') fazerCadastro(); else fazerLogin();
    });

    const esqueci = document.createElement('button');
    esqueci.type = 'button';
    esqueci.className = 'btn-esqueci-senha';
    esqueci.textContent = 'Esqueci minha senha';
    esqueci.addEventListener('click', abrirPedidoReset);
    form.appendChild(esqueci);
    mamusAuthModo(authModoAtual);
  }

  async function nickJaUsado(supabase, nick){
    // Consulta de cadastro: não expõe e-mail. O índice único no banco é a
    // trava final contra corrida entre dois cadastros simultâneos.
    const { data, error } = await supabase
      .from('perfis')
      .select('username')
      .ilike('username', nick)
      .limit(1);
    if (error) {
      console.warn('Não foi possível conferir o nick:', error);
      return false;
    }
    return Array.isArray(data) && data.length > 0;
  }

  function urlCallbackOAuth(){
    const url = new URL(window.location.href);
    const convite = url.searchParams.get('convite') || (()=>{ try{return sessionStorage.getItem('mamus_convite')||'';}catch(e){return '';} })();
    url.search = ''; url.hash = '';
    url.searchParams.set('auth', 'oauth');
    if (convite) url.searchParams.set('convite', convite);
    return url.toString();
  }
  function mensagemErroOAuth(error, provedor){
    const nome = PROVEDORES_OAUTH[provedor] || 'provedor';
    const texto = String(error?.message || error?.error_description || error?.error || error || '').toLowerCase();
    if (/provider.*(not enabled|disabled|not configured)|unsupported provider|validation_failed/.test(texto)) {
      return `Login com ${nome} ainda não foi ativado no painel do MaMuSBoaRD. Entre com nick/e-mail por enquanto.`;
    }
    if (/manual linking|linking.*disabled|identity linking/.test(texto)) {
      return `Vincular ${nome} ainda não foi ativado no painel do MaMuSBoaRD. Sua conta atual não foi alterada.`;
    }
    if (/already.*(linked|exists|registered)|identity.*exists/.test(texto)) {
      return `Essa conta ${nome} já está vinculada a um usuário do MaMuSBoaRD. Entre por ela ou use outra conta ${nome}.`;
    }
    if (/redirect/.test(texto)) return `O retorno do login com ${nome} ainda não foi liberado no painel. Entre com nick/e-mail por enquanto.`;
    return `Não foi possível continuar com ${nome} agora. Tente de novo ou entre com nick/e-mail.`;
  }
  function registrarAceitePendenteOAuth(provedor){
    try { sessionStorage.setItem('mamus_oauth_aceite', JSON.stringify({ provedor, versao:'2026-12-28', em:new Date().toISOString() })); } catch(e) {}
  }
  async function entrarComOAuth(provedor){
    const supabase = client(); if (!supabase) return alert('Supabase não inicializado.');
    garantirCamposLogin(); erroAuth('');
    if (!PROVEDORES_OAUTH[provedor]) return erroAuth('Provedor de login inválido.');
    if (!document.getElementById('auth-aceite-termos')?.checked) {
      return erroAuth('Aceite os Termos e a Privacidade para entrar ou criar conta com Google/Discord.', 'auth-aceite-termos');
    }
    registrarAceitePendenteOAuth(provedor);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: provedor,
      options: { redirectTo: urlCallbackOAuth(), ...(provedor==='discord' ? { scopes: 'identify email guilds' } : {}) }
    });
    if (error) erroAuth(mensagemErroOAuth(error, provedor));
  }
  async function vincularContaOAuth(provedor){
    const supabase = client(); if (!supabase) return popup('Supabase não inicializado.');
    if (!PROVEDORES_OAUTH[provedor]) return popup('Provedor de login inválido.');
    const status = document.getElementById('contas-vinculadas-status');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return popup('Entre na sua conta antes de vincular Google ou Discord.');
    if (status) status.textContent = `Abrindo ${PROVEDORES_OAUTH[provedor]} para vincular…`;
    registrarAceitePendenteOAuth(provedor);
    const { error } = await supabase.auth.linkIdentity({
      provider: provedor,
      options: { redirectTo: urlCallbackOAuth(), ...(provedor==='discord' ? { scopes: 'identify email guilds' } : {}) }
    });
    if (error) {
      const mensagem = mensagemErroOAuth(error, provedor);
      if (status) status.textContent = mensagem;
      popup(mensagem);
    }
  }
  function tratarCallbackOAuth(){
    const url = new URL(window.location.href);
    const erro = url.searchParams.get('error_description') || url.searchParams.get('error');
    const hash = new URLSearchParams(String(window.location.hash || '').replace(/^#/, ''));
    const erroHash = hash.get('error_description') || hash.get('error');
    if (erro || erroHash) {
      garantirCamposLogin();
      erroAuth(mensagemErroOAuth(erro || erroHash, ''));
      ['error','error_code','error_description','auth'].forEach(k=>url.searchParams.delete(k));
      history.replaceState({}, document.title, url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : ''));
    }
  }
  function dadosPublicosOAuth(user){
    const meta = user?.user_metadata || {};
    const nome = String(meta.display_name || meta.full_name || meta.name || meta.user_name || meta.preferred_username || user?.email?.split('@')[0] || 'Jogador').trim().slice(0,80) || 'Jogador';
    const avatarBruto = String(meta.avatar_url || meta.picture || '').trim();
    const avatar = /^https:\/\//i.test(avatarBruto) ? avatarBruto : '';
    const base = nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9_]+/g,'_').replace(/^_+|_+$/g,'').slice(0,24) || 'jogador';
    return { nome, avatar, username: base.length >= 3 ? base : (base + '_rpg').slice(0,24) };
  }
  async function garantirPerfilOAuth(user){
    const supabase = client();
    if (!supabase || !user?.id) return null;
    const provedores = (user.identities || []).map(i=>i.provider).filter(p=>PROVEDORES_OAUTH[p]);
    let aceitePendente = null;
    try { aceitePendente = JSON.parse(sessionStorage.getItem('mamus_oauth_aceite') || 'null'); } catch(e) {}
    if (!provedores.length && !aceitePendente) return null;
    if (perfilOAuthEmCurso?.id === user.id) return perfilOAuthEmCurso.promise;
    const promise = (async () => {
      if (aceitePendente && !user.user_metadata?.aceite_termos_versao) {
        const { error } = await supabase.auth.updateUser({ data: { aceite_termos_versao: aceitePendente.versao || '2026-12-28', aceite_termos_em: aceitePendente.em || new Date().toISOString() } });
        if (!error) { try{sessionStorage.removeItem('mamus_oauth_aceite');}catch(e){} }
      }
      const { data: existente, error: erroLeitura } = await supabase.from('perfis').select('id,username,display_name,avatar_url').eq('id', user.id).maybeSingle();
      if (erroLeitura) { console.warn('Perfil OAuth não conferido:', erroLeitura); return null; }
      if (existente) return existente;
      const dados = dadosPublicosOAuth(user);
      const sufixo = String(user.id).replace(/[^a-z0-9]/gi,'').slice(-6).toLowerCase();
      const candidatos = [dados.username, `${dados.username.slice(0,25)}_${sufixo}`];
      for (const username of candidatos) {
        const payload = { id:user.id, username, display_name:dados.nome, bio:'' };
        if (dados.avatar) payload.avatar_url = dados.avatar;
        const { data, error } = await supabase.from('perfis').insert(payload).select().single();
        if (!error) return data;
        if (!/duplicate|unique|already/i.test(String(error.message || ''))) { console.warn('Perfil OAuth não criado:', error); return null; }
      }
      return null;
    })();
    perfilOAuthEmCurso = { id:user.id, promise };
    try { return await promise; } finally { if (perfilOAuthEmCurso?.promise === promise) perfilOAuthEmCurso = null; }
  }
  async function atualizarContasVinculadas(user){
    const status = document.getElementById('contas-vinculadas-status');
    const botoes = document.querySelectorAll('[data-vincular-oauth]');
    if (!status && !botoes.length) return;
    if (!user) {
      if (status) status.textContent = 'Entre para vincular Google ou Discord.';
      botoes.forEach(b=>{ b.disabled = true; });
      return;
    }
    let identidades = user.identities || [];
    const supabase = client();
    if (supabase?.auth?.getUserIdentities) {
      const { data, error } = await supabase.auth.getUserIdentities();
      if (!error && Array.isArray(data?.identities)) identidades = data.identities;
    }
    const vinculadas = new Set(identidades.map(i=>i.provider));
    botoes.forEach(b=>{
      const provedor = b.dataset.vincularOauth;
      const vinculada = vinculadas.has(provedor);
      b.disabled = vinculada;
      b.textContent = vinculada ? `${PROVEDORES_OAUTH[provedor]} vinculado` : `Vincular ${PROVEDORES_OAUTH[provedor]}`;
    });
    const nomes = [...vinculadas].filter(p=>PROVEDORES_OAUTH[p]).map(p=>PROVEDORES_OAUTH[p]);
    if (status) status.textContent = nomes.length ? `Vinculado: ${nomes.join(' e ')}.` : 'Nenhuma conta Google ou Discord vinculada ainda.';
  }

  async function fazerCadastro(){
    const supabase = client(); if (!supabase) return alert('Supabase não inicializado.');
    garantirCamposLogin();
    if (authModoAtual !== 'cadastro') { mamusAuthModo('cadastro'); erroAuth('Preencha nick, e-mail real e senha. Depois clique em Criar Conta.', 'auth-nick'); return; }
    erroAuth('');
    const nick = document.getElementById('auth-nick')?.value?.trim();
    const email = document.getElementById('auth-email')?.value?.trim().toLowerCase();
    const password = document.getElementById('auth-senha')?.value;
    if (!nick || nick.includes('@')) return erroAuth('Informe um nick para a conta nova, sem @.', 'auth-nick');
    if (!emailValido(email)) return erroAuth('Informe um e-mail real válido para criar a conta.', 'auth-email');
    if (!document.getElementById('auth-aceite-termos')?.checked) return erroAuth('Aceite os Termos e a Privacidade para criar a conta.', 'auth-aceite-termos');
    if (!password || password.length < 8) return erroAuth('Crie uma senha com pelo menos 8 caracteres.', 'auth-senha');
    if (await nickJaUsado(supabase, nick)) return erroAuth('Esse nick já está em uso. Escolha outro.', 'auth-nick');

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: nick, username: nick, aceite_termos_versao: '2026-12-28', aceite_termos_em: new Date().toISOString() } }
    });
    if (error) {
      const mensagem = String(error.message || '').toLowerCase();
      if (mensagem.includes('already') || mensagem.includes('registered') || mensagem.includes('exists')) {
        return erroAuth('Esse e-mail ou nick já está em uso. Tente entrar ou escolha outro.', 'auth-email');
      }
      return erroAuth('Não foi possível criar a conta agora. Confira os dados e tente de novo.');
    }
    mamusAuthModo('login'); popup('Conta criada! Agora entre usando seu e-mail e a senha.'); const campoLogin=document.getElementById('auth-nick'); if(campoLogin){campoLogin.value=email; document.getElementById('auth-senha')?.focus();}
  }

  async function fazerLogin(){
    const supabase = client(); if (!supabase) return alert('Supabase não inicializado.');
    garantirCamposLogin();
    if (authModoAtual !== 'login') { mamusAuthModo('login'); erroAuth('Entre com seu e-mail e senha.', 'auth-nick'); return; }
    erroAuth('');
    const identificador = document.getElementById('auth-nick')?.value?.trim();
    const password = document.getElementById('auth-senha')?.value;
    if (!identificador) return erroAuth('Informe seu nick ou e-mail.', 'auth-nick');
    if (!password) return erroAuth('Informe sua senha.', 'auth-senha');
    if (identificador.includes('@') && !emailValido(identificador)) {
      return erroAuth('Confira o e-mail informado.', 'auth-nick');
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: identificadorParaEmail(identificador),
      password
    });
    if (error) {
      return erroAuth(identificador.includes('@')
        ? 'E-mail ou senha incorretos. Confira e tente de novo.'
        : 'Nick ou senha incorretos. Conta nova entra pelo e-mail cadastrado.', 'auth-senha');
    }
    popup('Login realizado!');
    window.MAMUS_AUTH_HOOKS?.onUserSignedIn?.(data.user);
  }

  async function fazerLogout(){
    const supabase = client(); if (!supabase) return;
    fecharOverlay('mamus-troca-senha');
    fecharOverlay('mamus-pedidos-reset');
    usuarioBloqueadoId = null;
    await supabase.auth.signOut();
    window.MAMUS_AUTH_HOOKS?.onUserSignedOut?.();
  }

  function abrirPedidoReset(){
    const supabase = client(); if (!supabase) return alert('Supabase não inicializado.');
    const atual = document.getElementById('auth-nick')?.value?.trim() || '';
    const overlay = criarOverlay('mamus-pedido-reset', `
 <h2>Esqueci minha senha</h2>
 <p>Informe seu nick. O pedido vai para o master aprovar; não é enviado e-mail automático.</p>
 <label for="reset-nick">Nick</label>
 <input id="reset-nick" type="text" autocomplete="username" maxlength="80">
 <p class="mamus-seguranca-erro" id="reset-erro" role="alert"></p>
 <div class="mamus-seguranca-acoes">
 <button type="button" class="btn-secundario" id="reset-cancelar">Cancelar</button>
 <button type="button" class="btn-acao" id="reset-enviar">Pedir reset</button>
 </div>`);
    const campo = overlay.querySelector('#reset-nick');
    campo.value = atual.includes('@') ? '' : atual;
    overlay.querySelector('#reset-cancelar').addEventListener('click', () => fecharOverlay('mamus-pedido-reset'));
    overlay.querySelector('#reset-enviar').addEventListener('click', async (evento) => {
      const nick = campo.value.trim();
      if (!nick) {
        overlay.querySelector('#reset-erro').textContent = 'Informe seu nick.';
        return;
      }
      evento.currentTarget.disabled = true;
      const { error } = await supabase.rpc('solicitar_reset_senha', { p_nick: nick });
      if (error) console.warn('Pedido de reset não confirmado:', error);
      fecharOverlay('mamus-pedido-reset');
      // Genérico de propósito, exista a conta ou não.
      popup('Se a conta existir, o pedido foi enviado ao master. Aguarde a senha temporária.');
    });
    campo.focus();
  }

  async function verificarTrocaObrigatoria(user){
    const supabase = client();
    if (!supabase || !user?.id) return false;
    if (verificacaoSegurancaEmCurso) return verificacaoSegurancaEmCurso;
    verificacaoSegurancaEmCurso = (async () => {
      const { data, error } = await supabase
        .from('conta_seguranca')
        .select('troca_senha_obrigatoria')
        .eq('usuario_id', user.id)
        .maybeSingle();
      if (error) {
        // Transição: backend ainda não aplicado não pode travar o login.
        console.warn('Segurança da conta ainda indisponível:', error);
        return false;
      }
      if (data?.troca_senha_obrigatoria) {
        usuarioBloqueadoId = user.id;
        abrirTrocaObrigatoria(user);
        return true;
      }
      return false;
    })();
    try { return await verificacaoSegurancaEmCurso; }
    finally { verificacaoSegurancaEmCurso = null; }
  }

  function abrirTrocaObrigatoria(user){
    if (document.getElementById('mamus-troca-senha')) return;
    const overlay = criarOverlay('mamus-troca-senha', `
 <h2>Troque sua senha</h2>
 <p>Por segurança, defina uma nova senha para continuar. Se você entrou com uma senha temporária, ela deixa de valer depois desta troca.</p>
 <label for="nova-senha">Nova senha</label>
 <div class="mamus-seguranca-linha">
 <input id="nova-senha" type="password" autocomplete="new-password" minlength="8">
 <button type="button" class="btn-secundario" id="mostrar-nova-senha" aria-label="Mostrar ou ocultar senha">Mostrar</button>
 </div>
 <label for="confirmar-nova-senha">Confirmar nova senha</label>
 <input id="confirmar-nova-senha" type="password" autocomplete="new-password" minlength="8">
 <p class="mamus-seguranca-erro" id="troca-senha-erro" role="alert"></p>
 <div class="mamus-seguranca-acoes">
 <button type="button" class="btn-perigo" id="troca-senha-sair">Sair da conta</button>
 <button type="button" class="btn-acao" id="troca-senha-salvar">Salvar nova senha</button>
 </div>`);
    const nova = overlay.querySelector('#nova-senha');
    const confirmar = overlay.querySelector('#confirmar-nova-senha');
    const erro = overlay.querySelector('#troca-senha-erro');
    overlay.querySelector('#mostrar-nova-senha').addEventListener('click', (evento) => {
      const mostrar = nova.type === 'password';
      nova.type = mostrar ? 'text' : 'password';
      confirmar.type = nova.type;
      evento.currentTarget.textContent = mostrar ? 'Ocultar' : 'Mostrar';
    });
    overlay.querySelector('#troca-senha-sair').addEventListener('click', fazerLogout);
    overlay.querySelector('#troca-senha-salvar').addEventListener('click', async (evento) => {
      erro.textContent = '';
      if (!nova.value || nova.value.length < 8) {
        erro.textContent = 'A nova senha precisa ter pelo menos 8 caracteres.';
        return;
      }
      if (nova.value !== confirmar.value) {
        erro.textContent = 'As senhas não conferem.';
        return;
      }
      const supabase = client();
      evento.currentTarget.disabled = true;
      try {
        const { error: erroSenha } = await supabase.auth.updateUser({ password: nova.value });
        if (erroSenha) throw erroSenha;
        const { error: erroFlag } = await supabase.rpc('concluir_troca_senha');
        if (erroFlag) throw erroFlag;
        usuarioBloqueadoId = null;
        fecharOverlay('mamus-troca-senha');
        popup('Senha atualizada. Bom jogo!');
      } catch (falha) {
        console.warn('Troca obrigatória não concluída:', falha);
        erro.textContent = 'Não foi possível concluir agora. Sua sessão pode ter expirado; saia, entre de novo e tente outra vez.';
        evento.currentTarget.disabled = false;
      }
    });
    nova.focus();
  }

  function garantirBotaoMaster(){
    const status = document.getElementById('status-usuario');
    if (!status || document.getElementById('btn-pedidos-reset')) return;
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.id = 'btn-pedidos-reset';
    botao.className = 'btn-secundario';
    botao.textContent = 'Resets';
    botao.style.display = 'none';
    botao.addEventListener('click', abrirPedidosReset);
    status.insertBefore(botao, status.lastElementChild);
  }

  async function abrirPedidosReset(){
    const supabase = client(); if (!supabase) return;
    const overlay = criarOverlay('mamus-pedidos-reset', `
 <h2>Pedidos de reset</h2>
 <p>Confira com o player antes de aprovar. A senha temporária aparece uma única vez.</p>
 <div id="lista-pedidos-reset"><p>Carregando...</p></div>
 <div class="mamus-seguranca-acoes">
 <button type="button" class="btn-secundario" id="pedidos-reset-fechar">Fechar</button>
 <button type="button" class="btn-acao" id="pedidos-reset-atualizar">Atualizar</button>
 </div>`);
    overlay.querySelector('#pedidos-reset-fechar').addEventListener('click', () => fecharOverlay('mamus-pedidos-reset'));
    overlay.querySelector('#pedidos-reset-atualizar').addEventListener('click', carregarPedidosReset);
    await carregarPedidosReset();
  }

  async function carregarPedidosReset(){
    const supabase = client();
    const lista = document.getElementById('lista-pedidos-reset');
    if (!supabase || !lista) return;
    lista.innerHTML = '<p>Carregando...</p>';
    const { data, error } = await supabase
      .from('pedidos_reset_senha')
      .select('id,nick,criado_em')
      .eq('status', 'pendente')
      .order('criado_em', { ascending: true });
    if (error) {
      console.warn('Pedidos de reset indisponíveis:', error);
      lista.innerHTML = '<p>Não foi possível carregar os pedidos agora.</p>';
      return;
    }
    if (!data?.length) {
      lista.innerHTML = '<p>Nenhum pedido pendente.</p>';
      return;
    }
    lista.replaceChildren();
    data.forEach((pedido) => {
      const item = document.createElement('div');
      item.className = 'mamus-reset-item';
      const info = document.createElement('div');
      const nick = document.createElement('strong');
      nick.textContent = pedido.nick;
      const quando = document.createElement('small');
      quando.textContent = new Date(pedido.criado_em).toLocaleString('pt-BR');
      info.append(nick, quando);
      const botoes = document.createElement('div');
      botoes.className = 'mamus-reset-botoes';
      const aprovar = document.createElement('button');
      aprovar.type = 'button'; aprovar.className = 'btn-acao'; aprovar.textContent = 'Aprovar';
      aprovar.addEventListener('click', () => aprovarPedidoReset(pedido.id, aprovar));
      const recusar = document.createElement('button');
      recusar.type = 'button'; recusar.className = 'btn-perigo'; recusar.textContent = 'Recusar';
      recusar.addEventListener('click', () => recusarPedidoReset(pedido.id, recusar));
      botoes.append(aprovar, recusar);
      item.append(info, botoes);
      lista.appendChild(item);
    });
  }

  async function aprovarPedidoReset(pedidoId, botao){
    const supabase = client(); if (!supabase) return;
    botao.disabled = true;
    const { data, error } = await supabase.functions.invoke('aprovar-reset-senha', {
      body: { pedido_id: pedidoId }
    });
    if (error || !data?.senha_temporaria) {
      console.warn('Aprovação de reset falhou:', error);
      popup('Não foi possível aprovar o reset agora.');
      botao.disabled = false;
      return;
    }
    const overlay = criarOverlay('mamus-senha-temporaria', `
 <h2>Senha temporária</h2>
 <p>Repasse ao player por um canal privado. Ela aparece só agora e ele será obrigado a trocar no acesso.</p>
 <output class="mamus-senha-temporaria" id="senha-temporaria-valor"></output>
 <div class="mamus-seguranca-acoes">
 <button type="button" class="btn-secundario" id="senha-temporaria-copiar">Copiar</button>
 <button type="button" class="btn-acao" id="senha-temporaria-fechar">Já repassei</button>
 </div>`);
    overlay.querySelector('#senha-temporaria-valor').textContent = data.senha_temporaria;
    overlay.querySelector('#senha-temporaria-copiar').addEventListener('click', async (evento) => {
      try {
        await navigator.clipboard.writeText(data.senha_temporaria);
        evento.currentTarget.textContent = 'Copiada';
      } catch {
        popup('Não foi possível copiar automaticamente. Selecione a senha manualmente.');
      }
    });
    overlay.querySelector('#senha-temporaria-fechar').addEventListener('click', async () => {
      fecharOverlay('mamus-senha-temporaria');
      await abrirPedidosReset();
    });
  }

  async function recusarPedidoReset(pedidoId, botao){
    const supabase = client(); if (!supabase) return;
    botao.disabled = true;
    const { error } = await supabase.rpc('recusar_reset_senha', { p_pedido_id: pedidoId });
    if (error) {
      console.warn('Recusa de reset falhou:', error);
      popup('Não foi possível recusar o pedido agora.');
      botao.disabled = false;
      return;
    }
    await carregarPedidosReset();
  }

  function atualizarInterfaceAuth(user){
    document.documentElement.classList.remove('auth-verificando');
    window.usuarioAtualId = user?.id || null;
    window.MAMUS_STATE?.set?.('auth.user', user || null);
    garantirCamposLogin();
    garantirBotaoMaster();
    const form = document.getElementById('form-login'), status = document.getElementById('status-usuario');
    const mapa = document.getElementById('painel-mapa-mestre'), upload = document.getElementById('painel-upload-mestre');
    if (user) {
      if (form) form.style.display = 'none';
      if (status) status.style.display = 'flex';
      const nick = user.user_metadata?.display_name || user.user_metadata?.username || user.email?.split('@')[0] || 'Jogador';
      const display = document.getElementById('user-nick-display'); if (display) display.innerText = nick;
      const global = window.ehMestreGlobal?.() || false;
      const badge = document.getElementById('badge-master-global');
      if (badge) { badge.style.display = global ? 'inline-flex' : 'none'; badge.title = global ? 'Master global' : ''; }
      const resets = document.getElementById('btn-pedidos-reset');
      if (resets) resets.style.display = global ? 'inline-flex' : 'none';
      document.getElementById('btn-aba-sistemas')?.style.setProperty('display', 'inline-flex');
      document.getElementById('btn-novo-sistema')?.style.setProperty('display', 'inline-flex');
      document.getElementById('btn-importar-guia')?.style.setProperty('display', 'inline-flex');
      document.getElementById('btn-modelos-padroes')?.style.setProperty('display', 'inline-flex');
      document.getElementById('btn-importar-ficha-pdf')?.style.setProperty('display', 'inline-flex');
      window.atualizarInterfacePapelCampanha?.(); window.atualizarGruposNavegacao?.();
      // Login novo e sessão restaurada passam pela mesma trava.
      verificarTrocaObrigatoria(user);
      garantirPerfilOAuth(user);
      atualizarContasVinculadas(user);
    } else {
      fecharOverlay('mamus-troca-senha');
      fecharOverlay('mamus-pedidos-reset');
      usuarioBloqueadoId = null;
      atualizarContasVinculadas(null);
      document.getElementById('btn-aba-sistemas')?.style.setProperty('display', 'none');
      document.getElementById('btn-novo-sistema')?.style.setProperty('display', 'none');
      document.getElementById('btn-importar-guia')?.style.setProperty('display', 'none');
      document.getElementById('btn-modelos-padroes')?.style.setProperty('display', 'none');
      document.getElementById('btn-importar-ficha-pdf')?.style.setProperty('display', 'none');
      window.atualizarGruposNavegacao?.();
      if (form) form.style.display = 'flex';
      if (status) status.style.display = 'none';
      if (mapa) mapa.style.display = 'none';
      if (upload) upload.style.display = 'none';
    }
  }

  async function getSession(){
    const supabase = client();
    return supabase ? (await supabase.auth.getSession()).data.session : null;
  }

  window.MAMUS_AUTH = {
    nickParaEmail, identificadorParaEmail, emailValido,
    fazerCadastro, fazerLogin, fazerLogout, entrarComOAuth, vincularContaOAuth, atualizarContasVinculadas, garantirPerfilOAuth, atualizarInterfaceAuth, getSession,
    abrirPedidoReset, verificarTrocaObrigatoria, abrirPedidosReset
  };
  window.nickParaEmail = nickParaEmail;
  async function exportarMeusDados(){
    const supabase=client(); const {data:{user}} = await supabase.auth.getUser(); if(!user) return popup('Entre para exportar seus dados.');
    const tabelas=[['perfil','perfis','id'],['notas','notas_pessoais','dono_id'],['diarios','sessao_diarios','user_id'],['mensagens_enviadas','mensagens_diretas','de_usuario'],['mensagens_recebidas','mensagens_diretas','para_usuario'],['campanhas_membro','campanha_membros','user_id'],['pedidos_campanha','campanha_pedidos','user_id']];
    const saida={exportado_em:new Date().toISOString(),conta:{id:user.id,email:user.email,criada_em:user.created_at,metadados:user.user_metadata}};
    for(const [nome,tabela,coluna] of tabelas){ const {data,error}=await supabase.from(tabela).select('*').eq(coluna,user.id); saida[nome]=error?{erro:'não foi possível ler agora'}:data; }
    const blob=new Blob([JSON.stringify(saida,null,2)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='mamusboard-meus-dados.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  async function excluirMinhaConta(){
    const supabase=client(); const {data:{user}} = await supabase.auth.getUser(); if(!user) return popup('Entre para excluir sua conta.');
    const senha=prompt('Excluir conta é irreversível. Digite sua senha para confirmar:'); if(!senha) return;
    if(prompt('Digite EXCLUIR para confirmar a exclusão definitiva:')!=='EXCLUIR') return popup('Exclusão cancelada.');
    const email=user.email; const {error:erroSenha}=await supabase.auth.signInWithPassword({email,password:senha}); if(erroSenha) return popup('Senha incorreta. Conta não excluída.');
    const {error}=await supabase.functions.invoke('excluir-conta',{body:{confirmacao:'EXCLUIR'}});
    if(error) return popup('Não foi possível excluir agora. Fale pelo canal de privacidade.');
    await supabase.auth.signOut(); popup('Conta excluída.'); location.reload();
  }
  window.exportarMeusDados=exportarMeusDados; window.excluirMinhaConta=excluirMinhaConta;
  window.fazerCadastro = fazerCadastro;
  window.fazerLogin = fazerLogin;
  window.fazerLogout = fazerLogout;
  window.entrarComOAuth = entrarComOAuth;
  window.vincularContaOAuth = vincularContaOAuth;
  window.atualizarInterfaceAuth = atualizarInterfaceAuth;
  window.abrirPedidoReset = abrirPedidoReset;
  window.mamusAuthModo = mamusAuthModo;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ()=>{ garantirCamposLogin(); tratarCallbackOAuth(); }, { once: true });
  } else {
    garantirCamposLogin(); tratarCallbackOAuth();
  }
})();
