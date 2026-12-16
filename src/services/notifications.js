// Notification Service for VoLABS PIPD
// Supports:
// 1. Firebase Firestore Real-Time Broadcasts & Announcements (Pengumuman Sistem)
// 2. Studio Task Assignment & Deadline Alerts (Notifikasi Tugas Editor & Upload)
// 3. Web Push API / Service Worker Background Notifications with FCM VAPID Key

import firebase from 'firebase/compat/app';
import 'firebase/compat/messaging';
import { db, FIREBASE_CONFIG } from './firebase.js';
import { state } from '../store/state.js';
import { showCustomDialog } from '../utils/dialog.js';

let notificationSound = null;
let lastKnownTaskIds = new Set();
let broadcastListenerActive = false;
let tasksListenerActive = false;
let messagingInstance = null;
let liveBroadcastsList = [];
let syncedNotifPrefs = {
    dismissedIds: JSON.parse(localStorage.getItem('volabs_dismissed_notifs') || '[]'),
    dismissedBefore: parseInt(localStorage.getItem('volabs_dismissed_notifs_time') || '0', 10) || 0,
    lastReadAt: parseInt(localStorage.getItem('volabs_notif_last_read') || '0', 10) || 0,
    unreadIds: JSON.parse(localStorage.getItem('volabs_notif_unread_ids') || '[]')
};
let activePrefsUnsubscribe = null;
let activePrefsUserKey = '';
let isInitialBroadcastSnapshot = true;
let isInitialTaskSnapshot = true;
let hasLoadedBroadcastsSnapshot = false;
let activeFcmToken = null;
const recentToastTimestamps = new Map();

function toTimestampMs(val) {
    if (!val) return 0;
    if (typeof val === 'number' && !Number.isNaN(val)) return val;
    if (typeof val.toMillis === 'function') return val.toMillis();
    if (typeof val === 'object' && typeof val.seconds === 'number') return val.seconds * 1000;
    const parsed = new Date(val).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
}

function normalizeIdentity(str) {
    return String(str || '').toLowerCase().replace(/['’`]/g, "'").replace(/[^a-z0-9]/g, '').trim();
}

function isTaskAssignedToCurrentUser(task, user) {
    if (!task || !user) return false;
    const assignedRaw = task.editorName || task.editor || task.assignedEditor || task.assignedTo || '';
    const assignedNorm = normalizeIdentity(assignedRaw);
    if (!assignedNorm) return false;
    const myNameNorm = normalizeIdentity(user.namaLengkap || user.nama || '');
    const myUserNorm = normalizeIdentity(user.username || user.nim || '');
    return assignedNorm === myNameNorm || (myUserNorm && assignedNorm === myUserNorm);
}

export function getUserNotifPrefKey() {
    if (!state.currentUser) return '';
    const raw = state.currentUser.username || state.currentUser.nim || state.currentUser.namaLengkap || '';
    return String(raw).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

export function syncUserNotifPrefs() {
    const userKey = getUserNotifPrefKey();
    if (!db || !userKey) return;
    if (activePrefsUserKey === userKey && activePrefsUnsubscribe) return;

    if (activePrefsUnsubscribe) {
        try { activePrefsUnsubscribe(); } catch (e) {}
        activePrefsUnsubscribe = null;
    }
    activePrefsUserKey = userKey;

    try {
        activePrefsUnsubscribe = db.collection('user_notif_prefs').doc(userKey).onSnapshot((doc) => {
            if (doc.exists && doc.data()) {
                const data = doc.data();
                const remoteIds = Array.isArray(data.dismissedIds) ? data.dismissedIds : [];
                const remoteBefore = Number(data.dismissedBefore || 0);
                const remoteReadAt = Number(data.lastReadAt || 0);
                const remoteUnreadIds = Array.isArray(data.unreadIds) ? data.unreadIds : [];
                syncedNotifPrefs = {
                    dismissedIds: remoteIds.slice(-300),
                    dismissedBefore: remoteBefore,
                    lastReadAt: Math.max(remoteReadAt, syncedNotifPrefs.lastReadAt || 0),
                    unreadIds: remoteUnreadIds.slice(-150)
                };
                localStorage.setItem('volabs_dismissed_notifs', JSON.stringify(syncedNotifPrefs.dismissedIds));
                localStorage.setItem('volabs_dismissed_notifs_time', String(syncedNotifPrefs.dismissedBefore));
                localStorage.setItem('volabs_notif_last_read', String(syncedNotifPrefs.lastReadAt));
                localStorage.setItem('volabs_notif_unread_ids', JSON.stringify(syncedNotifPrefs.unreadIds));
            } else {
                const preservedReadAt = syncedNotifPrefs.lastReadAt || 0;
                if (!preservedReadAt) {
                    syncedNotifPrefs = { dismissedIds: [], dismissedBefore: 0, lastReadAt: 0, unreadIds: [] };
                    localStorage.setItem('volabs_dismissed_notifs', '[]');
                    localStorage.setItem('volabs_dismissed_notifs_time', '0');
                    localStorage.setItem('volabs_notif_last_read', '0');
                    localStorage.setItem('volabs_notif_unread_ids', '[]');
                }
            }
            refreshNotificationCenterIfOpen();
        }, (err) => console.log("Notif prefs sync notice:", err));
    } catch (e) {
        console.warn("syncUserNotifPrefs error:", e);
    }
}

async function persistUserNotifPrefs() {
    localStorage.setItem('volabs_dismissed_notifs', JSON.stringify(syncedNotifPrefs.dismissedIds.slice(-300)));
    localStorage.setItem('volabs_dismissed_notifs_time', String(syncedNotifPrefs.dismissedBefore || 0));
    localStorage.setItem('volabs_notif_last_read', String(syncedNotifPrefs.lastReadAt || 0));
    localStorage.setItem('volabs_notif_unread_ids', JSON.stringify((syncedNotifPrefs.unreadIds || []).slice(-150)));

    const userKey = getUserNotifPrefKey();
    if (db && userKey) {
        try {
            await db.collection('user_notif_prefs').doc(userKey).set({
                dismissedIds: syncedNotifPrefs.dismissedIds.slice(-300),
                dismissedBefore: syncedNotifPrefs.dismissedBefore || 0,
                lastReadAt: syncedNotifPrefs.lastReadAt || 0,
                unreadIds: (syncedNotifPrefs.unreadIds || []).slice(-150),
                updatedAt: new Date().toISOString()
            }, { merge: true });
        } catch (e) {
            console.warn("Persist user notif prefs notice:", e);
        }
    }
}

export function resetNotifPrefsOnLogout() {
    if (activePrefsUnsubscribe) {
        try { activePrefsUnsubscribe(); } catch (e) {}
        activePrefsUnsubscribe = null;
    }
    activePrefsUserKey = '';
    syncedNotifPrefs = { dismissedIds: [], dismissedBefore: 0, lastReadAt: 0, unreadIds: [] };
    lastKnownTaskIds = new Set();
    isInitialBroadcastSnapshot = true;
    isInitialTaskSnapshot = true;
    localStorage.removeItem('volabs_dismissed_notifs');
    localStorage.removeItem('volabs_dismissed_notifs_time');
    localStorage.removeItem('volabs_notif_last_read');
    localStorage.removeItem('volabs_notif_unread_ids');
    localStorage.removeItem('volabs_notified_task_ids');
    localStorage.removeItem('volabs_seen_broadcasts');
    updateNotificationBadges(0);
}

// Play sound safely
export function playNotificationTone() {
    try {
        if (!notificationSound) {
            // Web Audio API beep sound without external audio files
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
            osc.frequency.setValueAtTime(880, ctx.currentTime + 0.1); // A5
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.35);
        }
    } catch (e) {
        // AudioContext may be restricted before user gesture
    }
}

// Show native Android / System notification (muncul di Notification Bar / Tray HP)
export function showBrowserNotification(title, options = {}) {
    if ('Notification' in window && Notification.permission === 'granted') {
        const origin = window.location.origin || '';
        const notifOptions = {
            icon: origin + '/icon-192.png',
            badge: origin + '/icon-192.png',
            image: options.image || undefined,
            vibrate: [200, 100, 200, 100, 200],
            requireInteraction: true,
            tag: options.tag || 'volabs-notification-' + Date.now(),
            renotify: true,
            silent: false,
            ...options
        };

        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.ready.then(reg => {
                if (reg && reg.showNotification) {
                    reg.showNotification(title, notifOptions).catch(err => {
                        console.warn("SW showNotification fallback to new Notification:", err);
                        try { new Notification(title, notifOptions); } catch (e) { }
                    });
                } else {
                    try { new Notification(title, notifOptions); } catch (e) { }
                }
            }).catch(() => {
                try { new Notification(title, notifOptions); } catch (e) { }
            });
        } else {
            try { new Notification(title, notifOptions); } catch (e) { }
        }
    }
}

// Request Notification Permission & Generate FCM Token
export const FIREBASE_VAPID_KEY = (import.meta.env && import.meta.env.VITE_FIREBASE_VAPID_KEY) || "BJIPx34xou1o0w5WWt20o5P_cnceWg5rc7jHRierjKg7FGcLpTW0eN0ZUC7Y58PwO7VE6JRn6IO8DDnRj9DNyIc";

export async function requestNotificationPermission() {
    if (!('Notification' in window)) {
        return 'unsupported';
    }
    try {
        const previousPermission = Notification.permission;
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
            if (previousPermission !== 'granted') {
                showInAppToast('Notifikasi Berhasil Diaktifkan!', 'Anda akan menerima pemberitahuan tugas & pengumuman.', 'success');
            }
            // Ambil token FCM dan simpan ke Firestore untuk user yang login
            await initializeFcmToken();
        }
        return permission;
    } catch (e) {
        console.warn("Notification request permission notice:", e);
        return Notification.permission;
    }
}

// Inisialisasi token FCM Web Push (Dengan Dual Pipeline: Firebase Messaging + Native PushManager Fallback)
export async function initializeFcmToken() {
    try {
        let swRegistration = null;
        if ('serviceWorker' in navigator) {
            swRegistration = await navigator.serviceWorker.ready;
        }

        let token = null;

        if (firebase.messaging.isSupported()) {
            if (!messagingInstance) {
                messagingInstance = firebase.messaging();
            }

            token = await messagingInstance.getToken({
                vapidKey: FIREBASE_VAPID_KEY,
                serviceWorkerRegistration: swRegistration
            });

            // Handle foreground messages dari FCM (Hanya jika user sudah login)
            messagingInstance.onMessage((payload) => {
                if (!state.currentUser) return;
                console.log("FCM Foreground Message received:", payload);
                const title = (payload.notification && payload.notification.title) || (payload.data && payload.data.title) || 'VoLabs PIPD';
                const body = (payload.notification && payload.notification.body) || (payload.data && payload.data.body) || 'Pembaruan sistem baru.';
                const targetUrl = (payload.data && payload.data.url) || '/';
                showInAppToast(title, body, 'info', () => {
                    navigateToTargetFromNotif(targetUrl);
                });
            });
        }

        // Native PushManager fallback jika FCM getToken null
        if (!token && swRegistration && swRegistration.pushManager) {
            try {
                const sub = await swRegistration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: urlBase64ToUint8Array(FIREBASE_VAPID_KEY)
                });
                if (sub) {
                    token = JSON.stringify(sub);
                    console.log("Native Push Subscription berhasil:", token.substring(0, 20) + "...");
                }
            } catch (nativeErr) {
                console.warn("Native pushManager subscription notice:", nativeErr);
            }
        }

        if (token) {
            activeFcmToken = token;
            console.log("FCM / Push Device Token siap:", token.substring(0, 15) + "...");
            await saveUserDeviceInfo(token);
        } else {
            activeFcmToken = null;
            saveUserDeviceInfo(null);
        }

        return token;
    } catch (err) {
        console.warn("FCM getToken notice:", err);
        saveUserDeviceInfo(null);
        return null;
    }
}

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

// Save device info & FCM token ONLY for logged-in user (prevent anon/stale account leaks)
async function saveUserDeviceInfo(fcmToken = null) {
    if (!db || !state.currentUser) return;
    try {
        const deviceKey = String(state.currentUser.username || state.currentUser.nim || state.currentUser.namaLengkap || '').trim();
        if (!deviceKey) return;

        const payload = {
            username: state.currentUser.username || state.currentUser.nim || 'user',
            nim: state.currentUser.nim || '',
            nama: state.currentUser.namaLengkap || state.currentUser.nama || '',
            role: state.currentUser.role || 'Mahasiswa',
            isLoggedIn: true,
            notificationPermission: Notification.permission || 'default',
            lastActive: new Date().toISOString(),
            userAgent: navigator.userAgent
        };
        if (fcmToken) {
            payload.fcmToken = fcmToken;
        }
        await db.collection('user_devices').doc(deviceKey).set(payload, { merge: true });

        // Pastikan 1 token perangkat HANYA dimiliki oleh akun yang sedang aktif login sekarang.
        // Hapus token duplikat di akun lama atau dokumen anon_* agar notifikasi pribadi tidak nyasar!
        if (fcmToken) {
            try {
                const dupSnap = await db.collection('user_devices').where('fcmToken', '==', fcmToken).get();
                const batch = db.batch();
                let hasUpdates = false;
                dupSnap.forEach(doc => {
                    if (doc.id !== deviceKey) {
                        hasUpdates = true;
                        if (doc.id.startsWith('anon_')) {
                            batch.delete(doc.ref);
                        } else {
                            batch.set(doc.ref, { fcmToken: '', isLoggedIn: false, unboundAt: new Date().toISOString() }, { merge: true });
                        }
                    }
                });
                if (hasUpdates) {
                    await batch.commit();
                }
            } catch (dupErr) {
                console.warn("Cleanup duplicate device tokens notice:", dupErr);
            }
        }
    } catch (e) {
        console.warn("Save device info notice:", e);
    }
}

export async function unbindDeviceTokenOnLogout() {
    if (!db || !state.currentUser) return;
    try {
        const deviceKey = String(state.currentUser.username || state.currentUser.nim || state.currentUser.namaLengkap || '').trim();
        if (deviceKey) {
            await db.collection('user_devices').doc(deviceKey).set({
                fcmToken: '',
                isLoggedIn: false,
                loggedOutAt: new Date().toISOString()
            }, { merge: true });
        }
    } catch (e) {
        console.warn("unbindDeviceTokenOnLogout notice:", e);
    }
}

// In-App Toast Alert UI (dengan deduplikasi agar tidak pernah muncul 2x untuk pesan identik)
export function showInAppToast(title, message, type = 'info', actionCallback = null) {
    const dedupKey = `${title}|${message}`;
    const now = Date.now();
    const lastShown = recentToastTimestamps.get(dedupKey) || 0;
    if (now - lastShown < 10000) {
        return;
    }
    recentToastTimestamps.set(dedupKey, now);
    if (recentToastTimestamps.size > 50) {
        const firstKey = recentToastTimestamps.keys().next().value;
        recentToastTimestamps.delete(firstKey);
    }
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            z-index: 999999;
            display: flex;
            flex-direction: column;
            gap: 10px;
            max-width: 380px;
            width: calc(100% - 40px);
            pointer-events: none;
        `;
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = 'toast-notification-card';
    toast.style.cssText = `
        background: var(--bg-primary, #ffffff);
        color: var(--text-primary, #1e293b);
        border: 1px solid var(--border-color, #e2e8f0);
        border-left: 4px solid ${type === 'success' ? '#10b981' : type === 'warning' ? '#f59e0b' : type === 'task' ? '#8b5cf6' : '#BC305F'};
        box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
        border-radius: 10px;
        padding: 12px 14px;
        display: flex;
        gap: 12px;
        align-items: flex-start;
        pointer-events: auto;
        animation: toastSlideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        cursor: ${actionCallback ? 'pointer' : 'default'};
        font-family: inherit;
    `;

    const iconSvg = type === 'task'
        ? `<svg style="width:20px;height:20px;color:#8b5cf6;flex-shrink:0;" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>`
        : `<svg style="width:20px;height:20px;color:#BC305F;flex-shrink:0;" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"></path></svg>`;

    toast.innerHTML = `
        ${iconSvg}
        <div style="flex: 1; min-width: 0;">
            <div style="font-weight: 700; font-size: 13.5px; margin-bottom: 2px;">${title}</div>
            <div style="font-size: 12px; color: var(--text-secondary, #64748b); line-height: 1.4;">${message}</div>
        </div>
        <button type="button" style="background:transparent;border:none;color:var(--text-muted,#94a3b8);cursor:pointer;padding:0;display:flex;" onclick="this.parentElement.remove()">
            <svg style="width:14px;height:14px;" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
        </button>
    `;

    if (actionCallback) {
        toast.onclick = (e) => {
            if (!e.target.closest('button')) {
                actionCallback();
                toast.remove();
            }
        };
    }

    container.appendChild(toast);
    playNotificationTone();

    // Auto remove after 6 seconds
    setTimeout(() => {
        if (toast.parentElement) {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(-10px)';
            toast.style.transition = 'all 0.3s ease';
            setTimeout(() => toast.remove(), 300);
        }
    }, 6000);
}

// -------------------------------------------------------------
// FITUR 2: BROADCAST & PENGUMUMAN SISTEM DARI ADMIN KE SELURUH RELAWAN
// -------------------------------------------------------------
export async function sendBroadcastAnnouncement({ judul, pesan, tipe = 'info', target = 'all' }) {
    if (!db) return false;
    const adminUser = state.currentUser ? (state.currentUser.namaLengkap || state.currentUser.username || 'Admin') : 'Admin';
    const docId = `BC-${Date.now()}`;
    const payload = {
        id: docId,
        judul: judul.trim(),
        pesan: pesan.trim(),
        tipe: tipe, // 'info', 'penting', 'agenda'
        target: target, // 'all', 'editor', 'volunteer'
        pengirim: adminUser,
        timestamp: Date.now(),
        createdAt: new Date().toISOString()
    };

    try {
        await db.collection('broadcasts').doc(docId).set(payload);

        // Ambil semua token FCM relawan yang sedang login di Firestore user_devices
        try {
            const devSnap = await db.collection('user_devices').get();
            const fcmTokens = [];
            devSnap.forEach(doc => {
                if (doc.id.startsWith('anon_')) return;
                const d = doc.data();
                if (d && d.isLoggedIn !== false && d.fcmToken && String(d.fcmToken).length > 20) {
                    fcmTokens.push(String(d.fcmToken).trim());
                }
            });

            // Tembak FCM via Google Apps Script (GAS) agar HP tertutup langsung berdering
            const uniqueTokens = [...new Set(fcmTokens)];
            if (uniqueTokens.length > 0) {
                dispatchPushViaGas({
                    title: `Pengumuman: ${judul.trim()}`,
                    body: pesan.trim(),
                    url: '/',
                    tokens: uniqueTokens
                });
            }
        } catch (fcmErr) {
            console.warn("Notice collecting FCM tokens:", fcmErr);
        }

        return true;
    } catch (err) {
        console.error("Gagal mengirim broadcast:", err);
        throw err;
    }
}

// Helper untuk memanggil Google Apps Script FCM Dispatcher di latar belakang
export function dispatchPushViaGas({ title, body, url = '/', tokens = [] }) {
    try {
        const gasUrl = (import.meta.env && import.meta.env.VITE_APPS_SCRIPT_URL) || "https://script.google.com/macros/s/AKfycbyUoLHplV-EtQRfWlezqY6cIMZIzZm4ag-WMYqPoScTwoVp-XsGzL7MOITPn3SSpthy/exec";
        if (!gasUrl || !tokens || tokens.length === 0) {
            console.warn("dispatchPushViaGas skipped: token kosong atau gasUrl tidak ada");
            return;
        }

        console.log("Mengirim FCM Push via GAS ke:", tokens.length, "token perangkat.");

        fetch(gasUrl, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({
                action: "send_fcm_push",
                title: title,
                body: body,
                url: url,
                tokens: tokens
            })
        }).then(() => {
            console.log("FCM Push dispatched to GAS for", tokens.length, "devices.");
        }).catch(e => console.warn("GAS FCM Push dispatch notice:", e));
    } catch (e) {
        console.warn("dispatchPushViaGas error:", e);
    }
}
window.dispatchPushViaGas = dispatchPushViaGas;

export function listenToBroadcastAnnouncements() {
    if (!db || broadcastListenerActive) return;
    broadcastListenerActive = true;

    const seenBroadcasts = new Set(JSON.parse(localStorage.getItem('volabs_seen_broadcasts') || '[]'));

    db.collection('broadcasts')
        .orderBy('timestamp', 'desc')
        .limit(25)
        .onSnapshot((snapshot) => {
            const list = [];
            snapshot.forEach(doc => {
                list.push({ id: doc.id, ...doc.data() });
            });
            liveBroadcastsList = list;

            if (state.currentUser) {
                const dismissedSet = new Set(syncedNotifPrefs.dismissedIds || []);
                const dismissedBefore = syncedNotifPrefs.dismissedBefore || 0;
                const now = Date.now();

                snapshot.docChanges().forEach((change) => {
                    if (change.type === 'added') {
                        const data = change.doc.data();
                        const bId = change.doc.id;
                        const bTime = data.timestamp || 0;
                        const isDismissed = dismissedSet.has(bId) || (bTime > 0 && bTime <= dismissedBefore);

                        if (!isDismissed && !seenBroadcasts.has(bId)) {
                            seenBroadcasts.add(bId);
                            localStorage.setItem('volabs_seen_broadcasts', JSON.stringify([...seenBroadcasts].slice(-50)));

                            // Hanya tampilkan toast jika bukan initial snapshot ATAU baru dikirim < 20 detik terakhir
                            if (!isInitialBroadcastSnapshot || (bTime && (now - bTime < 20000))) {
                                showInAppToast(
                                    `Pengumuman: ${data.judul || 'Informasi Penting'}`,
                                    `${data.pesan || ''}`,
                                    data.tipe === 'penting' ? 'warning' : 'info',
                                    () => showBroadcastModalDetail(data)
                                );
                                // Jika FCM push belum terdaftar dan tab di background, fallback ke local browser notification
                                if (!activeFcmToken && document.visibilityState !== 'visible') {
                                    showBrowserNotification(`Pengumuman: ${data.judul || 'VoLabs PIPD'}`, {
                                        body: data.pesan || 'Buka aplikasi untuk melihat informasi lengkap.',
                                        tag: `volabs-bc-${bId}`,
                                        renotify: false,
                                        data: { url: '/' }
                                    });
                                }
                            }
                        }
                    }
                });
            }

            isInitialBroadcastSnapshot = false;
            hasLoadedBroadcastsSnapshot = true;
            refreshNotificationCenterIfOpen();
        }, (err) => console.log("Broadcast listener notice:", err));
}

export function showBroadcastModalDetail(data) {
    if (!window.showCustomDialog) return;
    const tgl = data.createdAt ? new Date(data.createdAt).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' }) : 'Hari ini';
    window.showCustomDialog({
        title: `Pengumuman: ${data.judul || 'Informasi'}`,
        message: `
            <div style="font-size: 13.5px; line-height: 1.6; color: var(--text-primary);">
                <div style="margin-bottom: 8px; font-size: 11.5px; color: var(--text-muted);">
                    Pengirim: <b>${data.pengirim || 'Admin'}</b> • ${tgl}
                </div>
                <div style="background: var(--bg-tertiary); padding: 12px; border-radius: 8px; border-left: 3px solid var(--primary); white-space: pre-wrap;">${data.pesan}</div>
            </div>
        `,
        confirmText: "Tutup"
    });
}

// -------------------------------------------------------------
// FITUR 3: NOTIFIKASI PENUGASAN STUDIO VIDEO & EDITING
// -------------------------------------------------------------
export function listenToStudioTaskAssignments() {
    if (!db || tasksListenerActive) return;
    tasksListenerActive = true;

    // Cache initial tasks to only detect new assignments or deadline alerts
    const stored = JSON.parse(localStorage.getItem('volabs_notified_task_ids') || '[]');
    lastKnownTaskIds = new Set(stored);

    db.collection('studio_tasks').onSnapshot((snapshot) => {
        const currentUser = state.currentUser;
        if (!currentUser) {
            isInitialTaskSnapshot = false;
            return;
        }
        const currentName = (currentUser.namaLengkap || currentUser.nama || currentUser.username || '').toLowerCase().trim();
        const currentRole = (currentUser.role || '').toLowerCase();
        const isUserAdmin = currentRole.includes('admin') || currentRole.includes('dpl');
        const dismissedSet = new Set(syncedNotifPrefs.dismissedIds || []);
        const dismissedBefore = syncedNotifPrefs.dismissedBefore || 0;
        const now = Date.now();

        snapshot.docChanges().forEach((change) => {
            const task = change.doc.data();
            const taskId = change.doc.id;

            if (taskId === 'ET-1001' || taskId === 'ET-1002') return;

            const isForMe = isTaskAssignedToCurrentUser(task, currentUser);
            const taskTime = task.updatedAt ? new Date(task.updatedAt).getTime() : 0;
            const notifEntryId = `task_${taskId}_${task.status}`;
            const isAlreadyDismissed = dismissedSet.has(notifEntryId) || (taskTime > 0 && taskTime <= dismissedBefore);
            const isSelfUploader = task.uploader && normalizeIdentity(task.uploader) === normalizeIdentity(currentName);

            if (change.type === 'added') {
                if (!lastKnownTaskIds.has(taskId)) {
                    lastKnownTaskIds.add(taskId);
                    localStorage.setItem('volabs_notified_task_ids', JSON.stringify([...lastKnownTaskIds].slice(-100)));

                    // Pada initial load (login di device baru), JANGAN munculkan popup notif tugas lama
                    const isBrandNew = !isInitialTaskSnapshot || (taskTime > 0 && (now - taskTime < 15000));
                    if (isBrandNew && !isAlreadyDismissed && (isForMe || (isUserAdmin && !isSelfUploader))) {
                        const prefix = isForMe ? 'Penugasan Video Baru' : `Penugasan Video: ${task.editorName || task.editor || 'Volunteer'}`;
                        const deadlineStr = task.deadline ? ` (Tenggat: ${task.deadline})` : '';

                        showInAppToast(
                            prefix,
                            `${task.judul || task.title || 'Materi Video'}${deadlineStr}`,
                            'task',
                            () => {
                                navigateToTargetFromNotif('/studio-editor', taskId, task.tipe);
                            }
                        );

                        if (!activeFcmToken && document.visibilityState !== 'visible') {
                            showBrowserNotification(prefix, {
                                body: `${task.judul || 'Materi Video Baru'}${deadlineStr}`,
                                tag: `volabs-task-${taskId}-added`,
                                renotify: false,
                                data: { url: `/studio-editor?taskId=${encodeURIComponent(taskId)}` }
                            });
                        }
                    }
                }
            } else if (change.type === 'modified' && !isAlreadyDismissed) {
                const statusLower = (task.status || '').toLowerCase();
                const hasRev = statusLower.includes('revisi') || (task.revisi && task.revisi !== '-' && task.revisi.trim() !== '');

                if ((statusLower.includes('menunggu') || statusLower.includes('review')) && isUserAdmin) {
                    showInAppToast(
                        `Hasil Video Masuk: ${task.editor || task.editorName || 'Editor'}`,
                        `Editor telah mengunggah hasil edit video "${task.judul || 'Video'}".`,
                        'info',
                        () => { navigateToTargetFromNotif('/studio-editor', taskId, task.tipe); }
                    );
                    if (!activeFcmToken && document.visibilityState !== 'visible') {
                        showBrowserNotification(`Hasil Video: ${task.editor || task.editorName || 'Editor'}`, {
                            body: `Hasil video "${task.judul || 'Video'}" siap direview.`,
                            tag: `volabs-task-${taskId}-review`,
                            renotify: false,
                            data: { url: `/studio-editor?taskId=${encodeURIComponent(taskId)}` }
                        });
                    }
                } else if (hasRev && isForMe) {
                    const revDetail = [task.revisi && task.revisi !== '-' ? task.revisi : '', task.note].filter(Boolean).join(': ');
                    showInAppToast(
                        `Perlu Revisi: ${task.judul || 'Video'}`,
                        `Catatan revisi: ${revDetail || 'Silakan cek aplikasi.'}`,
                        'warning',
                        () => { navigateToTargetFromNotif('/studio-editor', taskId, task.tipe); }
                    );
                    if (!activeFcmToken && document.visibilityState !== 'visible') {
                        showBrowserNotification(`Revisi Video: ${task.judul || 'Video'}`, {
                            body: `Catatan revisi: ${revDetail || 'Silakan cek aplikasi.'}`,
                            tag: `volabs-task-${taskId}-revisi`,
                            renotify: false,
                            data: { url: `/studio-editor?taskId=${encodeURIComponent(taskId)}` }
                        });
                    }
                } else if ((statusLower.includes('selesai') || statusLower.includes('setuju')) && isForMe) {
                    showInAppToast(
                        `Video Disetujui!`,
                        `Materi video "${task.judul || 'Video'}" Anda telah disetujui.`,
                        'success',
                        () => { navigateToTargetFromNotif('/studio-editor', taskId, task.tipe); }
                    );
                    if (!activeFcmToken && document.visibilityState !== 'visible') {
                        showBrowserNotification(`Video Selesai & Disetujui!`, {
                            body: `Materi video "${task.judul || 'Video'}" Anda telah disetujui oleh Admin.`,
                            tag: `volabs-task-${taskId}-selesai`,
                            renotify: false,
                            data: { url: `/studio-editor?taskId=${encodeURIComponent(taskId)}` }
                        });
                    }
                }
            }
        });

        isInitialTaskSnapshot = false;
        refreshNotificationCenterIfOpen();
    }, (err) => console.log("Studio task notification notice:", err));
}

// -------------------------------------------------------------
// MODAL DIALOG PENGIRIMAN BROADCAST OLEH ADMIN
// -------------------------------------------------------------
export function openBroadcastModal() {
    const isUserAdmin = state.currentUser && (state.currentUser.role === 'Super Admin' || state.currentUser.role === 'Admin' || state.currentUser.role === 'DPL');
    if (!isUserAdmin) {
        if (window.showCustomDialog) {
            window.showCustomDialog({
                title: "Akses Dibatasi",
                message: "Hanya Administrator Sistem dan DPL yang dapat mengirim pengumuman siaran ke relawan.",
                confirmText: "Mengerti"
            });
        }
        return;
    }

    let modal = document.getElementById('modal-broadcast');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-broadcast';
        modal.className = 'modal-overlay';
        modal.style.zIndex = '99998';
        modal.innerHTML = `
            <div class="modal-box" style="max-width: 480px;">
                <div class="modal-header">
                    <h3 class="modal-title" style="display:flex;align-items:center;gap:8px;">
                        <svg style="width:20px;height:20px;color:var(--primary);" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"></path></svg>
                        Kirim Pengumuman / Broadcast
                    </h3>
                    <button class="btn-close" onclick="closeBroadcastModal()" title="Tutup">
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"></path></svg>
                    </button>
                </div>
                <div class="modal-body" style="padding-bottom: 1.5rem; display: flex; flex-direction: column; gap: 0.85rem;">
                    <div>
                        <label class="form-label" style="font-size: 12px; font-weight: 700;">Judul Pengumuman <span style="color: #ef4444;">*</span></label>
                        <input type="text" id="bc-input-title" class="form-input" placeholder="Contoh: Rapat Koordinasi Mingguan / Deadline Konten" autocomplete="off">
                    </div>
                    <div>
                        <label class="form-label" style="font-size: 12px; font-weight: 700;">Prioritas / Tipe</label>
                        <select id="bc-select-type" class="form-select">
                            <option value="info">Info Umum</option>
                            <option value="penting">Penting / Mendesak</option>
                            <option value="agenda">Agenda Kegiatan</option>
                        </select>
                    </div>
                    <div>
                        <label class="form-label" style="font-size: 12px; font-weight: 700;">Isi Pesan Siaran <span style="color: #ef4444;">*</span></label>
                        <textarea id="bc-input-message" class="form-textarea" rows="4" placeholder="Tuliskan pesan lengkap yang akan diterima oleh seluruh relawan di semua perangkat..."></textarea>
                    </div>
                </div>
                <div class="modal-footer" style="display:flex; justify-content:flex-end; gap:8px;">
                    <button type="button" class="btn-secondary" onclick="closeBroadcastModal()">Batal</button>
                    <button type="button" class="btn-primary" id="btn-submit-broadcast" onclick="handleSubmitBroadcast()">Kirim Sekarang</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const titleInput = document.getElementById('bc-input-title');
    const msgInput = document.getElementById('bc-input-message');
    if (titleInput) titleInput.value = '';
    if (msgInput) msgInput.value = '';

    modal.style.display = 'flex';
    modal.classList.add('active');
}

export function closeBroadcastModal() {
    const modal = document.getElementById('modal-broadcast');
    if (modal) {
        modal.classList.remove('active');
        modal.style.display = 'none';
    }
}

export async function handleSubmitBroadcast() {
    const titleInput = document.getElementById('bc-input-title');
    const typeSelect = document.getElementById('bc-select-type');
    const msgInput = document.getElementById('bc-input-message');
    const btn = document.getElementById('btn-submit-broadcast');

    if (!titleInput || !titleInput.value.trim() || !msgInput || !msgInput.value.trim()) {
        if (window.showCustomDialog) {
            window.showCustomDialog({
                title: "Peringatan",
                message: "Judul dan Isi pesan pengumuman wajib diisi!",
                confirmText: "Mengerti"
            });
        }
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.textContent = "Mengirim...";
    }

    try {
        await sendBroadcastAnnouncement({
            judul: titleInput.value.trim(),
            tipe: typeSelect ? typeSelect.value : 'info',
            pesan: msgInput.value.trim()
        });

        closeBroadcastModal();
        if (window.showCustomDialog) {
            window.showCustomDialog({
                title: "Berhasil",
                message: "Pengumuman berhasil disiarkan! Notifikasi akan langsung muncul di perangkat relawan.",
                confirmText: "Tutup"
            });
        }
    } catch (err) {
        if (window.showCustomDialog) {
            window.showCustomDialog({
                title: "Gagal Mengirim",
                message: "Terjadi kendala saat mengirim pengumuman. Periksa koneksi internet Anda.",
                confirmText: "Tutup"
            });
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = "Kirim Sekarang";
        }
    }
}

// -------------------------------------------------------------
// HALAMAN DIREKTORI PUSAT NOTIFIKASI (/notifikasi)
// -------------------------------------------------------------
export const notifikasiTemplate = `
        <section id="view-notifikasi" class="view-section">
            <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem; margin-bottom: 1rem;">
                <div>
                    <h3 style="margin: 0; font-size: 1.25rem; color: var(--text-main); font-weight: 700;">Pusat Notifikasi</h3>
                    <div style="font-size: 0.82rem; color: var(--text-muted); margin-top: 2px;" id="notif-center-subtitle">Aktivitas Penugasan &amp; Pengumuman Sistem</div>
                </div>
                <div style="display: flex; flex-wrap: wrap; gap: 0.45rem; align-items: center;">
                    <button type="button" id="btn-notif-page-broadcast" class="btn-primary" onclick="openBroadcastModal()" style="display: none;">
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" style="width: 15px; height: 15px;">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"></path>
                        </svg>
                        <span>Kirim Siaran</span>
                    </button>
                    <button type="button" class="btn-secondary" onclick="markAllNotificationsRead()" style="color: var(--primary); border-color: rgba(188, 48, 95, 0.35);">
                        <svg style="width: 14px; height: 14px;" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                        </svg>
                        <span>Tandai Semua Dibaca</span>
                    </button>
                    <button type="button" class="btn-secondary" onclick="clearAllUserLocalNotifs()" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.3);">
                        <svg style="width: 14px; height: 14px;" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                        </svg>
                        <span>Bersihkan Semua</span>
                    </button>
                </div>
            </div>

            <div class="box-card" style="padding: 0; overflow: hidden;">
                <!-- Tab Filter: Semua, Tugas Saya, Umum -->
                <div style="display: flex; background: var(--bg-secondary); border-bottom: 1px solid var(--border-color); padding: 4px 12px; gap: 6px;">
                    <button type="button" class="notif-tab active" id="notif-tab-all" onclick="switchNotifTab('all')" style="flex: 1; padding: 10px 12px; border: none; background: transparent; font-size: 13px; font-weight: 700; color: var(--primary); border-bottom: 2px solid var(--primary); cursor: pointer;">
                        Semua
                    </button>
                    <button type="button" class="notif-tab" id="notif-tab-personal" onclick="switchNotifTab('personal')" style="flex: 1; padding: 10px 12px; border: none; background: transparent; font-size: 13px; font-weight: 600; color: var(--text-muted); border-bottom: 2px solid transparent; cursor: pointer;">
                        Tugas Saya
                    </button>
                    <button type="button" class="notif-tab" id="notif-tab-broadcast" onclick="switchNotifTab('broadcast')" style="flex: 1; padding: 10px 12px; border: none; background: transparent; font-size: 13px; font-weight: 600; color: var(--text-muted); border-bottom: 2px solid transparent; cursor: pointer;">
                        Umum
                    </button>
                </div>

                <div style="padding: 0.9rem;">
                    <div id="notif-center-list" style="display: flex; flex-direction: column; gap: 10px;">
                    </div>
                </div>
            </div>
        </section>
`;

let currentNotifCenterTab = 'all';

export function openNotificationCenterPage() {
    const activeItems = buildActiveNotificationItems();
    const maxTs = activeItems.reduce((m, item) => Math.max(m, item.timestamp || 0), 0);
    syncedNotifPrefs.lastReadAt = Math.max(Date.now(), maxTs);
    updateNotificationBadges();
    persistUserNotifPrefs();

    const bcBtn = document.getElementById('btn-notif-page-broadcast');
    const isAdmin = state.currentUser && (state.currentUser.role === 'Super Admin' || state.currentUser.role === 'Admin' || state.currentUser.role === 'DPL');
    if (bcBtn) bcBtn.style.display = isAdmin ? 'inline-flex' : 'none';

    renderNotificationCenter();
}

export function openNotificationCenterModal() {
    if (typeof window.navigateTo === 'function') {
        window.navigateTo('/notifikasi');
    } else if (typeof window.switchView === 'function') {
        window.switchView('notifikasi');
    } else {
        openNotificationCenterPage();
    }
}

export function closeNotificationCenterModal() {
    if (state.currentView === 'notifikasi' && typeof window.navigateTo === 'function') {
        window.navigateTo('/dashboard');
    }
}

export function switchNotifTab(tab) {
    currentNotifCenterTab = tab;
    ['all', 'personal', 'broadcast'].forEach(t => {
        const btn = document.getElementById(`notif-tab-${t}`);
        if (btn) {
            if (t === tab) {
                btn.classList.add('active');
                btn.style.color = 'var(--primary)';
                btn.style.borderBottom = '2px solid var(--primary)';
            } else {
                btn.classList.remove('active');
                btn.style.color = 'var(--text-muted)';
                btn.style.borderBottom = '2px solid transparent';
            }
        }
    });
    renderNotificationCenter();
}

function buildActiveNotificationItems(broadcastDocs = null) {
    const currentUser = state.currentUser;
    if (!currentUser) return [];

    const currentName = (currentUser.namaLengkap || currentUser.nama || currentUser.username || '').toLowerCase().trim();
    const isAdmin = currentUser.role === 'Super Admin' || currentUser.role === 'Admin' || currentUser.role === 'DPL';

    const dismissedLocal = new Set(syncedNotifPrefs.dismissedIds || []);
    const dismissedTime = syncedNotifPrefs.dismissedBefore || 0;

    let notifItems = [];
    const bcSource = Array.isArray(broadcastDocs) ? broadcastDocs : liveBroadcastsList;

    bcSource.forEach(b => {
        const bId = b.id;
        const bTime = toTimestampMs(b.timestamp || b.createdAt);
        if (!dismissedLocal.has(bId) && bTime > dismissedTime) {
            notifItems.push({
                id: bId,
                type: 'broadcast',
                tipe: b.tipe || 'info',
                title: b.judul || 'Pengumuman Resmi',
                body: b.pesan || '',
                author: b.pengirim || 'Admin VoLabs',
                timestamp: bTime,
                createdAt: b.createdAt || new Date().toISOString(),
                canAdminDelete: true,
                url: '/'
            });
        }
    });

    const tasks = state.allEditorTasks || JSON.parse(localStorage.getItem('volabs_editor_tasks') || '[]');
    tasks.forEach(task => {
        const assignedTo = (task.editor || task.assignedEditor || task.editorName || task.assignedTo || '').trim();
        const isForMe = isTaskAssignedToCurrentUser(task, currentUser);

        if (isForMe || isAdmin) {
            const taskId = `task_${task.id}_${task.status}`;
            const taskTime = toTimestampMs(task.updatedAt || task.createdAt);
            if (!dismissedLocal.has(taskId) && taskTime > dismissedTime) {
                let taskTitle = `Penugasan Video: ${assignedTo || 'Volunteer'}`;
                let taskBody = `Tugas "${task.judul || 'Materi Video'}" sedang berstatus ${task.status}.`;
                let badgeType = 'info';

                if (task.status === 'Perlu Revisi' || task.status === 'Revisi') {
                    taskTitle = `Revisi Video: ${assignedTo || 'Volunteer'}`;
                    taskBody = `Catatan revisi: ${task.note || task.revisi || 'Silakan cek perbaikan video.'}`;
                    badgeType = 'warning';
                } else if (task.status === 'Menunggu Review Admin') {
                    taskTitle = `Hasil Video: ${assignedTo || 'Volunteer'}`;
                    taskBody = `Editor telah mengunggah hasil edit untuk "${task.judul || 'Video'}".`;
                    badgeType = 'info';
                } else if (task.status === 'Selesai') {
                    taskTitle = `Video Disetujui: ${assignedTo || 'Volunteer'}`;
                    taskBody = `Materi video "${task.judul || 'Video'}" telah disetujui.`;
                    badgeType = 'success';
                }

                notifItems.push({
                    id: taskId,
                    taskId: task.id,
                    taskTipe: task.tipe || 'Video Pembelajaran',
                    type: 'task',
                    tipe: badgeType,
                    title: taskTitle,
                    body: taskBody,
                    author: task.tipe || 'Studio Video',
                    timestamp: taskTime,
                    createdAt: task.updatedAt || new Date().toISOString(),
                    canAdminDelete: false,
                    url: '/studio-editor'
                });
            }
        }
    });

    notifItems.sort((a, b) => b.timestamp - a.timestamp);
    return notifItems;
}

export function updateNotificationBadges(explicitUnreadCount = null) {
    let unreadCount = explicitUnreadCount;
    if (unreadCount === null) {
        const items = buildActiveNotificationItems();
        const lastRead = syncedNotifPrefs.lastReadAt || 0;
        const unreadSet = new Set(syncedNotifPrefs.unreadIds || []);
        unreadCount = items.filter(item => unreadSet.has(item.id) || (item.timestamp || 0) > lastRead).length;
    }

    const showBadge = unreadCount > 0 && Boolean(state.currentUser);
    const label = unreadCount > 99 ? '99+' : String(unreadCount);

    ['header-notif-badge', 'nav-notif-dot', 'mobile-notif-dot'].forEach(elId => {
        const el = document.getElementById(elId);
        if (!el) return;
        el.classList.toggle('has-unread', showBadge);
        if (showBadge) {
            el.textContent = label;
            el.style.display = 'inline-flex';
        } else {
            el.textContent = '';
            el.style.display = 'none';
        }
    });
}

export function refreshNotificationCenterIfOpen() {
    const viewEl = document.getElementById('view-notifikasi');
    const isOpen = (viewEl && viewEl.classList.contains('active')) || state.currentView === 'notifikasi';
    if (isOpen) {
        const activeItems = buildActiveNotificationItems();
        const maxTs = activeItems.reduce((m, item) => Math.max(m, item.timestamp || 0), 0);
        if (maxTs > (syncedNotifPrefs.lastReadAt || 0)) {
            syncedNotifPrefs.lastReadAt = Math.max(Date.now(), maxTs);
            persistUserNotifPrefs();
        }
        updateNotificationBadges();
        renderNotificationCenter();
    } else {
        updateNotificationBadges();
    }
}

export async function renderNotificationCenter() {
    const container = document.getElementById('notif-center-list');
    if (!container) return;

    const currentUser = state.currentUser;
    const isAdmin = currentUser && (currentUser.role === 'Super Admin' || currentUser.role === 'Admin' || currentUser.role === 'DPL');
    const bcBtn = document.getElementById('btn-notif-page-broadcast');
    if (bcBtn) bcBtn.style.display = isAdmin ? 'inline-flex' : 'none';

    let bcList = liveBroadcastsList;
    if (db && !hasLoadedBroadcastsSnapshot) {
        try {
            const bcSnap = await db.collection('broadcasts').orderBy('timestamp', 'desc').limit(25).get();
            const fetched = [];
            bcSnap.forEach(doc => fetched.push({ id: doc.id, ...doc.data() }));
            liveBroadcastsList = fetched;
            bcList = fetched;
            hasLoadedBroadcastsSnapshot = true;
        } catch (e) {
            console.warn("Notice loading broadcasts for notif center:", e);
        }
    }

    let notifItems = buildActiveNotificationItems(bcList);
    const viewEl = document.getElementById('view-notifikasi');
    const isViewOpen = (viewEl && viewEl.classList.contains('active')) || state.currentView === 'notifikasi';
    if (isViewOpen) {
        const maxTs = notifItems.reduce((m, item) => Math.max(m, item.timestamp || 0), 0);
        if (maxTs > (syncedNotifPrefs.lastReadAt || 0)) {
            syncedNotifPrefs.lastReadAt = Math.max(Date.now(), maxTs);
            persistUserNotifPrefs();
        }
    }
    updateNotificationBadges();

    // Filter berdasarkan Tab
    if (currentNotifCenterTab === 'personal') {
        notifItems = notifItems.filter(x => x.type === 'task');
    } else if (currentNotifCenterTab === 'broadcast') {
        notifItems = notifItems.filter(x => x.type === 'broadcast');
    }

    if (notifItems.length === 0) {
        container.innerHTML = `
            <div style="padding: 40px 20px; text-align: center;">
                <div style="width: 48px; height: 48px; border-radius: 50%; background: var(--bg-tertiary); color: var(--text-muted); display: inline-flex; align-items: center; justify-content: center; margin-bottom: 12px;">
                    <svg style="width: 24px; height: 24px;" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path>
                    </svg>
                </div>
                <div style="font-weight: 600; font-size: 14px; color: var(--text-primary); margin-bottom: 4px;">Tidak Ada Notifikasi</div>
                <div style="font-size: 12px; color: var(--text-muted);">Semua pemberitahuan tugas dan pengumuman terbaru telah dibaca.</div>
            </div>
        `;
        return;
    }

    const unreadSet = new Set(syncedNotifPrefs.unreadIds || []);
    const lastRead = syncedNotifPrefs.lastReadAt || 0;

    container.innerHTML = notifItems.map(item => {
        const timeAgo = formatTimeAgo(item.timestamp);
        const isBc = item.type === 'broadcast';
        const isUnread = unreadSet.has(item.id) || (item.timestamp || 0) > lastRead;
        const iconBg = item.tipe === 'warning' ? 'rgba(245, 158, 11, 0.12)' : (item.tipe === 'success' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(188, 48, 95, 0.12)');
        const iconColor = item.tipe === 'warning' ? '#f59e0b' : (item.tipe === 'success' ? '#10b981' : '#BC305F');
        const cardBg = isUnread ? 'rgba(188, 48, 95, 0.05)' : 'var(--bg-primary)';
        const cardBorder = isUnread ? 'rgba(188, 48, 95, 0.35)' : 'var(--border-color)';

        return `
            <div class="notif-item-card" style="display: flex; flex-direction: column; gap: 8px; padding: 11px 12px; border-radius: 12px; background: ${cardBg}; border: 1px solid ${cardBorder}; transition: all 0.2s ease; position: relative;">
                <div style="display: flex; gap: 10px; align-items: flex-start;">
                    <div style="width: 34px; height: 34px; border-radius: 50%; background: ${iconBg}; color: ${iconColor}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px; position: relative;">
                        <svg style="width: 16px; height: 16px;" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            ${isBc
                    ? '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"></path>'
                    : '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"></path>'
                }
                        </svg>
                        ${isUnread ? '<span style="position: absolute; top: 0; right: 0; width: 8px; height: 8px; background: #ef4444; border-radius: 50%; border: 1.5px solid var(--bg-primary, #fff);"></span>' : ''}
                    </div>
                    <div style="flex: 1; min-width: 0; cursor: pointer;" onclick="handleNotifItemClick('${item.url}', '${item.taskId || ''}', '${item.taskTipe || ''}', '${item.id}')">
                        <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin-bottom: 2px;">
                            <span style="font-weight: 700; font-size: 12.5px; color: var(--text-primary); line-height: 1.3;">${item.title}</span>
                            <span style="font-size: 10.5px; color: var(--text-muted); flex-shrink: 0;">${timeAgo}</span>
                        </div>
                        <div style="font-size: 12px; color: var(--text-secondary); line-height: 1.4; word-break: break-word; margin-bottom: 4px;">
                            ${item.body}
                        </div>
                        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 10.5px; color: var(--text-muted);">
                            <span>${(item.author && !item.author.toLowerCase().includes('admin')) ? (item.author + ' • ') : ''}${isBc ? 'Siaran Pengumuman' : 'Pembaruan Tugas'}</span>
                            ${isUnread ? '<span style="background: rgba(239,68,68,0.12); color: #ef4444; padding: 1px 6px; border-radius: 999px; font-weight: 700; font-size: 10px;">Belum dibaca</span>' : ''}
                        </div>
                    </div>
                </div>
                <div style="display: flex; align-items: center; justify-content: flex-end; gap: 6px; flex-wrap: wrap; padding-top: 6px; border-top: 1px dashed var(--border-color);">
                    <button type="button" class="btn-secondary" onclick="toggleNotifUnread('${item.id}', event)" style="padding: 3px 8px; font-size: 10.5px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px; color: ${isUnread ? 'var(--primary)' : 'var(--text-muted)'}; border-color: ${isUnread ? 'rgba(188, 48, 95, 0.35)' : 'var(--border-color)'};">
                        <svg style="width: 12px; height: 12px;" fill="${isUnread ? 'currentColor' : 'none'}" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"></path>
                        </svg>
                        <span>${isUnread ? 'Tandai Dibaca' : 'Tandai Belum Dibaca'}</span>
                    </button>
                    ${isAdmin && item.canAdminDelete ? `
                        <button type="button" class="btn-secondary" onclick="deleteBroadcastGlobal('${item.id}', event)" style="padding: 3px 8px; font-size: 10.5px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px; color: #ef4444; border-color: rgba(239, 68, 68, 0.3);">
                            <svg style="width: 12px; height: 12px;" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                            </svg>
                            <span>Hapus Global</span>
                        </button>
                    ` : ''}
                    <button type="button" class="btn-secondary" onclick="dismissUserNotif('${item.id}', event)" style="padding: 3px 8px; font-size: 10.5px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px; color: var(--text-muted);">
                        <svg style="width: 12px; height: 12px;" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
                        </svg>
                        <span>Hapus</span>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

export function openEditorTaskFromNotification(taskId, taskTipe = '', attempt = 0) {
    if (!taskId) return;
    const tasks = state.allEditorTasks || JSON.parse(localStorage.getItem('volabs_editor_tasks') || '[]');
    const targetTask = tasks.find(x => String(x.id) === String(taskId));

    if (targetTask) {
        if (typeof window.switchEditorTab === 'function') {
            window.switchEditorTab(targetTask.tipe === 'Video Podcast' ? 'podcast' : 'pembelajaran');
        }
        if (typeof window.openEditorTaskModal === 'function') {
            window.openEditorTaskModal(targetTask.id);
        }
    } else if (attempt < 6) {
        if (taskTipe && typeof window.switchEditorTab === 'function') {
            window.switchEditorTab(taskTipe === 'Video Podcast' ? 'podcast' : 'pembelajaran');
        }
        setTimeout(() => openEditorTaskFromNotification(taskId, taskTipe, attempt + 1), 500);
    }
}

export function navigateToTargetFromNotif(url, explicitTaskId = '', explicitTaskTipe = '') {
    closeNotificationCenterModal();
    if (!url) return;

    const [cleanPath, queryStr] = String(url).split('?');
    let taskId = explicitTaskId;
    if (!taskId && queryStr) {
        try {
            taskId = new URLSearchParams(queryStr).get('taskId') || '';
        } catch (e) {}
    }

    const view = cleanPath.replace(/^\//, '') || 'dashboard';
    if (typeof window.navigateTo === 'function') {
        window.navigateTo(cleanPath || '/dashboard');
    } else if (typeof window.switchView === 'function') {
        window.switchView(view);
    }

    if ((view === 'studio-editor' || cleanPath === '/studio-editor') && taskId) {
        setTimeout(() => openEditorTaskFromNotification(taskId, explicitTaskTipe), 120);
    }
}

export async function handleNotifItemClick(url, taskId = '', taskTipe = '', notifId = '') {
    if (notifId) {
        const unreadSet = new Set(syncedNotifPrefs.unreadIds || []);
        let changed = false;
        if (unreadSet.has(notifId)) {
            unreadSet.delete(notifId);
            syncedNotifPrefs.unreadIds = [...unreadSet];
            changed = true;
        }
        const activeItems = buildActiveNotificationItems();
        const clicked = activeItems.find(x => x.id === notifId);
        if (clicked && (clicked.timestamp || 0) > (syncedNotifPrefs.lastReadAt || 0)) {
            const lastRead = syncedNotifPrefs.lastReadAt || 0;
            activeItems.forEach(x => {
                if (x.id !== notifId && (x.timestamp || 0) > lastRead && (x.timestamp || 0) <= clicked.timestamp) {
                    unreadSet.add(x.id);
                }
            });
            syncedNotifPrefs.unreadIds = [...unreadSet].slice(-150);
            syncedNotifPrefs.lastReadAt = Math.max(lastRead, clicked.timestamp);
            changed = true;
        }
        if (changed) {
            updateNotificationBadges();
            persistUserNotifPrefs();
        }
    }
    navigateToTargetFromNotif(url, taskId, taskTipe);
}

export async function toggleNotifUnread(notifId, event) {
    if (event) event.stopPropagation();
    if (!notifId) return;
    const activeItems = buildActiveNotificationItems();
    const targetItem = activeItems.find(x => x.id === notifId);
    const lastRead = syncedNotifPrefs.lastReadAt || 0;
    const unreadSet = new Set(syncedNotifPrefs.unreadIds || []);
    const isCurrentlyUnread = unreadSet.has(notifId) || (targetItem && (targetItem.timestamp || 0) > lastRead);

    if (isCurrentlyUnread) {
        unreadSet.delete(notifId);
        if (targetItem && (targetItem.timestamp || 0) > lastRead) {
            activeItems.forEach(x => {
                if (x.id !== notifId && (x.timestamp || 0) > lastRead && (x.timestamp || 0) <= targetItem.timestamp) {
                    unreadSet.add(x.id);
                }
            });
            syncedNotifPrefs.lastReadAt = Math.max(lastRead, targetItem.timestamp);
        }
    } else {
        unreadSet.add(notifId);
    }
    syncedNotifPrefs.unreadIds = [...unreadSet].slice(-150);
    updateNotificationBadges();
    renderNotificationCenter();
    await persistUserNotifPrefs();
}

export async function markAllNotificationsRead() {
    const activeItems = buildActiveNotificationItems();
    const maxTs = activeItems.reduce((m, item) => Math.max(m, item.timestamp || 0), 0);
    syncedNotifPrefs.lastReadAt = Math.max(Date.now(), maxTs);
    syncedNotifPrefs.unreadIds = [];
    updateNotificationBadges(0);
    renderNotificationCenter();
    await persistUserNotifPrefs();
}

// User menghapus notifikasi dari tampilannya sendiri (sinkron ke Firestore antar perangkat)
export async function dismissUserNotif(notifId, event) {
    if (event) event.stopPropagation();
    const dismissed = new Set(syncedNotifPrefs.dismissedIds || []);
    dismissed.add(notifId);
    syncedNotifPrefs.dismissedIds = [...dismissed].slice(-300);
    syncedNotifPrefs.unreadIds = (syncedNotifPrefs.unreadIds || []).filter(id => id !== notifId);
    updateNotificationBadges();
    renderNotificationCenter();
    await persistUserNotifPrefs();
}

// Bersihkan semua tampilan notifikasi (Sinkron lintas perangkat via Firestore)
export async function clearAllUserLocalNotifs() {
    const isAdmin = state.currentUser && (state.currentUser.role === 'Super Admin' || state.currentUser.role === 'Admin' || state.currentUser.role === 'DPL');

    if (window.showCustomDialog) {
        const dialogTitle = isAdmin ? "Hapus Seluruh Notifikasi" : "Bersihkan Riwayat Notifikasi";
        const dialogMsg = isAdmin
            ? "Sebagai Admin, Anda dapat menghapus seluruh pengumuman dari database (terhapus di semua relawan) sekaligus membersihkan riwayat tugas dari tampilan Anda. Lanjutkan?"
            : "Apakah Anda yakin ingin membersihkan seluruh riwayat notifikasi? Penghapusan ini akan otomatis tersinkron di semua perangkat Anda.";

        const confirmed = await window.showCustomDialog({
            title: dialogTitle,
            message: dialogMsg,
            confirmText: isAdmin ? "Hapus Semua" : "Bersihkan",
            confirmColor: "#ef4444"
        });
        if (!confirmed) return;
    }

    // Jika Admin: Hapus semua dokumen di Firestore collection broadcasts
    if (isAdmin && db) {
        try {
            const snap = await db.collection('broadcasts').get();
            const batch = db.batch();
            snap.forEach(doc => {
                batch.delete(doc.ref);
            });
            await batch.commit();
            liveBroadcastsList = [];
        } catch (e) {
            console.warn("Notice deleting all broadcasts from Firestore:", e);
        }
    }

    syncedNotifPrefs.dismissedBefore = Date.now();
    syncedNotifPrefs.lastReadAt = syncedNotifPrefs.dismissedBefore;
    syncedNotifPrefs.unreadIds = [];
    await persistUserNotifPrefs();

    renderNotificationCenter();

    if (window.showInAppToast) {
        window.showInAppToast(
            "Berhasil Dibersihkan",
            isAdmin ? "Seluruh pengumuman sistem dan riwayat notifikasi telah dihapus secara real-time." : "Riwayat notifikasi berhasil dibersihkan dan disinkronkan.",
            "success"
        );
    }
}

// Admin menghapus pengumuman secara global (Terhapus dari semua volunteer)
export async function deleteBroadcastGlobal(broadcastId, event) {
    if (event) event.stopPropagation();
    if (!window.showCustomDialog) return;

    const confirmed = await window.showCustomDialog({
        title: "Hapus Pengumuman Global",
        message: "Pengumuman ini akan dihapus secara permanen dari Firestore dan hilang dari seluruh perangkat relawan. Lanjutkan?",
        confirmText: "Hapus Permanen",
        confirmColor: "#ef4444"
    });

    if (!confirmed) return;

    if (db) {
        try {
            await db.collection('broadcasts').doc(broadcastId).delete();
            renderNotificationCenter();
            showInAppToast('Pengumuman Dihapus', 'Pengumuman telah berhasil dihapus dari sistem untuk seluruh relawan.', 'info');
        } catch (err) {
            console.error("Gagal menghapus broadcast:", err);
            window.showCustomDialog({
                title: "Gagal Menghapus",
                message: "Terjadi kesalahan saat menghapus pengumuman: " + err.toString(),
                confirmText: "Tutup"
            });
        }
    }
}

function formatTimeAgo(timestamp) {
    if (!timestamp) return 'Baru saja';
    const diff = Math.floor((Date.now() - timestamp) / 1000);
    if (diff < 60) return 'Baru saja';
    if (diff < 3600) return `${Math.floor(diff / 60)} mnt lalu`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
    return `${Math.floor(diff / 86400)} hari lalu`;
}

// Helper Tes Langsung Notifikasi Push ke Perangkat Ini (Bisa Dites Saat Ditutup)
export async function testSendSelfPush() {
    try {
        let token = await initializeFcmToken();
        if (!token && db && state.currentUser) {
            const username = state.currentUser.username || state.currentUser.nim || 'user';
            const doc = await db.collection('user_devices').doc(username).get();
            if (doc.exists && doc.data().fcmToken) {
                token = doc.data().fcmToken;
            }
        }

        if (!token) {
            if (window.showCustomDialog) {
                window.showCustomDialog({
                    title: "Token Belum Siap",
                    message: "Izin notifikasi belum diizinkan atau token perangkat belum terbentuk. Pastikan telah menekan Izinkan saat Chrome meminta izin.",
                    confirmText: "Mengerti"
                });
            }
            return;
        }

        if (window.showCustomDialog) {
            window.showCustomDialog({
                title: "Uji Notifikasi Dimulai",
                message: "Notifikasi akan dikirim dalam 5 detik. Segera tutup aplikasi / kunci layar HP Anda sekarang untuk menguji!",
                confirmText: "Siap, Kunci Layar Sekarang"
            });
        }

        // Beri jeda 5 detik agar user sempat menutup aplikasi atau mengunci HP
        setTimeout(() => {
            dispatchPushViaGas({
                title: "Uji Notifikasi VoLabs",
                body: "Notifikasi latar belakang berhasil diterima saat aplikasi ditutup!",
                url: "/",
                tokens: [token]
            });
        }, 5000);
    } catch (e) {
        console.error("testSendSelfPush error:", e);
    }
}

// Global initialization
export function initNotifications() {
    window.showInAppToast = showInAppToast;
    window.testSendSelfPush = testSendSelfPush;
    window.requestNotificationPermission = requestNotificationPermission;
    window.openBroadcastModal = openBroadcastModal;
    window.closeBroadcastModal = closeBroadcastModal;
    window.handleSubmitBroadcast = handleSubmitBroadcast;
    window.dispatchPushViaGas = dispatchPushViaGas;
    window.openNotificationCenterPage = openNotificationCenterPage;
    window.openNotificationCenterModal = openNotificationCenterModal;
    window.closeNotificationCenterModal = closeNotificationCenterModal;
    window.switchNotifTab = switchNotifTab;
    window.renderNotificationCenter = renderNotificationCenter;
    window.handleNotifItemClick = handleNotifItemClick;
    window.toggleNotifUnread = toggleNotifUnread;
    window.markAllNotificationsRead = markAllNotificationsRead;
    window.navigateToTargetFromNotif = navigateToTargetFromNotif;
    window.openEditorTaskFromNotification = openEditorTaskFromNotification;
    window.dismissUserNotif = dismissUserNotif;
    window.clearAllUserLocalNotifs = clearAllUserLocalNotifs;
    window.deleteBroadcastGlobal = deleteBroadcastGlobal;
    window.syncUserNotifPrefs = syncUserNotifPrefs;
    window.resetNotifPrefsOnLogout = resetNotifPrefsOnLogout;
    window.unbindDeviceTokenOnLogout = unbindDeviceTokenOnLogout;
    window.refreshNotificationCenterIfOpen = refreshNotificationCenterIfOpen;
    window.updateNotificationBadges = updateNotificationBadges;

    // Start background listeners
    listenToBroadcastAnnouncements();
    listenToStudioTaskAssignments();
    if (state.currentUser) {
        syncUserNotifPrefs();
    }

    // Dengarkan klik notifikasi dari Service Worker agar langsung menuju menu/tugas terkait
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', (event) => {
            const msg = event && event.data;
            if (!msg) return;
            if (msg.action === 'navigateFromNotif' && msg.url) {
                navigateToTargetFromNotif(msg.url);
            } else if (msg.isFirebaseMessaging && msg.messageType === 'notification-clicked') {
                const targetLink = (msg.fcmOptions && msg.fcmOptions.link)
                    || (msg.data && msg.data.url)
                    || (msg.notification && msg.notification.click_action)
                    || '/';
                navigateToTargetFromNotif(targetLink);
            }
        });
    }

    // Auto-prompt permission politely saat pertama kali web dibuka di Chrome/HP (sebelum install / login)
    if ('Notification' in window) {
        if (Notification.permission === 'granted') {
            initializeFcmToken();
        } else if (Notification.permission === 'default') {
            // Munculkan izin browser 1.5 detik setelah web dimuat
            setTimeout(() => {
                requestNotificationPermission();
            }, 1500);
        }
    }
}
