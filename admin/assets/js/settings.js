/* ── Settings: section menu on the left, one card per section ── */
const _SET_TABS = [
  ['company', 'Company', 'Name, address and contact', '#DBEAFE', '#2563EB', '<path d="M3 21h18M5 21V7l7-4 7 4v14"/><path d="M9 10h1M14 10h1M9 14h1M14 14h1M10 21v-3h4v3"/>'],
  ['billing', 'Billing & GST', 'GSTIN, tax rate, invoice numbers', '#FFEDD5', '#EA580C', '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>'],
  ['work', 'Work & Attendance', 'Workday, week start, self tasks', '#DCFCE7', '#16A34A', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'],
  ['notify', 'Notifications', 'What you are alerted about', '#FEF3C7', '#D97706', '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'],
  ['email', 'Email', 'Sending, admin address, email log', '#FCE7F3', '#DB2777', '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/>'],
  ['account', 'My account', 'Your name and password', '#EDE9FE', '#7C3AED', '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>'],
  ['data', 'Data', 'Counts and export', '#E2E8F0', '#475569', '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>']
];
const _setIc = (k, size) => {
  const t = _SET_TABS.find(x => x[0] === k) || _SET_TABS[0];
  return `<span class="cs-ic" style="background:${t[3]};color:${t[4]}${size ? ';width:' + size + 'px;height:' + size + 'px' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${t[5]}</svg></span>`;
};
/* card with a header (icon, title, line of help), a body and a footer */
const _setCard = (k, title, sub, body, foot, attrs) => `
  <div class="cs-card"${attrs || ''}>
    <div class="cs-card-h">${_setIc(k, 44)}<div><h3>${title}</h3><p>${sub}</p></div></div>
    <div class="cs-body">${body}</div>
    ${foot ? `<div class="cs-foot">${foot}</div>` : ''}
  </div>`;
const _setSave = (label, fn) => `<button class="btn btn-primary" onclick="${fn || 'saveSettings()'}">${label || 'Save changes'}</button>`;
/* an on/off switch row */
const _setToggle = (id, on, title, sub, extra, cls) => `
  <label class="cs-toggle"><span class="cs-t-text"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</span>
    <input type="checkbox" class="cs-switch${cls ? ' ' + cls : ''}" ${id ? `id="${id}"` : ''} ${extra || ''} ${on ? 'checked' : ''}></label>`;

function renderSettings() {
  const v = document.getElementById('view-settings');
  if (!v) return;
  const s = STATE.settings || {};
  const tab = STATE.settingsTab || 'company';
  v.innerHTML = `
    <div class="cs-wrap">
      <div class="cs-head">
        <div class="section-title" style="font-size:22px">Settings</div>
        <div class="section-sub">Company profile, billing defaults and workspace preferences</div>
      </div>
      <div class="cs-layout">
        <nav class="cs-nav" aria-label="Settings sections">
          ${_SET_TABS.map(t => `
            <button class="cs-tab${tab === t[0] ? ' active' : ''}" onclick="setSettingsTab('${t[0]}')">
              ${_setIc(t[0])}<span class="cs-tab-t"><b>${t[1]}</b><small>${t[2]}</small></span>
            </button>`).join('')}
        </nav>
        <section class="cs-main" id="settings-pane">${_settingsPane(tab, s)}</section>
      </div>
    </div>`;
}

function setSettingsTab(tab) {
  STATE.settingsTab = tab;
  renderSettings();
}

function _settingsPane(tab, s) {
  if (tab === 'company') return _setCard('company', 'Company profile', 'Shown on invoices, emails and notices.', `
      <div class="form-group">
        <label class="form-label" for="set-company">Company name *</label>
        <input class="form-input" id="set-company" value="${escAttr(s.companyName || '')}">
        <div class="form-error" id="set-company-err">Company name is required</div>
      </div>
      <div class="form-group">
        <label class="form-label" for="set-address">Registered address</label>
        <textarea class="form-textarea" id="set-address" rows="3">${esc(s.address || '')}</textarea>
      </div>
      <div class="cs-grid">
        <div class="form-group">
          <label class="form-label" for="set-email">Billing email</label>
          <input class="form-input" id="set-email" type="email" value="${escAttr(s.email || '')}">
          <div class="form-error" id="set-email-err">Enter a valid email address</div>
        </div>
        <div class="form-group">
          <label class="form-label" for="set-phone">Phone</label>
          <input class="form-input" id="set-phone" value="${escAttr(s.phone || '')}">
        </div>
      </div>
      <div class="cs-note">Signed in as <b>${esc((STATE.adminUser || {}).name || 'Admin')}</b> · Super Admin. Change your name and password in <a href="#" onclick="setSettingsTab('account');return false">My account</a>.</div>`,
    _setSave());

  if (tab === 'billing') return _setCard('billing', 'Billing & GST', 'Used for every new invoice.', `
      <div class="cs-grid">
        <div class="form-group">
          <label class="form-label" for="set-gstin">GSTIN</label>
          <input class="form-input" id="set-gstin" value="${escAttr(s.gstin || '')}" placeholder="27AABCO1234F1Z5">
          <div class="form-error" id="set-gstin-err">GSTIN must be 15 characters</div>
        </div>
        <div class="form-group">
          <label class="form-label" for="set-state">Place of supply (state code) *</label>
          <input class="form-input" id="set-state" value="${escAttr(s.stateCode || '')}" placeholder="27" maxlength="2">
          <div class="form-hint">Same state as the client: CGST + SGST. Different state: IGST.</div>
          <div class="form-error" id="set-state-err">Enter a 2-digit state code</div>
        </div>
        <div class="form-group">
          <label class="form-label" for="set-gstrate">Default GST rate (%)</label>
          <input class="form-input" id="set-gstrate" type="number" min="0" max="28" step="0.5" value="${Number(s.gstRate || 18)}">
          <div class="form-error" id="set-gstrate-err">Rate must be between 0 and 28</div>
        </div>
        <div class="form-group">
          <label class="form-label" for="set-prefix">Invoice number prefix</label>
          <input class="form-input" id="set-prefix" value="${escAttr(s.invoicePrefix || 'INV')}" maxlength="8">
          <div class="form-hint">Format: PREFIX/FY/0001 · numbers are never reused.</div>
        </div>
        <div class="form-group">
          <label class="form-label" for="set-currency">Currency</label>
          <select class="form-select" id="set-currency">
            <option value="INR" ${s.currency === 'INR' ? 'selected' : ''}>INR — Indian Rupee</option>
            <option value="USD" ${s.currency === 'USD' ? 'selected' : ''}>USD — US Dollar</option>
          </select>
        </div>
      </div>`,
    _setSave());

  if (tab === 'work') return _setCard('work', 'Work & Attendance', 'The company-wide working rules.', `
      <div class="cs-grid">
        <div class="form-group">
          <label class="form-label" for="set-workday">Standard workday (hours)</label>
          <input class="form-input" id="set-workday" type="number" min="1" max="16" step="0.5" value="${Number(s.workdayTargetHours || 8)}">
          <div class="form-hint">Employees with their own shift use their shift length instead.</div>
          <div class="form-error" id="set-workday-err">Must be between 1 and 16 hours</div>
        </div>
        <div class="form-group">
          <label class="form-label" for="set-weekstart">Week starts on</label>
          <select class="form-select" id="set-weekstart">
            <option value="monday" ${s.weekStart === 'monday' ? 'selected' : ''}>Monday</option>
            <option value="sunday" ${s.weekStart === 'sunday' ? 'selected' : ''}>Sunday</option>
          </select>
        </div>
      </div>
      ${_setShiftBlock()}
      ${_setWeekOffBlock()}
      <div class="cs-toggles">
        ${_setToggle('set-autoapprove', s.autoApproveSelfTasks, 'Auto-approve self-assigned tasks', 'When off, every self-assigned task waits for your approval.')}
      </div>`,
    _setSave());

  if (tab === 'notify') return _setCard('notify', 'Notifications', 'Alerts you get inside the app.', `
      <div class="cs-toggles">
        ${_setToggle('set-notify-submit', s.notifyOnSubmission, 'Work submitted', 'Get an alert when an employee submits a deliverable.')}
        ${_setToggle('set-notify-overdue', s.notifyOnOverdue, 'Overdue items', 'A daily summary of tasks that are past their deadline.')}
      </div>
      <div class="cs-note">${window.OmentAPI ? 'Emails are sent by the server. Choose which ones in the <a href="#" onclick="setSettingsTab(\'email\');return false">Email</a> section.' : 'Email delivery needs the backend — notifications are in-app only.'}</div>`,
    _setSave());

  if (tab === 'account') {
    const me = STATE.adminUser || {};
    return `
    ${_setCard('account', 'Your profile', 'How you appear to your team.', `
      <div class="cs-profile">
        <div class="avatar" style="width:56px;height:56px;font-size:19px;background:var(--cc-brand,#F2711C)">${esc(me.avatarInitials || 'AD')}</div>
        <div style="min-width:0">
          <div class="cs-profile-name">${esc(me.name || 'Admin')}</div>
          <div class="cs-profile-meta">Super Admin · ${esc(s.companyName || '')}</div>
          <div class="cs-profile-meta">Alerts go to ${esc(s.email || 'the billing email set in Company')}</div>
        </div>
      </div>
      <div class="form-group" style="margin-bottom:0">
        <label class="form-label" for="acc-name">Your name</label>
        <input class="form-input" id="acc-name" maxlength="60" value="${escAttr(me.name || '')}">
        <div class="form-hint">Shown in the sidebar, in chats with employees and in emails. Your sign-in username is set in the backend <code>.env</code> (ADMIN_USERNAME).</div>
      </div>`, _setSave('Save name', 'saveAdminName()'))}
    <form class="cs-card" autocomplete="off" onsubmit="event.preventDefault();saveSettings()">
      <!-- Catches the browser's saved username, so it doesn't land in the top search bar -->
      <input type="text" name="username" autocomplete="username" tabindex="-1" aria-hidden="true"
             style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none" value="admin">
      <div class="cs-card-h">${_setIc('account', 44)}<div><h3>Change password</h3><p>At least 6 characters.</p></div></div>
      <div class="cs-body">
        <div class="form-group"><label class="form-label" for="acc-old">Current password</label>
          <input class="form-input" id="acc-old" name="current-password" type="password" autocomplete="current-password"></div>
        <div class="cs-grid">
          <div class="form-group"><label class="form-label" for="acc-new">New password</label>
            <input class="form-input" id="acc-new" name="new-password" type="password" autocomplete="new-password"></div>
          <div class="form-group"><label class="form-label" for="acc-new2">Repeat new password</label>
            <input class="form-input" id="acc-new2" name="new-password-repeat" type="password" autocomplete="new-password"></div>
        </div>
        <div class="cs-note">${window.OmentAPI ? 'Saved on the server. If you later change ADMIN_PASSWORD in the backend .env, that value takes over on the next restart.' : 'Needs the backend server.'}</div>
      </div>
      <div class="cs-foot"><button type="submit" class="btn btn-primary">Change password</button></div>
    </form>`;
  }

  if (tab === 'email') {
    if (!window.OmentAPI) return _setCard('email', 'Email', 'Email needs the backend server.', '');
    setTimeout(_loadEmailPane, 0);
    return `<div id="email-pane">${_setCard('email', 'Email', 'Loading email settings…', '')}</div>`;
  }

  /* data tab */
  const DB = DataAPI.raw();
  const counts = [
    ['Employees', DB.employees.length], ['Departments', DB.departments.length],
    ['Projects', DB.projects.length], ['Milestones', DB.milestones.length],
    ['Deliverables', DB.deliverables.length], ['Tasks', DB.subtasks.length],
    ['Invoices', DB.invoices.length],
    ['Notices', DB.notices.length], ['Attendance records', DB.attendance.length]
  ];
  return _setCard('data', 'Workspace data', window.OmentAPI ? 'Stored in the MongoDB database on the server.' : 'Stored in this browser.', `
      <div class="cs-counts">
        ${counts.map(([label, n]) => `<div class="cs-count"><span>${label}</span><b>${n}</b></div>`).join('')}
      </div>
      <div class="cs-note">${window.OmentAPI ? 'Export gives you a JSON copy of everything you can see.' : 'Clearing browser data will erase it.'}</div>
      ${window.OmentAPI && DataAPI.clearWork ? `
      <div style="margin-top:16px;border:1.5px solid #FECACA;background:#FEF2F2;border-radius:12px;padding:14px 16px">
        <div style="font-size:14px;font-weight:800;color:#B91C1C;margin-bottom:4px">\u26A0\uFE0F Clear work & pay data</div>
        <div style="font-size:12.5px;color:#7F1D1D;line-height:1.6">Start fresh while keeping your company set up.</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0;font-size:12px;line-height:1.6">
          <div><b style="color:#047857">\u2705 Kept</b><br>Employees & their logins, departments, projects, milestones, invoices & client payments, clients, holidays, notices, messages, calendar, all settings</div>
          <div><b style="color:#B91C1C">\u274C Deleted</b><br>All tasks (deliverables, smaller tasks, self tasks) and their hours, all pay & payouts (task pay, holiday/leave pay, penalties, payments), attendance history, leave requests, notifications</div>
        </div>
        <div style="font-size:12px;color:#7F1D1D;margin-bottom:10px">This cannot be undone \u2014 click <b>Export JSON</b> first to keep a copy.</div>
        <button class="btn btn-sm" style="background:#DC2626;color:#fff" onclick="openClearWork()">Clear work & pay data\u2026</button>
      </div>` : ''}`,
    '<button class="btn btn-secondary" onclick="exportWorkspace()">Export JSON</button>');
}

/* "Clear work & pay data": type CLEAR to confirm */
function openClearWork() {
  const DB = DataAPI.raw();
  const n = (k) => (DB[k] || []).length;
  openModal('Clear work & pay data',
    `<div style="font-size:13px;line-height:1.6;color:var(--t2)">
       This permanently deletes <b>${n('deliverables')} deliverables</b>, <b>${n('subtasks')} smaller tasks</b>,
       <b>${n('walletEntries')} pay entries</b>, <b>${n('attendance')} attendance records</b> and all leave requests and notifications.
       Employees, projects, milestones and invoices stay.<br><br>
       Every employee's balance becomes <b>\u20b90</b> and leave balances start fresh.
     </div>
     <div class="form-group" style="margin-top:14px"><label class="form-label">Type <b>CLEAR</b> to confirm</label>
       <input class="form-input" id="cw-confirm" autocomplete="off" placeholder="CLEAR" oninput="document.getElementById('cw-go').disabled=this.value.trim()!=='CLEAR'"></div>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
     <button class="btn" id="cw-go" style="background:#DC2626;color:#fff" disabled onclick="doClearWork()">Delete permanently</button>`);
}
function doClearWork() {
  const btn = document.getElementById('cw-go');
  if (btn) { btn.disabled = true; btn.textContent = 'Clearing\u2026'; }
  DataAPI.clearWork().then(function () {
    closeModal();
    toast('Work & pay data cleared \u2014 employees, projects and invoices kept', 'success');
    setTimeout(function () { location.reload(); }, 900);
  }).catch(function (err) {
    if (btn) { btn.disabled = false; btn.textContent = 'Delete permanently'; }
    toast(err.message || 'Could not clear', 'error');
  });
}

function saveSettings() {
  const tab = STATE.settingsTab || 'company';
  const patch = {};
  let valid = true;

  const flag = (id, on) => {
    const el = document.getElementById(id);
    const err = document.getElementById(id + '-err');
    if (el) el.classList.toggle('input-error', on);
    if (err) err.classList.toggle('show', on);
    if (on) valid = false;
  };

  if (tab === 'company') {
    const name = document.getElementById('set-company')?.value?.trim();
    flag('set-company', !name);
    const email = document.getElementById('set-email')?.value?.trim() || '';
    flag('set-email', !!email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
    if (!valid) return;
    patch.companyName = name;
    patch.address = document.getElementById('set-address')?.value?.trim() || '';
    patch.email = email;
    patch.phone = document.getElementById('set-phone')?.value?.trim() || '';
  }

  if (tab === 'billing') {
    const gstin = document.getElementById('set-gstin')?.value?.trim() || '';
    flag('set-gstin', !!gstin && gstin.length !== 15);
    const state = document.getElementById('set-state')?.value?.trim() || '';
    flag('set-state', !/^\d{2}$/.test(state));
    const rate = parseFloat(document.getElementById('set-gstrate')?.value);
    flag('set-gstrate', isNaN(rate) || rate < 0 || rate > 28);
    if (!valid) return;
    patch.gstin = gstin;
    patch.stateCode = state;
    patch.gstRate = rate;
    patch.invoicePrefix = document.getElementById('set-prefix')?.value?.trim() || 'INV';
    patch.currency = document.getElementById('set-currency')?.value || 'INR';
  }

  let shiftJob = null, weekOffJob = null;
  if (tab === 'work') {
    const box = document.getElementById('set-weekoff');
    if (box) {
      const picked = Array.from(box.querySelectorAll('input:checked')).map(i => Number(i.value)).sort();
      if (picked.length > 3) { toast('Pick at most 3 weekly off days', 'error'); return; }
      if (JSON.stringify(picked) !== JSON.stringify(_setWeekOff().slice().sort())) weekOffJob = picked;
    }
    const c = _companyShift();
    const ns = shiftRead('set-ss'), ne = shiftRead('set-se');
    if (ns && ne) {
      if (ns === ne) { toast('Office start and end can\u2019t be the same time', 'error'); return; }
      if (ns !== c.start || ne !== c.end)
        shiftJob = { s: ns, e: ne, move: !!document.getElementById('set-shift-move')?.checked };
    }
    const hrs = parseFloat(document.getElementById('set-workday')?.value);
    flag('set-workday', isNaN(hrs) || hrs < 1 || hrs > 16);
    if (!valid) return;
    patch.workdayTargetHours = hrs;
    patch.weekStart = document.getElementById('set-weekstart')?.value || 'monday';
    patch.autoApproveSelfTasks = !!document.getElementById('set-autoapprove')?.checked;
  }

  if (tab === 'notify') {
    patch.notifyOnSubmission = !!document.getElementById('set-notify-submit')?.checked;
    patch.notifyOnOverdue = !!document.getElementById('set-notify-overdue')?.checked;
  }

  if (tab === 'data') { toast('Nothing to save on this tab', 'error'); return; }
  if (tab === 'email') { saveEmailSettings(); return; }
  if (tab === 'account') {
    const o = document.getElementById('acc-old')?.value || '', n = document.getElementById('acc-new')?.value || '', n2 = document.getElementById('acc-new2')?.value || '';
    if (n.length < 6) { toast('New password must be at least 6 characters', 'error'); return; }
    if (n !== n2) { toast('The two new passwords don\u2019t match', 'error'); return; }
    if (!window.OmentAPI) { toast('Needs the backend server', 'error'); return; }
    OmentAPI.changePassword(o, n).then(function () { toast('Password changed \u2713', 'success'); renderSettings(); })
      .catch(function (err) { toast(err.message, 'error'); });
    return;
  }

  let moved = 0;
  DataAPI.updateSettings(patch).then(function () {
    return shiftJob ? DataAPI.setDefaultShift(shiftJob.s, shiftJob.e, shiftJob.move).then(function (r) { moved = (r && r.moved) || 0; }) : null;
  }).then(function () {
    return weekOffJob && typeof HRM !== 'undefined' ? HRM.updatePolicy({ weekOff: weekOffJob }) : null;
  }).then(function () {
    syncState();
    renderSettings();
    toast(shiftJob
      ? 'Saved \u2713 Office timing is now ' + _shift12(shiftJob.s) + ' \u2013 ' + _shift12(shiftJob.e) + (moved ? ' (' + moved + ' employee' + (moved === 1 ? '' : 's') + ' moved)' : '')
      : 'Settings saved \u2713', 'success');
  }).catch(function (err) { syncState(); toast(err.message, 'error'); });
}

/* Weekly off days (Sunday by default) — not working days: no attendance
   expected and leave is not counted on them */
function _setWeekOff() {
  const w = (DataAPI.raw().hrPolicy || {}).weekOff;
  return Array.isArray(w) ? w.map(Number) : [0];
}
function _setWeekOffBlock() {
  const on = _setWeekOff();
  const days = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
  return `
      <div style="border-top:1px solid var(--b1);margin:6px 0 14px;padding-top:14px">
        <div style="font-size:13.5px;font-weight:700;margin-bottom:2px">Weekly off</div>
        <div class="form-hint" style="margin:0 0 10px">The days the office is closed every week. Holidays are added in People \u2192 Holiday calendar.</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap" id="set-weekoff">
          ${days.map(d => `<label style="display:flex;align-items:center;gap:6px;padding:6px 11px;border:1px solid var(--b1);border-radius:99px;font-size:12.5px;cursor:pointer;background:var(--surface)">
            <input type="checkbox" value="${d[0]}" ${on.indexOf(d[0]) >= 0 ? 'checked' : ''}> ${d[1]}</label>`).join('')}
        </div>
      </div>`;
}

/* Default office timing — everyone without their own shift follows it */
function _setShiftBlock() {
  if (typeof shiftPicker !== 'function' || typeof _companyShift !== 'function') return '';
  const c = _companyShift();
  const same = (DataAPI.raw().employees || []).filter(function (e) {
    return e.active !== false && e.shiftStart === c.start && e.shiftEnd === c.end;
  }).length;
  return `
      <div style="border-top:1px solid var(--b1);margin:6px 0 14px;padding-top:14px">
        <div style="font-size:13.5px;font-weight:700;margin-bottom:2px">Default office timing</div>
        <div class="form-hint" style="margin:0 0 10px">Now <b>${_shift12(c.start)} \u2013 ${_shift12(c.end)}</b>. Used for the late-login check and the length of a full working day.</div>
        <div class="cs-grid">
          <div class="form-group"><label class="form-label">Office starts</label>${shiftPicker('set-ss', c.start, '_setShiftLen()')}</div>
          <div class="form-group"><label class="form-label">Office ends</label>${shiftPicker('set-se', c.end, '_setShiftLen()')}</div>
        </div>
        <div class="form-hint" style="margin:-4px 0 10px">Full working day: <b id="set-shift-len">${typeof _shiftLen === 'function' ? _shiftLen(c.start, c.end) : ''}</b></div>
        <label style="display:flex;gap:8px;align-items:flex-start;font-size:12.5px;color:var(--t2);cursor:pointer">
          <input type="checkbox" id="set-shift-move" checked style="margin-top:2px">
          <span>Also move the ${same} employee${same === 1 ? '' : 's'} who are on the current timing (${_shift12(c.start)} \u2013 ${_shift12(c.end)}) to the new one. Employees with a different shift of their own are not changed.</span>
        </label>
      </div>`;
}
function _setShiftLen() {
  const el = document.getElementById('set-shift-len');
  const a = shiftRead('set-ss'), b = shiftRead('set-se');
  if (el && a && b && typeof _shiftLen === 'function') el.textContent = a === b ? '\u2014' : _shiftLen(a, b);
}

function exportWorkspace() {
  const data = JSON.stringify(DataAPI.raw(), null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'corecace-workspace-' + Utils.isoDate(new Date()) + '.json';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast('Workspace exported', 'success');
}

function resetWorkspace(mode) {
  mode = mode || 'demo';
  const text = mode === 'empty'
    ? 'Delete ALL data and start a blank company? Employees, projects, invoices, attendance \u2014 everything goes. Only your admin login stays. This cannot be undone.'
    : 'Delete ALL data and load the demo company? Everything you entered will be lost. This cannot be undone.';
  showConfirm(text, function () {
    DataAPI.reset(mode).then(function () {
      toast(mode === 'empty' ? 'Blank company ready' : 'Workspace reset to demo data', 'success');
      setTimeout(function () { location.reload(); }, 600);
    }).catch(function (err) { toast(err.message, 'error'); });
  });
}

/* ══════════════════════════ EMAIL TAB (server) ══════════════════════════ */
var _emailCache = null, _emailLogFilter = '';

function _loadEmailPane() {
  const el = document.getElementById('email-pane');
  if (!el) return;
  Promise.all([OmentAPI.emailSettings(), OmentAPI.emails({ limit: 25, status: _emailLogFilter })]).then(function (r) {
    _emailCache = r[0];
    el.innerHTML = _emailPaneHtml(r[0], r[1]);
  }).catch(function (err) {
    el.innerHTML = '<div style="color:var(--red);font-size:13px">' + esc(err.message) + '</div>';
  });
}

function _emailPaneHtml(cfg, log) {
  const smtp = cfg.smtp || {};
  const status = smtp.configured
    ? `<div class="cs-status ok"><b>● Connected</b> — ${esc(smtp.host)}:${smtp.port} as ${esc(smtp.user || smtp.from)}</div>`
    : `<div class="cs-status warn"><b>● Not connected</b> — set SMTP_SERVICE (e.g. gmail), SMTP_USER and SMTP_PASS in the server <code>.env</code>. Until then emails are only printed in the server console.</div>`;
  const counts = log.counts || {};
  const badge = st => ({ SENT: 'var(--green)', LOGGED: 'var(--t3)', QUEUED: 'var(--blue)', FAILED: 'var(--red)', SKIPPED: 'var(--t3)' }[st] || 'var(--t3)');
  const cats = Object.keys(cfg.categoryLabels || {});
  return _setCard('email', 'Email sending', 'Which emails go out, and to whom.', `
      ${status}
      <div class="cs-toggles" style="margin-bottom:16px">
        ${_setToggle('em-enabled', cfg.enabled, 'Send emails', 'Master switch for every email.')}
      </div>
      <div class="form-group">
        <label class="form-label" for="em-admin">Admin email address</label>
        <input class="form-input" id="em-admin" type="email" value="${escAttr(cfg.adminEmail || '')}" placeholder="${escAttr(cfg.resolvedAdminEmail || 'owner@yourcompany.com')}">
        <div class="form-hint">Where admin alerts go (reviews, leave requests, daily summary). Empty = ${esc(cfg.resolvedAdminEmail || 'Billing email from the Company section')}.</div>
      </div>
      <div class="cs-sec">Which emails</div>
      <div class="cs-toggles cs-toggles-grid">
        ${cats.map(k => _setToggle('', cfg.categories[k] !== false, esc(k.charAt(0).toUpperCase() + k.slice(1)), esc(cfg.categoryLabels[k]), `data-cat="${k}"`, 'em-cat')).join('')}
      </div>`, _setSave('Save email settings', 'saveEmailSettings()'))
  + _setCard('email', 'Test & send', 'Check that email works, or send waiting emails now.', `
      <div class="cs-inline">
        <input class="form-input" id="em-test-to" type="email" placeholder="${escAttr(cfg.resolvedAdminEmail || 'you@example.com')}">
        <button class="btn btn-secondary" onclick="sendTestEmail()">Send test email</button>
        <button class="btn btn-secondary" onclick="processEmailsNow()">Send queued now</button>
      </div>`, '')
  + _setCard('email', 'Email log (' + log.total + ')', 'The latest emails and what happened to them.', `
      <div class="cs-chips">
        ${['', 'QUEUED', 'SENT', 'FAILED', 'LOGGED', 'SKIPPED'].map(st => `<button class="btn btn-xs ${_emailLogFilter === st ? 'btn-primary' : 'btn-secondary'}" onclick="filterEmailLog('${st}')">${st || 'All'}${st && counts[st] ? ' ' + counts[st] : ''}</button>`).join('')}
      </div>
      <div class="cs-table">
        <table>
          <thead><tr><th>When</th><th>To</th><th>Subject</th><th>Status</th><th></th></tr></thead>
          <tbody>
          ${(log.items || []).map(m => `
            <tr>
              <td style="white-space:nowrap;color:var(--t3)">${esc(new Date(m.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</td>
              <td>${esc(m.to)}</td>
              <td>${esc(m.subject)}${m.error ? `<div style="color:var(--red);font-size:11.5px">${esc(m.error)}</div>` : ''}</td>
              <td><span style="color:${badge(m.status)};font-weight:700">${esc(m.status)}</span>${m.attempts > 1 ? ' <span style="color:var(--t3)">×' + m.attempts + '</span>' : ''}</td>
              <td style="white-space:nowrap;text-align:right">
                <button class="btn btn-xs btn-secondary" onclick="previewEmail('${escAttr(m.id)}')">View</button>
                <button class="btn btn-xs btn-secondary" title="Sends a new copy in the current design" onclick="retryEmail('${escAttr(m.id)}')">Resend</button>
              </td>
            </tr>`).join('') || '<tr><td colspan="5" style="color:var(--t3)">No emails yet.</td></tr>'}
          </tbody>
        </table>
      </div>`, '');
}

function saveEmailSettings() {
  const adminEmail = (document.getElementById('em-admin')?.value || '').trim();
  if (adminEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) { toast('Admin email is not valid', 'error'); return; }
  const categories = {};
  document.querySelectorAll('.em-cat').forEach(cb => { categories[cb.dataset.cat] = cb.checked; });
  OmentAPI.updateEmailSettings({ enabled: !!document.getElementById('em-enabled')?.checked, adminEmail, categories })
    .then(function () { toast('Email settings saved \u2713', 'success'); _loadEmailPane(); })
    .catch(function (err) { toast(err.message, 'error'); });
}

function sendTestEmail() {
  const to = (document.getElementById('em-test-to')?.value || '').trim() || undefined;
  toast('Sending\u2026');
  OmentAPI.testEmail(to).then(function (r) {
    toast(r.transport === 'smtp' ? 'Test email sent to ' + r.to : 'SMTP not set \u2014 printed in the server console', r.transport === 'smtp' ? 'success' : 'error');
  }).catch(function (err) { toast('Could not send: ' + err.message, 'error'); });
}

function processEmailsNow() {
  OmentAPI.processEmails().then(function (r) { toast((r.processed || 0) + ' email(s) processed', 'success'); _loadEmailPane(); })
    .catch(function (err) { toast(err.message, 'error'); });
}

function filterEmailLog(st) { _emailLogFilter = st; _loadEmailPane(); }

function retryEmail(id) {
  OmentAPI.retryEmail(id).then(function () { toast('A new copy is on its way (current design)', 'success'); setTimeout(_loadEmailPane, 800); })
    .catch(function (err) { toast(err.message, 'error'); });
}

function previewEmail(id) {
  OmentAPI.email(id).then(function (m) {
    const frame = '<iframe id="em-prev" style="width:100%;height:60vh;border:1px solid var(--b1);border-radius:8px;background:#fff"></iframe>';
    openModal(esc(m.subject), '<div style="font-size:12.5px;color:var(--t3);margin-bottom:8px">To ' + esc(m.to) + ' \u00b7 ' + esc(m.status) + (m.sentAt ? ' \u00b7 sent ' + esc(new Date(m.sentAt).toLocaleString('en-IN')) : '') + '</div>' + frame,
      '<button class="btn btn-secondary btn-sm" onclick="closeModal()">Close</button>');
    setTimeout(function () {
      const f = document.getElementById('em-prev');
      /* the logo travels inside the real email; here show the site's copy of it */
      const logo = new URL('../brand/corecace-128.png', location.href).href;
      if (f) f.srcdoc = (m.html || '').replace(/cid:corecace-logo/g, logo) || ('<pre style="font-family:inherit;white-space:pre-wrap;padding:16px">' + esc(m.body || '') + '</pre>');
    }, 30);
  }).catch(function (err) { toast(err.message, 'error'); });
}

/* Change the admin's display name (Settings → My account) */
function saveAdminName() {
  const v = (document.getElementById('acc-name')?.value || '').trim();
  if (v.length < 2) { toast('Enter your name', 'error'); return; }
  if (typeof DataAPI.updateAdminProfile !== 'function') { toast('Needs the backend server', 'error'); return; }
  DataAPI.updateAdminProfile({ name: v }).then(function () {
    return DataAPI.init ? DataAPI.init() : null;
  }).then(function () {
    syncState();
    if (typeof renderSettings === 'function') renderSettings();
    if (typeof refreshAdminIdentity === 'function') refreshAdminIdentity();
    toast('Name saved', 'success');
  }).catch(function (e) { toast(e.message, 'error'); });
}
