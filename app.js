// ============================================================
//  app.js — Dashboard Calendar To-Do Check List
//  สำนักส่งเสริมวิชาการและงานทะเบียน
//  Firebase Realtime Database + localStorage fallback
// ============================================================

// ── Department / Status Config ────────────────────────────
const DEPARTMENTS = {
  1: { name: 'งานอำนวยการ',                              cls: 'dept-1', icon: '🏛️' },
  2: { name: 'งานมาตรฐานการศึกษาและหมวดวิชาศึกษาทั่วไป', cls: 'dept-2', icon: '📚' },
  3: { name: 'งานทะเบียนและประมวลผล',                    cls: 'dept-3', icon: '📋' },
};

const STATUS_CONFIG = {
  todo:       { label: 'รอดำเนินการ',   icon: '⏳', cls: 'status-todo' },
  inprogress: { label: 'กำลังดำเนินการ', icon: '🔄', cls: 'status-inprogress' },
  done:       { label: 'เสร็จแล้ว',      icon: '✅', cls: 'status-done' },
};

const LOCAL_KEY = 'regis_tasks_v2';
const DB_PATH   = 'tasks';

// ── App State ─────────────────────────────────────────────
let tasks         = {};           // { firebaseKey: taskObj }
let useFirebase   = false;
let dbRef         = null;
let currentYear   = new Date().getFullYear();
let currentMonth  = new Date().getMonth();
let selectedDate  = formatDate(new Date());
let filterDept    = 'all';
let editingTaskId = null;
let confirmCallback = null;

// ── Firebase Init ─────────────────────────────────────────
function initFirebase() {
  const cfg = window.FIREBASE_CONFIG;
  const isConfigured = cfg &&
    cfg.apiKey             !== 'YOUR_API_KEY' &&
    cfg.databaseURL        !== '' &&
    !cfg.databaseURL.includes('YOUR_PROJECT_ID');

  if (!isConfigured) {
    showSetupBanner();
    loadFromLocalStorage();
    setSyncBadge('offline', 'โหมด Offline (localStorage)');
    hideLoadingOverlay();
    return;
  }

  try {
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    dbRef = firebase.database().ref(DB_PATH);
    useFirebase = true;

    setSyncBadge('syncing', 'กำลังซิงค์...');

    // Real-time listener
    dbRef.on('value',
      (snapshot) => {
        tasks = snapshot.val() || {};
        renderAll();
        hideLoadingOverlay();
        setSyncBadge('online', 'ซิงค์แล้ว · Online');
        updateFooterTime();
      },
      (err) => {
        console.error('Firebase read error:', err);
        loadFromLocalStorage();
        setSyncBadge('offline', 'Firebase ขัดข้อง');
        hideLoadingOverlay();
        showToast('⚠️ ไม่สามารถเชื่อมต่อ Firebase ได้', 'error');
      }
    );

    // Connection state monitor
    firebase.database().ref('.info/connected').on('value', (snap) => {
      if (useFirebase) {
        setSyncBadge(snap.val() ? 'online' : 'offline',
                     snap.val() ? 'ออนไลน์ · Real-time sync' : 'ออฟไลน์ · รอเชื่อมต่อ...');
      }
    });

  } catch (e) {
    console.error('Firebase init error:', e);
    loadFromLocalStorage();
    setSyncBadge('offline', 'Firebase Error');
    hideLoadingOverlay();
    showSetupBanner();
  }
}

// ── LocalStorage Fallback ─────────────────────────────────
function loadFromLocalStorage() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY)) || [];
    tasks = {};
    raw.forEach(t => { tasks[t.id] = t; });
    if (raw.length === 0) {
      // seed demo data
      getDefaultTasks().forEach(t => { tasks[t.id] = t; });
      saveToLocalStorage();
    }
    renderAll();
  } catch {
    tasks = {};
    getDefaultTasks().forEach(t => { tasks[t.id] = t; });
    renderAll();
  }
}

function saveToLocalStorage() {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(Object.values(tasks)));
}

// ── Default Demo Tasks ─────────────────────────────────────
function getDefaultTasks() {
  const today  = new Date();
  const addDays = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return d; };
  const f = (d) => formatDate(d);
  const seed = [
    { dept:1, name:'ประชุมคณะกรรมการบริหาร',          detail:'ประชุมประจำเดือนกรกฎาคม',         assignee:'ผอ.สำนัก',         date:f(today),       deadline:f(addDays(1)),  status:'inprogress' },
    { dept:2, name:'ทบทวนหลักสูตรศึกษาทั่วไป',         detail:'ปรับปรุงรายวิชา GE ประจำปีการศึกษา', assignee:'หัวหน้างาน',      date:f(addDays(2)),  deadline:f(addDays(7)),  status:'todo' },
    { dept:3, name:'เปิดระบบลงทะเบียนนักศึกษา',        detail:'เปิดระบบภาคการศึกษาที่ 1/2569',   assignee:'ทีมงานทะเบียน',   date:f(addDays(3)),  deadline:f(addDays(10)), status:'todo' },
    { dept:1, name:'จัดทำรายงานผลการดำเนินงาน',         detail:'รายงานไตรมาส 3',                  assignee:'เจ้าหน้าที่',     date:f(addDays(-3)), deadline:f(addDays(-1)), status:'done' },
    { dept:3, name:'ตรวจสอบและประกาศผลการศึกษา',       detail:'ประจำภาคการศึกษาที่ 2/2568',       assignee:'ทีมประมวลผล',     date:f(addDays(5)),  deadline:f(addDays(14)), status:'todo' },
    { dept:2, name:'จัดทำปฏิทินวิชาการ ปีการศึกษา 2569', detail:'กำหนดกรอบปฏิทินวิชาการ',          assignee:'งานมาตรฐานฯ',    date:f(addDays(7)),  deadline:f(addDays(20)), status:'todo' },
  ];
  return seed.map(t => ({ ...t, id: uid(), createdAt: Date.now() }));
}

// ── Helpers ────────────────────────────────────────────────
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
function formatDate(d) {
  const dt = d instanceof Date ? d : new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
}
function formatDisplayDate(s) {
  return new Date(s+'T00:00:00').toLocaleDateString('th-TH', { weekday:'long', year:'numeric', month:'long', day:'numeric' });
}
function formatShortDate(s) {
  return new Date(s+'T00:00:00').toLocaleDateString('th-TH', { day:'numeric', month:'short', year:'numeric' });
}
function isOverdue(dl) {
  return dl && dl < formatDate(new Date());
}
function escHtml(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function tasksArray() { return Object.values(tasks); }

// ── UI Helpers ─────────────────────────────────────────────
function setSyncBadge(type, text) {
  const badge = document.getElementById('sync-badge');
  const span  = document.getElementById('sync-text');
  badge.className = `sync-badge ${type}`;
  span.textContent = text;
}

function hideLoadingOverlay() {
  const el = document.getElementById('loading-overlay');
  el.classList.add('hidden');
  setTimeout(() => el.remove(), 500);
}

function showSetupBanner() {
  document.getElementById('setup-banner').classList.remove('hidden');
}

function updateFooterTime() {
  const el = document.getElementById('footer-sync-time');
  if (el) el.textContent = 'อัปเดตล่าสุด: ' + new Date().toLocaleTimeString('th-TH');
}

// ── Render: Summary ────────────────────────────────────────
function renderSummary() {
  const all  = tasksArray();
  const soon3 = formatDate(new Date(Date.now() + 3*86400000));
  document.getElementById('stat-all').textContent      = all.length;
  document.getElementById('stat-todo').textContent     = all.filter(t=>t.status==='todo').length;
  document.getElementById('stat-progress').textContent = all.filter(t=>t.status==='inprogress').length;
  document.getElementById('stat-done').textContent     = all.filter(t=>t.status==='done').length;
  document.getElementById('stat-urgent').textContent   = all.filter(t=>t.status!=='done' && t.deadline && t.deadline<=soon3).length;
}

// ── Render: Calendar ──────────────────────────────────────
function renderCalendar() {
  const months = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
                  'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  document.getElementById('cal-month-title').textContent = `${months[currentMonth]} ${currentYear+543}`;

  const firstDow = new Date(currentYear, currentMonth, 1).getDay();
  const lastDay  = new Date(currentYear, currentMonth+1, 0).getDate();
  const prevLast = new Date(currentYear, currentMonth, 0).getDate();

  // Build date→depts map
  const taskMap = {};
  tasksArray().forEach(t => {
    if (!taskMap[t.date]) taskMap[t.date] = new Set();
    taskMap[t.date].add(t.dept);
  });

  const grid = document.getElementById('cal-grid');
  grid.innerHTML = '';

  for (let i = firstDow-1; i >= 0; i--) {
    grid.appendChild(makeDayCell(prevLast-i, formatDate(new Date(currentYear, currentMonth-1, prevLast-i)), true, taskMap));
  }
  for (let d = 1; d <= lastDay; d++) {
    grid.appendChild(makeDayCell(d, formatDate(new Date(currentYear, currentMonth, d)), false, taskMap));
  }
  const total    = firstDow + lastDay;
  const trailing = total % 7 === 0 ? 0 : 7 - (total % 7);
  for (let d = 1; d <= trailing; d++) {
    grid.appendChild(makeDayCell(d, formatDate(new Date(currentYear, currentMonth+1, d)), true, taskMap));
  }
}

function makeDayCell(num, dateStr, other, taskMap) {
  const cell = document.createElement('div');
  cell.className = 'cal-day';
  const dow = new Date(dateStr+'T00:00:00').getDay();
  if (other)                             cell.classList.add('other-month');
  if (dow===0)                           cell.classList.add('sunday');
  if (dow===6)                           cell.classList.add('saturday');
  if (dateStr === formatDate(new Date())) cell.classList.add('today');
  if (dateStr === selectedDate)          cell.classList.add('selected');

  const numEl = document.createElement('div');
  numEl.className = 'day-num';
  numEl.textContent = num;
  cell.appendChild(numEl);

  if (taskMap[dateStr]) {
    const dots = document.createElement('div');
    dots.className = 'day-dots';
    [...taskMap[dateStr]].sort().slice(0,4).forEach(d => {
      const dot = document.createElement('div');
      dot.className = `day-dot dept-${d}`;
      dots.appendChild(dot);
    });
    cell.appendChild(dots);

    const cnt = tasksArray().filter(t=>t.date===dateStr).length;
    if (cnt > 0) {
      const lbl = document.createElement('div');
      lbl.className = 'day-task-count';
      lbl.textContent = `${cnt} งาน`;
      cell.appendChild(lbl);
    }
  }

  cell.addEventListener('click', () => {
    selectedDate = dateStr;
    renderCalendar();
    renderTaskPanel();
    updatePanelDate();
  });
  return cell;
}

// ── Render: Task Panel ─────────────────────────────────────
function updatePanelDate() {
  document.getElementById('panel-date').textContent    = formatDisplayDate(selectedDate);
  const cnt = getFilteredForDate(selectedDate).length;
  document.getElementById('panel-subtitle').textContent = `${cnt} งาน`;
}

function getFilteredForDate(d) {
  return tasksArray().filter(t => t.date===d && (filterDept==='all' || String(t.dept)===String(filterDept)));
}

function renderTaskPanel() {
  const container = document.getElementById('task-list');
  const list      = getFilteredForDate(selectedDate);
  container.innerHTML = '';
  if (!list.length) {
    container.innerHTML = `<div class="task-empty"><span class="empty-icon">📭</span>ไม่มีงานในวันนี้<br><small>คลิก "+ เพิ่มงานในวันนี้" เพื่อเพิ่มงาน</small></div>`;
    return;
  }
  list.forEach(t => container.appendChild(makeTaskCard(t)));
}

// ── Render: All Tasks ──────────────────────────────────────
function renderAllTasks() {
  const grid  = document.getElementById('all-tasks-grid');
  const count = document.getElementById('all-tasks-count');
  const list  = tasksArray()
    .filter(t => filterDept==='all' || String(t.dept)===String(filterDept))
    .sort((a,b) => a.date.localeCompare(b.date));

  count.textContent = `${list.length} รายการ`;
  grid.innerHTML    = '';

  if (!list.length) {
    grid.innerHTML = `<div class="task-empty" style="grid-column:1/-1"><span class="empty-icon">🗂️</span>ยังไม่มีงาน</div>`;
    return;
  }

  list.forEach(t => {
    const card = makeTaskCard(t);
    const dl   = document.createElement('div');
    dl.className = 'date-divider';
    dl.innerHTML = `🗓️ วันที่: ${formatShortDate(t.date)}`;
    card.appendChild(dl);
    grid.appendChild(card);
  });
}

// ── Task Card DOM ──────────────────────────────────────────
function makeTaskCard(task) {
  const dept   = DEPARTMENTS[task.dept] || {};
  const status = STATUS_CONFIG[task.status] || STATUS_CONFIG.todo;
  const over   = isOverdue(task.deadline) && task.status !== 'done';
  const id     = task.id;

  const card = document.createElement('div');
  card.className = `task-item dept-${task.dept}`;
  card.dataset.id = id;

  card.innerHTML = `
    <div class="task-item-header">
      <div class="task-name${task.status==='done'?' done-text':''}">${escHtml(task.name)}</div>
      <div class="task-actions">
        <button class="btn-icon-sm" title="แก้ไข" onclick="openEditModal('${id}')">✏️</button>
        <button class="btn-icon-sm danger" title="ลบ" onclick="confirmDelete('${id}')">🗑️</button>
      </div>
    </div>
    <div class="task-meta">
      <span class="task-badge dept-${task.dept}">${dept.icon||''} ${dept.name||''}</span>
      <span class="task-badge ${status.cls}">${status.icon} ${status.label}</span>
    </div>
    ${task.detail   ? `<div class="task-detail-text">📝 ${escHtml(task.detail)}</div>` : ''}
    ${task.assignee ? `<div class="task-assignee">👤 ${escHtml(task.assignee)}</div>`  : ''}
    ${task.deadline ? `<div class="task-deadline${over?' overdue':''}">
      📅 กำหนด: ${formatShortDate(task.deadline)}${over?' ⚠️ เกินกำหนด':''}
    </div>` : ''}
  `;
  return card;
}

// ── Render All ─────────────────────────────────────────────
function renderAll() {
  renderSummary();
  renderCalendar();
  renderTaskPanel();
  updatePanelDate();
  renderAllTasks();
}

// ── Modal: Add ─────────────────────────────────────────────
function openAddModal(dateOverride) {
  editingTaskId = null;
  document.getElementById('modal-title').textContent = '➕ เพิ่มงานใหม่';
  document.getElementById('task-form').reset();
  document.getElementById('task-date').value = dateOverride || selectedDate;
  document.querySelector('input[name="status"][value="todo"]').checked = true;
  openModal();
}

function openEditModal(id) {
  const task = tasks[id];
  if (!task) return;
  editingTaskId = id;
  document.getElementById('modal-title').textContent     = '✏️ แก้ไขงาน';
  document.getElementById('task-name').value             = task.name     || '';
  document.getElementById('task-dept').value             = task.dept     || '';
  document.getElementById('task-date').value             = task.date     || '';
  document.getElementById('task-deadline').value         = task.deadline || '';
  document.getElementById('task-assignee').value         = task.assignee || '';
  document.getElementById('task-detail').value           = task.detail   || '';
  document.querySelector(`input[name="status"][value="${task.status}"]`).checked = true;
  openModal();
}

function openModal() {
  document.getElementById('task-modal').classList.add('open');
  setTimeout(() => document.getElementById('task-name').focus(), 200);
}

function closeModal() {
  document.getElementById('task-modal').classList.remove('open');
  editingTaskId = null;
}

// ── Save Task ──────────────────────────────────────────────
async function saveTask(e) {
  e.preventDefault();
  const name     = document.getElementById('task-name').value.trim();
  const dept     = parseInt(document.getElementById('task-dept').value);
  const date     = document.getElementById('task-date').value;
  const deadline = document.getElementById('task-deadline').value || null;
  const assignee = document.getElementById('task-assignee').value.trim() || null;
  const detail   = document.getElementById('task-detail').value.trim() || null;
  const status   = document.querySelector('input[name="status"]:checked').value;

  if (!name || !dept || !date) { showToast('กรุณากรอกข้อมูลที่จำเป็น', 'error'); return; }

  setSyncBadge('syncing', 'กำลังบันทึก...');

  if (editingTaskId) {
    const updated = { ...tasks[editingTaskId], name, dept, date, deadline, assignee, detail, status, updatedAt: Date.now() };
    if (useFirebase) {
      await dbRef.child(editingTaskId).set(updated).catch(err => {
        console.error(err);
        showToast('บันทึกไม่สำเร็จ: ' + err.message, 'error');
        setSyncBadge('offline', 'บันทึกไม่สำเร็จ');
        return;
      });
    } else {
      tasks[editingTaskId] = updated;
      saveToLocalStorage();
      renderAll();
    }
    showToast('✅ บันทึกการแก้ไขสำเร็จ', 'success');
  } else {
    const newTask = { id: uid(), name, dept, date, deadline, assignee, detail, status, createdAt: Date.now() };
    if (useFirebase) {
      await dbRef.child(newTask.id).set(newTask).catch(err => {
        console.error(err);
        showToast('เพิ่มงานไม่สำเร็จ: ' + err.message, 'error');
        setSyncBadge('offline', 'บันทึกไม่สำเร็จ');
        return;
      });
    } else {
      tasks[newTask.id] = newTask;
      saveToLocalStorage();
      renderAll();
    }
    selectedDate = date;
    const d = new Date(date+'T00:00:00');
    currentYear = d.getFullYear(); currentMonth = d.getMonth();
    showToast('✅ เพิ่มงานสำเร็จ', 'success');
  }

  closeModal();
  // Firebase: renderAll จะถูกเรียกผ่าน onValue listener อัตโนมัติ
}

// ── Delete Task ────────────────────────────────────────────
function confirmDelete(id) {
  const task = tasks[id];
  if (!task) return;
  document.getElementById('confirm-msg').textContent = `คุณต้องการลบงาน "${task.name}" ใช่หรือไม่?`;
  confirmCallback = () => deleteTask(id);
  document.getElementById('confirm-dialog').classList.add('open');
}

async function deleteTask(id) {
  if (useFirebase) {
    await dbRef.child(id).remove().catch(err => {
      showToast('ลบไม่สำเร็จ: ' + err.message, 'error');
    });
  } else {
    delete tasks[id];
    saveToLocalStorage();
    renderAll();
  }
  showToast('🗑️ ลบงานสำเร็จ', 'info');
}

function closeConfirm() {
  document.getElementById('confirm-dialog').classList.remove('open');
  confirmCallback = null;
}

// ── Toast ──────────────────────────────────────────────────
function showToast(msg, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.animation = 'toastOut 0.3s ease forwards';
    setTimeout(() => el.remove(), 300);
  }, 3000);
}

// ── Calendar Navigation ────────────────────────────────────
function prevMonth() {
  currentMonth--; if (currentMonth < 0) { currentMonth = 11; currentYear--; }
  renderCalendar();
}
function nextMonth() {
  currentMonth++; if (currentMonth > 11) { currentMonth = 0; currentYear++; }
  renderCalendar();
}
function goToday() {
  const now = new Date();
  currentYear = now.getFullYear(); currentMonth = now.getMonth();
  selectedDate = formatDate(now);
  renderAll();
}

// ── Filter ─────────────────────────────────────────────────
function setFilter(dept) {
  filterDept = String(dept);
  document.querySelectorAll('.dept-tab').forEach(t => t.classList.toggle('active', t.dataset.dept === filterDept));
  renderTaskPanel(); updatePanelDate(); renderAllTasks();
}

// ── Boot ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Date badge
  document.getElementById('current-date-badge').textContent =
    new Date().toLocaleDateString('th-TH', { weekday:'long', year:'numeric', month:'long', day:'numeric' });

  // Calendar nav
  document.getElementById('btn-prev-month').addEventListener('click', prevMonth);
  document.getElementById('btn-next-month').addEventListener('click', nextMonth);
  document.getElementById('btn-today').addEventListener('click', goToday);

  // Add buttons
  document.getElementById('btn-add-header').addEventListener('click', () => openAddModal());
  document.getElementById('btn-add-panel').addEventListener('click',  () => openAddModal(selectedDate));

  // Modal
  document.getElementById('task-form').addEventListener('submit', saveTask);
  document.getElementById('btn-cancel-modal').addEventListener('click', closeModal);
  document.getElementById('btn-close-modal').addEventListener('click', closeModal);
  document.getElementById('task-modal').addEventListener('click', e => { if (e.target.id==='task-modal') closeModal(); });

  // Confirm dialog
  document.getElementById('btn-confirm-ok').addEventListener('click', () => { if (confirmCallback) confirmCallback(); closeConfirm(); });
  document.getElementById('btn-confirm-cancel').addEventListener('click', closeConfirm);
  document.getElementById('confirm-dialog').addEventListener('click', e => { if (e.target.id==='confirm-dialog') closeConfirm(); });

  // Dept filter tabs
  document.querySelectorAll('.dept-tab').forEach(tab => tab.addEventListener('click', () => setFilter(tab.dataset.dept)));

  // Init Firebase (or fallback)
  initFirebase();
});
