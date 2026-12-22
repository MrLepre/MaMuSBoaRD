(function (global) {
  'use strict';
  let campanhaCarregadaId = null;
  let carregando = false;
  function cliente() { return global.supabaseClient || null; }
  function campanhaId() {
    try { return typeof global.obterCampanhaIdAtual === 'function' ? global.obterCampanhaIdAtual() : null; }
    catch (_) { return null; }
  }
  function escapar(texto) {
    if (typeof global.escaparHTML === 'function') return global.escaparHTML(String(texto ?? ''));
    return String(texto ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function meuNick() {
    const el = document.getElementById('user-nick-display');
    return (el?.innerText || '').trim() || 'Jogador';
  }
  function horaFormatada(iso) {
    try { return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
    catch (_) { return ''; }
  }
  function renderizar(mensagens) {
    const lista = document.getElementById('chat-lista');
    if (!lista) return;
    if (!mensagens.length) {
      lista.innerHTML = '<div class="estado-galeria">Nenhuma mensagem ainda. Puxe a conversa da mesa!</div>';
      return;
    }
    const meuId = global.usuarioAtualId || null;
    lista.innerHTML = mensagens.map((m) => {
      const minha = meuId && m.autor_id === meuId;
      return '<div class="chat-msg' + (minha ? ' minha' : '') + '">' +
        '<div class="chat-msg-meta"><strong>' + escapar(m.autor_nick || 'Jogador') + '</strong><span>' + horaFormatada(m.criado_em) + '</span></div>' +
        '<div class="chat-msg-texto">' + escapar(m.texto) + '</div></div>';
    }).join('');
    lista.scrollTop = lista.scrollHeight;
  }
  function estadoVazio(texto) {
    const lista = document.getElementById('chat-lista');
    if (lista) lista.innerHTML = '<div class="estado-galeria">' + escapar(texto) + '</div>';
  }
  async function carregar(forcar = false) {
    const supabase = cliente();
    const id = campanhaId();
    if (!supabase) return;
    if (!id) { campanhaCarregadaId = null; estadoVazio('Faça login e selecione uma campanha para conversar com a mesa.'); return; }
    if (!forcar && campanhaCarregadaId === id) return;
    if (carregando) return;
    carregando = true;
    try {
      const { data, error } = await supabase.from('campanha_mensagens')
        .select('id,autor_id,autor_nick,texto,criado_em')
        .eq('campanha_id', id).order('criado_em', { ascending: false }).limit(100);
      if (error) throw error;
      campanhaCarregadaId = id;
      renderizar((data || []).slice().reverse());
    } catch (err) {
      console.error('Erro ao carregar chat da campanha:', err);
      estadoVazio('Não foi possível carregar o chat desta campanha.');
    } finally { carregando = false; }
  }
  async function enviar() {
    const supabase = cliente();
    const id = campanhaId();
    const campo = document.getElementById('chat-texto');
    if (!supabase || !campo) return;
    if (!id) { if (typeof global.mostrarPopup === 'function') global.mostrarPopup('Selecione uma campanha antes de enviar mensagem.'); return; }
    const texto = campo.value.trim();
    if (!texto) return;
    const { data: { session } } = await supabase.auth.getSession();
    const autorId = session?.user?.id || global.usuarioAtualId;
    if (!autorId) { if (typeof global.mostrarPopup === 'function') global.mostrarPopup('Faça login para enviar mensagem.'); return; }
    campo.value = '';
    const { error } = await supabase.from('campanha_mensagens').insert({
      campanha_id: id, autor_id: autorId, autor_nick: meuNick(), texto: texto.slice(0, 2000)
    });
    if (error) {
      console.error('Erro ao enviar mensagem:', error);
      campo.value = texto;
      if (typeof global.mostrarPopup === 'function') global.mostrarPopup('❌ Não foi possível enviar a mensagem.');
      return;
    }
    await carregar(true);
    try { global.MAMUS_REALTIME?.send?.('chat_nova_mensagem', { campanha_id: id }); } catch (_) {}
  }
  function aoReceberNovaMensagem() {
    const aba = global.MAMUS_STATE?.ui?.currentTab;
    if (aba === 'galeria') carregar(true);
    else campanhaCarregadaId = null;
  }
  global.carregarChatCampanha = carregar;
  global.enviarMensagemChat = enviar;
  global.chatAoReceberNovaMensagem = aoReceberNovaMensagem;
  global.MAMUS_CHAT = Object.freeze({ carregar, enviar, aoReceberNovaMensagem });
})(window);
