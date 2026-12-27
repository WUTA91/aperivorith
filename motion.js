/* ============================================================
   WUJING 無境網絡 · v57 站内交互细节
   1 机械数字滚轮 / 2 边缘回执 / 3 共享展开 / 4 墨滴分类 / 5 字面受压
   全部只动 transform / opacity / clip-path，支持 prefers-reduced-motion
   ============================================================ */
(function () {
  'use strict';

  var doc = document;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var raf = window.requestAnimationFrame || function (fn) { return window.setTimeout(fn, 16); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };

  /* ============================================================
     1 · 边缘回执（toast）
     ============================================================ */
  var ICON_COPY = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.4" y="5.4" width="7.8" height="7.8" rx="2"></rect><path d="M10.6 5.4V4.4a1.5 1.5 0 0 0-1.5-1.5H4.4A1.5 1.5 0 0 0 2.9 4.4v4.7a1.5 1.5 0 0 0 1.5 1.5h1"></path></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.6l3.1 3.1L13 4.8"></path></svg>';
  var ICON_MAIL = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3.4" width="12" height="9.2" rx="2"></rect><path d="M2.8 4.7L8 8.6l5.2-3.9"></path></svg>';

  var toastWrap = null;
  function ensureToastWrap() {
    if (toastWrap && toastWrap.parentNode) { return toastWrap; }
    toastWrap = doc.createElement('div');
    toastWrap.className = 'sv-toasts';
    toastWrap.setAttribute('aria-live', 'polite');
    doc.body.appendChild(toastWrap);
    return toastWrap;
  }
  function dismissToast(el) {
    if (!el || el.__svOut) { return; }
    el.__svOut = true;
    if (el.__svCancel) { el.__svCancel(); }
    el.classList.add('is-out');
    window.setTimeout(function () { if (el.parentNode) { el.parentNode.removeChild(el); } }, 340);
  }
  function svToast(opt) {
    opt = opt || {};
    if (reduce) { return null; }
    var wrap = ensureToastWrap();
    // dismissToast 只是加 class 等 340ms 后再移除，这里必须同步摘掉最旧的一条，
    // 否则 children.length 不会变小，while 会死循环把主线程卡死
    while (wrap.children.length >= 3) {
      var oldest = wrap.firstElementChild;
      if (!oldest) { break; }
      dismissToast(oldest);
      if (oldest.parentNode) { oldest.parentNode.removeChild(oldest); }
    }
    var life = opt.life || 5200;
    var el = doc.createElement('div');
    el.className = 'sv-toast';
    el.style.setProperty('--sv-life', life + 'ms');
    el.innerHTML =
      '<span class="sv-toast__icon">' + (opt.icon || ICON_CHECK) + '</span>' +
      '<div class="sv-toast__body"><b></b><span></span></div>' +
      '<span class="sv-toast__k mono"></span>' +
      '<i class="sv-toast__bar"></i>';
    el.querySelector('b').textContent = opt.title || '已复制';
    var sub = el.querySelector('.sv-toast__body span');
    if (opt.detail) { sub.textContent = opt.detail; } else { sub.parentNode.removeChild(sub); }
    el.querySelector('.sv-toast__k').textContent = opt.kicker || 'RECEIPT';
    wrap.appendChild(el);

    var remain = life, started = 0, timer = 0, dead = false;
    var bar = el.querySelector('.sv-toast__bar');
    function startTimer() {
      started = performance.now();
      timer = window.setTimeout(function () { dismissToast(el); }, Math.max(80, remain));
    }
    function pauseTimer() {
      if (dead) { return; }
      window.clearTimeout(timer);
      remain = Math.max(60, remain - (performance.now() - started));
      if (bar) { bar.style.animationPlayState = 'paused'; }
    }
    function resumeTimer() {
      if (dead) { return; }
      if (bar) { bar.style.animationPlayState = 'running'; }
      startTimer();
    }
    el.__svCancel = function () { dead = true; window.clearTimeout(timer); };
    el.addEventListener('pointerenter', function () { pauseTimer(); el.classList.add('is-lit'); });
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--tx', (e.clientX - r.left).toFixed(0) + 'px');
      el.style.setProperty('--ty', (e.clientY - r.top).toFixed(0) + 'px');
    });
    el.addEventListener('pointerleave', function () { el.classList.remove('is-lit'); resumeTimer(); });
    el.addEventListener('click', function () { dismissToast(el); });
    startTimer();
    return el;
  }
  window.__wjToast = svToast;

  /* 复制按钮 → 回执（原复制逻辑不变，只在旁边补一张纸卡） */
  doc.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-copy]') : null;
    if (!btn) { return; }
    var text = btn.getAttribute('data-copy') || '';
    var isMail = /@/.test(text);
    window.setTimeout(function () {
      svToast({
        title: isMail ? '已复制到剪贴板' : '群号已复制',
        detail: text,
        icon: ICON_COPY,
        kicker: isMail ? 'MAIL · OUTBOX' : 'QQ GROUP'
      });
    }, 60);
  }, false);

  /* 相遇页表单提交 → 回执 */
  doc.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.classList || !form.classList.contains('contact__form')) { return; }
    var hp = form.querySelector('[name="website"]');
    if (hp && hp.value) { return; }
    svToast({
      title: '正在打开邮件客户端',
      detail: '检查内容后点发送即可；未弹出请直接发到 info@wujingcn.top',
      icon: ICON_MAIL,
      kicker: 'SIGNAL · OUTBOX',
      life: 5800
    });
  }, false);

  /* ============================================================
     2 · 机械数字滚轮（首页 .stat__num）
     ============================================================ */
  var statNums = Array.prototype.slice.call(doc.querySelectorAll('.stat__num'));
  statNums.forEach(function (el) { el.__svBase = el.textContent.trim(); });

  function buildRoller(el) {
    if (reduce) { return false; }
    if (el.__svDone) { return true; }
    var raw = el.getAttribute('data-count');
    if (raw === null) { raw = el.__svBase || el.textContent.trim(); }
    if (!/^\d+$/.test(String(raw))) { return false; }
    el.__svDone = true;
    var digits = String(raw).split('');
    el.classList.remove('sv-settled');
    el.classList.add('sv-roll');
    el.innerHTML = '';
    var cols = [], maxEnd = 0;
    digits.forEach(function (ch, idx) {
      var d = parseInt(ch, 10);
      var col = doc.createElement('span');
      col.className = 'sv-rn';
      var strip = doc.createElement('span');
      strip.className = 'sv-rn__strip';
      var seq = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
      for (var k = 0; k <= d; k += 1) { seq.push(k); }
      seq.forEach(function (v) {
        var i = doc.createElement('i');
        i.textContent = String(v);
        strip.appendChild(i);
      });
      var delay = idx * 85;
      var dur = 1480 + (digits.length - 1 - idx) * 150;
      strip.style.setProperty('--sv-d', delay + 'ms');
      strip.style.transitionDuration = dur + 'ms';
      col.appendChild(strip);
      el.appendChild(col);
      cols.push({ strip: strip, pos: 20 + d });
      if (delay + dur > maxEnd) { maxEnd = delay + dur; }
    });
    void el.offsetWidth;
    raf(function () {
      raf(function () {
        cols.forEach(function (c) { c.strip.style.setProperty('--sv-pos', String(c.pos)); });
      });
    });
    window.clearTimeout(el.__svSettleTimer);
    el.__svSettleTimer = window.setTimeout(function () { el.classList.add('sv-settled'); }, maxEnd + 30);
    return true;
  }
  window.__wjRoll = function (el) {
    if (reduce) { return false; }
    return buildRoller(el);
  };
  (function initRoller() {
    var stats = doc.querySelector('.stats');
    if (!stats || reduce) { return; }
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) { return; }
          statNums.forEach(function (el) {
            if (el.getAttribute('data-count') === null) { buildRoller(el); }
          });
          io.disconnect();
        });
      }, { threshold: 0.35 });
      io.observe(stats);
    }
  }());

  /* ============================================================
     3 · 共享展开 + 方向揭幕（作品详情弹窗）
     ============================================================ */
  var shareSrc = null, shareTimer = 0;
  doc.addEventListener('click', function (e) {
    if (reduce) { return; }
    var card = e.target && e.target.closest ? e.target.closest('#workGrid .work') : null;
    if (!card) { return; }
    var media = card.querySelector('.work__media') || card;
    var titleEl = card.querySelector('.work__title');
    shareSrc = { rect: media.getBoundingClientRect(), title: titleEl ? titleEl.textContent.trim() : '' };
    window.clearTimeout(shareTimer);
    shareTimer = window.setTimeout(runShareOpen, 0);
  }, true);

  function runShareOpen() {
    var modal = doc.getElementById('modal');
    if (!modal || modal.hidden) { return; }
    var cover = modal.querySelector('.modal__content > .modal__cover');
    if (!cover || !shareSrc || !shareSrc.rect || !shareSrc.rect.width || !cover.animate) { return; }
    var src = shareSrc.rect;
    var dst = cover.getBoundingClientRect();
    if (!dst.width) { return; }
    modal.classList.add('sv-share');
    var sx = src.width / dst.width;
    var sy = src.height / dst.height;
    var dx = src.left - dst.left;
    var dy = src.top - dst.top;
    cover.style.transformOrigin = '0 0';
    try {
      var anim = cover.animate([
        { transform: 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0) scale(' + sx.toFixed(4) + ',' + sy.toFixed(4) + ')', clipPath: 'inset(100% 0 0 0 round 22px)', opacity: 0.82 },
        { transform: 'translate3d(0,0,0) scale(1,1)', clipPath: 'inset(0% 0 0 0 round 0px)', opacity: 1 }
      ], { duration: 780, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' });
      anim.onfinish = function () { try { anim.cancel(); } catch (err) { /* ignore */ } cover.style.transformOrigin = ''; };
    } catch (err) { /* ignore */ }
  }

  function prepShareClose() {
    var modal = doc.getElementById('modal');
    if (!modal || modal.hidden || modal.classList.contains('is-closing')) { return; }
    modal.classList.add('sv-closing-share');
    var panel = modal.querySelector('.modal__panel');
    var h3 = modal.querySelector('.modal__content h3');
    var same = shareSrc && h3 && shareSrc.title && h3.textContent.trim() === shareSrc.title;
    if (panel && same && shareSrc.rect && shareSrc.rect.width && !reduce && panel.animate) {
      var pr = panel.getBoundingClientRect();
      var src = shareSrc.rect;
      var dx = (src.left + src.width / 2) - (pr.left + pr.width / 2);
      var dy = (src.top + src.height / 2) - (pr.top + pr.height / 2);
      var sc = Math.max(0.2, Math.min(1, src.width / Math.max(1, pr.width)));
      try {
        modal.__svCloseAnim = panel.animate([
          { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
          { transform: 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0) scale(' + sc.toFixed(4) + ')', opacity: 0.12 }
        ], { duration: 205, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' });
      } catch (err) { /* ignore */ }
    }
    window.setTimeout(function () {
      if (modal.__svCloseAnim) { try { modal.__svCloseAnim.cancel(); } catch (err) { /* ignore */ } modal.__svCloseAnim = null; }
      modal.classList.remove('sv-closing-share', 'sv-share');
      shareSrc = null;
    }, 330);
  }
  doc.addEventListener('click', function (e) {
    if (reduce) { return; }
    var modal = doc.getElementById('modal');
    if (!modal || modal.hidden) { return; }
    var closer = e.target && e.target.closest ? e.target.closest('[data-close]') : null;
    if (closer) { prepShareClose(); }
  }, true);
  doc.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' && e.key !== 'Esc') { return; }
    if (reduce) { return; }
    var modal = doc.getElementById('modal');
    if (!modal || modal.hidden) { return; }
    prepShareClose();
  }, true);
  window.addEventListener('popstate', function () {
    window.setTimeout(function () {
      var modal = doc.getElementById('modal');
      if (modal && modal.hidden) { modal.classList.remove('sv-share', 'sv-closing-share'); shareSrc = null; }
    }, 360);
  });

  /* ============================================================
     4 · 墨滴展开（作品页分类 / 用途）
     ============================================================ */
  (function initDrop() {
    var gt = doc.getElementById('groupTabs');
    var st = doc.getElementById('subTabs');
    if (!gt && !st) { return; }
    if (!reduce) {
      if (gt) { gt.classList.add('sv-drop'); }
      if (st) { st.classList.add('sv-drop'); }
    }
    function bind(container, sel) {
      if (!container) { return; }
      container.addEventListener('click', function (e) {
        if (reduce) { return; }
        var btn = e.target && e.target.closest ? e.target.closest(sel) : null;
        if (!btn || !container.contains(btn)) { return; }
        var x = e.clientX, y = e.clientY;
        if (!x && !y) {
          var r0 = btn.getBoundingClientRect();
          x = r0.left + r0.width / 2;
          y = r0.top + r0.height / 2;
        }
        raf(function () {
          raf(function () {
            var act = container.querySelector(sel + '.is-active');
            if (!act) { return; }
            var r = act.getBoundingClientRect();
            act.style.setProperty('--sv-x', clamp(x - r.left, 2, Math.max(2, r.width - 2)).toFixed(1) + 'px');
            act.style.setProperty('--sv-y', clamp(y - r.top, 2, Math.max(2, r.height - 2)).toFixed(1) + 'px');
            act.classList.remove('sv-ink-in');
            void act.offsetWidth;
            act.classList.add('sv-ink-in');
          });
        });
      }, true);
    }
    bind(gt, '.tab');
    bind(st, '.subtab');
    // 切大分类时二级胶囊会整体重排，新激活的胶囊要立刻补上墨滴类，否则会因透明底而看不见
    if (st) {
      var ensureSub = function () {
        var act = st.querySelector('.subtab.is-active');
        if (act && !act.classList.contains('sv-ink-in')) {
          if (!act.style.getPropertyValue('--sv-x')) {
            act.style.setProperty('--sv-x', '50%');
            act.style.setProperty('--sv-y', '50%');
          }
          act.classList.add('sv-ink-in');
        }
      };
      if ('MutationObserver' in window) {
        new MutationObserver(function () { raf(ensureSub); }).observe(st, { childList: true });
      }
    }
  }());

  /* ============================================================
     5 · 字面受压（大标题：最近的字扩宽变暖，邻字收窄）
     ============================================================ */
  (function initPress() {
    var SEL = '.display, .display-sm, .cta__title';
    var heads = Array.prototype.slice.call(doc.querySelectorAll(SEL));
    if (!heads.length || reduce) { return; }
    var INK = [22, 21, 15], ACC = [200, 69, 31];

    function wrap(el) {
      if (el.__svWrapped) { return; }
      el.__svWrapped = true;
      var walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
      var nodes = [];
      while (walker.nextNode()) { nodes.push(walker.currentNode); }
      nodes.forEach(function (node) {
        var text = node.nodeValue;
        if (!text || !text.trim()) { return; }
        var frag = doc.createDocumentFragment();
        Array.from(text).forEach(function (ch) {
          if (/\s/.test(ch)) { frag.appendChild(doc.createTextNode(ch)); return; }
          var s = doc.createElement('span');
          s.className = 'sv-ch';
          s.textContent = ch;
          frag.appendChild(s);
        });
        node.parentNode.replaceChild(frag, node);
      });
      el.__svChars = Array.prototype.slice.call(el.querySelectorAll('.sv-ch'));
    }
    heads.forEach(wrap);

    function reset(el) {
      if (!el.__svChars) { return; }
      el.classList.remove('sv-press-on');
      el.__svChars.forEach(function (c) { c.style.transform = ''; c.style.color = ''; });
    }
    function measure(el) {
      var chars = el.__svChars;
      chars.forEach(function (c) { c.style.transform = ''; c.style.color = ''; });
      var arr = chars.map(function (c) {
        var r = c.getBoundingClientRect();
        return { el: c, w: r.width, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      });
      arr.sort(function (a, b) { return a.cy - b.cy || a.cx - b.cx; });
      var line = -1, lastCy = -9999;
      arr.forEach(function (c) {
        if (c.cy - lastCy > 16) { line += 1; lastCy = c.cy; }
        c.line = line;
      });
      el.__svLayout = arr;
    }
    function onMove(e) {
      if (!fine) { return; }
      var el = e.currentTarget;
      if (!el.__svLayout) { measure(el); }
      var layout = el.__svLayout;
      if (!layout || !layout.length) { return; }
      var R = 112, ws = [], best = 0, bestI = 0;
      for (var i = 0; i < layout.length; i += 1) {
        var c = layout[i];
        var dx = e.clientX - c.cx, dy = e.clientY - c.cy;
        var d = Math.sqrt(dx * dx + dy * dy * 1.6);
        var w = Math.pow(clamp(1 - d / R, 0, 1), 1.45);
        ws.push(w);
        if (w > best) { best = w; bestI = i; }
      }
      if (best <= 0.01) {
        el.classList.remove('sv-press-on');
        layout.forEach(function (c) { c.el.style.transform = ''; c.el.style.color = ''; });
        return;
      }
      el.classList.add('sv-press-on');
      var scales = layout.map(function (c, i) {
        var dist = Math.abs(i - bestI);
        if (i === bestI) { return 1 + 0.34 * Math.max(best, 0.55); }
        if (dist <= 2) { return 1 - 0.085 * (1 - dist * 0.22) * best; }
        return 1 + 0.04 * ws[i];
      });
      var byLine = {};
      layout.forEach(function (c, i) { (byLine[c.line] = byLine[c.line] || []).push(i); });
      var dxs = new Array(layout.length);
      Object.keys(byLine).forEach(function (key) {
        var base = 0, des = 0;
        byLine[key].forEach(function (i) {
          var c = layout[i], s = scales[i];
          var bw = c.w, dw = bw * s;
          dxs[i] = (des + dw / 2) - (base + bw / 2);
          base += bw;
          des += dw;
        });
      });
      layout.forEach(function (c, i) {
        var s = scales[i];
        c.el.style.transform = 'translate3d(' + dxs[i].toFixed(2) + 'px,0,0) scaleX(' + s.toFixed(3) + ')';
        var w = ws[i];
        if (w > 0.03) {
          var mix = clamp(Math.pow(w, 1.4) * 1.05, 0, 0.95);
          c.el.style.color = 'rgb(' + Math.round(INK[0] + (ACC[0] - INK[0]) * mix) + ',' +
            Math.round(INK[1] + (ACC[1] - INK[1]) * mix) + ',' + Math.round(INK[2] + (ACC[2] - INK[2]) * mix) + ')';
        } else {
          c.el.style.color = '';
        }
      });
    }
    function onEnter(e) {
      if (!fine) { return; }
      measure(e.currentTarget);
    }
    function onLeave(e) {
      reset(e.currentTarget);
      e.currentTarget.__svLayout = null;
    }
    heads.forEach(function (el) {
      el.addEventListener('pointerenter', onEnter);
      el.addEventListener('pointermove', onMove, { passive: true });
      el.addEventListener('pointerleave', onLeave);
    });
  }());
}());