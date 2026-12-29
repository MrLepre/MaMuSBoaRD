/* MaMuSBoaRD service worker - design-v15.
   Network-first de verdade: toda requisicao same-origin GET vai a rede
   com cache:'no-cache' (revalida, nunca serve index/app velhos do HTTP
   cache). Cache e so fallback offline. skipWaiting + clients.claim +
   mensagem SKIP_WAITING: usuario antigo recebe a versao nova sem
   Ctrl+Shift+R. */
const CACHE_NAME = 'mamus-cache-v139';
const VERSAO = 'design-v15';
const SHELL = ['./','./index.html?v='+VERSAO,'./style.css?v='+VERSAO,'./app.js?v='+VERSAO,'./manifest.json','./js/core/state.js','./js/core/bootstrap.js','./js/vendor/supabase-2.121.0.js','./js/core/supabase.js','./js/realtime.js','./js/auth/auth.js','./js/campaigns/campaigns.js','./js/systems/systems.js','./js/systems/importador-guia.js','./js/systems/modelos-padroes.js','./js/systems/importador-ficha-pdf.js','./js/systems/guia-srd-dnd.js','./js/characters/characters.js','./js/tabletop/tabletop.js','./js/systems-modules/registry.js','./js/systems-modules/world-trigger.js','./js/social/social.js','./js/social/discord-servidores.js','./js/notas/cofre.js','./js/onboarding/onboarding.js','./js/nav/nav.js','./js/mapa-mobile/mapa-mobile.js'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(SHELL.map(u => cache.add(new Request(u, {cache:'no-cache'}))));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  event.respondWith(fetch(req, {cache:'no-cache'}).then(resp => {
    if (resp && resp.ok) {
      const copy = resp.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(req, copy)).catch(() => {});
    }
    return resp;
  }).catch(() => caches.match(req, {ignoreSearch:true})
    .then(cached => cached || caches.match('./index.html', {ignoreSearch:true}))));
});
