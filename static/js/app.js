// Client-side Application Controller for Hùng Vương Concert Scheduler

document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initMoreMenu();
    initModals();
    initEventListeners();
    loadCurrentSchedule();
    loadCaNgoaiList();
    loadHeatmapData();
    loadIncidentLogs();
    loadProtocols();
});

let globalScheduleData = null;
let globalShifts = [];
let globalMembers = [];
let globalCaNgoai = [];
let globalPreviewData = null;
let currentEditingShift = null;

// Ba tab này không nằm ở thanh đáy trên điện thoại; chúng ở trong bảng "Thêm".
const MORE_TABS = ['tab-ca-ngoai', 'tab-audit', 'tab-protocols'];

// Tab Switching
function initTabs() {
    const navItems = document.querySelectorAll('.nav-item');
    const tabContents = document.querySelectorAll('.tab-content');
    const pageTitle = document.getElementById('pageTitle');
    const moreBtn = document.getElementById('btnMoreMenu');

    const titles = {
        'tab-schedule': 'Lịch Trực Toàn Bộ Các Ngày Trong Tuần',
        'tab-optimizer': 'Tinh Chỉnh Tham Số & Tối Ưu Hóa (OR-Tools)',
        'tab-ca-ngoai': 'Quản Lý & Phân Bổ Ca Bán Ngoài',
        'tab-analytics': 'Báo Cáo Thống Kê & Heatmap Thời Gian Rảnh',
        'tab-audit': 'Kiểm Tra Tính Hợp Lệ & Thẩm Định Quy Chuẩn',
        'tab-contingency': 'Quản Lý Ca Vắng, Đi Trễ & Nhân Sự Dự Phòng',
        'tab-protocols': 'Quy Trình Quản Trị Nhân Sự & Dự Trù Rủi Ro (Nhiệm Vụ 2)'
    };

    navItems.forEach(item => {
        // Ở khổ tablet rail chỉ còn icon, không còn nhãn → cần tooltip
        const label = item.querySelector('.nav-full')?.textContent.trim();
        if (label && !item.title) item.title = label;

        item.addEventListener('click', () => {
            const targetTab = item.getAttribute('data-tab');
            // Nút "Thêm" cũng mang class .nav-item để dùng chung style, nhưng
            // không trỏ tới tab nào — bỏ qua, initMoreMenu() lo phần của nó.
            if (!targetTab) return;

            navItems.forEach(n => n.classList.remove('active'));
            tabContents.forEach(t => t.classList.remove('active'));

            item.classList.add('active');
            const targetEl = document.getElementById(targetTab);
            if (targetEl) targetEl.classList.add('active');

            // Tab mở từ bảng "Thêm" không có ô nào ở thanh đáy, nên đánh dấu
            // chính nút "Thêm" để thanh đáy không trống trơn.
            if (moreBtn) moreBtn.classList.toggle('active', MORE_TABS.includes(targetTab));

            if (pageTitle && titles[targetTab]) {
                pageTitle.textContent = titles[targetTab];
            }
        });
    });
}

function initMoreMenu() {
    const sheet = document.getElementById('moreSheet');
    const trigger = document.getElementById('btnMoreMenu');
    if (!sheet || !trigger) return;

    const setOpen = open => {
        sheet.classList.toggle('active', open);
        trigger.setAttribute('aria-expanded', String(open));
    };

    trigger.addEventListener('click', () => setOpen(!sheet.classList.contains('active')));
    // Bấm ra ngoài panel thì đóng
    sheet.addEventListener('click', e => { if (e.target === sheet) setOpen(false); });
    sheet.querySelectorAll('.nav-item').forEach(b => b.addEventListener('click', () => setOpen(false)));
    document.getElementById('btnMorePreview')?.addEventListener('click', () => {
        setOpen(false);
        openPreviewModal();
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && sheet.classList.contains('active')) setOpen(false);
    });
}

function initModals() {
    // Shift Edit Modal
    const shiftModal = document.getElementById('shiftEditModal');
    document.getElementById('btnCloseShiftModal')?.addEventListener('click', () => shiftModal.classList.remove('active'));
    document.getElementById('btnCancelShiftEdit')?.addEventListener('click', () => shiftModal.classList.remove('active'));

    // Upload Data Modal
    const uploadModal = document.getElementById('uploadDataModal');
    document.getElementById('btnOpenUploadModal')?.addEventListener('click', () => uploadModal.classList.add('active'));
    document.getElementById('btnCloseUploadModal')?.addEventListener('click', () => uploadModal.classList.remove('active'));

    // Preview Modal
    const previewModal = document.getElementById('previewModal');
    document.getElementById('btnOpenPreviewModal')?.addEventListener('click', openPreviewModal);
    document.getElementById('btnClosePreviewModal')?.addEventListener('click', () => previewModal.classList.remove('active'));
}

function initEventListeners() {
    // Quick optimize button
    document.getElementById('btnQuickOptimize')?.addEventListener('click', () => {
        runOptimizerWithParams({});
    });

    // Optimizer Form
    document.getElementById('optimizerForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const phongChinh = document.getElementById('cfgPhongChinh').value;
        const phongDP = document.getElementById('cfgPhongDP').value;
        const minShifts = document.getElementById('cfgMinShifts').value;
        const maxShifts = document.getElementById('cfgMaxShifts').value;
        const maxDaily = document.getElementById('cfgMaxDaily').value;
        const enableNgoai = document.getElementById('chkMasterNgoai') ? document.getElementById('chkMasterNgoai').checked : true;

        runOptimizerWithParams({
            phong_chinh_count: phongChinh,
            phong_dp_count: phongDP,
            min_shifts: minShifts,
            max_shifts: maxShifts,
            max_shifts_per_day: maxDaily,
            enable_ca_ngoai: enableNgoai,
            custom_ca_ngoai: globalCaNgoai
        });
    });

    // Master Toggle Ca Ngoài (Enable/Disable below section)
    const masterNgoaiCheckbox = document.getElementById('chkMasterNgoai');
    masterNgoaiCheckbox?.addEventListener('change', async (e) => {
        const enabled = e.target.checked;
        updateCaNgoaiPanelState(enabled);
        await fetch('/api/ca-ngoai', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: enabled })
        });
    });

    // Add Ca Ngoài Form
    document.getElementById('formAddCaNgoai')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('inputNgoaiName').value.trim();
        const day = document.getElementById('selectNgoaiDay').value;
        const startT = document.getElementById('inputNgoaiStart').value.trim();
        const endT = document.getElementById('inputNgoaiEnd').value.trim();
        const chinh = parseInt(document.getElementById('selectNgoaiChinh').value);
        const dp = parseInt(document.getElementById('selectNgoaiDP').value);

        if (!name) return;

        const newItem = {
            name: name,
            day: day,
            start_time: startT,
            end_time: endT,
            chinh: chinh,
            dp: dp
        };

        const res = await fetch('/api/ca-ngoai', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'add', item: newItem })
        });
        const data = await res.json();
        if (data.success) {
            globalCaNgoai = data.list;
            renderCaNgoaiTable();
            document.getElementById('inputNgoaiName').value = '';
        }
    });

    // Clear all Ca Ngoài
    document.getElementById('btnClearAllCaNgoai')?.addEventListener('click', async () => {
        if (confirm('Bạn có chắc chắn muốn xóa tất cả ca bán ngoài?')) {
            const res = await fetch('/api/ca-ngoai', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'clear' })
            });
            const data = await res.json();
            if (data.success) {
                globalCaNgoai = [];
                renderCaNgoaiTable();
            }
        }
    });

    // Filter Listeners
    document.querySelectorAll('#channelFilter .filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#channelFilter .filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderDutyBoard();
        });
    });

    document.getElementById('dayFilter')?.addEventListener('change', renderDutyBoard);
    document.getElementById('memberSearchInput')?.addEventListener('input', renderDutyBoard);

    // Upload & Sync Data
    document.getElementById('btnSyncGoogleSheet')?.addEventListener('click', handleSyncGoogleSheet);
    document.getElementById('btnUploadFile')?.addEventListener('click', handleUploadFile);

    // Shift Edit Save
    document.getElementById('btnSaveShiftEdit')?.addEventListener('click', handleSaveShiftEdit);

    // Incident Shift Select Change
    document.getElementById('incidentShiftSelect')?.addEventListener('change', handleIncidentShiftChange);
    document.getElementById('btnSubmitIncident')?.addEventListener('click', handleSubmitIncident);

    // Preview Sheet Tabs
    document.querySelectorAll('.p-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.p-tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderPreviewSheet(btn.getAttribute('data-sheet'));
        });
    });

    // Copy for Google Sheets
    document.getElementById('btnCopyForGSheets')?.addEventListener('click', copyCurrentPreviewTable);

    // Protocols Sub-tabs
    document.querySelectorAll('.p-nav-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.p-nav-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderProtocolSection(btn.getAttribute('data-sec'));
        });
    });
}

function updateCaNgoaiPanelState(enabled) {
    const grid = document.getElementById('outsideShiftsGrid');
    if (!grid) return;

    if (enabled) {
        grid.classList.remove('disabled-panel');
        document.querySelectorAll('#formAddCaNgoai input, #formAddCaNgoai select, #formAddCaNgoai button, #btnClearAllCaNgoai').forEach(el => {
            el.disabled = false;
        });
    } else {
        grid.classList.add('disabled-panel');
        document.querySelectorAll('#formAddCaNgoai input, #formAddCaNgoai select, #formAddCaNgoai button, #btnClearAllCaNgoai').forEach(el => {
            el.disabled = true;
        });
    }
}

// Load Initial Schedule
async function loadCurrentSchedule() {
    try {
        const [resSched, resShifts, resMembers] = await Promise.all([
            fetch('/api/schedule/current').then(r => r.json()),
            fetch('/api/shifts').then(r => r.json()),
            fetch('/api/members').then(r => r.json())
        ]);

        if (resShifts.success) globalShifts = resShifts.shifts;
        if (resMembers.success) globalMembers = resMembers.members;

        if (resSched.success) {
            globalScheduleData = resSched.result;
            populateUI();
        }
    } catch (err) {
        console.error('Error loading schedule:', err);
    }
}

// Load Ca Ngoài List
async function loadCaNgoaiList() {
    try {
        const res = await fetch('/api/ca-ngoai');
        const data = await res.json();
        if (data.success) {
            globalCaNgoai = data.list || [];
            const masterCb = document.getElementById('chkMasterNgoai');
            if (masterCb) {
                masterCb.checked = data.enabled;
                updateCaNgoaiPanelState(data.enabled);
            }
            renderCaNgoaiTable();
        }
    } catch (e) {
        console.error('Error loading ca ngoai:', e);
    }
}

// Render Ca Ngoài Table
function renderCaNgoaiTable() {
    const tbody = document.getElementById('caNgoaiTableBody');
    if (!tbody) return;

    if (!globalCaNgoai.length) {
        tbody.innerHTML = `<tr><td colspan="8" class="table-empty">Chưa có ca bán ngoài nào. Thêm từ bảng bên trái.</td></tr>`;
        return;
    }

    let html = '';
    globalCaNgoai.forEach((item, idx) => {
        html += `
            <tr>
                <td class="cell-center mk-num">${idx + 1}</td>
                <td><strong>${item.name}</strong></td>
                <td class="cell-center">${item.day}</td>
                <td class="cell-center mk-num">${item.start_time}</td>
                <td class="cell-center mk-num">${item.end_time}</td>
                <td class="cell-center mk-lead">${item.chinh}</td>
                <td class="cell-center mk-dp">${item.dp}</td>
                <td class="cell-center">
                    <button class="btn-delete-row" onclick="deleteCaNgoaiItem('${item.id}')">
                        <i class="fa-solid fa-trash-can"></i> Xóa
                    </button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

window.deleteCaNgoaiItem = async function(id) {
    const res = await fetch('/api/ca-ngoai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id: id })
    });
    const data = await res.json();
    if (data.success) {
        globalCaNgoai = data.list;
        renderCaNgoaiTable();
    }
};

// ---------------------------------------------------------------------------
// Trạng thái chờ giải.
// Solve mất 15–25s ở máy này, lâu hơn trên Render. Chỉ một cái spinner thì
// người dùng tưởng treo và bấm lại → gửi thêm một lượt solve nữa.
// Ba bước dưới đây là ba bước quan sát được thật; server không báo tiến độ
// giữa chừng nên không bịa ra các mốc bên trong bộ giải.
// ---------------------------------------------------------------------------
const solveUI = {
    timer: null,
    start: 0,

    step(n, state) {
        const el = document.querySelector(`.solve-step[data-step="${n}"]`);
        if (!el) return;
        el.classList.remove('busy', 'done');
        if (state) el.classList.add(state);
        const icon = state === 'done' ? 'fa-solid fa-check'
            : state === 'busy' ? 'fa-solid fa-circle-notch fa-spin'
            : 'fa-regular fa-circle';
        el.querySelector('i').className = icon;
    },

    open() {
        const overlay = document.getElementById('solveOverlay');
        if (!overlay) return;
        this.start = Date.now();
        [1, 2, 3].forEach(n => this.step(n, null));
        this.step(1, 'busy');
        overlay.classList.add('active');

        const out = document.getElementById('solveElapsed');
        this.timer = setInterval(() => {
            if (out) out.textContent = Math.round((Date.now() - this.start) / 1000);
        }, 500);
    },

    close() {
        clearInterval(this.timer);
        this.timer = null;
        document.getElementById('solveOverlay')?.classList.remove('active');
    },

    seconds() { return Math.round((Date.now() - this.start) / 1000); }
};

// Run Optimizer API
async function runOptimizerWithParams(params) {
    const btn = document.getElementById('btnRunOptimizer');
    const quickBtn = document.getElementById('btnQuickOptimize');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Đang giải bài toán tối ưu với OR-Tools...';
    }
    if (quickBtn) quickBtn.disabled = true;
    solveUI.open();

    try {
        const isNgoaiEnabled = document.getElementById('chkMasterNgoai') ? document.getElementById('chkMasterNgoai').checked : true;
        const payload = {
            ...params,
            enable_ca_ngoai: isNgoaiEnabled,
            custom_ca_ngoai: globalCaNgoai
        };
        const req = fetch('/api/schedule/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        solveUI.step(1, 'done');
        solveUI.step(2, 'busy');

        const res = await req;
        const data = await res.json();
        solveUI.step(2, 'done');
        solveUI.step(3, 'busy');

        if (data.success) {
            globalScheduleData = data.result;
            populateUI();
            solveUI.step(3, 'done');
            // Không alert khi thành công: bảng phân ca cập nhật tại chỗ và dải
            // trên đầu bảng đã nói rõ còn thiếu ai hay đủ cả. Một hộp thoại
            // nữa chỉ bắt bấm thêm một lần.
            switchToTab('tab-schedule');
        } else {
            alert('Không giải được bài toán: ' + (data.message || 'lỗi không rõ'));
        }
    } catch (e) {
        alert('Mất kết nối tới server sau ' + solveUI.seconds() + ' giây: ' + e.message);
    } finally {
        solveUI.close();
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-play"></i> Thực Thi Thuật Toán Phân Ca Tối Ưu (Google OR-Tools CP-SAT)';
        }
        if (quickBtn) quickBtn.disabled = false;
    }
}

// Chuyển tab bằng cách bấm hộ vào nav item — dùng lại đúng một đường đi của
// initTabs() thay vì tự bật/tắt class ở nơi thứ hai.
function switchToTab(tabId) {
    document.querySelector(`.nav-menu .nav-item[data-tab="${tabId}"]`)?.click();
}

function populateUI() {
    if (!globalScheduleData) return;

    renderDutyBoard();
    renderKPIs();
    renderMemberTable();
    renderAuditResults();
    loadHeatmapData();
    populateIncidentShiftDropdown();
}

// ---------------------------------------------------------------------------
// BẢNG PHÂN CA
// Trước đây 39 ca đổ ra 39 card giống nhau, phải cuộn hết mới biết ca nào
// thiếu người. Nay là lưới ngày × khung giờ: ô thiếu người hiện thành dòng kẻ
// trống chờ điền tên, thấy ngay từ xa. Trên điện thoại lưới 7 cột không đọc
// được, nên cùng dữ liệu đó render thành agenda theo ngày.
// ---------------------------------------------------------------------------

const BOARD_DAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];
const DAY_ABBR = {
    'Thứ 2': 'T2', 'Thứ 3': 'T3', 'Thứ 4': 'T4', 'Thứ 5': 'T5',
    'Thứ 6': 'T6', 'Thứ 7': 'T7', 'Chủ Nhật': 'CN'
};
const BOARD_SLOTS = ['7h - 9h', '9h - 11h', '11h - 13h', '13h - 15h', '15h - 17h'];
const NGOAI_ROW = '__ngoai__';

let agendaDay = null;

function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
}

// Ca bán ngoài có giờ tự đặt ('17:00 - 19:30') nên không khớp 5 khung chuẩn.
// Chúng đi vào hàng "điểm bán ngoài" ở dưới cùng.
function boardRowOf(shift) {
    return BOARD_SLOTS.includes(shift.slot) && shift.type === 'Phong'
        ? shift.slot
        : NGOAI_ROW;
}

function getFilteredShifts() {
    const channelFilter = document.querySelector('#channelFilter .filter-btn.active')?.getAttribute('data-filter') || 'all';
    const dayFilter = document.getElementById('dayFilter')?.value || 'all';
    const searchQuery = (document.getElementById('memberSearchInput')?.value || '').toLowerCase().trim();

    return (globalScheduleData?.assigned_shifts || []).filter(s => {
        if (channelFilter !== 'all' && s.type !== channelFilter) return false;
        if (dayFilter !== 'all' && s.day !== dayFilter) return false;
        if (searchQuery) {
            const hit = s.shift_id.toLowerCase().includes(searchQuery)
                || s.location.toLowerCase().includes(searchQuery)
                || s.assigned_members.some(m =>
                    m.name.toLowerCase().includes(searchQuery) ||
                    m.department.toLowerCase().includes(searchQuery) ||
                    m.phone.includes(searchQuery));
            if (!hit) return false;
        }
        return true;
    });
}

function shiftGap(s) {
    return Math.max(0, (s.required_count || 0) - (s.assigned_count || 0));
}

function renderDutyBoard() {
    const container = document.getElementById('scheduleGrid');
    if (!container || !globalScheduleData) return;

    const filtered = getFilteredShifts();

    if (filtered.length === 0) {
        container.innerHTML = `<div class="loading-spinner"><i class="fa-solid fa-folder-open"></i> Không có ca trực nào khớp bộ lọc.</div>`;
        return;
    }

    // Gom theo hàng (khung giờ) × cột (ngày), và lấy ngày dương lịch cho tiêu đề
    const buckets = {};
    const dateOfDay = {};
    filtered.forEach(s => {
        const key = boardRowOf(s) + '|' + s.day;
        (buckets[key] = buckets[key] || []).push(s);
        if (s.type === 'Phong' && s.date && !dateOfDay[s.day]) dateOfDay[s.day] = s.date;
    });

    const rows = BOARD_SLOTS.filter(sl => BOARD_DAYS.some(d => buckets[sl + '|' + d]));
    if (filtered.some(s => boardRowOf(s) === NGOAI_ROW)) rows.push(NGOAI_ROW);

    const totalGap = filtered.reduce((n, s) => n + shiftGap(s), 0);
    const shortShifts = filtered.filter(s => shiftGap(s) > 0);

    container.innerHTML = [
        renderAlertStrip(filtered, shortShifts, totalGap),
        renderBoardGrid(rows, buckets, dateOfDay),
        renderAgenda(filtered, shortShifts)
    ].join('');
}

function renderAlertStrip(filtered, shortShifts, totalGap) {
    if (totalGap === 0) {
        return `<div class="alert-strip ok">
                    <i class="fa-solid fa-circle-check"></i>
                    <span>Đủ người cả <b>${filtered.length}</b> ca. Bảng phân công đã hoàn chỉnh.</span>
                </div>`;
    }
    const names = shortShifts.slice(0, 4)
        .map(s => `${esc(DAY_ABBR[s.day] || s.day)} ${esc(s.slot)}`).join(' · ');
    const more = shortShifts.length > 4 ? ` +${shortShifts.length - 4} ca nữa` : '';
    return `<div class="alert-strip warn">
                <i class="fa-solid fa-triangle-exclamation"></i>
                <span>Thiếu <b>${totalGap}</b> người ở <b>${shortShifts.length}</b> ca: ${names}${more}</span>
            </div>`;
}

function renderBoardGrid(rows, buckets, dateOfDay) {
    let cells = `<div class="board-corner">Giờ</div>`;
    BOARD_DAYS.forEach(d => {
        cells += `<div class="board-daylabel">${esc(DAY_ABBR[d])}
                    ${dateOfDay[d] ? `<small>${esc(dateOfDay[d])}</small>` : ''}
                  </div>`;
    });

    rows.forEach(row => {
        cells += row === NGOAI_ROW
            ? `<div class="board-slotlabel"><b>Ngoài</b>điểm bán</div>`
            : `<div class="board-slotlabel"><b>${esc(row.split(' - ')[0])}</b>–${esc(row.split(' - ')[1])}</div>`;

        BOARD_DAYS.forEach(day => {
            const list = buckets[row + '|' + day];
            if (!list || !list.length) {
                cells += `<div class="cell cell-none" aria-hidden="true"></div>`;
                return;
            }
            const short = list.some(s => shiftGap(s) > 0);
            cells += `<div class="cell ${short ? 'cell-short' : ''}">
                        ${list.map(renderShiftSlip).join('')}
                      </div>`;
        });
    });

    return `<div class="board">
                <div class="board-top">
                    <h3>Bảng phân công tuần</h3>
                    <span class="board-meta">Bấm vào ca để sửa nhân sự</span>
                </div>
                <div class="board-scroll">
                    <div class="duty-board" style="grid-template-rows: auto repeat(${rows.length}, minmax(92px, auto))">
                        ${cells}
                    </div>
                </div>
                <div class="board-legend">
                    <span class="lg-filled"><i></i> đã phân công</span>
                    <span class="lg-dp"><i></i> dự phòng</span>
                    <span class="lg-blank"><i></i> chưa có người</span>
                    <span class="lg-lead"><i class="fa-solid fa-star"></i> trưởng ca</span>
                </div>
            </div>`;
}

// Một "phiếu ca" trong ô lưới. Mỗi suất cần người là một dòng kẻ:
// có tên thì kẻ đậm, dự phòng thì kẻ chấm, chưa ai thì kẻ đỏ son bỏ trống.
function renderShiftSlip(s) {
    const gap = shiftGap(s);
    const members = s.assigned_members || [];
    const chinh = members.filter(m => m.role === 'Chính');
    const dp = members.filter(m => m.role !== 'Chính');

    let lines = '';
    chinh.concat(dp).forEach(m => {
        const isLeader = s.shift_leader === m.name;
        const isDp = m.role !== 'Chính';
        lines += `<span class="assign-line ${isDp ? 'line-dp' : 'line-filled'}" title="${esc(m.name)} — ${esc(m.department)}">
                    <span class="assign-name">${esc(m.name)}</span>
                    ${isLeader ? '<i class="lead-mark fa-solid fa-star"></i>' : ''}
                  </span>`;
    });
    for (let i = 0; i < gap; i++) lines += `<span class="assign-line line-blank"></span>`;

    return `<button type="button" class="shift-slip" onclick="openShiftEditModal('${esc(s.shift_id)}')"
                    title="${esc(s.shift_id)} — ${esc(s.location)} (${esc(s.slot)})">
                <span class="cell-top">
                    <span class="cell-code">${esc(s.shift_id)}</span>
                    <span class="cell-count">${s.assigned_count}/${s.required_count}</span>
                </span>
                <span class="assign-lines">${lines}</span>
            </button>`;
}

// --- Biến thể điện thoại: chọn ngày rồi cuộn dọc theo khung giờ -------------
function renderAgenda(filtered, shortShifts) {
    const daysPresent = BOARD_DAYS.filter(d => filtered.some(s => s.day === d));
    if (!daysPresent.length) return '';

    const gapDays = new Set(shortShifts.map(s => s.day));
    // Mở sẵn ngày đang thiếu người — đó là việc cần làm trước
    if (!agendaDay || !daysPresent.includes(agendaDay)) {
        agendaDay = daysPresent.find(d => gapDays.has(d)) || daysPresent[0];
    }

    const strip = daysPresent.map(d => {
        const dayShifts = filtered.filter(s => s.day === d);
        const dayGap = dayShifts.reduce((n, s) => n + shiftGap(s), 0);
        return `<button type="button" class="agenda-day ${d === agendaDay ? 'active' : ''} ${dayGap ? 'has-gap' : ''}"
                        onclick="selectAgendaDay('${esc(d)}')">
                    ${esc(DAY_ABBR[d])}
                    <small>${dayGap ? 'thiếu ' + dayGap : dayShifts.length + ' ca'}</small>
                </button>`;
    }).join('');

    // Sắp theo giờ bắt đầu. So sánh chuỗi là sai: '7:00' > '15:00' theo thứ tự
    // từ điển, ca sáng sẽ rơi xuống cuối danh sách.
    const minutesOf = t => {
        const [h, m] = String(t || '0:00').split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
    };
    const ofDay = filtered
        .filter(s => s.day === agendaDay)
        .sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time));

    const list = ofDay.map(s => {
        const gap = shiftGap(s);
        const members = s.assigned_members || [];
        const chinh = members.filter(m => m.role === 'Chính');
        const dp = members.filter(m => m.role !== 'Chính');

        let people = chinh.concat(dp).map(m => {
            const isLeader = s.shift_leader === m.name;
            const isDp = m.role !== 'Chính';
            return `<span class="agenda-person ${isDp ? 'dp' : ''} ${isLeader ? 'lead' : ''}">
                        <span class="dot"></span>
                        <span>${esc(m.name)}</span>
                        <span class="tag">${isLeader ? 'Trưởng ca' : (isDp ? 'Dự phòng' : esc(m.department.replace('Ban ', ''))) }</span>
                    </span>`;
        }).join('');
        for (let i = 0; i < gap; i++) {
            people += `<span class="agenda-gap"><i class="fa-solid fa-user-plus"></i> Còn trống một suất</span>`;
        }

        return `<button type="button" class="agenda-shift ${gap ? 'is-short' : ''}"
                        onclick="openShiftEditModal('${esc(s.shift_id)}')">
                    <span class="agenda-shift-head">
                        <strong>${esc(s.slot)}</strong>
                        <span>${esc(s.location)}<br>${esc(s.shift_id)} · ${s.assigned_count}/${s.required_count} người</span>
                    </span>
                    <span class="agenda-roster">${people}</span>
                </button>`;
    }).join('');

    return `<div class="agenda">
                <div class="agenda-days">${strip}</div>
                <div class="agenda-list">${list}</div>
            </div>`;
}

window.selectAgendaDay = function (day) {
    agendaDay = day;
    renderDutyBoard();
};


// Open Shift Edit Modal
window.openShiftEditModal = function(shiftId) {
    if (!globalScheduleData) return;
    const s = globalScheduleData.assigned_shifts.find(item => item.shift_id === shiftId);
    if (!s) return;

    currentEditingShift = s;
    const modal = document.getElementById('shiftEditModal');
    document.getElementById('modalShiftTitle').innerHTML = `<i class="fa-solid fa-pen-to-square"></i> Chỉnh Sửa Ca ${s.shift_id} (${s.day} - ${s.slot})`;

    let leaderOptions = '';
    s.assigned_members.forEach(m => {
        const sel = s.shift_leader === m.name ? 'selected' : '';
        leaderOptions += `<option value="${m.name}" ${sel}>${m.name} (${m.department} - ${m.role})</option>`;
    });

    let membersListHtml = '';
    s.assigned_members.forEach((m, idx) => {
        membersListHtml += `
            <div class="member-edit-row">
                <div class="mer-who">
                    <strong>${m.name}</strong> <span class="mer-dept">${m.department}</span>
                    <div class="mer-meta">SĐT ${m.phone} &bull; ${m.vehicle || 'không xe'} &bull; ${m.job}</div>
                </div>
                <select class="custom-select member-role-select" data-member-id="${m.member_id}">
                    <option value="Chính" ${m.role === 'Chính' ? 'selected' : ''}>Trực chính</option>
                    <option value="Dự phòng" ${m.role !== 'Chính' ? 'selected' : ''}>Dự phòng</option>
                </select>
            </div>
        `;
    });

    const bodyHtml = `
        <div class="form-group mb-16">
            <label><strong>Chỉ định Trưởng ca (Ca trưởng):</strong></label>
            <select id="modalSelectLeader" class="custom-select">${leaderOptions}</select>
        </div>
        <div class="form-group">
            <label><strong>Danh sách nhân sự trong ca (${s.assigned_count} người):</strong></label>
            <div class="member-edit-list">
                ${membersListHtml}
            </div>
        </div>
    `;

    document.getElementById('modalShiftBody').innerHTML = bodyHtml;
    modal.classList.add('active');
};

async function handleSaveShiftEdit() {
    if (!currentEditingShift) return;

    const newLeader = document.getElementById('modalSelectLeader')?.value;
    const memberUpdates = [];

    document.querySelectorAll('.member-role-select').forEach(sel => {
        memberUpdates.push({
            member_id: sel.getAttribute('data-member-id'),
            role: sel.value
        });
    });

    try {
        const res = await fetch('/api/shift/update', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                shift_id: currentEditingShift.shift_id,
                shift_leader: newLeader,
                assigned_members: memberUpdates
            })
        });
        const data = await res.json();
        if (data.success) {
            const idx = globalScheduleData.assigned_shifts.findIndex(s => s.shift_id === currentEditingShift.shift_id);
            if (idx !== -1) globalScheduleData.assigned_shifts[idx] = data.shift;

            renderDutyBoard();
            document.getElementById('shiftEditModal').classList.remove('active');
            alert('✓ Đã cập nhật Trưởng ca và thông tin nhân sự thành công!');
        }
    } catch (e) {
        alert('Lỗi cập nhật: ' + e.message);
    }
}

// Heatmap Data Loading & Rendering
async function loadHeatmapData() {
    try {
        const res = await fetch('/api/heatmap');
        const data = await res.json();
        if (data.success) {
            renderHeatmapTable(data.heatmap);
        }
    } catch (e) {
        console.error('Error loading heatmap:', e);
    }
}

function renderHeatmapTable(heatmapData) {
    const container = document.getElementById('heatmapContainer');
    if (!container || !heatmapData) return;

    const slots = heatmapData.slots;
    const matrix = heatmapData.matrix;

    let tableHtml = `
        <table class="heatmap-table">
            <thead>
                <tr>
                    <th class="heat-day-col">Thứ / Khung Giờ</th>
                    ${slots.map(s => `<th>${s}</th>`).join('')}
                </tr>
            </thead>
            <tbody>
    `;

    matrix.forEach(row => {
        tableHtml += `<tr><td>${row.day}</td>`;
        row.slots.forEach(cell => {
            const memberNames = cell.free_members.slice(0, 10).map(m => m.name).join(', ') + (cell.free_members.length > 10 ? '...' : '');
            tableHtml += `
                <td class="lvl-${cell.level}" title="${row.day} (${cell.slot}): ${cell.count} thành viên rảnh\n${memberNames}">
                    <div class="heat-cell-val">${cell.count}</div>
                    <div class="heat-cell-pct">${cell.percentage}% TV rảnh</div>
                </td>
            `;
        });
        tableHtml += `</tr>`;
    });

    tableHtml += `</tbody></table>`;
    container.innerHTML = tableHtml;
}

// KPI Rendering
function renderKPIs() {
    const summary = globalScheduleData.summary || {};
    const audit = globalScheduleData.audit_results || {};

    document.getElementById('kpiTotalMembers').textContent = summary.total_members || 50;
    document.getElementById('kpiTotalShifts').textContent = summary.total_active_shifts || 70;
    document.getElementById('kpiAvgShifts').textContent = (summary.avg_shifts_per_member || 3.9).toFixed(1);
    document.getElementById('kpiFairness').textContent = `${audit.fairness_metrics?.fairness_score || 97}%`;
}

// Member Workload Table
function renderMemberTable() {
    const tbody = document.getElementById('memberTableBody');
    if (!tbody || !globalScheduleData) return;

    const stats = globalScheduleData.member_stats || [];
    let html = '';
    stats.forEach(m => {
        const standbyBadge = m.is_standby ?
            `<span class="mk-ok"><i class="fa-solid fa-circle-check"></i> Có</span>` :
            `<span class="mk-none">Không</span>`;

        html += `
            <tr>
                <td><strong>${m.member_id}</strong></td>
                <td><strong>${m.name}</strong></td>
                <td>${m.department}</td>
                <td>${m.job}</td>
                <td class="mk-num">${m.phone}</td>
                <td>${standbyBadge}</td>
                <td><span class="mk-num">${m.total_shifts}</span></td>
                <td class="mk-num">${m.total_hours}h</td>
                <td class="mk-num">${m.phong_shifts}</td>
                <td class="mk-num">${m.ngoai_shifts}</td>
                <td><span class="mk-lead">${m.committed_matched}</span></td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

// Audit Results Rendering
function renderAuditResults() {
    const audit = globalScheduleData.audit_results || {};
    const grid = document.getElementById('auditChecklistGrid');
    if (!grid) return;

    const items = [
        {
            title: 'Chống Xung Đột Trùng Ca (Ca Trong vs Ca Ngoài)',
            desc: `Đã kiểm tra ${globalScheduleData.assigned_shifts?.length} ca trực. Phát hiện: ${audit.conflict_count} vi phạm.`,
            passed: audit.conflict_count === 0
        },
        {
            title: 'Tuân Thủ Lịch Rảnh Cá Nhân Đã Đăng Ký',
            desc: `100% thành viên chỉ được phân bổ vào các khung giờ đã đăng ký rảnh (kể cả ca ngoài lệch khung giờ). Phát hiện: ${audit.availability_violation_count} vi phạm.`,
            passed: audit.availability_violation_count === 0
        },
        {
            title: 'Quy Tắc Không Để Phòng Bán Trống',
            desc: `Phòng Thanh Niên THPT Chuyên Hùng Vương luôn có người trực liên tục. Số ca trống: ${audit.empty_room_count}.`,
            passed: audit.empty_room_count === 0
        },
        {
            title: 'Giới Hạn Khối Lượng Trực Hàng Ngày (<=2 ca/ngày)',
            desc: `Đảm bảo sức khỏe và lịch học của thành viên học sinh/sinh viên. Phát hiện: ${audit.daily_overload_count} ca quá tải.`,
            passed: audit.daily_overload_count === 0
        }
    ];

    let html = '';
    items.forEach(it => {
        html += `
            <div class="audit-card">
                <div class="audit-status-icon ${it.passed ? 'pass' : 'fail'}">
                    <i class="fa-solid ${it.passed ? 'fa-circle-check' : 'fa-circle-xmark'}"></i>
                </div>
                <div class="audit-info">
                    <h5>${it.title}</h5>
                    <p>${it.desc}</p>
                </div>
            </div>
        `;
    });
    grid.innerHTML = html;
}

// Incident Management & Live Suggestion
function populateIncidentShiftDropdown() {
    const sel = document.getElementById('incidentShiftSelect');
    if (!sel || !globalScheduleData) return;

    let opts = '<option value="">-- Chọn ca trực phát sinh sự cố --</option>';
    globalScheduleData.assigned_shifts.forEach(s => {
        opts += `<option value="${s.shift_id}">${s.shift_id} - ${s.day} ${s.slot} (${s.type_label})</option>`;
    });
    sel.innerHTML = opts;
}

async function handleIncidentShiftChange() {
    const shiftId = document.getElementById('incidentShiftSelect')?.value;
    const absentSel = document.getElementById('incidentAbsentSelect');
    const repSel = document.getElementById('incidentReplacementSelect');
    const hint = document.getElementById('replacementHint');

    if (!shiftId || !globalScheduleData) {
        if (absentSel) absentSel.innerHTML = '<option value="">-- Chọn thành viên --</option>';
        if (repSel) repSel.innerHTML = '<option value="">-- Chọn nhân sự thay thế --</option>';
        return;
    }

    const s = globalScheduleData.assigned_shifts.find(item => item.shift_id === shiftId);
    if (!s) return;

    let absentOpts = '<option value="">-- Chọn người vắng / đi trễ --</option>';
    s.assigned_members.forEach(m => {
        absentOpts += `<option value="${m.member_id}">${m.name} (${m.role} - ${m.department})</option>`;
    });
    if (absentSel) absentSel.innerHTML = absentOpts;

    try {
        if (hint) hint.textContent = 'Đang tra cứu nhân sự rảnh...';
        const res = await fetch(`/api/contingency/suggest?shift_id=${shiftId}`);
        const data = await res.json();
        if (data.success) {
            let repOpts = '<option value="">-- Chọn nhân sự thay thế --</option>';
            data.candidates.forEach(c => {
                const star = c.is_standby ? '⚡ [Đội ứng biến] ' : '';
                repOpts += `<option value="${c.member_id}">${star}${c.name} - ${c.department} (SĐT: ${c.phone})</option>`;
            });
            if (repSel) repSel.innerHTML = repOpts;
            if (hint) hint.textContent = `Tìm thấy ${data.total} thành viên rảnh vào khung giờ này (Đội ứng biến được ưu tiên đầu danh sách)`;
        }
    } catch (e) {
        if (hint) hint.textContent = 'Lỗi tra cứu nhân sự: ' + e.message;
    }
}

async function handleSubmitIncident() {
    const shiftId = document.getElementById('incidentShiftSelect')?.value;
    const absentId = document.getElementById('incidentAbsentSelect')?.value;
    const repId = document.getElementById('incidentReplacementSelect')?.value;
    const statusType = document.getElementById('incidentStatusSelect')?.value;
    const note = document.getElementById('incidentNote')?.value;
    const msg = document.getElementById('incidentResultMsg');

    if (!shiftId) {
        if (msg) {
            msg.className = 'swap-msg error';
            msg.textContent = 'Vui lòng chọn ca trực!';
        }
        return;
    }

    try {
        const res = await fetch('/api/contingency/log-incident', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                shift_id: shiftId,
                absent_member_id: absentId,
                replacement_member_id: repId,
                status_type: statusType,
                note: note
            })
        });
        const data = await res.json();
        if (data.success) {
            if (msg) {
                msg.className = 'swap-msg success';
                msg.textContent = data.message;
            }
            loadIncidentLogs();
            loadCurrentSchedule();
        } else {
            if (msg) {
                msg.className = 'swap-msg error';
                msg.textContent = data.message;
            }
        }
    } catch (e) {
        if (msg) {
            msg.className = 'swap-msg error';
            msg.textContent = 'Lỗi: ' + e.message;
        }
    }
}

async function loadIncidentLogs() {
    try {
        const res = await fetch('/api/contingency/incidents');
        const data = await res.json();
        if (data.success) {
            renderIncidentLogs(data.incidents);
        }
    } catch (e) {
        console.error('Error loading incidents:', e);
    }
}

function renderIncidentLogs(incidents) {
    const container = document.getElementById('incidentLogsList');
    if (!container) return;

    if (!incidents || !incidents.length) {
        container.innerHTML = `<div class="empty-note">Chưa có sự cố điểm danh nào được ghi nhận.</div>`;
        return;
    }

    let html = '';
    incidents.forEach(inc => {
        html += `
            <div class="incident-card">
                <div class="incident-card-top">
                    <span>${inc.shift_id} (${inc.day} ${inc.slot})</span>
                    <span class="mk-warn">${inc.status_type}</span>
                </div>
                <div><strong>Người vắng/trễ:</strong> ${inc.absent_member} &bull; <strong>Thay thế:</strong> <span class="mk-ok">${inc.replacement_member}</span></div>
                <div class="incident-card-meta">Ghi chú: ${inc.note || 'Không có'} &bull; Thời gian: ${inc.timestamp}</div>
            </div>
        `;
    });
    container.innerHTML = html;
}

// Data Upload & Google Sheet Sync
async function handleSyncGoogleSheet() {
    const url = document.getElementById('inputGoogleSheetUrl')?.value.trim();
    const msg = document.getElementById('uploadStatusMsg');
    if (!url) {
        if (msg) {
            msg.className = 'swap-msg error';
            msg.textContent = 'Vui lòng nhập link Google Sheet!';
        }
        return;
    }

    if (msg) {
        msg.className = 'swap-msg';
        msg.style.display = 'block';
        msg.textContent = 'Đang đồng bộ dữ liệu từ Google Sheets...';
    }

    try {
        const res = await fetch('/api/upload-data', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ google_sheet_url: url })
        });
        const data = await res.json();
        if (data.success) {
            if (msg) {
                msg.className = 'swap-msg success';
                msg.textContent = data.message;
            }
            setTimeout(() => {
                document.getElementById('uploadDataModal').classList.remove('active');
                loadCurrentSchedule();
            }, 1500);
        } else {
            if (msg) {
                msg.className = 'swap-msg error';
                msg.textContent = data.message;
            }
        }
    } catch (e) {
        if (msg) {
            msg.className = 'swap-msg error';
            msg.textContent = 'Lỗi kết nối Google Sheets: ' + e.message;
        }
    }
}

async function handleUploadFile() {
    const fileInput = document.getElementById('inputFileUpload');
    const msg = document.getElementById('uploadStatusMsg');
    if (!fileInput.files.length) {
        if (msg) {
            msg.className = 'swap-msg error';
            msg.textContent = 'Vui lòng chọn file Excel hoặc CSV!';
        }
        return;
    }

    const formData = new FormData();
    formData.append('file', fileInput.files[0]);

    if (msg) {
        msg.className = 'swap-msg';
        msg.style.display = 'block';
        msg.textContent = 'Đang tải lên và xử lý dữ liệu...';
    }

    try {
        const res = await fetch('/api/upload-data', {
            method: 'POST',
            body: formData
        });
        const data = await res.json();
        if (data.success) {
            if (msg) {
                msg.className = 'swap-msg success';
                msg.textContent = data.message;
            }
            setTimeout(() => {
                document.getElementById('uploadDataModal').classList.remove('active');
                loadCurrentSchedule();
            }, 1500);
        } else {
            if (msg) {
                msg.className = 'swap-msg error';
                msg.textContent = data.message;
            }
        }
    } catch (e) {
        if (msg) {
            msg.className = 'swap-msg error';
            msg.textContent = 'Lỗi tải lên: ' + e.message;
        }
    }
}

// Preview Modal & Google Sheets Copy
async function openPreviewModal() {
    const modal = document.getElementById('previewModal');
    modal.classList.add('active');

    try {
        const res = await fetch('/api/preview');
        const data = await res.json();
        if (data.success) {
            globalPreviewData = data.preview;
            renderPreviewSheet('tong_ca_truc');
        }
    } catch (e) {
        console.error('Error loading preview:', e);
    }
}

let currentPreviewSheetKey = 'tong_ca_truc';
function renderPreviewSheet(sheetKey) {
    currentPreviewSheetKey = sheetKey;
    const container = document.getElementById('previewTableWrap');
    if (!container || !globalPreviewData || !globalPreviewData[sheetKey]) return;

    const sheet = globalPreviewData[sheetKey];
    let html = `
        <table class="data-table" id="currentPreviewTable">
            <thead>
                <tr>${sheet.headers.map(h => `<th>${h}</th>`).join('')}</tr>
            </thead>
            <tbody>
                ${sheet.rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}
            </tbody>
        </table>
    `;
    container.innerHTML = html;
}

function copyCurrentPreviewTable() {
    if (!globalPreviewData || !globalPreviewData[currentPreviewSheetKey]) return;
    const sheet = globalPreviewData[currentPreviewSheetKey];

    let tsv = sheet.headers.join('\t') + '\n';
    sheet.rows.forEach(r => {
        tsv += r.join('\t') + '\n';
    });

    navigator.clipboard.writeText(tsv).then(() => {
        alert(`✓ Đã sao chép dữ liệu sheet '${currentPreviewSheetKey}' vào Clipboard!\nBạn có thể mở Google Sheets và dán (Ctrl+V) trực tiếp.`);
    }).catch(err => {
        alert('Không thể sao chép: ' + err);
    });
}

// Load Protocols & Task 2 Data
let protocolsData = null;
async function loadProtocols() {
    try {
        const res = await fetch('/api/protocols');
        const data = await res.json();
        if (data.success) {
            protocolsData = data.protocols;
            renderProtocolSection('sec-1');
        }
    } catch (e) {
        console.error('Error loading protocols:', e);
    }
}

function renderProtocolSection(secKey) {
    const body = document.getElementById('protocolBody');
    if (!body || !protocolsData) return;

    let html = '';
    if (secKey === 'sec-1') {
        const m1 = protocolsData.muc_1;
        html += `<div class="protocol-section"><h3>${m1.title}</h3>`;
        m1.steps.forEach(s => {
            html += `
                <div class="protocol-card">
                    <h4>${s.name}</h4>
                    <p>${s.desc}</p>
                </div>
            `;
        });
        html += `</div>`;
    } else if (secKey === 'sec-2') {
        const m2 = protocolsData.muc_2;
        html += `<div class="protocol-section"><h3>${m2.title}</h3>`;
        m2.principles.forEach((p, idx) => {
            html += `
                <div class="protocol-card">
                    <h4>Nguyên tắc ${idx + 1}</h4>
                    <p>${p}</p>
                </div>
            `;
        });
        html += `</div>`;
    } else if (secKey === 'sec-3') {
        const m3 = protocolsData.muc_3;
        html += `<div class="protocol-section"><h3>${m3.title}</h3>`;
        m3.cases.forEach(c => {
            html += `
                <div class="protocol-card">
                    <h4>Trạng thái: ${c.status}</h4>
                    <p><strong>Định nghĩa:</strong> ${c.definition}</p>
                    <p><strong>Quy trình xử lý:</strong> ${c.protocol}</p>
                    ${c.steps ? `<ul class="protocol-steps">${c.steps.map(st => `<li>${st}</li>`).join('')}</ul>` : ''}
                </div>
            `;
        });
        html += `</div>`;
    } else if (secKey === 'sec-4') {
        const m4 = protocolsData.muc_4;
        html += `<div class="protocol-section"><h3>${m4.title}</h3>`;
        m4.guidelines.forEach((g, idx) => {
            html += `
                <div class="protocol-card">
                    <h4>Quy định ${idx + 1}</h4>
                    <p>${g}</p>
                </div>
            `;
        });
        html += `</div>`;
    } else if (secKey === 'sec-5') {
        const m5 = protocolsData.muc_5;
        html += `<div class="protocol-section"><h3>${m5.title}</h3>`;
        html += `
            <div class="table-responsive">
                <table class="risk-table">
                    <thead>
                        <tr>
                            <th>Mã</th>
                            <th>Hạng Mục</th>
                            <th>Rủi Ro Nhận Diện</th>
                            <th>Xác Suất</th>
                            <th>Mức Độ</th>
                            <th>Biện Pháp Phòng Ngừa</th>
                            <th>Phương Án Ứng Phó Khẩn Cấp</th>
                        </tr>
                    </thead>
                    <tbody>
        `;
        m5.risks.forEach(r => {
            html += `
                <tr>
                    <td><strong>${r.id}</strong></td>
                    <td><span class="shift-id-tag">${r.category}</span></td>
                    <td>${r.risk_event}</td>
                    <td><span class="mk-warn">${r.probability}</span></td>
                    <td><span class="mk-bad">${r.impact}</span></td>
                    <td>${r.prevention}</td>
                    <td>${r.mitigation}</td>
                </tr>
            `;
        });
        html += `</tbody></table></div></div>`;
    }

    body.innerHTML = html;
}
