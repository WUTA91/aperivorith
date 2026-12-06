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
  var MAX = reduce ? 2200 : 3800;
  var MEDIA_TIMEOUT = reduce ? 2200 : 4000;
  var start = (window.performance && performance.now) ? performance.now() : Date.now();
  var loaded = document.readyState !== 'loading';
  var shown = 0;
  var target = 0;
  var finished = false;
  var raf = 0;
  var pageNodes = [];

  var mediaReady = false;
  var mediaTimedOut = false;
  var mediaTicker = 0;
  var mediaDeadline = 0;
  var videoEl = null;
  var audioEl = null;
  var videoOk = true;
  var audioOk = true;

  function nowMs() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }

  function two(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function copyFor(value) {
    if (value < 28) { return ['正在建立连接', 'ESTABLISHING LINK']; }
    if (value < 58) { return ['正在校准画面', 'CALIBRATING FRAME']; }
    if (value < 88) { return ['正在接入信号', 'ACQUIRING SIGNAL']; }
    if (mediaTimedOut) { return ['网络较慢，继续进入', 'CONTINUE WITH SLOW LINK']; }
    if (!mediaReady) { return ['正在缓冲影音', 'BUFFERING MEDIA']; }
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
    if (!timedOut) {
      if (videoEl) { try { videoEl.preload = 'metadata'; } catch (error) {} }
    }
  }

  function mediaEnough(el, needSeconds) {
    if (!el) { return true; }
    if (el.error) { return true; }
    if (el.readyState < 3) { return false; }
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

  function checkMedia() {
    if (!videoOk && videoEl && mediaEnough(videoEl, 3)) {
      videoOk = true;
      try { videoEl.preload = 'metadata'; } catch (error) {}
    }
    if (videoOk) { markMediaReady(false); }
  }

  function prepareMedia() {
    var video = document.getElementById('heroVideo');
    if (video && !isMobile && !reduce) {
      videoEl = video;
      try { video.pause(); } catch (error) {}
      try { video.currentTime = 0; } catch (error) {}
      try {
        video.preload = 'auto';
      } catch (error) {}
      video.addEventListener('play', function () {
        if (root.getAttribute('data-boot') === 'on') {
          try { video.pause(); video.currentTime = 0; } catch (error) {}
        }
      });
      videoOk = mediaEnough(videoEl, 3);
      if (videoOk) { try { videoEl.preload = 'metadata'; } catch (error) {} }
    }

    // 背景音乐不参与「能不能进入」的判定：首屏阶段完全不下载，
    // 进入网站后由 sound.js 在后台自行缓冲。避免 5.76 MB 音频拖住整站加载。
    audioOk = true;

    if (videoOk) {
      markMediaReady(false);
      return;
    }

    mediaTicker = window.setInterval(checkMedia, 300);
    mediaDeadline = window.setTimeout(function () {
      markMediaReady(true);
    }, MEDIA_TIMEOUT);
  }

  function resumeHero() {
    if (!videoEl) { return; }
    try {
      videoEl.preload = 'auto';
      var playback = videoEl.play();
      if (playback && playback.catch) { playback.catch(function () {}); }
    } catch (error) {}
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
    if (loaded && elapsed >= MIN && mediaReady) {
      target = 100;
    } else if (loaded) {
      target = 18 + Math.min(1, elapsed / MIN) * 72;
    } else {
      target = Math.min(86, 8 + Math.min(1, elapsed / 2600) * 78);
    }

    shown += (target - shown) * (target === 100 ? 0.18 : 0.12);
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
    }, 17000);
  }

  prepareMedia();
  if (document.readyState !== 'loading') { loaded = true; }
  document.addEventListener('DOMContentLoaded', function () { loaded = true; }, { once: true });
  raf = window.requestAnimationFrame(frame);
}());
