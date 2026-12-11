(function () {
  'use strict';

  var root = document.documentElement;
  if (root.getAttribute('data-boot') !== 'on') { return; }

  var boot = document.getElementById('wujingBoot');
  if (!boot) {
    root.setAttribute('data-boot', 'off');
    return;
  }

  window.__WJBOOT_STARTED = true;
  root.classList.add('boot-lock');

  var num = boot.querySelector('[data-boot-num]');
  var bar = boot.querySelector('[data-boot-bar]');
  var dot = boot.querySelector('[data-boot-dot]');
  var label = boot.querySelector('[data-boot-label]');
  var labelEn = boot.querySelector('[data-boot-label-en]');
  var status = boot.querySelector('[data-boot-status]');
  var track = boot.querySelector('[data-boot-track]');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isMobile = window.matchMedia('(max-width: 620px)').matches;
  var MIN = reduce ? 700 : 1500;
  // 文档与首屏图片的最长等待：超过就认为页面可用，避免单张图卡死整个 Boot
  // 手机端首屏是一张 CSS 背景图，弱网下要 10 秒上下，给足余量
  var MAX = reduce ? 3500 : (isMobile ? 12000 : 9000);
  // 视频缓冲的最长等待：showreel 有 13 MB，旧值 4 秒会在视频远未就绪时就放行
  var MEDIA_TIMEOUT = reduce ? 3500 : 9000;
  // 到点仍连首帧都没有时的宽限期：宁可多等一会儿，也别让 Boot 结束时画面是空的
  var GRACE = reduce ? 2000 : 6000;
  var start = (window.performance && performance.now) ? performance.now() : Date.now();
  var loaded = document.readyState !== 'loading';
  var pageComplete = document.readyState === 'complete';
  var shown = 0;
  var target = 0;
  var finished = false;
  var raf = 0;
  var pageNodes = [];

  var mediaReady = false;
  var mediaTimedOut = false;
  var mediaTicker = 0;
  var mediaDeadline = 0;
  var graceMode = false;
  var videoEl = null;
  var audioEl = null;
  var videoOk = true;
  var audioOk = true;

  // 首屏那张图：手机端是 .hero__mobile-poster 的 CSS 背景，
  // 桌面端是 <video poster>。两者都不会阻塞 window.load，
  // 所以必须手动预载，否则 Boot 会在画面还是空的时候就结束。
  var posterEl = null;
  var posterDone = false;
  var posterUrl = isMobile ? 'assets/hero-poster-mobile-2026-12.jpg' : 'assets/hero-poster-2026-12.jpg';

  function preparePoster() {
    if (!document.getElementById('hero')) { posterDone = true; return; }
    var img = new Image();
    posterEl = img;
    img.onload = function () { posterDone = true; };
    img.onerror = function () { posterDone = true; };
    img.src = posterUrl;
    // decode 比 onload 更接近「这帧真的能画出来」
    if (img.decode) {
      img.decode().then(function () { posterDone = true; }).catch(function () {});
    }
  }

  function posterRatio() {
    if (posterDone) { return 1; }
    if (!posterEl) { return 1; }
    return posterEl.complete ? 0.9 : 0.15;
  }

  function nowMs() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }

  function two(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function copyFor(value) {
    if (mediaTimedOut) { return ['网络较慢，继续进入', 'CONTINUE WITH SLOW LINK']; }
    if (!posterDone && loaded && value >= 30) { return ['正在载入首屏画面', 'LOADING KEY FRAME']; }
    if (loaded && !mediaReady && value >= 34) { return ['正在缓冲影音', 'BUFFERING MEDIA']; }
    if (value < 28) { return ['正在建立连接', 'ESTABLISHING LINK']; }
    if (value < 58) { return ['正在校准画面', 'CALIBRATING FRAME']; }
    if (value < 88) { return ['正在接入信号', 'ACQUIRING SIGNAL']; }
    return ['信号已锁定', 'SIGNAL LOCKED'];
  }

  function render(value) {
    var rounded = Math.max(0, Math.min(100, Math.round(value)));
    if (num) { num.textContent = two(rounded); }
    if (bar) { bar.style.transform = 'scaleX(' + (rounded / 100) + ')'; }
    if (dot) { dot.style.left = rounded + '%'; }
    if (track) { track.setAttribute('aria-valuenow', String(rounded)); }
    var copy = copyFor(rounded);
    if (label && label.textContent !== copy[0]) { label.textContent = copy[0]; }
    if (labelEn && labelEn.textContent !== copy[1]) { labelEn.textContent = copy[1]; }
    if (status && rounded >= 100) {
      status.textContent = mediaTimedOut ? 'READY / SLOW LINK' : 'READY / CN · UTC+8';
    }
  }

  function clearMediaTimers() {
    if (mediaTicker) { window.clearInterval(mediaTicker); mediaTicker = 0; }
    if (mediaDeadline) { window.clearTimeout(mediaDeadline); mediaDeadline = 0; }
  }

  function markMediaReady(timedOut) {
    if (mediaReady) { return; }
    mediaReady = true;
    mediaTimedOut = !!timedOut;
    clearMediaTimers();
    if (!timedOut && !graceMode) {
      if (videoEl) { try { videoEl.preload = 'metadata'; } catch (error) {} }
    }
  }

  function mediaEnough(el, needSeconds, allowPartial) {
    if (!el) { return true; }
    if (el.error) { return true; }
    if (el.readyState < (allowPartial ? 2 : 3)) { return false; }
    if (needSeconds <= 0) { return true; }
    try {
      var ranges = el.buffered;
      for (var i = 0; i < ranges.length; i += 1) {
        if (ranges.start(i) <= el.currentTime + 0.5 && ranges.end(i) >= el.currentTime + needSeconds) {
          return true;
        }
      }
    } catch (error) { /* buffered ranges unavailable */ }
    return el.readyState >= 4;
  }

  // 视频真实缓冲进度（0-1）：进度条按它推进，不再用固定时长假装加载
  function videoRatio() {
    if (!videoEl) { return 1; }
    if (videoEl.error) { return 1; }
    if (mediaReady) { return 1; }
    try {
      var need = 3.2;
      var have = 0;
      var ranges = videoEl.buffered;
      for (var i = 0; i < ranges.length; i += 1) {
        if (ranges.start(i) <= 0.4) { have = Math.max(have, ranges.end(i)); }
      }
      var ratio = have / need;
      if (videoEl.readyState >= 4) { ratio = Math.max(ratio, 0.95); }
      return Math.max(0, Math.min(1, ratio));
    } catch (error) {
      return videoEl.readyState >= 3 ? 1 : 0;
    }
  }

  function checkMedia() {
    // 宽限期只要求「有首帧 + 1.5 秒缓冲」，正常阶段要求可播 + 3 秒缓冲
    var need = graceMode ? 1.5 : 3;
    if (!videoOk && videoEl && mediaEnough(videoEl, need, graceMode)) {
      videoOk = true;
      if (!graceMode) { try { videoEl.preload = 'metadata'; } catch (error) {} }
    }
    if (videoOk) { markMediaReady(false); }
  }

  // 弱网判定（2G/3G 或开了省流）。命中时不上 12.7 MB 的 hero 视频，
  // 只保留海报，把带宽让给首屏文字与图片；视频文件本身不动。
  function isSlowNet() {
    try {
      var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if (!conn) { return false; }
      if (conn.saveData) { return true; }
      return /(^|\s)(slow-2g|2g|3g)($|\s)/.test(conn.effectiveType || '');
    } catch (error) {
      return false;
    }
  }

  function prepareMedia() {
    var video = document.getElementById('heroVideo');
    if (video && !isMobile && !isSlowNet()) {
      videoEl = video;
      try { video.pause(); } catch (error) {}
      try { video.currentTime = 0; } catch (error) {}
      try {
        video.preload = reduce ? 'metadata' : 'auto';
      } catch (error) {}
      video.addEventListener('play', function () {
        if (root.getAttribute('data-boot') === 'on') {
          try { video.pause(); video.currentTime = 0; } catch (error) {}
        }
      });
      // 系统「减少动态」的机器：影像不参与 Boot 判定，只取首帧，
      // 等 Boot 结束再起播。否则这类机器会永远停在静止海报上。
      videoOk = reduce ? true : mediaEnough(videoEl, 3);
      if (videoOk) { try { videoEl.preload = 'metadata'; } catch (error) {} }
    }

    // 背景音乐不参与「能不能进入」的判定：首屏完全不下载，
    // 之后也只在用户真的去点声音时才缓冲（见 sound.js 的 startBuffering）。
    audioOk = true;

    if (videoOk) {
      markMediaReady(false);
      return;
    }

    mediaTicker = window.setInterval(checkMedia, 250);
    mediaDeadline = window.setTimeout(function () {
      // 到点仍不可播：已经能播就直接放行，否则进入宽限期
      if (!videoEl || videoEl.error || videoEl.readyState >= 3) {
        markMediaReady(true);
        return;
      }
      graceMode = true;
      mediaDeadline = window.setTimeout(function () {
        markMediaReady(true);
      }, GRACE);
    }, MEDIA_TIMEOUT);
  }

  function resumeHero() {
    if (!videoEl) { return; }
    var started = false;
    function play() {
      if (started) { return; }
      started = true;
      try {
        var playback = videoEl.play();
        if (playback && playback.catch) { playback.catch(function () {}); }
      } catch (error) {}
    }
    try {
      videoEl.preload = 'auto';
      // 数据没到位就 play 会卡成一张定格画面；等 canplay 再播，期间由 poster 顶着
      if (videoEl.readyState >= 3) {
        play();
      } else {
        videoEl.addEventListener('canplay', play, { once: true });
        window.setTimeout(play, 2000);
      }
    } catch (error) {
      play();
    }
  }

  function unlockPage() {
    root.classList.remove('boot-lock');
    pageNodes.forEach(function (node) {
      try { node.inert = false; } catch (e) {}
    });
    if (document.body) { document.body.removeAttribute('aria-busy'); }
    // 深链弹窗会在 Boot 之前把背景设成 inert；Boot 解除自身锁后
    // 需要让页面重新判断一次当前弹窗状态，避免背景被错误解锁或锁死。
    try { document.dispatchEvent(new Event('wujing:bootend')); } catch (e) {}
    resumeHero();
  }

  function finish() {
    if (finished) { return; }
    if (!mediaReady) {
      mediaReady = true;
      mediaTimedOut = true;
      clearMediaTimers();
    }
    finished = true;
    if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
    shown = 100;
    render(100);
    boot.classList.add('is-done');
    if (label) { label.textContent = mediaTimedOut ? '网络较慢，继续进入' : '信号已锁定'; }
    if (labelEn) { labelEn.textContent = mediaTimedOut ? 'CONTINUE WITH SLOW LINK' : 'SIGNAL LOCKED'; }
    if (status) { status.textContent = mediaTimedOut ? 'READY / SLOW LINK' : 'READY / CN · UTC+8'; }

    try { sessionStorage.setItem('wujing-boot-seen', '1'); } catch (e) {}

    window.setTimeout(function () {
      boot.classList.add('is-leaving');
      root.setAttribute('data-boot', 'leaving');
      boot.style.pointerEvents = 'none';
      unlockPage();

      window.setTimeout(function () {
        boot.hidden = true;
        root.setAttribute('data-boot', 'off');
      }, reduce ? 260 : 980);
    }, reduce ? 140 : 380);
  }

  function frame(tick) {
    if (finished) { return; }
    var elapsed = tick - start;
    if (elapsed >= MAX) { loaded = true; }

    // 文档、字体、首屏图、视频各占一部分真实权重，进度条只推进到它们真正就绪的位置
    // 超过 MAX 就不再等文档（个别慢图不能拖死整个 Boot）
    var softDone = pageComplete || elapsed >= MAX;
    var docRatio = softDone ? 1 : (loaded ? 0.72 : 0.4);
    var fontRatio = softDone ? 1 : ((document.fonts && document.fonts.status === 'loaded') ? 1 : 0.35);
    var overall;
    if (isMobile) {
      // 手机端不加载视频，首屏画面完全由那张背景图决定，权重最大
      overall = docRatio * 0.34 + fontRatio * 0.16 + posterRatio() * 0.5;
    } else {
      var resRatio = docRatio * 0.82 + fontRatio * 0.18;
      overall = resRatio * 0.34 + posterRatio() * 0.12 + videoRatio() * 0.54;
    }

    // 首屏图没到位就不算完成，除非已经用满 MAX
    var posterOk = posterDone || elapsed >= MAX;
    if (loaded && elapsed >= MIN && mediaReady && posterOk) {
      target = 100;
    } else {
      target = Math.max(6, Math.min(94, overall * 100));
    }

    shown += (target - shown) * (target === 100 ? 0.16 : 0.1);
    if (target === 100 && shown > 99.1) { shown = 100; }
    render(shown);

    if (shown >= 100) {
      finish();
      return;
    }
    raf = window.requestAnimationFrame(frame);
  }

  if (document.body) {
    document.body.setAttribute('aria-busy', 'true');
    pageNodes = Array.prototype.slice.call(document.body.children).filter(function (node) {
      return node !== boot && node.tagName !== 'SCRIPT' && node.tagName !== 'NOSCRIPT';
    });
    pageNodes.forEach(function (node) {
      try { node.inert = true; } catch (e) {}
    });
    window.setTimeout(function () {
      if (!finished) { finish(); }
    }, isMobile ? 20000 : 17000);
  }

  preparePoster();
  prepareMedia();
  if (document.readyState !== 'loading') { loaded = true; }
  document.addEventListener('DOMContentLoaded', function () { loaded = true; }, { once: true });
  if (!pageComplete) {
    window.addEventListener('load', function () { pageComplete = true; }, { once: true });
  }
  raf = window.requestAnimationFrame(frame);
}());
