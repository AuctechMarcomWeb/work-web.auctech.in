// ══════════════════════════════════════════════
// DUTY — "Log in" (green) starts the working day, "Log out" (red) ends it.
// You are present only after pressing Log in. The duty timer runs from that
// moment whether or not a task is running. Logging in after the shift start
// (plus grace time) asks for a reason, which the admin sees.
// ══════════════════════════════════════════════
(function () {
  "use strict";
  window.OMENT_DUTY_REQUIRED = !!window.OmentAPI; // only with the server (offline demo works as before)
  window.OMENT_DUTY_ON = false;
  var started = false;

  function me() {
    try {
      return typeof CU !== "undefined" ? CU : null;
    } catch (e) {
      return null;
    }
  }
  function today() {
    return Utils.isoDate(new Date());
  }
  function att() {
    var u = me();
    if (!u) return null;
    return (
      (DataAPI.raw().attendance || []).find(function (a) {
        return a.employeeId === u.id && a.date === today();
      }) || null
    );
  }
  function activeAtt() {
    var u = me();
    if (!u) return null;
    return (
      (DataAPI.raw().attendance || [])
        .filter(function (a) {
          return (
            a.employeeId === u.id &&
            a.firstInAt &&
            !a.lastOutAt &&
            a.date <= today()
          );
        })
        .sort(function (a, b) {
          return String(b.date).localeCompare(String(a.date));
        })[0] || null
    );
  }
  /* the employee's own shift (set by the admin), else the company shift */
  function policy() {
    var raw = DataAPI.raw(),
      p = raw.hrPolicy || {},
      u = me();
    var e = u
      ? (raw.employees || []).find(function (x) {
          return x.id === u.id;
        })
      : null;
    return {
      start: (e && e.shiftStart) || p.shiftStart || "09:45",
      end: (e && e.shiftEnd) || p.shiftEnd || "18:30",
      grace: p.graceMinutes == null ? 15 : p.graceMinutes,
    };
  }
  function t12(hm) {
    var a = String(hm || "").split(":"),
      h = +a[0] || 0,
      m = +a[1] || 0;
    return (
      (h % 12 || 12) +
      ":" +
      String(m).padStart(2, "0") +
      " " +
      (h < 12 ? "AM" : "PM")
    );
  }
  function lateMinutes() {
    var p = policy(),
      parts = p.start.split(":"),
      s = new Date();
    s.setHours(+parts[0] || 9, +parts[1] || 0, 0, 0);
    var m = Math.floor((Date.now() - s.getTime()) / 60000) - p.grace;
    return m > 0 ? m + p.grace : 0;
  }
  function fmt(s) {
    s = Math.max(0, Math.floor(s));
    var h = Math.floor(s / 3600),
      m = Math.floor((s % 3600) / 60),
      x = s % 60;
    return (
      h + ":" + String(m).padStart(2, "0") + ":" + String(x).padStart(2, "0")
    );
  }
  function hm(iso) {
    return new Date(iso).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function box() {
    var b = document.getElementById("duty-box");
    if (!b) {
      var wp = document.querySelector(".wp");
      if (!wp || !wp.parentNode) return null;
      b = document.createElement("div");
      b.id = "duty-box";
      b.style.cssText = "margin:10px 10px 2px;"; // same side spacing as the status pill below
      wp.parentNode.insertBefore(b, wp);
    }
    return b;
  }
  function render() {
    if (!window.OMENT_DUTY_REQUIRED) return;
    var b = box();
    if (!b || !me()) return;
    var a = att();
    if (window.OMENT_DUTY_ON) {
      b.innerHTML =
        '<button onclick="dutyLogout()" style="width:100%;display:flex;align-items:center;justify-content:center;gap:8px;padding:11px 12px;border:0;border-radius:12px;background:#DC2626;color:#fff;font:inherit;font-weight:700;font-size:14px;cursor:pointer;box-shadow:0 4px 14px rgba(220,38,38,.25)">\u25A0 Check out</button>' +
        '<div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--t3);margin-top:6px;padding:0 2px">' +
        "<span>On duty since " +
        (a && a.firstInAt ? hm(a.firstInAt) : "\u2014") +
        '</span><span id="duty-tm" style="font-family:var(--mono,monospace);color:var(--green,#059669);font-weight:600"></span></div>';
    } else {
      var p = policy(),
        late = a && a.firstInAt ? 0 : lateMinutes();
      b.innerHTML =
        '<button onclick="dutyLogin()" style="width:100%;display:flex;align-items:center;justify-content:center;gap:8px;padding:11px 12px;border:0;border-radius:12px;background:#059669;color:#fff;font:inherit;font-weight:700;font-size:14px;cursor:pointer;box-shadow:0 4px 14px rgba(5,150,105,.25)">\u25B6 Check in</button>' +
        '<div style="font-size:11.5px;color:' +
        (late ? "var(--red,#DC2626)" : "var(--t3)") +
        ';margin-top:6px;text-align:center">' +
        (a && a.lastOutAt
          ? "Checked out at " +
            hm(a.lastOutAt) +
            " \u2014 check in again to continue"
          : late
            ? late + " min late \u00b7 shift starts " + t12(p.start)
            : "Shift " + t12(p.start) + " \u2013 " + t12(p.end)) +
        "</div>";
    }
    tick();
  }
  function tick() {
    var el = document.getElementById("duty-tm"),
      a = activeAtt();
    if (el && a && a.firstInAt)
      el.textContent = fmt((Date.now() - Date.parse(a.firstInAt)) / 1000);
  }

  function goOnDuty(reason) {
    var u = me();
    if (!u) return;
    var btn = document.querySelector("#duty-box button");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Logging in\u2026";
    }
    DataAPI.ensureTodayAttendance(u.id)
      .then(function () {
        return window.OmentAPI && OmentAPI.heartbeat
          ? OmentAPI.heartbeat(
              Object.assign(
                { resume: true },
                reason ? { lateReason: reason } : {},
              ),
            )
          : null;
      })
      .then(function () {
        return DataAPI.init ? DataAPI.init() : null;
      })
      .then(function () {
        window.OMENT_DUTY_ON = true;
        var a = att();
        try {
          if (!ws) {
            ws = true;
            wsAt = a && a.firstInAt ? Date.parse(a.firstInAt) : Date.now();
          }
        } catch (e) {}
        var bb = document.getElementById("brk-btn");
        if (bb) bb.style.display = "flex";
        if (typeof syncUserState === "function") syncUserState();
        if (typeof updWP === "function") updWP();
        if (typeof rAll === "function") rAll();
        render();
        toast("Checked in \u2014 you are on duty. Have a good day!", "ok");
        if (typeof window.ccRestoreTimer === "function")
          setTimeout(window.ccRestoreTimer, 400);
      })
      .catch(function (e) {
        render();
        toast(e.message || "Could not check in", "err");
      });
  }

  window.dutyLogin = function () {
    var a = att(),
      late = a && a.firstInAt ? 0 : lateMinutes();
    if (!late) return goOnDuty("");
    /* late: a reason is required */
    var ov = document.createElement("div");
    ov.style.cssText =
      "position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:6000;display:flex;align-items:center;justify-content:center;padding:16px";
    ov.innerHTML =
      '<div style="background:var(--surface,#fff);border-radius:16px;padding:20px;width:min(420px,100%);box-shadow:0 20px 50px rgba(0,0,0,.25)">' +
      '<div style="font-size:17px;font-weight:700;margin-bottom:4px">You are ' +
      late +
      " minutes late</div>" +
      '<div style="font-size:13px;color:var(--t3);margin-bottom:12px">Your shift starts at ' +
      t12(policy().start) +
      ". Please write why \u2014 your manager will see it.</div>" +
      '<textarea id="duty-reason" rows="3" style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid var(--b,#ddd);font:inherit;font-size:14px;resize:vertical" placeholder="e.g. Traffic jam, doctor visit\u2026"></textarea>' +
      '<div id="duty-err" style="color:#DC2626;font-size:12px;min-height:16px;margin-top:4px"></div>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px">' +
      '<button id="duty-cancel" style="padding:9px 14px;border-radius:10px;border:1px solid var(--b,#ddd);background:transparent;font:inherit;cursor:pointer">Cancel</button>' +
      '<button id="duty-ok" style="padding:9px 16px;border-radius:10px;border:0;background:#059669;color:#fff;font:inherit;font-weight:700;cursor:pointer">\u25B6 Check in</button></div></div>';
    document.body.appendChild(ov);
    var ta = ov.querySelector("#duty-reason");
    setTimeout(function () {
      ta.focus();
    }, 50);
    ov.querySelector("#duty-cancel").onclick = function () {
      ov.remove();
    };
    ov.querySelector("#duty-ok").onclick = function () {
      var r = ta.value.trim();
      if (r.length < 3) {
        ov.querySelector("#duty-err").textContent =
          "Please write a short reason";
        ta.focus();
        return;
      }
      ov.remove();
      goOnDuty(r);
    };
  };

  window.dutyLogout = function () {
    var finish = function () {
      var p =
        window.OmentAPI && OmentAPI.punchOut
          ? OmentAPI.punchOut({})
          : Promise.resolve();
      p.then(function () {
        /* The server has confirmed punch-out; local refresh is best-effort. */
        window.OMENT_DUTY_ON = false;
        dutyDay = null;
        return DataAPI.init
          ? DataAPI.init().catch(function () {
              return null;
            })
          : null;
      })
        .then(function () {
          try {
            if (
              typeof onBrk !== "undefined" &&
              onBrk &&
              typeof endBrk === "function"
            )
              endBrk();
          } catch (e) {}
          try {
            if (trun) stopT();
          } catch (e) {}
          try {
            (TASKS || []).forEach(function (t) {
              t.active = false;
            });
            if (typeof SUBTASKS !== "undefined")
              (SUBTASKS || []).forEach(function (t) {
                t.active = false;
              });
            ws = false;
          } catch (e) {}
          var bb = document.getElementById("brk-btn");
          if (bb) bb.style.display = "none";
          window.OMENT_DUTY_ON = false;
          dutyDay = null;
          if (typeof syncUserState === "function") syncUserState();
          if (typeof updWP === "function") updWP();
          if (typeof rAll === "function") rAll();
          render();
          toast("Checked out — your logout time has been saved.", "ok");
        })
        .catch(function (err) {
          window.OMENT_DUTY_ON = true;
          render();
          toast(
            (err && err.message) ||
              "Logout could not be saved. Please check your connection and try again.",
            "err",
          );
        });
    };
    if (typeof sDlg === "function")
      sDlg(
        "Check out for the day?",
        "Your duty time stops and any running task timer is saved.",
        finish,
      );
    else if (window.confirm("Check out for the day?")) finish();
  };

  /* Duty does not end automatically at midnight. The server carries an
     unclosed session into the next attendance date; employees stay signed in
     until they explicitly press Log out. */
  var dutyDay = null;
  function carryDutyAcrossDate() {
    dutyDay = today();
    if (typeof syncUserState === "function") syncUserState();
    if (typeof updWP === "function") updWP();
    if (typeof rAll === "function") rAll();
    render();
  }

  /* after the app signs in: resume duty if you were already logged in today */
  setInterval(function () {
    if (!me()) {
      started = false;
      return;
    }
    if (!started) {
      started = true;
      var a = activeAtt();
      window.OMENT_DUTY_ON = !!a;
      if (window.OMENT_DUTY_ON) {
        try {
          if (!ws) {
            ws = true;
            wsAt = Date.parse(a.firstInAt);
          }
        } catch (e) {}
        if (typeof updWP === "function") updWP();
      }
      /* open the page you were on before the refresh */
      var want = (location.hash || "").slice(1);
      if (
        want &&
        document.querySelector('[data-v="' + want + '"]') &&
        typeof nav === "function"
      )
        nav(want, document.querySelector('[data-v="' + want + '"]'));
      render();
    }
    var syncedAttendance = activeAtt();
    var syncedDutyOn = !!syncedAttendance;
    if (syncedDutyOn !== !!window.OMENT_DUTY_ON) {
      window.OMENT_DUTY_ON = syncedDutyOn;
      if (syncedDutyOn) {
        dutyDay = today();
        if (!ws) {
          ws = true;
          wsAt = Date.parse(syncedAttendance.firstInAt) || Date.now();
        }
      } else {
        dutyDay = null;
        ws = false;
      }
      if (typeof updWP === "function") updWP();
      if (typeof rAll === "function") rAll();
      render();
    }
    if (window.OMENT_DUTY_ON) {
      if (!dutyDay) dutyDay = today();
      else if (dutyDay !== today()) carryDutyAcrossDate();
    } else dutyDay = null;
    if (!document.getElementById("duty-box")) render();
    tick();
  }, 1000);

  /* Another device may check in or log out. The shared server snapshot is
     refreshed by the adapter; re-read it here instead of trusting this tab's
     original local duty flag. */
  window.addEventListener("storage", function (ev) {
    if (ev && ev.key && ev.key !== "oment_psa_db_v2") return;
    if (!me()) return;
    var a = activeAtt();
    var serverOn = !!a;
    if (serverOn !== !!window.OMENT_DUTY_ON) {
      window.OMENT_DUTY_ON = serverOn;
      if (serverOn) {
        dutyDay = today();
        if (!ws) {
          ws = true;
          wsAt = Date.parse(a.firstInAt) || Date.now();
        }
      } else {
        dutyDay = null;
        ws = false;
      }
      if (typeof updWP === "function") updWP();
      if (typeof rAll === "function") rAll();
      render();
    }
  });

  /* a task timer can only run while you are on duty */
  ["activateTask", "confirmSwitch"].forEach(function (fn) {
    var orig = window[fn];
    if (typeof orig !== "function") return;
    window[fn] = function () {
      if (window.OMENT_DUTY_REQUIRED && !window.OMENT_DUTY_ON && me()) {
        toast(
          "Press the green \u201cCheck in\u201d button first to start your day",
          "err",
        );
        var b = document.querySelector("#duty-box button");
        if (b) {
          b.style.outline = "3px solid rgba(5,150,105,.45)";
          setTimeout(function () {
            b.style.outline = "";
          }, 1600);
        }
        return;
      }
      return orig.apply(this, arguments);
    };
  });

  /* remember the page in the address bar. Each page you open is a step in
     the browser history, so the browser's Back / Forward buttons move
     between the app's pages (not out to the sign-in page). */
  var _popping = false,
    _projOpenId = null;
  var _op = window.openProj;
  if (typeof _op === "function")
    window.openProj = function (id) {
      _projOpenId = id;
      return _op.apply(this, arguments);
    };
  var _nav = window.nav;
  if (typeof _nav === "function") {
    window.nav = function (name, el) {
      _nav.apply(this, arguments);
      try {
        var h = "#" + name;
        if (
          name === "detail" &&
          typeof _detId !== "undefined" &&
          _detId != null
        )
          h = "#detail/" + _detId;
        if (name === "proj-detail" && _projOpenId != null)
          h = "#proj/" + _projOpenId;
        if (location.hash === h) return;
        if (_popping || !me()) history.replaceState(null, "", h);
        else history.pushState({ oment: 1 }, "", h);
      } catch (e) {}
    };
  }
  window.addEventListener("popstate", function () {
    if (!me()) return;
    var want = decodeURIComponent((location.hash || "").slice(1));
    if (!want) return;
    _popping = true;
    try {
      /* Back with a form open closes the form first */
      var mo = document.getElementById("mod-ov");
      if (mo && mo.classList.contains("on") && typeof cMod === "function")
        cMod();
      var dm = /^detail\/(.+)$/.exec(want),
        pm = /^proj\/(\d+)$/.exec(want);
      if (dm && typeof openDetail === "function") {
        var id = isNaN(Number(dm[1])) ? dm[1] : Number(dm[1]);
        if (typeof findWorkItem === "function" && findWorkItem(id))
          openDetail(id);
        else if (typeof goBack === "function") goBack();
      } else if (pm && typeof openProj === "function") openProj(Number(pm[1]));
      else if (document.querySelector('[data-v="' + want + '"]'))
        nav(
          want,
          document.querySelector('.ni[data-v="' + want + '"]') ||
            document.querySelector('[data-v="' + want + '"]'),
        );
    } catch (e) {
    } finally {
      _popping = false;
    }
  });
})();
