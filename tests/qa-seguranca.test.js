/* Varredura de seguranca 28/12/2026: XSS onclick, CDN, realtime,
   SQL corretivo e allowlist do Pages. */
const fs = require('fs');
const assert = require('assert');
const vm = require('vm');
const ler = p => fs.readFileSync(p, 'utf8');

const social = ler('js/social/social.js');
const tabletop = ler('js/tabletop/tabletop.js');
const realtime = ler('js/realtime.js');
const index = ler('index.html');
const fichaGen = ler('ficha-generica.html');
const fichaEter = ler('ficha-eter-brasas.html');
const sql = ler('sql-seguranca-varredura-2026-12-28.sql');
const pages = ler('.github/workflows/pages.yml');

// 1) Nome de usuario fora de onclick (esc() vira &#039;, o navegador
//    decodifica antes do JS e a aspa fecha a string: XSS).
assert.ok(!/onclick="[^"]*display_name/.test(social), 'display_name fora de onclick');
assert.ok(!/onclick="[^"]*esc\(nome\)/.test(social), 'nome da conversa fora de onclick');
assert.ok(social.includes('data-ver-mesas='), 'ver mesas via data-id');
assert.ok(social.includes('data-mensagem-direta='), 'mensagem via listener');
assert.ok(social.includes('data-conversa-id='), 'conversa via data-id');
assert.ok((social.match(/addEventListener\('click'/g) || []).length >= 3, 'listeners ligados');

// 2) Galeria do token: URL escapada, so https, sem onclick com URL.
assert.ok(!tabletop.includes("selecionarImgToken('${img.url}'"), 'url fora do onclick');
assert.ok(!tabletop.includes('<img src="${img.url}"'), 'img src escapado');
assert.ok(tabletop.includes('urlImagemHttpsSegura'), 'validador https da galeria');
assert.ok(tabletop.includes("u.protocol === 'https:'"), 'so https');

// 3) Sem CDN flutuante: supabase-js vendorado em versao exata.
for (const [nome, html] of [['index', index], ['ficha-generica', fichaGen], ['ficha-eter', fichaEter]]) {
  assert.ok(!html.includes('cdn.jsdelivr.net'), nome + ' sem CDN');
  assert.ok(html.includes('js/vendor/supabase-2.121.0.js'), nome + ' vendor local');
  assert.ok(html.includes('name="referrer" content="no-referrer"'), nome + ' referrer');
  assert.ok(html.includes('Content-Security-Policy'), nome + ' CSP');
  assert.ok(html.includes("object-src 'none'"), nome + ' CSP object-src');
  assert.ok(html.includes("base-uri 'self'"), nome + ' CSP base-uri');
  assert.ok(!html.includes("script-src 'self' 'unsafe-inline' https:"), nome + ' CSP sem script externo');
}
assert.ok(fs.existsSync('js/vendor/supabase-2.121.0.js'), 'vendor existe');
assert.ok(fs.existsSync('js/vendor/supabase-LICENSE.txt'), 'licenca do vendor');
assert.ok(ler('service-worker.js').includes('js/vendor/supabase-2.121.0.js'), 'vendor no shell do SW');

// 4) Realtime: comportamento real do modulo (vm), nao so texto.
const handlers = {};
const enviados = [];
const ctx = { console, setTimeout, URL, document: { getElementById: () => null } };
ctx.window = ctx;
ctx.obterCampanhaIdAtual = () => 'camp-1';
const chamadas = [];
for (const fn of ['exibirMapaNaTela', 'abrirImagemMestre', 'criarEfeitoPing', 'registrarRolagemHistorico', 'chatAoReceberNovaMensagem', 'centralAdicionarAtividade', 'mostrarPopup', 'atualizarStatusConexao']) {
  ctx[fn] = (...a) => chamadas.push([fn, ...a]);
}
vm.createContext(ctx);
vm.runInContext(realtime, ctx);
const canalFake = {
  on(tipo, filtro, cb) { handlers[filtro.event] = cb; return this; },
  subscribe(cb) { cb('SUBSCRIBED'); },
  send(msg) { enviados.push(msg); return Promise.resolve('ok'); }
};
(async () => {
  await ctx.MAMUS_REALTIME.connect({ channel: () => canalFake, removeChannel: async () => {} });
  const dispara = (evento, payload) => handlers[evento]({ payload });

  // sem campanha_id: rejeita (era o furo)
  dispara('novo_mapa', { url: 'https://x.example/mapa.png' });
  dispara('chat_nova_mensagem', {});
  // campanha errada: rejeita
  dispara('novo_mapa', { campanha_id: 'camp-2', url: 'https://x.example/mapa.png' });
  assert.strictEqual(chamadas.filter(c => c[0] === 'exibirMapaNaTela').length, 0, 'mapa sem/outra campanha rejeitado');
  assert.strictEqual(chamadas.filter(c => c[0] === 'chatAoReceberNovaMensagem').length, 0, 'chat sem campanha rejeitado');

  // campanha certa + https: aceita; http/javascript: rejeita
  dispara('novo_mapa', { campanha_id: 'camp-1', url: 'https://x.example/mapa.png' });
  dispara('novo_mapa', { campanha_id: 'camp-1', url: 'http://x.example/mapa.png' });
  dispara('galeria_mostrar_imagem', { campanha_id: 'camp-1', url: 'javascript:alert(1)', nome: 'x' });
  assert.strictEqual(chamadas.filter(c => c[0] === 'exibirMapaNaTela').length, 1, 'mapa https da campanha aceito');
  assert.strictEqual(chamadas.filter(c => c[0] === 'abrirImagemMestre').length, 0, 'imagem javascript: rejeitada');

  // ping fora do intervalo e limitado; tipo errado rejeitado
  dispara('vtt_ping', { campanha_id: 'camp-1', x: 9999, y: -5 });
  dispara('vtt_ping', { campanha_id: 'camp-1', x: 'abc', y: 10 });
  const pings = chamadas.filter(c => c[0] === 'criarEfeitoPing');
  assert.strictEqual(pings.length, 1, 'ping invalido rejeitado');
  assert.deepStrictEqual(pings[0].slice(1), [100, 0], 'ping limitado a 0..100');

  // send injeta campanha_id; sem campanha nao envia
  await ctx.MAMUS_REALTIME.send('galeria_mostrar_imagem', { url: 'https://x.example/a.png' });
  assert.strictEqual(enviados[0].payload.campanha_id, 'camp-1', 'send injeta campanha_id');
  ctx.obterCampanhaIdAtual = () => null;
  await ctx.MAMUS_REALTIME.send('chat_nova_mensagem', {});
  assert.strictEqual(enviados.length, 1, 'sem campanha nao envia');

  // 5) SQL corretivo: pecas obrigatorias presentes e idempotentes.
  for (const trecho of [
    'revoke select on table public.fichas from anon',
    'revoke execute on function public.concluir_troca_senha() from public, anon',
    'revoke execute on function public.recusar_reset_senha(uuid) from public, anon',
    "where id in ('galeria','galeria-privada','sessao-notas')",
    'allowed_mime_types',
    'file_size_limit = 12582912',
    'Mestre gerencia galeria privada da campanha',
    'Posts de mesa publica procurando',
    'Membro confirma presenca',
    'proteger_dm_imutavel',
    'proteger_solicitacao_amizade',
    'proteger_pedido_campanha',
    'realtime.messages',
    "extension = 'broadcast'",
    'drop policy if exists "Galeria pública para jogadores"'
  ]) assert.ok(sql.includes(trecho), 'SQL contem: ' + trecho);
  assert.ok(!sql.includes("'image/svg+xml'"), 'SQL sem svg nos buckets corrigidos');
  const sqlSemComentario = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  assert.ok(!/using\s*\(\s*true\s*\)/.test(sqlSemComentario), 'SQL sem policy using(true)');

  // 5b) Upload: pasta da galeria sem path traversal.
  const app = ler('app.js');
  assert.ok(app.includes(".replace(/\\.{2,}/g, '')"), 'pasta sem ..');
  assert.ok(fs.existsSync('.gitignore') && ler('.gitignore').includes('.env'), '.gitignore cobre .env');

  // 6) Pages: allowlist, nada de publicar a raiz inteira.
  assert.ok(pages.includes('path: _site'), 'artefato e _site');
  assert.ok(!/path:\s*\.\s*$/m.test(pages), 'nao publica raiz');
  for (const trecho of ['cp index.html style.css app.js manifest.json service-worker.js',
                        'cp ficha-*.html', 'cp -r js assets guias tabletop']) {
    assert.ok(pages.includes(trecho), 'allowlist contem: ' + trecho);
  }

  console.log('qa-seguranca ok');
})().catch(e => { console.error(e); process.exit(1); });
