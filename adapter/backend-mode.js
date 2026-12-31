/* ============================================================================
   BACKEND MODE — connects the two apps to the server
   ----------------------------------------------------------------------------
   data-api-http.js carries all data over HTTP. This file adds what the
   browser-only demo never needed:
     1. Employee app: real sign-in, forgot password, reset password
     2. Logout: clears the server token (and punches the employee out)
     3. Live work tracker: session / active / idle / per-task time is sent to
        the server every few seconds, so the admin sees real numbers and a
        refresh never loses time
     4. Live sync: changes made by other people show up without a refresh
     5. Een AI: answers go through the server (the API key never reaches the
        browser)
   Loaded last, after the app scripts.
   ============================================================================ */
(function () {
  "use strict";
  var A = window.OMENT_HTTP_ADAPTER,
    API = window.OmentAPI;
  if (!A || !API) return;

  var HEARTBEAT_MS = Number(window.OMENT_HEARTBEAT_MS) || 15000;

  /* signed-in employee object, wherever this app version keeps it */
  var curUser = function () {
    try {
      if (typeof CU !== "undefined" && CU) return CU;
    } catch (e) {
      /* ignore */
    }
    return window.CU || null;
  };

  /* every request to our API carries the login token (Een uses plain fetch) */
  var _fetch = window.fetch.bind(window);
  window.fetch = function (url, opts) {
    try {
      var u = typeof url === "string" ? url : (url && url.url) || "";
      if (u.indexOf(A.base) === 0 && A.token()) {
        opts = opts || {};
        var h = new Headers(opts.headers || {});
        if (!h.has("Authorization"))
          h.set("Authorization", "Bearer " + A.token());
        opts.headers = h;
      }
    } catch (e) {
      /* ignore */
    }
    return _fetch(url, opts);
  };

  /* ════════════════════════ EMPLOYEE APP ════════════════════════ */
  if (A.app === "employee") {
    var setHead = function (h, s) {
      var lh = document.querySelector("#s-login .lh"),
        ls = document.querySelector("#s-login .ls");
      if (lh) lh.textContent = h;
      if (ls) ls.textContent = s;
    };

    var showSignIn = function () {
      var list = document.getElementById("elist");
      if (!list) return;
      setHead(
        "Sign in \uD83D\uDC4B",
        "Use the username and password your admin gave you",
      );
      list.innerHTML = '<div id="emp-auth" style="margin-top:6px"></div>';
      API.mountAuth(document.getElementById("emp-auth"), {
        role: "EMPLOYEE",
        onLogin: function (j) {
          return A.refreshSnapshot().then(function () {
            syncUsers();
            if (
              !USERS.some(function (u) {
                return u.id === j.user.id;
              })
            ) {
              DataAPI.logout();
              throw new Error(
                "Your account is not active. Please contact your admin.",
              );
            }
            doLogin(j.user.id);
          });
        },
      });
    };

    /* Already signed in on this device (e.g. the browser reopened a tab that
       was idle for a long time): show a calm loading screen, never the
       sign-in page, while the saved sign-in is checked. */
    var bootCover = null;
    var coverOff = function () {
      if (!bootCover) return;
      var c = bootCover;
      bootCover = null;
      c.style.opacity = "0";
      setTimeout(function () {
        c.remove();
      }, 250);
    };
    bootCover = document.getElementById("emp-boot-cover"); // made by the page right away
    if (
      !bootCover &&
      A.hasToken() &&
      !/[?&]reset=/.test(location.search) &&
      document.body
    ) {
      bootCover = document.createElement("div");
      bootCover.id = "emp-boot-cover";
      bootCover.setAttribute("role", "status");
      bootCover.style.cssText =
        "position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#F7F6F3;transition:opacity .25s ease;font-family:inherit";
      bootCover.innerHTML =
        '<img src="../brand/corecace-128.png" alt="" style="width:56px;height:56px;border-radius:14px">' +
        '<div style="width:26px;height:26px;border-radius:50%;border:3px solid rgba(242,113,28,.25);border-top-color:#F2711C;animation:empboot 0.8s linear infinite"></div>' +
        '<div id="emp-boot-msg" style="font-size:13px;color:#6B6870;font-weight:600">Opening your workspace\u2026</div>' +
        "<style>@keyframes empboot{to{transform:rotate(360deg)}}</style>";
      document.body.appendChild(bootCover);
    }
    if (bootCover) {
      /* gone as soon as the app (or a sign-in / error screen) is showing */
      var waited = 0,
        iv = setInterval(function () {
          waited += 200;
          var app = document.getElementById("s-app"),
            list = document.getElementById("elist");
          var ready =
            (app && app.classList.contains("on")) ||
            (list &&
              (list.querySelector("#emp-auth") ||
                /Try again/.test(list.textContent || "")));
          if (ready || waited > 30000) {
            clearInterval(iv);
            coverOff();
          }
        }, 200);
    }
    var _showSignIn = showSignIn;
    showSignIn = function () {
      coverOff();
      return _showSignIn();
    };

    /* app.js calls buildLogin() after boot */
    window.buildLogin = function () {
      var list = document.getElementById("elist");
      if (!list) return;
      var inUrl = /[?&]reset=/.test(location.search);
      if (!A.hasToken() || inUrl) return showSignIn();
      list.innerHTML =
        '<div style="text-align:center;padding:26px;color:var(--t3);font-size:13px">Signing you in\u2026</div>';
      var tries = 0;
      var check = function () {
        A.me()
          .then(function (me) {
            if (!me || me.role !== "EMPLOYEE" || !me.empId) {
              var x = new Error("not employee");
              x.code = "AUTH";
              throw x;
            }
            syncUsers();
            doLogin(me.empId);
          })
          .catch(function (e) {
            /* the sign-in is really over (expired / not active) → sign in again.
             The server just can't be reached (Wi-Fi waking up) → keep the
             sign-in and try again, instead of signing the person out. */
            var auth =
              e &&
              (e.code === "AUTH" ||
                e.code === "HTTP_401" ||
                e.code === "FORBIDDEN");
            if (auth) {
              A.setToken(null);
              showSignIn();
              return;
            }
            /* the server is just unreachable (off, restarting, no network):
               NEVER throw the saved sign-in away for that — keep retrying,
               slower after a while, so the person is not asked for the
               password again once the server is back */
            tries++;
            var m = document.getElementById("emp-boot-msg");
            if (m)
              m.textContent =
                "Can\u2019t reach the server \u2014 trying again\u2026";
            list.innerHTML =
              '<div style="text-align:center;padding:26px;color:var(--t3);font-size:13px">Can\u2019t reach the server \u2014 trying again\u2026<br><span style="font-size:11.5px">You stay signed in; this reconnects by itself.</span></div>';
            setTimeout(check, tries > 8 ? 10000 : 3000);
          });
      };
      check();
    };

    /* ── live work tracker ─────────────────────────────────────────── */
    var today = function () {
      return Utils.isoDate(new Date());
    };
    var trackerBody = function (extra) {
      var a = typeof todayAtt === "function" ? todayAtt() : null;
      if (!a) return null;
      var active = (typeof TASKS !== "undefined" ? TASKS : []).find(
        function (t) {
          return t.active;
        },
      );
      return Object.assign(
        {
          sessionSecs: a.total || 0,
          activeSecs: a.active || 0,
          idleSecs: a.idle || 0,
          perDeliverableSecs: a.taskTime || {},
          onBreak: !!window.onBrk,
          currentDeliverableId: active && window.trun ? active.id : null,
        },
        extra || {},
      );
    };

    /* Time is measured from real timestamps, not by counting ticks: browsers
       slow timers down in background tabs, which used to lose minutes. */
    var lastTick = null;
    /* on duty = pressed "Log in" today and not logged out */
    var onDuty = function () {
      if (!window.OMENT_DUTY_REQUIRED) return true;
      if (window.OMENT_DUTY_ON) return true;
      var u = curUser();
      if (!u) return false;
      var a = (DataAPI.raw().attendance || []).find(function (x) {
        return x.employeeId === u.id && x.date === today();
      });
      return !!(a && a.firstInAt && !a.lastOutAt);
    };
    window.tickAtt = function () {
      var now = Date.now();
      var d = lastTick ? Math.round((now - lastTick) / 1000) : 1;
      if (d < 1) return;
      lastTick = now;
      /* nothing counts before "Log in" (the app open is not a work session) */
      if (window.OMENT_DUTY_REQUIRED && !window.OMENT_DUTY_ON) return;
      if (d > 120) d = 1; // laptop slept — don't count the gap
      var att = todayAtt();
      att.total = (att.total || 0) + d;
      if (window.ws && !window.onBrk) {
        if (window.trun) {
          att.active = (att.active || 0) + d;
          var a =
            TASKS.find(function (t) {
              return t.active;
            }) ||
            (typeof SUBTASKS !== "undefined"
              ? (SUBTASKS || []).find(function (t) {
                  return t.active;
                })
              : null);
          /* time on a task inside a deliverable counts for that deliverable */
          if (a) {
            var key = a.isSubtask ? a.deliverableId : a.id;
            if (!att.taskTime) att.taskTime = {};
            att.taskTime[key] = (att.taskTime[key] || 0) + d;
          }
        } else {
          att.idle = (att.idle || 0) + d;
        }
      }
      att.logout = new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      updAtt();
      updWP();
    };

    var sending = false,
      resumeNext = true;
    var beat = function () {
      if (!curUser() || !A.hasToken() || sending) return;
      if (window.OMENT_DUTY_REQUIRED && !window.OMENT_DUTY_ON) return; // off duty: not present
      var body = trackerBody(resumeNext ? { resume: true } : null);
      if (!body) return;
      sending = true;
      API.heartbeat(body)
        .then(function () {
          resumeNext = false;
        })
        .catch(function () {
          /* offline — next beat sends the totals again */
        })
        .then(function () {
          sending = false;
        });
    };
    setInterval(beat, HEARTBEAT_MS);
    var beacon = function () {
      if (curUser() && !(window.OMENT_DUTY_REQUIRED && !window.OMENT_DUTY_ON)) {
        var b = trackerBody();
        if (b) API.heartbeatBeacon(b);
      }
    };
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") beacon();
    });
    window.addEventListener("pagehide", beacon);

    /* ── change password (sidebar key button; forced after first sign-in) ── */
    /* Change password — its own centred window. After the first sign-in with
       the password the admin gave, it opens by itself and must be completed. */
    window.openChangePassword = function (forced) {
      var old = document.getElementById("cc-pw");
      if (old) old.remove();
      var lbl =
        "display:block;font-size:12.5px;font-weight:600;color:#3F4A5A;margin:0 0 6px";
      var inp =
        "display:block;width:100%;box-sizing:border-box;padding:11px 13px;border-radius:11px;border:1.5px solid #E2E6EC;font:inherit;font-size:14.5px;outline:none;background:#fff;color:#0F2744;margin-bottom:14px";
      var ov = document.createElement("div");
      ov.id = "cc-pw";
      ov.style.cssText =
        "position:fixed;inset:0;z-index:8000;background:rgba(15,39,68,.55);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px";
      ov.innerHTML =
        '<form id="cc-pw-f" autocomplete="on" style="background:#fff;border-radius:18px;width:min(420px,100%);box-shadow:0 30px 80px rgba(15,39,68,.35);overflow:hidden;font-family:inherit">' +
        '<div style="position:relative;background:linear-gradient(135deg,#0F2744,#1B3A63);padding:22px 52px 18px 22px;color:#fff;display:flex;gap:14px;align-items:center">' +
        '<button type="button" id="cp-x" title="Close" aria-label="Close" style="position:absolute;top:12px;right:12px;width:32px;height:32px;border-radius:10px;border:0;background:rgba(255,255,255,.12);color:#fff;font-size:18px;line-height:1;cursor:pointer">\u2715</button>' +
        '<div style="width:46px;height:46px;border-radius:14px;background:#F2711C;display:flex;align-items:center;justify-content:center;flex-shrink:0">' +
        '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></div>' +
        '<div><div style="font-size:17px;font-weight:800">' +
        (forced ? "Set your own password" : "Change password") +
        "</div>" +
        '<div style="font-size:12.5px;opacity:.8;margin-top:3px;line-height:1.4">' +
        (forced
          ? "You signed in with the password your admin gave you. Choose a new one to continue."
          : "Use at least 6 characters.") +
        "</div></div>" +
        "</div>" +
        '<div style="padding:20px 22px 6px">' +
        '<label style="' +
        lbl +
        '" for="cp-old">' +
        (forced ? "Password from your admin" : "Current password") +
        "</label>" +
        '<input id="cp-old" type="password" autocomplete="current-password" style="' +
        inp +
        '">' +
        '<label style="' +
        lbl +
        '" for="cp-new">New password</label>' +
        '<input id="cp-new" type="password" autocomplete="new-password" style="' +
        inp +
        '">' +
        '<div style="height:5px;border-radius:9px;background:#EEF1F5;margin:-6px 0 4px;overflow:hidden"><div id="cp-meter" style="height:100%;width:0;background:#DC2626;transition:width .2s,background .2s"></div></div>' +
        '<div id="cp-hint" style="font-size:11.5px;color:#7A8699;margin-bottom:12px">At least 6 characters</div>' +
        '<label style="' +
        lbl +
        '" for="cp-new2">Repeat new password</label>' +
        '<input id="cp-new2" type="password" autocomplete="new-password" style="' +
        inp +
        '">' +
        '<div id="cp-err" style="display:none;background:#FEF2F2;color:#B91C1C;font-size:12.5px;padding:9px 11px;border-radius:9px;margin-bottom:12px"></div>' +
        "</div>" +
        '<div style="display:flex;gap:10px;justify-content:flex-end;padding:4px 22px 20px">' +
        '<button type="button" id="cp-cancel" style="padding:11px 16px;border-radius:11px;border:1.5px solid #E2E6EC;background:#fff;font:inherit;font-weight:600;cursor:pointer;color:#3F4A5A">' +
        (forced ? "Later" : "Cancel") +
        "</button>" +
        '<button type="submit" id="cp-save" style="padding:11px 20px;border-radius:11px;border:0;background:#F2711C;color:#fff;font:inherit;font-weight:700;cursor:pointer;min-width:150px;box-shadow:0 6px 16px rgba(242,113,28,.35)">Save password</button>' +
        "</div>" +
        "</form>";
      document.body.appendChild(ov);
      var $ = function (id) {
        return document.getElementById(id);
      };
      ["cp-old", "cp-new", "cp-new2"].forEach(function (id) {
        var el = $(id);
        el.addEventListener("focus", function () {
          el.style.borderColor = "#F2711C";
        });
        el.addEventListener("blur", function () {
          el.style.borderColor = "#E2E6EC";
        });
      });
      $("cp-new").addEventListener("input", function () {
        var v = this.value,
          sc = 0;
        if (v.length >= 6) sc++;
        if (v.length >= 10) sc++;
        if (/[A-Z]/.test(v) && /[a-z]/.test(v)) sc++;
        if (/\d/.test(v)) sc++;
        if (/[^A-Za-z0-9]/.test(v)) sc++;
        var pct = [0, 25, 45, 65, 85, 100][sc],
          col = sc <= 1 ? "#DC2626" : sc <= 3 ? "#F59E0B" : "#16A34A";
        $("cp-meter").style.width = (v ? Math.max(pct, 10) : 0) + "%";
        $("cp-meter").style.background = col;
        $("cp-hint").textContent = !v
          ? "At least 6 characters"
          : v.length < 6
            ? 6 - v.length + " more character" + (6 - v.length === 1 ? "" : "s")
            : sc <= 2
              ? "OK — adding numbers or symbols makes it stronger"
              : "Strong password";
      });
      var onKey = function (e) {
        if (e.key === "Escape") close();
      };
      var close = function () {
        ov.remove();
        document.removeEventListener("keydown", onKey);
      };
      /* it can always be closed; after the first sign-in it opens again next time until a new password is set */
      $("cp-cancel").onclick = close;
      $("cp-x").onclick = close;
      document.addEventListener("keydown", onKey);
      if (!forced)
        ov.addEventListener("click", function (e) {
          if (e.target === ov) close();
        });
      var fail = function (m) {
        var e = $("cp-err");
        e.textContent = m;
        e.style.display = "block";
      };
      $("cc-pw-f").onsubmit = function (ev) {
        ev.preventDefault();
        var o = $("cp-old").value,
          n = $("cp-new").value,
          n2 = $("cp-new2").value;
        $("cp-err").style.display = "none";
        if (!o)
          return fail(
            "Enter your " +
              (forced ? "password from the admin" : "current password"),
          );
        if (n.length < 6)
          return fail("The new password must be at least 6 characters");
        if (n === o)
          return fail("The new password must be different from the old one");
        if (n !== n2) return fail("The two new passwords don’t match");
        var btn = $("cp-save");
        btn.disabled = true;
        btn.textContent = "Saving…";
        btn.style.opacity = ".75";
        API.changePassword(o, n)
          .then(function () {
            close();
            toast("Password changed ✓", "ok");
          })
          .catch(function (e) {
            btn.disabled = false;
            btn.textContent = "Save password";
            btn.style.opacity = "1";
            fail(
              /invalid|incorrect|wrong/i.test(e.message || "")
                ? "The " +
                    (forced ? "password from your admin" : "current password") +
                    " is not correct"
                : e.message || "Could not change the password",
            );
          });
      };
      setTimeout(function () {
        var f = $("cp-old");
        if (f) f.focus();
      }, 60);
    };
    var addKeyButton = function () {
      var bot = document.querySelector(".sb-bot");
      if (!bot || document.getElementById("sb-chpw")) return;
      var b = document.createElement("button");
      b.id = "sb-chpw";
      b.className = "sb-logout";
      b.title = "Change password";
      b.innerHTML =
        '<svg viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 21 2M16 7l3 3M18 5l2 2"/></svg>';
      b.onclick = function () {
        window.openChangePassword(false);
      };
      bot.insertBefore(b, bot.querySelector(".sb-logout"));
    };

    /* ── Resume a timer that was running when the app closed ───────────
       (power cut, browser closed, laptop restarted). The server still has
       the timer open, so the task's time keeps counting from when it was
       started — nothing is lost and it doesn't start again from zero. */
    var restoreTimer = function () {
      var u = curUser();
      if (!u) return;
      try {
        if (trun) return;
      } catch (e) {
        return;
      }
      /* only while on duty: a timer is never resumed before "Log in" */
      if (!onDuty()) return;
      DataAPI.getOpenTimer(u.id)
        .then(function (t) {
          if (!t) return;
          if (!onDuty()) return;
          /* the open timer can be on a deliverable or on a task inside it */
          var subs = typeof SUBTASKS !== "undefined" ? SUBTASKS || [] : [];
          var task =
            t.subtaskId != null
              ? subs.find(function (x) {
                  return Number(x.id) === Number(t.subtaskId);
                })
              : (TASKS || []).find(function (x) {
                  return Number(x.id) === Number(t.deliverableId);
                });
          if (
            !task ||
            task.status === "approved" ||
            task.status === "submitted"
          ) {
            DataAPI.stopTimer(u.id).catch(function () {});
            return;
          }
          var since = Math.max(
            0,
            Math.floor((Date.now() - Date.parse(t.startedAt)) / 1000),
          );
          TASKS.forEach(function (x) {
            x.active = false;
          });
          subs.forEach(function (x) {
            x.active = false;
          });
          task.active = true;
          if (!ws) {
            ws = true;
            wsAt = Date.parse(t.startedAt);
            var bb = document.getElementById("brk-btn");
            if (bb) bb.style.display = "flex";
          }
          SW.reset();
          SW.start((task.logged || 0) + since); // saved time + the part still running on the server
          trun = true;
          clearInterval(tiv);
          tiv = setInterval(function () {
            if (!trun || onBrk) return;
            tsecs = SW.elapsedSecs();
            var cur =
              (task.isSubtask ? subs : TASKS || []).find(function (x) {
                return x.id === task.id;
              }) || task;
            cur.logged = tsecs;
            rTmr();
          }, 1000);
          tsecs = SW.elapsedSecs();
          catchUp();
          try {
            if (typeof rAll === "function") rAll();
            else {
              updWP();
              rTmr();
            }
          } catch (e) {}
          var started = new Date(t.startedAt).toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
          });
          toast(
            "\u23F1 Timer resumed on \u201c" +
              String(task.title || "").slice(0, 40) +
              "\u201d (running since " +
              started +
              ")",
            "ok",
          );
        })
        .catch(function () {});
    };

    /* The app may be closed between Log in and Log out. When it is opened
       again, today's numbers include that time: duty time = every session
       since Log in, work time = today's task timers (the running one too). */
    var catchUp = function () {
      try {
        var u = curUser();
        if (!u || !onDuty()) return;
        var raw = DataAPI.raw(),
          td = today(),
          now = Date.now();
        var dayStart = new Date();
        dayStart.setHours(0, 0, 0, 0);
        dayStart = dayStart.getTime();
        var rec = (raw.attendance || []).find(function (x) {
          return x.employeeId === u.id && x.date === td;
        });
        var duty = 0;
        ((rec && rec.sessions) || []).forEach(function (ss) {
          var i = Date.parse(ss.inAt || ""),
            o = ss.outAt ? Date.parse(ss.outAt) : now;
          if (i && o > i) duty += Math.floor((o - i) / 1000);
        });
        var work = 0,
          done = 0;
        (raw.timeEntries || []).forEach(function (x) {
          if (x.employeeId !== u.id || !x.startedAt) return;
          if (x.source === "MANUAL") {
            /* approved "already completed" work counts on the day it was done */
            if (x.workDate === td && x.endedAt)
              done += Math.max(
                0,
                Math.floor(
                  (Date.parse(x.endedAt) - Date.parse(x.startedAt)) / 1000,
                ),
              );
            return;
          }
          var st = Math.max(Date.parse(x.startedAt), dayStart),
            en = x.endedAt ? Date.parse(x.endedAt) : now;
          if (en > st) work += Math.floor((en - st) / 1000);
        });
        var ta = todayAtt();
        ta.done = Math.max(ta.done || 0, done, (rec && rec.doneSecs) || 0);
        if (work + done > (ta.active || 0)) ta.active = work + done;
        if (duty > (ta.total || 0)) ta.total = duty;
        /* duty (session) time is at least the time worked on timers — not the completed work added later */
        if ((ta.active || 0) - (ta.done || 0) > (ta.total || 0))
          ta.total = (ta.active || 0) - (ta.done || 0);
      } catch (e) {}
    };
    setInterval(catchUp, 30000);

    /* pressing "Log in" (duty) picks up a timer that is still open on the server */
    window.ccRestoreTimer = restoreTimer;

    /* after login: first beat right away; ask for a new password if needed */
    var origLogin = window.doLogin;
    if (typeof origLogin === "function") {
      window.doLogin = function (uid) {
        lastTick = null;
        resumeNext = true;
        origLogin(uid);
        addKeyButton();
        setTimeout(beat, 1500);
        setTimeout(restoreTimer, 1200);
        A.me()
          .then(function (me) {
            if (me && me.mustChange)
              setTimeout(function () {
                window.openChangePassword(true);
              }, 800);
          })
          .catch(function () {});
      };
    }

    /* Live sync rebuilds the attendance list from the server. Keep whichever
       of (local, server) totals is higher so the counters never jump back. */
    var origSync = window.syncUserState;
    if (typeof origSync === "function") {
      window.syncUserState = function () {
        /* the running task and its live seconds survive the rebuild too
           (live sync used to switch the timer display off every 15 s) */
        var activeId = null,
          liveLogged = {},
          activeSub = null,
          subLogged = {};
        try {
          (TASKS || []).forEach(function (t) {
            liveLogged[t.id] = t.logged || 0;
            if (t.active) activeId = t.id;
          });
          /* same for a running task inside a deliverable */
          if (typeof SUBTASKS !== "undefined")
            (SUBTASKS || []).forEach(function (t) {
              subLogged[t.id] = t.logged || 0;
              if (t.active) activeSub = t.id;
            });
        } catch (e) {}
        var before = null;
        try {
          before = (window.ATT_LOG || []).find(function (x) {
            return x.date === today();
          });
          before = before && JSON.parse(JSON.stringify(before));
        } catch (e) {}
        var r = origSync.apply(this, arguments);
        /* the server stopped a forgotten timer (app was closed 30+ min):
           stop it here too, so the screen doesn't keep counting */
        try {
          var me0 = curUser();
          if (
            (me0 && trun && activeId != null) ||
            (me0 && trun && activeSub != null)
          ) {
            var tes = DataAPI.raw().timeEntries || [];
            var stillOpen = tes.some(function (t) {
              return t.employeeId === me0.id && !t.endedAt;
            });
            var auto = tes.some(function (t) {
              return (
                t.employeeId === me0.id &&
                t.autoStopped &&
                t.endedAt &&
                Date.now() - Date.parse(t.endedAt) < 6 * 3600000
              );
            });
            if (!stillOpen && auto) {
              try {
                SW.pause();
              } catch (e) {}
              trun = false;
              clearInterval(tiv);
              (TASKS || []).forEach(function (t) {
                t.active = false;
              });
              if (typeof SUBTASKS !== "undefined")
                (SUBTASKS || []).forEach(function (t) {
                  t.active = false;
                });
              activeId = null;
              activeSub = null;
              toast(
                "Your timer was stopped at 11:59 PM because you did not log out",
                "ok",
              );
            }
          }
        } catch (e) {}
        try {
          (TASKS || []).forEach(function (t) {
            if (liveLogged[t.id] > (t.logged || 0)) t.logged = liveLogged[t.id];
            if (
              activeId != null &&
              t.id === activeId &&
              t.status !== "approved" &&
              t.status !== "submitted"
            )
              t.active = true;
          });
          if (typeof SUBTASKS !== "undefined")
            (SUBTASKS || []).forEach(function (t) {
              if (subLogged[t.id] > (t.logged || 0)) t.logged = subLogged[t.id];
              if (
                activeSub != null &&
                t.id === activeSub &&
                t.status !== "approved" &&
                t.status !== "submitted"
              )
                t.active = true;
            });
        } catch (e) {}
        try {
          if (before) {
            var now = todayAtt();
            ["total", "active", "idle"].forEach(function (k) {
              now[k] = Math.max(now[k] || 0, before[k] || 0);
            });
            now.taskTime = now.taskTime || {};
            Object.keys(before.taskTime || {}).forEach(function (k) {
              now.taskTime[k] = Math.max(
                now.taskTime[k] || 0,
                before.taskTime[k] || 0,
              );
            });
            now.tasks = Object.keys(now.taskTime).map(Number);
            if (before.login && !now.login) now.login = before.login;
          }
        } catch (e) {}
        return r;
      };
    }

    /* logout: save the day on the server (logout time, half-day), clear token */
    var origLogout = window.doLogout;
    if (typeof origLogout === "function") {
      window.doLogout = function () {
        var realDlg = window.sDlg;
        window.sDlg = function (t, m, cb) {
          window.sDlg = realDlg;
          realDlg(t, m, function () {
            var body = trackerBody();
            var done = function () {
              cb();
              DataAPI.logout();
              window.buildLogin();
            };
            if (
              body &&
              A.hasToken() &&
              !(window.OMENT_DUTY_REQUIRED && !window.OMENT_DUTY_ON)
            ) {
              API.punchOut(body)
                .then(done)
                .catch(function (err) {
                  toast(
                    (err && err.message) ||
                      "Logout could not be saved. Please try again while online.",
                    "err",
                  );
                });
            } else done();
          });
        };
        origLogout();
        window.sDlg = realDlg;
      };
    }
  }

  /* ════════════════════════ ADMIN APP ════════════════════════ */
  if (A.app === "admin") {
    var onReady = function (fn) {
      if (document.readyState === "loading")
        document.addEventListener("DOMContentLoaded", fn);
      else fn();
    };

    onReady(function () {
      var b = document.querySelector(".logout-btn");
      if (b)
        b.onclick = function () {
          showConfirm("Log out of Corecace?", function () {
            DataAPI.logout();
            location.reload();
          });
        };
    });

    /* Een AI → through the server. Uses the server key when one is set, unless
       the admin deliberately picked another mode in Een settings. */
    onReady(function () {
      if (!A.hasToken() || typeof eenLoadSettings !== "function") return;
      var serverUrl = A.base + "/een/chat";
      var saved = null;
      try {
        saved = localStorage.getItem("oment_een_settings");
      } catch (e) {}
      var s = eenLoadSettings();
      if (!s.proxyUrl || s.proxyUrl === "/api/een") s.proxyUrl = serverUrl;
      API.eenStatus()
        .then(function (st) {
          if (
            st &&
            st.configured &&
            (!saved || (s.mode === "direct" && !s.apiKey))
          ) {
            s.mode = "proxy";
            s.proxyUrl = serverUrl;
          }
          eenSaveSettings(s);
        })
        .catch(function () {
          eenSaveSettings(s);
        });
    });
  }

  /* ════════════════════════ LIVE SYNC (both apps) ════════════════════════
     Every 2.5 s the app asks the server "has anything changed?" (a tiny
     request). Only when something changed does it download the new data and
     redraw — so a change made in the admin panel shows in the employee app
     within a few seconds, and the other way round. Presence-only changes
     (who is online) refresh the admin at most every 15 s. If the server is
     older and has no /sync, it falls back to the old full check. */
  var POLL = Number(window.OMENT_POLL_MS);
  if (POLL > 0) {
    var FAST = Number(window.OMENT_SYNC_MS) || 2500;
    var busy = false,
      lastKey = null,
      lastP = null,
      lastPres = 0,
      legacy = false,
      legacyAt = 0;
    var apply = function () {
      return A.pollChanged().then(function (changed) {
        if (changed)
          window.dispatchEvent(
            new StorageEvent("storage", { key: "oment_psa_db_v2" }),
          );
      });
    };
    setInterval(function () {
      if (busy || document.hidden || !A.hasToken()) return;
      if (A.app === "employee" && !curUser()) return;
      var ae = document.activeElement; // user is typing — try next time
      var typing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName);
      if (legacy) {
        if (typing || Date.now() - legacyAt < POLL) return;
        busy = true;
        legacyAt = Date.now();
        apply()
          .catch(function () {})
          .then(function () {
            busy = false;
          });
        return;
      }
      busy = true;
      A.syncVersion()
        .then(function (v) {
          if (!v || v.d == null) return;
          var key = v.boot + ":" + v.d;
          if (lastKey === null) {
            lastKey = key;
            lastP = v.p;
            return;
          }
          var dataChanged = key !== lastKey;
          var presChanged =
            A.app === "admin" && v.p !== lastP && Date.now() - lastPres > 15000;
          if (!dataChanged && !presChanged) return;
          if (typing) return; // keep lastKey: picked up on the next tick
          lastKey = key;
          lastP = v.p;
          if (presChanged) lastPres = Date.now();
          return apply();
        })
        .catch(function (e) {
          if (e && (e.code === "NOT_FOUND" || e.code === "HTTP_404"))
            legacy = true;
        })
        .then(function () {
          busy = false;
        });
    }, FAST);
    /* coming back to the tab: check straight away */
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) lastPres = 0;
    });
  }
})();
