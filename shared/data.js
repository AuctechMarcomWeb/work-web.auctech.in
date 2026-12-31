(function (root) {
  "use strict";

  var U = root.Utils,
    S = root.Schema;
  var STORAGE_KEY = "oment_psa_db_v2";
  var SCHEMA_VERSION = 4;

  var LATENCY = 0;
  try {
    LATENCY =
      parseInt(
        root.localStorage && root.localStorage.getItem("oment_dev_latency"),
        10,
      ) || 0;
  } catch (e) {}

  /* ── In-memory DB ────────────────────────────────────────────────────── */
  var DB = null;

  function freshDB() {
    var seed = root.SEED;
    return {
      version: 1,
      schemaVersion: SCHEMA_VERSION,
      company: JSON.parse(JSON.stringify(seed.COMPANY)),
      adminUser: JSON.parse(JSON.stringify(seed.ADMIN_USER)),
      departments: clone(seed.DEPARTMENTS),
      employees: clone(seed.EMPLOYEES),
      projects: clone(seed.PROJECTS),
      milestones: clone(seed.MILESTONES),
      deliverables: clone(seed.DELIVERABLES),
      subtasks: clone(seed.SUBTASKS),
      attendance: clone(seed.ATTENDANCE),
      timeEntries: [],
      invoices: clone(seed.INVOICES),
      notices: clone(seed.NOTICES),
      conversations: clone(seed.CONVERSATIONS),
      calendarEvents: clone(seed.CALENDAR_EVENTS),
      callLogs: clone(seed.CALL_LOGS),
      notifications: clone(seed.NOTIFICATIONS),
      activity: clone(seed.ACTIVITY),
      walletEntries: clone(seed.WALLET_ENTRIES || []),
      disputes: [],
      outbox: [],
      settings: {
        companyName: seed.COMPANY.name,
        gstin: seed.COMPANY.gstin,
        stateCode: seed.COMPANY.stateCode,
        address: seed.COMPANY.address,
        email: seed.COMPANY.email,
        phone: seed.COMPANY.phone,
        workdayTargetHours: 8,
        weekStart: "monday",
        currency: "INR",
        gstRate: 18,
        invoicePrefix: "INV",
        autoApproveSelfTasks: false,
        notifyOnSubmission: true,
        notifyOnOverdue: true,
      },
    };
  }

  function clone(x) {
    return JSON.parse(JSON.stringify(x));
  }
  /* an employee's self task that the admin has not approved (yet) */
  /* a self task that is not approved yet: waiting, not approved, changed by the
     admin (the employee has to agree) or appealed by the employee */
  function selfWaiting(d) {
    return (
      !!d && /^(PENDING|REJECTED|CHANGED|APPEAL)$/.test(d.selfApproval || "")
    );
  }

  /* ── task timers: closing one (normal stop, or a forgotten one) ── */
  var ON_SERVER = typeof window === "undefined";
  /* end a time entry at `endIso` and add its time to the task and that day */
  function finishTimeEntry(t, endIso, attDate) {
    t.endedAt = endIso;
    var secs = Math.max(
      0,
      Math.floor((new Date(t.endedAt) - new Date(t.startedAt)) / 1000),
    );
    var d = findOr404(DB.deliverables, t.deliverableId);
    if (d) {
      d.loggedSecs = (d.loggedSecs || 0) + secs;
      if (d.pricingMode === "PIECE" && root.Wallet && root.Wallet.slabPreview) {
        d.liveSettlement = root.Wallet.slabPreview(d, d.loggedSecs);
      }
    }
    if (t.subtaskId != null) {
      var st = findOr404(DB.subtasks, t.subtaskId);
      if (st) st.loggedSecs = (st.loggedSecs || 0) + secs;
    }
    var att = DB.attendance.find(function (a) {
      return a.employeeId === t.employeeId && a.date === attDate;
    });
    if (att) {
      /* The app already reports the day's active time while the timer runs,
         so adding this entry on top counted the same minutes twice. The day
         is now "at least the timers of that day" (covers time the app could
         not report, e.g. it was closed), never the two added together. */
      var tm = timerSecsOn(t.employeeId, attDate, t);
      att.activeSecs = Math.max(att.activeSecs || 0, tm.total);
      if (!att.perDeliverableSecs) att.perDeliverableSecs = {};
      att.perDeliverableSecs[t.deliverableId] = Math.max(
        att.perDeliverableSecs[t.deliverableId] || 0,
        tm.per[t.deliverableId] || 0,
      );
    }
    return secs;
  }
  /* finished timer time of one employee on one day (plus `extra`, the entry
     just stopped), in total and per deliverable */
  function timerSecsOn(employeeId, dayIso, extra, entries) {
    var out = { total: 0, per: {} };
    (entries || DB.timeEntries || []).forEach(function (x) {
      if (x.employeeId !== employeeId || !x.endedAt || !x.startedAt) return;
      if (x.source === "MANUAL") {
        /* approved "already completed" work counts on the day it was done */
        if (!x.workDate || x.workDate !== dayIso) return;
      } else if (x !== extra && U.isoDate(new Date(x.startedAt)) !== dayIso)
        return;
      var v = Math.max(
        0,
        Math.floor((Date.parse(x.endedAt) - Date.parse(x.startedAt)) / 1000),
      );
      out.total += v;
      out.per[x.deliverableId] = (out.per[x.deliverableId] || 0) + v;
    });
    return out;
  }
  /* A task timer runs from Start until the employee stops it or presses
     "Log out" — the app does not have to stay open. Safety net: a timer
     still running when its day is over (the employee forgot to log out) is
     stopped at 11:59 PM of the day it was started, so it never runs for days. */
  function endOfDayIso(ms) {
    var d = new Date(ms);
    d.setHours(23, 59, 59, 0);
    return d.toISOString();
  }
  function closeIfStale(t) {
    if (!t || t.endedAt || !t.startedAt) return false;
    var start = Date.parse(t.startedAt);
    if (!start) return false;
    var startDay = U.isoDate(new Date(start));
    if (startDay >= U.isoDate(new Date())) return false; // still the same day
    var endIso = endOfDayIso(start);
    var secs = finishTimeEntry(t, endIso, startDay);
    t.autoStopped = true;
    var d = findOr404(DB.deliverables, t.deliverableId);
    var e = DB.employees.find(function (x) {
      return x.id === t.employeeId;
    });
    var day = new Date(start).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
    });
    var title = d ? d.title : "a task";
    notify(
      t.employeeId,
      "INFO",
      "Your timer was stopped automatically",
      '"' +
        title +
        '": you did not log out on ' +
        day +
        ", so the timer stopped at 11:59 PM (" +
        S.TIME.fmtShort(secs) +
        " counted). If that is more than you worked, request a time correction.",
      d ? "DELIVERABLE" : null,
      d ? d.id : null,
    );
    notify(
      DB.adminUser.id,
      "INFO",
      (e ? e.name : "An employee") + "\u2019s timer was stopped automatically",
      '"' +
        title +
        '": no log-out on ' +
        day +
        ", so it stopped at 11:59 PM (" +
        S.TIME.fmtShort(secs) +
        " counted).",
      d ? "DELIVERABLE" : null,
      d ? d.id : null,
    );
    return true;
  }

  /* shift timing "HH:MM" (24h). Both empty = the company shift. */
  function shiftFix(start, end) {
    var re = /^([01]\d|2[0-3]):[0-5]\d$/;
    var a = start == null ? "" : String(start).trim(),
      b = end == null ? "" : String(end).trim();
    if (!a && !b) return { start: null, end: null };
    if (!re.test(a) || !re.test(b))
      return { error: "Set both shift start and end time" };
    if (a === b)
      return { error: "Shift start and end can\u2019t be the same time" };
    /* a shift longer than 14 hours is almost always AM/PM picked wrong
       (10 AM \u2013 7 AM = 21 hours) \u2014 it would cut the hourly rate */
    if (shiftLen(a, b) > 14 * 60)
      return {
        error:
          "This shift is " +
          Math.round(shiftLen(a, b) / 6) / 10 +
          " hours long \u2014 please check AM / PM of the start and end time",
      };
    return { start: a, end: b };
  }
  function shiftLen(start, end) {
    var x = start.split(":"),
      y = end.split(":");
    var m = +y[0] * 60 + +y[1] - +x[0] * 60 - +x[1];
    if (m <= 0) m += 24 * 60;
    return m;
  }
  /* hours per day = length of the shift (9:45–18:30 → 8.75), 1–16 */
  function shiftHours(start, end) {
    var x = start.split(":"),
      y = end.split(":");
    var m = +y[0] * 60 + +y[1] - +x[0] * 60 - +x[1];
    if (m <= 0) m += 24 * 60;
    return Math.min(16, Math.max(1, Math.round((m / 60) * 100) / 100));
  }

  /* ── self-task approval helpers ── */
  function empOf(d) {
    return (
      DB.employees.find(function (e) {
        return (d.assigneeIds || []).indexOf(e.id) >= 0;
      }) || null
    );
  }
  function selfSameDay(a, b) {
    if (!a || !b) return !a && !b;
    return Math.abs(Date.parse(a) - Date.parse(b)) < 12 * 3600000;
  }
  /* what the employee wants right now: their task, or their appeal on top of the admin's offer */
  function selfWant(d) {
    var w = {
      title: d.title,
      estimateSecs: d.estimateSecs || 0,
      dueAt: d.dueAt || null,
      priority: d.priority,
      description: d.description || "",
    };
    if (d.selfApproval === "APPEAL" && d.selfOffer) {
      var o = d.selfOffer.opts || {};
      ["title", "estimateSecs", "dueAt", "priority", "description"].forEach(
        function (k) {
          if (o[k] != null && o[k] !== "") w[k] = o[k];
        },
      );
      if (d.selfAppeal) Object.assign(w, d.selfAppeal.ask);
    }
    return w;
  }
  /* fields the admin changed, as { field: { from, to } } */
  function selfDiff(want, opts) {
    var ch = {};
    if (
      opts.title &&
      String(opts.title).trim() &&
      String(opts.title).trim() !== String(want.title || "").trim()
    )
      ch.title = { from: want.title || "", to: String(opts.title).trim() };
    var secs = Math.round(Number(opts.estimateSecs) || 0);
    if (secs > 0 && secs !== Number(want.estimateSecs || 0))
      ch.estimateSecs = { from: want.estimateSecs || 0, to: secs };
    if (opts.dueAt && !selfSameDay(opts.dueAt, want.dueAt))
      ch.dueAt = { from: want.dueAt || null, to: opts.dueAt };
    if (
      opts.priority &&
      S.normPriority(opts.priority) !==
        S.normPriority(want.priority || "MEDIUM")
    )
      ch.priority = {
        from: want.priority || "MEDIUM",
        to: S.normPriority(opts.priority),
      };
    if (
      opts.description != null &&
      String(opts.description).trim() !== String(want.description || "").trim()
    )
      ch.description = {
        from: want.description || "",
        to: String(opts.description).trim(),
      };
    return ch;
  }
  /* can it be placed where the admin chose? (checked before anything is sent or made) */
  function selfCheckPlace(d, opts) {
    if (opts.mode === "APPROVE_ONLY") {
      if (
        opts.projectId != null &&
        opts.projectId !== "" &&
        !DB.projects.some(function (x) {
          return x.id === Number(opts.projectId);
        })
      )
        return "Project not found";
      return null;
    }
    var pid =
      opts.projectId != null && opts.projectId !== ""
        ? Number(opts.projectId)
        : d.projectId;
    var proj =
      pid != null
        ? DB.projects.find(function (x) {
            return x.id === Number(pid);
          })
        : null;
    if (!proj) return "Pick the project this task belongs to";
    var newMs = opts.newMilestone && opts.newMilestone.title;
    var ms =
      !newMs && opts.milestoneId != null && opts.milestoneId !== ""
        ? DB.milestones.find(function (x) {
            return x.id === Number(opts.milestoneId) && x.projectId === proj.id;
          })
        : null;
    if (!newMs && !ms)
      return opts.milestoneId != null && opts.milestoneId !== ""
        ? "That milestone is not in " + proj.name
        : "Pick a milestone or create a new one";
    var newDel = opts.newDeliverable && opts.newDeliverable.title;
    if (newDel) return null;
    if (opts.deliverableId == null || opts.deliverableId === "")
      return "Pick a deliverable or create a new one";
    if (
      newMs ||
      !DB.deliverables.some(function (x) {
        return x.id === Number(opts.deliverableId) && x.milestoneId === ms.id;
      })
    )
      return (
        "That deliverable is not in " + (ms ? ms.title : "the new milestone")
      );
    return null;
  }
  function selfPlaceLabel(d, opts) {
    if (opts.mode === "APPROVE_ONLY") {
      var pr =
        opts.projectId != null && opts.projectId !== ""
          ? DB.projects.find(function (x) {
              return x.id === Number(opts.projectId);
            })
          : null;
      return (
        (pr ? pr.name + " — " : "") + "no milestone, paid by your hourly rate"
      );
    }
    var p = DB.projects.find(function (x) {
      return (
        x.id ===
        Number(
          opts.projectId != null && opts.projectId !== ""
            ? opts.projectId
            : d.projectId,
        )
      );
    });
    var m =
      opts.newMilestone && opts.newMilestone.title
        ? { title: opts.newMilestone.title }
        : DB.milestones.find(function (x) {
            return x.id === Number(opts.milestoneId);
          });
    var dl =
      opts.newDeliverable && opts.newDeliverable.title
        ? { title: opts.newDeliverable.title }
        : DB.deliverables.find(function (x) {
            return x.id === Number(opts.deliverableId);
          });
    return [p && p.name, m && m.title, dl && dl.title]
      .filter(Boolean)
      .join(" › ");
  }
  function selfFmtSecs(s) {
    s = Number(s) || 0;
    var h = Math.floor(s / 3600),
      m = Math.round((s % 3600) / 60);
    return h ? h + "h" + (m ? " " + m + "m" : "") : m + "m";
  }
  function selfFmtDay(iso) {
    return iso
      ? new Date(iso).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
        })
      : "no deadline";
  }
  function selfAskText(ask, o, d) {
    var bits = [];
    if (ask.estimateSecs)
      bits.push(
        "time " +
          selfFmtSecs(ask.estimateSecs) +
          " (you gave " +
          selfFmtSecs(o.estimateSecs || d.estimateSecs) +
          ")",
      );
    if (ask.dueAt)
      bits.push(
        "deadline " +
          selfFmtDay(ask.dueAt) +
          " (you gave " +
          selfFmtDay(o.dueAt || d.dueAt) +
          ")",
      );
    return "asks for " + bits.join(" and ");
  }
  function selfNego(d, e) {
    if (!Array.isArray(d.selfNego)) d.selfNego = [];
    d.selfNego.push(Object.assign({ at: new Date().toISOString() }, e));
  }
  /* admin changed the task: send it to the employee to accept or appeal */
  function sendSelfOffer(d, opts, changes) {
    var keep = {};
    [
      "mode",
      "projectId",
      "milestoneId",
      "newMilestone",
      "deliverableId",
      "newDeliverable",
      "title",
      "estimateSecs",
      "dueAt",
      "priority",
      "description",
    ].forEach(function (k) {
      if (opts[k] !== undefined && opts[k] !== "") keep[k] = opts[k];
    });
    keep.mode = keep.mode === "APPROVE_ONLY" ? "APPROVE_ONLY" : "PLACE";
    if (keep.priority) keep.priority = S.normPriority(keep.priority);
    if (keep.estimateSecs != null)
      keep.estimateSecs = Math.round(Number(keep.estimateSecs)) || undefined;
    /* the offer is a full picture: fields the admin did not touch keep the employee's values */
    var want = selfWant(d);
    ["title", "estimateSecs", "dueAt", "priority", "description"].forEach(
      function (k) {
        if (keep[k] == null || keep[k] === "") keep[k] = want[k];
      },
    );
    d.selfApproval = "CHANGED";
    d.selfOffer = {
      opts: keep,
      changes: changes,
      place: selfPlaceLabel(d, keep),
      at: new Date().toISOString(),
      round: ((d.selfOffer && d.selfOffer.round) || 0) + 1,
    };
    d.selfAppeal = null;
    d.selfAppealNote = null;
    selfNego(d, { by: "ADMIN", type: "OFFER", changes: changes });
    var txt = [];
    if (changes.title) txt.push("title");
    if (changes.estimateSecs)
      txt.push(
        "time " +
          selfFmtSecs(changes.estimateSecs.from) +
          " → " +
          selfFmtSecs(changes.estimateSecs.to),
      );
    if (changes.dueAt)
      txt.push(
        "deadline " +
          selfFmtDay(changes.dueAt.from) +
          " → " +
          selfFmtDay(changes.dueAt.to),
      );
    if (changes.priority)
      txt.push("priority " + String(changes.priority.to).toLowerCase());
    if (changes.description) txt.push("description");
    (d.assigneeIds || []).forEach(function (aid) {
      notify(
        aid,
        "INFO",
        "The admin changed your task",
        '"' +
          keep.title +
          '": ' +
          txt.join(", ") +
          (d.selfDone
            ? ". Accept to get it approved as completed work, or appeal with a reason."
            : ". Accept to start, or appeal with a reason."),
        "DELIVERABLE",
        d.id,
      );
    });
    logActivity(
      "✏️",
      "#EFF6FF",
      "Self task <strong>" +
        U.esc(keep.title) +
        "</strong> changed and sent to the employee",
    );
    return d;
  }

  /* approve for real: apply the agreed values and place the task */
  /* A self task sent as "already completed": the time the employee spent is
     saved as a manual time entry, so hours, pay and reports count it. */
  /* the moment the work was finished: the completion date the employee gave
     (end of that working day), never later than now */
  /* on time = the employee finished (submitted, or the "completed on" date
     of an already-done task) on or before the END of the due date. The
     admin's approval time does not count against the employee. */
  function S_onTime(d, approvedAt) {
    if (!d || !d.dueAt) return true;
    var fin = null;
    if (d.selfDone && d.selfDoneOn)
      fin = new Date(String(d.selfDoneOn).slice(0, 10) + "T12:00:00");
    if (!fin || isNaN(fin)) {
      var subs = (d.timeline || []).filter(function (t) {
        return t.type === "submit";
      });
      var f =
        d.submittedAt ||
        (subs.length ? subs[subs.length - 1].time : null) ||
        approvedAt;
      if (!f) return true;
      fin = new Date(f);
    }
    var end = new Date(d.dueAt);
    end.setHours(23, 59, 59, 999);
    return fin <= end;
  }
  function doneMoment(d) {
    var on = d && d.selfDoneOn ? String(d.selfDoneOn).slice(0, 10) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) return new Date();
    var t = new Date(on + "T18:00:00");
    return isNaN(t) || t > new Date() ? new Date() : t;
  }
  /* approved "already completed" work is added to the work hours of the
     day it was done (its attendance record), even when the admin approves
     it days later. Kept apart in doneSecs so duty time is not inflated. */
  function creditDoneWork(employeeId, dayIso, secs, deliverableId) {
    var att = (DB.attendance || []).find(function (a) {
      return a.employeeId === employeeId && a.date === dayIso;
    });
    if (!att || !(secs > 0)) return false;
    att.activeSecs = (att.activeSecs || 0) + secs;
    att.doneSecs = (att.doneSecs || 0) + secs;
    if (deliverableId != null) {
      if (!att.perDeliverableSecs) att.perDeliverableSecs = {};
      att.perDeliverableSecs[deliverableId] =
        (att.perDeliverableSecs[deliverableId] || 0) + secs;
    }
    return true;
  }
  function addDoneWork(
    employeeId,
    deliverableId,
    subtaskId,
    secs,
    when,
    workDate,
  ) {
    secs = Math.max(0, Math.round(Number(secs) || 0));
    if (!secs) return 0;
    var end = when || new Date(),
      start = new Date(end.getTime() - secs * 1000);
    var e = S.Shape.timeEntry({
      id: U.newId("te"),
      employeeId: employeeId,
      deliverableId: deliverableId,
      subtaskId: subtaskId != null ? subtaskId : null,
      startedAt: start.toISOString(),
      endedAt: end.toISOString(),
      source: "MANUAL",
    });
    e.note = "Work already done (self task sent as completed)";
    e.workDate = /^\d{4}-\d{2}-\d{2}$/.test(String(workDate || ""))
      ? String(workDate)
      : U.isoDate(end);
    DB.timeEntries.push(e);
    e.credited = creditDoneWork(employeeId, e.workDate, secs, deliverableId);
    return secs;
  }
  /* ── Hourly pay for approved project work ────────────────────────────────
     A task that is not piece-rate is paid by the hourly rate when the admin
     approves it: the ASSIGNED time (the person's share of it), in full even
     when the work was finished sooner — no assigned time → the time logged.
     A smaller task inside a deliverable pays its own assigned time when its
     completion is approved; the deliverable then only tops up to its own
     assigned time, so the same hours are never paid twice. Work inside a
     milestone that has milestone pay is paid by that instead. */
  function hourlyEligible(d) {
    if (!d || d.pricingMode === "PIECE") return false;
    if (d.origin === "SELF" && d.selfStandalone) return false; // has its own rule
    var m =
      d.milestoneId != null
        ? DB.milestones.find(function (x) {
            return x.id === d.milestoneId;
          })
        : null;
    if (m && Number(m.payPaise) > 0) return false;
    return true;
  }
  function hourlyPaidSecs(empId, delId) {
    return (DB.walletEntries || []).reduce(function (t, w) {
      if (w.type !== "TASK_CREDIT" || w.employeeId !== empId) return t;
      if (
        String(w.deliverableId) !== String(delId) ||
        !w.meta ||
        !w.meta.hourly
      )
        return t;
      return (
        t +
        (Number(w.meta.paidSecs != null ? w.meta.paidSecs : w.meta.secs) || 0)
      );
    }, 0);
  }
  function hourlyTarget(empId, d) {
    var own = 0;
    if (d.status === "DONE" && (d.assigneeIds || []).indexOf(empId) >= 0) {
      var n = Math.max(1, (d.assigneeIds || []).length);
      own = (d.estimateSecs > 0 ? d.estimateSecs : d.loggedSecs || 0) / n;
    }
    var subs = 0;
    DB.subtasks.forEach(function (s) {
      if (s.deliverableId !== d.id || s.assigneeId !== empId) return;
      /* only work whose completion the ADMIN approved is paid */
      if (s.status !== "DONE" || !s.payApproved) return;
      subs += s.estimateSecs > 0 ? s.estimateSecs : s.loggedSecs || 0;
    });
    return Math.round(Math.max(own, subs));
  }
  /* day = the day the work was finished (pay lands on that day, not on the
     approval day). Not given: the task's own finish day. */
  function payHourly(d, empIds, title, day) {
    if (!hourlyEligible(d)) return 0;
    if (!DB.walletEntries) DB.walletEntries = [];
    var total = 0,
      seen = {};
    var today = U.isoDate(new Date());
    var payOn = (day ? U.isoDate(day) : title ? "" : U.workDayOf(d)) || today;
    if (payOn > today) payOn = today;
    (empIds || []).forEach(function (aid) {
      if (aid == null || seen[aid]) return;
      seen[aid] = true;
      var he = DB.employees.find(function (x) {
        return x.id === aid;
      });
      var rate = he ? he.costPerHourPaise || 0 : 0;
      var secs = hourlyTarget(aid, d) - hourlyPaidSecs(aid, d.id);
      if (secs < 60 || rate <= 0) return;
      var amt = Math.round((secs / 3600) * rate);
      if (amt <= 0) return;
      total += amt;
      var fixed = d.estimateSecs > 0 || !!title;
      DB.walletEntries.unshift({
        id: U.newId("w"),
        employeeId: aid,
        deliverableId: d.id,
        projectId: d.projectId,
        type: "TASK_CREDIT",
        amountPaise: amt,
        why:
          '"' +
          (title || d.title) +
          '" approved \u2014 ' +
          S.TIME.fmtShort(secs) +
          (fixed ? " assigned time" : "") +
          " \u00d7 " +
          U.fmtRupee(rate).replace(".00", "") +
          "/hr",
        createdAt: new Date().toISOString(),
        meta: {
          hourly: true,
          paidSecs: secs,
          secs: secs,
          ratePaise: rate,
          fixed: fixed,
          loggedSecs: d.loggedSecs || 0,
          date: payOn,
        },
      });
    });
    return total;
  }
  /* everything paid by the hourly rate for one deliverable (all people) */
  function hourlyPaidOn(d) {
    var secs = 0,
      amt = 0;
    (DB.walletEntries || []).forEach(function (w) {
      if (
        w.type !== "TASK_CREDIT" ||
        String(w.deliverableId) !== String(d.id) ||
        !w.meta ||
        !w.meta.hourly
      )
        return;
      secs +=
        Number(w.meta.paidSecs != null ? w.meta.paidSecs : w.meta.secs) || 0;
      amt += w.amountPaise || 0;
    });
    return { secs: secs, amountPaise: amt };
  }

  function finalizeSelf(d, opts, how) {
    opts = opts || {};
    var mode = opts.mode === "APPROVE_ONLY" ? "APPROVE_ONLY" : "PLACE";
    var bad = selfCheckPlace(d, opts);
    if (bad) {
      /* the place chosen earlier is gone: the agreed values stay, the admin places it again */
      if (d.selfApproval === "CHANGED" || d.selfApproval === "APPEAL") {
        ["title", "estimateSecs", "dueAt", "priority", "description"].forEach(
          function (k) {
            if (opts[k] != null && opts[k] !== "") d[k] = opts[k];
          },
        );
        d.selfApproval = "PENDING";
        d.selfOffer = null;
        d.selfAppeal = null;
        notify(
          DB.adminUser.id,
          "REVIEW",
          "Place the self task again",
          '"' +
            d.title +
            '" was agreed, but ' +
            bad.toLowerCase() +
            ". Approve it again.",
          "DELIVERABLE",
          d.id,
        );
        return fail(
          "Agreed ✓ — but the admin has to pick the place again (" +
            bad +
            "). They were told.",
          "VALIDATION",
        );
      }
      return fail(bad, "VALIDATION");
    }
    if (opts.description != null) d.description = String(opts.description);
    d.selfOffer = null;
    d.selfAppeal = null;
    d.selfAppealNote = null;
    var pid =
      opts.projectId != null && opts.projectId !== ""
        ? Number(opts.projectId)
        : d.projectId;
    var proj =
      pid != null
        ? DB.projects.find(function (x) {
            return x.id === Number(pid);
          })
        : null;
    if (mode === "PLACE" && !proj)
      return fail("Pick the project this task belongs to", "VALIDATION");
    if (opts.title && String(opts.title).trim())
      d.title = String(opts.title).trim();
    if (Number(opts.estimateSecs) > 0)
      d.estimateSecs = Math.round(Number(opts.estimateSecs));
    if (opts.dueAt) d.dueAt = opts.dueAt;
    if (opts.priority) d.priority = S.normPriority(opts.priority);
    var emps = (d.assigneeIds || []).slice();
    var stamp = new Date().toISOString();
    function addToProject(pr) {
      if (!pr) return;
      emps.forEach(function (aid) {
        if ((pr.memberIds || []).indexOf(aid) < 0)
          pr.memberIds = (pr.memberIds || []).concat(aid);
      });
    }

    if (mode === "APPROVE_ONLY") {
      d.projectId = proj ? proj.id : null;
      d.milestoneId = null;
      d.selfApproval = "APPROVED";
      d.selfStandalone = true; // paid by the hourly rate
      d.pricingMode = "HOURLY";
      d.pricePaise = 0;
      d.status = "TODO";
      d.approvalState = null;
      d.rejectionReason = null;
      if (!d.timeline) d.timeline = [];
      d.timeline.push({
        type: "approve",
        text:
          "Approved by Admin \u2014 paid by the hourly rate" +
          (how ? " (" + how + ")" : ""),
        time: stamp,
      });
      addToProject(proj);
      if (d.selfDone) {
        /* sent as already completed: the work is approved and finished */
        var doneAt = doneMoment(d);
        var doneSecs = addDoneWork(
          emps[0],
          d.id,
          null,
          d.estimateSecs,
          doneAt,
          d.selfDoneOn,
        );
        d.loggedSecs = (d.loggedSecs || 0) + doneSecs;
        d.status = "IN_REVIEW";
        d.approvalState = "PENDING";
        d.submittedBy = emps[0];
        d.submittedAt = stamp;
        DataAPI.approveDeliverable(d.id, "Completed work approved");
        d.completedAt = doneAt.toISOString(); // the day the work was really finished
        logActivity(
          "\u2705",
          "#ECFDF5",
          "Completed self task <strong>" +
            U.esc(d.title) +
            "</strong> approved",
        );
        return ok(clone(d));
      }
      emps.forEach(function (aid) {
        notify(
          aid,
          "APPROVED",
          "Self task approved",
          '"' +
            d.title +
            '" is approved. You can start it now \u2014 it is paid by your hourly rate.',
          "DELIVERABLE",
          d.id,
        );
      });
      logActivity(
        "\u2705",
        "#ECFDF5",
        "Self task <strong>" + U.esc(d.title) + "</strong> approved (hourly)",
      );
      return ok(clone(d));
    }

    /* PLACE: milestone (existing or new) */
    var ms = null;
    if (opts.newMilestone && opts.newMilestone.title) {
      var maxMs = DB.milestones.reduce(function (a, x) {
        return Math.max(a, x.id);
      }, 1000);
      var sort =
        DB.milestones.filter(function (x) {
          return x.projectId === proj.id;
        }).length + 1;
      ms = S.Shape.milestone({
        id: maxMs + 1,
        projectId: proj.id,
        title: String(opts.newMilestone.title).trim(),
        dueDate: opts.newMilestone.dueDate || null,
        status: "IN_PROGRESS",
        sortOrder: sort,
        billable: proj.projectType !== "HOME",
      });
      DB.milestones.push(ms);
      logActivity(
        "\uD83C\uDFAF",
        "#FFFBEB",
        "Milestone <strong>" + U.esc(ms.title) + "</strong> created",
      );
    } else if (opts.milestoneId != null && opts.milestoneId !== "") {
      ms = DB.milestones.find(function (x) {
        return x.id === Number(opts.milestoneId) && x.projectId === proj.id;
      });
      if (!ms)
        return fail("That milestone is not in " + proj.name, "VALIDATION");
    }
    if (!ms) return fail("Pick a milestone or create a new one", "VALIDATION");

    /* deliverable (existing in that milestone, or new) */
    var parent = null;
    if (opts.newDeliverable && opts.newDeliverable.title) {
      var maxD = DB.deliverables.reduce(function (a, x) {
        return Math.max(a, Number(x.id) || 0);
      }, 5000);
      var seed = {
        id: maxD + 1,
        createdAt: stamp,
        projectId: proj.id,
        milestoneId: ms.id,
        title: String(opts.newDeliverable.title).trim(),
        description: "",
        priority: d.priority,
        assigneeIds: emps,
        createdById: DB.adminUser.id,
        origin: "ADMIN",
        status: "TODO",
        dueAt: d.dueAt,
        estimateSecs: d.estimateSecs || 0,
        pricingMode: "HOURLY",
        pricePaise: 0,
      };
      parent = S.Shape.deliverable(seed);
      parent.timeline.push({
        type: "assign",
        text: "Created by Admin for an approved self task",
        time: stamp,
      });
      DB.deliverables.push(parent);
      if (root.Wallet) root.Wallet.onDeliverableCreated(parent, seed);
    } else if (opts.deliverableId != null && opts.deliverableId !== "") {
      parent = DB.deliverables.find(function (x) {
        return x.id === Number(opts.deliverableId) && x.milestoneId === ms.id;
      });
      if (!parent)
        return fail("That deliverable is not in " + ms.title, "VALIDATION");
    }
    if (!parent)
      return fail("Pick a deliverable or create a new one", "VALIDATION");

    /* the self task becomes a task inside the deliverable */
    var maxS = DB.subtasks.reduce(function (a, x) {
      return Math.max(a, Number(x.id) || 0);
    }, 6000);
    var st = S.Shape.subtask({
      id: maxS + 1,
      deliverableId: parent.id,
      title: d.title,
      description: d.description || "",
      priority: d.priority,
      assigneeId: emps[0],
      createdById: d.createdById != null ? d.createdById : emps[0],
      origin: "SELF",
      status: "TODO",
      approvalState: "APPROVED",
      estimateSecs: d.estimateSecs || 0,
      createdAt: d.createdAt || stamp,
    });
    if (!st.timeline) st.timeline = [];
    st.timeline.push({
      type: "approve",
      text:
        "Approved by Admin \u2014 added to " +
        parent.title +
        (how ? " (" + how + ")" : ""),
      time: stamp,
    });
    DB.subtasks.push(st);
    if (d.dueAt && !st.dueAt) st.dueAt = d.dueAt;
    var wasDone = !!d.selfDone;
    if (wasDone) {
      /* sent as already completed: the task is added as finished work */
      var dAt = doneMoment(d);
      var dSecs = addDoneWork(
        st.assigneeId,
        parent.id,
        st.id,
        st.estimateSecs,
        dAt,
        d.selfDoneOn,
      );
      st.loggedSecs = (st.loggedSecs || 0) + dSecs;
      parent.loggedSecs = (parent.loggedSecs || 0) + dSecs;
      st.status = "DONE";
      st.approvalState = "APPROVED";
      st.completedAt = dAt.toISOString();
      st.timeline.push({
        type: "approve",
        text: "Completed work approved by Admin",
        time: stamp,
      });
      st.payApproved = true;
      payHourly(
        parent,
        [st.assigneeId],
        st.title,
        U.workDayOf(d) || U.isoDate(dAt),
      );
    }
    /* the waiting self task is replaced by the task above */
    DB.deliverables = DB.deliverables.filter(function (x) {
      return x.id !== d.id;
    });
    DB.notifications.forEach(function (n) {
      if (
        n.entityType === "DELIVERABLE" &&
        String(n.entityId) === String(d.id)
      ) {
        n.entityType = "SUBTASK";
        n.entityId = st.id;
      }
    });
    addToProject(proj);
    emps.forEach(function (aid) {
      notify(
        aid,
        "APPROVED",
        wasDone ? "Completed work approved" : "Self task approved",
        '"' +
          st.title +
          '" was added to ' +
          proj.name +
          " \u203A " +
          ms.title +
          " \u203A " +
          parent.title +
          (wasDone ? " as completed work." : ". You can start it now."),
        "SUBTASK",
        st.id,
      );
    });
    logActivity(
      "\u2705",
      "#ECFDF5",
      "Self task <strong>" +
        U.esc(st.title) +
        "</strong> added to <strong>" +
        U.esc(parent.title) +
        "</strong>",
    );
    return ok({
      placed: true,
      subtaskId: st.id,
      deliverableId: parent.id,
      milestoneId: ms.id,
      projectId: proj.id,
      title: st.title,
    });
  }

  /* ── Persistence ─────────────────────────────────────────────────────── */
  function load() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.version === 1) return migrate(parsed);
      }
    } catch (e) {}
    return freshDB();
  }

  function migrate(db) {
    var v = db.schemaVersion || 1;
    if (v < 2) {
      db.deliverables.forEach(function (d) {
        if (!d.pricingMode) d.pricingMode = "HOURLY";
        if (d.pricePaise == null) d.pricePaise = 0;
        if (d.reworkCount == null) d.reworkCount = 0;
      });
      if (!db.walletEntries) db.walletEntries = [];
      if (!db.disputes) db.disputes = [];
      if (!db.outbox) db.outbox = [];
      v = 2;
    }
    if (v < 3) {
      var taken = [];
      db.employees.forEach(function (e) {
        if (!e.username) e.username = U.usernameFrom(e.name, taken);
        taken.push(e.username);
        if (!e.passHash) {
          e.passHash = U.hashPass("oment123");
          e.mustChangePass = true;
        }
        if (e.address === undefined) e.address = "";
      });
      if (db.payPolicy && db.payPolicy.showMoneyToEmployees === undefined)
        db.payPolicy.showMoneyToEmployees = false;
      v = 3;
    }
    if (v < 4) {
      db.employees.forEach(function (e) {
        if (e.hoursPerDay === undefined) e.hoursPerDay = 8;
        if (e.monthlySalaryPaise === undefined || !e.monthlySalaryPaise) {
          e.monthlySalaryPaise = e.costPerHourPaise
            ? e.costPerHourPaise * U.WORKING_DAYS_PER_MONTH * 8
            : 0;
        }
        if (e.monthlySalaryPaise > 0 && !e.costPerHourPaise) {
          e.costPerHourPaise = U.hourlyCostFromSalary(
            e.monthlySalaryPaise,
            e.hoursPerDay,
          );
        }
      });
      v = 4;
    }
    if (v < 5) {
      (db.deliverables || []).forEach(function (d) {
        if (d.origin !== "SELF" || d.selfApproval) return;
        var noWork =
          !(Number(d.loggedSecs) > 0) && !(d.submissionFiles || []).length;
        if (
          d.status === "IN_REVIEW" &&
          String(d.approvalState || "").toUpperCase() === "PENDING" &&
          noWork
        ) {
          d.status = "TODO";
          d.approvalState = null;
          d.selfApproval = "PENDING";
        }
      });
      v = 5;
    }
    if (v < 6) {
      /* tasks used to be created as "In Progress" by default. If nobody ever
         worked on one (no time, no running timer), it is really "Not started". */
      var running = {};
      (db.timeEntries || []).forEach(function (t) {
        if (!t.endedAt) {
          running["d" + t.deliverableId] = true;
          if (t.subtaskId != null) running["s" + t.subtaskId] = true;
        }
      });
      var subWork = {};
      (db.subtasks || []).forEach(function (st) {
        if (Number(st.loggedSecs) > 0) subWork[st.deliverableId] = true;
      });
      (db.deliverables || []).forEach(function (d) {
        if (
          d.status === "IN_PROGRESS" &&
          !(Number(d.loggedSecs) > 0) &&
          !running["d" + d.id] &&
          !subWork[d.id]
        )
          d.status = "TODO";
      });
      (db.subtasks || []).forEach(function (st) {
        if (
          st.status === "IN_PROGRESS" &&
          !(Number(st.loggedSecs) > 0) &&
          !running["s" + st.id]
        )
          st.status = "TODO";
      });
      v = 6;
    }
    if (v < 7) {
      /* default shift is now 9:45 AM – 6:30 PM (it was 9:30) */
      if (
        db.hrPolicy &&
        (!db.hrPolicy.shiftStart || db.hrPolicy.shiftStart === "09:30")
      )
        db.hrPolicy.shiftStart = "09:45";
      if (db.hrPolicy && !db.hrPolicy.shiftEnd) db.hrPolicy.shiftEnd = "18:30";
      v = 7;
    }
    if (v < 8) {
      /* hours per day comes from the shift */
      (db.employees || []).forEach(function (e) {
        if (!e.shiftStart || !e.shiftEnd) return;
        e.hoursPerDay = shiftHours(e.shiftStart, e.shiftEnd);
        if (!e.rateManual && e.monthlySalaryPaise > 0)
          e.costPerHourPaise = U.hourlyCostFromSalary(
            e.monthlySalaryPaise,
            e.hoursPerDay,
          );
      });
      v = 8;
    }
    if (v < 9) {
      /* the product is now called Corecace: rename the old name where it
         was used as the company name (nothing else changes) */
      [db.settings, db.company].forEach(function (o) {
        if (!o) return;
        ["companyName", "name", "legalName"].forEach(function (k) {
          if (typeof o[k] === "string" && /\bOment\b/.test(o[k]))
            o[k] = o[k].replace(/\bOment\b/g, "Corecace");
        });
      });
      v = 9;
    }
    if (v < 10) {
      /* undo the double count: stopping a task timer used to add its time to
         the day although the app had already reported it. Where a day holds
         up to twice its timer time, set it back to the timer time. */
      (db.attendance || []).forEach(function (a) {
        if (!(a.activeSecs > 0)) return;
        var tm = timerSecsOn(a.employeeId, a.date, null, db.timeEntries);
        if (!(tm.total > 0)) return;
        if (
          a.activeSecs > tm.total + 60 &&
          a.activeSecs <= tm.total * 2 + 300
        ) {
          a.activeSecs = tm.total;
          Object.keys(a.perDeliverableSecs || {}).forEach(function (k) {
            var t = tm.per[k] || 0;
            if (
              t > 0 &&
              a.perDeliverableSecs[k] > t + 60 &&
              a.perDeliverableSecs[k] <= t * 2 + 300
            )
              a.perDeliverableSecs[k] = t;
          });
        }
      });
      v = 10;
    }
    if (v < 11) {
      /* every chat message gets an id (needed to delete one message) */
      (db.conversations || []).forEach(function (c) {
        (c.msgs || []).forEach(function (m, i) {
          if (!m.id) m.id = "m_" + c.id + "_" + i;
        });
      });
      v = 11;
    }
    if (v < 12) {
      /* approved "already completed" work now counts in the work hours of
         the day it was done. Older entries get their day; that day is set
         to at least its timers + that work (never added twice). */
      var touched = {};
      (db.timeEntries || []).forEach(function (t) {
        if (t.source !== "MANUAL" || t.workDate || !t.endedAt) return;
        var dl = (db.deliverables || []).find(function (x) {
          return x.id === t.deliverableId;
        });
        t.workDate =
          dl &&
          dl.selfDone &&
          /^\d{4}-\d{2}-\d{2}$/.test(String(dl.selfDoneOn || ""))
            ? String(dl.selfDoneOn)
            : U.isoDate(new Date(t.endedAt));
        touched[t.employeeId + "|" + t.workDate] = true;
      });
      Object.keys(touched).forEach(function (k) {
        var p = k.split("|"),
          emp = Number(p[0]),
          day = p[1];
        var a = (db.attendance || []).find(function (x) {
          return x.employeeId === emp && x.date === day;
        });
        if (!a) return;
        var tm = timerSecsOn(emp, day, null, db.timeEntries),
          done = 0;
        (db.timeEntries || []).forEach(function (t) {
          if (
            t.source === "MANUAL" &&
            t.employeeId === emp &&
            t.workDate === day &&
            t.endedAt
          ) {
            done += Math.max(
              0,
              Math.floor(
                (Date.parse(t.endedAt) - Date.parse(t.startedAt)) / 1000,
              ),
            );
            t.credited = true;
          }
        });
        a.activeSecs = Math.max(a.activeSecs || 0, tm.total);
        a.doneSecs = done;
        if (!a.perDeliverableSecs) a.perDeliverableSecs = {};
        Object.keys(tm.per).forEach(function (id) {
          a.perDeliverableSecs[id] = Math.max(
            a.perDeliverableSecs[id] || 0,
            tm.per[id],
          );
        });
      });
      v = 12;
    }
    if (v < 13) {
      /* one-time repair: a shift saved with AM/PM wrong (10 AM \u2013 7 AM = 21h,
         counted as 16h) cut the salary-based hourly rate (\u20b99000 \u2192 \u20b921.63/hr
         instead of \u20b939.56/hr). Fix the shift, the hours per day and the rate,
         then add the missing money for every task paid at the wrong rate \u2014
         as new pay lines on the same day (old lines are never changed). */
      var pol = db.hrPolicy || {};
      var okLen = function (a, b) {
        var m = a && b ? shiftLen(a, b) : 0;
        return m >= 60 && m <= 14 * 60;
      };
      var ensW = db.walletEntries || (db.walletEntries = []);
      var fixed = {};
      ensW.forEach(function (w) {
        if (w.meta && w.meta.rateFixOf) fixed[w.meta.rateFixOf] = 1;
      });
      var hm = function (h, m) {
        return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
      };
      /* the company's default office timing, same mistake */
      if (
        pol.shiftStart &&
        pol.shiftEnd &&
        !okLen(pol.shiftStart, pol.shiftEnd)
      ) {
        var py = String(pol.shiftEnd).split(":"),
          ppm = +py[0] < 12 ? hm(+py[0] + 12, +py[1]) : null;
        if (ppm && okLen(pol.shiftStart, ppm)) pol.shiftEnd = ppm;
      }
      (db.employees || []).forEach(function (e) {
        var hpd0 = Number(e.hoursPerDay) || 8;
        if (e.shiftStart && e.shiftEnd && !okLen(e.shiftStart, e.shiftEnd)) {
          var y = String(e.shiftEnd).split(":"),
            eh = +y[0],
            em = +y[1];
          var pm = eh < 12 ? hm(eh + 12, em) : null;
          if (pm && okLen(e.shiftStart, pm))
            e.shiftEnd = pm; // 7 AM \u2192 7 PM
          else if (okLen(pol.shiftStart, pol.shiftEnd)) {
            e.shiftStart = pol.shiftStart;
            e.shiftEnd = pol.shiftEnd;
          }
        }
        if (e.shiftStart && e.shiftEnd && okLen(e.shiftStart, e.shiftEnd))
          e.hoursPerDay = shiftHours(e.shiftStart, e.shiftEnd);
        else if (hpd0 > 14)
          e.hoursPerDay = okLen(pol.shiftStart, pol.shiftEnd)
            ? shiftHours(pol.shiftStart, pol.shiftEnd)
            : 8;
        var sal = Number(e.monthlySalaryPaise) || 0;
        if (e.rateManual || sal <= 0) return;
        var good = U.hourlyCostFromSalary(sal, e.hoursPerDay);
        if (!(good > 0)) return;
        e.costPerHourPaise = good;
        /* task pay worked out from more than 14 hours a day = the wrong rate */
        var adds = [];
        ensW.forEach(function (w) {
          if (w.employeeId !== e.id || w.type !== "TASK_CREDIT" || fixed[w.id])
            return;
          var m = w.meta || {};
          if (
            !m.hourly ||
            m.rateFixOf ||
            !(m.ratePaise > 0) ||
            !(w.amountPaise > 0)
          )
            return;
          if (sal / (U.WORKING_DAYS_PER_MONTH * m.ratePaise) <= 14.5) return; // that rate was right
          if (m.ratePaise >= good) return;
          var add =
            Math.round((w.amountPaise * good) / m.ratePaise) - w.amountPaise;
          if (add <= 0) return;
          var dl = (db.deliverables || []).find(function (x) {
            return String(x.id) === String(w.deliverableId);
          });
          var day = U.payDay(w, db.deliverables || []);
          var title =
            (String(w.why || "").match(/^"([^"]+)"/) || [])[1] ||
            (dl ? dl.title : "Task");
          adds.push({
            id: U.newId("w"),
            employeeId: e.id,
            deliverableId: w.deliverableId,
            projectId: w.projectId,
            type: "TASK_CREDIT",
            amountPaise: add,
            why:
              '"' +
              title +
              '" \u2014 hourly rate corrected (' +
              U.fmtRupee(m.ratePaise) +
              " \u2192 " +
              U.fmtRupee(good) +
              "/hr)",
            createdAt: new Date().toISOString(),
            meta: {
              hourly: true,
              rateFixOf: w.id,
              paidSecs: 0,
              secs: 0,
              ratePaise: good,
              oldRatePaise: m.ratePaise,
              date: day,
            },
          });
          fixed[w.id] = 1;
        });
        adds.forEach(function (x) {
          ensW.unshift(x);
        });
        if (adds.length && db.notifications) {
          var tot = adds.reduce(function (t, x) {
            return t + x.amountPaise;
          }, 0);
          db.notifications.unshift({
            id: U.newId("n"),
            recipientId: e.id,
            kind: "APPROVED",
            title:
              "Hourly rate corrected \u2014 " +
              U.fmtRupee(tot).replace(".00", "") +
              " added",
            body: "Some tasks were paid at a lower rate because the shift time was saved wrong. The difference is added to your earnings on the same days.",
            entityType: "WALLET",
            entityId: null,
            read: false,
            createdAt: new Date().toISOString(),
          });
        }
      });
      v = 13;
    }
    db.schemaVersion = v;
    return db;
  }

  var _saveTimer = null,
    _dirty = false;

  function _writeNow() {
    _dirty = false;
    try {
      root.localStorage &&
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(DB));
    } catch (e) {
      console.warn("DataAPI: persistence failed (quota / private mode)", e);
    }
  }

  function save() {
    _dirty = true;
    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(_writeNow, 120);
  }

  function flush() {
    clearTimeout(_saveTimer);
    if (_dirty) _writeNow();
  }

  if (root.addEventListener) {
    root.addEventListener("beforeunload", flush);
    root.addEventListener("pagehide", flush);
    if (root.document) {
      root.document.addEventListener("visibilitychange", function () {
        if (root.document.visibilityState === "hidden") flush();
      });
    }
  }

  /* ── Promise helpers ─────────────────────────────────────────────────── */
  function ok(data) {
    save();
    if (!LATENCY) return Promise.resolve(data);
    return new Promise(function (res) {
      setTimeout(function () {
        res(data);
      }, LATENCY);
    });
  }
  function fail(msg, code) {
    var e = new Error(msg);
    e.code = code || "ERROR";
    return Promise.reject(e);
  }

  function list(arr) {
    return ok(clone(arr));
  }

  function findOr404(arr, id, what) {
    var row = arr.find(function (x) {
      return String(x.id) === String(id);
    });
    return row || null;
  }

  /* ── Invoice counter ─────────────────────────────────────────────────── */
  var _invCounter = null;
  function invCounter() {
    if (!_invCounter) {
      _invCounter = new U.InvoiceCounter({
        prefix: DB.settings.invoicePrefix,
      }).seedFrom(DB.invoices);
    }
    return _invCounter;
  }

  /* ── Activity + notification helpers ─────────────────────────────────── */
  function logActivity(icon, color, text) {
    DB.activity.unshift({
      icon: icon,
      color: color,
      text: text,
      at: new Date().toISOString(),
    });
    if (DB.activity.length > 80) DB.activity.length = 80;
  }
  function notify(recipientId, kind, title, body, entityType, entityId) {
    if (recipientId == null) return;
    DB.notifications.unshift({
      id: U.newId("n"),
      recipientId: recipientId,
      kind: kind,
      title: title,
      body: body,
      entityType: entityType || null,
      entityId: entityId || null,
      read: false,
      createdAt: new Date().toISOString(),
    });
  }

  /* ========================================================================
     PUBLIC API
     ======================================================================== */
  /* one place that builds an invoice (used by createInvoice + recurring plans) */
  function buildInvoice(payload) {
    if (!payload) return { error: "Invoice data is required" };
    if (!payload.clientName) return { error: "Client name is required" };
    if (!payload.lines || !payload.lines.length)
      return { error: "Add at least one line item" };
    var subtotal = payload.lines.reduce(function (s, l) {
      return s + Math.round((Number(l.qty) || 0) * (Number(l.ratePaise) || 0));
    }, 0);
    if (subtotal <= 0)
      return { error: "Invoice total must be greater than zero" };
    var gst = U.computeGst(
      subtotal,
      DB.settings.gstRate,
      DB.settings.stateCode,
      payload.placeOfSupply,
    );
    var invoice = S.Shape.invoice(
      Object.assign({}, payload, {
        id: U.newId("inv"),
        number: invCounter().next(),
        subtotalPaise: subtotal,
        cgstPaise: gst.cgstPaise,
        sgstPaise: gst.sgstPaise,
        igstPaise: gst.igstPaise,
        totalPaise: gst.totalPaise,
        status: payload.status || "DRAFT",
        issueDate: payload.issueDate || U.isoDate(new Date()),
      }),
    );
    DB.invoices.push(invoice);
    logActivity(
      "\uD83E\uDDFE",
      "#EFF6FF",
      "Invoice <strong>" +
        U.esc(invoice.number) +
        "</strong> created — " +
        U.fmtRupee(invoice.totalPaise),
    );
    return { invoice: invoice };
  }

  function recurList() {
    if (!Array.isArray(DB.recurringInvoices)) DB.recurringInvoices = [];
    return DB.recurringInvoices;
  }

  var FREQS = {
    WEEKLY: "week",
    MONTHLY: "month",
    QUARTERLY: "quarter",
    YEARLY: "year",
  };

  function checkPlan(p) {
    if (!p.clientName || !String(p.clientName).trim())
      return "Client name is required";
    if (!FREQS[String(p.frequency || "").toUpperCase()])
      return "Choose how often: weekly, monthly, quarterly or yearly";
    if (!p.lines || !p.lines.length) return "Add at least one line item";
    var sub = p.lines.reduce(function (s, l) {
      return s + Math.round((Number(l.qty) || 0) * (Number(l.ratePaise) || 0));
    }, 0);
    if (sub <= 0) return "The amount must be greater than zero";
    if (p.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(p.startDate))
      return "Start date is not valid";
    if (p.endDate && p.startDate && p.endDate < p.startDate)
      return "End date is before the start date";
    return null;
  }

  /* next date after `iso`, keeping the day of the start date (31 Jan → 28/29 Feb → 31 Mar) */
  function nextRunDate(iso, freq, anchorDay) {
    var d = new Date(iso + "T12:00:00");
    if (freq === "WEEKLY") {
      d.setDate(d.getDate() + 7);
      return U.isoDate(d);
    }
    var months = freq === "MONTHLY" ? 1 : freq === "QUARTERLY" ? 3 : 12;
    var y = d.getFullYear(),
      m = d.getMonth() + months;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    var last = new Date(y, m + 1, 0).getDate();
    return U.isoDate(
      new Date(y, m, Math.min(anchorDay || d.getDate(), last), 12),
    );
  }

  /* make the invoices that are due; returns [{planId, invoiceId, autoSend}] */
  function runRecurring(today, onlyId) {
    var made = [];
    recurList().forEach(function (p) {
      if (onlyId && String(p.id) !== String(onlyId)) return;
      var guard = 0;
      while (p.active && p.nextDate && p.nextDate <= today && guard++ < 24) {
        if (
          (p.endDate && p.nextDate > p.endDate) ||
          (p.maxCount && p.count >= p.maxCount)
        ) {
          p.active = false;
          p.status = "COMPLETED";
          break;
        }
        var due = new Date(p.nextDate + "T12:00:00");
        due.setDate(due.getDate() + (p.dueInDays == null ? 15 : p.dueInDays));
        var period = new Date(p.nextDate + "T12:00:00").toLocaleDateString(
          "en-IN",
          p.frequency === "WEEKLY"
            ? { day: "numeric", month: "short", year: "numeric" }
            : { month: "long", year: "numeric" },
        );
        var r = buildInvoice({
          clientName: p.clientName,
          clientEmail: p.clientEmail,
          clientGstin: p.clientGstin,
          placeOfSupply: p.placeOfSupply,
          projectId: p.projectId,
          milestoneId: null,
          subject: (p.subject || p.name) + " \u2014 " + period,
          lines: p.lines.map(function (l) {
            return Object.assign({}, l, {
              description: (l.description || p.name) + " (" + period + ")",
            });
          }),
          issueDate: p.nextDate,
          dueDate: U.isoDate(due),
          status: "DRAFT",
          notes:
            (p.notes ? p.notes + "\n" : "") +
            "Recurring " +
            p.frequency.toLowerCase() +
            " invoice" +
            (p.maxCount
              ? " (" + (p.count + 1) + " of " + p.maxCount + ")"
              : ""),
          recurringId: p.id,
        });
        if (r.error) break;
        p.count += 1;
        p.lastInvoiceId = r.invoice.id;
        p.invoiceIds = (p.invoiceIds || []).concat(r.invoice.id).slice(-60);
        p.lastRunAt = new Date().toISOString();
        made.push({
          planId: p.id,
          invoiceId: r.invoice.id,
          number: r.invoice.number,
          autoSend: !!p.autoSend && !!p.clientEmail,
        });
        p.nextDate = nextRunDate(
          p.nextDate,
          p.frequency,
          Number(String(p.startDate).slice(8, 10)),
        );
        if (
          (p.maxCount && p.count >= p.maxCount) ||
          (p.endDate && p.nextDate > p.endDate)
        ) {
          p.active = false;
          p.status = "COMPLETED";
        }
      }
    });
    return made;
  }

  /* ── recurring milestones ─────────────────────────────────────────────
     A monthly milestone makes a new copy of itself (same tasks, assignees,
     instruction files and pay) the day after its due date, e.g.
     "Social media \u2014 Nov 2026". Old months stay for history. It stops
     after the optional end date, or when the admin turns repeating off. */
  function normMsRecurrence(r, base) {
    if (!r || !r.frequency) return null;
    var freq = String(r.frequency).toUpperCase();
    if (freq !== "MONTHLY" && freq !== "DAILY") return null;
    var anchor =
      base && base.dueDate ? Number(String(base.dueDate).slice(8, 10)) : null;
    return {
      frequency: freq,
      endDate: r.endDate ? String(r.endDate).slice(0, 10) : null,
      active: r.active !== false,
      seriesId: r.seriesId != null ? r.seriesId : base ? base.id : null,
      index: Number(r.index) || 1,
      baseTitle: r.baseTitle || (base ? base.title : "") || "",
      anchorDay: Number(r.anchorDay) || anchor || null,
    };
  }
  function addMonthsIso(iso, n, anchorDay) {
    var d = new Date(String(iso).slice(0, 10) + "T12:00:00");
    if (isNaN(d)) return null;
    var y = d.getFullYear(),
      m = d.getMonth() + n;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    var last = new Date(y, m + 1, 0).getDate();
    return U.isoDate(
      new Date(y, m, Math.min(anchorDay || d.getDate(), last), 12),
    );
  }
  function msMonthLabel(iso, daily) {
    return new Date(String(iso).slice(0, 10) + "T12:00:00").toLocaleDateString(
      "en-IN",
      daily
        ? { day: "numeric", month: "short" }
        : { month: "short", year: "numeric" },
    );
  }
  function msSeries(m) {
    var sid = m.recurrence && m.recurrence.seriesId;
    if (sid == null) return [m];
    return DB.milestones.filter(function (x) {
      return x.recurrence && String(x.recurrence.seriesId) === String(sid);
    });
  }
  /* the latest milestone of each active series makes the next month's copy */
  function runRecurringMilestones(today) {
    var made = [],
      heads = {};
    DB.milestones.forEach(function (m) {
      var r = m.recurrence;
      if (!r || !r.active || r.seriesId == null) return;
      var k = String(r.seriesId);
      if (!heads[k] || (heads[k].recurrence.index || 1) < (r.index || 1))
        heads[k] = m;
    });
    Object.keys(heads).forEach(function (k) {
      var m = heads[k],
        guard = 0;
      while (
        m &&
        m.recurrence &&
        m.recurrence.active &&
        m.dueDate &&
        String(m.dueDate).slice(0, 10) < today &&
        guard++ < 12
      ) {
        var r = m.recurrence;
        var daily = r.frequency === "DAILY";
        var due;
        if (daily) {
          /* next day; if days were missed, make just today's copy (no pile of old days) */
          var nd = new Date(String(m.dueDate).slice(0, 10) + "T12:00:00");
          nd.setDate(nd.getDate() + 1);
          due = U.isoDate(nd);
          if (due < today) due = today;
        } else {
          due = addMonthsIso(m.dueDate, 1, r.anchorDay);
        }
        if (!due) break;
        if (r.endDate && due > r.endDate) {
          msSeries(m).forEach(function (x) {
            x.recurrence.active = false;
            x.recurrence.endedAt = today;
          });
          break;
        }
        if (
          !DB.projects.some(function (p) {
            return p.id === m.projectId;
          })
        )
          break;
        var maxId = DB.milestones.reduce(function (a, x) {
          return Math.max(a, x.id);
        }, 1000);
        var maxSort = DB.milestones
          .filter(function (x) {
            return x.projectId === m.projectId;
          })
          .reduce(function (a, x) {
            return Math.max(a, x.sortOrder || 0);
          }, 0);
        var src = clone(m);
        delete src.paySettledAt;
        delete src.paySettlement;
        delete src.recurrence;
        var nm = S.Shape.milestone(
          Object.assign(src, {
            id: maxId + 1,
            title:
              (r.baseTitle || m.title) + " \u2014 " + msMonthLabel(due, daily),
            status: "IN_PROGRESS",
            dueDate: due,
            sortOrder: maxSort + 1,
          }),
        );
        nm.recurrence = Object.assign({}, r, {
          index: (r.index || 1) + 1,
          prevId: m.id,
        });
        DB.milestones.push(nm);
        /* copy the admin's tasks (not the employees' own self tasks) */
        var shiftMs =
          Date.parse(due + "T00:00:00Z") -
          Date.parse(String(m.dueDate).slice(0, 10) + "T00:00:00Z");
        var copied = 0;
        DB.deliverables
          .filter(function (d) {
            return d.milestoneId === m.id && d.origin !== "SELF";
          })
          .forEach(function (d) {
            var people = (d.assigneeIds || []).filter(function (id) {
              var e = DB.employees.find(function (x) {
                return x.id === id;
              });
              return e && e.active !== false;
            });
            if (!people.length) return;
            var dueAt =
              d.dueAt && !isNaN(Date.parse(d.dueAt))
                ? new Date(Date.parse(d.dueAt) + shiftMs).toISOString()
                : new Date(due + "T12:30:00Z").toISOString();
            var payload = {
              projectId: m.projectId,
              milestoneId: nm.id,
              title: d.title,
              description: d.description,
              priority: d.priority,
              assigneeIds: people,
              createdById: DB.adminUser.id,
              origin: "ADMIN",
              status: "TODO",
              dueAt: dueAt,
              estimateSecs: d.estimateSecs || 0,
              briefFiles: (d.briefFiles || []).slice(),
              pricingMode: d.pricingMode || "HOURLY",
            };
            if (!d.priceFromMilestone) {
              payload.pricePaise = d.pricePaise || 0;
              if (d.slab) payload.slab = clone(d.slab);
            }
            DataAPI.createDeliverable(payload);
            copied++;
          });
        notify(
          DB.adminUser.id,
          "INFO",
          "Recurring milestone created",
          nm.title +
            " \u2014 " +
            copied +
            " task" +
            (copied === 1 ? "" : "s") +
            " copied from the last " +
            (daily ? "day" : "month") +
            ".",
          "MILESTONE",
          nm.id,
        );
        logActivity(
          "\uD83D\uDD01",
          "#EFF6FF",
          (daily ? "Daily" : "Monthly") +
            " milestone <strong>" +
            U.esc(nm.title) +
            "</strong> created",
        );
        made.push({
          milestoneId: nm.id,
          fromId: m.id,
          title: nm.title,
          tasks: copied,
        });
        m = nm;
      }
    });
    return made;
  }

  function msPayCalc(m) {
    var ds = DB.deliverables.filter(function (d) {
      return d.milestoneId === m.id;
    });
    var per = {},
      taken = 0;
    ds.forEach(function (d) {
      var secs = d.loggedSecs || 0,
        a = d.assigneeIds || [];
      taken += secs;
      a.forEach(function (id) {
        per[id] = (per[id] || 0) + (a.length ? secs / a.length : 0);
      });
      if (!secs)
        a.forEach(function (id) {
          if (per[id] == null) per[id] = 0;
        });
    });
    var allowed = (Number(m.payHours) || 0) * 3600;
    var overHours = allowed ? Math.max(0, taken - allowed) / 3600 : 0;
    var floor = Math.max(
      0,
      Math.min(100, Number(m.payFloorPct == null ? 50 : m.payFloorPct)),
    );
    var cutPct =
      Math.round(
        Math.min(100 - floor, overHours * (Number(m.payCutPct) || 0)) * 10,
      ) / 10;
    var finalPaise = Math.round(((m.payPaise || 0) * (100 - cutPct)) / 100);
    var ids = Object.keys(per).map(Number),
      sum = ids.reduce(function (t, id) {
        return t + per[id];
      }, 0);
    var shares = ids.map(function (id) {
      return {
        employeeId: id,
        secs: Math.round(per[id]),
        amountPaise: sum
          ? Math.round((finalPaise * per[id]) / sum)
          : Math.round(finalPaise / ids.length),
      };
    });
    return {
      milestoneId: m.id,
      payPaise: m.payPaise || 0,
      allowedSecs: allowed,
      takenSecs: taken,
      overHours: Math.round(overHours * 10) / 10,
      cutPct: cutPct,
      floorPct: floor,
      finalPaise: finalPaise,
      totalTasks: ds.length,
      doneTasks: ds.filter(function (d) {
        return d.status === "DONE";
      }).length,
      shares: shares,
      settledAt: m.paySettledAt || null,
    };
  }

  /* Share a milestone's amount between its tasks that take their price from
     it: approved tasks keep what they were paid; the rest of the amount is
     split equally between the tasks still open. */
  function splitMilestoneAmount(m) {
    var ds = DB.deliverables.filter(function (d) {
      return d.milestoneId === m.id && d.priceFromMilestone;
    });
    var settled = ds.filter(function (d) {
      return d.settlement;
    });
    var open = ds.filter(function (d) {
      return !d.settlement;
    });
    if (!open.length) return;
    var used = settled.reduce(function (t, d) {
      return t + (d.pricePaise || 0);
    }, 0);
    var left = Math.max(0, (m.amountPaise || 0) - used);
    var each = Math.floor(left / open.length);
    open.forEach(function (d, i) {
      d.pricePaise =
        i === open.length - 1 ? left - each * (open.length - 1) : each;
    });
  }

  /* ── Automatic invoices ────────────────────────────────────────────── */
  function projectBilledSub(pid) {
    return DB.invoices
      .filter(function (i) {
        return i.projectId === pid && i.status !== "CANCELLED";
      })
      .reduce(function (t, i) {
        return t + (i.subtotalPaise || 0);
      }, 0);
  }
  /* kind: 'CREATE' (full value) | 'COMPLETE' (what is left to bill) */
  function autoInvoice(p, kind) {
    if (p && p.projectType === "HOME") return null; // home projects are never invoiced
    var value = p.contractValuePaise || p.budgetPaise || 0;
    var left =
      kind === "CREATE" ? value : Math.max(0, value - projectBilledSub(p.id));
    if (left <= 0 || !p.clientName) return null;
    var due = new Date();
    due.setDate(due.getDate() + 15);
    var r = buildInvoice({
      clientName: p.clientName,
      clientEmail: p.clientEmail || "",
      clientGstin: p.clientGstin || "",
      placeOfSupply: p.clientStateCode || "",
      projectId: p.id,
      milestoneId: null,
      subject:
        (kind === "CREATE"
          ? "Project invoice \u2014 "
          : "Final invoice \u2014 ") + p.name,
      lines: [
        {
          description:
            p.name +
            (kind === "CREATE"
              ? " \u2014 project value"
              : " \u2014 balance on completion"),
          qty: 1,
          ratePaise: left,
        },
      ],
      dueDate: U.isoDate(due),
      status: "DRAFT",
      notes:
        kind === "CREATE"
          ? "Created automatically when the project was set up."
          : "Created automatically when the project was completed.",
    });
    if (r.error) return null;
    var inv = r.invoice;
    inv.autoCreated = kind;
    /* an advance already taken counts as a payment on this invoice */
    var advLeft = (p.advancePaidPaise || 0) - (p.advanceAppliedPaise || 0);
    if (advLeft > 0) {
      var use = Math.min(advLeft, inv.totalPaise);
      inv.payments = (inv.payments || []).concat({
        id: U.newId("pay"),
        amountPaise: use,
        date: p.advanceDate || U.isoDate(new Date()),
        method: "Advance",
        reference: p.advanceRef || "",
        note: "Advance adjusted",
        at: new Date().toISOString(),
      });
      inv.paidPaise = (inv.paidPaise || 0) + use;
      p.advanceAppliedPaise = (p.advanceAppliedPaise || 0) + use;
    }
    /* sent straight away when we have the client's email (the server emails it with the PDF) */
    if (p.clientEmail) {
      inv.status =
        inv.paidPaise >= inv.totalPaise
          ? "PAID"
          : inv.paidPaise > 0
            ? "PARTIALLY_PAID"
            : "SENT";
      inv.sentAt = inv.lastSentAt = new Date().toISOString();
      inv.autoEmail = true;
    } else if (inv.paidPaise > 0) {
      inv.status = inv.paidPaise >= inv.totalPaise ? "PAID" : "PARTIALLY_PAID";
    }
    notify(
      DB.adminUser.id,
      "INFO",
      "Invoice " + inv.number + " created automatically",
      p.name +
        " \u2014 " +
        U.fmtRupee(inv.totalPaise) +
        (p.clientEmail
          ? ", emailed to " + p.clientEmail
          : " (draft: add the client email to send it)"),
      "INVOICE",
      inv.id,
    );
    return inv;
  }
  /* all tasks approved → the project is completed */
  function autoCompleteProject(pid) {
    var p = DB.projects.find(function (x) {
      return x.id === pid;
    });
    if (!p || p.status === "COMPLETED" || p.status === "CANCELLED") return;
    var ds = DB.deliverables.filter(function (d) {
      return d.projectId === pid;
    });
    if (
      !ds.length ||
      ds.some(function (d) {
        return d.status !== "DONE";
      })
    )
      return;
    p.status = "COMPLETED";
    p.completedAt = new Date().toISOString();
    logActivity(
      "\uD83C\uDFC1",
      "#ECFDF5",
      "Project <strong>" +
        U.esc(p.name) +
        "</strong> completed \u2014 all tasks approved",
    );
    notify(
      DB.adminUser.id,
      "INFO",
      "Project completed",
      p.name + " \u2014 every task is approved",
      "PROJECT",
      p.id,
    );
    if (p.autoInvoiceOnComplete !== false) autoInvoice(p, "COMPLETE");
  }

  var DataAPI = {
    /* ── lifecycle ─────────────────────────────────────────────────────── */
    init: function () {
      DB = load();
      _invCounter = null;
      /* projects whose every task is already approved are completed
         (status only — no invoice is made for old projects here) */
      (DB.projects || []).forEach(function (p) {
        if (p.status !== "ACTIVE") return;
        var ds = (DB.deliverables || []).filter(function (d) {
          return d.projectId === p.id;
        });
        if (
          ds.length &&
          ds.every(function (d) {
            return d.status === "DONE";
          })
        ) {
          p.status = "COMPLETED";
          p.completedAt = p.completedAt || new Date().toISOString();
        }
      });
      return ok(true);
    },
    flush: flush,
    touch: function () {
      save();
      return DB;
    },
    reset: function () {
      DB = freshDB();
      _invCounter = null;
      try {
        root.localStorage && root.localStorage.removeItem(STORAGE_KEY);
      } catch (e) {}
      return ok(true);
    },
    raw: function () {
      return DB;
    },

    setLatency: function (ms) {
      LATENCY = ms || 0;
    },

    /* ── company / settings ────────────────────────────────────────────── */
    getSettings: function () {
      return ok(clone(DB.settings));
    },
    updateSettings: function (patch) {
      Object.assign(DB.settings, patch || {});
      if (patch && patch.invoicePrefix) _invCounter = null;
      logActivity("\u2699\uFE0F", "#F0EEE9", "Company settings updated");
      return ok(clone(DB.settings));
    },

    /* Company default office timing (used by everyone without their own
       shift). moveOld = also move employees whose own shift is exactly the
       old default, so the whole office changes together. */
    setDefaultShift: function (start, end, moveOld) {
      var sh = shiftFix(start, end);
      if (sh.error) return fail(sh.error, "VALIDATION");
      if (!sh.start)
        return fail("Set both shift start and end time", "VALIDATION");
      var P = DB.hrPolicy || (DB.hrPolicy = {});
      if (P.graceMinutes == null) P.graceMinutes = 15;
      if (P.fullDaySecs == null) P.fullDaySecs = 8 * 3600;
      if (P.halfDaySecs == null) P.halfDaySecs = 4 * 3600;
      if (!P.weekOff) P.weekOff = [0, 6];
      var oldS = P.shiftStart || "09:45",
        oldE = P.shiftEnd || "18:30";
      P.shiftStart = sh.start;
      P.shiftEnd = sh.end;
      var moved = 0;
      if (moveOld && (oldS !== sh.start || oldE !== sh.end))
        (DB.employees || []).forEach(function (e) {
          if (e.shiftStart !== oldS || e.shiftEnd !== oldE) return;
          e.shiftStart = sh.start;
          e.shiftEnd = sh.end;
          e.hoursPerDay = shiftHours(sh.start, sh.end);
          if (!e.rateManual && e.monthlySalaryPaise > 0)
            e.costPerHourPaise = U.hourlyCostFromSalary(
              e.monthlySalaryPaise,
              e.hoursPerDay,
            );
          moved++;
        });
      logActivity(
        "\u23F0",
        "#F0EEE9",
        "Default office timing changed to <strong>" +
          sh.start +
          " \u2013 " +
          sh.end +
          "</strong>" +
          (moved
            ? " (" + moved + " employee" + (moved === 1 ? "" : "s") + " moved)"
            : ""),
      );
      return ok({ shiftStart: sh.start, shiftEnd: sh.end, moved: moved });
    },

    /* Admin's own display name (shown in the apps, emails and chats) */
    updateAdminProfile: function (patch) {
      var name = String((patch && patch.name) || "")
        .trim()
        .replace(/\s+/g, " ");
      if (name.length < 2 || name.length > 60)
        return fail("Enter a name between 2 and 60 characters", "VALIDATION");
      DB.adminUser.name = name;
      DB.adminUser.avatarInitials = name
        .split(" ")
        .map(function (w) {
          return w[0];
        })
        .join("")
        .slice(0, 2)
        .toUpperCase();
      return ok(clone(DB.adminUser));
    },

    /* ── employees ─────────────────────────────────────────────────────── */
    authenticateEmployee: function (username, password) {
      username = String(username || "")
        .toLowerCase()
        .trim();
      var e = DB.employees.find(function (x) {
        return x.username === username;
      });
      if (!e || !U.checkPass(String(password || ""), e.passHash))
        return fail("Incorrect username or password", "AUTH");
      if (e.canLogin === false)
        return fail("This account is disabled. Contact your admin.", "AUTH");
      return ok(clone(e));
    },
    getEmployees: function () {
      return list(DB.employees);
    },
    getEmployee: function (id) {
      var e = findOr404(DB.employees, id);
      return e ? ok(clone(e)) : fail("Employee not found", "NOT_FOUND");
    },
    createEmployee: function (payload) {
      if (!payload || !payload.name)
        return fail("Name is required", "VALIDATION");
      if (!payload.email) return fail("Email is required", "VALIDATION");
      if (
        DB.employees.some(function (e) {
          return e.email === payload.email;
        })
      )
        return fail("An employee with this email already exists", "DUPLICATE");
      var maxId = DB.employees.reduce(function (m, e) {
        return Math.max(m, e.id);
      }, 0);
      var emp = S.Shape.employee(
        Object.assign(
          { joinedAt: U.isoDate(new Date()) },
          Object.assign({ id: maxId + 1 }, payload),
        ),
      );
      emp.score = payload.score || 0;
      emp.color = payload.color || emp.avatarBg;
      emp.canLogin = payload.canLogin !== false;
      var taken = DB.employees
        .map(function (x) {
          return x.username;
        })
        .filter(Boolean);
      emp.username = String(
        payload.username || U.usernameFrom(payload.name, taken),
      )
        .toLowerCase()
        .trim();
      if (!/^[a-z0-9._-]{3,30}$/.test(emp.username))
        return fail(
          "Username: 3\u201330 chars, letters/numbers/dots only",
          "VALIDATION",
        );
      if (taken.indexOf(emp.username) >= 0)
        return fail(
          'Username "' + emp.username + '" is already taken',
          "DUPLICATE",
        );
      if (!payload.password || String(payload.password).length < 6)
        return fail("Password must be at least 6 characters", "VALIDATION");
      emp.passHash = U.hashPass(String(payload.password));
      emp.mustChangePass = payload.mustChangePass !== false;
      emp.address = payload.address || "";
      emp.monthlySalaryPaise = Math.max(
        0,
        Math.round(Number(payload.monthlySalaryPaise) || 0),
      );
      emp.hoursPerDay = Math.min(
        16,
        Math.max(1, Number(payload.hoursPerDay) || 8),
      );
      /* hourly rate: set by the admin, or worked out from the salary */
      var setRate = Math.round(Number(payload.costPerHourPaise) || 0);
      if (setRate > 0) {
        emp.costPerHourPaise = setRate;
        emp.rateManual = true;
      } else if (emp.monthlySalaryPaise > 0) {
        emp.costPerHourPaise = U.hourlyCostFromSalary(
          emp.monthlySalaryPaise,
          emp.hoursPerDay,
        );
        emp.rateManual = false;
      }
      if (payload.shiftStart !== undefined || payload.shiftEnd !== undefined) {
        var sh = shiftFix(payload.shiftStart, payload.shiftEnd);
        if (sh.error) return fail(sh.error, "VALIDATION");
        emp.shiftStart = sh.start;
        emp.shiftEnd = sh.end;
        if (sh.start) {
          emp.hoursPerDay = shiftHours(sh.start, sh.end);
          if (!emp.rateManual && emp.monthlySalaryPaise > 0)
            emp.costPerHourPaise = U.hourlyCostFromSalary(
              emp.monthlySalaryPaise,
              emp.hoursPerDay,
            );
        }
      }
      DB.employees.push(emp);
      logActivity(
        "\uD83D\uDC64",
        "#EFF6FF",
        "<strong>" + U.esc(emp.name) + "</strong> added to the team",
      );
      return ok(clone(emp));
    },
    updateEmployee: function (id, patch) {
      var e = findOr404(DB.employees, id);
      if (!e) return fail("Employee not found", "NOT_FOUND");
      patch = patch || {};
      if (patch.username) {
        patch.username = String(patch.username).toLowerCase().trim();
        if (!/^[a-z0-9._-]{3,30}$/.test(patch.username))
          return fail(
            "Username: 3\u201330 chars, letters/numbers/dots only",
            "VALIDATION",
          );
        if (
          DB.employees.some(function (x) {
            return x.id !== e.id && x.username === patch.username;
          })
        )
          return fail(
            'Username "' + patch.username + '" is already taken',
            "DUPLICATE",
          );
      }
      if (patch.password) {
        // reset flow — hash it, never store plain
        if (String(patch.password).length < 6)
          return fail("Password must be at least 6 characters", "VALIDATION");
        patch.passHash = U.hashPass(String(patch.password));
        patch.mustChangePass = patch.mustChangePass !== false;
        delete patch.password;
      }
      if (patch.shiftStart !== undefined || patch.shiftEnd !== undefined) {
        var sh = shiftFix(
          patch.shiftStart !== undefined ? patch.shiftStart : e.shiftStart,
          patch.shiftEnd !== undefined ? patch.shiftEnd : e.shiftEnd,
        );
        if (sh.error) return fail(sh.error, "VALIDATION");
        patch.shiftStart = sh.start;
        patch.shiftEnd = sh.end;
        if (sh.start) patch.hoursPerDay = shiftHours(sh.start, sh.end); // worked out from the shift
      }
      /* hourly rate: a number > 0 = the admin's own rate; 0 / null = back to "from salary" */
      var rateSet = patch.costPerHourPaise !== undefined;
      if (rateSet) {
        var nr = Math.round(Number(patch.costPerHourPaise) || 0);
        if (nr > 0) {
          patch.costPerHourPaise = nr;
          patch.rateManual = true;
        } else {
          delete patch.costPerHourPaise;
          patch.rateManual = false;
        }
      }
      Object.assign(e, patch);
      if (
        (patch.monthlySalaryPaise !== undefined ||
          patch.hoursPerDay !== undefined ||
          (rateSet && !e.rateManual)) &&
        !e.rateManual
      ) {
        e.monthlySalaryPaise = Math.max(
          0,
          Math.round(Number(e.monthlySalaryPaise) || 0),
        );
        e.hoursPerDay = Math.min(16, Math.max(1, Number(e.hoursPerDay) || 8));
        if (e.monthlySalaryPaise > 0)
          e.costPerHourPaise = U.hourlyCostFromSalary(
            e.monthlySalaryPaise,
            e.hoursPerDay,
          );
      }
      if (patch && patch.name) e.avatarInitials = S.initialsOf(patch.name);
      return ok(clone(e));
    },
    deleteEmployee: function (id) {
      var e = findOr404(DB.employees, id);
      if (!e) return fail("Employee not found", "NOT_FOUND");
      var openWork = DB.deliverables.filter(function (d) {
        return (d.assigneeIds || []).indexOf(e.id) >= 0 && d.status !== "DONE";
      });
      if (openWork.length)
        return fail(
          e.name +
            " has " +
            openWork.length +
            " open deliverable(s). Reassign them first.",
          "HAS_DEPENDENTS",
        );
      /* tasks still being worked on or waiting for review */
      var openTasks = (DB.subtasks || []).filter(function (s) {
        return (
          Number(s.assigneeId) === Number(e.id) &&
          /^(TODO|IN_PROGRESS|IN_REVIEW)$/.test(
            String(s.status || "").toUpperCase(),
          )
        );
      });
      if (openTasks.length)
        return fail(
          e.name +
            " has " +
            openTasks.length +
            " open task(s). Reassign or close them first \u2014 or Deactivate instead.",
          "HAS_DEPENDENTS",
        );
      /* a running timer is stopped (its time is kept) */
      var openTimer = (DB.timeEntries || []).find(function (t) {
        return !t.endedAt && Number(t.employeeId) === Number(e.id);
      });
      if (openTimer) DataAPI.stopTimer(e.id);
      DB.employees = DB.employees.filter(function (x) {
        return x.id !== e.id;
      });
      DB.projects.forEach(function (p) {
        p.memberIds = (p.memberIds || []).filter(function (m) {
          return m !== e.id;
        });
      });
      /* nobody keeps a deleted person as their manager / department head */
      DB.employees.forEach(function (x) {
        if (Number(x.managerId) === Number(e.id)) x.managerId = null;
      });
      DB.departments.forEach(function (d) {
        if (Number(d.headId) === Number(e.id)) d.headId = null;
      });
      logActivity(
        "\uD83D\uDDD1\uFE0F",
        "#FEF2F2",
        "<strong>" + U.esc(e.name) + "</strong> removed from the team",
      );
      return ok(true);
    },

    /* ── departments ───────────────────────────────────────────────────── */
    getDepartments: function () {
      return list(DB.departments);
    },
    createDepartment: function (payload) {
      if (!payload || !payload.name)
        return fail("Department name is required", "VALIDATION");
      if (
        DB.departments.some(function (d) {
          return d.name.toLowerCase() === payload.name.toLowerCase();
        })
      )
        return fail("A department with this name already exists", "DUPLICATE");
      var maxId = DB.departments.reduce(function (m, d) {
        return Math.max(m, d.id);
      }, 0);
      var dept = S.Shape.department(Object.assign({ id: maxId + 1 }, payload));
      DB.departments.push(dept);
      return ok(clone(dept));
    },
    updateDepartment: function (id, patch) {
      var d = findOr404(DB.departments, id);
      if (!d) return fail("Department not found", "NOT_FOUND");
      Object.assign(d, patch || {});
      return ok(clone(d));
    },
    deleteDepartment: function (id) {
      var d = findOr404(DB.departments, id);
      if (!d) return fail("Department not found", "NOT_FOUND");
      var members = DB.employees.filter(function (e) {
        return e.deptId === d.id;
      });
      if (members.length)
        return fail(
          d.name + " has " + members.length + " member(s). Move them first.",
          "HAS_DEPENDENTS",
        );
      DB.departments = DB.departments.filter(function (x) {
        return x.id !== d.id;
      });
      return ok(true);
    },

    /* ── projects ──────────────────────────────────────────────────────── */
    getProjects: function () {
      return list(DB.projects);
    },
    getProject: function (id) {
      var p = findOr404(DB.projects, id);
      return p ? ok(clone(p)) : fail("Project not found", "NOT_FOUND");
    },
    createProject: function (payload) {
      if (!payload || !payload.name)
        return fail("Project name is required", "VALIDATION");
      var home = payload.projectType === "HOME";
      if (home && !payload.clientName)
        payload = Object.assign({}, payload, {
          clientName: (DB.settings && DB.settings.companyName) || "In-house",
        });
      if (!payload.clientName)
        return fail("Client name is required", "VALIDATION");
      var maxId = DB.projects.reduce(function (m, p) {
        return Math.max(m, p.id);
      }, 0);
      var proj = S.Shape.project(Object.assign({ id: maxId + 1 }, payload));
      /* home project = the company's own work: no client, value and budget optional, no invoices */
      proj.projectType = home ? "HOME" : "CLIENT";
      if (home) proj.autoInvoiceOnCreate = false;
      DB.projects.push(proj);
      logActivity(
        "\uD83D\uDCC1",
        "#EFF6FF",
        "Project <strong>" +
          U.esc(proj.name) +
          "</strong> created for " +
          U.esc(proj.clientName),
      );
      if (proj.autoInvoiceOnCreate) autoInvoice(proj, "CREATE");
      return ok(clone(proj));
    },
    updateProject: function (id, patch) {
      var p = findOr404(DB.projects, id);
      if (!p) return fail("Project not found", "NOT_FOUND");
      var wasDone = p.status === "COMPLETED";
      Object.assign(p, patch || {});
      if (patch && patch.status) p.status = S.normProjectStatus(patch.status);
      if (!wasDone && p.status === "COMPLETED") {
        p.completedAt = p.completedAt || new Date().toISOString();
        if (p.autoInvoiceOnComplete !== false) autoInvoice(p, "COMPLETE");
      }
      return ok(clone(p));
    },
    deleteProject: function (id) {
      var p = findOr404(DB.projects, id);
      if (!p) return fail("Project not found", "NOT_FOUND");
      var invs = DB.invoices.filter(function (i) {
        return i.projectId === p.id && i.status !== "DRAFT";
      });
      if (invs.length)
        return fail(
          "This project has " +
            invs.length +
            " issued invoice(s) and cannot be deleted.",
          "HAS_DEPENDENTS",
        );
      var msIds = DB.milestones
        .filter(function (m) {
          return m.projectId === p.id;
        })
        .map(function (m) {
          return m.id;
        });
      var delIds = DB.deliverables
        .filter(function (d) {
          return d.projectId === p.id;
        })
        .map(function (d) {
          return d.id;
        });
      DB.subtasks = DB.subtasks.filter(function (s) {
        return delIds.indexOf(s.deliverableId) < 0;
      });
      DB.deliverables = DB.deliverables.filter(function (d) {
        return d.projectId !== p.id;
      });
      DB.milestones = DB.milestones.filter(function (m) {
        return msIds.indexOf(m.id) < 0;
      });
      DB.projects = DB.projects.filter(function (x) {
        return x.id !== p.id;
      });
      return ok(true);
    },
    addProjectMember: function (projectId, employeeId) {
      var p = findOr404(DB.projects, projectId);
      if (!p) return fail("Project not found", "NOT_FOUND");
      if (!p.memberIds) p.memberIds = [];
      if (p.memberIds.indexOf(employeeId) < 0) p.memberIds.push(employeeId);
      return ok(clone(p));
    },
    removeProjectMember: function (projectId, employeeId) {
      var p = findOr404(DB.projects, projectId);
      if (!p) return fail("Project not found", "NOT_FOUND");
      var open = DB.deliverables.filter(function (d) {
        return (
          d.projectId === p.id &&
          d.status !== "DONE" &&
          (d.assigneeIds || []).indexOf(employeeId) >= 0
        );
      });
      if (open.length)
        return fail(
          "This member has " +
            open.length +
            " open deliverable(s) on the project. Reassign first.",
          "HAS_DEPENDENTS",
        );
      p.memberIds = (p.memberIds || []).filter(function (m) {
        return m !== employeeId;
      });
      return ok(clone(p));
    },

    /* ── milestones ────────────────────────────────────────────────────── */
    getMilestones: function (projectId) {
      var rows =
        projectId == null
          ? DB.milestones
          : DB.milestones.filter(function (m) {
              return m.projectId === Number(projectId);
            });
      return list(rows);
    },
    createMilestone: function (payload) {
      if (!payload || !payload.title)
        return fail("Milestone title is required", "VALIDATION");
      if (payload.projectId == null)
        return fail("Project is required", "VALIDATION");
      var maxId = DB.milestones.reduce(function (m, x) {
        return Math.max(m, x.id);
      }, 1000);
      var ms = S.Shape.milestone(Object.assign({ id: maxId + 1 }, payload));
      var msProj = DB.projects.find(function (x) {
        return x.id === Number(ms.projectId);
      });
      if (msProj && msProj.projectType === "HOME") ms.billable = false; // nothing to bill on in-house work
      var rec = normMsRecurrence(payload.recurrence, ms);
      if (rec) ms.recurrence = rec;
      DB.milestones.push(ms);
      logActivity(
        "\uD83C\uDFAF",
        "#FFFBEB",
        "Milestone <strong>" + U.esc(ms.title) + "</strong> created",
      );
      return ok(clone(ms));
    },
    updateMilestone: function (id, patch) {
      var m = findOr404(DB.milestones, id);
      if (!m) return fail("Milestone not found", "NOT_FOUND");
      patch = patch || {};
      if (patch.amountPaise != null)
        patch.amountPaise = Math.max(
          0,
          Math.round(Number(patch.amountPaise) || 0),
        );
      if (patch.estimatedHours != null)
        patch.estimatedHours = Math.max(0, Number(patch.estimatedHours) || 0);
      if (patch.slabCutPct != null)
        patch.slabCutPct = Math.max(
          0,
          Math.min(50, Number(patch.slabCutPct) || 0),
        );
      if (patch.floorPct != null)
        patch.floorPct = Math.max(
          0,
          Math.min(100, Number(patch.floorPct) || 0),
        );
      if (patch.slabStepHours != null)
        patch.slabStepHours = Math.max(0.25, Number(patch.slabStepHours) || 1);
      if (patch.graceMinutes != null)
        patch.graceMinutes = Math.max(0, Number(patch.graceMinutes) || 0);
      if (patch.recurrence !== undefined) {
        /* repeat settings belong to the whole monthly series */
        var want = patch.recurrence;
        delete patch.recurrence;
        if (!want || !want.frequency) {
          msSeries(m).forEach(function (x) {
            if (x.recurrence) x.recurrence.active = false;
          });
        } else if (m.recurrence && m.recurrence.seriesId != null) {
          var wf =
            String(want.frequency).toUpperCase() === "DAILY"
              ? "DAILY"
              : "MONTHLY";
          msSeries(m).forEach(function (x) {
            x.recurrence.active = true;
            x.recurrence.frequency = wf;
            x.recurrence.endDate = want.endDate
              ? String(want.endDate).slice(0, 10)
              : null;
          });
        } else {
          m.recurrence = normMsRecurrence(
            { frequency: want.frequency, endDate: want.endDate },
            Object.assign({}, m, {
              title: patch.title || m.title,
              dueDate: patch.dueDate || m.dueDate,
            }),
          );
        }
      }
      Object.assign(m, patch);
      if (patch && patch.status) m.status = S.normMilestoneStatus(patch.status);
      return ok(clone(m));
    },
    /* Milestone pay: amount for the allotted hours, cut by % for each extra
       hour, shared between the people who worked on it (by their time). */
    milestonePay: function (id) {
      var m = findOr404(DB.milestones, id);
      return m ? msPayCalc(m) : null;
    },
    creditMilestonePay: function (id) {
      var m = findOr404(DB.milestones, id);
      if (!m) return fail("Milestone not found", "NOT_FOUND");
      if (!m.payPaise)
        return fail("Set the milestone pay amount first", "VALIDATION");
      if (m.paySettledAt)
        return fail("This milestone pay was already credited", "INVALID_STATE");
      var calc = msPayCalc(m);
      if (!calc.shares.length)
        return fail(
          "Nobody has logged time on this milestone yet",
          "VALIDATION",
        );
      if (!root.Wallet)
        return fail("Wallet is not available", "NOT_CONFIGURED");
      var why =
        "Milestone pay: " +
        m.title +
        (calc.cutPct
          ? " (" + calc.cutPct + "% less \u2014 " + calc.overHours + " h over)"
          : "");
      var chain = Promise.resolve();
      calc.shares.forEach(function (sh) {
        if (sh.amountPaise > 0)
          chain = chain.then(function () {
            return root.Wallet.addEntry(
              sh.employeeId,
              "BONUS",
              sh.amountPaise,
              why,
              { projectId: m.projectId },
            );
          });
      });
      return chain.then(function () {
        m.paySettledAt = new Date().toISOString();
        m.paySettlement = calc;
        logActivity(
          "\uD83D\uDCB0",
          "#ECFDF5",
          "Milestone pay credited for <strong>" +
            U.esc(m.title) +
            "</strong> \u2014 " +
            U.fmtRupee(calc.finalPaise),
        );
        return ok(clone(calc));
      });
    },
    deleteMilestone: function (id) {
      var m = findOr404(DB.milestones, id);
      if (!m) return fail("Milestone not found", "NOT_FOUND");
      var billed = DB.invoices.filter(function (i) {
        return i.milestoneId === m.id && i.status !== "DRAFT";
      });
      if (billed.length)
        return fail(
          "This milestone has been invoiced and cannot be deleted.",
          "HAS_DEPENDENTS",
        );
      var delIds = DB.deliverables
        .filter(function (d) {
          return d.milestoneId === m.id;
        })
        .map(function (d) {
          return d.id;
        });
      DB.subtasks = DB.subtasks.filter(function (s) {
        return delIds.indexOf(s.deliverableId) < 0;
      });
      DB.deliverables = DB.deliverables.filter(function (d) {
        return d.milestoneId !== m.id;
      });
      DB.milestones = DB.milestones.filter(function (x) {
        return x.id !== m.id;
      });
      return ok(true);
    },

    /* ── deliverables ──────────────────────────────────────────────────── */
    getDeliverables: function (filter) {
      filter = filter || {};
      var rows = DB.deliverables.slice();
      if (filter.projectId != null)
        rows = rows.filter(function (d) {
          return d.projectId === Number(filter.projectId);
        });
      if (filter.milestoneId != null)
        rows = rows.filter(function (d) {
          return d.milestoneId === Number(filter.milestoneId);
        });
      if (filter.assigneeId != null)
        rows = rows.filter(function (d) {
          return (d.assigneeIds || []).indexOf(Number(filter.assigneeId)) >= 0;
        });
      if (filter.status)
        rows = rows.filter(function (d) {
          return d.status === S.normStatus(filter.status);
        });
      if (filter.origin)
        rows = rows.filter(function (d) {
          return d.origin === filter.origin;
        });
      return list(rows);
    },
    getDeliverable: function (id) {
      var d = findOr404(DB.deliverables, id);
      return d ? ok(clone(d)) : fail("Deliverable not found", "NOT_FOUND");
    },
    createDeliverable: function (payload) {
      if (!payload || !payload.title)
        return fail("Title is required", "VALIDATION");
      var selfTask = payload.origin === "SELF";
      if (payload.projectId == null)
        return fail("Project is required", "VALIDATION");
      if (!findOr404(DB.projects, payload.projectId))
        return fail("Please select a valid project", "VALIDATION");
      if (!payload.assigneeIds || !payload.assigneeIds.length)
        return fail("At least one assignee is required", "VALIDATION");
      if (!payload.dueAt) return fail("Deadline is required", "VALIDATION");

      /* A milestone can define the default employee budget/time policy.
         Explicit task values always win, so existing workflows remain intact. */
      var milestone =
        payload.milestoneId != null
          ? findOr404(DB.milestones, payload.milestoneId)
          : null;
      var seeded = Object.assign({}, payload);
      if (milestone) {
        /* the milestone amount is SHARED by its tasks (it used to be given in
           full to every task, so two tasks cost twice the milestone) */
        var msPriced = milestone.amountPaise > 0 && seeded.pricePaise == null;
        if (msPriced) seeded.priceFromMilestone = true;
        if (
          seeded.estimateHours == null &&
          seeded.estimateSecs == null &&
          milestone.estimatedHours > 0
        )
          seeded.estimateHours = milestone.estimatedHours;
        if (seeded.pricingMode == null && milestone.amountPaise > 0)
          seeded.pricingMode = "PIECE";
        if (!seeded.slab && milestone.amountPaise > 0) {
          seeded.slab = {
            cutPct: milestone.slabCutPct,
            floorPct: milestone.floorPct,
            stepSecs: Math.round(milestone.slabStepHours * 3600),
            graceSecs: Math.round(milestone.graceMinutes * 60),
          };
        }
      }
      var maxId = DB.deliverables.reduce(function (m, x) {
        return Math.max(m, Number(x.id) || 0);
      }, 5000);
      if (seeded.priceFromMilestone) seeded.pricePaise = 0; // set just below, after the task exists
      var del = S.Shape.deliverable(
        Object.assign(
          { id: maxId + 1, createdAt: new Date().toISOString() },
          seeded,
        ),
      );
      del.priceFromMilestone = !!seeded.priceFromMilestone;
      if (!del.timeline.length) {
        var names = del.assigneeIds
          .map(function (i) {
            var e = findOr404(DB.employees, i);
            return e ? e.name : "?";
          })
          .join(", ");
        del.timeline.push({
          type: "assign",
          text: "Assigned to " + names,
          time: new Date().toISOString(),
        });
      }
      DB.deliverables.push(del);
      if (del.priceFromMilestone && milestone) splitMilestoneAmount(milestone);
      /* Piece-rate fields + estimate agreement (shared/wallet.js) */
      if (root.Wallet) root.Wallet.onDeliverableCreated(del, seeded);
      var isPiece = del.pricingMode === "PIECE" && del.pricePaise > 0;
      var showMoney =
        isPiece && DB.payPolicy && DB.payPolicy.showMoneyToEmployees;
      var share = isPiece
        ? Math.floor(del.pricePaise / del.assigneeIds.length)
        : 0;
      var agreed = isPiece && del.agreement && del.agreement.state === "AGREED";
      if (selfTask) {
        /* the employee made it for themself. It waits for the admin, who
           approves it by placing it in a milestone (or rejects it). Until
           then it can't be started and doesn't count in any progress. */
        del.selfApproval = "PENDING";
        del.status = "TODO";
        del.approvalState = null;
        del.milestoneId = null;
        /* "already completed": the employee did the work before asking */
        del.selfDone = !!payload.selfDone;
        del.selfDoneOn =
          del.selfDone && payload.selfDoneOn
            ? String(payload.selfDoneOn).slice(0, 10)
            : null;
        var me = DB.employees.find(function (e) {
          return Number(e.id) === Number(del.assigneeIds[0]);
        });
        var pj =
          del.projectId != null
            ? DB.projects.find(function (x) {
                return x.id === Number(del.projectId);
              })
            : null;
        notify(
          DB.adminUser.id,
          "REVIEW",
          "Self task waiting for approval",
          (me ? me.name : "An employee") +
            ' wants to work on "' +
            del.title +
            '"' +
            (pj ? " (" + pj.name + ")" : " (no project)") +
            (del.estimateSecs
              ? " \u00b7 " + S.TIME.fmtShort(del.estimateSecs)
              : "") +
            (del.selfDone ? " \u00b7 already completed" : "") +
            ".",
          "DELIVERABLE",
          del.id,
        );
        logActivity(
          "\uD83D\uDCDD",
          "#F5F3FF",
          "<strong>" +
            U.esc(me ? me.name : "Employee") +
            "</strong> sent " +
            (del.selfDone ? "completed work " : "self task ") +
            "<strong>" +
            U.esc(del.title) +
            "</strong> for approval",
        );
        return ok(clone(del));
      }
      del.assigneeIds.forEach(function (aid) {
        notify(
          aid,
          "ASSIGNED",
          showMoney
            ? "New work \u2014 " +
                U.fmtRupee(share).replace(".00", "") +
                " on delivery"
            : "New task assigned",
          '"' +
            del.title +
            '"' +
            (isPiece
              ? " \u00b7 agreed time " +
                S.TIME.fmtShort(del.estimateSecs) +
                (showMoney
                  ? " earns the full " + U.fmtRupee(share).replace(".00", "")
                  : "") +
                (agreed
                  ? ". Estimate auto-agreed (small task), you can start."
                  : ". Accept the estimate first or propose your own time.")
              : ""),
          "DELIVERABLE",
          del.id,
        );
      });
      logActivity(
        "\uD83D\uDCCB",
        "#EFF6FF",
        "Deliverable <strong>" + U.esc(del.title) + "</strong> assigned",
      );
      return ok(clone(del));
    },
    updateDeliverable: function (id, patch) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Deliverable not found", "NOT_FOUND");
      Object.assign(d, patch || {});
      if (patch && patch.status) d.status = S.normStatus(patch.status);
      if (patch && patch.priority) d.priority = S.normPriority(patch.priority);
      return ok(clone(d));
    },
    /* Deleting work someone did never loses their hours:
       - the time stays in their attendance / time records
       - work that is paid per task (an "approve only" self task, or a fixed
         price task) and was not paid yet is paid for the hours worked,
         at their hourly rate
       It can't be deleted while someone's timer is running on it. */
    deleteDeliverable: function (id) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Deliverable not found", "NOT_FOUND");
      var running = DB.timeEntries.find(function (t) {
        return String(t.deliverableId) === String(d.id) && !t.endedAt;
      });
      if (running) {
        var re = DB.employees.find(function (e) {
          return e.id === running.employeeId;
        });
        return fail(
          (re ? re.name : "Someone") +
            " is working on this right now. You can delete it once they pause.",
          "INVALID_STATE",
        );
      }
      /* hours worked, per person */
      var worked = {};
      DB.timeEntries.forEach(function (t) {
        if (String(t.deliverableId) !== String(d.id) || !t.endedAt) return;
        worked[t.employeeId] =
          (worked[t.employeeId] || 0) +
          Math.max(
            0,
            Math.floor(
              (Date.parse(t.endedAt) - Date.parse(t.startedAt)) / 1000,
            ),
          );
      });
      var paidPerTask =
        (d.origin === "SELF" && d.selfStandalone) || d.pricingMode === "PIECE";
      var alreadyPaid = !!(d.hourlyPaid || d.settlement);
      var out = [];
      Object.keys(worked).forEach(function (k) {
        var eid = Number(k),
          secs = worked[k];
        if (secs < 60) return;
        var emp = DB.employees.find(function (e) {
          return e.id === eid;
        });
        var row = {
          employeeId: eid,
          name: emp ? emp.name : "",
          secs: secs,
          paidPaise: 0,
        };
        if (paidPerTask && !alreadyPaid && emp && emp.costPerHourPaise > 0) {
          row.paidPaise = Math.round((secs / 3600) * emp.costPerHourPaise);
          if (row.paidPaise > 0)
            DB.walletEntries.unshift({
              id: U.newId("w"),
              employeeId: eid,
              deliverableId: d.id,
              projectId: d.projectId,
              type: "TASK_CREDIT",
              amountPaise: row.paidPaise,
              why:
                '"' +
                d.title +
                '" was deleted by Admin \u2014 ' +
                S.TIME.fmtShort(secs) +
                " worked \u00d7 " +
                U.fmtRupee(emp.costPerHourPaise).replace(".00", "") +
                "/hr",
              createdAt: new Date().toISOString(),
              meta: {
                hourly: true,
                deletedTask: true,
                secs: secs,
                ratePaise: emp.costPerHourPaise,
              },
            });
        }
        notify(
          eid,
          "INFO",
          "A task you worked on was removed",
          '"' +
            d.title +
            '" was deleted by the admin. Your ' +
            S.TIME.fmtShort(secs) +
            " of work stays in your attendance" +
            (row.paidPaise
              ? " and " +
                U.fmtRupee(row.paidPaise).replace(".00", "") +
                " was added to your pay."
              : "."),
          row.paidPaise ? "WALLET" : null,
          null,
        );
        out.push(row);
      });
      /* the time stays (attendance, pay statement) but no longer points at this
         task — its number can be used again by a new task */
      DB.timeEntries.forEach(function (t) {
        if (String(t.deliverableId) !== String(d.id)) return;
        t.deletedDeliverableId = t.deliverableId;
        t.deletedTitle = d.title;
        t.deliverableId = null;
        t.subtaskId = null;
      });
      DB.subtasks = DB.subtasks.filter(function (s) {
        return s.deliverableId !== d.id;
      });
      DB.deliverables = DB.deliverables.filter(function (x) {
        return x.id !== d.id;
      });
      logActivity(
        "\uD83D\uDDD1\uFE0F",
        "#FEF2F2",
        "Deleted <strong>" +
          U.esc(d.title) +
          "</strong>" +
          (out.length
            ? " \u2014 " +
              out
                .map(function (r) {
                  return (
                    U.esc(r.name) +
                    " " +
                    S.TIME.fmtShort(r.secs) +
                    (r.paidPaise
                      ? " (paid " +
                        U.fmtRupee(r.paidPaise).replace(".00", "") +
                        ")"
                      : "")
                  );
                })
                .join(", ")
            : ""),
      );
      return ok({ deleted: true, worked: out });
    },

    /* ── self tasks: the admin approves in one of two ways ──
       opts.mode 'PLACE' (default): put it in a milestone + deliverable — it
         becomes a task inside that deliverable.
         { projectId, milestoneId | newMilestone:{title,dueDate},
           deliverableId | newDeliverable:{title} }
       opts.mode 'APPROVE_ONLY': just approve it; no milestone. It stays a
         self task of the project (or no project) and is paid by the
         employee's hourly rate when the finished work is approved.
       Both take optional { title, estimateSecs, dueAt, priority }. */
    /* If the admin changes what the employee asked for (title, time, deadline,
       priority, description), nothing is placed yet: the task goes back to the
       employee, who accepts (then it is approved and placed exactly as the
       admin chose) or appeals with a reason. */
    approveSelfTask: function (id, opts) {
      opts = opts || {};
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Task not found", "NOT_FOUND");
      if (!/^(PENDING|CHANGED|APPEAL)$/.test(d.selfApproval || ""))
        return fail("This task is not waiting for approval", "INVALID_STATE");
      var bad = selfCheckPlace(d, opts);
      if (bad) return fail(bad, "VALIDATION");
      /* compare with what the employee wants now (their appeal, if any) */
      var want = selfWant(d);
      var changes = selfDiff(want, opts);
      if (Object.keys(changes).length)
        return ok(clone(sendSelfOffer(d, opts, changes)));
      return finalizeSelf(
        d,
        Object.assign(
          {},
          opts,
          d.selfApproval === "APPEAL" && d.selfAppeal ? d.selfAppeal.ask : {},
        ),
      );
    },
    /* employee: agree to the admin's changes → approved and placed */
    acceptSelfChanges: function (id) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Task not found", "NOT_FOUND");
      if (d.selfApproval !== "CHANGED" || !d.selfOffer)
        return fail(
          "There are no changes waiting for you on this task",
          "INVALID_STATE",
        );
      var me = empOf(d),
        title = d.selfOffer.opts.title || d.title,
        did = d.id,
        wasDone = !!d.selfDone,
        doneSecs = Number(d.selfOffer.opts.estimateSecs) || d.estimateSecs || 0,
        doneOn = d.selfDoneOn;
      selfNego(d, { by: "EMPLOYEE", type: "ACCEPTED" });
      var r = finalizeSelf(
        d,
        d.selfOffer.opts,
        "Agreed by " + (me ? me.name : "the employee"),
      );
      if (d.selfApproval !== "PENDING")
        notify(
          DB.adminUser.id,
          "APPROVED",
          (me ? me.name : "The employee") + " accepted your changes",
          wasDone
            ? '"' +
                title +
                '" is approved as completed work' +
                (doneSecs ? " (" + selfFmtSecs(doneSecs) + ")" : "") +
                (doneOn
                  ? " \u2014 added to the work hours of " +
                    selfFmtDay(doneOn + "T12:00:00")
                  : "") +
                "."
            : '"' + title + '" is approved and can be started.',
          "DELIVERABLE",
          did,
        );
      return r;
    },
    /* employee: ask for different time / deadline, with a reason */
    appealSelfTask: function (id, ask) {
      ask = ask || {};
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Task not found", "NOT_FOUND");
      if (d.selfApproval !== "CHANGED" || !d.selfOffer)
        return fail(
          "You can appeal only after the admin changed this task",
          "INVALID_STATE",
        );
      var reason = String(ask.reason || "").trim();
      if (!reason) return fail("Write a reason for the appeal", "VALIDATION");
      var o = d.selfOffer.opts,
        want = {};
      var secs = Math.round(Number(ask.estimateSecs) || 0);
      if (secs > 0 && secs !== Number(o.estimateSecs || d.estimateSecs || 0))
        want.estimateSecs = secs;
      if (ask.dueAt && !selfSameDay(ask.dueAt, o.dueAt || d.dueAt))
        want.dueAt = ask.dueAt;
      if (!Object.keys(want).length)
        return fail(
          "Change the time or the deadline you are asking for",
          "VALIDATION",
        );
      d.selfApproval = "APPEAL";
      d.selfAppeal = {
        ask: want,
        reason: reason.slice(0, 500),
        at: new Date().toISOString(),
      };
      selfNego(d, {
        by: "EMPLOYEE",
        type: "APPEAL",
        ask: want,
        reason: d.selfAppeal.reason,
      });
      var me = empOf(d);
      notify(
        DB.adminUser.id,
        "REVIEW",
        (me ? me.name : "An employee") + " appealed your changes",
        '"' +
          (o.title || d.title) +
          '": ' +
          selfAskText(want, o, d) +
          " — " +
          d.selfAppeal.reason,
        "DELIVERABLE",
        d.id,
      );
      return ok(clone(d));
    },
    /* admin: give the employee what they asked for → approved and placed */
    acceptSelfAppeal: function (id) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Task not found", "NOT_FOUND");
      if (d.selfApproval !== "APPEAL" || !d.selfAppeal || !d.selfOffer)
        return fail("There is no appeal waiting on this task", "INVALID_STATE");
      selfNego(d, { by: "ADMIN", type: "APPEAL_ACCEPTED" });
      var opts = Object.assign({}, d.selfOffer.opts, d.selfAppeal.ask);
      var title = opts.title || d.title,
        emps = (d.assigneeIds || []).slice();
      var r = finalizeSelf(d, opts, "Appeal accepted by Admin");
      emps.forEach(function (aid) {
        notify(
          aid,
          "APPROVED",
          "Your appeal was accepted",
          '"' +
            title +
            '" is approved with the time you asked for. You can start it now.',
          "DELIVERABLE",
          d.id,
        );
      });
      return r;
    },
    /* admin: keep their own values; the employee accepts them (or appeals again) */
    rejectSelfAppeal: function (id, note) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Task not found", "NOT_FOUND");
      if (d.selfApproval !== "APPEAL" || !d.selfAppeal)
        return fail("There is no appeal waiting on this task", "INVALID_STATE");
      note = String(note || "").trim();
      if (!note)
        return fail("Write a note so the employee knows why", "VALIDATION");
      d.selfApproval = "CHANGED";
      d.selfAppealNote = note.slice(0, 500);
      d.selfAppeal = null;
      selfNego(d, {
        by: "ADMIN",
        type: "APPEAL_REJECTED",
        note: d.selfAppealNote,
      });
      (d.assigneeIds || []).forEach(function (aid) {
        notify(
          aid,
          "REJECTED",
          "Appeal not accepted",
          '"' +
            ((d.selfOffer && d.selfOffer.opts.title) || d.title) +
            '": ' +
            d.selfAppealNote +
            " — accept the admin’s time to start.",
          "DELIVERABLE",
          d.id,
        );
      });
      return ok(clone(d));
    },
    rejectSelfTask: function (id, reason) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Task not found", "NOT_FOUND");
      if (!/^(PENDING|CHANGED|APPEAL)$/.test(d.selfApproval || ""))
        return fail("This task is not waiting for approval", "INVALID_STATE");
      if (!String(reason || "").trim())
        return fail("Write a reason so the employee knows why", "VALIDATION");
      d.selfApproval = "REJECTED";
      d.selfOffer = null;
      d.selfAppeal = null;
      d.selfAppealNote = null;
      d.rejectionReason = String(reason).trim();
      if (!d.timeline) d.timeline = [];
      d.timeline.push({
        type: "reject",
        text: "Not approved \u2014 " + d.rejectionReason,
        time: new Date().toISOString(),
      });
      (d.assigneeIds || []).forEach(function (aid) {
        notify(
          aid,
          "REJECTED",
          "Self task not approved",
          '"' + d.title + '": ' + d.rejectionReason,
          "DELIVERABLE",
          d.id,
        );
      });
      return ok(clone(d));
    },
    /* employee: change a self task that was not approved and send it again */
    /* the employee deletes their own self task while it still waits for the
       admin (or was not approved). Nothing was worked or paid on it yet. */
    withdrawSelfTask: function (id) {
      var d = findOr404(DB.deliverables, id);
      if (!d || d.origin !== "SELF") return fail("Task not found", "NOT_FOUND");
      if (!/^(PENDING|REJECTED|CHANGED|APPEAL)$/.test(d.selfApproval || ""))
        return fail(
          "This task is already approved \u2014 only the admin can delete it now",
          "INVALID_STATE",
        );
      var used =
        DB.timeEntries.some(function (t) {
          return String(t.deliverableId) === String(d.id);
        }) ||
        (DB.walletEntries || []).some(function (w) {
          return String(w.deliverableId) === String(d.id);
        }) ||
        DB.subtasks.some(function (st) {
          return st.deliverableId === d.id;
        });
      if (used)
        return fail(
          "Time is already saved on this task \u2014 ask the admin to delete it",
          "INVALID_STATE",
        );
      DB.deliverables = DB.deliverables.filter(function (x) {
        return x.id !== d.id;
      });
      var who = DB.employees.find(function (e) {
        return (d.assigneeIds || []).indexOf(e.id) >= 0;
      });
      notify(
        DB.adminUser.id,
        "INFO",
        "Self task withdrawn",
        (who ? who.name : "An employee") +
          ' deleted "' +
          d.title +
          '" before it was approved.',
        null,
        null,
      );
      logActivity(
        "\uD83D\uDDD1\uFE0F",
        "#F5F5F4",
        (who ? "<strong>" + U.esc(who.name) + "</strong> deleted" : "Deleted") +
          " self task <strong>" +
          U.esc(d.title) +
          "</strong> (not approved yet)",
      );
      return ok({ id: d.id, deleted: true });
    },
    resendSelfTask: function (id, patch) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Task not found", "NOT_FOUND");
      if (d.selfApproval === "CHANGED")
        return fail(
          "The admin changed this task \u2014 accept the changes or appeal first",
          "INVALID_STATE",
        );
      if (d.selfApproval === "APPEAL")
        return fail(
          "Your appeal is with the admin \u2014 wait for the answer",
          "INVALID_STATE",
        );
      if (d.selfApproval !== "REJECTED" && d.selfApproval !== "PENDING")
        return fail("This task is already approved", "INVALID_STATE");
      patch = patch || {};
      ["title", "description", "dueAt"].forEach(function (k) {
        if (patch[k] != null && patch[k] !== "") d[k] = patch[k];
      });
      if (Number(patch.estimateSecs) > 0)
        d.estimateSecs = Math.round(Number(patch.estimateSecs));
      if (patch.priority) d.priority = S.normPriority(patch.priority);
      if (patch.selfDone !== undefined) d.selfDone = !!patch.selfDone;
      if (patch.selfDoneOn !== undefined)
        d.selfDoneOn =
          d.selfDone && patch.selfDoneOn
            ? String(patch.selfDoneOn).slice(0, 10)
            : null;
      if (patch.projectId !== undefined) {
        if (patch.projectId == null || patch.projectId === "")
          return fail("Project is required", "VALIDATION");
        if (!findOr404(DB.projects, Number(patch.projectId)))
          return fail("Please select a valid project", "VALIDATION");
        d.projectId = Number(patch.projectId);
      }
      if (d.projectId == null || !findOr404(DB.projects, d.projectId))
        return fail(
          "Project is required. Please select a valid project.",
          "VALIDATION",
        );
      var wasPending = d.selfApproval === "PENDING";
      d.selfApproval = "PENDING";
      d.rejectionReason = null;
      d.milestoneId = null;
      var me = DB.employees.find(function (e) {
        return (d.assigneeIds || []).indexOf(e.id) >= 0;
      });
      var pj =
        d.projectId != null
          ? DB.projects.find(function (x) {
              return x.id === Number(d.projectId);
            })
          : null;
      var body =
        (me ? me.name : "An employee") +
        ' wants to work on "' +
        d.title +
        '"' +
        (pj ? " (" + pj.name + ")" : " (no project)") +
        (d.estimateSecs ? " \u00b7 " + S.TIME.fmtShort(d.estimateSecs) : "") +
        (d.selfDone ? " \u00b7 already completed" : "") +
        (wasPending ? " \u00b7 edited" : " \u00b7 sent again") +
        ".";
      /* still waiting: the SAME request is updated (no second notification,
         no second email). Only a request that was turned down is sent anew. */
      var same = wasPending
        ? (DB.notifications || []).find(function (n) {
            return (
              Number(n.recipientId) === Number(DB.adminUser.id) &&
              n.entityType === "DELIVERABLE" &&
              String(n.entityId) === String(d.id) &&
              n.kind === "REVIEW"
            );
          })
        : null;
      if (same) {
        same.title = "Self task waiting for approval";
        same.body = body;
        same.read = false;
        same.createdAt = new Date().toISOString();
        DB.notifications = [same].concat(
          DB.notifications.filter(function (n) {
            return n !== same;
          }),
        );
      } else
        notify(
          DB.adminUser.id,
          "REVIEW",
          "Self task waiting for approval",
          body,
          "DELIVERABLE",
          d.id,
        );
      if (!d.timeline) d.timeline = [];
      d.timeline.push({
        type: "edit",
        text: wasPending
          ? "Edited while waiting for approval"
          : "Changed and sent again",
        time: new Date().toISOString(),
      });
      return ok(clone(d));
    },

    /* Employee -> submit for review */
    submitDeliverable: function (id, opts) {
      opts = opts || {};
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Deliverable not found", "NOT_FOUND");
      if (selfWaiting(d))
        return fail(
          "This task has to be approved by the admin first",
          "INVALID_STATE",
        );
      if (
        !(d.submissionFiles || []).length &&
        !String(opts.notes || d.submissionNotes || "").trim()
      )
        return fail("Add files or notes before submitting", "VALIDATION");
      d.status = "IN_REVIEW";
      d.approvalState = "PENDING";
      d.rejectionReason = null;
      if (opts.notes != null) d.submissionNotes = opts.notes;
      /* who submitted (the server fills this in from the signed-in employee) */
      var ids = (d.assigneeIds || []).map(Number);
      var by =
        opts.by != null && ids.indexOf(Number(opts.by)) >= 0
          ? Number(opts.by)
          : ids.length === 1
            ? ids[0]
            : null;
      d.submittedBy = by;
      d.submittedAt = new Date().toISOString();
      var byEmp =
        by != null
          ? DB.employees.find(function (e) {
              return e.id === by;
            })
          : null;
      d.timeline.push({
        type: "submit",
        text: "Submitted for review" + (byEmp ? " by " + byEmp.name : ""),
        time: d.submittedAt,
        by: by,
      });
      notify(
        DB.adminUser.id,
        "REVIEW",
        "Deliverable submitted for review",
        '"' + d.title + '"' + (byEmp ? " \u2014 by " + byEmp.name : ""),
        "DELIVERABLE",
        d.id,
      );
      logActivity(
        "\uD83D\uDCE4",
        "#EFF6FF",
        "Deliverable <strong>" +
          U.esc(d.title) +
          "</strong> submitted for review" +
          (byEmp ? " by <strong>" + U.esc(byEmp.name) + "</strong>" : ""),
      );
      return ok(clone(d));
    },

    /* Admin -> approve */
    approveDeliverable: function (id, note) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Deliverable not found", "NOT_FOUND");
      d.status = "DONE";
      d.approvalState = "APPROVED";
      d.rejectionReason = null;
      d.progressPct = 100;
      d.completedAt = new Date().toISOString();
      d.timeline.push({
        type: "approve",
        text: "Approved by Admin" + (note ? " — " + note : ""),
        time: new Date().toISOString(),
      });
      DB.timeEntries
        .filter(function (t) {
          return String(t.deliverableId) === String(d.id) && !t.endedAt;
        })
        .forEach(function (t) {
          t.endedAt = new Date().toISOString();
          d.loggedSecs =
            (d.loggedSecs || 0) +
            Math.max(
              0,
              Math.floor((new Date(t.endedAt) - new Date(t.startedAt)) / 1000),
            );
        });
      (d.assigneeIds || []).forEach(function (aid) {
        notify(
          aid,
          "APPROVED",
          "Task approved",
          '"' + d.title + '"',
          "DELIVERABLE",
          d.id,
        );
      });
      /* Piece-rate: wallet credit + slab (shared/wallet.js). Idempotent. */
      if (root.Wallet) root.Wallet.settleOnApprove(d);
      /* "approve only" self task: paid by the hourly rate. The time is fixed:
         the assigned time is paid in full, even when the work was finished
         sooner (no assigned time → the time actually logged). */
      if (d.origin === "SELF" && d.selfStandalone && !d.hourlyPaid) {
        var hpFixed = (d.estimateSecs || 0) > 0;
        var hpSecs = hpFixed ? d.estimateSecs : d.loggedSecs || 0,
          hpTotal = 0,
          hpIds = d.assigneeIds || [];
        hpIds.forEach(function (aid) {
          var he = DB.employees.find(function (x) {
            return x.id === aid;
          });
          var rate = he ? he.costPerHourPaise || 0 : 0;
          var amt = Math.round(
            (hpSecs / Math.max(1, hpIds.length) / 3600) * rate,
          );
          if (amt <= 0) return;
          hpTotal += amt;
          DB.walletEntries.unshift({
            id: U.newId("w"),
            employeeId: aid,
            deliverableId: d.id,
            projectId: d.projectId,
            type: "TASK_CREDIT",
            amountPaise: amt,
            why:
              '"' +
              d.title +
              '" approved \u2014 ' +
              S.TIME.fmtShort(Math.round(hpSecs / Math.max(1, hpIds.length))) +
              (hpFixed ? " assigned time" : "") +
              " \u00d7 " +
              U.fmtRupee(rate).replace(".00", "") +
              "/hr",
            createdAt: new Date().toISOString(),
            meta: {
              hourly: true,
              secs: hpSecs,
              ratePaise: rate,
              fixed: hpFixed,
              loggedSecs: d.loggedSecs || 0,
              date: (function () {
                var t = U.isoDate(new Date()),
                  w = U.workDayOf(d) || t;
                return w > t ? t : w;
              })(),
            },
          });
        });
        d.hourlyPaid = {
          secs: hpSecs,
          amountPaise: hpTotal,
          at: new Date().toISOString(),
        };
      }
      /* project / admin-assigned task: paid by the hourly rate too */
      if (hourlyEligible(d)) {
        var hpPeople = (d.assigneeIds || []).slice();
        DB.subtasks.forEach(function (s) {
          if (s.deliverableId === d.id && s.assigneeId != null)
            hpPeople.push(s.assigneeId);
        });
        payHourly(d, hpPeople);
        var hpOn = hourlyPaidOn(d);
        if (hpOn.amountPaise > 0)
          d.hourlyPaid = {
            secs: hpOn.secs,
            amountPaise: hpOn.amountPaise,
            at: new Date().toISOString(),
          };
      }
      if (!d.costSnapshot) {
        var _secs = d.loggedSecs || 0;
        if (d.hourlyPaid) {
          /* paid by the hourly rate for the assigned time: that is its cost */
          d.costSnapshot = {
            mode: "HOURLY",
            secs: d.hourlyPaid.secs,
            ratePaise: d.hourlyPaid.secs
              ? Math.round(
                  (d.hourlyPaid.amountPaise * 3600) / d.hourlyPaid.secs,
                )
              : 0,
            costPaise: d.hourlyPaid.amountPaise,
            at: new Date().toISOString(),
          };
        } else if (d.pricingMode === "PIECE" && d.settlement) {
          d.costSnapshot = {
            mode: "PIECE",
            secs: _secs,
            costPaise: d.settlement.finalPaise,
            ratePaise: null,
            at: new Date().toISOString(),
          };
        } else {
          var _rates = (d.assigneeIds || []).map(function (aid) {
            var e2 = DB.employees.find(function (x) {
              return x.id === aid;
            });
            return e2 ? e2.costPerHourPaise || 0 : 0;
          });
          var _avg = _rates.length
            ? Math.round(
                _rates.reduce(function (a2, b2) {
                  return a2 + b2;
                }, 0) / _rates.length,
              )
            : 0;
          d.costSnapshot = {
            mode: "HOURLY",
            secs: _secs,
            ratePaise: _avg,
            costPaise: Math.round((_secs / 3600) * _avg),
            at: new Date().toISOString(),
          };
        }
      }
      logActivity(
        "\u2705",
        "#ECFDF5",
        "Deliverable <strong>" + U.esc(d.title) + "</strong> approved",
      );

      /* Milestone auto-complete */
      if (d.milestoneId) {
        var siblings = DB.deliverables.filter(function (x) {
          return x.milestoneId === d.milestoneId;
        });
        if (
          siblings.length &&
          siblings.every(function (x) {
            return x.status === "DONE";
          })
        ) {
          var ms = findOr404(DB.milestones, d.milestoneId);
          if (ms && ms.status !== "DONE") {
            ms.status = "DONE";
            logActivity(
              "\uD83C\uDF89",
              "#ECFDF5",
              "Milestone <strong>" + U.esc(ms.title) + "</strong> completed",
            );
            notify(
              DB.adminUser.id,
              "INFO",
              "Milestone complete",
              '"' + ms.title + '" — ready to invoice',
              "MILESTONE",
              ms.id,
            );
          }
        }
      }
      autoCompleteProject(d.projectId);
      return ok(clone(d));
    },

    rejectDeliverable: function (id, reason) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Deliverable not found", "NOT_FOUND");
      if (!String(reason || "").trim())
        return fail("A rejection reason is required", "VALIDATION");
      d.status = "REJECTED";
      d.approvalState = "REJECTED";
      d.rejectionReason = String(reason).trim();
      d.timeline.push({
        type: "reject",
        text: "Returned for revision — " + d.rejectionReason,
        time: new Date().toISOString(),
      });
      if (root.Wallet) root.Wallet.onDeliverableRejected(d);
      (d.assigneeIds || []).forEach(function (aid) {
        notify(
          aid,
          "REJECTED",
          "Task returned for revision",
          '"' + d.title + '" — tap to see reason',
          "DELIVERABLE",
          d.id,
        );
      });
      logActivity(
        "\u2715",
        "#FEF2F2",
        "Deliverable <strong>" +
          U.esc(d.title) +
          "</strong> returned for revision",
      );
      return ok(clone(d));
    },

    reassignDeliverable: function (id, assigneeIds) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Deliverable not found", "NOT_FOUND");
      if (!assigneeIds || !assigneeIds.length)
        return fail("At least one assignee is required", "VALIDATION");
      d.assigneeIds = assigneeIds.slice();
      var names = assigneeIds
        .map(function (i) {
          var e = findOr404(DB.employees, i);
          return e ? e.name : "?";
        })
        .join(", ");
      d.timeline.push({
        type: "assign",
        text: "Reassigned to " + names,
        time: new Date().toISOString(),
      });
      assigneeIds.forEach(function (aid) {
        notify(
          aid,
          "ASSIGNED",
          "Task assigned to you",
          '"' + d.title + '"',
          "DELIVERABLE",
          d.id,
        );
      });
      return ok(clone(d));
    },

    addDeliverableComment: function (id, fromId, text) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Deliverable not found", "NOT_FOUND");
      if (!String(text || "").trim())
        return fail("Message cannot be empty", "VALIDATION");
      if (!d.comments) d.comments = [];
      d.comments.push({
        fromId: fromId,
        text: String(text).trim(),
        time: new Date().toISOString(),
      });
      return ok(clone(d));
    },

    addDeliverableFiles: function (id, files, which) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Deliverable not found", "NOT_FOUND");
      var target = which === "brief" ? "briefFiles" : "submissionFiles";
      if (!d[target]) d[target] = [];
      (files || []).forEach(function (f) {
        d[target].push(S.normFile(f));
      });
      return ok(clone(d));
    },
    removeDeliverableFile: function (id, index, which) {
      var d = findOr404(DB.deliverables, id);
      if (!d) return fail("Deliverable not found", "NOT_FOUND");
      var target = which === "brief" ? "briefFiles" : "submissionFiles";
      (d[target] || []).splice(index, 1);
      return ok(clone(d));
    },

    /* ── subtasks ──────────────────────────────────────────────────────── */
    getSubtasks: function (deliverableId) {
      var rows =
        deliverableId == null
          ? DB.subtasks
          : DB.subtasks.filter(function (s) {
              return String(s.deliverableId) === String(deliverableId);
            });
      return list(rows);
    },
    createSubtask: function (payload) {
      if (!payload || !payload.title)
        return fail("Task title is required", "VALIDATION");
      if (payload.deliverableId == null)
        return fail("Deliverable is required", "VALIDATION");
      var d = findOr404(DB.deliverables, payload.deliverableId);
      if (!d) return fail("Deliverable not found", "NOT_FOUND");
      var maxId = DB.subtasks.reduce(function (m, x) {
        return Math.max(m, Number(x.id) || 0);
      }, 6000);
      var seeded = Object.assign(
        { id: maxId + 1, createdAt: new Date().toISOString() },
        payload,
      );
      /* Employee-created/self-assigned subtasks are review items by design.
         The access layer stamps origin/approval fields, and this server-side
         rule keeps direct engine calls consistent as well. */
      if (
        seeded.origin === "SELF" ||
        (seeded.createdById != null &&
          seeded.assigneeId != null &&
          Number(seeded.createdById) === Number(seeded.assigneeId))
      ) {
        seeded.origin = "SELF";
        seeded.status = "IN_REVIEW";
        seeded.approvalState = "PENDING";
      }
      var st = S.Shape.subtask(seeded);
      DB.subtasks.push(st);
      if (seeded.payApproved && st.origin !== "SELF" && st.status === "DONE") {
        st.payApproved = true;
        payHourly(d, [st.assigneeId], st.title);
      }
      if (st.origin === "SELF") {
        var creator = DB.employees.find(function (e) {
          return Number(e.id) === Number(st.createdById);
        });
        notify(
          DB.adminUser.id,
          "REVIEW",
          "Self-assigned task pending approval",
          (creator ? creator.name : "Employee") +
            ' created "' +
            st.title +
            '" under deliverable ' +
            (d.title || "—") +
            ".",
          "SUBTASK",
          st.id,
        );
        logActivity(
          "📝",
          "#F5F3FF",
          "<strong>" +
            U.esc(creator ? creator.name : "Employee") +
            "</strong> created self-task <strong>" +
            U.esc(st.title) +
            "</strong> for review",
        );
      } else if (st.assigneeId != null && st.assigneeId !== st.createdById) {
        notify(
          st.assigneeId,
          "ASSIGNED",
          "Task assigned to you",
          '"' + st.title + '" under ' + (d.title || "deliverable"),
          "SUBTASK",
          st.id,
        );
      }
      return ok(clone(st));
    },
    updateSubtask: function (id, patch) {
      var s = findOr404(DB.subtasks, id);
      if (!s) return fail("Task not found", "NOT_FOUND");
      /* submitted for review: a timer still running on this task is stopped
         (and its time saved), exactly like submitting a deliverable */
      if (
        patch &&
        /^(IN_REVIEW|SUBMITTED)$/i.test(String(patch.status || ""))
      ) {
        var openOnIt = DB.timeEntries.find(function (t) {
          return !t.endedAt && Number(t.subtaskId) === Number(s.id);
        });
        if (openOnIt) DataAPI.stopTimer(openOnIt.employeeId);
        if (!s.timeline) s.timeline = [];
        var forReview =
          String(s.approvalState || "").toUpperCase() === "APPROVED";
        s.timeline.push({
          type: "submit",
          text: forReview ? "Submitted for review" : "Sent for approval",
          time: new Date().toISOString(),
        });
        var who = DB.employees.find(function (e) {
          return Number(e.id) === Number(s.assigneeId);
        });
        var par = DB.deliverables.find(function (x) {
          return Number(x.id) === Number(s.deliverableId);
        });
        notify(
          DB.adminUser.id,
          "REVIEW",
          forReview ? "Task submitted for review" : "Task sent for approval",
          (who ? who.name : "Employee") +
            ' \u2014 "' +
            s.title +
            '" under ' +
            (par ? par.title : "a deliverable"),
          "SUBTASK",
          s.id,
        );
      }
      Object.assign(s, patch || {});
      if (patch && patch.status) {
        s.status = S.normStatus(patch.status);
        if (s.status === "DONE" && !s.completedAt)
          s.completedAt = new Date().toISOString();
        if (s.status !== "DONE") s.completedAt = null;
        /* the admin marked it done (only the admin can send payApproved):
           the completed work is paid like an approved completion */
        if (s.status === "DONE" && patch.payApproved) {
          s.payApproved = true;
          var upPar = findOr404(DB.deliverables, s.deliverableId);
          if (upPar) payHourly(upPar, [s.assigneeId], s.title, U.workDayOf(s));
        }
      }
      return ok(clone(s));
    },
    approveSubtask: function (id) {
      var s = findOr404(DB.subtasks, id);
      if (!s) return fail("Task not found", "NOT_FOUND");
      var completionReview =
        String(s.approvalState || "").toUpperCase() === "COMPLETION_PENDING";
      if (completionReview) {
        s.status = "DONE";
        s.approvalState = "APPROVED";
        s.rejectionReason = null;
        s.completedAt = s.completedAt || new Date().toISOString();
        if (!s.timeline) s.timeline = [];
        s.timeline.push({
          type: "approve",
          text: "Completed work approved by Admin",
          time: new Date().toISOString(),
        });
        notify(
          s.assigneeId,
          "APPROVED",
          "Task completion approved",
          '"' + s.title + '" is completed and approved.',
          "SUBTASK",
          s.id,
        );
        s.payApproved = true;
        var sParent = findOr404(DB.deliverables, s.deliverableId);
        if (sParent)
          payHourly(sParent, [s.assigneeId], s.title, U.workDayOf(s));
      } else {
        /* Initial approval only unlocks the task for work. */
        s.status = "TODO";
        s.approvalState = "APPROVED";
        s.rejectionReason = null;
        s.completedAt = null;
        if (!s.timeline) s.timeline = [];
        s.timeline.push({
          type: "approve",
          text: "Approved by Admin — ready to start",
          time: new Date().toISOString(),
        });
        notify(
          s.assigneeId,
          "APPROVED",
          "Task approved",
          '"' + s.title + '" is approved and ready to start.',
          "SUBTASK",
          s.id,
        );
      }
      return ok(clone(s));
    },
    rejectSubtask: function (id, reason) {
      var s = findOr404(DB.subtasks, id);
      if (!s) return fail("Task not found", "NOT_FOUND");
      if (!String(reason || "").trim())
        return fail("A rejection reason is required", "VALIDATION");
      /* Returned after a completion review: the task stays approved for work,
         so the employee can start the timer again, fix it and resubmit.
         Returned at the first review: the task itself was not accepted. */
      var wasCompletion =
        String(s.approvalState || "").toUpperCase() === "COMPLETION_PENDING";
      s.status = "REJECTED";
      s.approvalState = wasCompletion ? "APPROVED" : "REJECTED";
      s.rejectionReason = String(reason).trim();
      s.completedAt = null;
      if (!s.timeline) s.timeline = [];
      s.timeline.push({
        type: "reject",
        text: "Returned — " + s.rejectionReason,
        time: new Date().toISOString(),
      });
      notify(
        s.assigneeId,
        "REJECTED",
        "Task returned for revision",
        '"' + s.title + '"',
        "SUBTASK",
        s.id,
      );
      return ok(clone(s));
    },
    deleteSubtask: function (id) {
      var s = findOr404(DB.subtasks, id);
      if (!s) return fail("Task not found", "NOT_FOUND");
      DB.subtasks = DB.subtasks.filter(function (x) {
        return x.id !== s.id;
      });
      return ok(true);
    },

    /* ── time tracking ─────────────────────────────────────────────────── */
    startTimer: function (employeeId, deliverableId, subtaskId) {
      var subtask = null;
      if (selfWaiting(findOr404(DB.deliverables, deliverableId)))
        return fail(
          "The admin has to approve this task before you can start it",
          "INVALID_STATE",
        );
      if (subtaskId != null) {
        subtask = findOr404(DB.subtasks, subtaskId);
        if (!subtask) return fail("Task not found", "NOT_FOUND");
        if (Number(subtask.deliverableId) !== Number(deliverableId))
          return fail("Task does not belong to this deliverable", "VALIDATION");
        if (Number(subtask.assigneeId) !== Number(employeeId))
          return fail("You are not assigned to this task", "FORBIDDEN");
        if (String(subtask.approvalState || "").toUpperCase() !== "APPROVED")
          return fail(
            "Admin approval is required before you can start this task",
            "INVALID_STATE",
          );
        /* Backward compatibility: older approved subtasks were stored as DONE
           even though no work had been logged. They are approved-and-ready,
           not completed, so unlock them on the first Start click. */
        if (subtask.status === "DONE" && !(Number(subtask.loggedSecs) > 0)) {
          subtask.status = "TODO";
          subtask.completedAt = null;
        }
        if (subtask.status === "DONE")
          return fail("This task is already completed", "INVALID_STATE");
      }
      if (root.Wallet) {
        var parentD = findOr404(DB.deliverables, deliverableId);
        var onParent =
          !subtask ||
          (parentD &&
            (parentD.assigneeIds || [])
              .map(Number)
              .indexOf(Number(employeeId)) >= 0);
        if (onParent) {
          var chk = root.Wallet.canStart(employeeId, deliverableId);
          if (!chk.ok) return fail(chk.reason, chk.code);
        } else if (parentD && parentD.blocked) {
          return fail(
            "This deliverable is blocked: " + parentD.blocked.reason,
            "BLOCKED",
          );
        }
      }
      var running = DB.timeEntries.find(function (t) {
        return (
          t.employeeId === employeeId &&
          !t.endedAt &&
          Number(t.deliverableId) === Number(deliverableId) &&
          Number(t.subtaskId || 0) === Number(subtaskId || 0)
        );
      });
      if (running) return ok(clone(running));
      DataAPI.stopTimer(employeeId);

      var entry = S.Shape.timeEntry({
        id: U.newId("te"),
        employeeId: employeeId,
        deliverableId: deliverableId,
        subtaskId: subtaskId != null ? subtaskId : null,
        startedAt: new Date().toISOString(),
        source: "TIMER",
      });
      DB.timeEntries.push(entry);

      var d = findOr404(DB.deliverables, deliverableId);
      if (subtask) {
        if (subtask.status === "TODO" || subtask.status === "REJECTED")
          subtask.status = "IN_PROGRESS";
        if (!subtask.timeline) subtask.timeline = [];
        subtask.timeline.push({
          type: "start",
          text: "Started work",
          time: entry.startedAt,
        });
        if (d && d.status === "TODO") {
          d.status = "IN_PROGRESS";
          d.timeline.push({
            type: "start",
            text: "Work started from subtask",
            time: entry.startedAt,
          });
        }
      } else if (d && d.status === "TODO") {
        d.status = "IN_PROGRESS";
        d.timeline.push({
          type: "start",
          text: "Work started",
          time: entry.startedAt,
        });
      }
      return ok(clone(entry));
    },
    stopTimer: function (employeeId) {
      var open = DB.timeEntries.filter(function (t) {
        return t.employeeId === employeeId && !t.endedAt;
      });
      var now = new Date().toISOString();
      open.forEach(function (t) {
        finishTimeEntry(t, now, U.isoDate(new Date()));
      });
      return ok(open.length);
    },
    /* Timers left running from an earlier day (no "Log out") are stopped at
       11:59 PM of their day. Run by the server every minute. */
    closeStaleTimers: function () {
      var n = 0;
      DB.timeEntries.slice().forEach(function (t) {
        if (closeIfStale(t)) n++;
      });
      return ok(n);
    },
    getOpenTimer: function (employeeId) {
      /* on the server: a timer from an earlier day is closed before anyone resumes it */
      if (ON_SERVER)
        DB.timeEntries
          .filter(function (x) {
            return x.employeeId === employeeId && !x.endedAt;
          })
          .forEach(closeIfStale);
      var t = DB.timeEntries.find(function (x) {
        return x.employeeId === employeeId && !x.endedAt;
      });
      return ok(t ? clone(t) : null);
    },

    /* ── attendance ────────────────────────────────────────────────────── */
    getAttendance: function (filter) {
      filter = filter || {};
      var rows = DB.attendance.slice();
      if (filter.employeeId != null)
        rows = rows.filter(function (a) {
          return a.employeeId === Number(filter.employeeId);
        });
      if (filter.date)
        rows = rows.filter(function (a) {
          return a.date === filter.date;
        });
      rows.sort(function (a, b) {
        return a.date < b.date ? 1 : -1;
      });
      return list(rows);
    },
    ensureTodayAttendance: function (employeeId) {
      /* Explicit check-in endpoint. Merely logging into the employee portal
         must never mark attendance as present. */
      var today = U.isoDate(new Date());
      var a = DB.attendance.find(function (x) {
        return x.employeeId === employeeId && x.date === today;
      });
      if (!a) {
        var _in = new Date().toISOString();
        a = S.Shape.attendanceDay({
          id: "att_" + employeeId + "_" + today,
          employeeId: employeeId,
          date: today,
          status: "PRESENT",
          firstInAt: _in,
          lastSeenAt: _in,
          sessions: [{ inAt: _in, outAt: null }],
        });
        DB.attendance.unshift(a);
      } else {
        var _in2 = new Date().toISOString();
        if (!a.firstInAt) a.firstInAt = _in2;
        a.lastOutAt = null;
        a.lastSeenAt = _in2;
        if (a.status === "ABSENT" || !a.status) a.status = "PRESENT";
        if (!Array.isArray(a.sessions)) a.sessions = [];
        var _last = a.sessions[a.sessions.length - 1];
        if (!_last || _last.outAt) a.sessions.push({ inAt: _in2, outAt: null });
      }
      return ok(clone(a));
    },
    updateAttendance: function (id, patch) {
      var a = findOr404(DB.attendance, id);
      if (!a) return fail("Attendance record not found", "NOT_FOUND");
      Object.assign(a, patch || {});
      return ok(clone(a));
    },
    addBreak: function (employeeId, brk) {
      var today = U.isoDate(new Date());
      var a = DB.attendance.find(function (x) {
        return x.employeeId === employeeId && x.date === today;
      });
      if (!a) return fail("No attendance record for today", "NOT_FOUND");
      a.breaks.push(brk);
      return ok(clone(a));
    },

    /* ── invoices ──────────────────────────────────────────────────────── */
    getInvoices: function (filter) {
      filter = filter || {};
      var rows = DB.invoices.slice();
      if (filter.projectId != null)
        rows = rows.filter(function (i) {
          return i.projectId === Number(filter.projectId);
        });
      if (filter.status)
        rows = rows.filter(function (i) {
          return i.status === S.normInvoiceStatus(filter.status);
        });
      return list(rows);
    },
    peekInvoiceNumber: function () {
      return ok(invCounter().peek());
    },
    createInvoice: function (payload) {
      var r = buildInvoice(payload);
      if (r.error) return fail(r.error, "VALIDATION");
      return ok(clone(r.invoice));
    },

    /* ── recurring invoices (retainers, monthly fees, AMC …) ─────────────
       A plan makes a new invoice every week / month / quarter / year.
       The server checks every morning; creating a plan whose start date is
       today (or earlier) makes the first invoice straight away. */
    getRecurringInvoices: function () {
      return list(recurList());
    },
    createRecurringInvoice: function (plan) {
      plan = plan || {};
      var err = checkPlan(plan);
      if (err) return fail(err, "VALIDATION");
      var p = {
        id: U.newId("rec"),
        name: String(plan.name || plan.clientName)
          .trim()
          .slice(0, 120),
        clientName: String(plan.clientName).trim(),
        clientEmail: String(plan.clientEmail || "").trim(),
        clientGstin: plan.clientGstin || "",
        placeOfSupply: plan.placeOfSupply || "",
        projectId:
          plan.projectId != null && plan.projectId !== ""
            ? Number(plan.projectId)
            : null,
        subject: String(plan.subject || "").slice(0, 200),
        lines: plan.lines,
        notes: String(plan.notes || ""),
        frequency: String(plan.frequency).toUpperCase(),
        startDate: plan.startDate || U.isoDate(new Date()),
        endDate: plan.endDate || null,
        maxCount: plan.maxCount
          ? Math.max(1, Math.floor(Number(plan.maxCount)))
          : null,
        dueInDays:
          plan.dueInDays != null && plan.dueInDays !== ""
            ? Math.max(0, Math.floor(Number(plan.dueInDays)))
            : 15,
        autoSend: !!plan.autoSend,
        active: true,
        status: "ACTIVE",
        count: 0,
        nextDate: plan.startDate || U.isoDate(new Date()),
        lastInvoiceId: null,
        invoiceIds: [],
        createdAt: new Date().toISOString(),
      };
      recurList().unshift(p);
      var made = runRecurring(U.isoDate(new Date()), p.id);
      logActivity(
        "\uD83D\uDD01",
        "#EFF6FF",
        "Recurring invoice <strong>" +
          U.esc(p.name) +
          "</strong> set up \u2014 " +
          p.frequency.toLowerCase(),
      );
      var out = clone(p);
      out.created = made;
      return ok(out);
    },
    updateRecurringInvoice: function (id, patch) {
      var p = findOr404(recurList(), id);
      if (!p) return fail("Recurring invoice not found", "NOT_FOUND");
      patch = patch || {};
      var next = Object.assign({}, p, patch);
      var err = checkPlan(next);
      if (err) return fail(err, "VALIDATION");
      [
        "name",
        "clientName",
        "clientEmail",
        "clientGstin",
        "placeOfSupply",
        "subject",
        "lines",
        "notes",
        "endDate",
        "maxCount",
        "dueInDays",
        "autoSend",
        "nextDate",
      ].forEach(function (k) {
        if (patch[k] !== undefined) p[k] = patch[k];
      });
      if (patch.frequency) p.frequency = String(patch.frequency).toUpperCase();
      if (patch.active !== undefined && p.status !== "COMPLETED") {
        p.active = !!patch.active;
        p.status = p.active ? "ACTIVE" : "PAUSED";
      }
      return ok(clone(p));
    },
    deleteRecurringInvoice: function (id) {
      var L = recurList(),
        i = L.findIndex(function (x) {
          return String(x.id) === String(id);
        });
      if (i < 0) return fail("Recurring invoice not found", "NOT_FOUND");
      L.splice(i, 1); // invoices already made stay
      return ok(true);
    },
    /* server job: make every invoice that is due up to `today` */
    /* make next month's copy of every monthly milestone that is due
       (server scheduler once a day; the admin app also checks on open) */
    runRecurringMilestones: function (today) {
      return ok(runRecurringMilestones(today || U.isoDate(new Date())));
    },
    runRecurringInvoices: function (today) {
      return ok(runRecurring(today || U.isoDate(new Date())));
    },
    updateInvoice: function (id, patch) {
      var i = findOr404(DB.invoices, id);
      if (!i) return fail("Invoice not found", "NOT_FOUND");
      if (
        i.status !== "DRAFT" &&
        patch &&
        (patch.lines || patch.subtotalPaise != null)
      )
        return fail(
          "An issued invoice cannot be edited. Cancel it and raise a new one.",
          "IMMUTABLE",
        );
      patch = Object.assign({}, patch || {});
      /* money, status and history only change through send / payment / cancel */
      [
        "id",
        "number",
        "status",
        "paidPaise",
        "payments",
        "subtotalPaise",
        "cgstPaise",
        "sgstPaise",
        "igstPaise",
        "totalPaise",
        "sentAt",
        "lastSentAt",
        "paidAt",
        "cancelledAt",
        "autoCreated",
      ].forEach(function (k) {
        delete patch[k];
      });
      if (i.status !== "DRAFT") {
        delete patch.placeOfSupply;
        delete patch.lines;
      } // tax on an issued invoice stays as issued
      if (patch.lines && (!Array.isArray(patch.lines) || !patch.lines.length))
        return fail("Add at least one line item", "VALIDATION");
      var sub = (patch.lines || i.lines || []).reduce(function (s, l) {
        return (
          s + Math.round((Number(l.qty) || 0) * (Number(l.ratePaise) || 0))
        );
      }, 0);
      if (patch.lines && sub <= 0)
        return fail("Invoice total must be greater than zero", "VALIDATION");
      Object.assign(i, patch);
      if (patch.lines || patch.placeOfSupply !== undefined) {
        // draft edited: work the totals out again
        var g = U.computeGst(
          sub,
          DB.settings.gstRate,
          DB.settings.stateCode,
          i.placeOfSupply,
        );
        i.subtotalPaise = sub;
        i.cgstPaise = g.cgstPaise;
        i.sgstPaise = g.sgstPaise;
        i.igstPaise = g.igstPaise;
        i.totalPaise = g.totalPaise;
      }
      return ok(clone(i));
    },
    sendInvoice: function (id) {
      var i = findOr404(DB.invoices, id);
      if (!i) return fail("Invoice not found", "NOT_FOUND");
      if (!i.clientEmail)
        return fail("Client email is required before sending", "VALIDATION");
      if (i.status === "CANCELLED")
        return fail("A cancelled invoice cannot be sent", "INVALID_STATE");
      if (i.status === "PAID")
        return fail("This invoice is already fully paid", "INVALID_STATE");
      /* sending again (a reminder) keeps a part-paid invoice part-paid */
      if (i.status !== "PARTIALLY_PAID") i.status = "SENT";
      i.sentAt = i.sentAt || new Date().toISOString();
      i.lastSentAt = new Date().toISOString();
      logActivity(
        "\uD83D\uDCE7",
        "#EFF6FF",
        "Invoice <strong>" +
          U.esc(i.number) +
          "</strong> sent to " +
          U.esc(i.clientName),
      );
      return ok(clone(i));
    },
    /* meta (optional): { date: 'YYYY-MM-DD', method: 'UPI'|'Bank transfer'|…, reference, note }
       Every payment is kept in i.payments so the invoice shows a real history. */
    recordPayment: function (id, amountPaise, meta) {
      var i = findOr404(DB.invoices, id);
      if (!i) return fail("Invoice not found", "NOT_FOUND");
      /* A draft that the client paid (e.g. invoice shared on WhatsApp or by hand)
         becomes issued automatically — no need to email it first. */
      if (i.status === "DRAFT") {
        i.status = "SENT";
        i.sentAt = i.sentAt || new Date().toISOString();
        i.issuedWithoutEmail = true;
      }
      if (i.status === "CANCELLED")
        return fail("This invoice is cancelled", "INVALID_STATE");
      if (i.status === "PAID")
        return fail("This invoice is already fully paid", "INVALID_STATE");
      var amt = Math.round(Number(amountPaise) || 0);
      if (amt <= 0)
        return fail("Payment amount must be greater than zero", "VALIDATION");
      var balance = (i.totalPaise || 0) - (i.paidPaise || 0);
      if (amt > balance)
        return fail(
          "Payment is more than the balance due (" + U.fmtRupee(balance) + ")",
          "VALIDATION",
        );
      meta = meta || {};
      var date =
        meta.date && /^\d{4}-\d{2}-\d{2}$/.test(meta.date)
          ? meta.date
          : U.isoDate(new Date());
      if (date > U.isoDate(new Date()))
        return fail("Payment date cannot be in the future", "VALIDATION");
      i.payments = i.payments || [];
      i.payments.push({
        id: U.newId("pay"),
        amountPaise: amt,
        date: date,
        method: String(meta.method || "Bank transfer").slice(0, 40),
        reference: String(meta.reference || "").slice(0, 80),
        note: String(meta.note || "").slice(0, 300),
        recordedAt: new Date().toISOString(),
      });
      i.paidPaise = (i.paidPaise || 0) + amt;
      i.status = i.paidPaise >= i.totalPaise ? "PAID" : "PARTIALLY_PAID";
      if (i.status === "PAID") i.paidAt = date;
      logActivity(
        "\uD83D\uDCB0",
        "#ECFDF5",
        "Payment of " +
          U.fmtRupee(amt) +
          " recorded on <strong>" +
          U.esc(i.number) +
          "</strong>",
      );
      return ok(clone(i));
    },
    cancelInvoice: function (id, reason) {
      var i = findOr404(DB.invoices, id);
      if (!i) return fail("Invoice not found", "NOT_FOUND");
      if (i.paidPaise > 0)
        return fail(
          "A paid invoice cannot be cancelled. Issue a credit note instead.",
          "IMMUTABLE",
        );
      if (i.status === "CANCELLED")
        return fail("This invoice is already cancelled", "INVALID_STATE");
      i.status = "CANCELLED";
      i.cancelledAt = new Date().toISOString();
      i.notes =
        (i.notes ? i.notes + " | " : "") +
        "Cancelled: " +
        (reason || "no reason given");
      return ok(clone(i));
    },
    deleteInvoice: function (id) {
      var i = findOr404(DB.invoices, id);
      if (!i) return fail("Invoice not found", "NOT_FOUND");
      if (i.status !== "DRAFT")
        return fail(
          "Only draft invoices can be deleted. Cancel this invoice instead.",
          "IMMUTABLE",
        );
      DB.invoices = DB.invoices.filter(function (x) {
        return x.id !== i.id;
      });
      return ok(true);
    },
    getUninvoicedMilestones: function () {
      var out = [];
      DB.milestones.forEach(function (m) {
        if (m.status !== "DONE" || !m.billable) return;
        var billed = DB.invoices.some(function (i) {
          return i.milestoneId === m.id && i.status !== "CANCELLED";
        });
        if (!billed) {
          var p = findOr404(DB.projects, m.projectId);
          out.push({ milestone: clone(m), project: p ? clone(p) : null });
        }
      });
      return ok(out);
    },

    /* ── notices ───────────────────────────────────────────────────────── */
    /* employeeId given → only notices sent to that employee (employee app) */
    getNotices: function (employeeId) {
      if (employeeId != null) {
        var id = Number(employeeId);
        return list(
          DB.notices.filter(function (n) {
            if (String(n.status).toUpperCase() !== "SENT") return false;
            var reads = (n.readBy || []).map(Number),
              unread = (n.notReadBy || []).map(Number);
            var targets = reads.concat(unread);
            if (targets.indexOf(id) >= 0) return true;
            if (n.recipients === "all") return true;
            return (
              Array.isArray(n.recipients) &&
              n.recipients.map(Number).indexOf(id) >= 0
            );
          }),
        );
      }
      return list(DB.notices);
    },
    createNotice: function (payload) {
      if (!payload || !payload.title)
        return fail("Notice title is required", "VALIDATION");
      if (!String(payload.content || "").trim())
        return fail("Notice content cannot be empty", "VALIDATION");
      var notice = {
        id: U.newId("nt"),
        title: payload.title,
        content: U.sanitizeHtml(payload.content), // XSS — sanitize on write
        date: U.isoDate(new Date()),
        recipients: normRecipients(payload.recipients),
        priority: payload.priority || "Normal",
        status: payload.status || "Draft",
        readBy: [],
        notReadBy: [],
        attachments: payload.attachments || [],
      };
      if (notice.status === "Sent")
        notice.notReadBy = recipientIds(notice.recipients);
      DB.notices.unshift(notice);
      return ok(clone(notice));
    },
    updateNotice: function (id, patch) {
      var n = findOr404(DB.notices, id);
      if (!n) return fail("Notice not found", "NOT_FOUND");
      if (patch && patch.content) patch.content = U.sanitizeHtml(patch.content);
      if (patch && patch.recipients !== undefined)
        patch.recipients = normRecipients(patch.recipients);
      Object.assign(n, patch || {});
      return ok(clone(n));
    },
    sendNotice: function (id) {
      var n = findOr404(DB.notices, id);
      if (!n) return fail("Notice not found", "NOT_FOUND");
      n.status = "Sent";
      n.date = U.isoDate(new Date());
      var targets = recipientIds(n.recipients);
      if (!targets.length)
        return fail(
          "Nobody to send this notice to \u2014 pick at least one active employee",
          "VALIDATION",
        );
      n.notReadBy = targets.filter(function (t) {
        return (n.readBy || []).indexOf(t) < 0;
      });
      /* each person gets an in-app notification; the server emails every one of them */
      var urgent = String(n.priority || "").toLowerCase() === "urgent";
      targets.forEach(function (t) {
        notify(
          t,
          "INFO",
          (urgent ? "Urgent notice: " : "New notice: ") + n.title,
          urgent
            ? "Urgent notice from " +
                ((DB.settings && DB.settings.companyName) || "the admin")
            : "Notice from " +
                ((DB.settings && DB.settings.companyName) || "the admin"),
          "NOTICE",
          n.id,
        );
      });
      logActivity(
        "\uD83D\uDCE2",
        "#FFFBEB",
        "Notice <strong>" +
          U.esc(n.title) +
          "</strong> sent to " +
          targets.length +
          " people",
      );
      return ok(clone(n));
    },
    markNoticeRead: function (id, employeeId) {
      var n = findOr404(DB.notices, id);
      if (!n) return fail("Notice not found", "NOT_FOUND");
      if ((n.readBy || []).indexOf(employeeId) < 0) n.readBy.push(employeeId);
      employeeId = Number(employeeId);
      n.notReadBy = (n.notReadBy || []).filter(function (x) {
        return Number(x) !== employeeId;
      });
      return ok(clone(n));
    },
    deleteNotice: function (id) {
      DB.notices = DB.notices.filter(function (x) {
        return String(x.id) !== String(id);
      });
      return ok(true);
    },

    /* ── conversations ─────────────────────────────────────────────────── */
    /* withId given → only that employee's chat (the employee app uses this) */
    getConversations: function (withId) {
      if (withId == null) return list(DB.conversations);
      return list(
        DB.conversations.filter(function (c) {
          return (
            Number(c.withId) === Number(withId) ||
            (c.participantIds || []).indexOf(Number(withId)) >= 0
          );
        }),
      );
    },
    sendMessage: function (conversationId, fromId, text) {
      var c = findOr404(DB.conversations, conversationId);
      if (!c) return fail("Conversation not found", "NOT_FOUND");
      if (!String(text || "").trim())
        return fail("Message cannot be empty", "VALIDATION");
      c.msgs.push({
        id: U.newId("m"),
        fromId: fromId,
        text: String(text).trim(),
        at: new Date().toISOString(),
      });
      /* employee ↔ employee chat: the other person gets the unread + notification */
      if (c.kind === "PEER") {
        var other = (c.participantIds || []).find(function (x) {
          return Number(x) !== Number(fromId);
        });
        var sender = DB.employees.find(function (e) {
          return e.id === Number(fromId);
        });
        c.unreadBy = c.unreadBy || {};
        if (other != null) {
          c.unreadBy[other] = (c.unreadBy[other] || 0) + 1;
          notify(
            Number(other),
            "MESSAGE",
            "New message from " + (sender ? sender.name : "a colleague"),
            String(text).trim().slice(0, 120),
            "CONVERSATION",
            c.id,
          );
        }
        return ok(clone(c));
      }
      /* unread = for the admin, empUnread = for the employee */
      var fromAdmin = Number(fromId) === Number(DB.adminUser.id);
      var preview = String(text).trim().slice(0, 120);
      if (fromAdmin) {
        c.empUnread = (c.empUnread || 0) + 1;
        notify(
          c.withId,
          "MESSAGE",
          "New message from " + (DB.adminUser.name || "Admin"),
          preview,
          "CONVERSATION",
          c.id,
        );
      } else {
        c.unread = (c.unread || 0) + 1;
        var who = DB.employees.find(function (e) {
          return e.id === Number(c.withId);
        });
        notify(
          DB.adminUser.id,
          "MESSAGE",
          "New message from " + (who ? who.name : "an employee"),
          preview,
          "CONVERSATION",
          c.id,
        );
      }
      return ok(clone(c));
    },
    /* Delete a message, like WhatsApp.
       forEveryone = true: only the sender can do it; the text is removed for
       both people and "This message was deleted" is shown instead.
       forEveryone = false ("Delete for me"): hidden only for this person. */
    deleteMessage: function (conversationId, msgId, byId, forEveryone) {
      var c = findOr404(DB.conversations, conversationId);
      if (!c) return fail("Conversation not found", "NOT_FOUND");
      var m = (c.msgs || []).find(function (x) {
        return String(x.id) === String(msgId);
      });
      if (!m) return fail("Message not found", "NOT_FOUND");
      byId = Number(byId);
      if (forEveryone) {
        if (Number(m.fromId) !== byId)
          return fail("You can only unsend your own messages", "FORBIDDEN");
        if (!m.deleted) {
          var oldText = m.text;
          m.deleted = true;
          m.deletedAt = new Date().toISOString();
          m.text = "";
          /* the notification that showed this message is cleared too */
          (DB.notifications || []).forEach(function (n) {
            if (
              n.kind === "MESSAGE" &&
              String(n.entityId) === String(c.id) &&
              n.body === String(oldText || "").slice(0, 120)
            )
              n.body = "This message was deleted";
          });
        }
      } else {
        m.hiddenFor = (m.hiddenFor || []).map(Number);
        if (m.hiddenFor.indexOf(byId) < 0) m.hiddenFor.push(byId);
      }
      return ok(clone(c));
    },
    /* "Delete chat", like WhatsApp: the whole chat disappears for this person
       only; the other person keeps theirs. New messages show up again. */
    clearConversation: function (conversationId, byId) {
      var c = findOr404(DB.conversations, conversationId);
      if (!c) return fail("Conversation not found", "NOT_FOUND");
      byId = Number(byId);
      c.clearedAt = c.clearedAt || {};
      c.clearedAt[byId] = new Date().toISOString();
      if (c.kind === "PEER") {
        c.unreadBy = c.unreadBy || {};
        c.unreadBy[byId] = 0;
      } else if (byId === Number(DB.adminUser.id)) c.unread = 0;
      else c.empUnread = 0;
      return ok(clone(c));
    },
    /* Admin opens a chat with an employee: reuse the existing one or start a new one */
    startConversation: function (withId) {
      var emp = findOr404(DB.employees, withId);
      if (!emp) return fail("Employee not found", "NOT_FOUND");
      var c = DB.conversations.find(function (x) {
        return Number(x.withId) === emp.id;
      });
      if (!c) {
        c = { id: U.newId("conv"), withId: emp.id, unread: 0, msgs: [] };
        DB.conversations.unshift(c);
      }
      return ok(clone(c));
    },
    /* Employee ↔ employee chat (any department): reuse or start one */
    startPeerConversation: function (meId, otherId) {
      var a = Number(meId),
        b = Number(otherId);
      if (a === b) return fail("Pick a colleague, not yourself", "VALIDATION");
      var me = DB.employees.find(function (e) {
        return e.id === a;
      });
      var other = DB.employees.find(function (e) {
        return e.id === b && e.active !== false;
      });
      if (!me || !other) return fail("Employee not found", "NOT_FOUND");
      var c = DB.conversations.find(function (x) {
        return (
          x.kind === "PEER" &&
          (x.participantIds || []).indexOf(a) >= 0 &&
          (x.participantIds || []).indexOf(b) >= 0
        );
      });
      if (!c) {
        c = {
          id: U.newId("conv"),
          kind: "PEER",
          participantIds: [a, b],
          unreadBy: {},
          msgs: [],
        };
        DB.conversations.unshift(c);
      }
      return ok(clone(c));
    },
    /* side: 'EMPLOYEE' clears the employee's unread count, otherwise the admin's;
       in an employee ↔ employee chat, side is the reader's id */
    markConversationRead: function (conversationId, side) {
      var c = findOr404(DB.conversations, conversationId);
      if (c && c.kind === "PEER") {
        c.unreadBy = c.unreadBy || {};
        if (side != null) c.unreadBy[Number(side)] = 0;
        return ok(clone(c));
      }
      if (c) {
        if (side === "EMPLOYEE") c.empUnread = 0;
        else c.unread = 0;
      }
      return ok(c ? clone(c) : null);
    },

    /* ── calendar ──────────────────────────────────────────────────────── */
    getCalendarEvents: function () {
      return list(DB.calendarEvents);
    },
    createCalendarEvent: function (payload) {
      if (!payload || !payload.title)
        return fail("Event title is required", "VALIDATION");
      if (!payload.date) return fail("Event date is required", "VALIDATION");
      var ev = Object.assign(
        { id: U.newId("ev"), color: "#2563EB", type: "Meeting" },
        payload,
      );
      DB.calendarEvents.push(ev);
      return ok(clone(ev));
    },
    deleteCalendarEvent: function (id) {
      DB.calendarEvents = DB.calendarEvents.filter(function (x) {
        return String(x.id) !== String(id);
      });
      return ok(true);
    },

    /* ── notifications ─────────────────────────────────────────────────── */
    getNotifications: function (recipientId) {
      var rows =
        recipientId == null
          ? DB.notifications
          : DB.notifications.filter(function (n) {
              return n.recipientId === recipientId;
            });
      return list(rows);
    },
    markNotificationRead: function (id) {
      var n = DB.notifications.find(function (x) {
        return String(x.id) === String(id);
      });
      if (n) n.read = true;
      return ok(n ? clone(n) : null);
    },
    markAllNotificationsRead: function (recipientId) {
      DB.notifications.forEach(function (n) {
        if (recipientId == null || n.recipientId === recipientId) n.read = true;
      });
      return ok(true);
    },

    /* ── activity / call logs ──────────────────────────────────────────── */
    getActivity: function () {
      return list(DB.activity);
    },
    getCallLogs: function () {
      return list(DB.callLogs);
    },

    getRevenueSeries: function (monthsBack) {
      monthsBack = monthsBack || 6;
      var now = new Date(),
        buckets = [];
      for (var i = monthsBack - 1; i >= 0; i--) {
        var dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
        buckets.push({
          key: dt.getFullYear() + "-" + dt.getMonth(),
          label: dt.toLocaleDateString("en-IN", { month: "short" }),
          billedPaise: 0,
          receivedPaise: 0,
        });
      }
      DB.invoices.forEach(function (inv) {
        if (inv.status === "CANCELLED" || inv.status === "DRAFT") return;
        var dt = new Date(inv.issueDate);
        if (isNaN(dt)) return;
        var b = buckets.find(function (x) {
          return x.key === dt.getFullYear() + "-" + dt.getMonth();
        });
        if (!b) return;
        b.billedPaise += inv.totalPaise;
        b.receivedPaise += inv.paidPaise;
      });
      return ok(buckets);
    },
    getKpis: function () {
      var invs = DB.invoices.filter(function (i) {
        return i.status !== "CANCELLED";
      });
      var billed = invs.reduce(function (s, i) {
        return s + i.totalPaise;
      }, 0);
      var received = invs.reduce(function (s, i) {
        return s + i.paidPaise;
      }, 0);
      var overdue = invs
        .filter(function (i) {
          return i.status === "OVERDUE";
        })
        .reduce(function (s, i) {
          return s + (i.totalPaise - i.paidPaise);
        }, 0);
      var today = U.isoDate(new Date());
      var todayRows = DB.attendance.filter(function (a) {
        return a.date === today;
      });
      var present = todayRows.filter(function (a) {
        return a.status === "PRESENT";
      }).length;
      var onLeave = todayRows.filter(function (a) {
        return a.status === "ON_LEAVE";
      }).length;
      var allDel = DB.deliverables;
      var doneDel = allDel.filter(function (d) {
        return d.status === "DONE";
      }).length;
      var lateDel = allDel.filter(function (d) {
        return d.status !== "DONE" && d.dueAt && Utils.isoDate(d.dueAt) < today;
      }).length;
      return ok({
        billedPaise: billed,
        receivedPaise: received,
        overduePaise: overdue,
        collectionPct: billed > 0 ? Math.round((received / billed) * 100) : 0,
        activeProjects: DB.projects.filter(function (p) {
          return p.status === "ACTIVE";
        }).length,
        totalProjects: DB.projects.length,
        presentToday: present,
        onLeaveToday: onLeave,
        totalEmployees: DB.employees.length,
        attendancePct: DB.employees.length
          ? Math.round((present / DB.employees.length) * 100)
          : 0,
        deliveredCount: doneDel,
        lateCount: lateDel,
        onTimePct: allDel.length
          ? Math.round(((allDel.length - lateDel) / allDel.length) * 100)
          : 100,
        openDeliverables: DB.deliverables.filter(function (d) {
          return d.status !== "DONE";
        }).length,
        pendingReview: DB.deliverables.filter(function (d) {
          return d.status === "IN_REVIEW";
        }).length,
      });
    },

    /* ── derived helpers ───────────────────────────────────────────────── */
    /* Progress of one deliverable, 0–100, from real work:
         done 100 · in review 90 · work done: time logged against the estimate
         (and finished sub-tasks), up to 85 · nothing worked yet 0 (a task that
         is only assigned, or marked "In Progress" without work, stays at 0).
       A running timer counts too, so the bar moves while someone works. */
    deliverableProgress: function (dOrId) {
      var d =
        typeof dOrId === "object"
          ? dOrId
          : (DB.deliverables || []).find(function (x) {
              return String(x.id) === String(dOrId);
            });
      if (!d) return 0;
      if (selfWaiting(d)) return 0; // not approved yet: no work counted
      if (d.status === "DONE") return 100;
      if (d.status === "IN_REVIEW") return 90;
      var logged = d.loggedSecs || 0;
      (DB.timeEntries || []).forEach(function (t) {
        if (
          String(t.deliverableId) === String(d.id) &&
          !t.endedAt &&
          t.startedAt
        )
          logged += Math.max(0, (Date.now() - Date.parse(t.startedAt)) / 1000);
      });
      var subs = (DB.subtasks || []).filter(function (s) {
        return String(s.deliverableId) === String(d.id);
      });
      var subPct = subs.length
        ? (subs.filter(function (s) {
            return s.status === "DONE";
          }).length /
            subs.length) *
          85
        : 0;
      var timePct =
        d.estimateSecs > 0
          ? Math.min(1, logged / d.estimateSecs) * 85
          : logged > 0
            ? 30
            : 0;
      var manual = Math.max(0, Math.min(85, d.progressPct || 0));
      if (logged <= 0 && subPct <= 0) return Math.round(manual);
      return Math.round(Math.max(logged > 0 ? 1 : 0, timePct, subPct, manual));
    },
    /* Project progress: every deliverable's progress, weighted by its
       estimated hours (bigger tasks count more). Projects without
       deliverables use their milestones' status. */
    projectProgress: function (projectId) {
      var pid = Number(projectId);
      var ds = DB.deliverables.filter(function (d) {
        return d.projectId === pid && !selfWaiting(d);
      });
      if (ds.length) {
        var w = 0,
          sum = 0;
        ds.forEach(function (d) {
          var wt = d.estimateSecs > 0 ? d.estimateSecs : 3600;
          w += wt;
          sum += wt * DataAPI.deliverableProgress(d);
        });
        return Math.round(sum / w);
      }
      var ms = DB.milestones.filter(function (m) {
        return m.projectId === pid;
      });
      if (!ms.length) return 0;
      return Math.round(
        ms.reduce(function (s, m) {
          return s + (m.status === "DONE" ? 100 : 0);
        }, 0) / ms.length,
      );
    },
    /* done/total = finished deliverables; pct = real progress of its work */
    milestoneProgress: function (milestoneId) {
      var ds = DB.deliverables.filter(function (d) {
        return d.milestoneId === Number(milestoneId) && !selfWaiting(d);
      });
      if (!ds.length) return { done: 0, total: 0, pct: 0 };
      var done = ds.filter(function (d) {
        return d.status === "DONE";
      }).length;
      var w = 0,
        sum = 0;
      ds.forEach(function (d) {
        var wt = d.estimateSecs > 0 ? d.estimateSecs : 3600;
        w += wt;
        sum += wt * DataAPI.deliverableProgress(d);
      });
      return { done: done, total: ds.length, pct: Math.round(sum / w) };
    },
    employeeScore: function (employeeId) {
      /* Score 0–100 from four REAL signals. A part with no data yet is left
         out and its weight goes to the others — nobody gets free points for
         having no work, and nobody is punished just for being new.
           Delivery   35%  share of assigned work actually finished
                           (partial credit: in review 80%, in progress 40%)
           On time    25%  tasks finished by their due date; open tasks that
                           are already past due count as late
           Accuracy   15%  time taken vs the agreed estimate
           Attendance 25%  days present in the last 30 working days
                           (weekly offs, holidays and approved leave excluded)
         Minus 3 points for every time work was sent back (max 15). */
      var id = Number(employeeId);
      var emp = findOr404(DB.employees, id);
      var ds = (DB.deliverables || []).filter(function (d) {
        return (d.assigneeIds || []).indexOf(id) >= 0;
      });
      var finished = ds.filter(function (d) {
        return d.status === "DONE";
      });
      var parts = [];

      var delivery = null;
      if (ds.length) {
        var credit = ds.reduce(function (s, d) {
          if (d.status === "DONE") return s + 1;
          if (d.status === "IN_REVIEW") return s + 0.8;
          if (d.status === "IN_PROGRESS") return s + 0.4;
          if (d.status === "REJECTED") return s + 0.2;
          return s; // TODO — not started yet
        }, 0);
        delivery = Math.round((credit / ds.length) * 100);
        parts.push([delivery, 35]);
      }

      var doneAt = function (d) {
        if (d.completedAt) return d.completedAt;
        var a = (d.timeline || [])
          .filter(function (t) {
            return t.type === "approve";
          })
          .pop();
        return a ? a.time : null;
      };
      var now = Date.now();
      var dueRows = ds.filter(function (d) {
        return (
          d.dueAt && (d.status === "DONE" || new Date(d.dueAt).getTime() < now)
        );
      });
      var onTime = null;
      if (dueRows.length) {
        onTime = Math.round(
          (dueRows.filter(function (d) {
            if (d.status !== "DONE") return false; // still open and already late
            return S_onTime(d, doneAt(d));
          }).length /
            dueRows.length) *
            100,
        );
        parts.push([onTime, 25]);
      }

      var estRows = finished.filter(function (d) {
        return d.estimateSecs > 0 && d.loggedSecs > 0;
      });
      var accuracy = null;
      if (estRows.length) {
        accuracy = Math.round(
          estRows.reduce(function (s, d) {
            var ratio = d.loggedSecs / d.estimateSecs;
            return s + Math.max(0, 100 - Math.abs(1 - ratio) * 100);
          }, 0) / estRows.length,
        );
        parts.push([accuracy, 15]);
      }

      var weekOff = (DB.hrPolicy && DB.hrPolicy.weekOff) || [0];
      var hol = {};
      (DB.holidays || []).forEach(function (h) {
        if (!h.optional) hol[h.date] = true;
      });
      var leaves = (DB.leaveRequests || []).filter(function (r) {
        return r.employeeId === id && r.status === "APPROVED";
      });
      var onLeave = function (iso) {
        return leaves.some(function (r) {
          return (
            (r.dates || []).indexOf(iso) >= 0 ||
            (r.fromDate <= iso && r.toDate >= iso)
          );
        });
      };
      var recs = {};
      (DB.attendance || []).forEach(function (a) {
        if (a.employeeId === id) recs[a.date] = a;
      });
      var today = U.isoDate(new Date());
      var joined = emp && emp.joinedAt ? U.isoDate(emp.joinedAt) : null;
      var workDays = 0,
        presentDays = 0;
      for (var i = 0; i < 30; i++) {
        var dt = new Date();
        dt.setDate(dt.getDate() - i);
        var iso = U.isoDate(dt);
        if (joined && iso < joined) break;
        var r = recs[iso];
        var came = !!(
          r &&
          (r.status === "PRESENT" || r.status === "HALF_DAY" || r.firstInAt)
        );
        if (iso === today && !came) continue; // today isn't over yet
        if (
          weekOff.indexOf(dt.getDay()) >= 0 ||
          hol[iso] ||
          onLeave(iso) ||
          (r && r.status === "ON_LEAVE")
        )
          continue;
        workDays++;
        if (came) presentDays += r.status === "HALF_DAY" ? 0.5 : 1;
      }
      var attendance = null;
      if (workDays) {
        attendance = Math.round((presentDays / workDays) * 100);
        parts.push([attendance, 25]);
      }

      var rejected = ds.reduce(function (s, d) {
        return (
          s +
          Math.max(d.reworkCount || 0, d.approvalState === "REJECTED" ? 1 : 0)
        );
      }, 0);

      if (!parts.length) {
        return {
          score: 0,
          delivery: null,
          onTime: null,
          accuracy: null,
          attendance: null,
          presentDays: 0,
          workDays: 0,
          sample: 0,
          tasks: 0,
          rejected: 0,
          confident: false,
        };
      }
      var wSum = parts.reduce(function (s, p) {
        return s + p[1];
      }, 0);
      var raw =
        parts.reduce(function (s, p) {
          return s + p[0] * p[1];
        }, 0) / wSum;
      var score = Math.round(raw - Math.min(15, rejected * 3));

      return {
        score: Math.max(0, Math.min(100, score)),
        delivery: delivery,
        onTime: onTime,
        accuracy: accuracy,
        attendance: attendance,
        presentDays: presentDays,
        workDays: workDays,
        sample: ds.length + workDays,
        tasks: ds.length,
        rejected: rejected,
        confident: ds.length >= 3 && workDays >= 10,
      };
    },
  };

  /* notice recipients: 'all' | 'dept:<name>' | [employee ids] (chosen people) */
  function normRecipients(r) {
    if (Array.isArray(r)) {
      var ids = r.map(Number).filter(function (x) {
        return isFinite(x);
      });
      return ids.filter(function (x, i) {
        return ids.indexOf(x) === i;
      });
    }
    return r || "all";
  }
  function recipientIds(recipients) {
    var active = DB.employees.filter(function (e) {
      return e.active !== false;
    }); // deactivated people get nothing
    if (Array.isArray(recipients)) {
      var want = recipients.map(Number);
      return active
        .filter(function (e) {
          return want.indexOf(Number(e.id)) >= 0;
        })
        .map(function (e) {
          return e.id;
        });
    }
    if (!recipients || recipients === "all")
      return active.map(function (e) {
        return e.id;
      });
    if (String(recipients).indexOf("dept:") === 0) {
      var name = String(recipients).slice(5);
      var dept = DB.departments.find(function (d) {
        return d.name === name;
      });
      if (!dept) return [];
      return active
        .filter(function (e) {
          return e.deptId === dept.id;
        })
        .map(function (e) {
          return e.id;
        });
    }
    return [];
  }

  root.DataAPI = DataAPI;
  if (typeof module !== "undefined" && module.exports) module.exports = DataAPI;
})(typeof window !== "undefined" ? window : globalThis);
