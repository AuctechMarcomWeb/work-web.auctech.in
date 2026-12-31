/* ============================================================================
   NOTIFY POP — makes new notifications noticeable (admin + employee apps)
   ----------------------------------------------------------------------------
   • a premium card slides in at the top-right: coloured icon, title, short
     line, "Open" / "Dismiss", and a thin bar that shows how long it stays
     (hovering keeps it open)
   • a soft "ding" (only after you have clicked somewhere in the app once —
     browsers block sound before that)
   • the browser tab shows the count: "(3) Corecace"
   Clicking the card (or Open) opens exactly what the notification is about.
   ============================================================================ */
(function (root) {
  'use strict';
  var baseTitle = null, seen = null, stack = null;
  var STAY_MS = 8000, MAX = 3;

  /* accent colour per kind (picked from the icon the app gives) */
  var TONES = {
    '✅': '#16A34A', '✓': '#16A34A', '💰': '#16A34A',           // ✅ ✓ 💰
    '↩️': '#DC2626', '✕': '#DC2626', '⚠️': '#DC2626',      // ↩️ ✕ ⚠️
    '💬': '#2563EB', '📋': '#2563EB', '📁': '#2563EB', // 💬 📋 📁
    '🌴': '#7C3AED', '📝': '#7C3AED', '👁️': '#D97706', '👁': '#D97706', // 🌴 📝 👁
    '🕒': '#D97706', '🎯': '#D97706', '⏳': '#EA580C', '⏰': '#D97706', // 🕒 🎯 ⏳ ⏰
    '🧾': '#0891B2', '📢': '#EA580C', '⏱️': '#475569', '💡': '#2563EB', // 🧾 📢 ⏱️ 💡
    'ℹ': '#475569'
  };
  function toneOf(icon) { return TONES[String(icon || '').trim()] || '#F2711C'; }

  function css() {
    if (document.getElementById('npop-css')) return;
    var st = document.createElement('style'); st.id = 'npop-css';
    st.textContent =
      '#npop-stack{position:fixed;top:16px;right:16px;z-index:5000;display:flex;flex-direction:column;gap:10px;width:min(384px,calc(100vw - 32px));pointer-events:none}' +
      '.npop{--a:#F2711C;position:relative;pointer-events:auto;display:block;overflow:hidden;border-radius:16px;background:rgba(255,255,255,.97);color:#0F172A;' +
        'border:1px solid rgba(15,23,42,.08);box-shadow:0 1px 2px rgba(15,23,42,.06),0 18px 44px -12px rgba(15,23,42,.32);' +
        '-webkit-backdrop-filter:saturate(1.6) blur(14px);backdrop-filter:saturate(1.6) blur(14px);cursor:pointer;font-family:inherit;' +
        'transform:translate3d(calc(100% + 24px),0,0) scale(.96);opacity:0;transition:transform .42s cubic-bezier(.2,.9,.25,1.12),opacity .3s ease,box-shadow .2s ease}' +
      '.npop.in{transform:none;opacity:1}' +
      '.npop.out{transform:translate3d(calc(100% + 24px),0,0);opacity:0;transition:transform .3s ease-in,opacity .25s ease-in}' +
      '.npop:hover{box-shadow:0 1px 2px rgba(15,23,42,.06),0 22px 52px -12px rgba(15,23,42,.38)}' +
      '.npop::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--a)}' +
      '.npop .nb{display:flex;gap:12px;align-items:flex-start;padding:14px 14px 12px 18px}' +
      '.npop .ni{position:relative;width:42px;height:42px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:19px;flex-shrink:0;' +
        'background:color-mix(in srgb,var(--a) 13%,#fff);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--a) 22%,transparent)}' +
      '.npop .ni::after{content:"";position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:50%;background:var(--a);box-shadow:0 0 0 2px #fff}' +
      '.npop .nm{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#64748B;margin-bottom:3px}' +
      '.npop .nm i{font-style:normal;font-weight:500;letter-spacing:0;text-transform:none;color:#94A3B8}' +
      '.npop .nt{font-weight:700;font-size:14px;line-height:1.35;color:#0F172A;word-break:break-word}' +
      '.npop .ns{font-size:12.75px;color:#475569;line-height:1.45;margin-top:3px;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}' +
      '.npop .na{display:flex;gap:6px;margin-top:10px}' +
      '.npop .na button{font:inherit;font-size:12px;font-weight:650;border-radius:8px;padding:6px 11px;cursor:pointer;border:1px solid transparent;transition:background .15s,color .15s}' +
      '.npop .na .op{background:var(--a);color:#fff}' +
      '.npop .na .op:hover{filter:brightness(1.07)}' +
      '.npop .na .ds{background:transparent;color:#64748B;border-color:rgba(15,23,42,.1)}' +
      '.npop .na .ds:hover{background:rgba(15,23,42,.05);color:#0F172A}' +
      '.npop .nx{margin-left:auto;flex-shrink:0;width:26px;height:26px;border-radius:50%;border:0;background:transparent;color:#94A3B8;font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .15s,color .15s}' +
      '.npop .nx:hover{background:rgba(15,23,42,.07);color:#0F172A}' +
      '.npop .np{position:absolute;left:0;right:0;bottom:0;height:3px;background:color-mix(in srgb,var(--a) 14%,transparent)}' +
      '.npop .np span{display:block;height:100%;width:100%;background:var(--a);transform-origin:left;animation:npop-bar linear forwards}' +
      '.npop:hover .np span{animation-play-state:paused}' +
      '@keyframes npop-bar{from{transform:scaleX(1)}to{transform:scaleX(0)}}' +
      '#npop-stack .npop-more{pointer-events:auto;align-self:flex-end;font-size:11.5px;font-weight:650;color:#475569;background:rgba(255,255,255,.95);border:1px solid rgba(15,23,42,.08);border-radius:99px;padding:5px 11px;box-shadow:0 6px 18px -8px rgba(15,23,42,.3)}' +
      '@media (max-width:520px){#npop-stack{top:10px;right:10px;left:10px;width:auto}}' +
      '@media (prefers-reduced-motion: reduce){.npop,.npop.out{transition:opacity .2s}.npop{transform:none}.npop .np span{animation:none}}';
    document.head.appendChild(st);
  }

  var audioOK = false;
  document.addEventListener('pointerdown', function () { audioOK = true; }, { once: true, capture: true });
  function ding() {
    if (!audioOK) return;
    try {
      var C = root.AudioContext || root.webkitAudioContext; if (!C) return;
      var ctx = new C(), o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(880, ctx.currentTime); o.frequency.setValueAtTime(1320, ctx.currentTime + 0.09);
      g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.36);
      setTimeout(function () { try { ctx.close(); } catch (e) {} }, 600);
    } catch (e) {}
  }

  var hidden = 0;
  function moreChip() {
    if (!stack) return;
    var chip = stack.querySelector('.npop-more');
    if (hidden > 0) {
      if (!chip) { chip = document.createElement('div'); chip.className = 'npop-more'; stack.appendChild(chip); }
      chip.textContent = '+' + hidden + ' more in Notifications';
    } else if (chip) chip.remove();
  }

  function show(n, onOpen) {
    css();
    if (!stack) { stack = document.createElement('div'); stack.id = 'npop-stack'; document.body.appendChild(stack); }
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var el = document.createElement('div');
    el.className = 'npop';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.style.setProperty('--a', n.tone || toneOf(n.icon));
    var when = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    el.innerHTML =
      '<div class="nb">' +
        '<div class="ni">' + esc(n.icon || '🔔') + '</div>' +
        '<div style="flex:1;min-width:0">' +
          '<div class="nm">Corecace <i>· ' + esc(when) + '</i></div>' +
          '<div class="nt">' + esc(n.title) + '</div>' +
          (n.sub ? '<div class="ns">' + esc(n.sub) + '</div>' : '') +
          '<div class="na"><button type="button" class="op">Open →</button><button type="button" class="ds">Dismiss</button></div>' +
        '</div>' +
        '<button type="button" class="nx" aria-label="Close">✕</button>' +
      '</div>' +
      '<div class="np"><span style="animation-duration:' + STAY_MS + 'ms"></span></div>';

    var done = false;
    var close = function () {
      if (done) return; done = true;
      el.classList.remove('in'); el.classList.add('out');
      setTimeout(function () {
        el.remove();
        if (stack && !stack.querySelector('.npop')) { hidden = 0; moreChip(); }
      }, 320);
    };
    var open = function () { close(); try { onOpen && onOpen(); } catch (e) {} };
    el.querySelector('.nx').onclick = function (e) { e.stopPropagation(); close(); };
    el.querySelector('.ds').onclick = function (e) { e.stopPropagation(); close(); };
    el.querySelector('.op').onclick = function (e) { e.stopPropagation(); open(); };
    el.onclick = open;
    /* the bar runs out → it closes; hovering pauses the bar, so it stays */
    el.querySelector('.np span').addEventListener('animationend', close);

    stack.insertBefore(el, stack.firstChild);       // newest on top
    requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add('in'); }); });
    var cards = stack.querySelectorAll('.npop:not(.out)');
    for (var i = MAX; i < cards.length; i++) { cards[i].remove(); hidden++; }
    moreChip();
  }

  /* call with the current list: [{id, title, sub, unread, icon}] and a function
     that opens one. New unread items pop up; the tab title shows the count. */
  root.NotifyPop = {
    update: function (list, open) {
      list = list || [];
      var unread = list.filter(function (n) { return n.unread; });
      if (baseTitle === null) baseTitle = document.title.replace(/^\(\d+\)\s*/, '');
      document.title = (unread.length ? '(' + unread.length + ') ' : '') + baseTitle;
      if (!unread.length) { hidden = 0; moreChip(); }
      if (seen === null) { seen = {}; list.forEach(function (n) { seen[n.id] = 1; }); return; }   // first load: no pop-ups
      var fresh = unread.filter(function (n) { return !seen[n.id]; });
      list.forEach(function (n) { seen[n.id] = 1; });
      if (!fresh.length) return;
      hidden += Math.max(0, fresh.length - MAX);
      fresh.slice(0, MAX).reverse().forEach(function (n) { show(n, function () { open(n.id); }); });
      ding();
    },
    /* for a quick look: NotifyPop.preview() */
    preview: function () {
      show({ title: 'Mohammed Tousif Khan accepted your changes', sub: '"bug" is approved as completed work (5h) — added to the work hours of 3 Nov.', icon: '✅' });
    }
  };
})(window);
