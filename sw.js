// Firebase Cloud Messaging Background Service Worker (Single Authoritative Push Pipeline - Native App Behavior)
importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js');

const CACHE_NAME = 'volabs-pipd-cache-v44';
const ASSETS_TO_CACHE = [
    '/',
    '/index.html',
    '/manifest.json',
    '/icon-192.png',
    '/icon-512.png',
    '/logo.png'
];

// Inisialisasi Firebase SDK resmi di dalam Service Worker
try {
    firebase.initializeApp({
        apiKey: "AIzaSyBgYq7GQi_T8faQlHDTwiPbu--AXWmtQHE",
        authDomain: "volabs-3540a.firebaseapp.com",
        projectId: "volabs-3540a",
        storageBucket: "volabs-3540a.firebasestorage.app",
        messagingSenderId: "443981213348",
        appId: "1:443981213348:web:8ec75ee3755aa9eebfc031"
    });

    const messaging = firebase.messaging();

    // PENTING: Saat payload memiliki block `notification` / `webpush.notification` (seperti dari code.gs),
    // Firebase SW SDK SUDAH otomatis memanggil showNotification() 1x ketika app tertutup/background.
    // Maka di onBackgroundMessage kita HANYA tampilkan manual jika payload bersifat data-only (tanpa `notification`),
    // dan TIDAK menambahkan listener `push` kedua agar tidak pernah muncul 2 notifikasi di HP.
    messaging.onBackgroundMessage((payload) => {
        if (payload && payload.notification) {
            return;
        }

        const title = (payload && payload.data && payload.data.title) || 'VoLabs PIPD';
        const body = (payload && payload.data && payload.data.body) || 'Pembaruan tugas atau pengumuman.';
        const url = (payload && payload.data && payload.data.url) || '/';
        const origin = self.location.origin || 'https://volabs.vercel.app';
        const iconUrl = origin + '/icon-192.png';

        const options = {
            body: body,
            icon: iconUrl,
            badge: iconUrl,
            vibrate: [300, 150, 300],
            requireInteraction: true,
            tag: (payload && payload.data && payload.data.tag) || ('volabs-data-' + title.slice(0, 24)),
            renotify: false,
            data: { url: url }
        };

        return self.registration.showNotification(title, options);
    });
} catch (e) {
    console.warn('[Firebase SW v44] init notice:', e);
}

// Lifecycle Events
self.addEventListener('message', (event) => {
    if (event.data && event.data.action === 'skipWaiting') {
        self.skipWaiting();
    }
});

self.addEventListener('install', (e) => {
    self.skipWaiting();
    e.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS_TO_CACHE).catch(err => console.log('Cache install skip:', err));
        })
    );
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        Promise.all([
            caches.keys().then((cacheNames) => {
                return Promise.all(
                    cacheNames.map((cacheName) => {
                        if (cacheName !== CACHE_NAME) {
                            return caches.delete(cacheName);
                        }
                    })
                );
            }),
            self.clients.claim()
        ])
    );
});

self.addEventListener('fetch', (e) => {
    if (e.request.url.includes('script.google.com') ||
        e.request.url.includes('exec') ||
        e.request.url.includes('action=') ||
        e.request.url.includes('firestore.googleapis.com') ||
        e.request.method !== 'GET') {
        return;
    }

    if (e.request.mode === 'navigate') {
        e.respondWith(
            fetch(e.request).catch(async () => {
                const cache = await caches.open(CACHE_NAME);
                return (await cache.match('/index.html')) || (await cache.match('./index.html'));
            })
        );
        return;
    }

    e.respondWith(
        caches.match(e.request).then((cachedResponse) => {
            const fetchPromise = fetch(e.request).then((networkResponse) => {
                if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
                    const responseToCache = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(e.request, responseToCache);
                    });
                }
                return networkResponse;
            }).catch(() => {});
            return cachedResponse || fetchPromise;
        })
    );
});

// Notification Click Handler (untuk notifikasi lokal & fokus tab yang sudah terbuka)
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const rawData = event.notification.data || {};
    const fcmLink = rawData.FCM_MSG && (rawData.FCM_MSG.fcmOptions?.link || rawData.FCM_MSG.data?.url || rawData.FCM_MSG.notification?.click_action);
    const targetUrl = fcmLink || rawData.url || '/';

    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
            for (const client of clientList) {
                if (client.url && 'focus' in client) {
                    client.postMessage({ action: 'navigateFromNotif', url: targetUrl });
                    return client.focus();
                }
            }
            if (clients.openWindow) {
                return clients.openWindow(targetUrl);
            }
        })
    );
});
