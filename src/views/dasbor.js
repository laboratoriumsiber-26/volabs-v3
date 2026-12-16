// Dasbor View Module (Clean, High-Density Analytics for All Volunteer Workstreams)
import { state } from '../store/state.js';
import { CONFIG, dataVolunteer } from '../store/initialData.js';
import { api } from '../services/api.js';
import { getSkeletonStatNumber, getSkeletonBreakdown } from '../utils/skeleton.js';
import { cleanDate, formatTanggalIndo } from '../utils/helpers.js';
import { filterAbsensiByDate, getLocalDateKey } from '../services/firebase.js';

let currentRecentFilter = 'all';
let dashboardShowAllRows = false;

export function getEmptyStateHtml(colSpan = 1) {
    return `
        <div style="text-align: center; padding: 3rem 1rem; color: var(--text-muted);">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" style="width: 40px; height: 40px; margin: 0 auto 1rem; display: block; opacity: 0.35;">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"></path>
            </svg>
            <div style="font-weight: 600; font-size: 0.9rem; margin-bottom: 0.35rem;">Belum ada data</div>
            <div style="font-size: 0.8rem;">Coba ubah filter atau tambahkan data baru</div>
        </div>
    `;
}

export const dasborTemplate = `
        <section id="view-dashboard" class="view-section active">

            <!-- Mobile Quick-Service Menu (covers all nav sections, only visible on mobile) -->
            <div class="mobile-service-menu">
                <div class="mobile-service-title">Layanan Cepat</div>
                <div class="mobile-service-grid">
                    <div class="mobile-service-item" onclick="switchView('content-plan')">
                        <div class="mobile-service-icon">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"></path></svg>
                        </div>
                        <span class="mobile-service-label">Konten</span>
                    </div>
                    <div class="mobile-service-item" onclick="switchView('absensi')">
                        <div class="mobile-service-icon" style="background: rgba(16,185,129,0.12); color: #10b981; border-color: rgba(16,185,129,0.25);">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                        </div>
                        <span class="mobile-service-label">Absensi</span>
                    </div>
                    <div class="mobile-service-item" onclick="switchView('kanban')">
                        <div class="mobile-service-icon" style="background: rgba(59,130,246,0.12); color: #3b82f6; border-color: rgba(59,130,246,0.25);">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2"></path></svg>
                        </div>
                        <span class="mobile-service-label">Produksi</span>
                    </div>
                    <div class="mobile-service-item" onclick="switchView('jurnal-kkn')">
                        <div class="mobile-service-icon" style="background: rgba(245,158,11,0.12); color: #f59e0b; border-color: rgba(245,158,11,0.25);">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"></path></svg>
                        </div>
                        <span class="mobile-service-label">Jurnal</span>
                    </div>
                    <div class="mobile-service-item" id="mobile-service-aset-video" onclick="switchView('aset-video')" style="display: flex;">
                        <div class="mobile-service-icon" style="background: rgba(139,92,246,0.12); color: #8b5cf6; border-color: rgba(139,92,246,0.25);">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z"></path></svg>
                        </div>
                        <span class="mobile-service-label">Material</span>
                    </div>
                    <div class="mobile-service-item" id="mobile-service-notifikasi" onclick="openNotificationCenterModal()" style="display: flex;">
                        <div class="mobile-service-icon" style="background: rgba(188,48,95,0.12); color: #BC305F; border-color: rgba(188,48,95,0.25); position: relative;">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                    d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9">
                                </path>
                            </svg>
                            <span id="mobile-notif-dot" class="notif-count-badge" style="top: -4px; right: -4px;"></span>
                        </div>
                        <span class="mobile-service-label">Notifikasi</span>
                    </div>
                    <div class="mobile-service-item" id="mobile-service-profil-user" onclick="switchView('profil-user')" style="display: flex;">
                        <div class="mobile-service-icon">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg>
                        </div>
                        <span class="mobile-service-label">Profil</span>
                    </div>
                    <div class="mobile-service-item" id="mobile-service-studio-editor" onclick="switchView('studio-editor')" style="display: none;">
                        <div class="mobile-service-icon" style="background: rgba(99,102,241,0.12); color: #6366f1; border-color: rgba(99,102,241,0.25);">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.553-2.069A1 1 0 0121 8.87v6.26a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"></path></svg>
                        </div>
                        <span class="mobile-service-label">Editor</span>
                    </div>
                    <div class="mobile-service-item" id="mobile-service-studio-upload" onclick="switchView('studio-upload')" style="display: none;">
                        <div class="mobile-service-icon" style="background: rgba(14,165,233,0.12); color: #0ea5e9; border-color: rgba(14,165,233,0.25);">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path></svg>
                        </div>
                        <span class="mobile-service-label">Upload</span>
                    </div>
                    <div class="mobile-service-item" id="mobile-service-broadcast" onclick="openBroadcastModal()" style="display: none;">
                        <div class="mobile-service-icon" style="background: rgba(188,48,95,0.12); color: #BC305F; border-color: rgba(188,48,95,0.25);">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"></path></svg>
                        </div>
                        <span class="mobile-service-label">Siaran</span>
                    </div>
                </div>
            </div>
            <!-- 4 Stat Cards Utama (Setiap Alur Kerja Relawan) -->
            <div class="dashboard-grid">
                <!-- 1. Rencana Konten -->
                <div class="stat-card" onclick="switchView('content-plan')" style="cursor: pointer;">
                    <div class="stat-header">
                        <span class="stat-title">Rencana Konten</span>
                        <div class="stat-icon" style="color: var(--primary);">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2">
                                </path>
                            </svg>
                        </div>
                    </div>
                    <div class="stat-value" id="stat-konten-val">${getSkeletonStatNumber()}</div>
                    <div class="stat-desc" id="stat-konten-sub">0 Published · 0 Proses</div>
                </div>

                <!-- 2. Studio Video Editing -->
                <div class="stat-card" onclick="(state.isCurrentUserEditor() ? switchView('studio-editor') : (state.isCurrentUserUploader() ? switchView('studio-upload') : switchView('aset-video')))" style="cursor: pointer;">
                    <div class="stat-header">
                        <span class="stat-title">Editing Video</span>
                        <div class="stat-icon" style="color: #6366f1;">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                    d="M15 10l4.553-2.069A1 1 0 0121 8.87v6.26a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z">
                                </path>
                            </svg>
                        </div>
                    </div>
                    <div class="stat-value" id="stat-video-val" style="color: #6366f1;">${getSkeletonStatNumber()}</div>
                    <div class="stat-desc" id="stat-video-sub">0 Selesai · 0 Sedang Diedit</div>
                </div>

                <!-- 3. Presensi Kehadiran -->
                <div class="stat-card" onclick="switchView('absensi')" style="cursor: pointer;">
                    <div class="stat-header">
                        <span class="stat-title">Presensi Hari Ini</span>
                        <div class="stat-icon" style="color: #10b981;">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z">
                                </path>
                            </svg>
                        </div>
                    </div>
                    <div class="stat-value" id="stat-absensi-val" style="color: #10b981;">${getSkeletonStatNumber()}</div>
                    <div class="stat-desc" id="stat-absensi-sub">0 Hari Ini · 0 Total terekam</div>
                </div>

                <!-- 4. Jurnal Kegiatan KKN -->
                <div class="stat-card" onclick="switchView('jurnal-kkn')" style="cursor: pointer;">
                    <div class="stat-header">
                        <span class="stat-title">Jurnal KKN</span>
                        <div class="stat-icon" style="color: #f59e0b;">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                    d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253">
                                </path>
                            </svg>
                        </div>
                    </div>
                    <div class="stat-value" id="stat-jurnal-val" style="color: #f59e0b;">${getSkeletonStatNumber()}</div>
                    <div class="stat-desc" id="stat-jurnal-sub">Total catatan kegiatan</div>
                </div>
            </div>

            <!-- Progress Ringkas Semua Alur Kerja (Klik untuk lihat progres / buka menu) -->
            <div class="box-card" style="padding: 1rem 1.15rem; margin-bottom: 1rem;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.85rem;">
                    <div>
                        <h3 class="box-title" style="margin: 0; font-size: 0.98rem;">Ringkasan Progres Semua Pekerjaan</h3>
                        <div style="font-size: 0.76rem; color: var(--text-muted); margin-top: 2px;">Klik kartu di bawah untuk menyaring daftar progres atau menuju modul terkait</div>
                    </div>
                    <div id="dashboard-alert-badges" style="display: flex; flex-wrap: wrap; gap: 6px;"></div>
                </div>
                <div id="dashboard-overall-progress-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 0.65rem;">
                </div>
            </div>

            <!-- Analitik Visual 4 Alur Kerja (Donut Charts & Breakdowns) -->
            <div class="distribution-section">
                <!-- 1. Analitik Status Rencana Konten -->
                <div class="box-card">
                    <div class="box-header">
                        <h3 class="box-title">Status Rencana Konten</h3>
                    </div>
                    <div class="chart-breakdown-wrapper">
                        <div class="donut-chart-container" id="donut-content"></div>
                        <div class="breakdown-list" id="content-breakdown-container">
                            ${getSkeletonBreakdown(4)}
                        </div>
                    </div>
                </div>

                <!-- 2. Analitik Status Video Editing Studio -->
                <div class="box-card">
                    <div class="box-header">
                        <h3 class="box-title">Status Video Editing Studio</h3>
                    </div>
                    <div class="chart-breakdown-wrapper">
                        <div class="donut-chart-container" id="donut-editor"></div>
                        <div class="breakdown-list" id="editor-breakdown-container">
                            ${getSkeletonBreakdown(4)}
                        </div>
                    </div>
                </div>

                <!-- 3. Analitik Sasaran Kerja (SKP Relawan) -->
                <div class="box-card">
                    <div class="box-header">
                        <h3 class="box-title">Sasaran Kinerja Relawan (SKP)</h3>
                    </div>
                    <div class="chart-breakdown-wrapper">
                        <div class="donut-chart-container" id="donut-skp"></div>
                        <div class="breakdown-list" id="skp-breakdown-container">
                            ${getSkeletonBreakdown(4)}
                        </div>
                    </div>
                </div>

                <!-- 4. Analitik Media Publikasi -->
                <div class="box-card">
                    <div class="box-header">
                        <h3 class="box-title">Distribusi Media Publikasi</h3>
                    </div>
                    <div class="chart-breakdown-wrapper">
                        <div class="donut-chart-container" id="donut-platform"></div>
                        <div class="breakdown-list" id="platform-breakdown-container">
                            ${getSkeletonBreakdown(4)}
                        </div>
                    </div>
                </div>
            </div>

            <!-- Ringkasan & Pencarian Semua Progres Pekerjaan -->
            <div id="dashboard-progress-table-card" class="box-card" style="padding: 1.15rem; margin-top: 1rem; margin-bottom: 2rem;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; flex-wrap: wrap; gap: 0.65rem;">
                    <div>
                        <h3 style="margin: 0; font-size: 1.05rem; font-weight: 700; color: var(--text-main);">Semua Progres & Pencarian Pekerjaan</h3>
                        <div id="dashboard-jobs-counter" style="font-size: 0.78rem; color: var(--text-muted); margin-top: 2px;">Memuat progres pekerjaan...</div>
                    </div>
                    <button type="button" id="btn-dashboard-reset-filter" onclick="window.resetDashboardFilters()" class="btn-secondary" style="display: none; padding: 4px 10px; font-size: 11px;">Reset Filter</button>
                </div>

                <!-- Category Clickable Pills -->
                <div id="dashboard-cat-pills" style="display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.75rem;">
                    <button class="quick-pill-btn active" id="tab-recent-all" onclick="window.setDashboardRecentFilter('all')">Semua</button>
                    <button class="quick-pill-btn" id="tab-recent-konten" onclick="window.setDashboardRecentFilter('konten')">Konten</button>
                    <button class="quick-pill-btn" id="tab-recent-video" onclick="window.setDashboardRecentFilter('video')">Video Editing</button>
                    <button class="quick-pill-btn" id="tab-recent-aset" onclick="window.setDashboardRecentFilter('aset')">Bank Material</button>
                    <button class="quick-pill-btn" id="tab-recent-jurnal" onclick="window.setDashboardRecentFilter('jurnal')">Jurnal</button>
                    <button class="quick-pill-btn" id="tab-recent-absensi" onclick="window.setDashboardRecentFilter('absensi')">Presensi</button>
                </div>

                <!-- Search & Filters -->
                <div class="dashboard-filter-grid" style="margin-bottom: 0.9rem;">
                    <input type="text" id="dashboard-job-search" class="filter-select"
                        placeholder="Cari judul, matkul, PIC/editor, uploader..." oninput="window.renderRecentTable()">
                    <select id="dashboard-job-pic" class="filter-select" onchange="window.renderRecentTable()">
                        <option value="ALL">Semua PIC / Relawan</option>
                    </select>
                    <select id="dashboard-job-status" class="filter-select" onchange="window.renderRecentTable()">
                        <option value="ALL">Semua Progres</option>
                        <option value="OVERDUE">Melewati Deadline (Telat)</option>
                        <option value="REVISION">Perlu Revisi</option>
                        <option value="REVIEW">Menunggu Review</option>
                        <option value="IN_PROGRESS">Sedang Berjalan</option>
                        <option value="PENDING">Antrean / Belum Dikerjakan</option>
                        <option value="DONE">Selesai / Published</option>
                    </select>
                </div>

                <div class="table-wrapper" style="margin: 0;">
                    <table class="content-table">
                        <thead>
                            <tr>
                                <th style="width: 105px;">Tanggal</th>
                                <th style="width: 120px;">Kategori</th>
                                <th>Judul / Pekerjaan</th>
                                <th style="width: 165px;">PIC / Editor</th>
                                <th style="width: 135px;">Progres</th>
                                <th style="width: 110px; text-align: center;">Aksi</th>
                            </tr>
                        </thead>
                        <tbody id="dashboard-recent-table-body">
                            <tr><td colspan="6" style="text-align: center; padding: 2rem; color: var(--text-muted);">Memuat data pekerjaan...</td></tr>
                        </tbody>
                    </table>
                </div>

                <div id="dashboard-show-more-wrap" style="display: none; justify-content: center; margin-top: 0.75rem;">
                    <button type="button" id="btn-dashboard-toggle-all" class="btn-secondary" onclick="window.toggleDashboardShowAll()">Tampilkan Semua</button>
                </div>
            </div>
        </section>
`;

export function buildDonutChartHtml(items, totalCount, centerLabel = "Total") {
    if (totalCount === 0) {
        return `
          <svg viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="38" fill="none" stroke="var(--bg-tertiary)" stroke-width="14"></circle>
          </svg>
          <div class="donut-center-text">
            <div class="donut-center-num">0</div>
            <div class="donut-center-lbl">${centerLabel}</div>
          </div>
        `;
    }

    const radius = 38;
    const circumference = 2 * Math.PI * radius;
    let currentOffset = 0;

    const circles = items.map(item => {
        if (item.count === 0) return "";
        const segmentLen = (item.count / totalCount) * circumference;
        const strokeDasharray = `${segmentLen} ${circumference - segmentLen}`;
        const strokeDashoffset = -currentOffset;
        currentOffset += segmentLen;

        return `<circle cx="50" cy="50" r="${radius}" fill="none" stroke="${item.color}" stroke-width="14" stroke-dasharray="${strokeDasharray}" stroke-dashoffset="${strokeDashoffset}" style="transition: stroke-dasharray 0.4s ease;"></circle>`;
    }).join("");

    return `
        <svg viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="${radius}" fill="none" stroke="var(--bg-tertiary)" stroke-width="14"></circle>
          ${circles}
        </svg>
        <div class="donut-center-text">
          <div class="donut-center-num">${totalCount}</div>
          <div class="donut-center-lbl">${centerLabel}</div>
        </div>
    `;
}

export function setDashboardRecentFilter(filter) {
    currentRecentFilter = filter;
    dashboardShowAllRows = false;
    ['tab-recent-all', 'tab-recent-konten', 'tab-recent-video', 'tab-recent-aset', 'tab-recent-jurnal', 'tab-recent-absensi'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.classList.remove('active');
    });

    const activeBtn = document.getElementById(`tab-recent-${filter}`);
    if (activeBtn) activeBtn.classList.add('active');

    renderRecentTable();
}

export function applyDashboardQuickFilter({ category, statusGroup, searchText, scrollToTable = true } = {}) {
    if (category) {
        currentRecentFilter = category;
        ['tab-recent-all', 'tab-recent-konten', 'tab-recent-video', 'tab-recent-aset', 'tab-recent-jurnal', 'tab-recent-absensi'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn) btn.classList.toggle('active', id === `tab-recent-${category}`);
        });
    }
    if (statusGroup !== undefined) {
        const stEl = document.getElementById('dashboard-job-status');
        if (stEl) stEl.value = statusGroup;
    }
    if (searchText !== undefined) {
        const sEl = document.getElementById('dashboard-job-search');
        if (sEl) sEl.value = searchText;
    }
    dashboardShowAllRows = false;
    renderRecentTable();

    if (scrollToTable) {
        const card = document.getElementById('dashboard-progress-table-card');
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

export function resetDashboardFilters() {
    const sEl = document.getElementById('dashboard-job-search');
    const pEl = document.getElementById('dashboard-job-pic');
    const stEl = document.getElementById('dashboard-job-status');
    if (sEl) sEl.value = '';
    if (pEl) pEl.value = 'ALL';
    if (stEl) stEl.value = 'ALL';
    setDashboardRecentFilter('all');
}

export function toggleDashboardShowAll() {
    dashboardShowAllRows = !dashboardShowAllRows;
    renderRecentTable();
}

export function openDashboardWorkItem(cat, itemId) {
    if (cat === 'video') {
        const isAdmin = state.currentUser && (state.currentUser.role === 'Super Admin' || state.currentUser.role === 'Admin' || state.currentUser.role === 'DPL');
        const isEd = state.isCurrentUserEditor && state.isCurrentUserEditor();
        if ((isAdmin || isEd) && typeof window.openEditorTaskModal === 'function') {
            window.openEditorTaskModal(itemId);
            return;
        }
        if (typeof window.openEditUploadModal === 'function') {
            window.openEditUploadModal(itemId);
            return;
        }
        if (typeof window.switchView === 'function') window.switchView('studio-editor');
    } else if (cat === 'konten') {
        if (typeof window.switchView === 'function') window.switchView('content-plan');
        if (itemId && typeof window.openModal === 'function') {
            setTimeout(() => window.openModal('edit', itemId), 60);
        }
    } else if (cat === 'aset') {
        if (typeof window.switchView === 'function') window.switchView('aset-video');
    } else if (cat === 'jurnal') {
        if (typeof window.switchView === 'function') window.switchView('jurnal-kkn');
    } else if (cat === 'absensi') {
        if (typeof window.switchView === 'function') window.switchView('absensi');
    }
}

function classifyWorkProgress(status, isOverdue = false) {
    const s = (status || '').toLowerCase();
    if (isOverdue) return 'OVERDUE';
    if (s.includes('revisi')) return 'REVISION';
    if (s.includes('review') || s.includes('approval')) return 'REVIEW';
    if (s === 'published' || s === 'selesai' || s === 'disetujui' || s === 'tercatat' || s === 'hadir' || s === 'arsip siap') return 'DONE';
    if (s.includes('sedang') || s.includes('produksi') || s.includes('script') || s.includes('ready') || s.includes('siap tayang')) return 'IN_PROGRESS';
    return 'PENDING';
}

function collectAllDashboardWorkItems() {
    const todayKey = getLocalDateKey(new Date());
    const items = [];

    (state.contentPlans || []).forEach(c => {
        const st = c.Status || 'Idea / Konsep';
        items.push({
            id: c.ID || '',
            cat: 'konten',
            type: 'Konten',
            date: c.Tanggal || c.createdAt || '',
            cleanDate: cleanDate(c.Tanggal) || '-',
            title: c.Judul || 'Tanpa Judul',
            subtitle: [c.Platform, c["Content Pillar"]].filter(Boolean).join(' · '),
            pic: c.PIC || '-',
            allPersons: [c.PIC, c["Kolaborator"]].filter(Boolean).join(', '),
            status: st,
            progressGroup: classifyWorkProgress(st, false),
            isOverdue: false,
            link: c["Link Publikasi"] || ''
        });
    });

    (state.allEditorTasks || []).forEach(t => {
        const taskDate = t.deadline || (t.createdAt ? t.createdAt.split('T')[0] : '');
        const st = t.status || 'Belum Dikerjakan';
        const overdue = Boolean(t.deadline && t.deadline !== '-' && st !== 'Selesai' && st !== 'Disetujui' && String(t.deadline).trim() < todayKey);
        const edName = t.editor || t.assignedEditor || '-';
        items.push({
            id: t.id || '',
            cat: 'video',
            type: t.tipe || 'Video Editing',
            date: taskDate,
            cleanDate: t.deadline ? formatTanggalIndo(t.deadline) : cleanDate(taskDate),
            title: t.judul || 'Tanpa Judul Video',
            subtitle: t.mataKuliah ? `${t.kodeMk ? '[' + t.kodeMk + '] ' : ''}${t.mataKuliah}` : (t.host ? `Host: ${t.host}` : ''),
            pic: edName,
            allPersons: [edName, t.uploader].filter(Boolean).join(', '),
            status: overdue ? `${st} (Telat)` : st,
            progressGroup: classifyWorkProgress(st, overdue),
            isOverdue: overdue,
            link: t.hasilEdit || t.rawVideo || ''
        });
    });

    (state.asetVideoList || []).forEach(a => {
        const dStr = a.createdAt ? a.createdAt.split('T')[0] : '';
        const st = 'Arsip Siap';
        items.push({
            id: a.id || '',
            cat: 'aset',
            type: a.kategori || 'Bank Material',
            date: dStr || a.createdAt || '',
            cleanDate: dStr ? formatTanggalIndo(dStr) : '-',
            title: a.nama || 'Materi Aset',
            subtitle: a.keterangan || '',
            pic: a.uploader || a.uploadedBy || 'Tim Media',
            allPersons: a.uploader || a.uploadedBy || '',
            status: st,
            progressGroup: 'DONE',
            isOverdue: false,
            link: a.driveUrl || a.link || ''
        });
    });

    (state.allJurnalDataAdmin || []).forEach(j => {
        items.push({
            id: j.id || '',
            cat: 'jurnal',
            type: 'Jurnal KKN',
            date: j.tanggal || j.createdAt || '',
            cleanDate: cleanDate(j.tanggal) || '-',
            title: j.uraian ? (j.uraian.length > 75 ? j.uraian.substring(0, 75) + '...' : j.uraian) : 'Catatan Jurnal',
            subtitle: j.jamShift || j.durasi || '',
            pic: j.nama || '-',
            allPersons: j.nama || '-',
            status: 'Tercatat',
            progressGroup: 'DONE',
            isOverdue: false,
            link: ''
        });
    });

    (state.absensiList || []).forEach(a => {
        const n = (a.nama || '').trim();
        if (!n || n === 'Administrator Sistem' || n.toLowerCase().includes('admin')) return;
        items.push({
            id: a.id || '',
            cat: 'absensi',
            type: 'Presensi',
            date: a.tanggal || (a.createdAt ? a.createdAt.split('T')[0] : ''),
            cleanDate: cleanDate(a.tanggal) || '-',
            title: a.notulensi ? (a.notulensi.length > 70 ? a.notulensi.substring(0, 70) + '...' : a.notulensi) : `Kehadiran ${n}`,
            subtitle: a.waktu ? `${a.waktu}${a.lokasi && a.lokasi !== '-' ? ' · ' + a.lokasi : ''}` : (a.divisi || ''),
            pic: n,
            allPersons: n,
            status: 'Hadir',
            progressGroup: 'DONE',
            isOverdue: false,
            link: (a.foto && String(a.foto).startsWith('http')) ? a.foto : ''
        });
    });

    return items;
}

function populateDashboardPicDropdown(allItems) {
    const picEl = document.getElementById('dashboard-job-pic');
    if (!picEl) return;
    const prev = picEl.value || 'ALL';
    const names = new Set(
        Object.keys(dataVolunteer || {}).filter(n => n !== 'Administrator Sistem' && !n.toLowerCase().includes('admin'))
    );
    allItems.forEach(item => {
        String(item.allPersons || item.pic || '')
            .split(',')
            .map(s => s.trim())
            .filter(s => s && s !== '-' && s !== 'Tim Media' && !s.toLowerCase().includes('admin'))
            .forEach(s => names.add(s));
    });
    const sorted = Array.from(names).sort((a, b) => a.localeCompare(b, 'id'));
    picEl.innerHTML = '<option value="ALL">Semua PIC / Relawan</option>' +
        sorted.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${n}</option>`).join('');
    picEl.value = (prev === 'ALL' || sorted.includes(prev)) ? prev : 'ALL';
}

export function renderRecentTable() {
    const tbody = document.getElementById('dashboard-recent-table-body');
    if (!tbody) return;

    const allItems = collectAllDashboardWorkItems();
    populateDashboardPicDropdown(allItems);

    const catCounts = {
        all: allItems.length,
        konten: 0,
        video: 0,
        aset: 0,
        jurnal: 0,
        absensi: 0
    };
    allItems.forEach(it => {
        if (catCounts.hasOwnProperty(it.cat)) catCounts[it.cat]++;
    });

    const catLabels = {
        all: `Semua (${catCounts.all})`,
        konten: `Konten (${catCounts.konten})`,
        video: `Video (${catCounts.video})`,
        aset: `Material (${catCounts.aset})`,
        jurnal: `Jurnal (${catCounts.jurnal})`,
        absensi: `Presensi (${catCounts.absensi})`
    };
    Object.keys(catLabels).forEach(k => {
        const btn = document.getElementById(`tab-recent-${k}`);
        if (btn) btn.textContent = catLabels[k];
    });

    const searchVal = (document.getElementById('dashboard-job-search')?.value || '').toLowerCase().trim();
    const filterPic = document.getElementById('dashboard-job-pic')?.value || 'ALL';
    const filterStatus = document.getElementById('dashboard-job-status')?.value || 'ALL';

    const filtered = allItems.filter(item => {
        if (currentRecentFilter !== 'all' && item.cat !== currentRecentFilter) return false;
        if (filterStatus !== 'ALL') {
            if (filterStatus === 'OVERDUE') {
                if (!item.isOverdue) return false;
            } else if (item.progressGroup !== filterStatus) {
                return false;
            }
        }
        if (filterPic !== 'ALL') {
            const target = filterPic.toLowerCase();
            const personTokens = String(item.allPersons || item.pic || '')
                .split(',')
                .map(s => s.trim().toLowerCase());
            if (!personTokens.includes(target)) return false;
        }
        if (searchVal) {
            const hay = `${item.title} ${item.subtitle} ${item.pic} ${item.allPersons} ${item.type} ${item.status} ${item.cleanDate}`.toLowerCase();
            if (!hay.includes(searchVal)) return false;
        }
        return true;
    });

    filtered.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const hasFilter = Boolean(currentRecentFilter !== 'all' || searchVal || filterPic !== 'ALL' || filterStatus !== 'ALL');
    const resetBtn = document.getElementById('btn-dashboard-reset-filter');
    if (resetBtn) resetBtn.style.display = hasFilter ? 'inline-flex' : 'none';

    const limit = dashboardShowAllRows ? filtered.length : 15;
    const displayItems = filtered.slice(0, limit);

    const counterEl = document.getElementById('dashboard-jobs-counter');
    if (counterEl) {
        counterEl.textContent = `Menampilkan ${displayItems.length} dari ${filtered.length} item pekerjaan`;
    }

    const showMoreWrap = document.getElementById('dashboard-show-more-wrap');
    const showMoreBtn = document.getElementById('btn-dashboard-toggle-all');
    if (showMoreWrap && showMoreBtn) {
        if (filtered.length > 15) {
            showMoreWrap.style.display = 'flex';
            showMoreBtn.textContent = dashboardShowAllRows
                ? 'Tampilkan Lebih Sedikit (15)'
                : `Tampilkan Semua (${filtered.length} Item)`;
        } else {
            showMoreWrap.style.display = 'none';
        }
    }

    if (displayItems.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 2.5rem; color: var(--text-muted);">Tidak ada pekerjaan yang cocok dengan filter pencarian ini.</td></tr>`;
        return;
    }

    tbody.innerHTML = displayItems.map(row => {
        let statusColor = '#64748b';
        if (row.progressGroup === 'DONE') statusColor = '#10b981';
        else if (row.progressGroup === 'IN_PROGRESS') statusColor = '#3b82f6';
        else if (row.progressGroup === 'REVIEW') statusColor = '#f59e0b';
        else if (row.progressGroup === 'REVISION' || row.progressGroup === 'OVERDUE') statusColor = '#ef4444';

        const safeId = String(row.id || '').replace(/'/g, "\\'");
        const openBtn = `<button type="button" class="btn-secondary" onclick="window.openDashboardWorkItem('${row.cat}', '${safeId}')" style="padding: 2px 7px; font-size: 11px;">Kelola</button>`;
        const linkHtml = row.link
            ? `<a href="${row.link}" target="_blank" style="color: var(--primary); font-weight: 600; text-decoration: underline; font-size: 0.78rem;">Buka</a>`
            : '';

        return `
            <tr>
                <td style="font-weight: 600; white-space: nowrap; font-size: 0.82rem;">${row.cleanDate}</td>
                <td><span class="badge" style="font-size: 0.72rem;">${row.type}</span></td>
                <td>
                    <div style="font-weight: 600; color: var(--text-main); line-height: 1.35;">${row.title}</div>
                    ${row.subtitle ? `<div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 2px;">${row.subtitle}</div>` : ''}
                </td>
                <td style="font-size: 0.82rem;">
                    <button type="button" onclick="window.applyDashboardQuickFilter({ searchText: '' }); document.getElementById('dashboard-job-pic').value='${row.pic.replace(/'/g, "\\'")}'; window.renderRecentTable();"
                        style="background: none; border: none; padding: 0; color: var(--text-main); font-weight: 600; cursor: pointer; text-align: left; text-decoration: underline dotted;">
                        ${row.pic}
                    </button>
                </td>
                <td>
                    <span class="status-badge" style="background: ${statusColor}18; color: ${statusColor}; border: 1px solid ${statusColor}35; font-size: 0.72rem; padding: 2px 8px;">
                        ${row.status}
                    </span>
                </td>
                <td style="text-align: center; white-space: nowrap;">
                    <div style="display: inline-flex; align-items: center; gap: 5px;">
                        ${openBtn}
                        ${linkHtml}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

export function renderDashboard() {
    // 1. DATA COUNTS
    const totalKonten = state.contentPlans.length;
    const pubKonten = state.contentPlans.filter(c => c.Status === "Published").length;
    const processKonten = totalKonten - pubKonten;

    const totalEditorTasks = (state.allEditorTasks || []).length;
    const doneEditorTasks = (state.allEditorTasks || []).filter(t => t.status === "Selesai" || t.status === "Disetujui").length;
    const processEditorTasks = (state.allEditorTasks || []).filter(t => t.status === "Sedang Dikerjakan" || t.status === "Sedang Diedit" || t.status === "Menunggu Review Admin" || t.status === "Siap Direview" || t.status === "Perlu Revisi" || t.status === "Revisi").length;

    const todayAbsensi = filterAbsensiByDate(state.absensiList || []);
    const todayAbsensiCount = todayAbsensi.filter(a => {
        const n = (a.nama || '').trim();
        return n && n !== 'Administrator Sistem' && !n.toLowerCase().includes('admin');
    }).length;
    const totalAbsensi = (state.absensiList || []).length;
    const totalJurnal = (state.allJurnalDataAdmin || []).length;

    const totalAset = (state.asetVideoList || []).length;
    const totalVolunteers = Object.keys(dataVolunteer || {}).filter(n => n !== 'Administrator Sistem' && !n.toLowerCase().includes('admin')).length;
    const todayKey = getLocalDateKey(new Date());
    const overdueVideoTasks = (state.allEditorTasks || []).filter(t => t.deadline && t.deadline !== '-' && t.status !== 'Selesai' && t.status !== 'Disetujui' && String(t.deadline).trim() < todayKey).length;
    const revisiVideoTasks = (state.allEditorTasks || []).filter(t => t.status === 'Perlu Revisi' || t.status === 'Revisi').length;
    const reviewVideoTasks = (state.allEditorTasks || []).filter(t => t.status === 'Menunggu Review Admin' || t.status === 'Siap Direview').length;

    const alertContainer = document.getElementById('dashboard-alert-badges');
    if (alertContainer) {
        const badges = [];
        if (overdueVideoTasks > 0) {
            badges.push(`<button type="button" onclick="window.applyDashboardQuickFilter({ category: 'video', statusGroup: 'OVERDUE' })" style="background: rgba(239,68,68,0.12); color: #ef4444; border: 1px solid rgba(239,68,68,0.3); padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; cursor: pointer;">${overdueVideoTasks} Video Lewat Deadline</button>`);
        }
        if (revisiVideoTasks > 0) {
            badges.push(`<button type="button" onclick="window.applyDashboardQuickFilter({ category: 'video', statusGroup: 'REVISION' })" style="background: rgba(245,158,11,0.12); color: #d97706; border: 1px solid rgba(245,158,11,0.3); padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; cursor: pointer;">${revisiVideoTasks} Perlu Revisi</button>`);
        }
        if (reviewVideoTasks > 0) {
            badges.push(`<button type="button" onclick="window.applyDashboardQuickFilter({ category: 'video', statusGroup: 'REVIEW' })" style="background: rgba(99,102,241,0.12); color: #6366f1; border: 1px solid rgba(99,102,241,0.3); padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; cursor: pointer;">${reviewVideoTasks} Menunggu Review</button>`);
        }
        alertContainer.innerHTML = badges.join('');
    }

    const overallGrid = document.getElementById('dashboard-overall-progress-grid');
    if (overallGrid) {
        const kontenPct = totalKonten > 0 ? Math.round((pubKonten / totalKonten) * 100) : 0;
        const videoPct = totalEditorTasks > 0 ? Math.round((doneEditorTasks / totalEditorTasks) * 100) : 0;
        const absPct = totalVolunteers > 0 ? Math.min(100, Math.round((todayAbsensiCount / totalVolunteers) * 100)) : 0;

        const streamCards = [
            {
                title: 'Content Plan',
                metric: `${pubKonten} / ${totalKonten} Published`,
                pct: kontenPct,
                color: '#BC305F',
                onClick: `window.applyDashboardQuickFilter({ category: 'konten', statusGroup: 'ALL' })`
            },
            {
                title: 'Video Studio',
                metric: `${doneEditorTasks} / ${totalEditorTasks} Selesai`,
                pct: videoPct,
                color: '#6366f1',
                onClick: `window.applyDashboardQuickFilter({ category: 'video', statusGroup: 'ALL' })`
            },
            {
                title: 'Bank Material',
                metric: `${totalAset} Materi Tersimpan`,
                pct: totalAset > 0 ? 100 : 0,
                color: '#8b5cf6',
                onClick: `window.applyDashboardQuickFilter({ category: 'aset', statusGroup: 'ALL' })`
            },
            {
                title: 'Presensi Hari Ini',
                metric: `${todayAbsensiCount} / ${totalVolunteers} Relawan`,
                pct: absPct,
                color: '#10b981',
                onClick: `window.applyDashboardQuickFilter({ category: 'absensi', statusGroup: 'ALL' })`
            },
            {
                title: 'Jurnal Harian',
                metric: `${totalJurnal} Catatan Terisi`,
                pct: totalJurnal > 0 ? 100 : 0,
                color: '#f59e0b',
                onClick: `window.applyDashboardQuickFilter({ category: 'jurnal', statusGroup: 'ALL' })`
            }
        ];

        overallGrid.innerHTML = streamCards.map(sc => `
            <button type="button" onclick="${sc.onClick}"
                style="text-align: left; background: var(--bg-secondary); border: 1px solid var(--border-color); border-radius: 10px; padding: 0.7rem 0.8rem; cursor: pointer; display: flex; flex-direction: column; gap: 6px; transition: border-color 0.2s;">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px;">
                    <span style="font-weight: 700; font-size: 0.8rem; color: var(--text-main);">${sc.title}</span>
                    <span style="font-weight: 700; font-size: 0.72rem; color: ${sc.color};">${sc.pct}%</span>
                </div>
                <div style="font-size: 0.75rem; color: var(--text-muted); font-weight: 600;">${sc.metric}</div>
                <div class="progress-track" style="height: 6px;">
                    <div class="progress-bar" style="width: ${sc.pct}%; background: ${sc.color};"></div>
                </div>
            </button>
        `).join('');
    }

    // 2. UPDATE TOP 4 STAT CARDS
    const elKontenVal = document.getElementById('stat-konten-val');
    const elKontenSub = document.getElementById('stat-konten-sub');
    const elVideoVal = document.getElementById('stat-video-val');
    const elVideoSub = document.getElementById('stat-video-sub');
    const elAbsensiVal = document.getElementById('stat-absensi-val');
    const elAbsensiSub = document.getElementById('stat-absensi-sub');
    const elJurnalVal = document.getElementById('stat-jurnal-val');
    const elJurnalSub = document.getElementById('stat-jurnal-sub');

    if (elKontenVal) elKontenVal.textContent = totalKonten;
    if (elKontenSub) elKontenSub.textContent = `${pubKonten} Published · ${processKonten} Proses`;

    if (elVideoVal) elVideoVal.textContent = totalEditorTasks;
    if (elVideoSub) elVideoSub.textContent = `${doneEditorTasks} Selesai · ${processEditorTasks} Sedang Diedit`;

    if (elAbsensiVal) elAbsensiVal.textContent = todayAbsensiCount;
    if (elAbsensiSub) elAbsensiSub.textContent = `${todayAbsensiCount} Hari Ini · ${totalAbsensi} Total terekam`;

    if (elJurnalVal) elJurnalVal.textContent = totalJurnal;
    if (elJurnalSub) elJurnalSub.textContent = `Total logbook terisi`;

    // ==========================================
    // CHART 1: ALUR KERJA RENCANA KONTEN
    // ==========================================
    const contentStatusCounts = {};
    (CONFIG.STATUSES || []).forEach(s => { contentStatusCounts[s.value] = 0; });
    state.contentPlans.forEach(c => {
        if (c.Status && contentStatusCounts[c.Status] !== undefined) {
            contentStatusCounts[c.Status]++;
        } else if (c.Status) {
            contentStatusCounts[c.Status] = (contentStatusCounts[c.Status] || 0) + 1;
        }
    });

    const contentStatusColors = {
        "Idea / Konsep": "#94a3b8",
        "Scripting / Copywriting": "#38bdf8",
        "Desain / Produksi": "#3b82f6",
        "Review / Approval": "#f59e0b",
        "Siap Tayang (Ready)": "#8b5cf6",
        "Published": "#10b981"
    };

    const contentChartItems = Object.keys(contentStatusCounts).map(k => ({
        label: k,
        count: contentStatusCounts[k],
        color: contentStatusColors[k] || "#64748b"
    }));

    const donutContent = document.getElementById('donut-content');
    if (donutContent) donutContent.innerHTML = buildDonutChartHtml(contentChartItems, totalKonten, "Konten");

    const contentContainer = document.getElementById('content-breakdown-container');
    if (contentContainer) {
        contentContainer.innerHTML = contentChartItems.map(item => {
            const pct = totalKonten > 0 ? Math.round((item.count / totalKonten) * 100) : 0;
            const grp = classifyWorkProgress(item.label, false);
            return `
              <div class="breakdown-item clickable" onclick="window.applyDashboardQuickFilter({ category: 'konten', statusGroup: '${grp}', searchText: '${item.label.replace(/'/g, "\\'")}' })" title="Klik untuk melihat daftar konten status ini">
                <div class="breakdown-info">
                  <span><span class="breakdown-legend-dot" style="background: ${item.color};"></span>${item.label}</span>
                  <span><strong>${item.count}</strong> (${pct}%)</span>
                </div>
                <div class="progress-track">
                  <div class="progress-bar" style="width: ${pct}%; background: ${item.color};"></div>
                </div>
              </div>
            `;
        }).join("");
    }

    // ==========================================
    // CHART 2: STATUS VIDEO EDITING STUDIO
    // ==========================================
    const editorCounts = {
        "Selesai": doneEditorTasks,
        "Sedang Dikerjakan": (state.allEditorTasks || []).filter(t => t.status === "Sedang Dikerjakan" || t.status === "Sedang Diedit").length,
        "Menunggu Review Admin": (state.allEditorTasks || []).filter(t => t.status === "Menunggu Review Admin" || t.status === "Siap Direview").length,
        "Perlu Revisi": (state.allEditorTasks || []).filter(t => t.status === "Perlu Revisi" || t.status === "Revisi").length,
        "Belum Dikerjakan": (state.allEditorTasks || []).filter(t => t.status === "Belum Dikerjakan" || !t.status).length
    };

    const editorStatusColors = {
        "Selesai": "#10b981",
        "Sedang Dikerjakan": "#3b82f6",
        "Menunggu Review Admin": "#f59e0b",
        "Perlu Revisi": "#ef4444",
        "Belum Dikerjakan": "#64748b"
    };

    const editorChartItems = Object.keys(editorCounts).map(k => ({
        label: k,
        count: editorCounts[k],
        color: editorStatusColors[k]
    }));

    const donutEditor = document.getElementById('donut-editor');
    if (donutEditor) donutEditor.innerHTML = buildDonutChartHtml(editorChartItems, totalEditorTasks, "Video");

    const editorContainer = document.getElementById('editor-breakdown-container');
    if (editorContainer) {
        editorContainer.innerHTML = editorChartItems.map(item => {
            const pct = totalEditorTasks > 0 ? Math.round((item.count / totalEditorTasks) * 100) : 0;
            const grp = classifyWorkProgress(item.label, false);
            return `
              <div class="breakdown-item clickable" onclick="window.applyDashboardQuickFilter({ category: 'video', statusGroup: '${grp}', searchText: '' })" title="Klik untuk melihat tugas video dengan status ini">
                <div class="breakdown-info">
                  <span><span class="breakdown-legend-dot" style="background: ${item.color};"></span>${item.label}</span>
                  <span><strong>${item.count}</strong> (${pct}%)</span>
                </div>
                <div class="progress-track">
                  <div class="progress-bar" style="width: ${pct}%; background: ${item.color};"></div>
                </div>
              </div>
            `;
        }).join("");
    }

    // ==========================================
    // CHART 3: SASARAN KERJA (SKP RELAWAN)
    // ==========================================
    const skpCounts = {
        "Editing Video": totalEditorTasks,
        "Desain Grafis": 0,
        "Produksi Podcast": 0,
        "Video Pembelajaran": 0,
        "Modul Pembelajaran Digital": 0,
        "Pembuatan Konten Kreatif": 0
    };

    state.contentPlans.forEach(c => {
        const skp = c["SKP/KKN"];
        if (skp && skpCounts[skp] !== undefined) skpCounts[skp]++;
        else if (skp === "Editing Video") skpCounts["Editing Video"]++;
        else skpCounts["Pembuatan Konten Kreatif"]++;
    });

    (state.allEditorTasks || []).forEach(t => {
        if (t.tipe === 'Video Pembelajaran') skpCounts["Video Pembelajaran"]++;
        else if (t.tipe === 'Produksi Podcast') skpCounts["Produksi Podcast"]++;
    });

    const skpColors = {
        "Editing Video": "#6366f1",
        "Desain Grafis": "#ec4899",
        "Produksi Podcast": "#f59e0b",
        "Video Pembelajaran": "#3b82f6",
        "Modul Pembelajaran Digital": "#8b5cf6",
        "Pembuatan Konten Kreatif": "#10b981"
    };

    const skpList = Object.keys(skpCounts);
    const totalSkp = skpList.reduce((acc, k) => acc + skpCounts[k], 0);
    const skpChartItems = skpList.map(k => ({
        label: k,
        count: skpCounts[k],
        color: skpColors[k] || "#6366f1"
    }));

    const donutSkp = document.getElementById('donut-skp');
    if (donutSkp) donutSkp.innerHTML = buildDonutChartHtml(skpChartItems, totalSkp, "SKP");

    const skpContainer = document.getElementById('skp-breakdown-container');
    if (skpContainer) {
        skpContainer.innerHTML = skpChartItems.map(item => {
            const pct = totalSkp > 0 ? Math.round((item.count / totalSkp) * 100) : 0;
            return `
              <div class="breakdown-item">
                <div class="breakdown-info">
                  <span><span class="breakdown-legend-dot" style="background: ${item.color};"></span>${item.label}</span>
                  <span><strong>${item.count}</strong> (${pct}%)</span>
                </div>
                <div class="progress-track">
                  <div class="progress-bar" style="width: ${pct}%; background: ${item.color};"></div>
                </div>
              </div>
            `;
        }).join("");
    }

    // ==========================================
    // CHART 4: DISTRIBUSI MEDIA PUBLIKASI
    // ==========================================
    const platCounts = {
        "Instagram": 0,
        "TikTok": 0,
        "YouTube": 0,
        "Shorts YouTube": 0,
        "Studio Video": totalEditorTasks
    };

    state.contentPlans.forEach(c => {
        if (c.Platform && platCounts[c.Platform] !== undefined) platCounts[c.Platform]++;
        else if (c.Platform) platCounts[c.Platform] = (platCounts[c.Platform] || 0) + 1;
    });

    const platColors = {
        "Instagram": "#e1306c",
        "TikTok": "#06b6d4",
        "YouTube": "#ef4444",
        "Shorts YouTube": "#f59e0b",
        "Studio Video": "#6366f1"
    };

    const platformsList = ["Instagram", "TikTok", "YouTube", "Shorts YouTube", "Studio Video"];
    const totalPlatforms = platformsList.reduce((acc, p) => acc + (platCounts[p] || 0), 0);
    const platChartItems = platformsList.map(plat => ({
        label: plat,
        count: platCounts[plat] || 0,
        color: platColors[plat] || "#6366f1"
    }));

    const donutPlat = document.getElementById('donut-platform');
    if (donutPlat) donutPlat.innerHTML = buildDonutChartHtml(platChartItems, totalPlatforms, "Media");

    const platContainer = document.getElementById('platform-breakdown-container');
    if (platContainer) {
        platContainer.innerHTML = platChartItems.map(item => {
            const pPct = totalPlatforms > 0 ? Math.round((item.count / totalPlatforms) * 100) : 0;
            return `
              <div class="breakdown-item">
                <div class="breakdown-info">
                  <span><span class="breakdown-legend-dot" style="background: ${item.color};"></span>${item.label}</span>
                  <span><strong>${item.count}</strong> (${pPct}%)</span>
                </div>
                <div class="progress-track">
                  <div class="progress-bar" style="width: ${pPct}%; background: ${item.color};"></div>
                </div>
              </div>
            `;
        }).join("");
    }

    // 3. RENDER RECENT TABLE
    renderRecentTable();
}

export function initDasbor() {
    window.renderDashboard = renderDashboard;
    window.updateDashboardStats = renderDashboard;
    window.setDashboardRecentFilter = setDashboardRecentFilter;
    window.applyDashboardQuickFilter = applyDashboardQuickFilter;
    window.resetDashboardFilters = resetDashboardFilters;
    window.toggleDashboardShowAll = toggleDashboardShowAll;
    window.openDashboardWorkItem = openDashboardWorkItem;
    window.renderRecentTable = renderRecentTable;
    renderDashboard();
}
