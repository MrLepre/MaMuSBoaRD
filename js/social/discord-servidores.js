// MaMuSBoaRD — sugestões por servidor Discord em comum (escopo guilds).
// Opt-in: só busca servidores após o usuário autorizar no Discord.
// provider_token é usado uma vez, no navegador, e nunca é salvo.
(function(global){
  'use strict';
  const client = () => global.MAMUS_SUPABASE || null;
  const esc = v => typeof global.escaparHTML === 'function'
    ? global.escaparHTML(v ?? '')
    : String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let sincronizando = null;
  let ultimoTokenVisto = '';

  function elementos(){
    return {
      lista: document.getElementById('discord-sugestoes-lista'),
      status: document.getElementById('discord-sugestoes-status'),
      autorizar: document.getElementById('discord-autorizar-servidores'),
      desligar: document.getElementById('discord-desligar-sugestoes')
    };
  }
  function definirStatus(texto){
    const {status} = elementos();
    if (status) status.textContent = texto || '';
  }

  async function sessaoAtual(){
    const sb = client(); if (!sb) return null;
    try { return (await sb.auth.getSession()).data.session || null; }
    catch(e){ return null; }
  }
  function temDiscord(user){
    return (user?.identities || []).some(i => i.provider === 'discord');
  }

  async function sincronizarServidoresDiscord(session){
    const sb = client();
    const token = session?.provider_token || '';
    const user = session?.user;
    if (!sb || !token || !user || !temDiscord(user)) return false;
    if (token === ultimoTokenVisto) return true;
    if (sincronizando) return sincronizando;
    sincronizando = (async () => {
      try {
        const resp = await fetch('https://discord.com/api/users/@me/guilds', {
          headers: { Authorization: 'Bearer ' + token }
        });
        if (!resp.ok) return false; // sem escopo guilds: não quebra login
        const guilds = await resp.json();
        if (!Array.isArray(guilds)) return false;
        const servidores = guilds
          .filter(g => g && /^[0-9]{5,25}$/.test(String(g.id)) && String(g.name || '').trim())
          .slice(0, 200)
          .map(g => ({ id: String(g.id), name: String(g.name).trim().slice(0, 120) }));
        const { error } = await sb.rpc('salvar_discord_servidores', { p_servidores: servidores });
        if (error) { console.warn('[Discord] servidores não salvos:', error); return false; }
        ultimoTokenVisto = token;
        try { sessionStorage.setItem('mamus_discord_guilds_ok', '1'); } catch(e) {}
        return true;
      } catch(e) {
        console.warn('[Discord] falha ao ler servidores:', e);
        return false;
      } finally { sincronizando = null; }
    })();
    return sincronizando;
  }

  async function autorizarServidoresDiscord(){
    const sb = client(); if (!sb) return;
    const session = await sessaoAtual();
    if (!session?.user) return global.mostrarPopup?.('Entre na sua conta antes de autorizar o Discord.');
    definirStatus('Abrindo o Discord para autorizar a leitura dos seus servidores…');
    // Reautentica a mesma identidade pedindo guilds; linkIdentity falharia
    // se o Discord já estiver vinculado.
    const url = new URL(global.location.href);
    url.search = ''; url.hash = ''; url.searchParams.set('auth', 'oauth');
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'discord',
      options: { redirectTo: url.toString(), scopes: 'identify email guilds' }
    });
    if (error) definirStatus('Não foi possível abrir o Discord agora. Tente de novo.');
  }

  async function desligarSugestoesDiscord(){
    const sb = client(); const session = await sessaoAtual();
    if (!sb || !session?.user) return;
    if (!global.confirm('Desligar sugestões do Discord? Seus servidores salvos serão apagados do MaMuSBoaRD.')) return;
    const { error } = await sb.from('discord_servidores_usuario').delete().eq('user_id', session.user.id);
    if (error) return definirStatus('Não foi possível apagar agora. Tente de novo.');
    try { sessionStorage.removeItem('mamus_discord_guilds_ok'); } catch(e) {}
    ultimoTokenVisto = '';
    global.mostrarPopup?.('Sugestões do Discord desligadas e servidores apagados.');
    carregarSugestoesDiscord();
  }

  function renderizar(itens){
    const {lista} = elementos(); if (!lista) return;
    if (!itens.length) {
      lista.innerHTML = '<p class="texto-vazio">Ninguém dos seus servidores do Discord está no MaMuSBoaRD ainda. Quando um amigo vincular o Discord, ele aparece aqui.</p>';
      return;
    }
    lista.innerHTML = itens.map(p => `
      <div class="social-user-row">
        <div class="social-user-info" data-discord-perfil="${esc(p.id)}" role="button" tabindex="0">
          <strong>${esc(p.display_name || p.username)}</strong>
          <small>@${esc(p.username)} · servidor em comum: ${esc(p.servidor_comum)}${Number(p.servidores_comuns) > 1 ? ` (+${Number(p.servidores_comuns) - 1})` : ''}</small>
        </div>
        ${p.solicitacao_pendente
          ? '<span class="social-badge">PENDENTE</span>'
          : `<button type="button" class="btn-secundario btn-social" data-discord-adicionar="${esc(p.id)}">Adicionar amigo</button>`}
      </div>`).join('');
    lista.querySelectorAll('[data-discord-adicionar]').forEach(btn =>
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        await global.enviarSolicitacaoAmizade?.(btn.dataset.discordAdicionar);
        carregarSugestoesDiscord();
      }));
    lista.querySelectorAll('[data-discord-perfil]').forEach(el =>
      el.addEventListener('click', () => global.abrirPerfilPublico?.(el.dataset.discordPerfil)));
  }

  async function carregarSugestoesDiscord(){
    const sb = client(); const {lista, autorizar, desligar} = elementos();
    if (!sb || !lista) return;
    const session = await sessaoAtual();
    if (!session?.user) {
      lista.innerHTML = '<p class="texto-vazio">Entre para ver quem dos seus servidores do Discord já está aqui.</p>';
      if (autorizar) autorizar.style.display = 'none';
      if (desligar) desligar.style.display = 'none';
      return;
    }
    await sincronizarServidoresDiscord(session);
    const vinculado = temDiscord(session.user);
    const { data: meus, error: erroMeus } = await sb
      .from('discord_servidores_usuario').select('guild_id').eq('user_id', session.user.id).limit(1);
    if (erroMeus) {
      lista.innerHTML = '<p class="texto-vazio">Sugestões do Discord ainda estão sendo ativadas. Tente de novo em instantes.</p>';
      definirStatus('');
      if (autorizar) autorizar.style.display = '';
      if (desligar) desligar.style.display = 'none';
      return;
    }
    const autorizou = Array.isArray(meus) && meus.length > 0;
    if (autorizar) {
      autorizar.style.display = '';
      autorizar.textContent = !vinculado
        ? 'Vincular Discord e autorizar servidores'
        : (autorizou ? 'Atualizar meus servidores do Discord' : 'Autorizar servidores do Discord');
    }
    if (desligar) desligar.style.display = autorizou ? '' : 'none';
    if (!vinculado) {
      lista.innerHTML = '<p class="texto-vazio">Vincule o Discord e autorize a leitura dos seus servidores para encontrar gente da sua comunidade aqui. Só guardamos nome e ID dos servidores, e você pode apagar quando quiser.</p>';
      definirStatus('');
      return;
    }
    if (!autorizou) {
      lista.innerHTML = '<p class="texto-vazio">Discord vinculado, mas os servidores ainda não foram autorizados. Toque em “Autorizar servidores do Discord” para liberar as sugestões.</p>';
      definirStatus('');
      return;
    }
    definirStatus('Servidores do Discord autorizados. Só nome e ID ficam salvos; desligue quando quiser.');
    const { data, error } = await sb.rpc('sugestoes_discord_servidores');
    if (error) {
      lista.innerHTML = '<p class="texto-vazio">Não foi possível carregar as sugestões agora.</p>';
      return;
    }
    renderizar(Array.isArray(data) ? data : []);
  }

  function iniciar(){
    const sb = client(); if (!sb) return;
    sb.auth.onAuthStateChange?.((_evento, session) => {
      if (session?.provider_token) {
        sincronizarServidoresDiscord(session).then(ok => { if (ok) carregarSugestoesDiscord(); });
      }
    });
    sessaoAtual().then(session => {
      if (session?.provider_token) sincronizarServidoresDiscord(session);
    });
  }

  global.carregarSugestoesDiscord = carregarSugestoesDiscord;
  global.autorizarServidoresDiscord = autorizarServidoresDiscord;
  global.desligarSugestoesDiscord = desligarSugestoesDiscord;
  global.MAMUS_DISCORD_SERVIDORES = { carregarSugestoesDiscord, sincronizarServidoresDiscord };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar, {once:true});
  else iniciar();
})(window);
