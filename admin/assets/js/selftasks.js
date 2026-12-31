/* ============================================================
   SELF TASKS — tasks an employee created for themself
   ------------------------------------------------------------
   They wait for the admin, who can:
     • Reject (with a reason) — the employee can change it and send again
     • Approve into a milestone + deliverable (existing or new ones made
       right here) — it becomes a task inside that deliverable
     • Approve only — no milestone; it stays in the project's
       "Unassigned Tasks" list and is paid by the employee's hourly rate
   If the admin changes the title, time, deadline, priority or description,
   the task goes back to the employee first: they accept (then it is approved
   and placed) or appeal with a reason. On an appeal the admin accepts it,
   keeps their own values (with a note), edits again, or rejects the task.
   ============================================================ */

/* waiting for approval / not approved — optionally for one project */
function selfWaitingTasks(pid) {
  return STATE.tasks.filter(
    (t) =>
      t.origin === "SELF" &&
      /^(PENDING|REJECTED|CHANGED|APPEAL)$/.test(t.selfApproval || "") &&
      (pid === undefined || t.projectId === pid),
  );
}
/* approved without a milestone (paid by the hourly rate) */
function selfStandaloneTasks(pid) {
  return STATE.tasks.filter(
    (t) =>
      t.origin === "SELF" &&
      t.selfStandalone &&
      t.selfApproval === "APPROVED" &&
      (pid === undefined || t.projectId === pid),
  );
}

function _stEmp(t) {
  return STATE.employees.find((e) => e.id === t.assignee) || null;
}
function _stProj(t) {
  return t.projectId != null
    ? STATE.projects.find((p) => p.id === t.projectId)
    : null;
}
function _stRaw(id) {
  return (DataAPI.raw().deliverables || []).find((x) => x.id === id) || {};
}
function _stRate(t) {
  const r =
    (DataAPI.raw().employees || []).find((x) => x.id === t.assignee) || {};
  return r.costPerHourPaise || 0;
}
const _stR = (p) => Utils.fmtRupee(p || 0).replace(".00", "");
const _stH = (s) => (s ? Schema.TIME.fmtShort(s) : "0m");

/* what changed: "1h → 45m" lines */
const _stPri = (v) =>
  ({ LOW: "Low", MEDIUM: "Medium", HIGH: "High" })[
    String(v || "").toUpperCase()
  ] ||
  v ||
  "Medium";
const _stDay = (iso) => (iso ? fmtDate(Utils.isoDate(iso)) : "No deadline");
function _stChangeRows(ch) {
  ch = ch || {};
  const row = (label, from, to) =>
    `<div style="display:flex;gap:8px;font-size:12px;padding:3px 0;flex-wrap:wrap"><span style="min-width:78px;color:var(--t3)">${label}</span><span style="text-decoration:line-through;color:var(--t3)">${esc(from)}</span><span>→</span><b style="color:var(--t1)">${esc(to)}</b></div>`;
  const out = [];
  if (ch.title) out.push(row("Title", ch.title.from, ch.title.to));
  if (ch.estimateSecs)
    out.push(row("Time", _stH(ch.estimateSecs.from), _stH(ch.estimateSecs.to)));
  if (ch.dueAt)
    out.push(row("Deadline", _stDay(ch.dueAt.from), _stDay(ch.dueAt.to)));
  if (ch.priority)
    out.push(row("Priority", _stPri(ch.priority.from), _stPri(ch.priority.to)));
  if (ch.description)
    out.push(
      row(
        "Description",
        (ch.description.from || "—").slice(0, 60),
        (ch.description.to || "—").slice(0, 60),
      ),
    );
  return out.join("");
}
function _stAskRows(t) {
  const a = (t.selfAppeal || {}).ask || {},
    o = (t.selfOffer || {}).opts || {};
  const ch = {};
  if (a.estimateSecs)
    ch.estimateSecs = { from: o.estimateSecs, to: a.estimateSecs };
  if (a.dueAt) ch.dueAt = { from: o.dueAt, to: a.dueAt };
  return _stChangeRows(ch).replace(
    /min-width:78px;color:var\(--t3\)">(Time|Deadline)/g,
    'min-width:78px;color:var(--t3)">$1 (yours → asked)',
  );
}

/* card for a task waiting for approval (or not approved, or being agreed) */
function _selfTaskCard(t, inProject, bare) {
  const e = _stEmp(t),
    p = _stProj(t);
  const st = t.selfApproval;
  const first = e ? esc(e.name.split(" ")[0]) : "the employee";
  const o = (t.selfOffer || {}).opts || null;
  /* while being agreed, show the admin's version */
  const title = o && o.title ? o.title : t.title;
  const est = o && o.estimateSecs ? _stH(o.estimateSecs) : t.estLabel;
  const due = o && o.dueAt ? Utils.isoDate(o.dueAt) : t.deadline;
  const meta = [
    e ? esc(e.name) : "Employee",
    _stRaw(t.id).selfDone ? "✅ Already completed" : "",
    est && est !== "—" ? "⏱ " + esc(est) : "",
    due ? "Due " + esc(fmtDate(due)) : "",
    !inProject ? (p ? esc(p.name) : "No project") : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const color =
    {
      PENDING: "var(--amber)",
      CHANGED: "var(--blue)",
      APPEAL: "#7C3AED",
      REJECTED: "var(--red)",
    }[st] || "var(--b2)";
  let body = "";
  if (st === "REJECTED")
    body = `<div style="font-size:12px;color:var(--red);margin-top:6px">Not approved: ${esc(t.rejectionReason || "")} — waiting for the employee to change it</div>`;
  if (st === "CHANGED")
    body = `<div style="margin-top:8px;padding:8px 10px;background:var(--blue-light);border-radius:var(--r8)">
      <div style="font-size:12px;font-weight:650;color:var(--blue);margin-bottom:3px">✏️ You changed it — waiting for ${first} to accept or appeal</div>
      ${_stChangeRows((t.selfOffer || {}).changes)}
      ${t.selfOffer && t.selfOffer.place ? `<div style="font-size:11.5px;color:var(--t3);margin-top:4px">Goes to: ${esc(t.selfOffer.place)}</div>` : ""}
      ${t.selfAppealNote ? `<div style="font-size:11.5px;color:var(--t2);margin-top:4px">Your answer to the appeal: “${esc(t.selfAppealNote)}”</div>` : ""}
    </div>`;
  if (st === "APPEAL")
    body = `<div style="margin-top:8px;padding:8px 10px;background:#F5F3FF;border-radius:var(--r8)">
      <div style="font-size:12px;font-weight:650;color:#6D28D9;margin-bottom:3px">🙋 ${first} appealed your changes</div>
      ${_stAskRows(t)}
      <div style="font-size:12.5px;color:var(--t2);margin-top:5px;line-height:1.5">Reason: “${esc((t.selfAppeal || {}).reason || "")}”</div>
    </div>`;
  const btns = bare
    ? ""
    : st === "PENDING"
      ? `<button class="btn btn-secondary btn-sm" style="color:var(--red)" onclick="event.stopPropagation();openSelfReject(${t.id})">Reject</button>
        <button class="btn btn-primary btn-sm" onclick="event.stopPropagation();openSelfApprove(${t.id})">Approve / Edit</button>`
      : st === "CHANGED"
        ? `<button class="btn btn-secondary btn-sm" style="color:var(--red)" onclick="event.stopPropagation();openSelfReject(${t.id})">Reject</button>
        <button class="btn btn-secondary btn-sm" onclick="event.stopPropagation();openSelfApprove(${t.id})">Edit again</button>`
        : st === "APPEAL"
          ? `<button class="btn btn-secondary btn-sm" style="color:var(--red)" onclick="event.stopPropagation();openSelfReject(${t.id})">Reject task</button>
        <button class="btn btn-secondary btn-sm" onclick="event.stopPropagation();openSelfApprove(${t.id})">Edit</button>
        <button class="btn btn-secondary btn-sm" onclick="event.stopPropagation();openSelfKeep(${t.id})">Keep mine</button>
        <button class="btn btn-primary btn-sm" onclick="event.stopPropagation();doSelfAcceptAppeal(${t.id})">Accept appeal</button>`
          : "";
  return `<div class="card" style="padding:14px 16px;margin-bottom:10px;border-left:3px solid ${color}">
    <div style="display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap">
      ${e ? `<div class="avatar" style="background:${e.color};width:32px;height:32px;font-size:11px;flex-shrink:0">${e.avatar}</div>` : ""}
      <div style="flex:1;min-width:200px">
        <div style="font-size:14px;font-weight:650;color:var(--t1)">${esc(title)}</div>
        <div style="font-size:12px;color:var(--t3);margin-top:2px">${meta}</div>
        ${t.desc && st !== "APPEAL" ? `<div style="font-size:12.5px;color:var(--t2);margin-top:6px;line-height:1.5">${esc(t.desc)}</div>` : ""}
        ${body}
      </div>
      ${btns ? `<div style="display:flex;gap:8px;align-items:center;flex-shrink:0;flex-wrap:wrap">${btns}</div>` : ""}
    </div>
  </div>`;
}

/* card for an approved-only task: status, time, hourly pay */
function _selfStandaloneCard(t, inProject) {
  const e = _stEmp(t),
    p = _stProj(t),
    raw = _stRaw(t.id);
  /* a timer running right now counts too (saved time is only written when it stops) */
  const live = (DataAPI.raw().timeEntries || []).find(
    (x) =>
      !x.endedAt &&
      Number(x.deliverableId) === Number(t.id) &&
      x.subtaskId == null,
  );
  const liveSecs =
    live && live.startedAt
      ? Math.max(
          0,
          Math.floor((Date.now() - Date.parse(live.startedAt)) / 1000),
        )
      : 0;
  const secs = (raw.loggedSecs || 0) + liveSecs,
    rate = _stRate(t);
  const paid = raw.hourlyPaid;
  const st =
    t.status === "Done"
      ? ["#ECFDF5", "var(--green)", "✓ Done"]
      : t.status === "In Review"
        ? ["#EFF6FF", "var(--blue)", "Finished — review it"]
        : live
          ? ["#DBEAFE", "#1D4ED8", "▶ Running now"]
          : t.rejectionReason && raw.status === "REJECTED"
            ? ["#FEF2F2", "var(--red)", "Sent back"]
            : secs > 0 || raw.status === "IN_PROGRESS"
              ? [
                  "#FFFBEB",
                  "var(--amber)",
                  secs > 0 ? "In progress" : "Started",
                ]
              : ["var(--s2)", "var(--t3)", "Not started"];
  const pay = paid
    ? "Paid " + _stR(paid.amountPaise)
    : rate
      ? "Earns " +
        _stR(Math.round((secs / 3600) * rate)) +
        " so far (" +
        _stR(rate) +
        "/hr)"
      : "No hourly rate set for this employee";
  return `<div class="card dash-click" style="padding:12px 16px;margin-bottom:10px;cursor:pointer" onclick="openDeliverableDetail(${t.projectId == null ? "null" : t.projectId},${t.id})">
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      ${e ? `<div class="avatar" style="background:${e.color};width:30px;height:30px;font-size:11px;flex-shrink:0">${e.avatar}</div>` : ""}
      <div style="flex:1;min-width:200px">
        <div style="font-size:13.5px;font-weight:650">${esc(t.title)}</div>
        <div style="font-size:12px;color:var(--t3);margin-top:2px">${[e ? esc(e.name) : "", "⏱ " + _stH(secs) + " of " + esc(t.estLabel || "—"), !inProject ? (p ? esc(p.name) : "No project") : "", pay].filter(Boolean).join(" · ")}</div>
      </div>
      <span style="font-size:10.5px;padding:2px 8px;border-radius:99px;background:${st[0]};color:${st[1]};font-weight:600">${st[2]}</span>
      ${t.status === "In Review" ? `<button class="btn btn-xs" style="background:var(--green);color:#fff" onclick="event.stopPropagation();openDeliverableDetail(${t.projectId == null ? "null" : t.projectId},${t.id})">Review</button>` : ""}
    </div>
  </div>`;
}

/* project page → "Unassigned Tasks" tab */
var _stEmployeeFilter = "";
function setSelfTaskEmployeeFilter(pid, value) {
  _stEmployeeFilter = String(value || "");
  renderUnapprovedTab(pid);
}

function renderUnapprovedTab(pid) {
  const pane = document.getElementById("pd-unapproved");
  const allWaiting = selfWaitingTasks(pid);
  const employeeIds = Array.from(
    new Set(allWaiting.map((t) => Number(t.assignee)).filter(Number.isFinite)),
  );
  if (_stEmployeeFilter && !employeeIds.includes(Number(_stEmployeeFilter)))
    _stEmployeeFilter = "";
  const waiting = allWaiting.filter(
    (t) => !_stEmployeeFilter || String(t.assignee) === _stEmployeeFilter,
  );
  const approved = selfStandaloneTasks(pid);
  const btn = document.getElementById("pd-unapproved-btn");
  const n = waiting.filter(
    (t) => t.selfApproval === "PENDING" || t.selfApproval === "APPEAL",
  ).length;
  if (btn)
    btn.innerHTML =
      "Unassigned Tasks" +
      (n
        ? ` <span style="font-size:10px;padding:1px 6px;border-radius:99px;background:var(--amber);color:#fff;font-weight:700">${n}</span>`
        : "");
  if (!pane) return;
  const head = (txt, sub) =>
    `<div style="font-size:13px;font-weight:700;margin:4px 0 2px">${txt}</div><div style="font-size:12px;color:var(--t3);margin-bottom:10px">${sub}</div>`;
  const employeeFilter =
    '<div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:0 0 12px">' +
    '<label for="st-employee-filter" style="font-size:12px;font-weight:650;color:var(--t2)">Submitted by</label>' +
    '<select id="st-employee-filter" class="form-select" style="max-width:260px" onchange="setSelfTaskEmployeeFilter(' +
    (pid == null ? "null" : Number(pid)) +
    ',this.value)">' +
    '<option value="">All employees</option>' +
    employeeIds
      .map((id) => {
        const emp = STATE.employees.find((e) => Number(e.id) === id);
        return (
          '<option value="' +
          id +
          '" ' +
          (_stEmployeeFilter === String(id) ? "selected" : "") +
          ">" +
          esc(emp ? emp.name : "Employee #" + id) +
          "</option>"
        );
      })
      .join("") +
    "</select></div>";
  pane.innerHTML =
    head(
      "⏳ Waiting for your approval (" + waiting.length + ")",
      "Tasks your team created for themselves. Approve one into a milestone and deliverable, or just approve it (paid by the hourly rate). If you change its time or details, the employee accepts or appeals first.",
    ) +
    employeeFilter +
    (waiting.length
      ? waiting.map((t) => _selfTaskCard(t, true)).join("")
      : '<div style="font-size:12.5px;color:var(--t3);padding:12px 14px;background:var(--s2);border-radius:var(--r8);margin-bottom:16px">Nothing waiting.</div>') +
    '<div style="height:10px"></div>' +
    head(
      "✅ Approved — not in a milestone (" + approved.length + ")",
      "Paid by the employee’s hourly rate for the time logged, when you approve the finished work.",
    ) +
    (approved.length
      ? approved.map((t) => _selfStandaloneCard(t, true)).join("")
      : '<div style="font-size:12.5px;color:var(--t3);padding:12px 14px;background:var(--s2);border-radius:var(--r8)">None.</div>');
}

/* notification / dashboard: a simple review window */
function openSelfReview(taskId) {
  const t = STATE.tasks.find((x) => x.id === taskId);
  if (!t) return;
  const st = t.selfApproval;
  const titles = {
    PENDING: "Self task — waiting for approval",
    CHANGED: "Self task — waiting for the employee",
    APPEAL: "Self task — appeal",
    REJECTED: "Self task — not approved",
  };
  const close = `<button class="btn btn-secondary" onclick="closeModal()">Close</button><div style="flex:1"></div>`;
  const foot =
    st === "PENDING"
      ? close +
        `<button class="btn btn-secondary" style="color:var(--red)" onclick="openSelfReject(${t.id})">Reject</button>
         <button class="btn btn-primary" onclick="openSelfApprove(${t.id})">Approve / Edit</button>`
      : st === "CHANGED"
        ? close +
          `<button class="btn btn-secondary" style="color:var(--red)" onclick="openSelfReject(${t.id})">Reject</button>
         <button class="btn btn-secondary" onclick="openSelfApprove(${t.id})">Edit again</button>`
        : st === "APPEAL"
          ? close +
            `<button class="btn btn-secondary" style="color:var(--red)" onclick="openSelfReject(${t.id})">Reject task</button>
         <button class="btn btn-secondary" onclick="openSelfApprove(${t.id})">Edit</button>
         <button class="btn btn-secondary" onclick="openSelfKeep(${t.id})">Keep mine</button>
         <button class="btn btn-primary" onclick="doSelfAcceptAppeal(${t.id})">Accept appeal</button>`
          : `<button class="btn btn-secondary" onclick="closeModal()">Close</button>`;
  openModal(titles[st] || "Self task", _selfTaskCard(t, false, true), foot);
}

/* appeal: give the employee the time / deadline they asked for */
function doSelfAcceptAppeal(taskId) {
  DataAPI.acceptSelfAppeal(taskId)
    .then(function () {
      syncState();
      closeModal();
      toast(
        "Appeal accepted ✓ — the task is approved and the employee can start",
        "success",
      );
      _selfRefresh();
    })
    .catch(function (err) {
      toast(err.message, "error");
    });
}
/* appeal: keep your own values; the employee accepts them (or appeals again) */
function openSelfKeep(taskId) {
  const t = STATE.tasks.find((x) => x.id === taskId);
  if (!t) return;
  openModal(
    "Keep your time",
    `
    <div style="font-size:13px;margin-bottom:6px"><b>${esc((t.selfOffer && t.selfOffer.opts.title) || t.title)}</b></div>
    <div style="font-size:12.5px;color:var(--t3);margin-bottom:12px">Your changes stay. The employee has to accept them to start (or appeal again).</div>
    <div class="form-group"><label class="form-label">Note to the employee *</label>
      <textarea class="form-textarea" id="sa-keep-note" rows="3" placeholder="e.g. 45 minutes is enough — it is a small change"></textarea></div>
  `,
    `<button class="btn btn-secondary" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="doSelfKeep(${taskId})">Send</button>`,
  );
}
function doSelfKeep(taskId) {
  const note = (document.getElementById("sa-keep-note")?.value || "").trim();
  if (!note) {
    toast("Write a note", "error");
    return;
  }
  DataAPI.rejectSelfAppeal(taskId, note)
    .then(function () {
      syncState();
      closeModal();
      toast("Sent — the employee accepts your time to start", "success");
      _selfRefresh();
    })
    .catch(function (err) {
      toast(err.message, "error");
    });
}

/* approve: (A) into milestone + deliverable  or  (B) approve only */
function openSelfApprove(taskId) {
  const t = STATE.tasks.find((x) => x.id === taskId);
  if (!t) return;
  const e = _stEmp(t),
    raw = _stRaw(taskId),
    rate = _stRate(t);
  /* being agreed: start from the admin's last version (plus the employee's appeal, shown on top) */
  const o = (raw.selfOffer && raw.selfOffer.opts) || null;
  const pv = (k, alt) => (o && o[k] != null && o[k] !== "" ? o[k] : alt);
  const selPid = o
    ? o.projectId != null
      ? Number(o.projectId)
      : null
    : t.projectId;
  const curTitle = pv("title", raw.title || t.title),
    curSecs = pv("estimateSecs", raw.estimateSecs || 0);
  const curDue = pv("dueAt", raw.dueAt)
    ? Utils.isoDate(pv("dueAt", raw.dueAt))
    : "";
  const curPri = String(pv("priority", raw.priority || "MEDIUM")).toUpperCase(),
    curDesc = pv("description", raw.description || "");
  window._saPre = {
    mode: o ? o.mode : "PLACE",
    milestoneId: o ? o.milestoneId : null,
    deliverableId: o ? o.deliverableId : null,
    newMilestone: o ? o.newMilestone : null,
    newDeliverable: o ? o.newDeliverable : null,
    due: curDue,
  };
  /* every project (completed ones too, at the end) + "create a new project" */
  const projOpts =
    STATE.projects
      .slice()
      .sort((a, b) => (a.status === "Completed") - (b.status === "Completed"))
      .map(
        (p) =>
          `<option value="${p.id}" ${p.id === selPid ? "selected" : ""}>${esc(p.name)}${p.status === "Completed" ? " (completed)" : p.status === "Planning" ? " (planning)" : ""}</option>`,
      )
      .join("") + '<option value="__new">＋ Create a new project…</option>';
  const appealBox =
    t.selfApproval === "APPEAL" && raw.selfAppeal
      ? `<div style="padding:9px 12px;background:#F5F3FF;border-radius:var(--r8);margin-bottom:12px">
        <div style="font-size:12px;font-weight:650;color:#6D28D9">🙋 ${e ? esc(e.name.split(" ")[0]) : "The employee"} asked for</div>${_stAskRows(t)}
        <div style="font-size:12px;color:var(--t2);margin-top:4px">“${esc(raw.selfAppeal.reason || "")}”</div></div>`
      : "";
  const isPlace = !o || o.mode !== "APPROVE_ONLY";
  const modeOpt = (
    v,
    on,
    title,
    sub,
  ) => `<label class="sa-mode" style="flex:1;min-width:200px;display:flex;gap:9px;align-items:flex-start;padding:10px 12px;border:1.5px solid ${on ? "var(--blue)" : "var(--b1)"};border-radius:var(--r8);cursor:pointer;background:${on ? "var(--blue-light)" : "var(--surface)"}">
      <input type="radio" name="sa-mode" value="${v}" ${on ? "checked" : ""} onchange="_saMode()" style="margin-top:2px;accent-color:var(--blue)">
      <span><span style="font-size:13px;font-weight:650">${title}</span><span style="display:block;font-size:11.5px;color:var(--t3);margin-top:2px">${sub}</span></span></label>`;
  openModal(
    "Approve self task",
    `
    <div style="padding:10px 12px;background:var(--s2);border-radius:var(--r8);margin-bottom:12px;font-size:12.5px;color:var(--t2)">
      <b>${esc(t.title)}</b>${e ? " · by " + esc(e.name) : ""}${t.desc ? '<br><span style="color:var(--t3)">' + esc(t.desc) + "</span>" : ""}
    </div>
    ${raw.selfDone ? `<div style="padding:9px 12px;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:var(--r8);margin-bottom:12px;font-size:12.5px;color:#065F46"><b>✅ Already completed</b> — ${e ? esc(e.name.split(" ")[0]) : "The employee"} did this work (${_stH(raw.estimateSecs)}${raw.selfDoneOn ? ", finished on " + esc(fmtDate(raw.selfDoneOn)) : ""}). Approving saves it as <b>done</b> with that time.</div>` : ""}
    ${appealBox}
    <div class="form-group"><label class="form-label">How do you want to approve it?</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${modeOpt("PLACE", isPlace, "📂 Add to a milestone", "It becomes a task inside a deliverable (pick existing or create new)")}
        ${modeOpt("APPROVE_ONLY", !isPlace, "✅ Just approve", "No milestone. Paid by " + (e ? esc(e.name.split(" ")[0]) + "’s" : "the") + " hourly rate" + (rate ? " (" + _stR(rate) + "/hr)" : " — none set yet"))}
      </div></div>
    <div class="form-group"><label class="form-label" id="sa-ap-proj-l">Project *</label>
      <select class="form-select" id="sa-ap-proj" onchange="_saFillMs()"><option value="">— ${selPid == null ? "No project" : "Select project"} —</option>${projOpts}</select>
      <div id="sa-ap-newproj" style="display:none;margin-top:8px;padding:10px 12px;border:1px dashed var(--b2);border-radius:var(--r8)">
        <div class="form-row" style="margin:0">
          <div class="form-group" style="margin:0"><label class="form-label">New project name *</label><input class="form-input" id="sa-ap-pname" placeholder="e.g. Internal tools"></div>
          <div class="form-group" style="margin:0"><label class="form-label">Client <span style="font-weight:500;color:var(--t3)">(leave empty = in-house)</span></label><input class="form-input" id="sa-ap-pclient" placeholder="Client name"></div>
        </div>
        <div style="font-size:11.5px;color:var(--t3);margin-top:6px">It is created as an active project. You can add the value, team and billing later from Projects.</div>
      </div></div>
    <div id="sa-place">
      <div class="form-group"><label class="form-label">Milestone *</label>
        <select class="form-select" id="sa-ap-ms" onchange="_saMsChanged()"></select>
        <div id="sa-ap-new" style="display:none;margin-top:8px;padding:10px 12px;border:1px dashed var(--b2);border-radius:var(--r8)">
          <div class="form-row" style="margin:0">
            <div class="form-group" style="margin:0"><label class="form-label">New milestone title *</label><input class="form-input" id="sa-ap-mstitle" placeholder="e.g. Website launch"></div>
            <div class="form-group" style="margin:0"><label class="form-label">Due date</label><input class="form-input" id="sa-ap-msdue" type="date"></div>
          </div>
        </div>
      </div>
      <div class="form-group"><label class="form-label">Deliverable *</label>
        <select class="form-select" id="sa-ap-del" onchange="document.getElementById('sa-ap-newdel').style.display=this.value==='__new'?'':'none'"></select>
        <div id="sa-ap-newdel" style="display:none;margin-top:8px"><input class="form-input" id="sa-ap-deltitle" placeholder="New deliverable title, e.g. Blog content"></div>
        <div style="font-size:11.5px;color:var(--t3);margin-top:4px">The employee’s task is added <b>inside</b> this deliverable.</div>
      </div>
    </div>
    <div style="border-top:1px solid var(--b1);margin:4px 0 12px;padding-top:12px;font-size:12px;color:var(--t3)">You can change any of these. If you do, ${e ? esc(e.name.split(" ")[0]) : "the employee"} has to <b>accept</b> the changes (or appeal) before starting.</div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Task title</label><input class="form-input" id="sa-ap-title" value="${escAttr(curTitle)}"></div>
      <div class="form-group"><label class="form-label">${raw.selfDone ? "Completed on" : "Deadline"}</label><input class="form-input" id="sa-ap-due" type="date" value="${raw.selfDone && raw.selfDoneOn ? raw.selfDoneOn : curDue}" ${raw.selfDone ? "disabled" : ""}></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">${raw.selfDone ? "Time spent" : "Est. Time"}</label>${hmPicker("sa-ap-hm", curSecs, "form-select")}</div>
      <div class="form-group"><label class="form-label">Priority</label><select class="form-select" id="sa-ap-pri">${["LOW", "MEDIUM", "HIGH"].map((v) => `<option value="${v}" ${v === curPri ? "selected" : ""}>${_stPri(v)}</option>`).join("")}</select></div>
    </div>
    <div class="form-group"><label class="form-label">Description</label><textarea class="form-textarea" id="sa-ap-desc" rows="2">${esc(curDesc)}</textarea></div>
  `,
    `<button class="btn btn-secondary" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="doSelfApprove(${taskId})">✓ Approve / send changes</button>`,
  );
  window._saTask = taskId;
  _saFillMs();
  _saMode();
}

function _saModeVal() {
  const r = document.querySelector('input[name="sa-mode"]:checked');
  return r ? r.value : "PLACE";
}
function _saMode() {
  const place = _saModeVal() === "PLACE";
  document.getElementById("sa-place").style.display = place ? "" : "none";
  document.getElementById("sa-ap-proj-l").textContent = place
    ? "Project *"
    : "Project (optional)";
  document.querySelectorAll(".sa-mode").forEach((l) => {
    const on = l.querySelector("input").checked;
    l.style.borderColor = on ? "var(--blue)" : "var(--b1)";
    l.style.background = on ? "var(--blue-light)" : "var(--surface)";
  });
}
function _saFillMs() {
  const t = STATE.tasks.find((x) => x.id === window._saTask) || {};
  const pv0 = document.getElementById("sa-ap-proj")?.value;
  const isNewProj = pv0 === "__new";
  const np = document.getElementById("sa-ap-newproj");
  if (np) np.style.display = isNewProj ? "" : "none";
  if (isNewProj) {
    /* a brand-new project has no milestones yet: create them here too */
    const sel0 = document.getElementById("sa-ap-ms");
    if (sel0)
      sel0.innerHTML =
        '<option value="__new">＋ Create a new milestone…</option>';
    _saMsChanged();
    return;
  }
  const pid = Number(pv0) || null;
  const p = pid ? STATE.projects.find((x) => x.id === pid) : null;
  const sel = document.getElementById("sa-ap-ms");
  if (!sel) return;
  /* open milestones first; completed ones last */
  const ms = p
    ? (p.milestones || [])
        .slice()
        .sort((a, b) => (a.status === "Done") - (b.status === "Done"))
    : [];
  sel.innerHTML =
    (p ? "" : '<option value="">Pick a project first</option>') +
    ms
      .map(
        (m) =>
          `<option value="${m.id}">${esc(m.title)}${m.status === "Done" ? " (completed)" : ""}</option>`,
      )
      .join("") +
    (p ? '<option value="__new">＋ Create a new milestone…</option>' : "");
  const pre = window._saPre || {};
  const openMs =
    ms.find((m) => m.id === Number(pre.milestoneId)) ||
    ms.find((m) => m.id === t.milestoneId) ||
    ms.find((m) => m.status !== "Done");
  if (p)
    sel.value =
      pre.newMilestone && pre.newMilestone.title
        ? "__new"
        : openMs
          ? String(openMs.id)
          : "__new";
  if (p && sel.value === "__new" && pre.newMilestone) {
    const mt = document.getElementById("sa-ap-mstitle"),
      md = document.getElementById("sa-ap-msdue");
    if (mt && !mt.value) mt.value = pre.newMilestone.title || "";
    if (md && !md.value) md.value = pre.newMilestone.dueDate || "";
  }
  _saMsChanged();
}
function _saMsChanged() {
  const sel = document.getElementById("sa-ap-ms"),
    dsel = document.getElementById("sa-ap-del");
  if (!sel || !dsel) return;
  const isNew = sel.value === "__new";
  document.getElementById("sa-ap-new").style.display = isNew ? "" : "none";
  const msId = Number(sel.value) || null;
  const dels = msId
    ? STATE.tasks.filter(
        (x) =>
          x.milestoneId === msId && !x.selfWaiting && x.id !== window._saTask,
      )
    : [];
  dsel.innerHTML =
    dels
      .map(
        (d) =>
          `<option value="${d.id}">${esc(d.title)}${d.status === "Done" ? " (done)" : ""}</option>`,
      )
      .join("") + '<option value="__new">＋ Create a new deliverable…</option>';
  const pre = window._saPre || {};
  if (pre.deliverableId && dels.some((d) => d.id === Number(pre.deliverableId)))
    dsel.value = String(pre.deliverableId);
  if (
    isNew ||
    !dels.length ||
    (pre.newDeliverable && pre.newDeliverable.title && !pre.deliverableId)
  )
    dsel.value = "__new";
  if (dsel.value === "__new" && pre.newDeliverable) {
    const dt = document.getElementById("sa-ap-deltitle");
    if (dt && !dt.value) dt.value = pre.newDeliverable.title || "";
  }
  document.getElementById("sa-ap-newdel").style.display =
    dsel.value === "__new" ? "" : "none";
}

function doSelfApprove(taskId) {
  if (document.getElementById("sa-ap-proj")?.value === "__new") {
    const name = (document.getElementById("sa-ap-pname")?.value || "").trim();
    if (!name) {
      toast("Give the new project a name", "error");
      document.getElementById("sa-ap-pname")?.focus();
      return;
    }
    const client = (
      document.getElementById("sa-ap-pclient")?.value || ""
    ).trim();
    const emp = _stEmp(STATE.tasks.find((x) => x.id === taskId) || {});
    DataAPI.createProject({
      name: name,
      clientName: client,
      projectType: client ? "CLIENT" : "HOME",
      status: "ACTIVE",
      priority: "MEDIUM",
      memberIds: emp ? [emp.id] : [],
      startDate: Utils.isoDate(new Date()),
      deadline: Utils.isoDate(Utils.daysFromNow(90)),
      contractValuePaise: 0,
      budgetPaise: 0,
      autoInvoiceOnCreate: false,
      autoInvoiceOnComplete: false,
      description: "",
    })
      .then(function (proj) {
        syncState();
        const sel = document.getElementById("sa-ap-proj");
        if (sel) {
          sel.insertAdjacentHTML(
            "beforeend",
            `<option value="${proj.id}">${esc(proj.name)}</option>`,
          );
          sel.value = String(proj.id);
        }
        const np = document.getElementById("sa-ap-newproj");
        if (np) np.style.display = "none";
        doSelfApprove(taskId);
      })
      .catch(function (err) {
        toast(err.message || "Could not create the project", "error");
      });
    return;
  }
  const mode = _saModeVal();
  const pid = document.getElementById("sa-ap-proj")?.value;
  const opts = { mode: mode, projectId: pid ? Number(pid) : null };
  opts.title = (document.getElementById("sa-ap-title")?.value || "").trim();
  const secs = hmRead("sa-ap-hm");
  if (secs > 0) opts.estimateSecs = secs;
  /* the deadline is sent only when the date was changed (keeps the employee's own time of day) */
  const dueEl = document.getElementById("sa-ap-due");
  const due = dueEl && !dueEl.disabled ? dueEl.value : "";
  if (due && due !== (window._saPre || {}).due)
    opts.dueAt = new Date(due + "T18:00:00").toISOString();
  opts.priority = document.getElementById("sa-ap-pri")?.value || undefined;
  opts.description = (
    document.getElementById("sa-ap-desc")?.value || ""
  ).trim();
  if (mode === "PLACE") {
    if (!pid) {
      toast("Pick the project", "error");
      return;
    }
    const msv = document.getElementById("sa-ap-ms")?.value;
    if (msv === "__new") {
      const title = (
        document.getElementById("sa-ap-mstitle")?.value || ""
      ).trim();
      if (!title) {
        toast("Give the new milestone a title", "error");
        return;
      }
      opts.newMilestone = {
        title: title,
        dueDate: document.getElementById("sa-ap-msdue")?.value || null,
      };
    } else if (msv) opts.milestoneId = Number(msv);
    else {
      toast("Pick a milestone or create a new one", "error");
      return;
    }
    const dv = document.getElementById("sa-ap-del")?.value;
    if (dv === "__new") {
      const dt = (
        document.getElementById("sa-ap-deltitle")?.value || ""
      ).trim();
      if (!dt) {
        toast("Give the new deliverable a title", "error");
        return;
      }
      opts.newDeliverable = { title: dt };
    } else if (dv) opts.deliverableId = Number(dv);
    else {
      toast("Pick a deliverable or create a new one", "error");
      return;
    }
  }
  const emp = _stEmp(STATE.tasks.find((x) => x.id === taskId) || {});
  DataAPI.approveSelfTask(taskId, opts)
    .then(function (r) {
      syncState();
      closeModal();
      if (r && r.selfApproval === "CHANGED") {
        toast(
          "Changes sent to " +
            (emp ? emp.name.split(" ")[0] : "the employee") +
            " — they accept or appeal before starting",
          "success",
        );
        _selfRefresh();
        return;
      }
      toast(
        mode === "PLACE"
          ? "Approved ✓ “" +
              (r.title || "") +
              "” is now a task inside the deliverable — the employee can start"
          : (_stRaw(taskId) || {}).status === "DONE"
            ? "Approved ✓ — saved as completed work"
            : "Approved ✓ — paid by the hourly rate. The employee can start",
        "success",
      );
      _selfRefresh();
    })
    .catch(function (err) {
      toast(err.message, "error");
    });
}

function openSelfReject(taskId) {
  const t = STATE.tasks.find((x) => x.id === taskId);
  if (!t) return;
  openModal(
    "Reject self task",
    `
    <div style="font-size:13px;margin-bottom:10px"><b>${esc(t.title)}</b></div>
    <div class="form-group"><label class="form-label">Reason (the employee sees this) *</label>
      <textarea class="form-textarea" id="sa-rj-reason" rows="3" placeholder="e.g. Not needed right now / already covered in another task"></textarea></div>
  `,
    `<button class="btn btn-secondary" onclick="closeModal()">Cancel</button><button class="btn btn-danger" onclick="doSelfReject(${taskId})">Reject</button>`,
  );
}

function doSelfReject(taskId) {
  const reason = (document.getElementById("sa-rj-reason")?.value || "").trim();
  if (!reason) {
    toast("Write a reason", "error");
    return;
  }
  DataAPI.rejectSelfTask(taskId, reason)
    .then(function () {
      syncState();
      closeModal();
      toast("Rejected — the employee was told why", "success");
      _selfRefresh();
    })
    .catch(function (err) {
      toast(err.message, "error");
    });
}

function _selfRefresh() {
  if (
    STATE.currentModule === "project-detail" &&
    STATE.currentProject != null
  ) {
    renderUnapprovedTab(STATE.currentProject);
    if (typeof renderMilestonesTab === "function")
      renderMilestonesTab(STATE.currentProject);
  }
  if (
    STATE.currentModule === "dashboard" &&
    typeof renderDashboard === "function"
  ) {
    try {
      renderDashboard();
    } catch (e) {}
  }
  if (
    STATE.currentModule === "projects" &&
    typeof renderProjects === "function"
  )
    renderProjects();
}

/* projects page: self tasks that have no project */
function selfNoProjectBanner() {
  const waiting = selfWaitingTasks().filter(
    (t) => t.projectId == null && t.selfApproval !== "REJECTED",
  );
  const approved = selfStandaloneTasks().filter(
    (t) => t.projectId == null && t.status !== "Done",
  );
  if (!waiting.length && !approved.length) return "";
  const bits = [];
  if (waiting.length)
    bits.push("<b>" + waiting.length + "</b> waiting for approval");
  if (approved.length)
    bits.push("<b>" + approved.length + "</b> approved and open");
  return `<div id="self-noproj" class="card" style="padding:12px 16px;margin-bottom:14px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;border-left:3px solid var(--amber)">
    <div style="flex:1;min-width:200px;font-size:13px">📝 Self tasks without a project: ${bits.join(" · ")}</div>
    <button class="btn btn-primary btn-sm" onclick="openSelfList()">Open</button>
  </div>`;
}

/* list of self tasks (all, or without a project) */
function openSelfList(pid) {
  const w = selfWaitingTasks(pid).filter((t) => t.selfApproval !== "REJECTED");
  const approved = selfStandaloneTasks(pid).filter((t) => t.status !== "Done");
  openModal(
    "Self tasks",
    '<div style="font-size:12.5px;font-weight:700;margin-bottom:8px">⏳ Waiting for approval (' +
      w.length +
      ")</div>" +
      (w.length
        ? w.map((t) => _selfTaskCard(t, false)).join("")
        : '<div style="font-size:12.5px;color:var(--t3);margin-bottom:12px">Nothing waiting.</div>') +
      '<div style="font-size:12.5px;font-weight:700;margin:14px 0 8px">✅ Approved — not in a milestone (' +
      approved.length +
      ")</div>" +
      (approved.length
        ? approved.map((t) => _selfStandaloneCard(t, false)).join("")
        : '<div style="font-size:12.5px;color:var(--t3)">None open.</div>'),
    '<button class="btn btn-secondary" onclick="closeModal()">Close</button>',
  );
}

/* keep the "Unassigned Tasks" tab live while it is open: running timers,
   started / finished tasks show up without reloading the page */
setInterval(function () {
  if (
    document.hidden ||
    STATE.currentModule !== "project-detail" ||
    STATE.currentProject == null
  )
    return;
  const pane = document.getElementById("pd-unapproved");
  if (!pane || !pane.offsetParent) return; // tab not visible
  if (
    document.querySelector(
      ".modal-overlay.open, .modal-overlay.active, #modal-overlay.open",
    )
  )
    return; // a window is open
  if (!window.OMENT_HTTP_ADAPTER || !OMENT_HTTP_ADAPTER.refreshSnapshot) {
    renderUnapprovedTab(STATE.currentProject);
    return;
  }
  OMENT_HTTP_ADAPTER.refreshSnapshot()
    .then(function () {
      syncState();
      if (
        STATE.currentModule === "project-detail" &&
        document.getElementById("pd-unapproved")?.offsetParent
      )
        renderUnapprovedTab(STATE.currentProject);
    })
    .catch(function () {});
}, 15000);
