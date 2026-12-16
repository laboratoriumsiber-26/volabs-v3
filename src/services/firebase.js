// Firebase Cloud Firestore Service for VoLABS PIPD
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import { state } from '../store/state.js';

// Default Firebase Configuration dari Environment / Fallback Konfigurasi Project
export const DEFAULT_FIREBASE_CONFIG = {
    apiKey: (import.meta.env && import.meta.env.VITE_FIREBASE_API_KEY) || "AIzaSyBgYq7GQi_T8faQlHDTwiPbu--AXWmtQHE",
    authDomain: (import.meta.env && import.meta.env.VITE_FIREBASE_AUTH_DOMAIN) || "volabs-3540a.firebaseapp.com",
    projectId: (import.meta.env && import.meta.env.VITE_FIREBASE_PROJECT_ID) || "volabs-3540a",
    storageBucket: (import.meta.env && import.meta.env.VITE_FIREBASE_STORAGE_BUCKET) || "volabs-3540a.firebasestorage.app",
    messagingSenderId: (import.meta.env && import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID) || "443981213348",
    appId: (import.meta.env && import.meta.env.VITE_FIREBASE_APP_ID) || "1:443981213348:web:8ec75ee3755aa9eebfc031",
    measurementId: (import.meta.env && import.meta.env.VITE_FIREBASE_MEASUREMENT_ID) || "G-9KY2PQV5RR"
};

export function getActiveFirebaseConfig() {
    try {
        const stored = localStorage.getItem('volabs_firebase_config');
        if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && parsed.projectId === "volabs-3540a") {
                return parsed;
            } else {
                localStorage.removeItem('volabs_firebase_config');
            }
        }
    } catch (e) {
        console.warn("Notice parsing stored firebase config:", e);
    }
    return DEFAULT_FIREBASE_CONFIG;
}

export const FIREBASE_CONFIG = getActiveFirebaseConfig();

// Inisialisasi Firebase App secara native (Bundled, 0ms race-condition, auto-sync lintas perangkat)
if (!firebase.apps.length) {
    try {
        firebase.initializeApp(FIREBASE_CONFIG);
    } catch (e) {
        console.warn("Firebase initializeApp notice:", e);
    }
}

export const db = firebase.firestore();
let listenersInitialized = false;

export function initFirebase() {
    try {
        console.log("Firebase Cloud Firestore aktif dan tersinkronisasi:", FIREBASE_CONFIG.projectId);
        setupFirebaseListeners();
        return true;
    } catch (err) {
        console.warn("Firebase Init Notice:", err);
        return false;
    }
}

// Global Helper untuk Menyimpan & Merestart Firebase Config secara dinamis
export function setFirebaseConfig(newConfig) {
    if (!newConfig || !newConfig.projectId) return false;
    localStorage.setItem('volabs_firebase_config', JSON.stringify(newConfig));
    window.location.reload();
    return true;
}
window.setFirebaseConfig = setFirebaseConfig;

// =========================================================================
// Real-time Firestore Listeners
// =========================================================================
export function setupFirebaseListeners() {
    if (!db || listenersInitialized) return;
    listenersInitialized = true;

    try {
        // 1. Sinkronisasi Global Peran Uploader / Content Manager
        db.collection('app_settings').doc('uploaders').onSnapshot((doc) => {
            if (doc.exists && doc.data() && Array.isArray(doc.data().list)) {
                const list = doc.data().list;
                localStorage.setItem('volabs_uploaders_list', JSON.stringify(list));
                if (state.currentUser) {
                    state.currentUser.isUploader = state.isCurrentUserUploader();
                    localStorage.setItem('volabs_user', JSON.stringify(state.currentUser));
                    if (typeof window.applyRBAC === 'function') window.applyRBAC();
                }
                if (state.currentView === 'profil-user' && typeof window.renderProfilUser === 'function') {
                    window.renderProfilUser();
                } else if (state.currentView === 'profil-user-detail' && state.currentActiveProfilDetail && typeof window.updateModalProfilUploaderUI === 'function') {
                    window.updateModalProfilUploaderUI(state.currentActiveProfilDetail.nama);
                }
            }
        }, (err) => console.log("Firestore uploader listener notice:", err));

        // 2. Sinkronisasi Global Peran Editor
        db.collection('app_settings').doc('editors').onSnapshot((doc) => {
            if (doc.exists && doc.data() && Array.isArray(doc.data().list)) {
                const list = doc.data().list;
                localStorage.setItem('volabs_editors_list', JSON.stringify(list));
                if (state.currentUser) {
                    state.currentUser.isEditor = state.isCurrentUserEditor();
                    localStorage.setItem('volabs_user', JSON.stringify(state.currentUser));
                    if (typeof window.applyRBAC === 'function') window.applyRBAC();
                }
                if (state.currentView === 'profil-user' && typeof window.renderProfilUser === 'function') {
                    window.renderProfilUser();
                } else if (state.currentView === 'profil-user-detail' && state.currentActiveProfilDetail && typeof window.updateModalProfilEditorUI === 'function') {
                    window.updateModalProfilEditorUI(state.currentActiveProfilDetail.nama);
                }
            }
        }, (err) => console.log("Firestore editor listener notice:", err));

        // 3. Sinkronisasi Real-time Konten Plan
        db.collection('content_plans').onSnapshot((snapshot) => {
            const remotePlans = [];
            snapshot.forEach(doc => {
                const data = doc.data();
                if (!String(doc.id).toLowerCase().includes('dummy') && !String(data.Judul || '').toLowerCase().includes('dummy sample')) {
                    remotePlans.push({ ID: doc.id, ...data });
                }
            });
            state.contentPlans = remotePlans;
            localStorage.setItem('volabs_cached_content_plans', JSON.stringify(remotePlans));
            if (typeof window.renderFilteredContent === 'function') window.renderFilteredContent();
            if (typeof window.updateDashboardStats === 'function') window.updateDashboardStats();
            if (typeof window.renderKanban === 'function') window.renderKanban();
            if (typeof window.renderPelaporan === 'function') window.renderPelaporan();
            if (typeof window.updateApprovalBadge === 'function') window.updateApprovalBadge();
        }, (err) => console.log("Firestore content plans notice:", err));

        // 4. Sinkronisasi Real-time Tugas Studio Video & Editing
        db.collection('studio_tasks').onSnapshot((snapshot) => {
            const remoteTasks = [];
            snapshot.forEach(doc => {
                if (doc.id !== 'ET-1001' && doc.id !== 'ET-1002') {
                    remoteTasks.push({ id: doc.id, ...doc.data() });
                }
            });
            state.allEditorTasks = remoteTasks;
            localStorage.setItem('volabs_editor_tasks', JSON.stringify(remoteTasks));
            if (typeof window.renderStudioEditor === 'function') window.renderStudioEditor();
            if (typeof window.renderStudioUpload === 'function') window.renderStudioUpload();
            if (typeof window.renderPelaporan === 'function') window.renderPelaporan();
            if (typeof window.renderDashboard === 'function') window.renderDashboard();
            if (typeof window.refreshNotificationCenterIfOpen === 'function') window.refreshNotificationCenterIfOpen();
        }, (err) => console.log("Firestore studio tasks notice:", err));

        // 5. Sinkronisasi Real-time Absensi
        db.collection('absensi').onSnapshot((snapshot) => {
            const list = [];
            snapshot.forEach(doc => {
                const data = doc.data();
                if (!String(doc.id).toLowerCase().includes('dummy') && !String(data.nama || '').toLowerCase().includes('dummy')) {
                    list.push({ id: doc.id, ...data });
                }
            });
            list.sort((a, b) => {
                const timeA = typeof a.timestamp === 'number' ? a.timestamp : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
                const timeB = typeof b.timestamp === 'number' ? b.timestamp : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
                return timeB - timeA;
            });
            state.absensiList = list;
            window.todayAbsensiList = filterAbsensiByDate(list);
            saveAbsensiCacheSafely(list);
            if (typeof window.renderTodayAbsensiList === 'function') {
                window.renderTodayAbsensiList(list);
            }
            if (typeof window.renderAbsensi === 'function') window.renderAbsensi();
            if (typeof window.renderDashboard === 'function') window.renderDashboard();
        }, (err) => console.log("Firestore absensi notice:", err));

        // 6. Sinkronisasi Real-time Jurnal KKN
        db.collection('jurnal_kkn').onSnapshot((snapshot) => {
            const jurnals = [];
            snapshot.forEach(doc => {
                const data = doc.data();
                if (!String(doc.id).toLowerCase().includes('dummy')) {
                    jurnals.push({ id: doc.id, ...data });
                }
            });
            state.allJurnalDataAdmin = jurnals;
            if (state.currentUser) {
                const myName = (state.currentUser.namaLengkap || '').trim().toLowerCase();
                state.jurnalList = jurnals.filter(j => (j.nama || '').trim().toLowerCase() === myName);
            } else {
                state.jurnalList = [];
            }
            localStorage.setItem('volabs_cached_jurnal', JSON.stringify(jurnals));
            if (typeof window.syncJurnalFromFirestore === 'function') {
                window.syncJurnalFromFirestore(jurnals);
            }
            if (typeof window.renderDashboard === 'function') window.renderDashboard();
        }, (err) => console.log("Firestore jurnal notice:", err));

        // 7. Sinkronisasi Real-time Bank Material & Aset RAW Video
        db.collection('app_settings').doc('aset_video').onSnapshot((doc) => {
            const dummyIds = ['ASET-101', 'ASET-102', 'ASET-103', 'ASET-104', 'ASET-105'];
            let list = (doc.exists && doc.data() && Array.isArray(doc.data().list)) ? doc.data().list : [];
            list = list.filter(a => !dummyIds.includes(a.id) && !String(a.driveUrl || '').includes('sample-'));
            localStorage.setItem('volabs_aset_video_list', JSON.stringify(list));
            state.asetVideoList = list;
            if (typeof window.renderAsetVideo === 'function') {
                window.renderAsetVideo();
            }
            if (typeof window.renderDashboard === 'function') {
                window.renderDashboard();
            }
        }, (err) => console.log("Firestore aset video notice:", err));

        // Proactive purge of legacy dummy documents in Firestore
        try {
            db.collection('studio_tasks').doc('ET-1001').delete().catch(() => {});
            db.collection('studio_tasks').doc('ET-1002').delete().catch(() => {});
        } catch (e) {}
    } catch (e) {
        console.warn("Firestore listeners error:", e);
    }
}

// =========================================================================
// Firestore CRUD Helpers
// =========================================================================

// --- Content Plans ---
export async function saveContentPlan(item) {
    if (!item) return false;
    const docId = String(item.ID || `CP-${Date.now()}`);
    item.ID = docId;
    item.updatedAt = new Date().toISOString();
    if (!item.createdAt) item.createdAt = new Date().toISOString();

    // Update local state immediately for 0ms latency
    const idx = state.contentPlans.findIndex(c => String(c.ID) === docId);
    if (idx !== -1) {
        state.contentPlans[idx] = { ...state.contentPlans[idx], ...item };
    } else {
        state.contentPlans.unshift(item);
    }
    localStorage.setItem('volabs_cached_content_plans', JSON.stringify(state.contentPlans));

    if (db) {
        try {
            await db.collection('content_plans').doc(docId).set(item, { merge: true });
            return true;
        } catch (err) {
            console.error("Firestore saveContentPlan error:", err);
        }
    }
    return true;
}

export async function deleteContentPlan(id) {
    if (!id) return false;
    const docId = String(id);
    const idx = state.contentPlans.findIndex(c => String(c.ID) === docId);
    if (idx !== -1) {
        state.contentPlans.splice(idx, 1);
        localStorage.setItem('volabs_cached_content_plans', JSON.stringify(state.contentPlans));
    }
    if (db) {
        try {
            await db.collection('content_plans').doc(docId).delete();
            return true;
        } catch (err) {
            console.error("Firestore deleteContentPlan error:", err);
        }
    }
    return true;
}

// --- Studio Tasks (Video Editing & Upload) ---
export async function saveStudioTask(task, options = {}) {
    if (!task) return false;
    const skipNotification = Boolean(options && options.skipNotification);
    const taskId = String(task.id || `ET-${Date.now()}`);
    task.id = taskId;
    task.updatedAt = new Date().toISOString();
    if (!task.createdAt) task.createdAt = new Date().toISOString();

    const tasks = state.allEditorTasks || [];
    const idx = tasks.findIndex(t => String(t.id) === taskId);
    if (idx !== -1) tasks[idx] = { ...tasks[idx], ...task };
    else tasks.unshift(task);

    state.allEditorTasks = tasks;
    localStorage.setItem('volabs_editor_tasks', JSON.stringify(tasks));

    if (db) {
        try {
            await db.collection('studio_tasks').doc(taskId).set(task, { merge: true });

            // Push FCM notifikasi khusus ke perangkat yang tepat (Bukan broadcast acak):
            // 1. Jika tugas baru ditugaskan -> khusus ke HP editor yang ditugaskan
            // 2. Jika tugas berstatus "Menunggu Review Admin" -> khusus ke HP Administrator
            // 3. Jika status "Perlu Revisi" atau "Selesai" -> khusus ke HP editor yang bersangkutan
            if (!skipNotification && (task.editorName || task.editor || task.assignedTo)) {
                const targetEditor = (task.editorName || task.editor || task.assignedTo).trim();
                const normalize = (str) => (str || '').toLowerCase().replace(/['’`]/g, "'").replace(/[^a-z0-9]/g, '').trim();
                const targetClean = normalize(targetEditor);

                // Ambil NIM dari dataVolunteer jika ada
                let targetNim = '';
                try {
                    const dv = window.dataVolunteer || {};
                    for (const [name, info] of Object.entries(dv)) {
                        if (normalize(name) === targetClean) {
                            targetNim = normalize(info.nim);
                            break;
                        }
                    }
                } catch (e) {}

                try {
                    const snap = await db.collection('user_devices').get();
                    const editorTokens = [];
                    const adminTokens = [];

                    snap.forEach(doc => {
                        if (doc.id.startsWith('anon_')) return;
                        const u = doc.data();
                        if (u && u.isLoggedIn !== false && u.fcmToken && String(u.fcmToken).length > 20) {
                            const uNama = normalize(u.nama);
                            const uUser = normalize(u.username);
                            const uNim = normalize(u.nim);
                            const uRole = (u.role || '').toLowerCase();
                            const docId = normalize(doc.id);

                            // Pengecekan ketat token editor yang ditugaskan (TIDAK bocor ke volunteer lain)
                            const isExactEditor = targetClean && (
                                uNama === targetClean ||
                                (targetNim && (uUser === targetNim || uNim === targetNim || docId === targetNim)) ||
                                uUser === targetClean ||
                                docId === targetClean
                            );

                            if (isExactEditor) {
                                editorTokens.push(u.fcmToken);
                            }

                            // Cek token admin / DPL
                            if (uRole.includes('admin') || uRole.includes('dpl') || uUser === 'admin' || docId === 'admin') {
                                adminTokens.push(u.fcmToken);
                            }
                        }
                    });

                    let targetTokens = [];
                    const statusLower = (task.status || '').toLowerCase();
                    const hasRevisionWord = statusLower.includes('revisi') || (task.revisi && task.revisi !== '-' && task.revisi.trim() !== '');

                    let pushTitle = `Penugasan Video: ${targetEditor}`;
                    let pushBody = `Tugas baru "${task.judul || 'Materi Video'}" telah ditugaskan kepada Anda.`;

                    if (statusLower.includes('menunggu') || statusLower.includes('review')) {
                        // Notifikasi KHUSUS ke Admin: Ada hasil edit yang siap direview
                        targetTokens = adminTokens;
                        pushTitle = `Hasil Video Masuk: ${targetEditor}`;
                        pushBody = `${targetEditor} telah mengirimkan hasil edit video "${task.judul || 'Video'}" untuk direview.`;
                    } else if (hasRevisionWord) {
                        // Notifikasi KHUSUS ke Editor: Ada catatan revisi dari Admin
                        targetTokens = editorTokens;
                        const revDetail = [task.revisi && task.revisi !== '-' ? task.revisi : '', task.note].filter(Boolean).join(': ');
                        pushTitle = `Perlu Revisi Video: ${targetEditor}`;
                        pushBody = `Materi "${task.judul || 'Video'}" ada revisi: ${revDetail || 'Silakan periksa detail revisi di aplikasi.'}`;
                    } else if (statusLower.includes('selesai') || statusLower.includes('setuju') || statusLower.includes('approved')) {
                        // Notifikasi KHUSUS ke Editor: Video disetujui / selesai
                        targetTokens = editorTokens;
                        pushTitle = `Video Selesai & Disetujui!`;
                        pushBody = `Selamat! Video "${task.judul || 'Video'}" yang Anda edit telah disetujui oleh Admin.`;
                    } else if (statusLower.includes('sedang')) {
                        // Sedang dikerjakan -> beri info KHUSUS ke admin
                        targetTokens = adminTokens;
                        pushTitle = `Update Status: ${targetEditor}`;
                        pushBody = `${targetEditor} sedang mengerjakan video "${task.judul || 'Video'}".`;
                    } else {
                        // Status default penugasan awal -> KHUSUS ke Editor
                        targetTokens = editorTokens;
                    }

                    const uniqueTargetTokens = [...new Set(targetTokens)];
                    if (uniqueTargetTokens.length > 0 && typeof window.dispatchPushViaGas === 'function') {
                        console.log(`Menembak notifikasi penugasan khusus ke ${uniqueTargetTokens.length} token untuk:`, targetEditor);
                        window.dispatchPushViaGas({
                            title: pushTitle,
                            body: pushBody,
                            url: `/studio-editor?taskId=${encodeURIComponent(taskId)}`,
                            tokens: uniqueTargetTokens
                        });
                    } else {
                        console.warn("Token target tidak ditemukan atau target belum login/mengizinkan notifikasi. Tidak dikirim ke volunteer lain:", targetEditor);
                    }
                } catch (tokErr) {
                    console.warn("Error matching tokens in saveStudioTask:", tokErr);
                }
            }

            return true;
        } catch (err) {
            console.error("Firestore saveStudioTask error:", err);
        }
    }
    return true;
}

export async function deleteStudioTask(id) {
    if (!id) return false;
    const taskId = String(id);
    state.allEditorTasks = (state.allEditorTasks || []).filter(t => String(t.id) !== taskId);
    localStorage.setItem('volabs_editor_tasks', JSON.stringify(state.allEditorTasks));

    if (db) {
        try {
            await db.collection('studio_tasks').doc(taskId).delete();
            return true;
        } catch (err) {
            console.error("Firestore deleteStudioTask error:", err);
        }
    }
    return true;
}

// --- Absensi Helpers (Local Calendar Day) ---
export function getLocalDateKey(dateInput = new Date()) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function getAbsensiDateKey(item) {
    if (!item || typeof item !== 'object') return '';
    if (typeof item.timestamp === 'number' && item.timestamp > 0) {
        return getLocalDateKey(new Date(item.timestamp));
    }
    if (item.createdAt) {
        const parsed = new Date(item.createdAt);
        if (!isNaN(parsed.getTime())) {
            return getLocalDateKey(parsed);
        }
    }
    const raw = String(item.tanggal || '').trim();
    if (!raw) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const dmyMatch = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmyMatch) {
        return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
    }
    const parsedRaw = new Date(raw);
    return !isNaN(parsedRaw.getTime()) ? getLocalDateKey(parsedRaw) : '';
}

export function filterAbsensiByDate(list, dateKey = getLocalDateKey(new Date())) {
    const target = dateKey || getLocalDateKey(new Date());
    return (list || []).filter(item => getAbsensiDateKey(item) === target);
}

export function extractDriveFileId(itemOrUrl) {
    if (!itemOrUrl) return '';
    if (typeof itemOrUrl === 'object') {
        if (itemOrUrl.driveFileId) return String(itemOrUrl.driveFileId).trim();
        itemOrUrl = itemOrUrl.driveUrl || itemOrUrl.foto || '';
    }
    const str = String(itemOrUrl).trim();
    if (!str || str.startsWith('data:')) return '';
    const m1 = str.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m1 && m1[1]) return m1[1];
    const m2 = str.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    if (m2 && m2[1]) return m2[1];
    return '';
}

function saveAbsensiCacheSafely(list) {
    try {
        const compact = (list || []).slice(0, 40).map((item, idx) => {
            // Hindari memenuhi kuota 5MB localStorage oleh foto base64 lama
            if (idx >= 5 && item && typeof item.foto === 'string' && item.foto.startsWith('data:image')) {
                return { ...item, foto: '' };
            }
            return item;
        });
        localStorage.setItem('volabs_cached_absensi', JSON.stringify(compact));
    } catch (e) {
        try {
            const stripped = (list || []).slice(0, 25).map(item => (
                item && typeof item.foto === 'string' && item.foto.startsWith('data:image')
                    ? { ...item, foto: '' }
                    : item
            ));
            localStorage.setItem('volabs_cached_absensi', JSON.stringify(stripped));
        } catch (_) {
            // Abaikan QuotaExceededError agar tidak memblokir penyimpanan Firestore
        }
    }
}

// --- Absensi ---
export async function saveAbsensiEntry(data) {
    if (!data) return false;
    const now = new Date();
    const entryId = data.id || `ABS-${now.getTime()}-${Math.floor(Math.random() * 1000)}`;
    const fullEntry = {
        id: entryId,
        nama: data.nama || '',
        nim: data.nim || '',
        jabatan: data.jabatan || '',
        divisi: data.divisi || data.jabatan || '',
        semester: data.semester || '',
        fakultas: data.fakultas || '',
        jurusan: data.jurusan || '',
        wa: data.wa || '',
        foto: data.foto || '',
        driveFileId: data.driveFileId || '',
        driveUrl: data.driveUrl || '',
        lat: data.lat || '-',
        lon: data.lon || '-',
        lokasi: data.lokasi || '-',
        notulensi: data.notulensi || '',
        waktu: data.waktu || now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
        tanggal: data.tanggal || getLocalDateKey(now),
        timestamp: now.getTime(),
        createdAt: now.toISOString()
    };

    if (db) {
        await db.collection('absensi').doc(entryId).set(fullEntry);
    }

    // Update local cache safely after Firestore succeeds
    const currentList = [fullEntry, ...(state.absensiList || []).filter(item => item.id !== entryId)];
    state.absensiList = currentList;
    window.todayAbsensiList = filterAbsensiByDate(currentList);
    saveAbsensiCacheSafely(currentList);
    return fullEntry;
}

export async function getAbsensiList(force = false) {
    let list = [];

    // 1. Coba ambil dari Firestore
    if (db) {
        try {
            const snap = await db.collection('absensi').get();
            if (!snap.empty) {
                snap.forEach(doc => {
                    const d = doc.data();
                    if (!String(doc.id).toLowerCase().includes('dummy') && !String(d.nama || '').toLowerCase().includes('dummy')) {
                        list.push({ id: doc.id, ...d });
                    }
                });
            }
        } catch (err) {
            console.warn("Firestore getAbsensiList notice (check Firestore rules):", err);
        }
    }

    // 2. Jika Firestore kosong atau permission denied, ambil langsung dari GAS Google Drive
    if (list.length === 0) {
        try {
            const gasUrl = (import.meta.env && import.meta.env.VITE_APPS_SCRIPT_URL) || "https://script.google.com/macros/s/AKfycbyUoLHplV-EtQRfWlezqY6cIMZIzZm4ag-WMYqPoScTwoVp-XsGzL7MOITPn3SSpthy/exec";
            const res = await fetch(`${gasUrl}?action=get_absensi&t=${Date.now()}`);
            const json = await res.json();
            if (json && json.status === 'success' && Array.isArray(json.data) && json.data.length > 0) {
                list = json.data;
            }
        } catch (gasErr) {
            console.warn("GAS Google Drive absensi fetch notice:", gasErr);
        }
    }

    // 3. Fallback ke local cache jika offline
    if (list.length === 0) {
        try {
            list = JSON.parse(localStorage.getItem('volabs_cached_absensi') || '[]');
        } catch (e) {
            list = [];
        }
    }

    // Sort newest first
    list.sort((a, b) => {
        const timeA = typeof a.timestamp === 'number' ? a.timestamp : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
        const timeB = typeof b.timestamp === 'number' ? b.timestamp : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
        return timeB - timeA;
    });

    state.absensiList = list;
    window.todayAbsensiList = filterAbsensiByDate(list);
    saveAbsensiCacheSafely(list);
    return list;
}

export async function deleteAbsensiEntry(id) {
    if (!id) return false;
    const targetId = String(id).trim();

    // 1. Update local cache immediately
    const currentList = state.absensiList || [];
    const itemToDelete = currentList.find(item => String(item.id).trim() === targetId);
    const updated = currentList.filter(item => String(item.id).trim() !== targetId);
    state.absensiList = updated;
    window.todayAbsensiList = filterAbsensiByDate(updated);
    saveAbsensiCacheSafely(updated);

    // 2. Delete from Firestore
    if (db) {
        try {
            await db.collection('absensi').doc(targetId).delete();
        } catch (err) {
            console.warn("Firestore deleteAbsensiEntry notice:", err);
        }
    }

    // 3. Delete from Google Drive via GAS (uses code.gs action: delete_photo)
    try {
        const driveFileId = extractDriveFileId(itemToDelete);
        if (driveFileId) {
            const gasUrl = (import.meta.env && import.meta.env.VITE_APPS_SCRIPT_URL) || "https://script.google.com/macros/s/AKfycbyUoLHplV-EtQRfWlezqY6cIMZIzZm4ag-WMYqPoScTwoVp-XsGzL7MOITPn3SSpthy/exec";
            fetch(gasUrl, {
                method: "POST",
                mode: "no-cors",
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({
                    action: "delete_photo",
                    driveFileId: driveFileId
                })
            }).catch((e) => console.log("Google Drive photo delete notice:", e));
        }
    } catch (e) {}

    return true;
}

// --- Jurnal KKN ---
export async function saveJurnalEntry(entry) {
    if (!entry) return false;
    const entryId = String(entry.id || `JRN-${Date.now()}`);
    entry.id = entryId;
    entry.updatedAt = new Date().toISOString();
    if (!entry.createdAt) entry.createdAt = new Date().toISOString();

    if (db) {
        try {
            await db.collection('jurnal_kkn').doc(entryId).set(entry, { merge: true });
            return true;
        } catch (err) {
            console.error("Firestore saveJurnalEntry error:", err);
        }
    }
    return true;
}

export async function deleteJurnalEntry(id) {
    if (!id) return false;
    const docId = String(id);
    if (db) {
        try {
            await db.collection('jurnal_kkn').doc(docId).delete();
            return true;
        } catch (err) {
            console.error("Firestore deleteJurnalEntry error:", err);
        }
    }
    return true;
}

// --- App Settings (Uploaders, Editors, Aset Video) ---
export async function saveAsetVideoList(list) {
    if (!Array.isArray(list)) return false;
    state.asetVideoList = list;
    localStorage.setItem('volabs_aset_video_list', JSON.stringify(list));
    if (db) {
        try {
            await db.collection('app_settings').doc('aset_video').set({ list: list, updatedAt: new Date().toISOString() });
            return true;
        } catch (err) {
            console.error("Firestore saveAsetVideoList error:", err);
        }
    }
    return true;
}
