/* global self */
// Service Worker mínimo para habilitar instalação PWA no navegador.
// Por conformidade com a LGPD, NENHUMA resposta (especialmente /api/*) é armazenada em cache.

self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
    // Pass-through intencional: mantém todas as requisições indo direto para a rede.
});
