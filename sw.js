// Ávido: guarda o app no aparelho para abrir sem internet.
const CACHE = 'avido-v105';
const SHELL = ['./', 'index.html', 'clima.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon.ico', 'favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Página: tenta a versão nova primeiro; sem internet, usa a guardada
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put('index.html', copy)); return r; })
      .catch(() => caches.match('index.html')));
    return;
  }
  // Arquivos do próprio app e fontes: usa o guardado e atualiza em segundo plano
  if (url.origin === location.origin && url.pathname.endsWith('/sazonal.json')) return; // calendário sempre direto da internet
  if (url.origin === location.origin || url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com') {
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; }).catch(() => hit);
      return hit || net;
    }));
  }
  // Rádios, podcasts e buscas passam direto pela internet
});

// Toque no aviso de episódio novo: abre o Ávido no podcast
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const pod = e.notification.data && e.notification.data.pod;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const win = list.find(c => 'focus' in c);
    if (win) { if (pod) win.postMessage({ openPod: pod }); return win.focus(); }
    return self.clients.openWindow('./' + (pod ? '?pod=' + encodeURIComponent(pod) : ''));
  }));
});
