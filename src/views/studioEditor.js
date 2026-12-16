// Studio Editor View Module (Editor Tasks Kanban/Table, Progress Status, Revision Notes, Review & Admin Reassign)
import { state } from '../store/state.js';
import { dataVolunteer } from '../store/initialData.js';
import { db, saveStudioTask, deleteStudioTask } from '../services/firebase.js';
import { showCustomDialog } from '../utils/dialog.js';
import { formatTanggalIndo } from '../utils/helpers.js';
import { navigateTo } from '../router/index.js';
import { getStoredEditorTasks, saveStoredEditorTasks, getVideoEditorsList, normalizeRevisiLabel, getTaskRevisionMap, getRevisionStagesForTask, getTaskResultLinks, renderTaskResultLinksHtml } from './studioUpload.js';
import { buildDonutChartHtml, computeVideoStatusMetrics, buildBreakdownListHtml } from './dasbor.js';
import { getSkeletonCards, getSkeletonTableRows } from '../utils/skeleton.js';

export const studioEditorTemplate = `
        <section id="view-studio-editor" class="view-section">
            <div
                style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 1.25rem;">
                <div>
                    <h3 style="margin: 0; font-size: 1.25rem; color: var(--text-main); font-weight: 700;">Studio Editor</h3>
                </div>
                <div style="display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap;">
                    <div id="editor-info-badge"
                        style="background: var(--bg-tertiary); padding: 5px 12px; border-radius: var(--radius-sm); font-size: 12px; font-weight: 600; color: var(--text-muted); border: 1px solid var(--border-color);">
                        Editor: <span id="editor-info-name" style="color: #6366f1; font-weight: 700;">-</span>
                    </div>
                </div>
            </div>

            <!-- Tabs Nav: Pembelajaran vs Podcast -->
            <div style="display: flex; gap: 8px; border-bottom: 1px solid var(--border-color); margin-bottom: 1rem;">
                <button type="button" class="tab-btn active" id="tab-editor-pembelajaran"
                    onclick="switchEditorTab('pembelajaran')"
                    style="padding: 10px 16px; font-weight: 700; font-size: 13px; border: none; background: none; cursor: pointer; color: #6366f1; border-bottom: 2px solid #6366f1;">
                    Video Pembelajaran
                </button>
                <button type="button" class="tab-btn" id="tab-editor-podcast" onclick="switchEditorTab('podcast')"
                    style="padding: 10px 16px; font-weight: 600; font-size: 13px; border: none; background: none; cursor: pointer; color: var(--text-muted); border-bottom: 2px solid transparent;">
                    Video Podcast
                </button>
            </div>

            <!-- Doughnut Chart & Progres Status Editing Video -->
            <div id="editor-progress-box" class="box-card" style="padding: 1rem 1.25rem; margin-bottom: 1rem;">
                <div class="box-header" style="margin-bottom: 0.9rem; padding-bottom: 0.65rem;">
                    <h3 id="editor-progress-title" class="box-title">Progres Status Editing</h3>
                    <span id="editor-progress-summary-badge" style="font-size: 0.75rem; font-weight: 700; color: #6366f1; background: rgba(99, 102, 241, 0.1); padding: 2px 9px; border-radius: 999px;">0 / 0 Selesai</span>
                </div>
                <div class="chart-breakdown-wrapper">
                    <div class="donut-chart-container" id="studio-editor-donut"></div>
                    <div class="breakdown-list" id="studio-editor-breakdown"></div>
                </div>
            </div>

            <!-- Clickable Progres / Status Pills -->
            <div id="editor-status-pills" style="display: flex; flex-wrap: wrap; gap: 0.45rem; margin-bottom: 0.9rem;">
                <button type="button" class="quick-pill-btn active" data-status="ALL" onclick="window.quickFilterEditorByStatus('ALL')">Semua</button>
                <button type="button" class="quick-pill-btn" data-status="Belum Dikerjakan" onclick="window.quickFilterEditorByStatus('Belum Dikerjakan')">Belum Dikerjakan</button>
                <button type="button" class="quick-pill-btn" data-status="Sedang Dikerjakan" onclick="window.quickFilterEditorByStatus('Sedang Dikerjakan')">Sedang Dikerjakan</button>
                <button type="button" class="quick-pill-btn" data-status="Menunggu Review Admin" onclick="window.quickFilterEditorByStatus('Menunggu Review Admin')">Menunggu Review</button>
                <button type="button" class="quick-pill-btn" data-status="Perlu Revisi" onclick="window.quickFilterEditorByStatus('Perlu Revisi')">Perlu Revisi</button>
                <button type="button" class="quick-pill-btn" data-status="Selesai" onclick="window.quickFilterEditorByStatus('Selesai')">Selesai</button>
                <button type="button" class="quick-pill-btn" data-status="OVERDUE" onclick="window.quickFilterEditorByStatus('OVERDUE')">Lewat Deadline</button>
            </div>

            <!-- Controls bar (Search, Editor, Uploader, Status, Urutkan, Mode Tampilan) -->
            <div class="box-card" style="padding: 0.85rem; margin-bottom: 0.9rem; display: flex; flex-direction: column; gap: 0.65rem;">
                <div style="display: flex; flex-wrap: wrap; gap: 0.55rem; align-items: center; justify-content: space-between;">
                    <input type="text" id="search-editor-input" class="filter-select"
                        placeholder="Cari judul, kode MK, matkul, dosen, host, editor..." oninput="renderStudioEditor()"
                        style="flex: 1 1 220px; min-width: 0;">
                    <div class="view-toggle-btns">
                        <button class="toggle-btn active" id="btn-editor-view-cards"
                            onclick="setEditorViewMode('cards')">Kartu (Mobile)</button>
                        <button class="toggle-btn" id="btn-editor-view-table"
                            onclick="setEditorViewMode('table')">Tabel (Desktop)</button>
                    </div>
                </div>
                <div class="editor-filter-grid">
                    <select id="filter-editor-person" class="filter-select" onchange="renderStudioEditor()">
                        <option value="ALL">Semua Editor</option>
                    </select>
                    <select id="filter-editor-uploader" class="filter-select" onchange="renderStudioEditor()">
                        <option value="ALL">Semua Uploader</option>
                    </select>
                    <select id="filter-editor-status" class="filter-select" onchange="renderStudioEditor()">
                        <option value="ALL">Semua Progres / Status</option>
                        <option value="Belum Dikerjakan">Belum Dikerjakan</option>
                        <option value="Sedang Dikerjakan">Sedang Dikerjakan</option>
                        <option value="Menunggu Review Admin">Menunggu Review Admin</option>
                        <option value="Perlu Revisi">Perlu Revisi</option>
                        <option value="Selesai">Selesai</option>
                        <option value="OVERDUE">Melewati Deadline (Mendesak)</option>
                    </select>
                    <select id="filter-editor-sort" class="filter-select" onchange="renderStudioEditor()">
                        <option value="newest">Terbaru Diupload</option>
                        <option value="deadline_asc">Deadline Terdekat</option>
                        <option value="deadline_desc">Deadline Terjauh</option>
                        <option value="status">Urutkan Progres</option>
                    </select>
                </div>
            </div>

            <div style="font-size: 0.85rem; color: var(--text-muted); font-weight: 600; margin-bottom: 0.75rem; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px;">
                <span id="editor-counter-label">Menampilkan 0 tugas</span>
                <button type="button" id="btn-reset-editor-filter" onclick="window.resetEditorFilters()" class="btn-secondary" style="display: none; padding: 3px 10px; font-size: 11px;">Reset Filter</button>
            </div>

            <!-- Container Kartu & Tabel -->
            <div id="editor-cards-container" class="cards-container">
                ${getSkeletonCards(3)}
            </div>
            <div id="editor-table-container" class="table-wrapper" style="display: none;">
                <table class="content-table">
                    <thead id="editor-table-head"></thead>
                    <tbody id="editor-table-body">
                        ${getSkeletonTableRows(7, 4)}
                    </tbody>
                </table>
            </div>
        </section>

        <!-- SUB-VIEW 1: FORM TAMBAH / EDIT RENCANA KONTEN (/konten/tambah & /konten/edit) -->

        <section id="view-studio-editor-detail" class="view-section">
            <div class="subview-header-bar">
                <div class="subview-header-left">
                    <button type="button" class="btn-back-nav" onclick="navigateTo('/studio-editor')">
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" style="width: 16px; height: 16px;">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
                        </svg>
                        <span>Kembali ke Studio Editor</span>
                    </button>
                    <div>
                        <h2 class="subview-title" id="modal-editor-title">Kelola Tugas Editor</h2>
                    </div>
                </div>
            </div>
            <div class="subview-card-form">
                <input type="hidden" id="modal-editor-task-id">
                <input type="hidden" id="modal-editor-task-tipe">

                <!-- Task Details Summary Card -->
                <div style="background: var(--bg-tertiary); border: 1px solid var(--border-color); border-radius: var(--radius-sm); padding: 12px; margin-bottom: 1rem;">
                    <div style="font-weight: 800; font-size: 14px; color: var(--text-main); margin-bottom: 4px;" id="modal-editor-display-judul">-</div>
                    <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 8px;" id="modal-editor-display-sub">-</div>
                    <div style="display: flex; flex-wrap: wrap; gap: 6px; font-size: 11px;">
                        <span id="modal-editor-display-deadline" style="background: rgba(239, 68, 68, 0.1); color: #ef4444; padding: 2px 8px; border-radius: 12px; font-weight: 700;">Deadline: -</span>
                        <span id="modal-editor-display-status" style="background: var(--bg-secondary); color: var(--text-main); padding: 2px 8px; border-radius: 12px; font-weight: 600;">Status: -</span>
                        <span id="modal-editor-display-assigned" style="background: rgba(99, 102, 241, 0.1); color: #6366f1; padding: 2px 8px; border-radius: 12px; font-weight: 700;">Editor: -</span>
                    </div>
                </div>

                <!-- Bahan Mentah Links -->
                <div style="display: flex; gap: 8px; margin-bottom: 1rem;">
                    <a id="modal-editor-link-raw" href="#" target="_blank" class="btn-secondary"
                        style="flex: 1; padding: 8px; font-size: 12px; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; color: var(--primary); border-color: rgba(188, 48, 95, 0.3);">
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" style="width: 14px; height: 14px;">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                        <span>Buka Raw Video (Drive)</span>
                    </a>
                    <a id="modal-editor-link-storyboard" href="#" target="_blank" class="btn-secondary"
                        style="flex: 1; padding: 8px; font-size: 12px; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px;">
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" style="width: 14px; height: 14px;">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        <span>Buka Storyboard</span>
                    </a>
                </div>

                <!-- Alert Revisi Note (Muncul jika ada revisi) -->
                <div id="modal-editor-revisi-alert"
                    style="display: none; background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.4); border-radius: var(--radius-sm); padding: 10px 12px; margin-bottom: 1rem;">
                    <div style="font-weight: 700; font-size: 12px; color: #b45309; display: flex; align-items: center; gap: 6px; margin-bottom: 4px;">
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" style="width: 16px; height: 16px;">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                        <span id="modal-editor-revisi-title">Catatan Revisi</span>
                    </div>
                    <div id="modal-editor-revisi-content" style="font-size: 12px; color: var(--text-main); line-height: 1.4;">-</div>
                </div>

                <!-- Input Hasil Edit & Status Pengerjaan bagi Volunteer -->
                <div id="modal-editor-volunteer-status-group" class="form-group" style="margin-bottom: 0.85rem;">
                    <label class="form-label" style="font-size: 12px; font-weight: 700;">Status Pengerjaan Anda</label>
                    <select id="modal-editor-volunteer-status" class="form-select" style="font-size: 12px;">
                        <option value="Sedang Dikerjakan">Sedang Dikerjakan (Dalam Proses Editing)</option>
                        <option value="Menunggu Review Admin">Menunggu Review Admin (Selesai Diedit & Kirim Link)</option>
                    </select>
                </div>

                <div class="form-group" style="margin-bottom: 0.85rem;">
                    <label class="form-label" style="font-size: 12px; font-weight: 700;">Link Hasil Edit Awal (Google Drive / YouTube Unlisted)</label>
                    <input type="url" id="modal-editor-input-hasil" class="form-input" placeholder="https://drive.google.com/file/d/...">
                    <div id="modal-editor-revisi-links-section" style="display: none; margin-top: 0.75rem; padding: 10px 12px; background: rgba(239, 68, 68, 0.05); border: 1px dashed rgba(239, 68, 68, 0.35); border-radius: 8px;">
                        <div style="font-size: 11.5px; font-weight: 800; color: #b91c1c; margin-bottom: 6px;">
                            Link Hasil Revisi (Diisi sesuai tahap revisi)
                        </div>
                        <div id="modal-editor-revisi-inputs-container" style="display: flex; flex-direction: column; gap: 8px;"></div>
                    </div>
                    <div id="modal-editor-history-box" style="display: none; margin-top: 8px; padding: 8px 10px; background: var(--bg-tertiary); border-radius: 8px; border: 1px solid var(--border-color);">
                        <div style="font-size: 11px; font-weight: 700; color: var(--text-muted); margin-bottom: 5px;">Direktori Link Hasil & Riwayat Revisi:</div>
                        <div id="modal-editor-history-links" style="display: flex; flex-wrap: wrap; gap: 6px;"></div>
                    </div>
                </div>

                <!-- Admin Only Fields: Kontrol Penuh Tugas, Jadwal & Pindah Editor -->
                <div id="modal-editor-admin-fields"
                    style="display: none; border-top: 1px dashed var(--border-color); padding-top: 0.95rem; margin-top: 0.85rem;">
                    <div style="font-size: 12.5px; font-weight: 800; color: var(--primary); margin-bottom: 0.65rem; display: flex; align-items: center; gap: 6px;">
                        <span>Kontrol Penuh Administrator (Jadwal, Tugas & Pindah Editor)</span>
                    </div>
                    <div style="background: rgba(99, 102, 241, 0.06); border: 1px dashed rgba(99, 102, 241, 0.35); border-radius: var(--radius-sm); padding: 10px 12px; margin-bottom: 0.85rem;">
                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px;">
                            <div class="form-group" style="margin-bottom: 0;">
                                <label class="form-label" style="font-size: 11px; font-weight: 700; color: #4f46e5;">Editor Ditugaskan (Pindahkan Tugas)</label>
                                <select id="modal-editor-admin-editor" class="form-select" style="font-size: 12px;"></select>
                            </div>
                            <div class="form-group" style="margin-bottom: 0;">
                                <label class="form-label" style="font-size: 11px; font-weight: 700; color: #ef4444;">Jadwal / Tenggat Deadline</label>
                                <input type="date" id="modal-editor-admin-deadline" class="form-input" style="font-size: 12px;">
                            </div>
                        </div>
                        <div style="font-size: 11px; color: var(--text-muted); margin-top: 6px; line-height: 1.4;">
                            Jika editor sebelumnya berhalangan/mangkrak, pilih editor baru di atas untuk memindahkan tugas & mengirim notifikasi penugasan otomatis ke HP editor pengganti.
                        </div>
                    </div>

                    <div class="form-group" style="margin-bottom: 0.75rem;">
                        <label class="form-label" style="font-size: 11px; font-weight: 700;">Judul / Topik Video</label>
                        <input type="text" id="modal-editor-admin-judul" class="form-input" style="font-size: 12px;" placeholder="Judul materi video...">
                    </div>

                    <!-- Admin Detail Pembelajaran -->
                    <div id="modal-editor-admin-pem-fields" style="display: none; margin-bottom: 0.75rem;">
                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin-bottom: 0.65rem;">
                            <div class="form-group" style="margin-bottom: 0;">
                                <label class="form-label" style="font-size: 11px; font-weight: 700;">Kode MK</label>
                                <input type="text" id="modal-editor-admin-kodemk" class="form-input" style="font-size: 12px;">
                            </div>
                            <div class="form-group" style="margin-bottom: 0;">
                                <label class="form-label" style="font-size: 11px; font-weight: 700;">Mata Kuliah</label>
                                <input type="text" id="modal-editor-admin-matkul" class="form-input" style="font-size: 12px;">
                            </div>
                            <div class="form-group" style="margin-bottom: 0;">
                                <label class="form-label" style="font-size: 11px; font-weight: 700;">Dosen Pengampu</label>
                                <input type="text" id="modal-editor-admin-dosen" class="form-input" style="font-size: 12px;">
                            </div>
                        </div>
                        <div class="form-group" style="margin-bottom: 0;">
                            <label class="form-label" style="font-size: 11px; font-weight: 700;">Link Storyboard (Docs / Drive)</label>
                            <input type="url" id="modal-editor-admin-storyboard" class="form-input" style="font-size: 12px;">
                        </div>
                    </div>

                    <!-- Admin Detail Podcast -->
                    <div id="modal-editor-admin-pod-fields" style="display: none; margin-bottom: 0.75rem;">
                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px;">
                            <div class="form-group" style="margin-bottom: 0;">
                                <label class="form-label" style="font-size: 11px; font-weight: 700;">Host Podcast</label>
                                <input type="text" id="modal-editor-admin-host" class="form-input" style="font-size: 12px;">
                            </div>
                            <div class="form-group" style="margin-bottom: 0;">
                                <label class="form-label" style="font-size: 11px; font-weight: 700;">Narasumber</label>
                                <input type="text" id="modal-editor-admin-narasumber" class="form-input" style="font-size: 12px;">
                            </div>
                        </div>
                    </div>

                    <div class="form-group" style="margin-bottom: 0.75rem;">
                        <label class="form-label" style="font-size: 11px; font-weight: 700;">Link Raw Video (Google Drive)</label>
                        <input type="url" id="modal-editor-admin-raw" class="form-input" style="font-size: 12px;">
                    </div>

                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 0.85rem;">
                        <div class="form-group">
                            <label class="form-label" style="font-size: 11px; font-weight: 700;">Status Task</label>
                            <select id="modal-editor-admin-status" class="form-select" style="font-size: 12px;" onchange="window.handleAdminEditorStatusChange && window.handleAdminEditorStatusChange()">
                                <option value="Belum Dikerjakan">Belum Dikerjakan</option>
                                <option value="Sedang Dikerjakan">Sedang Dikerjakan</option>
                                <option value="Menunggu Review Admin">Menunggu Review Admin</option>
                                <option value="Perlu Revisi">Perlu Revisi</option>
                                <option value="Selesai">Selesai</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label class="form-label" style="font-size: 11px; font-weight: 700;">Status Revisi</label>
                            <input type="text" id="modal-editor-admin-revisi" class="form-input" style="font-size: 12px;" placeholder="Contoh: Revisi 1, Revisi 2, atau -" oninput="window.handleAdminEditorRevisiInput && window.handleAdminEditorRevisiInput()">
                        </div>
                    </div>
                    <div class="form-group">
                        <label class="form-label" style="font-size: 11px; font-weight: 700;">Catatan / Note Revisi</label>
                        <textarea id="modal-editor-admin-note" class="form-input" rows="2" style="font-size: 12px;" placeholder="Tuliskan catatan perbaikan atau instruksi revisi..."></textarea>
                    </div>
                </div>

                <div style="padding: 0.85rem 0 0; display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--border-color); margin-top: 1rem;">
                    <button type="button" class="btn-secondary" id="modal-editor-btn-delete" onclick="handleDeleteEditorTask()"
                        style="color: #ef4444; border-color: rgba(239, 68, 68, 0.3); display: none;">
                        Hapus Tugas
                    </button>
                    <div style="display: flex; gap: 8px; margin-left: auto;">
                        <button type="button" class="btn-secondary" onclick="navigateTo('/studio-editor')">Batal</button>
                        <button type="button" class="btn-primary" onclick="submitEditorTaskModal()"
                            style="background: #6366f1; border-color: #6366f1; color: #fff;">
                            Simpan & Update
                        </button>
                    </div>
                </div>
            </div>
        </section>
`;

let currentEditorTab = 'pembelajaran';
let editorViewMode = window.innerWidth <= 850 ? 'cards' : 'table';

export function switchEditorTab(tab) {
    currentEditorTab = tab;
    state.currentEditorTab = tab;
    const btnPem = document.getElementById('tab-editor-pembelajaran');
    const btnPod = document.getElementById('tab-editor-podcast');

    if (btnPem && btnPod) {
        if (tab === 'pembelajaran') {
            btnPem.classList.add('active');
            btnPem.style.color = '#6366f1';
            btnPem.style.borderBottom = '2px solid #6366f1';
            btnPod.classList.remove('active');
            btnPod.style.color = 'var(--text-muted)';
            btnPod.style.borderBottom = '2px solid transparent';
        } else {
            btnPod.classList.add('active');
            btnPod.style.color = '#6366f1';
            btnPod.style.borderBottom = '2px solid #6366f1';
            btnPem.classList.remove('active');
            btnPem.style.color = 'var(--text-muted)';
            btnPem.style.borderBottom = '2px solid transparent';
        }
    }
    renderStudioEditor();
}

export function setEditorViewMode(mode) {
    editorViewMode = mode;
    state.editorViewMode = mode;
    const cards = document.getElementById('editor-cards-container');
    const table = document.getElementById('editor-table-container');
    const btnCards = document.getElementById('btn-editor-view-cards');
    const btnTable = document.getElementById('btn-editor-view-table');

    if (mode === 'cards') {
        if (cards) cards.style.display = 'grid';
        if (table) table.style.display = 'none';
        if (btnCards) btnCards.classList.add('active');
        if (btnTable) btnTable.classList.remove('active');
    } else {
        if (cards) cards.style.display = 'none';
        if (table) table.style.display = 'block';
        if (btnCards) btnCards.classList.remove('active');
        if (btnTable) btnTable.classList.add('active');
    }
}

function getTodayKeyLocal() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function isTaskOverdue(t) {
    if (!t || !t.deadline || t.deadline === '-') return false;
    const st = (t.status || '').trim();
    if (st === 'Selesai' || st === 'Disetujui') return false;
    return String(t.deadline).trim() < getTodayKeyLocal();
}

function populateEditorFilterDropdowns(tabTasks, isAdmin) {
    const editorSelect = document.getElementById('filter-editor-person');
    const uploaderSelect = document.getElementById('filter-editor-uploader');
    const norm = (s) => (s || '').trim();

    if (editorSelect) {
        if (!isAdmin && state.currentUser) {
            editorSelect.style.display = 'none';
            editorSelect.value = 'ALL';
        } else {
            editorSelect.style.display = '';
            const prevVal = editorSelect.value || 'ALL';
            const names = new Set(getVideoEditorsList());
            tabTasks.forEach(t => {
                const n = norm(t.editor || t.assignedEditor || t.editorName);
                if (n) names.add(n);
            });
            const sorted = Array.from(names).sort((a, b) => a.localeCompare(b, 'id'));
            editorSelect.innerHTML = '<option value="ALL">Semua Editor</option>' +
                sorted.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${n}</option>`).join('');
            editorSelect.value = (prevVal === 'ALL' || sorted.includes(prevVal)) ? prevVal : 'ALL';
        }
    }

    if (uploaderSelect) {
        const prevUp = uploaderSelect.value || 'ALL';
        const upSet = new Set();
        tabTasks.forEach(t => {
            const u = norm(t.uploader);
            if (u) upSet.add(u);
        });
        const sortedUps = Array.from(upSet).sort((a, b) => a.localeCompare(b, 'id'));
        uploaderSelect.innerHTML = '<option value="ALL">Semua Uploader</option>' +
            sortedUps.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${n}</option>`).join('');
        uploaderSelect.value = (prevUp === 'ALL' || sortedUps.includes(prevUp)) ? prevUp : 'ALL';
    }
}

function updateEditorProgressPills(scopedTasks, activeStatus) {
    const counts = {
        ALL: scopedTasks.length,
        'Belum Dikerjakan': 0,
        'Sedang Dikerjakan': 0,
        'Menunggu Review Admin': 0,
        'Perlu Revisi': 0,
        'Selesai': 0,
        OVERDUE: 0
    };
    scopedTasks.forEach(t => {
        const st = t.status || 'Belum Dikerjakan';
        if (counts.hasOwnProperty(st)) counts[st]++;
        if (isTaskOverdue(t)) counts.OVERDUE++;
    });

    const labels = {
        ALL: `Semua (${counts.ALL})`,
        'Belum Dikerjakan': `Belum (${counts['Belum Dikerjakan']})`,
        'Sedang Dikerjakan': `Proses (${counts['Sedang Dikerjakan']})`,
        'Menunggu Review Admin': `Review (${counts['Menunggu Review Admin']})`,
        'Perlu Revisi': `Revisi (${counts['Perlu Revisi']})`,
        'Selesai': `Selesai (${counts['Selesai']})`,
        OVERDUE: `Telat (${counts.OVERDUE})`
    };

    document.querySelectorAll('#editor-status-pills .quick-pill-btn').forEach(btn => {
        const stKey = btn.dataset.status;
        if (labels[stKey]) btn.textContent = labels[stKey];
        btn.classList.toggle('active', stKey === activeStatus);
    });
}

export function renderStudioEditor() {
    const tasks = getStoredEditorTasks();
    const targetTipe = currentEditorTab === 'pembelajaran' ? 'Video Pembelajaran' : 'Video Podcast';
    const isAdmin = state.currentUser && (state.currentUser.role === 'Super Admin' || state.currentUser.role === 'Admin' || state.currentUser.role === 'DPL');
    const normName = (s) => (s || '').toLowerCase().replace(/['’`]/g, "'").replace(/\s+/g, ' ').trim();

    const tabTasks = tasks.filter(t => t.tipe === targetTipe);
    populateEditorFilterDropdowns(tabTasks, isAdmin);

    const searchVal = (document.getElementById('search-editor-input')?.value || document.getElementById('search-editor')?.value || '').toLowerCase().trim();
    const filterStatus = document.getElementById('filter-editor-status')?.value || 'ALL';
    const filterEditor = document.getElementById('filter-editor-person')?.value || 'ALL';
    const filterUploader = document.getElementById('filter-editor-uploader')?.value || 'ALL';
    const sortBy = document.getElementById('filter-editor-sort')?.value || 'newest';

    const editorInfoNameEl = document.getElementById('editor-info-name');
    if (editorInfoNameEl && state.currentUser) {
        editorInfoNameEl.textContent = isAdmin
            ? 'Semua Editor (Mode Admin)'
            : (state.currentUser.namaLengkap || '-');
    }

    // Tugas yang sesuai hak akses & editor/uploader terpilih (untuk hitung badge progres)
    const scopeTasks = tabTasks.filter(t => {
        if (!isAdmin && state.currentUser) {
            const myName = normName(state.currentUser.namaLengkap);
            const ed = normName(t.editor || t.assignedEditor || t.editorName);
            if (ed !== myName) return false;
        } else if (filterEditor !== 'ALL') {
            const ed = (t.editor || t.assignedEditor || '').trim();
            if (normName(ed) !== normName(filterEditor)) return false;
        }
        if (filterUploader !== 'ALL') {
            if (normName(t.uploader) !== normName(filterUploader)) return false;
        }
        return true;
    });

    updateEditorProgressPills(scopeTasks, filterStatus);

    // Render Doughnut Chart & Progress Breakdown sesuai cakupan aktif (tab + filter editor)
    const edMetrics = computeVideoStatusMetrics(scopeTasks);
    const progTitleEl = document.getElementById('editor-progress-title');
    if (progTitleEl) {
        const personLabel = (!isAdmin && state.currentUser)
            ? state.currentUser.namaLengkap
            : (filterEditor !== 'ALL' ? filterEditor : 'Semua Editor');
        progTitleEl.textContent = `Progres Editing (${targetTipe}) — ${personLabel}`;
    }
    const progBadgeEl = document.getElementById('editor-progress-summary-badge');
    if (progBadgeEl) {
        progBadgeEl.textContent = `${edMetrics.done} / ${edMetrics.total} Selesai (${edMetrics.donePct}%)`;
    }
    const studioDonutEl = document.getElementById('studio-editor-donut');
    if (studioDonutEl) {
        studioDonutEl.innerHTML = buildDonutChartHtml(edMetrics.chartItems, edMetrics.total, 'Selesai', `${edMetrics.donePct}%`);
    }
    const studioBreakdownEl = document.getElementById('studio-editor-breakdown');
    if (studioBreakdownEl) {
        studioBreakdownEl.innerHTML = buildBreakdownListHtml(edMetrics.chartItems, edMetrics.total);
    }

    const hasActiveFilter = Boolean(searchVal || filterStatus !== 'ALL' || (isAdmin && filterEditor !== 'ALL') || filterUploader !== 'ALL' || sortBy !== 'newest');
    const resetBtn = document.getElementById('btn-reset-editor-filter');
    if (resetBtn) resetBtn.style.display = hasActiveFilter ? 'inline-flex' : 'none';

    const filtered = scopeTasks.filter(t => {
        if (filterStatus === 'OVERDUE') {
            if (!isTaskOverdue(t)) return false;
        } else if (filterStatus !== 'ALL' && (t.status || 'Belum Dikerjakan') !== filterStatus) {
            return false;
        }

        if (searchVal) {
            const matchJudul = (t.judul || '').toLowerCase().includes(searchVal);
            const matchKodeMk = (t.kodeMk || '').toLowerCase().includes(searchVal);
            const matchMatkul = (t.mataKuliah || '').toLowerCase().includes(searchVal);
            const matchDosen = (t.dosen || '').toLowerCase().includes(searchVal);
            const matchHost = (t.host || '').toLowerCase().includes(searchVal);
            const matchNara = (t.narasumber || '').toLowerCase().includes(searchVal);
            const matchEd = (t.editor || t.assignedEditor || '').toLowerCase().includes(searchVal);
            const matchUp = (t.uploader || '').toLowerCase().includes(searchVal);
            if (!matchJudul && !matchKodeMk && !matchMatkul && !matchDosen && !matchHost && !matchNara && !matchEd && !matchUp) return false;
        }
        return true;
    });

    const statusOrder = { 'Perlu Revisi': 1, 'Menunggu Review Admin': 2, 'Belum Dikerjakan': 3, 'Sedang Dikerjakan': 4, 'Selesai': 5 };
    filtered.sort((a, b) => {
        if (sortBy === 'deadline_asc') return (a.deadline || '9999-99-99').localeCompare(b.deadline || '9999-99-99');
        if (sortBy === 'deadline_desc') return (b.deadline || '').localeCompare(a.deadline || '');
        if (sortBy === 'status') return (statusOrder[a.status || 'Belum Dikerjakan'] || 9) - (statusOrder[b.status || 'Belum Dikerjakan'] || 9);
        return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    const countEl = document.getElementById('editor-counter-label');
    if (countEl) countEl.textContent = `Menampilkan ${filtered.length} tugas (${targetTipe})`;

    const cardsContainer = document.getElementById('editor-cards-container');
    if (cardsContainer) {
        if (filtered.length === 0) {
            cardsContainer.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 40px 20px; color: var(--text-muted); background: var(--bg-secondary); border-radius: var(--radius-lg); border: 1px dashed var(--border-color);">
                    <div style="font-weight: 700; font-size: 14px; margin-bottom: 4px;">Tidak Ada Tugas Editing</div>
                    <div style="font-size: 12px;">Belum ada penugasan video yang cocok dengan kriteria filter saat ini.</div>
                </div>
            `;
        } else {
            cardsContainer.innerHTML = filtered.map(t => {
                const statusColor = t.status === 'Selesai' ? '#10b981' : (t.status === 'Perlu Revisi' ? '#ef4444' : '#f59e0b');
                const isPembelajaran = t.tipe === 'Video Pembelajaran';
                const kodeMkBadge = (isPembelajaran && t.kodeMk)
                    ? `<span style="font-family: monospace; font-size: 10.5px; background: rgba(99, 102, 241, 0.15); color: #6366f1; padding: 1px 6px; border-radius: 4px; font-weight: 700; margin-right: 4px;">${t.kodeMk}</span>`
                    : '';
                const info1 = isPembelajaran
                    ? `<span>${kodeMkBadge}Mata Kuliah: <b>${t.mataKuliah || '-'}</b></span> &bull; <span>Dosen: <b>${t.dosen || '-'}</b></span>`
                    : `<span>Host: <b>${t.host || '-'}</b></span> &bull; <span>Narasumber: <b>${t.narasumber || '-'}</b></span>`;

                const hasRevision = t.revisi && t.revisi !== '-' && t.revisi.trim() !== '';
                const revisiBadge = hasRevision ? `
                    <span style="font-size: 10px; background: rgba(239, 68, 68, 0.1); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.3); padding: 1px 6px; border-radius: 6px; font-weight: 700;">
                        ${t.revisi}
                    </span>
                ` : '';

                const revisiNoteBlock = (hasRevision && t.note) ? `
                    <div style="background: rgba(245, 158, 11, 0.08); border-left: 3px solid #f59e0b; padding: 6px 10px; border-radius: 4px; font-size: 11.5px; margin-bottom: 10px; color: var(--text-main);">
                        <strong style="color: #b45309;">Catatan Revisi:</strong> ${t.note}
                    </div>
                ` : '';

                const storyboardLink = (isPembelajaran && t.storyboard) ? `
                    <a href="${t.storyboard}" target="_blank" class="btn-secondary" style="padding: 4px 8px; font-size: 11px; text-decoration: none;">
                        Storyboard
                    </a>
                ` : '';

                return `
                    <div class="content-card">
                        <div class="card-top" style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 6px;">
                            <div style="font-weight: 800; font-size: 14px; color: var(--text-main); line-height: 1.3;">${t.judul}</div>
                            <div style="display: flex; gap: 4px; align-items: center;">
                                ${revisiBadge}
                                <span style="font-size: 10px; background: ${statusColor}18; color: ${statusColor}; border: 1px solid ${statusColor}40; padding: 2px 8px; border-radius: 12px; font-weight: 700; white-space: nowrap;">
                                    ${t.status || 'Belum Dikerjakan'}
                                </span>
                            </div>
                        </div>
                        <div style="font-size: 11.5px; color: var(--text-muted); margin-bottom: 8px; line-height: 1.4;">
                            ${info1}
                        </div>
                        ${revisiNoteBlock}
                        <div style="display: flex; flex-wrap: wrap; gap: 6px; font-size: 11px; margin-bottom: 10px;">
                            <span style="background: rgba(239, 68, 68, 0.1); color: #ef4444; padding: 2px 8px; border-radius: 6px; font-weight: 700; border: 1px solid ${isTaskOverdue(t) ? '#ef4444' : 'transparent'};">
                                Deadline: ${formatTanggalIndo(t.deadline)}${isTaskOverdue(t) ? ' (Telat)' : ''}
                            </span>
                            <span style="background: rgba(99, 102, 241, 0.1); color: #6366f1; padding: 2px 8px; border-radius: 6px; font-weight: 700;">
                                Editor: ${t.editor || t.assignedEditor || '-'}
                            </span>
                        </div>
                        <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 10px;">
                            ${renderTaskResultLinksHtml(t, { compact: false })}
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--border-color); padding-top: 8px; margin-top: auto; gap: 6px; flex-wrap: wrap;">
                            <div style="display: flex; gap: 6px;">
                                <a href="${t.rawVideo}" target="_blank" class="btn-secondary" style="padding: 4px 8px; font-size: 11px; text-decoration: none; color: var(--primary); border-color: rgba(188, 48, 95, 0.3);">
                                    Raw Video
                                </a>
                                ${storyboardLink}
                            </div>
                            <button type="button" class="btn-primary" style="background: #6366f1; border-color: #6366f1; color: #fff; padding: 5px 12px; font-size: 11.5px; display: inline-flex; align-items: center; gap: 4px;" onclick="window.openEditorTaskModal('${t.id}')">
                                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" style="width: 14px; height: 14px;"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
                                <span>${isAdmin ? 'Review / Edit' : 'Kerjakan / Edit'}</span>
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    const tableHead = document.getElementById('editor-table-head');
    const tableBody = document.getElementById('editor-table-body');
    const isPembelajaran = targetTipe === 'Video Pembelajaran';

    if (tableHead) {
        tableHead.innerHTML = `
            <tr>
                <th style="width: 40px; text-align: center;">No</th>
                <th>Judul</th>
                <th>${isPembelajaran ? 'Mata Kuliah & Dosen' : 'Host & Narasumber'}</th>
                <th>Editor</th>
                <th>Deadline</th>
                <th>Status</th>
                <th>Revisi & Note</th>
                <th>Bahan Mentah</th>
                <th>Hasil Edit & Revisi</th>
                <th style="text-align: center;">Aksi</th>
            </tr>
        `;
    }

    if (tableBody) {
        if (filtered.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 30px; color: var(--text-muted);">Tidak ada penugasan editing.</td></tr>`;
        } else {
            tableBody.innerHTML = filtered.map((t, idx) => {
                const statusColor = t.status === 'Selesai' ? '#10b981' : (t.status === 'Perlu Revisi' ? '#ef4444' : '#f59e0b');
                const kodeMkTableBadge = (isPembelajaran && t.kodeMk)
                    ? `<span style="font-family: monospace; font-size: 10px; background: rgba(99, 102, 241, 0.15); color: #6366f1; padding: 1px 5px; border-radius: 4px; font-weight: 700; margin-right: 4px;">${t.kodeMk}</span>`
                    : '';
                const infoCol = isPembelajaran
                    ? `<div>${kodeMkTableBadge}<strong>${t.mataKuliah || '-'}</strong><div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">${t.dosen || '-'}</div></div>`
                    : `<div><strong>Host: ${t.host || '-'}</strong><div style="font-size: 11px; color: var(--text-muted);">Nara: ${t.narasumber || '-'}</div></div>`;

                const hasRev = t.revisi && t.revisi !== '-' && t.revisi.trim() !== '';
                const revCell = hasRev
                    ? `<span style="color: #ef4444; font-weight: 700; font-size: 11px;">${t.revisi}</span><div style="font-size: 10px; color: var(--text-muted);">${t.note || ''}</div>`
                    : '<span style="color: var(--text-muted); font-size: 11px;">-</span>';

                return `
                    <tr>
                        <td style="text-align: center; font-weight: 600; font-size: 12px;">${idx + 1}</td>
                        <td>
                            <div style="font-weight: 700; font-size: 13px;">${t.judul}</div>
                        </td>
                        <td>${infoCol}</td>
                        <td>
                            <span style="font-size: 12px; font-weight: 700; color: #6366f1;">${t.editor || t.assignedEditor || '-'}</span>
                        </td>
                        <td style="white-space: nowrap; font-size: 12px; font-weight: 600; color: #ef4444;">${formatTanggalIndo(t.deadline)}</td>
                        <td>
                            <span style="font-size: 11px; background: ${statusColor}18; color: ${statusColor}; border: 1px solid ${statusColor}40; padding: 2px 8px; border-radius: 12px; font-weight: 700; white-space: nowrap;">
                                ${t.status || 'Belum Dikerjakan'}
                            </span>
                        </td>
                        <td>${revCell}</td>
                        <td style="white-space: nowrap;">
                            <div style="display: flex; gap: 4px;">
                                <a href="${t.rawVideo}" target="_blank" class="btn-secondary" style="padding: 2px 6px; font-size: 11px; text-decoration: none;">Raw</a>
                                ${t.storyboard ? `<a href="${t.storyboard}" target="_blank" class="btn-secondary" style="padding: 2px 6px; font-size: 11px; text-decoration: none;">Story</a>` : ''}
                            </div>
                        </td>
                        <td>${renderTaskResultLinksHtml(t, { compact: true })}</td>
                        <td style="text-align: center;">
                            <button type="button" class="btn-primary" style="background: #6366f1; border-color: #6366f1; color: #fff; padding: 4px 8px; font-size: 11px;" onclick="window.openEditorTaskModal('${t.id}')">
                                Edit
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        }
    }
}

export function openEditorTaskModal(taskId) {
    const tasks = getStoredEditorTasks();
    const t = tasks.find(x => String(x.id) === String(taskId));
    if (!t) return;

    const isAdmin = state.currentUser && (state.currentUser.role === 'Super Admin' || state.currentUser.role === 'Admin' || state.currentUser.role === 'DPL');

    document.getElementById('modal-editor-task-id').value = t.id;
    document.getElementById('modal-editor-task-tipe').value = t.tipe || 'Video Pembelajaran';

    document.getElementById('modal-editor-display-judul').textContent = t.judul || '-';
    const isPembelajaran = t.tipe === 'Video Pembelajaran';
    document.getElementById('modal-editor-display-sub').textContent = isPembelajaran
        ? `${t.kodeMk ? '[' + t.kodeMk + '] ' : ''}Mata Kuliah: ${t.mataKuliah || '-'} | Dosen: ${t.dosen || '-'}`
        : `Host: ${t.host || '-'} | Narasumber: ${t.narasumber || '-'}`;

    document.getElementById('modal-editor-display-deadline').textContent = `Deadline: ${formatTanggalIndo(t.deadline)}`;
    document.getElementById('modal-editor-display-status').textContent = `Status: ${t.status || 'Belum Dikerjakan'}`;
    document.getElementById('modal-editor-display-assigned').textContent = `Editor: ${t.editor || t.assignedEditor || '-'}`;

    const linkRaw = document.getElementById('modal-editor-link-raw');
    if (linkRaw) linkRaw.href = t.rawVideo || '#';

    const linkStory = document.getElementById('modal-editor-link-storyboard');
    if (linkStory) {
        if (isPembelajaran && t.storyboard) {
            linkStory.href = t.storyboard;
            linkStory.style.display = 'inline-flex';
        } else {
            linkStory.style.display = 'none';
        }
    }

    const alertRev = document.getElementById('modal-editor-revisi-alert');
    const hasRev = t.revisi && t.revisi !== '-' && t.revisi.trim() !== '';
    if (alertRev) {
        if (hasRev) {
            alertRev.style.display = 'block';
            document.getElementById('modal-editor-revisi-title').textContent = `Catatan ${t.revisi} dari Admin:`;
            document.getElementById('modal-editor-revisi-content').textContent = t.note || 'Silakan cek dan sesuaikan kembali hasil video editing.';
        } else {
            alertRev.style.display = 'none';
        }
    }

    const existingMap = getTaskRevisionMap(t);
    const activeRevInitial = normalizeRevisiLabel(t.revisi);
    let initialHasilUrl = (t.hasilAwal || '').trim();
    if (!initialHasilUrl && Array.isArray(t.hasilHistory)) {
        const firstHist = t.hasilHistory.find(h => h && (!h.label || /^hasil\s*(utama|awal|terbaru)?$/i.test(String(h.label).trim())));
        if (firstHist) initialHasilUrl = String(firstHist.url || '').trim();
    }
    if (!initialHasilUrl && !activeRevInitial && t.status !== 'Perlu Revisi') {
        initialHasilUrl = (t.hasilEdit || '').trim();
    }
    document.getElementById('modal-editor-input-hasil').value = initialHasilUrl;

    renderModalRevisionUrlInputs(t, t.revisi, existingMap);

    const histBox = document.getElementById('modal-editor-history-box');
    const histLinks = document.getElementById('modal-editor-history-links');
    if (histBox && histLinks) {
        const { versions } = getTaskResultLinks(t);
        if (versions.length > 0) {
            histBox.style.display = 'block';
            histLinks.innerHTML = versions.map(v => `
                <a href="${String(v.url).replace(/"/g, '&quot;')}" target="_blank" class="btn-secondary"
                    style="padding: 3px 9px; font-size: 11px; text-decoration: none; color: #059669; border-color: rgba(16, 185, 129, 0.35); background: rgba(16, 185, 129, 0.08); font-weight: 700;">
                    ${v.label}
                </a>
            `).join('');
        } else {
            histBox.style.display = 'none';
            histLinks.innerHTML = '';
        }
    }

    const volunteerGroup = document.getElementById('modal-editor-volunteer-status-group');
    const volunteerSelect = document.getElementById('modal-editor-volunteer-status');
    if (volunteerGroup && volunteerSelect) {
        if (!isAdmin) {
            volunteerGroup.style.display = 'block';
            volunteerSelect.value = t.status === 'Menunggu Review Admin' ? 'Menunggu Review Admin' : 'Sedang Dikerjakan';
        } else {
            volunteerGroup.style.display = 'none';
        }
    }

    const adminFields = document.getElementById('modal-editor-admin-fields');
    const btnDel = document.getElementById('modal-editor-btn-delete');
    if (adminFields) {
        if (isAdmin) {
            adminFields.style.display = 'block';
            const editorSelect = document.getElementById('modal-editor-admin-editor');
            if (editorSelect) {
                const activeEditors = getVideoEditorsList();
                const otherVols = Object.keys(dataVolunteer)
                    .filter(n => n !== 'Administrator Sistem' && !n.toLowerCase().includes('admin') && !activeEditors.includes(n))
                    .sort((a, b) => a.localeCompare(b, 'id'));
                const currentEd = (t.editor || t.assignedEditor || '').trim();
                let optsHtml = `<optgroup label="Editor Video Aktif">` +
                    activeEditors.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${n}</option>`).join('') +
                    `</optgroup><optgroup label="Volunteer Lain (Alihkan Tugas)">` +
                    otherVols.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${n}</option>`).join('') +
                    `</optgroup>`;
                if (currentEd && !activeEditors.includes(currentEd) && !otherVols.includes(currentEd)) {
                    optsHtml = `<option value="${currentEd.replace(/"/g, '&quot;')}">${currentEd}</option>` + optsHtml;
                }
                editorSelect.innerHTML = optsHtml;
                if (currentEd) editorSelect.value = currentEd;
            }
            const deadlineEl = document.getElementById('modal-editor-admin-deadline');
            if (deadlineEl) {
                const rawDl = (t.deadline && t.deadline !== '-') ? String(t.deadline).split('T')[0] : '';
                deadlineEl.value = rawDl;
            }
            const judulEl = document.getElementById('modal-editor-admin-judul');
            if (judulEl) judulEl.value = t.judul || '';
            const rawEl = document.getElementById('modal-editor-admin-raw');
            if (rawEl) rawEl.value = t.rawVideo || '';

            const pemBox = document.getElementById('modal-editor-admin-pem-fields');
            const podBox = document.getElementById('modal-editor-admin-pod-fields');
            if (isPembelajaran) {
                if (pemBox) pemBox.style.display = 'block';
                if (podBox) podBox.style.display = 'none';
                document.getElementById('modal-editor-admin-kodemk').value = t.kodeMk || '';
                document.getElementById('modal-editor-admin-matkul').value = t.mataKuliah || '';
                document.getElementById('modal-editor-admin-dosen').value = t.dosen || '';
                document.getElementById('modal-editor-admin-storyboard').value = t.storyboard || '';
            } else {
                if (pemBox) pemBox.style.display = 'none';
                if (podBox) podBox.style.display = 'block';
                document.getElementById('modal-editor-admin-host').value = t.host || '';
                document.getElementById('modal-editor-admin-narasumber').value = t.narasumber || '';
            }

            document.getElementById('modal-editor-admin-status').value = t.status || 'Belum Dikerjakan';
            document.getElementById('modal-editor-admin-revisi').value = t.revisi || '-';
            document.getElementById('modal-editor-admin-note').value = t.note || '';
        } else {
            adminFields.style.display = 'none';
        }
    }
    if (btnDel) {
        btnDel.style.display = isAdmin ? 'inline-block' : 'none';
    }

    document.getElementById('modal-editor-task')?.classList.add('active');
    navigateTo('/studio-editor/tugas');
}

export function closeEditorTaskModal() {
    document.getElementById('modal-editor-task')?.classList.remove('active');
    navigateTo('/studio-editor');
}

export function renderModalRevisionUrlInputs(task, revisiRaw, customMap = null) {
    const section = document.getElementById('modal-editor-revisi-links-section');
    const container = document.getElementById('modal-editor-revisi-inputs-container');
    if (!section || !container) return;

    // Pertahankan nilai URL yang sudah sempat diketik editor/admin
    const liveMap = customMap ? { ...customMap } : getTaskRevisionMap(task);
    container.querySelectorAll('.modal-editor-revisi-url-input').forEach(inp => {
        const lbl = inp.dataset.revLabel;
        const val = (inp.value || '').trim();
        if (lbl && val) liveMap[lbl] = val;
    });

    const activeRev = normalizeRevisiLabel(revisiRaw);
    const stages = getRevisionStagesForTask(
        { ...(task || {}), revisiLinks: liveMap, revisi: activeRev || (task && task.revisi) },
        activeRev
    );

    if (stages.length === 0) {
        section.style.display = 'none';
        container.innerHTML = '';
        return;
    }

    section.style.display = 'block';
    container.innerHTML = stages.map(stage => {
        const isCurrentActive = activeRev && activeRev.toLowerCase() === stage.toLowerCase();
        const savedVal = (liveMap[stage] || '').replace(/"/g, '&quot;');
        const activeTag = isCurrentActive
            ? `<span style="background: rgba(239, 68, 68, 0.14); color: #dc2626; padding: 1px 6px; border-radius: 4px; font-size: 10px; font-weight: 700;">Tahap Aktif</span>`
            : '';
        return `
            <div>
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 3px;">
                    <label style="font-size: 11px; font-weight: 700; color: var(--text-main);">Link Hasil ${stage}</label>
                    ${activeTag}
                </div>
                <input type="url" class="form-input modal-editor-revisi-url-input" data-rev-label="${stage.replace(/"/g, '&quot;')}"
                    value="${savedVal}" placeholder="https://drive.google.com/... (link hasil ${stage})" style="font-size: 12px;">
            </div>
        `;
    }).join('');
}

export function handleAdminEditorStatusChange() {
    const statusEl = document.getElementById('modal-editor-admin-status');
    const revEl = document.getElementById('modal-editor-admin-revisi');
    const taskId = document.getElementById('modal-editor-task-id')?.value;
    const tasks = getStoredEditorTasks();
    const t = tasks.find(x => String(x.id) === String(taskId));
    if (!statusEl || !revEl) return;

    if (statusEl.value === 'Perlu Revisi') {
        const curRev = normalizeRevisiLabel(revEl.value);
        const existingMap = getTaskRevisionMap(t);
        if (!curRev) {
            // Pilih Revisi 1, atau lanjut ke Revisi berikutnya jika link Revisi sebelumnya sudah terisi
            let nextIdx = 1;
            while (existingMap[`Revisi ${nextIdx}`]) {
                nextIdx++;
            }
            revEl.value = `Revisi ${nextIdx}`;
        }
    }
    renderModalRevisionUrlInputs(t, revEl.value);
}

export function handleAdminEditorRevisiInput() {
    const revEl = document.getElementById('modal-editor-admin-revisi');
    const taskId = document.getElementById('modal-editor-task-id')?.value;
    const tasks = getStoredEditorTasks();
    const t = tasks.find(x => String(x.id) === String(taskId));
    if (!revEl) return;
    renderModalRevisionUrlInputs(t, revEl.value);
}

export async function submitEditorTaskModal() {
    const taskId = document.getElementById('modal-editor-task-id').value;
    const tasks = getStoredEditorTasks();
    const t = tasks.find(x => String(x.id) === String(taskId));
    if (!t) return;

    const isAdmin = state.currentUser && (state.currentUser.role === 'Super Admin' || state.currentUser.role === 'Admin' || state.currentUser.role === 'DPL');
    const hasilAwalVal = document.getElementById('modal-editor-input-hasil').value.trim();
    const oldEditor = (t.editor || t.assignedEditor || '').trim();
    let reassigned = false;

    // Kumpulkan semua link revisi dari kolom Revisi 1, Revisi 2, dst.
    const revisiMap = {};
    document.querySelectorAll('#modal-editor-revisi-inputs-container .modal-editor-revisi-url-input').forEach(inp => {
        const lbl = normalizeRevisiLabel(inp.dataset.revLabel);
        const val = (inp.value || '').trim();
        if (lbl && val) revisiMap[lbl] = val;
    });

    let chosenRevisi = t.revisi || '-';
    if (isAdmin) {
        chosenRevisi = document.getElementById('modal-editor-admin-revisi').value.trim() || '-';
    }
    const activeRev = normalizeRevisiLabel(chosenRevisi);
    const activeRevUrl = activeRev ? (revisiMap[activeRev] || '') : '';

    if (isAdmin) {
        const newJudul = document.getElementById('modal-editor-admin-judul')?.value.trim();
        const newEditor = document.getElementById('modal-editor-admin-editor')?.value.trim();
        const newDeadline = document.getElementById('modal-editor-admin-deadline')?.value.trim();
        const newRaw = document.getElementById('modal-editor-admin-raw')?.value.trim();
        const chosenAdminStatus = document.getElementById('modal-editor-admin-status').value;

        if (newJudul) t.judul = newJudul;
        if (newDeadline) t.deadline = newDeadline;
        if (newRaw) t.rawVideo = newRaw;

        if (t.tipe === 'Video Pembelajaran') {
            t.kodeMk = document.getElementById('modal-editor-admin-kodemk')?.value.trim() || t.kodeMk;
            t.mataKuliah = document.getElementById('modal-editor-admin-matkul')?.value.trim() || t.mataKuliah;
            t.dosen = document.getElementById('modal-editor-admin-dosen')?.value.trim() || t.dosen;
            t.storyboard = document.getElementById('modal-editor-admin-storyboard')?.value.trim() || '';
        } else {
            t.host = document.getElementById('modal-editor-admin-host')?.value.trim() || t.host;
            t.narasumber = document.getElementById('modal-editor-admin-narasumber')?.value.trim() || t.narasumber;
        }

        if (chosenAdminStatus === 'Perlu Revisi' && !activeRev) {
            chosenRevisi = 'Revisi 1';
        }
        t.revisi = chosenRevisi;
        t.note = document.getElementById('modal-editor-admin-note').value.trim();
        t.lastEditedBy = state.currentUser?.namaLengkap || 'Admin';

        if (newEditor && newEditor !== oldEditor) {
            reassigned = true;
            t.editor = newEditor;
            t.assignedEditor = newEditor;
            t.editorName = newEditor;
            t.reassignedFrom = oldEditor;
            t.reassignedAt = new Date().toISOString();
            t.status = (chosenAdminStatus === 'Sedang Dikerjakan') ? 'Belum Dikerjakan' : chosenAdminStatus;
        } else {
            t.status = chosenAdminStatus;
        }
    } else {
        const vStatusEl = document.getElementById('modal-editor-volunteer-status');
        const chosenStatus = vStatusEl ? vStatusEl.value : 'Sedang Dikerjakan';

        if (activeRev) {
            if (activeRevUrl) {
                t.status = 'Menunggu Review Admin';
            } else if (chosenStatus === 'Menunggu Review Admin') {
                await showCustomDialog({
                    title: `Link ${activeRev} Belum Diisi`,
                    message: `Mohon isi <b>Link Hasil ${activeRev}</b> terlebih dahulu sebelum mengirim hasil ke Admin.`,
                    confirmText: "Mengerti"
                });
                return;
            } else {
                t.status = chosenStatus;
            }
        } else {
            if (hasilAwalVal) {
                t.status = 'Menunggu Review Admin';
            } else if (chosenStatus === 'Menunggu Review Admin') {
                await showCustomDialog({
                    title: "Link Hasil Belum Diisi",
                    message: "Mohon isi Link Hasil Edit terlebih dahulu sebelum mengirim untuk direview Admin.",
                    confirmText: "Mengerti"
                });
                return;
            } else {
                t.status = chosenStatus;
            }
        }
    }

    const finalActiveRev = normalizeRevisiLabel(t.revisi);
    t.hasilAwal = hasilAwalVal;
    t.revisiLinks = revisiMap;

    // Bangun ulang hasilHistory yang bersih & set hasilEdit menunjuk HANYA ke link tahap aktif
    const updatedHistory = [];
    if (hasilAwalVal) {
        updatedHistory.push({ label: 'Hasil Awal', url: hasilAwalVal, updatedAt: new Date().toISOString() });
    }
    getRevisionStagesForTask({ ...t, revisiLinks: revisiMap }, finalActiveRev).forEach(st => {
        if (revisiMap[st]) {
            updatedHistory.push({ label: st, url: revisiMap[st], updatedAt: new Date().toISOString() });
        }
    });
    t.hasilHistory = updatedHistory;

    if (finalActiveRev || t.status === 'Perlu Revisi') {
        t.hasilEdit = (finalActiveRev && revisiMap[finalActiveRev]) ? revisiMap[finalActiveRev] : '';
    } else {
        t.hasilEdit = hasilAwalVal;
    }

    saveStoredEditorTasks(tasks);
    closeEditorTaskModal();
    renderStudioEditor();

    // Simpan ke Firestore & otomatis tembak notifikasi via saveStudioTask
    await saveStudioTask(t);
    if (typeof window.renderDashboard === 'function') window.renderDashboard();
    if (typeof window.renderPelaporan === 'function') window.renderPelaporan();

    showCustomDialog({
        title: "Perubahan Disimpan",
        message: reassigned
            ? `Tugas berhasil dipindahkan dari ${oldEditor || '-'} ke ${t.editor} dan jadwal telah diperbarui!`
            : "Data tugas video editor berhasil diperbarui!",
        confirmText: "OK"
    });
}

export async function deleteEditorTask() {
    const taskId = document.getElementById('modal-editor-task-id').value;
    const confirmed = await showCustomDialog({
        title: "Hapus Penugasan",
        message: "Apakah Anda yakin ingin menghapus penugasan video ini?",
        confirmText: "Hapus",
        confirmColor: "#ef4444"
    });
    if (!confirmed) return;

    closeEditorTaskModal();
    await deleteStudioTask(taskId);
    if (typeof window.renderDashboard === 'function') window.renderDashboard();
    if (typeof window.renderPelaporan === 'function') window.renderPelaporan();
    renderStudioEditor();
}

export const handleDeleteEditorTask = deleteEditorTask;

export function quickFilterEditorByStatus(statusVal) {
    const el = document.getElementById('filter-editor-status');
    if (el) {
        el.value = (el.value === statusVal && statusVal !== 'ALL') ? 'ALL' : (statusVal || 'ALL');
    }
    renderStudioEditor();
}

export function quickFilterEditorByPerson(editorName) {
    const el = document.getElementById('filter-editor-person');
    if (el) {
        el.value = (el.value === editorName) ? 'ALL' : (editorName || 'ALL');
    }
    renderStudioEditor();
}

export function resetEditorFilters() {
    const s = document.getElementById('search-editor-input');
    const st = document.getElementById('filter-editor-status');
    const ed = document.getElementById('filter-editor-person');
    const up = document.getElementById('filter-editor-uploader');
    const so = document.getElementById('filter-editor-sort');
    if (s) s.value = '';
    if (st) st.value = 'ALL';
    if (ed) ed.value = 'ALL';
    if (up) up.value = 'ALL';
    if (so) so.value = 'newest';
    renderStudioEditor();
}

export function initStudioEditor() {
    window.renderStudioEditor = renderStudioEditor;
    window.switchEditorTab = switchEditorTab;
    window.setEditorViewMode = setEditorViewMode;
    window.openEditorTaskModal = openEditorTaskModal;
    window.closeEditorTaskModal = closeEditorTaskModal;
    window.submitEditorTaskModal = submitEditorTaskModal;
    window.deleteEditorTask = deleteEditorTask;
    window.handleDeleteEditorTask = handleDeleteEditorTask;
    window.quickFilterEditorByStatus = quickFilterEditorByStatus;
    window.quickFilterEditorByPerson = quickFilterEditorByPerson;
    window.resetEditorFilters = resetEditorFilters;
    window.handleAdminEditorStatusChange = handleAdminEditorStatusChange;
    window.handleAdminEditorRevisiInput = handleAdminEditorRevisiInput;

    const btnPem = document.getElementById('tab-editor-pembelajaran');
    const btnPod = document.getElementById('tab-editor-podcast');
    if (btnPem) btnPem.addEventListener('click', () => switchEditorTab('pembelajaran'));
    if (btnPod) btnPod.addEventListener('click', () => switchEditorTab('podcast'));

    const btnCards = document.getElementById('btn-editor-view-cards');
    const btnTable = document.getElementById('btn-editor-view-table');
    if (btnCards) btnCards.addEventListener('click', () => setEditorViewMode('cards'));
    if (btnTable) btnTable.addEventListener('click', () => setEditorViewMode('table'));

    const defaultMode = window.innerWidth <= 850 ? 'cards' : 'table';
    setEditorViewMode(defaultMode);

    const searchEditor = document.getElementById('search-editor-input');
    if (searchEditor) searchEditor.addEventListener('input', renderStudioEditor);

    const filterStatus = document.getElementById('filter-editor-status');
    if (filterStatus) filterStatus.addEventListener('change', renderStudioEditor);
}
