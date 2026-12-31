(function (root) {
  "use strict";

  var U = root.Utils,
    S = root.Schema,
    DataAPI = root.DataAPI;

  /* ── Leave types — Indian SMB ka standard set ────────────────────────── */
  var LEAVE_TYPES = {
    CL: {
      key: "CL",
      label: "Casual Leave",
      annual: 12,
      paid: true,
      color: "#2563EB",
      carryForward: true,
    },
    SL: {
      key: "SL",
      label: "Sick Leave",
      annual: 12,
      paid: true,
      color: "#D97706",
      carryForward: false,
    },
    EL: {
      key: "EL",
      label: "Earned Leave",
      annual: 15,
      paid: true,
      color: "#059669",
      carryForward: true,
      hidden: true,
    },
    COMP: {
      key: "COMP",
      label: "Comp Off",
      annual: 0,
      paid: true,
      color: "#7C3AED",
      carryForward: false,
      hidden: true,
    },
    LOP: {
      key: "LOP",
      label: "Loss of Pay",
      annual: 0,
      paid: false,
      color: "#DC2626",
      carryForward: false,
      hidden: true,
    },
  };

  var LEAVE_STATUS = {
    PENDING: { key: "PENDING", label: "Pending", tone: "amber" },
    APPROVED: { key: "APPROVED", label: "Approved", tone: "green" },
    REJECTED: { key: "REJECTED", label: "Rejected", tone: "red" },
    CANCELLED: { key: "CANCELLED", label: "Cancelled", tone: "grey" },
  };

  var HALF = {
    FULL: "FULL",
    FIRST_HALF: "FIRST_HALF",
    SECOND_HALF: "SECOND_HALF",
  };

  /* ── Ensure HRM collections exist on the DB ──────────────────────────── */
  function ensure() {
    var DB = DataAPI.raw();
    if (!DB) return null;
    if (!DB.leaveRequests) DB.leaveRequests = [];
    if (!DB.leaveBalances) DB.leaveBalances = seedBalances(DB);
    topUpBalances(DB);
    if (!DB.holidays) DB.holidays = seedHolidays();
    if (!DB.regularisations) DB.regularisations = [];
    if (!DB.hrPolicy)
      DB.hrPolicy = {
        shiftStart: "09:45",
        shiftEnd: "18:30",
        graceMinutes: 15,
        fullDaySecs: 8 * 3600,
        halfDaySecs: 4 * 3600,
        weekOff: [0], // Sunday
        minLeaveNoticeDays: 1,
        maxConsecutiveCL: 3,
      };
    if (!DB.hrPolicy.dayPayV1) {
      /* one-time update: the office works Saturdays (only Sunday is off),
         and holidays from today on are paid holidays (older ones are not
         paid again). */
      if (JSON.stringify(DB.hrPolicy.weekOff) === "[0,6]")
        DB.hrPolicy.weekOff = [0];
      var tIso = U.isoDate(new Date());
      DB.holidays.forEach(function (h) {
        if (h.paid === undefined) h.paid = h.date >= tIso;
      });
      DB.hrPolicy.dayPayV1 = true;
      if (DataAPI.touch) DataAPI.touch();
    }
    return DB;
  }

  function seedBalances(DB) {
    var year = new Date().getFullYear();
    var out = [];
    DB.employees.forEach(function (e) {
      Object.keys(LEAVE_TYPES).forEach(function (t) {
        var type = LEAVE_TYPES[t];
        if (!type.annual) return;
        var joined = new Date(e.joinedAt || year + "-01-01");
        var monthsThisYear =
          joined.getFullYear() >= year
            ? Math.max(0, 12 - joined.getMonth())
            : 12;
        var entitled =
          Math.round(((type.annual * monthsThisYear) / 12) * 2) / 2;
        out.push({
          id: "bal_" + e.id + "_" + t + "_" + year,
          employeeId: e.id,
          type: t,
          year: year,
          entitled: entitled,
          used: 0,
          pending: 0,
        });
      });
      out.push({
        id: "bal_" + e.id + "_COMP_" + year,
        employeeId: e.id,
        type: "COMP",
        year: year,
        entitled: 0,
        used: 0,
        pending: 0,
      });
    });
    return out;
  }

  function seedHolidays() {
    var y = new Date().getFullYear();
    return [
      { id: "h1", date: y + "-01-26", name: "Republic Day", optional: false },
      { id: "h2", date: y + "-03-14", name: "Holi", optional: false },
      {
        id: "h3",
        date: y + "-08-15",
        name: "Independence Day",
        optional: false,
      },
      { id: "h4", date: y + "-10-02", name: "Gandhi Jayanti", optional: false },
      { id: "h5", date: y + "-10-20", name: "Diwali", optional: false },
      { id: "h6", date: y + "-10-21", name: "Govardhan Puja", optional: true },
      { id: "h7", date: y + "-12-25", name: "Christmas", optional: false },
    ];
  }

  /* ── Helpers ─────────────────────────────────────────────────────────── */
  function ok(v) {
    if (DataAPI.touch) DataAPI.touch();
    if (DataAPI.flush) DataAPI.flush();
    return Promise.resolve(v);
  }
  function fail(msg, code) {
    var e = new Error(msg);
    e.code = code || "ERROR";
    return Promise.reject(e);
  }
  function clone(x) {
    return JSON.parse(JSON.stringify(x));
  }

  function isWeekOff(dateIso, DB) {
    return (
      DB.hrPolicy.weekOff.indexOf(new Date(dateIso + "T00:00:00").getDay()) >= 0
    );
  }
  function isHoliday(dateIso, DB) {
    return DB.holidays.some(function (h) {
      return h.date === dateIso && !h.optional;
    });
  }
  function holidayOn(dateIso, DB) {
    return (
      DB.holidays.find(function (h) {
        return h.date === dateIso;
      }) || null
    );
  }

  function workingDaysBetween(fromIso, toIso, DB) {
    var days = [];
    var d = new Date(fromIso + "T00:00:00");
    var end = new Date(toIso + "T00:00:00");
    if (end < d) return days;
    var guard = 0;
    while (d <= end && guard++ < 400) {
      var iso = U.isoDate(d);
      if (!isWeekOff(iso, DB) && !isHoliday(iso, DB)) days.push(iso);
      d.setDate(d.getDate() + 1);
    }
    return days;
  }

  /* Leave is earned month by month: 12 a year = 1 per month (casual, sick),
     earned leave 15 a year = 1.25 per month. A month counts if the person
     had joined by the 15th. Every employee gets a balance row for the
     current year automatically (new employees too), and the entitlement
     grows on the 1st of each month. Used and pending days are kept. */
  function accruedDays(e, type, year, now) {
    var annual = (LEAVE_TYPES[type] || {}).annual || 0;
    if (!annual) return 0;
    var joined = e.joinedAt ? new Date(e.joinedAt) : null;
    var lastMonth = now.getFullYear() > year ? 11 : now.getMonth();
    var months = 0;
    for (var m = 0; m <= lastMonth; m++) {
      if (!joined || joined <= new Date(year, m, 15, 23, 59)) months++;
    }
    return Math.floor((annual / 12) * months * 2 + 1e-9) / 2;
  }
  function topUpBalances(DB) {
    var now = new Date(),
      year = now.getFullYear();
    (DB.employees || []).forEach(function (e) {
      if (e.active === false) return;
      /* no joining date saved: leave starts counting from this month */
      if (!e.joinedAt)
        e.joinedAt = U.isoDate(new Date(now.getFullYear(), now.getMonth(), 1));
      Object.keys(LEAVE_TYPES).forEach(function (t) {
        if (LEAVE_TYPES[t].hidden) return; // only casual + sick are used
        var row = DB.leaveBalances.find(function (b) {
          return b.employeeId === e.id && b.type === t && b.year === year;
        });
        if (!row) {
          row = {
            id: "bal_" + e.id + "_" + t + "_" + year,
            employeeId: e.id,
            type: t,
            year: year,
            entitled: 0,
            used: 0,
            pending: 0,
            extra: 0,
            carryForwardDays: 0,
            carryForwardApplied: false,
          };
          DB.leaveBalances.push(row);
        }
        if (t === "COMP") return; // comp-off is credited by hand
        // Casual leave unused in the previous year rolls into this year once.
        if (t === "CL" && !row.carryForwardApplied) {
          var previous = DB.leaveBalances.find(function (b) {
            return b.employeeId === e.id && b.type === "CL" && b.year === year - 1;
          });
          row.carryForwardDays = previous
            ? Math.max(0, Number(previous.entitled || 0) - Number(previous.used || 0) - Number(previous.pending || 0))
            : Number(row.carryForwardDays) || 0;
          row.carryForwardApplied = true;
        }
        var target = accruedDays(e, t, year, now) + (Number(row.extra) || 0) + (t === "CL" ? (Number(row.carryForwardDays) || 0) : 0);
        if (row.entitled !== target) row.entitled = target;
      });
    });
  }

  /* ── Attendance correction (regularisation) ─────────────────────────────
     Approving it really changes that day's record, everywhere: log-in time,
     the log-in sessions (log-in / log-out history, duty time), log-out time,
     the late mark and present status. Work hours stay as tracked by the task
     timers — only a day with NO tracked work gets the usual 85% estimate. */
  function isoOk(v) {
    return (
      typeof v === "string" &&
      /^\d{4}-\d{2}-\d{2}T/.test(v) &&
      !isNaN(Date.parse(v))
    );
  }
  /* "HH:MM" on that date → exact moment (older requests: India time) */
  function regMoment(date, hm, iso) {
    if (isoOk(iso)) return new Date(iso).toISOString();
    if (!/^\d{2}:\d{2}$/.test(String(hm || ""))) return null;
    var t = new Date(date + "T" + hm + ":00+05:30");
    return isNaN(t) ? null : t.toISOString();
  }
  function approveReg(id) {
    var DB = ensure();
    var req = DB.regularisations.find(function (r) {
      return String(r.id) === String(id);
    });
    if (!req) return fail("Request not found", "NOT_FOUND");
    if (req.status !== "PENDING")
      return fail("Already decided", "INVALID_STATE");
    var inIso = regMoment(req.date, req.proposedInAt, req.proposedInIso);
    var outIso = regMoment(req.date, req.proposedOutAt, req.proposedOutIso);
    var nowMs = Date.now();
    if (outIso && Date.parse(outIso) > nowMs) outIso = null; // a time still to come is not a log-out
    if (inIso && outIso && Date.parse(outIso) <= Date.parse(inIso))
      return fail("The out time must be after the in time", "VALIDATION");
    req.status = "APPROVED";
    req.decidedAt = new Date().toISOString();
    var att = DB.attendance.find(function (a) {
      return a.employeeId === req.employeeId && a.date === req.date;
    });
    if (!att) {
      att = {
        id: "att_" + req.employeeId + "_" + req.date,
        employeeId: req.employeeId,
        date: req.date,
        status: "PRESENT",
        firstInAt: null,
        lastOutAt: null,
        sessionSecs: 0,
        activeSecs: 0,
        idleSecs: 0,
        breaks: [],
        perDeliverableSecs: {},
        sessions: [],
      };
      DB.attendance.unshift(att);
    }
    if (!Array.isArray(att.sessions)) att.sessions = [];
    if (!att.sessions.length && att.firstInAt)
      att.sessions.push({ inAt: att.firstInAt, outAt: att.lastOutAt || null });
    var open =
      att.sessions.length && !att.sessions[att.sessions.length - 1].outAt;
    if (inIso) {
      att.firstInAt = inIso;
      if (att.sessions.length) att.sessions[0].inAt = inIso;
      else att.sessions.push({ inAt: inIso, outAt: null });
    }
    if (outIso) {
      var last = att.sessions[att.sessions.length - 1];
      if (last) last.outAt = outIso;
      else att.sessions.push({ inAt: inIso || outIso, outAt: outIso });
      att.lastOutAt = outIso;
      open = false;
    }
    /* sessions must not overlap or end before they start */
    att.sessions = att.sessions.filter(function (ss) {
      return (
        ss.inAt && (!ss.outAt || Date.parse(ss.outAt) > Date.parse(ss.inAt))
      );
    });
    /* duty time = every session of the day (a still-open one counts up to now) */
    var duty = 0;
    att.sessions.forEach(function (ss) {
      var i = Date.parse(ss.inAt),
        o = ss.outAt ? Date.parse(ss.outAt) : nowMs;
      if (o > i) duty += Math.floor((o - i) / 1000);
    });
    att.sessionSecs = duty;
    /* work hours: as tracked; only a day with nothing tracked gets an estimate */
    if (!(att.activeSecs > 0) && !open)
      att.activeSecs = Math.round(duty * 0.85);
    if (
      !att.leaveType &&
      (!att.status ||
        att.status === "ABSENT" ||
        att.status === "PRESENT" ||
        att.status === "HALF_DAY")
    ) {
      att.status =
        (att.activeSecs || duty) >= fullDayFor(DB, att.employeeId) * 0.5 || open
          ? "PRESENT"
          : "HALF_DAY";
    }
    att.lateReason = att.lateReason || null;
    att.regularised = true;
    att.regularisationId = req.id;
    var fmt = function (iso) {
      return new Date(iso).toLocaleTimeString("en-IN", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      });
    };
    DB.notifications.unshift({
      id: U.newId("n"),
      recipientId: req.employeeId,
      kind: "APPROVED",
      title: "Attendance corrected",
      body:
        niceDay(req.date) +
        " \u2014 log-in " +
        (inIso ? fmt(inIso) : "unchanged") +
        (outIso ? ", log-out " + fmt(outIso) : ""),
      entityType: "REGULARISATION",
      entityId: req.id,
      read: false,
      createdAt: new Date().toISOString(),
    });
    return ok(clone(req));
  }

  /* ── Day pay: paid holidays + approved paid leave ───────────────────────
     A paid holiday (not on the week off) or an approved paid-leave day adds
     ONE full productive working day of pay to the employee's account: shift
     duration less the fixed 30-minute lunch break × their hourly rate. Each credit
     has a key, so it is never added twice; deleting the holiday or
     cancelling the leave takes it back with a matching entry. */
  function dayHours(e) {
    var gross = Number(e && e.hoursPerDay) > 0 ? Number(e.hoursPerDay) : 8.5;
    return U.productiveHoursPerDay(gross);
  }
  function rs(p) {
    return U.fmtRupee(p).replace(".00", "");
  }
  function niceDay(iso) {
    return new Date(iso + "T12:00:00").toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
  function tellEmp(DB, empId, kind, title, body, entityType, entityId) {
    DB.notifications.unshift({
      id: U.newId("n"),
      recipientId: empId,
      kind: kind,
      title: title,
      body: body,
      entityType: entityType || "WALLET",
      entityId: entityId != null ? entityId : null,
      read: false,
      createdAt: new Date().toISOString(),
    });
  }
  /* ledger rows are never changed (append-only): a credit counts as taken
     back when a reversing row points at it */
  function reversedIds(DB) {
    var r = {};
    (DB.walletEntries || []).forEach(function (w) {
      if (w.meta && w.meta.dayPayReversal) r[w.meta.dayPayReversal] = true;
    });
    return r;
  }
  function dayCredited(DB, key) {
    var rev = reversedIds(DB);
    return (DB.walletEntries || []).some(function (w) {
      return (
        w.meta && w.meta.dayKey === key && !w.meta.dayPayReversal && !rev[w.id]
      );
    });
  }
  function creditDay(DB, e, iso, fraction, kind, label, key) {
    if (!e || !(fraction > 0)) return 0;
    if (!DB.walletEntries) DB.walletEntries = [];
    if (dayCredited(DB, key)) return 0;
    /* Holiday + approved leave on the same calendar date must never pay
       more than one productive day in total. */
    var reversed = reversedIds(DB), alreadyFraction = 0;
    DB.walletEntries.forEach(function (w) {
      var m = w.meta || {};
      if (w.employeeId !== e.id || !m.dayPay || m.date !== iso || m.dayPayReversal || reversed[w.id]) return;
      alreadyFraction += Number(m.fraction) > 0 ? Number(m.fraction) : 1;
    });
    fraction = Math.min(Number(fraction) || 0, Math.max(0, 1 - alreadyFraction));
    if (!(fraction > 0)) return 0;
    var rate = Number(e.costPerHourPaise) || 0;
    var secs = Math.round(dayHours(e) * fraction * 3600);
    var amt = Math.round((secs / 3600) * rate);
    if (amt <= 0) return 0;
    var w = {
      id: U.newId("w"),
      employeeId: e.id,
      deliverableId: null,
      projectId: null,
      type: "BONUS",
      amountPaise: amt,
      why:
        label +
        " \u2014 " +
        niceDay(iso) +
        ": " +
        S.TIME.fmtShort(secs) +
        " \u00d7 " +
        rs(rate) +
        "/hr",
      createdAt: new Date().toISOString(),
      meta: {
        dayPay: kind,
        dayKey: key,
        date: iso,
        secs: secs,
        ratePaise: rate,
        fraction: fraction,
      },
    };
    DB.walletEntries.unshift(w);
    return amt;
  }
  /* take back every credit whose key starts with `prefix` */
  function reverseDays(DB, prefix, why) {
    var back = {},
      rev = reversedIds(DB);
    (DB.walletEntries || []).slice().forEach(function (w) {
      if (!w.meta || !w.meta.dayKey || w.meta.dayPayReversal || rev[w.id])
        return;
      if (String(w.meta.dayKey).indexOf(prefix) !== 0) return;
      DB.walletEntries.unshift({
        id: U.newId("w"),
        employeeId: w.employeeId,
        deliverableId: null,
        projectId: null,
        type: "ADJUSTMENT",
        amountPaise: -w.amountPaise,
        why:
          why +
          " \u2014 " +
          niceDay(w.meta.date) +
          " (" +
          rs(w.amountPaise) +
          " taken back)",
        createdAt: new Date().toISOString(),
        meta: {
          dayPayReversal: w.id,
          dayPay: w.meta.dayPay,
          date: w.meta.date,
        },
      });
      back[w.employeeId] = (back[w.employeeId] || 0) + w.amountPaise;
    });
    return back;
  }
  /* pay every paid holiday that has arrived (today or earlier) */
  function settleHolidays(DB) {
    var today = U.isoDate(new Date()),
      n = 0;
    DB.holidays.forEach(function (h) {
      if (!h.paid || h.optional || h.date > today || isWeekOff(h.date, DB))
        return;
      DB.employees.forEach(function (e) {
        if (e.active === false) return;
        if (e.joinedAt && String(e.joinedAt).slice(0, 10) > h.date) return;
        var amt = creditDay(
          DB,
          e,
          h.date,
          1,
          "HOLIDAY",
          "Holiday pay: " + h.name,
          "HOL:" + h.id + ":" + e.id,
        );
        if (!amt) return;
        n++;
        tellEmp(
          DB,
          e.id,
          "APPROVED",
          "Holiday pay credited: " + rs(amt),
          h.name +
            " (" +
            niceDay(h.date) +
            ") is a paid holiday \u2014 a full working day of pay was added to your account.",
        );
      });
    });
    return n;
  }
  /* which leave days are paid: casual leave = 1 paid day a month, sick
     leave = paid if the admin approves; both also need leave balance.
     Days over the limit still go for approval but are NOT paid. */
  function leavePlan(DB, empId, type, dates, half) {
    var share = half === HALF.FULL ? 1 : 0.5;
    var plan = dates.map(function (d) {
      return { date: d, share: share, paid: 0 };
    });
    var lt = LEAVE_TYPES[type] || {};
    if (!lt.paid) return plan;
    var bal = balanceOf(DB, empId, type);
    var avail = bal ? Math.max(0, bal.entitled - bal.used - bal.pending) : 0;
    // CL is accrued monthly and unused balance carries forward. Employees may
    // use the full available accrued balance in a later month; no 1-day/month cap.
    plan.forEach(function (p) {
      var can = Math.min(p.share, avail);
      p.paid = Math.max(0, can);
      avail -= p.paid;
    });
    return plan;
  }
  /* a request's plan (older requests: every day paid, as before) */
  function reqPlan(r) {
    if (Array.isArray(r.plan)) return r.plan;
    var share = r.halfDay === HALF.FULL ? 1 : 0.5;
    var paid = r.type !== "LOP" && (LEAVE_TYPES[r.type] || {}).paid !== false;
    return (r.dates || []).map(function (d) {
      return { date: d, share: share, paid: paid ? share : 0 };
    });
  }
  function paidDaysOf(r) {
    return reqPlan(r).reduce(function (s, p) {
      return s + (p.paid || 0);
    }, 0);
  }

  function balanceOf(DB, employeeId, type) {
    var year = new Date().getFullYear();
    return DB.leaveBalances.find(function (b) {
      return b.employeeId === employeeId && b.type === type && b.year === year;
    });
  }

  /* one full working day for this employee: the length of their own shift
     (e.g. 10:00–16:00 = 6h), or the company full day when no shift is set */
  function fullDayFor(DB, employeeId) {
    var e = (DB.employees || []).find(function (x) {
      return x.id === Number(employeeId);
    });
    if (e && e.shiftStart && e.shiftEnd) {
      var a = e.shiftStart.split(":"),
        b = e.shiftEnd.split(":");
      var secs = (+b[0] * 60 + +b[1] - +a[0] * 60 - +a[1]) * 60;
      if (secs <= 0) secs += 24 * 3600; // night shift, e.g. 22:00–06:00
      return secs;
    }
    return DB.hrPolicy.fullDaySecs;
  }
  function halfDayFor(DB, employeeId) {
    var e = (DB.employees || []).find(function (x) {
      return x.id === Number(employeeId);
    });
    return e && e.shiftStart && e.shiftEnd
      ? Math.round(fullDayFor(DB, employeeId) / 2)
      : DB.hrPolicy.halfDaySecs;
  }

  function dayFlags(att, DB) {
    var flags = [];
    if (!att || att.status === "ABSENT") return flags;

    if (att.firstInAt) {
      var inT = new Date(att.firstInAt);
      /* the employee's own shift, else the company shift */
      var who = (DB.employees || []).find(function (x) {
        return x.id === att.employeeId;
      });
      var parts = String(
        (who && who.shiftStart) || DB.hrPolicy.shiftStart || "09:45",
      ).split(":");
      var shift = new Date(inT);
      shift.setHours(+parts[0], +parts[1], 0, 0);
      var lateMins = Math.round((inT - shift) / 60000);
      if (lateMins > DB.hrPolicy.graceMinutes)
        flags.push({ type: "LATE", mins: lateMins });
    }
    var fullDay = fullDayFor(DB, att.employeeId),
      halfDay = halfDayFor(DB, att.employeeId);
    if (att.activeSecs > 0 && att.activeSecs < halfDay) {
      flags.push({ type: "SHORT", secs: fullDay - att.activeSecs });
    } else if (att.activeSecs >= halfDay && att.activeSecs < fullDay - 1800) {
      flags.push({ type: "UNDER", secs: fullDay - att.activeSecs });
    }
    if (att.activeSecs > fullDay + 5400) {
      flags.push({ type: "OVERTIME", secs: att.activeSecs - fullDay });
    }
    if (att.firstInAt && !att.lastOutAt && att.date !== U.isoDate(new Date())) {
      flags.push({ type: "MISSING_PUNCH" });
    }
    return flags;
  }

  /* ==========================================================================
     PUBLIC API
     ========================================================================== */
  var HRM = {
    LEAVE_TYPES: LEAVE_TYPES,
    LEAVE_STATUS: LEAVE_STATUS,
    HALF: HALF,

    init: function () {
      ensure();
      return ok(true);
    },

    getPolicy: function () {
      return ok(clone(ensure().hrPolicy));
    },
    updatePolicy: function (patch) {
      var DB = ensure();
      Object.assign(DB.hrPolicy, patch || {});
      return ok(clone(DB.hrPolicy));
    },

    /* ── Holidays ──────────────────────────────────────────────────────── */
    getHolidays: function () {
      return ok(clone(ensure().holidays));
    },
    addHoliday: function (payload) {
      var DB = ensure();
      if (!payload || !payload.date)
        return fail("Date is required", "VALIDATION");
      if (!payload.name) return fail("Holiday name is required", "VALIDATION");
      if (
        DB.holidays.some(function (h) {
          return h.date === payload.date;
        })
      )
        return fail("A holiday already exists on this date", "DUPLICATE");
      var h = {
        id: U.newId("hol"),
        date: payload.date,
        name: payload.name,
        optional: !!payload.optional,
        paid: !payload.optional && payload.paid !== false,
      };
      DB.holidays.push(h);
      DB.holidays.sort(function (a, b) {
        return a.date < b.date ? -1 : 1;
      });
      /* a holiday that is today or already past is paid right away; a
         future one is paid on its day */
      settleHolidays(DB);
      return ok(clone(h));
    },
    deleteHoliday: function (id) {
      var DB = ensure();
      var h = DB.holidays.find(function (x) {
        return String(x.id) === String(id);
      });
      DB.holidays = DB.holidays.filter(function (x) {
        return String(x.id) !== String(id);
      });
      if (h) {
        var back = reverseDays(
          DB,
          "HOL:" + h.id + ":",
          "Holiday removed: " + h.name,
        );
        Object.keys(back).forEach(function (eid) {
          tellEmp(
            DB,
            Number(eid),
            "INFO",
            "Holiday pay taken back: " + rs(back[eid]),
            h.name + " (" + niceDay(h.date) + ") is no longer a holiday.",
          );
        });
      }
      return ok(true);
    },
    /* run daily (and any time): credit paid holidays that have arrived */
    settleDayPay: function () {
      return ok(settleHolidays(ensure()));
    },

    /* ── Balances ──────────────────────────────────────────────────────── */
    getBalances: function (employeeId) {
      var DB = ensure();
      var rows =
        employeeId == null
          ? DB.leaveBalances
          : DB.leaveBalances.filter(function (b) {
              return b.employeeId === Number(employeeId);
            });
      return ok(clone(rows));
    },
    creditCompOff: function (employeeId, days, reason) {
      var DB = ensure();
      var bal = balanceOf(DB, employeeId, "COMP");
      if (!bal) return fail("No comp-off balance record", "NOT_FOUND");
      bal.entitled += Number(days) || 0;
      return ok(clone(bal));
    },

    /* ── Leave requests ────────────────────────────────────────────────── */
    getLeaveRequests: function (filter) {
      var DB = ensure();
      filter = filter || {};
      var rows = DB.leaveRequests.slice();
      if (filter.employeeId != null)
        rows = rows.filter(function (r) {
          return r.employeeId === Number(filter.employeeId);
        });
      if (filter.status)
        rows = rows.filter(function (r) {
          return r.status === filter.status;
        });
      rows.sort(function (a, b) {
        return a.fromDate < b.fromDate ? 1 : -1;
      });
      return ok(clone(rows));
    },

    applyLeave: function (payload) {
      var DB = ensure();
      if (!payload) return fail("Leave details required", "VALIDATION");
      var empId = Number(payload.employeeId);
      var emp = DB.employees.find(function (e) {
        return e.id === empId;
      });
      if (!emp) return fail("Employee not found", "NOT_FOUND");
      if (!LEAVE_TYPES[payload.type])
        return fail("Pick a valid leave type", "VALIDATION");
      if (!payload.fromDate || !payload.toDate)
        return fail("From and to dates are required", "VALIDATION");
      if (payload.toDate < payload.fromDate)
        return fail("End date cannot be before start date", "VALIDATION");
      if (!String(payload.reason || "").trim())
        return fail("A reason is required", "VALIDATION");

      var days = workingDaysBetween(payload.fromDate, payload.toDate, DB);
      if (!days.length)
        return fail("Selected range has no working days", "VALIDATION");

      var half = payload.halfDay || HALF.FULL;
      var count = half === HALF.FULL ? days.length : 0.5;
      if (half !== HALF.FULL && days.length > 1)
        return fail("Half day applies to a single date only", "VALIDATION");

      var clash = DB.leaveRequests.find(function (r) {
        return (
          r.employeeId === empId &&
          (r.status === "PENDING" || r.status === "APPROVED") &&
          !(r.toDate < payload.fromDate || r.fromDate > payload.toDate)
        );
      });
      if (clash)
        return fail(
          "You already have a " +
            LEAVE_STATUS[clash.status].label.toLowerCase() +
            " request overlapping these dates",
          "CONFLICT",
        );

      /* paid days (casual: 1 a month, both need balance); the rest unpaid */
      var bal =
        payload.type !== "LOP" ? balanceOf(DB, empId, payload.type) : null;
      var plan = leavePlan(DB, empId, payload.type, days, half);
      var paidDays = plan.reduce(function (s, p) {
        return s + p.paid;
      }, 0);
      var unpaidDays = count - paidDays;

      var todayIso = U.isoDate(new Date());
      if (
        payload.fromDate < todayIso &&
        payload.type !== "SL" &&
        payload.type !== "LOP"
      ) {
        return fail(
          "Backdated leave is only allowed for Sick Leave. Raise a regularisation instead.",
          "VALIDATION",
        );
      }
      /* hold the paid days only once the request is valid */
      if (bal) bal.pending += paidDays;

      var approverId = emp.managerId || DB.adminUser.id;
      var req = {
        id: U.newId("lv"),
        employeeId: empId,
        type: payload.type,
        fromDate: payload.fromDate,
        toDate: payload.toDate,
        halfDay: half,
        days: count,
        dates: days,
        plan: plan,
        paidDays: paidDays,
        reason: String(payload.reason).trim(),
        status: "PENDING",
        approverId: approverId,
        decisionNote: null,
        appliedAt: new Date().toISOString(),
        decidedAt: null,
      };
      DB.leaveRequests.unshift(req);

      /* the admin always sees leave requests (and the manager too, if set) */
      [DB.adminUser.id]
        .concat(approverId !== DB.adminUser.id ? [approverId] : [])
        .forEach(function (rid) {
          DB.notifications.unshift({
            id: U.newId("n"),
            recipientId: rid,
            kind: "REVIEW",
            title: "Leave request",
            body:
              emp.name +
              " \u2014 " +
              LEAVE_TYPES[payload.type].label +
              ", " +
              count +
              " day(s) from " +
              payload.fromDate +
              (unpaidDays > 0
                ? " \u00b7 " +
                  paidDays +
                  " paid, " +
                  unpaidDays +
                  " unpaid (over the limit)"
                : ""),
            entityType: "LEAVE",
            entityId: req.id,
            read: false,
            createdAt: new Date().toISOString(),
          });
        });
      DB.activity.unshift({
        icon: "\uD83C\uDFD6\uFE0F",
        color: "#EFF6FF",
        text:
          "<strong>" +
          U.esc(emp.name) +
          "</strong> applied for " +
          count +
          " day(s) " +
          LEAVE_TYPES[payload.type].label,
        at: new Date().toISOString(),
      });

      return ok(clone(req));
    },

    approveLeave: function (id, note) {
      var DB = ensure();
      var req = DB.leaveRequests.find(function (r) {
        return String(r.id) === String(id);
      });
      if (!req) return fail("Leave request not found", "NOT_FOUND");
      if (req.status !== "PENDING")
        return fail(
          "This request has already been " +
            LEAVE_STATUS[req.status].label.toLowerCase(),
          "INVALID_STATE",
        );

      req.status = "APPROVED";
      req.decisionNote = note || null;
      req.decidedAt = new Date().toISOString();

      var plan = reqPlan(req),
        paidD = paidDaysOf(req);
      if (req.type !== "LOP") {
        var bal = balanceOf(DB, req.employeeId, req.type);
        if (bal) {
          bal.pending = Math.max(0, bal.pending - paidD);
          bal.used += paidD;
        }
      }
      var payOf = {};
      plan.forEach(function (p) {
        payOf[p.date] = p.paid || 0;
      });

      req.dates.forEach(function (dateIso) {
        var att = DB.attendance.find(function (a) {
          return a.employeeId === req.employeeId && a.date === dateIso;
        });
        var status = req.halfDay === HALF.FULL ? "ON_LEAVE" : "HALF_DAY";
        /* a day over the limit is leave without pay */
        var lType = payOf[dateIso] > 0 ? req.type : "LOP";
        if (att) {
          att.status = status;
          att.leaveRequestId = req.id;
          att.leaveType = lType;
        } else {
          DB.attendance.unshift({
            id: "att_" + req.employeeId + "_" + dateIso,
            employeeId: req.employeeId,
            date: dateIso,
            status: status,
            firstInAt: null,
            lastOutAt: null,
            sessionSecs: 0,
            activeSecs: 0,
            idleSecs: 0,
            breaks: [],
            perDeliverableSecs: {},
            leaveRequestId: req.id,
            leaveType: lType,
          });
        }
      });

      var emp = DB.employees.find(function (e) {
        return e.id === req.employeeId;
      });
      /* paid days: a full working day of pay each, on the leave date */
      var credited = 0;
      plan.forEach(function (p) {
        if (!(p.paid > 0)) return;
        credited += creditDay(
          DB,
          emp,
          p.date,
          p.paid,
          "LEAVE",
          LEAVE_TYPES[req.type].label + " (paid leave)",
          "LV:" + req.id + ":" + p.date,
        );
      });
      req.creditedPaise = credited;
      var unpaidD = Math.max(0, req.days - paidD);
      DB.notifications.unshift({
        id: U.newId("n"),
        recipientId: req.employeeId,
        kind: "APPROVED",
        title: "Leave approved",
        body:
          LEAVE_TYPES[req.type].label +
          " from " +
          req.fromDate +
          (credited
            ? " \u00b7 " + rs(credited) + " paid to your account"
            : "") +
          (unpaidD > 0
            ? " \u00b7 " + unpaidD + " day(s) without pay (over the limit)"
            : ""),
        entityType: "LEAVE",
        entityId: req.id,
        read: false,
        createdAt: new Date().toISOString(),
      });
      DB.activity.unshift({
        icon: "\u2705",
        color: "#ECFDF5",
        text:
          "Leave approved for <strong>" +
          U.esc(emp ? emp.name : "") +
          "</strong>",
        at: new Date().toISOString(),
      });

      return ok(clone(req));
    },

    rejectLeave: function (id, reason) {
      var DB = ensure();
      var req = DB.leaveRequests.find(function (r) {
        return String(r.id) === String(id);
      });
      if (!req) return fail("Leave request not found", "NOT_FOUND");
      if (req.status !== "PENDING")
        return fail("This request has already been decided", "INVALID_STATE");
      if (!String(reason || "").trim())
        return fail("A reason is required when rejecting leave", "VALIDATION");

      req.status = "REJECTED";
      req.decisionNote = String(reason).trim();
      req.decidedAt = new Date().toISOString();

      if (req.type !== "LOP") {
        var bal = balanceOf(DB, req.employeeId, req.type);
        if (bal) bal.pending = Math.max(0, bal.pending - paidDaysOf(req));
      }

      DB.notifications.unshift({
        id: U.newId("n"),
        recipientId: req.employeeId,
        kind: "REJECTED",
        title: "Leave request declined",
        body: req.decisionNote,
        entityType: "LEAVE",
        entityId: req.id,
        read: false,
        createdAt: new Date().toISOString(),
      });
      return ok(clone(req));
    },

    cancelLeave: function (id) {
      var DB = ensure();
      var req = DB.leaveRequests.find(function (r) {
        return String(r.id) === String(id);
      });
      if (!req) return fail("Leave request not found", "NOT_FOUND");
      if (req.status === "REJECTED" || req.status === "CANCELLED")
        return fail("Nothing to cancel", "INVALID_STATE");
      if (req.status === "APPROVED" && req.fromDate < U.isoDate(new Date()))
        return fail(
          "Leave that has already started cannot be cancelled",
          "INVALID_STATE",
        );

      var wasApproved = req.status === "APPROVED";
      req.status = "CANCELLED";
      req.decidedAt = new Date().toISOString();

      if (req.type !== "LOP") {
        var bal = balanceOf(DB, req.employeeId, req.type);
        var pd = paidDaysOf(req);
        if (bal) {
          if (wasApproved) bal.used = Math.max(0, bal.used - pd);
          else bal.pending = Math.max(0, bal.pending - pd);
        }
      }
      if (wasApproved) reverseDays(DB, "LV:" + req.id + ":", "Leave cancelled");
      if (wasApproved) {
        req.dates.forEach(function (dateIso) {
          var att = DB.attendance.find(function (a) {
            return a.employeeId === req.employeeId && a.date === dateIso;
          });
          if (att && att.leaveRequestId === req.id) {
            att.status = "ABSENT";
            att.leaveRequestId = null;
            att.leaveType = null;
          }
        });
      }
      return ok(clone(req));
    },

    getRegularisations: function (filter) {
      var DB = ensure();
      filter = filter || {};
      var rows = DB.regularisations.slice();
      if (filter.employeeId != null)
        rows = rows.filter(function (r) {
          return r.employeeId === Number(filter.employeeId);
        });
      if (filter.status)
        rows = rows.filter(function (r) {
          return r.status === filter.status;
        });
      return ok(clone(rows));
    },

    requestRegularisation: function (payload) {
      var DB = ensure();
      if (!payload || !payload.date)
        return fail("Date is required", "VALIDATION");
      if (!String(payload.reason || "").trim())
        return fail("A reason is required", "VALIDATION");
      var empId = Number(payload.employeeId);
      var emp = DB.employees.find(function (e) {
        return e.id === empId;
      });
      if (!emp) return fail("Employee not found", "NOT_FOUND");
      if (payload.date > U.isoDate(new Date()))
        return fail("Cannot regularise a future date", "VALIDATION");

      var dup = DB.regularisations.find(function (r) {
        return (
          r.employeeId === empId &&
          r.date === payload.date &&
          r.status === "PENDING"
        );
      });
      if (dup)
        return fail("A request for this date is already pending", "CONFLICT");

      var req = {
        id: U.newId("reg"),
        employeeId: empId,
        date: payload.date,
        proposedInAt: payload.inTime || null, // 'HH:MM'
        proposedOutAt: payload.outTime || null,
        /* the same times as exact moments, worked out on the employee's device */
        proposedInIso: isoOk(payload.inIso) ? payload.inIso : null,
        proposedOutIso: isoOk(payload.outIso) ? payload.outIso : null,
        reason: String(payload.reason).trim(),
        status: "PENDING",
        approverId: emp.managerId || DB.adminUser.id,
        decisionNote: null,
        appliedAt: new Date().toISOString(),
      };
      DB.regularisations.unshift(req);
      [DB.adminUser.id]
        .concat(req.approverId !== DB.adminUser.id ? [req.approverId] : [])
        .forEach(function (rid) {
          DB.notifications.unshift({
            id: U.newId("n"),
            recipientId: rid,
            kind: "REVIEW",
            title: "Attendance regularisation request",
            body: emp.name + " \u2014 " + payload.date,
            entityType: "REGULARISATION",
            entityId: req.id,
            read: false,
            createdAt: new Date().toISOString(),
          });
        });
      return ok(clone(req));
    },

    approveRegularisation: function (id) {
      return approveReg(id);
    },
    rejectRegularisation: function (id, reason) {
      var DB = ensure();
      var req = DB.regularisations.find(function (r) {
        return String(r.id) === String(id);
      });
      if (!req) return fail("Request not found", "NOT_FOUND");
      if (req.status !== "PENDING")
        return fail("Already decided", "INVALID_STATE");
      if (!String(reason || "").trim())
        return fail("A reason is required", "VALIDATION");
      req.status = "REJECTED";
      req.decisionNote = String(reason).trim();
      req.decidedAt = new Date().toISOString();
      DB.notifications.unshift({
        id: U.newId("n"),
        recipientId: req.employeeId,
        kind: "REJECTED",
        title: "Regularisation declined",
        body: req.decisionNote,
        entityType: "REGULARISATION",
        entityId: req.id,
        read: false,
        createdAt: new Date().toISOString(),
      });
      return ok(clone(req));
    },

    /* ── Today board — live team status ────────────────────────────────── */
    getTodayBoard: function () {
      var DB = ensure();
      var today = U.isoDate(new Date());
      var openTimers = {};
      DB.timeEntries.forEach(function (t) {
        if (!t.endedAt) openTimers[t.employeeId] = t;
      });

      var rows = DB.employees.map(function (e) {
        var att = DB.attendance.find(function (a) {
          return a.employeeId === e.id && a.date === today;
        });
        var leave = DB.leaveRequests.find(function (r) {
          return (
            r.employeeId === e.id &&
            r.status === "APPROVED" &&
            r.fromDate <= today &&
            r.toDate >= today
          );
        });
        var timer = openTimers[e.id];
        var del = timer
          ? DB.deliverables.find(function (d) {
              return d.id === timer.deliverableId;
            })
          : null;

        /* "Working" / "Checked in" only while the employee app is really open
           (a heartbeat in the last 3 minutes). A timer left running after a
           power cut, or a check-in from the morning, no longer counts. */
        /* present = pressed "Log in" and not logged out yet, even if the app is closed */
        var live = !!(att && att.firstInAt && !att.lastOutAt);
        /* someone working today counts as working, even on a leave day */
        var state =
          live && timer
            ? "WORKING"
            : live
              ? "IN_OFFICE"
              : leave && !(att && att.firstInAt)
                ? "ON_LEAVE"
                : att && att.firstInAt && !att.lastOutAt
                  ? "AWAY"
                  : att && att.firstInAt
                    ? "CHECKED_OUT"
                    : "NOT_IN";
        if (state !== "WORKING") {
          timer = null;
          del = null;
        }

        return {
          employeeId: e.id,
          name: e.name,
          role: e.role,
          avatarInitials: e.avatarInitials,
          avatarBg: e.avatarBg,
          avatarFg: e.avatarFg,
          state: state,
          leaveType: leave ? leave.type : null,
          firstInAt: att ? att.firstInAt : null,
          lastSeenAt: att ? att.lastSeenAt || null : null,
          lateReason: att ? att.lateReason || null : null,
          activeSecs: att ? att.activeSecs : 0,
          workingOn: del ? del.title : null,
          flags: dayFlags(att, DB),
        };
      });

      var order = {
        WORKING: 0,
        IN_OFFICE: 1,
        AWAY: 2,
        CHECKED_OUT: 3,
        ON_LEAVE: 4,
        NOT_IN: 5,
      };
      rows.sort(function (a, b) {
        return order[a.state] - order[b.state];
      });

      return ok({
        date: today,
        holiday: holidayOn(today, DB),
        isWeekOff: isWeekOff(today, DB),
        rows: rows,
        summary: {
          working: rows.filter(function (r) {
            return r.state === "WORKING";
          }).length,
          inOffice: rows.filter(function (r) {
            return r.state === "IN_OFFICE";
          }).length,
          onLeave: rows.filter(function (r) {
            return r.state === "ON_LEAVE";
          }).length,
          notIn: rows.filter(function (r) {
            return r.state === "NOT_IN";
          }).length,
          late: rows.filter(function (r) {
            return r.flags.some(function (f) {
              return f.type === "LATE";
            });
          }).length,
          total: rows.length,
        },
      });
    },

    /* ── Monthly register — employees × days grid ──────────────────────── */
    getRegister: function (year, month) {
      var DB = ensure();
      var y = year != null ? year : new Date().getFullYear();
      var m = month != null ? month : new Date().getMonth();
      var daysInMonth = new Date(y, m + 1, 0).getDate();
      var todayIso = U.isoDate(new Date());

      var dayMeta = [];
      for (var d = 1; d <= daysInMonth; d++) {
        var iso = U.isoDate(new Date(y, m, d));
        dayMeta.push({
          date: iso,
          day: d,
          weekday: new Date(y, m, d).toLocaleDateString("en-IN", {
            weekday: "short",
          }),
          weekOff: isWeekOff(iso, DB),
          holiday: holidayOn(iso, DB),
          future: iso > todayIso,
        });
      }

      var rows = DB.employees.map(function (e) {
        var cells = dayMeta.map(function (dm) {
          if (dm.future) return { date: dm.date, code: "", label: "Upcoming" };
          if (dm.holiday && !dm.holiday.optional)
            return { date: dm.date, code: "H", label: dm.holiday.name };
          if (dm.weekOff)
            return { date: dm.date, code: "W", label: "Week off" };
          var att = DB.attendance.find(function (a) {
            return a.employeeId === e.id && a.date === dm.date;
          });
          if (!att)
            return dm.date === todayIso
              ? { date: dm.date, code: "", label: "Not in yet", pending: true }
              : { date: dm.date, code: "A", label: "Absent" };
          if (att.status === "ON_LEAVE")
            return {
              date: dm.date,
              code: att.leaveType || "L",
              label: "On leave",
            };
          if (att.status === "ABSENT")
            return { date: dm.date, code: "A", label: "Absent" };
          if (att.status === "HALF_DAY")
            return {
              date: dm.date,
              code: "HD",
              label: "Half day \u00b7 " + U.fmtRupee ? "" : "",
              hours: att.activeSecs,
            };
          var flags = dayFlags(att, DB);
          return {
            date: dm.date,
            code: "P",
            label: "Present",
            hours: att.activeSecs,
            late: flags.some(function (f) {
              return f.type === "LATE";
            }),
            missingPunch: flags.some(function (f) {
              return f.type === "MISSING_PUNCH";
            }),
          };
        });

        var present = cells.filter(function (c) {
          return c.code === "P";
        }).length;
        var half = cells.filter(function (c) {
          return c.code === "HD";
        }).length;
        var absent = cells.filter(function (c) {
          return c.code === "A";
        }).length;
        var leave = cells.filter(function (c) {
          return ["CL", "SL", "EL", "COMP", "LOP", "L"].indexOf(c.code) >= 0;
        }).length;
        var lateCnt = cells.filter(function (c) {
          return c.late;
        }).length;
        var totalSecs = cells.reduce(function (s, c) {
          return s + (c.hours || 0);
        }, 0);
        var workingDays =
          dayMeta.filter(function (dm) {
            return (
              !dm.weekOff && !(dm.holiday && !dm.holiday.optional) && !dm.future
            );
          }).length -
          cells.filter(function (c) {
            return c.pending;
          }).length;

        return {
          employeeId: e.id,
          name: e.name,
          avatarInitials: e.avatarInitials,
          avatarBg: e.avatarBg,
          avatarFg: e.avatarFg,
          cells: cells,
          summary: {
            present: present,
            halfDay: half,
            absent: absent,
            leave: leave,
            late: lateCnt,
            payableDays: present + half * 0.5 + leave,
            workingDays: workingDays,
            totalSecs: totalSecs,
            avgSecs: present ? Math.round(totalSecs / present) : 0,
            attendancePct: workingDays
              ? Math.round(((present + half * 0.5 + leave) / workingDays) * 100)
              : 0,
          },
        };
      });

      return ok({ year: y, month: m, days: dayMeta, rows: rows });
    },

    /* ── Timesheet — kis project pe kitna time, billable vs not ────────── */
    getTimesheet: function (employeeId, fromIso, toIso) {
      var DB = ensure();
      var from = fromIso || U.isoDate(U.daysFromNow(-30));
      var to = toIso || U.isoDate(new Date());

      var atts = DB.attendance.filter(function (a) {
        return (
          (employeeId == null || a.employeeId === Number(employeeId)) &&
          a.date >= from &&
          a.date <= to
        );
      });

      var byProject = {};
      var totalTracked = 0,
        unassigned = 0;

      atts.forEach(function (a) {
        Object.keys(a.perDeliverableSecs || {}).forEach(function (delId) {
          var secs = a.perDeliverableSecs[delId];
          totalTracked += secs;
          var del = DB.deliverables.find(function (d) {
            return String(d.id) === String(delId);
          });
          if (!del) {
            unassigned += secs;
            return;
          }
          var proj = DB.projects.find(function (p) {
            return p.id === del.projectId;
          });
          var key = proj ? proj.id : "none";
          if (!byProject[key]) {
            byProject[key] = {
              projectId: proj ? proj.id : null,
              projectName: proj ? proj.name : "Unassigned",
              clientName: proj ? proj.clientName : "",
              billable: proj ? proj.status !== "COMPLETED" : false,
              secs: 0,
              deliverables: {},
            };
          }
          byProject[key].secs += secs;
          byProject[key].deliverables[del.id] =
            (byProject[key].deliverables[del.id] || 0) + secs;
        });
        var tagged = Object.keys(a.perDeliverableSecs || {}).reduce(function (
          s,
          k,
        ) {
          return s + a.perDeliverableSecs[k];
        }, 0);
        var untagged = Math.max(0, (a.activeSecs || 0) - tagged);
        unassigned += untagged;
        totalTracked += untagged;
      });

      var projects = Object.keys(byProject)
        .map(function (k) {
          var p = byProject[k];
          p.deliverables = Object.keys(p.deliverables)
            .map(function (dId) {
              var del = DB.deliverables.find(function (d) {
                return String(d.id) === String(dId);
              });
              return {
                id: dId,
                title: del ? del.title : "Unknown",
                secs: p.deliverables[dId],
                estimateSecs: del ? del.estimateSecs : 0,
              };
            })
            .sort(function (a, b) {
              return b.secs - a.secs;
            });
          return p;
        })
        .sort(function (a, b) {
          return b.secs - a.secs;
        });

      var billableSecs = projects
        .filter(function (p) {
          return p.billable;
        })
        .reduce(function (s, p) {
          return s + p.secs;
        }, 0);

      return ok({
        employeeId: employeeId == null ? null : Number(employeeId),
        from: from,
        to: to,
        projects: projects,
        totalSecs: totalTracked,
        billableSecs: billableSecs,
        nonBillableSecs: totalTracked - billableSecs,
        overheadSecs: unassigned,
        utilisationPct: totalTracked
          ? Math.round((billableSecs / totalTracked) * 100)
          : 0,
      });
    },

    /* ── Team utilisation — capacity planning ka pehla step ────────────── */
    getUtilisation: function (fromIso, toIso) {
      var DB = ensure();
      var from = fromIso || U.isoDate(U.daysFromNow(-30));
      var to = toIso || U.isoDate(new Date());
      var workingDays = workingDaysBetween(from, to, DB).length || 1;
      var rows = DB.employees.map(function (e) {
        var dayE = fullDayFor(DB, e.id);
        var capacitySecs = workingDays * dayE;
        var atts = DB.attendance.filter(function (a) {
          return a.employeeId === e.id && a.date >= from && a.date <= to;
        });
        var loggedSecs = atts.reduce(function (s, a) {
          return s + (a.activeSecs || 0);
        }, 0);
        var billableSecs = 0;
        atts.forEach(function (a) {
          Object.keys(a.perDeliverableSecs || {}).forEach(function (dId) {
            var del = DB.deliverables.find(function (d) {
              return String(d.id) === String(dId);
            });
            if (!del) return;
            var proj = DB.projects.find(function (p) {
              return p.id === del.projectId;
            });
            if (proj && proj.status !== "COMPLETED")
              billableSecs += a.perDeliverableSecs[dId];
          });
        });
        var openWork = DB.deliverables.filter(function (d) {
          return (
            d.status !== "DONE" && (d.assigneeIds || []).indexOf(e.id) >= 0
          );
        });
        var committedSecs = openWork.reduce(function (s, d) {
          return s + Math.max(0, (d.estimateSecs || 0) - (d.loggedSecs || 0));
        }, 0);

        return {
          employeeId: e.id,
          name: e.name,
          role: e.role,
          avatarInitials: e.avatarInitials,
          avatarBg: e.avatarBg,
          avatarFg: e.avatarFg,
          capacitySecs: capacitySecs,
          loggedSecs: loggedSecs,
          billableSecs: billableSecs,
          utilisationPct: capacitySecs
            ? Math.round((billableSecs / capacitySecs) * 100)
            : 0,
          openDeliverables: openWork.length,
          committedSecs: committedSecs,
          committedDays: Math.round((committedSecs / dayE) * 10) / 10,
          load:
            committedSecs > capacitySecs
              ? "OVERLOADED"
              : committedSecs > capacitySecs * 0.7
                ? "BUSY"
                : committedSecs > 0
                  ? "AVAILABLE"
                  : "FREE",
        };
      });

      rows.sort(function (a, b) {
        return b.utilisationPct - a.utilisationPct;
      });
      return ok({ from: from, to: to, workingDays: workingDays, rows: rows });
    },

    /* which days of a leave would be paid (for the apply form) */
    previewLeave: function (payload) {
      var DB = ensure();
      payload = payload || {};
      var days = workingDaysBetween(payload.fromDate, payload.toDate, DB);
      var half = payload.halfDay || HALF.FULL;
      var plan = leavePlan(
        DB,
        Number(payload.employeeId),
        payload.type,
        days,
        half,
      );
      var e = DB.employees.find(function (x) {
        return x.id === Number(payload.employeeId);
      });
      return ok({
        days: half === HALF.FULL ? days.length : days.length ? 0.5 : 0,
        dates: days,
        plan: plan,
        paidDays: plan.reduce(function (s, p) {
          return s + p.paid;
        }, 0),
        dayPayPaise: e
          ? Math.round(dayHours(e) * (Number(e.costPerHourPaise) || 0))
          : 0,
      });
    },

    /* ── Helpers exposed for UI ───────────────────────────────────────── */
    workingDaysBetween: function (from, to) {
      return workingDaysBetween(from, to, ensure());
    },
    dayFlags: function (att) {
      return dayFlags(att, ensure());
    },
    holidayOn: function (iso) {
      return holidayOn(iso, ensure());
    },
    isWeekOff: function (iso) {
      return isWeekOff(iso, ensure());
    },
  };

  root.HRM = HRM;
  if (typeof module !== "undefined" && module.exports) module.exports = HRM;
})(typeof window !== "undefined" ? window : globalThis);
