/* ============================================================
   NOTIFICATIONS PAGE (admin) — every notification in one place,
   newest first, grouped by day (Today / Yesterday / date), with
   filters. Clicking one opens the work it is about (same as the bell
   and the Live Activity Feed) and marks it as read.
   ============================================================ */
var NT_FILTER = 'all';
var NT_LIMIT = 60;
/* whose notifications: 'me' = your own inbox, or an employee id.
   For an employee: 'about' = your notifications about them,
   'inbox' = what they received (and whether they have seen it). */
var NT_WHO = 'me';
var NT_VIEW = 'about';

/* which group a notification belongs to */
function _ntCat(n) {
  var t = String(n.entityType || '').toUpperCase();
  var x = (String(n.title || '') + ' ' + String(n.body || '')).toLowerCase();
  if (t === 'CONVERSATION' || /new message/.test(x)) return 'messages';
  if (t === 'LEAVE' || t === 'REGULARISATION' || /leave|attendance|regularis|logged in|log-out|log out/.test(x)) return 'people';
  if (t === 'WALLET' || t === 'DISPUTE' || t === 'INVOICE' || t === 'PENALTY' || t === 'PENALTY_APPEAL' ||
      /payout|payment|invoice|wallet|dispute|penalt|paid|credited/.test(x)) return 'money';
  if (t === 'DELIVERABLE' || t === 'SUBTASK' || t === 'MILESTONE' || t === 'PROJECT' ||
      /task|deliverable|milestone|review|approval|estimate|timer|project/.test(x)) return 'work';
  return 'other';
}
var NT_CATS = [
  ['all', 'All'], ['unread', 'Unread'], ['read', 'Read'], ['work', 'Tasks & approvals'],
  ['people', 'Leave & attendance'], ['money', 'Money'], ['messages', 'Messages'], ['other', 'Other']
];

function _ntList() {
  var DB = DataAPI.raw() || {};
  var adminId = (DB.adminUser || {}).id;
  return (DB.notifications || [])
    .filter(function (n) { return Number(n.recipientId) === Number(adminId); })
    .slice()
    .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
}

/* the employees a notification is about: their name in it, else the work it points at */
function _ntEmpIds(n, DB) {
  DB = DB || DataAPI.raw() || {};
  var emps = DB.employees || [], out = [];
  var x = (String(n.title || '') + ' ' + String(n.body || '')).toLowerCase();
  emps.forEach(function (e) {
    var nm = String(e.name || '').toLowerCase().trim();
    if (nm && x.indexOf(nm) >= 0) out.push(Number(e.id));
  });
  if (out.length) return out;
  var t = String(n.entityType || '').toUpperCase(), id = n.entityId;
  var find = function (list) { return (list || []).find(function (r) { return String(r.id) === String(id); }); };
  if (t === 'DELIVERABLE') {
    var d = find(DB.deliverables);
    if (d) return d.submittedBy != null ? [Number(d.submittedBy)] : (d.assigneeIds || []).map(Number);
  } else if (t === 'SUBTASK') {
    var st = find(DB.subtasks);
    if (st && st.assigneeId != null) return [Number(st.assigneeId)];
  } else if (t === 'CONVERSATION') {
    var c = find(DB.conversations), adm = Number((DB.adminUser || {}).id);
    if (c && c.withId != null && Number(c.withId) !== adm) return [Number(c.withId)];
  } else if (t === 'EMPLOYEE' && id != null) return [Number(id)];
  return out;
}
/* notifications an employee received */
function _ntInboxOf(empId) {
  var DB = DataAPI.raw() || {};
  return (DB.notifications || [])
    .filter(function (n) { return Number(n.recipientId) === Number(empId); })
    .slice()
    .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
}
function ntSetWho(v) {
  NT_WHO = v === 'me' ? 'me' : Number(v);
  NT_LIMIT = 60;
  renderNotificationsPage();
}
function ntOpenEmp(i) {
  var n = (window._ntShown || [])[i];
  if (n && typeof openEntity === 'function') openEntity(n.entityType, n.entityId);
}

function _ntDayLabel(iso) {
  if (!iso) return 'Earlier';
  var d = new Date(iso), t = new Date(), y = new Date();
  y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
}

/* the red count on the sidebar menu */
function updateNotifNavBadge() {
  var b = document.getElementById('notif-nav-badge');
  if (!b) return;
  var n = _ntList().filter(function (x) { return !x.read; }).length;
  b.textContent = n > 99 ? '99+' : String(n);
  b.style.display = n ? '' : 'none';
}

function renderNotificationsPage() {
  var el = document.getElementById('view-notifications');
  if (!el) return;
  var DBr = DataAPI.raw() || {};
  var emps = (DBr.employees || []).filter(function (e) { return e.active !== false; })
    .slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  if (NT_WHO !== 'me' && !emps.some(function (e) { return Number(e.id) === NT_WHO; })) NT_WHO = 'me';
  var who = NT_WHO === 'me' ? null : emps.find(function (e) { return Number(e.id) === NT_WHO; });
  var inboxMode = !!(who && NT_VIEW === 'inbox');
  var mine = _ntList();
  var all = !who ? mine : inboxMode ? _ntInboxOf(who.id)
    : mine.filter(function (n) { return _ntEmpIds(n, DBr).indexOf(Number(who.id)) >= 0; });
  var unread = all.filter(function (n) { return !n.read; }).length;
  var myUnread = mine.filter(function (n) { return !n.read; }).length;
  var counts = {};
  all.forEach(function (n) { var c = _ntCat(n); counts[c] = (counts[c] || 0) + 1; });
  counts.all = all.length;
  counts.unread = unread;
  counts.read = all.length - unread;
  var rows = NT_FILTER === 'all' ? all : NT_FILTER === 'unread'
    ? all.filter(function (n) { return !n.read; })
    : NT_FILTER === 'read' ? all.filter(function (n) { return !!n.read; })
    : all.filter(function (n) { return _ntCat(n) === NT_FILTER; });
  var shown = rows.slice(0, NT_LIMIT);
  window._ntShown = shown;

  var chips = NT_CATS.map(function (c) {
    var on = NT_FILTER === c[0];
    var k = counts[c[0]] || 0;
    return '<button type="button" onclick="NT_FILTER=\'' + c[0] + '\';NT_LIMIT=60;renderNotificationsPage()" ' +
      'style="padding:7px 13px;border-radius:99px;border:1px solid ' + (on ? '#F2711C' : 'var(--b1)') + ';background:' + (on ? '#FFF1E7' : 'var(--surface)') +
      ';color:' + (on ? '#C2410C' : 'var(--t2)') + ';font:inherit;font-size:12.5px;font-weight:' + (on ? 700 : 500) + ';cursor:pointer;white-space:nowrap">' +
      esc(c[1]) + (k ? ' <span style="opacity:.7">' + k + '</span>' : '') + '</button>';
  }).join('');

  var html = '', lastDay = null;
  shown.forEach(function (n) {
    var day = _ntDayLabel(n.createdAt);
    if (day !== lastDay) {
      html += '<div style="font-size:11.5px;font-weight:800;color:var(--t3);text-transform:uppercase;letter-spacing:.08em;margin:' + (lastDay ? '18px' : '4px') + ' 4px 8px">' + esc(day) + '</div>';
      lastDay = day;
    }
    var ic = _notifIcon(n.entityType, n.title);
    var time = n.createdAt ? new Date(n.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';
    var click = inboxMode ? 'ntOpenEmp(' + shown.indexOf(n) + ')' : 'openNotification(\'' + escAttr(String(n.id)) + '\')';
    var stateTag = n.read
      ? '<span style="font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:99px;background:var(--s2,#F1F5F9);color:var(--t3)">' + (inboxMode ? '✓ Seen' : 'Read') + '</span>'
      : '<span style="font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:99px;background:#F2711C;color:#fff">' + (inboxMode ? 'Not seen yet' : 'Unread') + '</span>';
    html +=
      '<div class="nt-row" onclick="' + click + '" ' +
        'style="display:flex;gap:12px;align-items:flex-start;padding:13px 14px;border:1px solid ' + (n.read ? 'var(--b1)' : 'rgba(242,113,28,.35)') + ';border-left:4px solid ' + (n.read ? 'var(--b1)' : '#F2711C') +
        ';border-radius:12px;margin-bottom:8px;cursor:pointer;background:' + (n.read ? 'var(--surface)' : '#FFFAF5') + ';transition:background .12s,box-shadow .12s" ' +
        'onmouseover="this.style.boxShadow=\'0 4px 14px rgba(15,39,68,.08)\'" onmouseout="this.style.boxShadow=\'none\'">' +
        '<div style="width:38px;height:38px;border-radius:11px;background:' + ic[1] + ';display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:17px">' + ic[0] + '</div>' +
        '<div style="flex:1;min-width:0">' +
          '<div style="display:flex;gap:8px;align-items:center;justify-content:space-between">' +
            '<div style="font-size:13.5px;font-weight:' + (n.read ? 600 : 800) + ';color:' + (n.read ? 'var(--t2)' : 'var(--t1)') + ';display:flex;gap:8px;align-items:center;flex-wrap:wrap">' + esc(n.title || '') + stateTag + '</div>' +
            '<div style="font-size:11.5px;color:var(--t3);white-space:nowrap;flex-shrink:0">' + esc(time) + ' · ' + esc(_notifAgo(n.createdAt)) + '</div>' +
          '</div>' +
          (n.body ? '<div style="font-size:12.5px;color:var(--t2);margin-top:3px;line-height:1.45;word-break:break-word">' + esc(n.body) + '</div>' : '') +
        '</div>' +
        (n.read ? '' : '<span title="Unread" style="width:9px;height:9px;border-radius:50%;background:#F2711C;flex-shrink:0;margin-top:6px"></span>') +
      '</div>';
  });
  if (!shown.length)
    html = '<div class="empty-state" style="padding:40px 12px"><div class="empty-icon">🔔</div><div class="empty-title">' +
      (NT_FILTER === 'unread' ? (inboxMode ? 'They have seen everything' : 'You’re all caught up') : 'No notifications here') + '</div></div>';
  if (rows.length > shown.length)
    html += '<div style="text-align:center;margin-top:10px"><button class="btn btn-secondary btn-sm" onclick="NT_LIMIT+=60;renderNotificationsPage()">Show older (' + (rows.length - shown.length) + ' more)</button></div>';

  /* whose: your own, or one employee */
  var whoSel =
    '<select class="form-select" style="width:auto;min-width:220px;height:36px;font-weight:600" aria-label="Whose notifications" onchange="ntSetWho(this.value)">' +
      '<option value="me"' + (!who ? ' selected' : '') + '>🔔 My notifications' + (myUnread ? ' (' + myUnread + ' unread)' : '') + '</option>' +
      '<optgroup label="One employee">' +
      emps.map(function (e) {
        var u = mine.filter(function (n) { return !n.read && _ntEmpIds(n, DBr).indexOf(Number(e.id)) >= 0; }).length;
        return '<option value="' + e.id + '"' + (who && Number(who.id) === Number(e.id) ? ' selected' : '') + '>' + esc(e.name) + (u ? ' (' + u + ' unread)' : '') + '</option>';
      }).join('') + '</optgroup></select>';
  var seg = function (k, l) {
    var on = NT_VIEW === k;
    return '<button type="button" onclick="NT_VIEW=\'' + k + '\';NT_LIMIT=60;renderNotificationsPage()" style="padding:7px 12px;border:0;border-radius:8px;font:inherit;font-size:12.5px;font-weight:' + (on ? 700 : 500) + ';cursor:pointer;background:' + (on ? 'var(--surface)' : 'transparent') + ';color:' + (on ? 'var(--t1)' : 'var(--t3)') + ';box-shadow:' + (on ? '0 1px 3px rgba(15,23,42,.12)' : 'none') + '">' + l + '</button>';
  };
  var whoBar =
    '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px">' + whoSel +
      (who ? '<div style="display:inline-flex;gap:2px;padding:3px;border-radius:10px;background:var(--s2,#F1F5F9)">' +
        seg('about', 'About ' + esc(String(who.name).split(' ')[0])) + seg('inbox', esc(String(who.name).split(' ')[0]) + '’s inbox') + '</div>' : '') +
      (who ? '<button type="button" class="btn btn-secondary btn-sm" onclick="ntSetWho(\'me\')">✕ Back to mine</button>' : '') +
    '</div>' +
    (who ? '<div style="font-size:12px;color:var(--t3);margin:-4px 0 12px">' + (inboxMode
      ? 'What ' + esc(who.name) + ' received. “Not seen yet” = they have not opened it. Opening it here does not mark it as seen.'
      : 'Your notifications about ' + esc(who.name) + '.') + '</div>' : '');

  el.innerHTML =
    '<div class="section-header" style="margin-bottom:12px"><div>' +
      '<div class="section-title">Notifications</div>' +
      '<div class="section-sub">Everything that needs you, newest first · click one to open it</div></div>' +
      (myUnread && !inboxMode ? '<button class="btn btn-secondary btn-sm" onclick="ntMarkAllRead()">✓ Mark all as read (' + myUnread + ')</button>' : '') +
    '</div>' + whoBar +
    '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">' + chips + '</div>' +
    '<div class="card card-pad" style="padding:14px">' + html + '</div>';
}

function ntMarkAllRead() {
  var DB = DataAPI.raw() || {};
  DataAPI.markAllNotificationsRead((DB.adminUser || {}).id).then(function () {
    syncState();
    renderNotifications();
    toast('All notifications marked as read', 'success');
  }).catch(function (e) { toast(e.message || 'Could not update', 'error'); });
}

/* keep the page and the menu count up to date whenever the bell refreshes */
(function () {
  if (typeof renderNotifications !== 'function') return;
  var _r = renderNotifications;
  window.renderNotifications = function () {
    var out = _r.apply(this, arguments);
    try {
      updateNotifNavBadge();
      if (STATE.currentModule === 'notifications') renderNotificationsPage();
    } catch (e) {}
    return out;
  };
})();
