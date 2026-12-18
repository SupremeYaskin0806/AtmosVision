const CACHE_NAME = 'atmosvision-v11';
const STATIC_ASSETS = [
    '/',
    '/privacy',
    '/terms',
    '/static/css/style.css',
    '/static/js/fibres.js',
    '/static/js/script.js',
    '/static/images/favicon.svg',
    '/static/images/favicon-32.png'
];

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cache) => {
                    if (cache !== CACHE_NAME) {
                        return caches.delete(cache);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') {
        return;
    }

    const url = new URL(event.request.url);
    if (
        url.origin !== self.location.origin ||
        url.pathname.startsWith('/radar_tile/') ||
        url.pathname === '/health' ||
        url.pathname.startsWith('/analytics')
    ) {
        return;
    }

    event.respondWith(
        fetch(event.request)
            .then((response) => {
                if (response && response.status === 200) {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                }
                return response;
            })
            .catch(() => caches.match(event.request, { ignoreSearch: true }))
    );
});
