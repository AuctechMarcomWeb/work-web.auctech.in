// ══ SELF ASSIGN ══
function oSA(editId, preProjName) {
  var ex = editId
    ? TASKS.find(function (t) {
        return t.id === editId;
      })
    : null;
  var pp = preProjName || (ex ? ex.proj : "") || "";
  var pri = ex ? ex.priority : "medium";
  var done = !!(ex && ex.selfDone);
  var dueVal = ex && ex.dms ? Utils.isoDate(new Date(ex.dms)) : "";
  var rawEx = ex
    ? (DataAPI.raw().deliverables || []).find(function (x) {
        return x.id === ex.id;
      }) || {}
    : {};
  if (done && rawEx.selfDoneOn) dueVal = rawEx.selfDoneOn;
  var todayIso = Utils.isoDate(new Date());
  var projOpts = PROJECTS.map(function (p) {
    return (
      '<option value="' +
      esc(p.name) +
      '" ' +
      (pp === p.name ? "selected" : "") +
      ">" +
      esc(p.name) +
      "</option>"
    );
  }).join("");

  var formHtml =
    "<style>" +
    ".sf-field{margin-bottom:13px}" +
    ".sf-label{display:block;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#9B9899;margin-bottom:5px}" +
    ".sf-in{width:100%;height:42px;background:#fff;border:1.5px solid rgba(0,0,0,.1);border-radius:10px;padding:0 13px;font-family:var(--font);font-size:14px;color:#18171A;outline:none;transition:.15s;box-shadow:inset 0 1px 2px rgba(0,0,0,.04)}" +
    ".sf-in:focus{border-color:#18171A;box-shadow:0 0 0 3px rgba(24,23,26,.07)}" +
    ".sf-in::placeholder{color:#C4C2C6}" +
    ".sf-ta{width:100%;min-height:80px;background:#fff;border:1.5px solid rgba(0,0,0,.1);border-radius:10px;padding:10px 13px;font-family:var(--font);font-size:14px;color:#18171A;outline:none;resize:vertical;transition:.15s;box-shadow:inset 0 1px 2px rgba(0,0,0,.04);line-height:1.5}" +
    ".sf-ta:focus{border-color:#18171A;box-shadow:0 0 0 3px rgba(24,23,26,.07)}" +
    ".sf-sel{width:100%;height:42px;background:#fff;border:1.5px solid rgba(0,0,0,.1);border-radius:10px;padding:0 13px;font-family:var(--font);font-size:14px;color:#18171A;outline:none;cursor:pointer;box-shadow:inset 0 1px 2px rgba(0,0,0,.04)}" +
    ".sf-sel:focus{border-color:#18171A;box-shadow:0 0 0 3px rgba(24,23,26,.07)}" +
    ".pri-row{display:flex;gap:7px}" +
    ".pri-b{flex:1;height:38px;border-radius:10px;border:1.5px solid rgba(0,0,0,.1);background:#fff;font-family:var(--font);font-size:13px;font-weight:600;cursor:pointer;transition:.15s}" +
    ".pri-hi{color:#DC2626}.pri-hi.on{background:#FEF2F2;border-color:#DC2626}" +
    ".pri-md{color:#D97706}.pri-md.on{background:#FFFBEB;border-color:#D97706}" +
    ".pri-lo{color:#059669}.pri-lo.on{background:#ECFDF5;border-color:#059669}" +
    ".sf-toggle-row{display:flex;align-items:center;gap:12px;padding:13px 14px;background:#F5F3FF;border:1.5px solid rgba(124,58,237,.15);border-radius:12px}" +
    ".sf-toggle{width:44px;height:26px;border-radius:99px;background:#DDD9D2;border:none;cursor:pointer;position:relative;transition:.25s;flex-shrink:0;outline:none}" +
    ".sf-toggle.on{background:#7C3AED}" +
    '.sf-toggle::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:.25s;box-shadow:0 1px 3px rgba(0,0,0,.25)}' +
    ".sf-toggle.on::after{left:calc(100% - 23px)}" +
    "</style>" +
    (editId ? "" : '<div id="sa-filled" style="margin-bottom:14px"></div>') +
    '<div class="sf-field">' +
    '<label class="sf-label">What will you work on? *</label>' +
    '<input class="sf-in" id="sa-t" value="' +
    esc(ex ? ex.title : "") +
    '" placeholder="e.g. Research competitor flows" autocomplete="off">' +
    "</div>" +
    /* to do (start after approval) or already completed (just get it approved) */
    '<div class="sf-field">' +
    '<label class="sf-label">Status</label>' +
    '<div class="pri-row" id="sa-st" data-value="' +
    (done ? "done" : "todo") +
    '">' +
    '<button type="button" class="pri-b sa-stb ' +
    (done ? "" : "on") +
    '" style="color:#2563EB" onclick="setSAStatus(this,\'todo\')">\uD83D\uDCCB To do \u2014 I will start after approval</button>' +
    '<button type="button" class="pri-b sa-stb ' +
    (done ? "on" : "") +
    '" style="color:#059669" onclick="setSAStatus(this,\'done\')">\u2705 Already completed</button>' +
    "</div></div>" +
    '<div class="sf-field">' +
    '<label class="sf-label">Description</label>' +
    '<textarea class="sf-ta" id="sa-d" placeholder="Describe the task, approach, goal…">' +
    esc(ex ? ex.desc || "" : "") +
    "</textarea>" +
    "</div>" +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:13px">' +
    "<div>" +
    '<label class="sf-label">Project</label>' +
    '<select class="sf-sel" id="sa-proj" required><option value="">Select a project (required)</option>' +
    projOpts +
    "</select>" +
    "</div>" +
    "<div>" +
    '<label class="sf-label" id="sa-dl-l">' +
    (done ? "Completion date" : "Target Date") +
    "</label>" +
    '<input class="sf-in" id="sa-dl" type="date" style="cursor:pointer" value="' +
    dueVal +
    '"' +
    (done ? ' max="' + todayIso + '"' : "") +
    ' onchange="_saFillBox()">' +
    "</div></div>" +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:13px">' +
    "<div>" +
    '<label class="sf-label">Priority</label>' +
    '<div class="pri-row" id="sa-pri" data-value="' +
    pri +
    '">' +
    '<button class="pri-b pri-hi ' +
    (pri === "high" ? "on" : "") +
    "\" onclick=\"setSAPri(this,'sa-pri','high')\">🔴 High</button>" +
    '<button class="pri-b pri-md ' +
    (pri === "medium" || (pri !== "high" && pri !== "low") ? "on" : "") +
    "\" onclick=\"setSAPri(this,'sa-pri','medium')\">🟡 Med</button>" +
    '<button class="pri-b pri-lo ' +
    (pri === "low" ? "on" : "") +
    "\" onclick=\"setSAPri(this,'sa-pri','low')\">🟢 Low</button>" +
    "</div></div>" +
    "<div>" +
    '<label class="sf-label" id="sa-hm-l">' +
    (done ? "Time spent" : "Est. Time") +
    "</label>" +
    hmPicker("sa-hm", ex ? ex.exp : 3600, "sf-sel") +
    "</div></div>" +
    '<div class="sf-toggle-row">' +
    '<div style="flex:1">' +
    '<div style="font-size:13px;font-weight:700;color:#5B21B6;margin-bottom:2px">\uD83D\uDCE8 Goes to Admin for approval</div>' +
    '<div id="sa-note" style="font-size:11.5px;color:rgba(91,33,182,.7)">' +
    (done ? _saDoneNote : _saTodoNote) +
    "</div>" +
    "</div>" +
    "</div>";

  oMod(editId ? "Edit Task" : "New Self Task", formHtml, [
    { l: "Cancel", cls: "btn-ghost", a: cMod },
    {
      l: editId ? "Save & send again" : "Create Task",
      cls: "btn-purple",
      a: function () {
        saveSA(editId || null);
      },
    },
  ]);
  var on = document.querySelector("#sa-st .sa-stb.on");
  if (on) setSAStatus(on, done ? "done" : "todo");
  _saFillBox();
  /* an approved task: only its details can change */
  if (ex && !ex.selfWait) {
    var st = document.getElementById("sa-st");
    if (st && st.parentNode) st.parentNode.style.display = "none";
    /* the approved time is what gets paid — only the admin changes it */
    ["sa-hm-h", "sa-hm-m"].forEach(function (i) {
      var x = document.getElementById(i);
      if (x) x.disabled = true;
    });
    var hl = document.getElementById("sa-hm-l");
    if (hl)
      hl.innerHTML =
        'Est. Time <span style="font-weight:500;color:var(--t3)">(set by admin)</span>';
  }
}

var _saTodoNote =
  "Admin approves it and adds it to the right milestone \u2014 then you can start. Choosing a project is optional.";
var _saDoneNote =
  "You already did this work. When the admin approves it, it is saved as completed with the time you spent.";
function setSAStatus(el, val) {
  document.querySelectorAll("#sa-st .sa-stb").forEach(function (b) {
    b.classList.remove("on");
    b.style.background = "#fff";
    b.style.borderColor = "rgba(0,0,0,.1)";
  });
  el.classList.add("on");
  el.style.background = val === "done" ? "#ECFDF5" : "#EFF6FF";
  el.style.borderColor = val === "done" ? "#059669" : "#2563EB";
  var g = document.getElementById("sa-st");
  if (g) g.dataset.value = val;
  var l = document.getElementById("sa-hm-l");
  if (l) l.textContent = val === "done" ? "Time spent" : "Est. Time";
  /* already completed: the date is the day the work was finished (today or earlier) */
  var dl = document.getElementById("sa-dl"),
    dll = document.getElementById("sa-dl-l"),
    td = Utils.isoDate(new Date());
  if (dll) dll.textContent = val === "done" ? "Completion date" : "Target Date";
  if (dl) {
    if (val === "done") {
      dl.max = td;
      if (!dl.value || dl.value > td) dl.value = td;
    } else dl.removeAttribute("max");
  }
  var n = document.getElementById("sa-note");
  if (n) n.textContent = val === "done" ? _saDoneNote : _saTodoNote;
  _saFillBox();
}

/* ── time you filled (self tasks sent for approval) and time approved ──
   counted on the day the work belongs to: the completion date of work sent
   as already done, else the day the task was sent */
function _saFilled(from, to) {
  var raw = {};
  try {
    raw = DataAPI.raw() || {};
  } catch (e) {}
  var me = CU ? Number(CU.id) : null,
    r = { filled: 0, approved: 0, waiting: 0, n: 0, nWait: 0 };
  if (me == null) return r;
  var inR = function (d) {
    return d && d >= from && d <= to;
  };
  (raw.deliverables || []).forEach(function (d) {
    if (
      d.origin !== "SELF" ||
      (d.assigneeIds || []).map(Number).indexOf(me) < 0
    )
      return;
    if (!/^(PENDING|CHANGED|APPEAL)$/.test(d.selfApproval || ""))
      return; /* still with the admin */
    var day =
      d.selfDone && d.selfDoneOn
        ? String(d.selfDoneOn).slice(0, 10)
        : Utils.isoDate(d.createdAt);
    if (!inR(day)) return;
    r.waiting += d.estimateSecs || 0;
    r.nWait++;
  });
  (raw.timeEntries || []).forEach(function (t) {
    if (
      t.source !== "MANUAL" ||
      Number(t.employeeId) !== me ||
      !t.endedAt ||
      !inR(t.workDate)
    )
      return;
    r.approved += Math.max(
      0,
      Math.floor((Date.parse(t.endedAt) - Date.parse(t.startedAt)) / 1000),
    );
    r.n++;
  });
  r.filled = r.waiting + r.approved;
  r.n += r.nWait;
  return r;
}
function _saFillBox() {
  var box = document.getElementById("sa-filled");
  if (!box) return;
  var td = Utils.isoDate(new Date());
  var isDone =
    (document.getElementById("sa-st")?.dataset.value || "todo") === "done";
  var day = isDone ? document.getElementById("sa-dl")?.value || td : td;
  var s = _saFilled(day, day);
  var lab =
    day === td
      ? "today"
      : new Date(day + "T12:00:00").toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
        });
  var cell = function (l, v, c) {
    return (
      '<div style="flex:1;min-width:84px"><div style="font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#7C7A80">' +
      l +
      '</div><div style="font-size:17px;font-weight:800;color:' +
      c +
      ';font-variant-numeric:tabular-nums">' +
      fmtSh(v) +
      "</div></div>"
    );
  };
  box.innerHTML =
    '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:11px 14px;border-radius:12px;background:#F8FAFC;border:1px solid rgba(15,23,42,.08)">' +
    '<div style="font-size:12.5px;font-weight:700;color:#18171A;width:100%">\u23F1 Time filled for ' +
    esc(lab) +
    ' <span style="font-weight:500;color:#7C7A80">\u00b7 ' +
    s.n +
    " task" +
    (s.n === 1 ? "" : "s") +
    "</span></div>" +
    cell("Filled", s.filled, "#18171A") +
    cell("Approved", s.approved, "#047857") +
    cell("Waiting", s.waiting, "#B45309") +
    "</div>";
}
function setSAPri(el, gid, val) {
  document.querySelectorAll("#" + gid + " .pri-b").forEach(function (b) {
    b.classList.remove("on");
  });
  el.classList.add("on");
  var group = document.getElementById(gid);
  if (group) group.dataset.value = val;
}

function sfToggle() {
  var tog = document.getElementById("sf-tog");
  var chk = document.getElementById("sa-sub");
  if (!tog || !chk) return;
  tog.classList.toggle("on");
  chk.checked = tog.classList.contains("on");
}

var _saBusy = false;
function saveSA(editId) {
  const t = document.getElementById("sa-t")?.value?.trim();
  if (!t) {
    toast("Title required", "err");
    return;
  }
  const desc = document.getElementById("sa-d")?.value?.trim() || "";
  const proj = document.getElementById("sa-proj")?.value || "";
  const estSecs = hmRead("sa-hm") || 0;
  if (!(estSecs > 0)) {
    toast("Set the estimated time", "err");
    return;
  }
  const dl = document.getElementById("sa-dl")?.value || "";
  const pri = Schema.normPriority(
    document.getElementById("sa-pri")?.dataset.value || "medium",
  );
  const selfDone =
    (document.getElementById("sa-st")?.dataset.value || "todo") === "done";
  if (selfDone) {
    if (!dl) {
      toast("Pick the date you completed it", "err");
      return;
    }
    if (dl > Utils.isoDate(new Date())) {
      toast("The completion date cannot be in the future", "err");
      return;
    }
  }
  const dueAt = dl
    ? new Date(dl + "T18:00:00").toISOString()
    : new Date(Date.now() + 3 * 86400000).toISOString();
  if (!proj) {
    toast("Please select a project before submitting this task", "err");
    var pj = document.getElementById("sa-proj");
    if (pj) pj.focus();
    return;
  }
  const projObj = PROJECTS.find((x) => x.name === proj);
  if (!projObj) {
    toast("Selected project could not be found. Please select again.", "err");
    return;
  }
  const done = function (msg) {
    syncUserState();
    cMod();
    rAll();
    /* the open task page shows the new values straight away (no refresh) */
    if (
      editId &&
      typeof openDetail === "function" &&
      (cv === "detail" || /detail/.test(location.hash))
    )
      openDetail(editId);
    toast(msg, "ok");
    if (cv === "proj-detail" && projObj) {
      const p = PROJECTS.find((x) => x.id === projObj.id);
      if (p) rProjDetail(p);
    }
  };

  if (editId) {
    var old = TASKS.find(function (x) {
      return x.id === editId;
    });
    /* still waiting, or not approved: change it and send it to the admin again */
    if (
      old &&
      (old.selfApproval === "CHANGED" || old.selfApproval === "APPEAL")
    ) {
      toast(
        old.selfApproval === "CHANGED"
          ? "The admin changed this task \u2014 accept or appeal it first"
          : "Your appeal is with the admin \u2014 wait for the answer",
        "err",
      );
      return;
    }
    if (
      old &&
      (old.selfApproval === "PENDING" || old.selfApproval === "REJECTED")
    ) {
      DataAPI.resendSelfTask(editId, {
        title: t,
        description: desc,
        priority: pri,
        estimateSecs: estSecs,
        dueAt: dueAt,
        projectId: projObj.id,
        selfDone: selfDone,
        selfDoneOn: selfDone ? dl : null,
      })
        .then(function () {
          done(
            old.selfApproval === "PENDING"
              ? "Changes saved \u2014 the admin sees the updated request \u2713"
              : "Sent to Admin for approval \uD83D\uDCE4",
          );
        })
        .catch(function (err) {
          toast(err.message || "Could not save", "err");
        });
      return;
    }
    /* already approved: the admin placed it, so only the details change */
    DataAPI.updateDeliverable(editId, {
      title: t,
      description: desc,
      priority: pri,
      estimateSecs: estSecs,
      dueAt: dueAt,
    })
      .then(function () {
        done("Task updated \u2713");
      })
      .catch(function (err) {
        toast(err.message || "Could not save", "err");
      });
    return;
  }

  /* new self task: goes to the admin, who approves it into a milestone (or rejects it) */
  if (_saBusy) return; /* one click = one task */
  _saBusy = true;
  DataAPI.createDeliverable({
    projectId: projObj.id,
    title: t,
    description: desc,
    priority: pri,
    status: "TODO",
    origin: "SELF",
    assigneeIds: [CU.id],
    createdById: CU.id,
    dueAt: dueAt,
    estimateSecs: estSecs,
    selfDone: selfDone,
    selfDoneOn: selfDone ? dl : null,
  })
    .then(function () {
      /* the form stays open and clears, ready for the next task (\u2715 closes it) */
      syncUserState();
      rAll();
      if (cv === "proj-detail" && projObj) {
        const p = PROJECTS.find((x) => x.id === projObj.id);
        if (p) rProjDetail(p);
      }
      toast(
        selfDone
          ? "Completed work sent to Admin for approval \uD83D\uDCE4"
          : "Sent to Admin for approval \uD83D\uDCE4 You can start once it is approved.",
        "ok",
      );
      if (!document.getElementById("sa-t")) {
        return;
      }
      document.getElementById("sa-t").value = "";
      var dd = document.getElementById("sa-d");
      if (dd) dd.value = "";
      _saFillBox();
      var bx = document.getElementById("sa-filled");
      if (bx) {
        bx.style.transition = "box-shadow .3s";
        bx.style.boxShadow = "0 0 0 3px rgba(16,185,129,.25)";
        bx.style.borderRadius = "12px";
        setTimeout(function () {
          bx.style.boxShadow = "";
        }, 900);
      }
      document.getElementById("sa-t").focus();
    })
    .catch(function (err) {
      toast(err.message || "Could not create task", "err");
    })
    .finally(function () {
      _saBusy = false;
    });
}

/* ── the admin changed a self task: accept it, or appeal with a reason ── */
function _soT(s) {
  s = Number(s) || 0;
  var h = Math.floor(s / 3600),
    m = Math.round((s % 3600) / 60);
  return h ? h + "h" + (m ? " " + m + "m" : "") : m + "m";
}
function _soD(iso) {
  return iso
    ? new Date(iso).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "No deadline";
}
function _soPri(v) {
  return (
    { LOW: "Low", MEDIUM: "Medium", HIGH: "High" }[
      String(v || "").toUpperCase()
    ] ||
    v ||
    "Medium"
  );
}
function _soRow(l, a, b) {
  return (
    '<div style="display:flex;gap:8px;flex-wrap:wrap;font-size:12.5px;padding:3px 0"><span style="min-width:74px;color:var(--t3)">' +
    l +
    '</span><span style="text-decoration:line-through;color:var(--t3)">' +
    esc(a) +
    "</span><span>→</span><b>" +
    esc(b) +
    "</b></div>"
  );
}
function selfOfferBox(task) {
  var o = task.selfOffer || {},
    ch = o.changes || {},
    op = o.opts || {},
    h = "";
  if (task.selfApproval === "CHANGED") {
    h +=
      '<div style="border:1.5px solid #BFDBFE;background:#EFF6FF;border-radius:12px;padding:12px 14px;margin-bottom:14px">';
    h +=
      '<div style="font-size:13.5px;font-weight:700;color:#1D4ED8;margin-bottom:6px">✏️ The admin changed this task</div>';
    if (ch.title) h += _soRow("Title", ch.title.from, ch.title.to);
    if (ch.estimateSecs)
      h += _soRow("Time", _soT(ch.estimateSecs.from), _soT(ch.estimateSecs.to));
    if (ch.dueAt)
      h += _soRow("Deadline", _soD(ch.dueAt.from), _soD(ch.dueAt.to));
    if (ch.priority)
      h += _soRow("Priority", _soPri(ch.priority.from), _soPri(ch.priority.to));
    if (ch.description)
      h += _soRow(
        "Description",
        (ch.description.from || "—").slice(0, 80),
        (ch.description.to || "—").slice(0, 80),
      );
    if (o.place)
      h +=
        '<div style="font-size:12px;color:var(--t3);margin-top:6px">Goes to: ' +
        esc(o.place) +
        "</div>";
    if (task.selfAppealNote)
      h +=
        '<div style="font-size:12.5px;color:var(--t2);margin-top:8px;padding:8px 10px;background:#fff;border-radius:8px">Your appeal was not accepted: “' +
        esc(task.selfAppealNote) +
        "”</div>";
    h +=
      '<div style="font-size:12px;color:var(--t2);margin:8px 0 10px">' +
      (task.selfDone
        ? "Accept to get it approved as completed work, or appeal if the time is wrong."
        : "Accept to start the task, or appeal if you need more time.") +
      "</div>";
    h +=
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-solid btn-sm" onclick="selfAccept(' +
      task.id +
      ')">✓ Accept changes</button>';
    h +=
      '<button class="btn btn-ghost btn-sm" onclick="oSelfAppeal(' +
      task.id +
      ')">🙋 Appeal</button></div></div>';
  } else if (task.selfApproval === "APPEAL") {
    var a = task.selfAppeal || {},
      ask = a.ask || {};
    h +=
      '<div style="border:1.5px solid #DDD6FE;background:#F5F3FF;border-radius:12px;padding:12px 14px;margin-bottom:14px">';
    h +=
      '<div style="font-size:13.5px;font-weight:700;color:#6D28D9;margin-bottom:6px">🙋 Your appeal is with the admin</div>';
    if (ask.estimateSecs)
      h += _soRow("Time", _soT(op.estimateSecs), _soT(ask.estimateSecs));
    if (ask.dueAt) h += _soRow("Deadline", _soD(op.dueAt), _soD(ask.dueAt));
    h +=
      '<div style="font-size:12.5px;color:var(--t2);margin-top:6px">Reason: “' +
      esc(a.reason || "") +
      "”</div>";
    h +=
      '<div style="font-size:12px;color:var(--t3);margin-top:6px">' +
      (task.selfDone
        ? "It is approved as completed work once the admin answers."
        : "You can start once the admin answers.") +
      "</div></div>";
  }
  return h;
}
function _soAfter(id, msg) {
  syncUserState();
  rAll();
  var f =
    (typeof findWorkItem === "function" ? findWorkItem(id) : null) ||
    TASKS.find(function (x) {
      return x.id === id;
    });
  if (typeof cv !== "undefined" && cv === "detail") {
    if (f) {
      if (f.isSubtask && typeof rSubtaskDetail === "function")
        rSubtaskDetail(f);
      else rDetail(f);
    } else if (typeof goBack === "function") goBack();
  }
  toast(msg, "ok");
}
function selfAccept(id) {
  var t0 = TASKS.find(function (x) {
      return x.id === id;
    }),
    wasDone = !!(t0 && t0.selfDone);
  DataAPI.acceptSelfChanges(id)
    .then(function (r) {
      cMod();
      /* placed inside a deliverable: the task now lives there */
      if (r && r.placed) {
        syncUserState();
        rAll();
        if (
          typeof cv !== "undefined" &&
          cv === "detail" &&
          typeof goBack === "function"
        )
          goBack();
        toast(
          wasDone
            ? "Accepted ✓ “" +
                (r.title || "") +
                "” is approved as completed work"
            : "Accepted ✓ “" +
                (r.title || "") +
                "” is ready — you can start it",
          "ok",
        );
        return;
      }
      _soAfter(
        id,
        wasDone
          ? "Accepted ✓ Approved as completed work — the time is added to your work hours"
          : "Accepted ✓ You can start the task now",
      );
    })
    .catch(function (err) {
      syncUserState();
      rAll();
      toast(err.message || "Could not accept", "err");
    });
}
function oSelfAppeal(id) {
  var t = TASKS.find(function (x) {
    return x.id === id;
  });
  if (!t) return;
  var op = (t.selfOffer || {}).opts || {};
  var due = op.dueAt ? Utils.isoDate(op.dueAt) : "";
  oMod(
    "Appeal the admin’s changes",
    '<div style="font-size:12.5px;color:var(--t2);margin-bottom:12px">Ask for the time or deadline you need. The admin sees your reason.</div>' +
      '<div class="fg"><label class="fl">Time you need</label>' +
      hmPicker("ap-hm", op.estimateSecs || t.exp || 3600, "sf-sel") +
      '<div style="font-size:11.5px;color:var(--t3);margin-top:4px">Admin gave: ' +
      _soT(op.estimateSecs || t.exp) +
      "</div></div>" +
      '<div class="fg"><label class="fl">Deadline</label><input class="fin" type="date" id="ap-due" value="' +
      due +
      '">' +
      '<div style="font-size:11.5px;color:var(--t3);margin-top:4px">Admin gave: ' +
      _soD(op.dueAt) +
      "</div></div>" +
      '<div class="fg"><label class="fl">Reason *</label><textarea class="fta" id="ap-reason" placeholder="e.g. This needs testing on 3 devices, 45 minutes is not enough"></textarea></div>',
    [
      { l: "Cancel", cls: "btn-ghost", a: cMod },
      {
        l: "Send appeal",
        cls: "btn-solid",
        a: function () {
          var reason = (
            (document.getElementById("ap-reason") || {}).value || ""
          ).trim();
          if (!reason) {
            toast("Write a reason", "err");
            return;
          }
          var ask = { reason: reason, estimateSecs: hmRead("ap-hm") };
          var d = (document.getElementById("ap-due") || {}).value;
          if (d && d !== due)
            ask.dueAt = new Date(d + "T18:00:00").toISOString();
          DataAPI.appealSelfTask(id, ask)
            .then(function () {
              cMod();
              _soAfter(id, "Appeal sent to the admin 📤");
            })
            .catch(function (err) {
              toast(err.message || "Could not send", "err");
            });
        },
      },
    ],
  );
}
