(function () {
  'use strict';

  // Reveal-on-scroll only applies when JS is alive; otherwise content stays visible.
  document.documentElement.classList.add('js');

  // v67：返回上一页时恢复离开前的滚动位置；新开页面仍从顶部开始。
  // 恢复动作放在脚本末尾（作品网格、成员卡都渲染完之后），否则页面高度不够会被浏览器截断到 0。
  if ('scrollRestoration' in history) { history.scrollRestoration = 'manual'; }
  var rootEl = document.documentElement;
  var scrollKey = 'wujing-scroll:' + window.location.pathname + window.location.search;
  var navEntry = null;
  try { navEntry = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null; } catch (error) { navEntry = null; }
  var isBackForward = !!(navEntry && navEntry.type === 'back_forward');
  var savedScroll = 0;
  if (isBackForward) {
    try { savedScroll = Math.max(0, Number(sessionStorage.getItem(scrollKey)) || 0); } catch (error) { savedScroll = 0; }
  }
  var previousBehavior = rootEl.style.scrollBehavior;
  rootEl.style.scrollBehavior = 'auto';
  window.scrollTo(0, isBackForward ? savedScroll : 0);
  rootEl.style.scrollBehavior = previousBehavior;

  var scrollSaveTimer = 0;
  var saveScroll = function () {
    scrollSaveTimer = 0;
    try { sessionStorage.setItem(scrollKey, String(Math.round(window.scrollY || 0))); } catch (error) { /* ignore */ }
  };
  window.addEventListener('scroll', function () {
    if (scrollSaveTimer) { return; }
    scrollSaveTimer = window.setTimeout(saveScroll, 160);
  }, { passive: true });
  window.addEventListener('pagehide', function () {
    if (scrollSaveTimer) { window.clearTimeout(scrollSaveTimer); scrollSaveTimer = 0; }
    try { sessionStorage.setItem(scrollKey, String(Math.round(window.scrollY || 0))); } catch (error) { /* ignore */ }
  });

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var raf = window.requestAnimationFrame || function (fn) { return window.setTimeout(fn, 16); };

  // 联系邮箱与 QQ 群：深链打开详情弹窗（works.html?p=...）时脚本加载阶段就会用到，
  // 必须放在第一个使用点之前，不能留在后面的运动/联系区块里。
  var MAIL_TO = 'info@wujingcn.top';
  var QQ_GROUP = '1040398337';

  /* ============================================================
     HERO VIDEO — 分层兜底，任一层失败都不会再停在死海报上
     1) 正常自动播放
     2) 被自动播放策略拦下 → 亮出播放按钮，等一次点击
     3) 迟迟拿不到首帧（校园网/代理不认 Range）→ 整段下载成 blob 再播
     ============================================================ */

  var heroVideo = document.getElementById('heroVideo');
  var heroDiag = null;
  if (heroVideo) {
    var heroQuery = window.matchMedia('(max-width: 620px)');
    var heroOnScreen = true;
    var heroManual = false;
    var heroPlayBtn = document.getElementById('heroPlay');
    var heroStage = document.getElementById('hero');
    var heroSrcCache = '';
    var heroBlobTried = false;
    var heroRetried = false;
    var heroLastError = 'none';

    // 慢网（2G / 3G / 省流）：不自动加载 12.7 MB 的首屏视频，只留海报；
    // 想看的访客可点「播放首屏影像」手动起播。判定与 loader.js 的 isSlowNet 保持一致。
    var heroSlowNet = function () {
      try {
        var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (!conn) { return false; }
        if (conn.saveData) { return true; }
        return /(^|\s)(slow-2g|2g|3g)($|\s)/.test(conn.effectiveType || '');
      } catch (error) { return false; }
    };
    var heroForced = false;

    var heroSourceUrl = function () {
      if (heroSrcCache) { return heroSrcCache; }
      var source = heroVideo.querySelector('source');
      heroSrcCache = (source && source.src) || heroVideo.currentSrc || heroVideo.src || '';
      return heroSrcCache;
    };

    var setHeroManual = function (on) {
      heroManual = !!on;
      if (heroPlayBtn) { heroPlayBtn.hidden = !heroManual; }
      if (heroStage) { heroStage.classList.toggle('is-manual', heroManual); }
    };

    var startHeroVideo = function (force) {
      if (heroQuery.matches) { return; }
      // 慢网不自动起播：亮出播放按钮，让访客自己决定要不要花流量看完整段视频
      if (!force && !heroForced && heroSlowNet()) { setHeroManual(true); return; }
      heroVideo.preload = 'auto';
      var playback = heroVideo.play();
      if (playback && playback.catch) {
        playback.catch(function (error) {
          heroLastError = (error && error.name) || 'unknown';
          // 被策略拦下：转手动，绝不静默吞掉
          if (error && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) {
            setHeroManual(true);
          }
        });
      }
    };

    // 标签页切走时别让 12.7 MB 的循环视频继续解码，回到前台再接着放
    var heroPausedByTab = false;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (!heroVideo.paused && !heroManual) {
          heroPausedByTab = true;
          heroVideo.pause();
        }
      } else if (heroPausedByTab) {
        heroPausedByTab = false;
        if (!heroManual) { startHeroVideo(); }
      }
    });

    // 部分校园网关/代理不返回 Range 分段，Chromium 会卡在首帧一直不播；
    // 这种情况整段 GET 下载成 blob 再播，等同「新标签页打开也能放」的成功路径。
    var heroBlobFallback = function () {
      if (heroBlobTried || !window.fetch || !window.URL || !URL.createObjectURL) { return false; }
      heroBlobTried = true;
      var url = heroSourceUrl();
      if (!url) { return false; }
      fetch(url, { credentials: 'same-origin' }).then(function (response) {
        if (!response.ok) { throw new Error('HTTP ' + response.status); }
        return response.blob();
      }).then(function (blob) {
        heroVideo.src = URL.createObjectURL(blob);
        heroVideo.load();
        var playback = heroVideo.play();
        if (playback && playback.catch) {
          playback.catch(function (error) {
            heroLastError = (error && error.name) || 'unknown';
            setHeroManual(true);
          });
        }
      }).catch(function (error) {
        heroLastError = 'blob:' + ((error && error.name) || 'fail');
        setHeroManual(true);
      });
      return true;
    };

    var heroWatch = window.setInterval(function () {
      if (heroQuery.matches || !heroOnScreen) { return; }
      // 慢网且访客没点播放：不重试、不拉 blob，静候海报
      if (!heroForced && heroSlowNet()) { return; }
      if (heroVideo.readyState >= 1) { window.clearInterval(heroWatch); return; }
      var waited = Date.now() - heroStartAt;
      if (!heroRetried && waited > 5000) {
        heroRetried = true;
        try { heroVideo.load(); } catch (error) {}
        startHeroVideo();
        return;
      }
      if (!heroBlobTried && waited > 8500) { heroBlobFallback(); }
    }, 1000);
    var heroStartAt = Date.now();

    var syncHeroVideo = function () {
      if (heroQuery.matches) {
        heroVideo.pause();
        heroVideo.preload = 'none';
        setHeroManual(false);
        return;
      }
      if (!heroOnScreen) { heroVideo.pause(); return; }
      if (heroManual) { return; }
      startHeroVideo();
    };

    if (heroPlayBtn) {
      heroPlayBtn.addEventListener('click', function () {
        heroForced = true;
        setHeroManual(false);
        startHeroVideo(true);
        if (heroVideo.readyState < 1) { heroBlobFallback(); }
      });
    }

    heroVideo.addEventListener('playing', function () { setHeroManual(false); });
    heroVideo.addEventListener('error', function () {
      if (!heroQuery.matches) { setHeroManual(true); }
    });

    heroDiag = function () {
      var videoError = heroVideo.error;
      var bufferedEnd = 0;
      try {
        if (heroVideo.buffered && heroVideo.buffered.length) {
          bufferedEnd = heroVideo.buffered.end(heroVideo.buffered.length - 1);
        }
      } catch (error) {}
      return {
        reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        paused: heroVideo.paused,
        readyState: heroVideo.readyState,
        networkState: heroVideo.networkState,
        preload: heroVideo.preload,
        duration: Number(heroVideo.duration || 0).toFixed(2),
        currentTime: Number(heroVideo.currentTime || 0).toFixed(2),
        bufferedEnd: Number(bufferedEnd).toFixed(2),
        width: heroVideo.videoWidth,
        muted: heroVideo.muted,
        blobMode: heroBlobTried,
        lastError: heroLastError,
        mediaError: videoError ? (videoError.code + ':' + (videoError.message || '')) : 'none',
        source: (heroSourceUrl() || '').split('/').slice(-1)[0]
      };
    };

    syncHeroVideo();
    if (heroQuery.addEventListener) { heroQuery.addEventListener('change', syncHeroVideo); }

    if (heroStage && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          heroOnScreen = entry.isIntersecting;
          syncHeroVideo();
        });
      }, { rootMargin: '200px 0px' }).observe(heroStage);
    }
  }

  /* ============================================================
     HERO DIAG — 在地址后加 ?diag 打开：把这台机器的真实播放状态摊在
     白底面板上，方便在别人的电脑上一眼看出卡在哪一层
     ============================================================ */

  if (heroDiag && /[?&]diag(=|&|$)/.test(window.location.search)) {
    var diagPanel = document.createElement('pre');
    diagPanel.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;margin:0;padding:12px 14px;background:#fff;color:#111;font:12px/1.6 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;max-width:min(92vw,560px);box-shadow:0 8px 24px rgba(0,0,0,.28)';
    document.body.appendChild(diagPanel);
    var diagUA = navigator.userAgent;
    var diagPolicy = 'n/a';
    try {
      if (navigator.getAutoplayPolicy) { diagPolicy = navigator.getAutoplayPolicy('mediaelement'); }
    } catch (error) {}
    var paintDiag = function () {
      var state = heroDiag();
      var lines = [];
      lines.push('UA: ' + diagUA);
      lines.push('vp: ' + window.innerWidth + '×' + window.innerHeight + ' / dpr ' + (window.devicePixelRatio || 1));
      lines.push('autoplayPolicy: ' + diagPolicy + ' | blobSupported: ' + (typeof fetch === 'function'));
      for (var key in state) {
        if (Object.prototype.hasOwnProperty.call(state, key)) { lines.push(key + '=' + state[key]); }
      }
      diagPanel.textContent = lines.join('\n');
    };
    paintDiag();
    window.setInterval(paintDiag, 500);
    window.__wjHeroDebug = { blob: heroBlobFallback, diag: heroDiag };
  }

  /* ============================================================
     NAV PILL — 胶囊钉在当前页，只在换页时滑到目标项
     ============================================================ */

  var leaving = false;
  var navEl = document.querySelector('.nav') || document.querySelector('.hero__nav');
  var navPill = null;
  var navPillLinks = [];
  var navPillTarget = null;
  var navActiveLink = null;

  function pageFileName(href) {
    var clean = String(href || '').split('#')[0].split('?')[0];
    var cut = clean.lastIndexOf('/');
    return cut >= 0 ? clean.slice(cut + 1) : clean;
  }

  function navLinkForHref(href) {
    var file = pageFileName(href);
    if (!file) { return null; }
    for (var i = 0; i < navPillLinks.length; i++) {
      if (pageFileName(navPillLinks[i].getAttribute('href')) === file) { return navPillLinks[i]; }
    }
    return null;
  }

  function placePill(link) {
    if (!navPill || !navEl || !link) { return; }
    var wasIdle = navPill.classList.contains('is-idle');
    navPillTarget = link;
    navPill.classList.remove('is-idle');
    if (wasIdle) { navPill.style.transition = 'none'; }
    var compact = window.matchMedia('(max-width: 620px)').matches;
    var padX = compact ? 7 : 12;
    var padY = compact ? 0 : 1;
    var navRect = navEl.getBoundingClientRect();
    var rect = link.getBoundingClientRect();
    if (!rect.width) { return; }
    navPill.style.width = (rect.width + padX * 2).toFixed(2) + 'px';
    navPill.style.height = (rect.height + padY * 2).toFixed(2) + 'px';
    navPill.style.transform = 'translate3d(' + (rect.left - navRect.left - padX).toFixed(2) + 'px,' +
      (rect.top - navRect.top - padY).toFixed(2) + 'px,0)';
    if (wasIdle) {
      void navPill.offsetWidth;
      navPill.style.transition = '';
    }
  }

  if (navEl) {
    navPillLinks = Array.prototype.slice.call(navEl.querySelectorAll('a[href]'));
    navActiveLink = navEl.querySelector('.is-active');

    navPill = document.createElement('span');
    navPill.className = 'nav__pill is-ready' + (navActiveLink ? '' : ' is-idle');
    navPill.style.transition = 'none';
    navPill.setAttribute('aria-hidden', 'true');
    if (navActiveLink) { placePill(navActiveLink); }
    navEl.appendChild(navPill);
    window.requestAnimationFrame(function () {
      if (navPill) { navPill.style.transition = ''; }
    });

    if (navActiveLink) {
      navActiveLink.addEventListener('pointerenter', function () {
        if (!leaving) { navEl.classList.add('is-hovering'); }
      });
      navActiveLink.addEventListener('pointerleave', function () {
        navEl.classList.remove('is-hovering');
      });
    }

    var realignPill = function () { if (navPillTarget) { placePill(navPillTarget); } };
    if (document.fonts && document.fonts.ready) { document.fonts.ready.then(realignPill); }
    window.addEventListener('resize', realignPill);
  }

  /* ============================================================
     PAGE TRANSITION
     ============================================================ */

  var wipe = document.createElement('div');
  wipe.className = 'page-wipe';
  document.body.appendChild(wipe);

  document.addEventListener('click', function (event) {
    if (leaving || event.defaultPrevented) { return; }
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) { return; }
    var link = event.target.closest ? event.target.closest('a[href]') : null;
    if (!link || link.target || link.hasAttribute('download')) { return; }
    var href = link.getAttribute('href');
    if (!href || href.charAt(0) === '#' || /^(https?:|mailto:|tel:|javascript:)/i.test(href)) { return; }
    if (!/\.html(?:[?#]|$)/.test(href)) { return; }
    try {
      var destination = new URL(href, window.location.href);
      var currentPath = window.location.pathname.replace(/\/index\.html$/, '/');
      var targetPath = destination.pathname.replace(/\/index\.html$/, '/');
      if (targetPath === currentPath) {
        if (!destination.search && !destination.hash) { event.preventDefault(); }
        return;
      }
    } catch (error) { /* malformed link: let the browser handle it */ }
    if (reduceMotion) { return; }
    event.preventDefault();
    leaving = true;
    document.body.classList.add('is-leaving');

    var target = navLinkForHref(href);
    var delay = 300;
    if (target && navEl) {
      navEl.classList.remove('is-hovering');
      placePill(target);
      delay = 340;
    }
    window.setTimeout(function () { window.location.href = href; }, delay);
  });

  /* ============================================================
     HOME TOPBAR + THEME COLOUR
     ============================================================ */

  var heroBar = document.querySelector('.hero__topbar');
  var heroSection = document.getElementById('hero');
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  if (heroBar && heroSection) {
    var wasStuck = null;
    var syncHeroBar = function () {
      var stuck = window.scrollY > heroSection.offsetHeight - 76;
      if (stuck === wasStuck) { return; }
      wasStuck = stuck;
      heroBar.classList.toggle('is-stuck', stuck);
      if (themeMeta) { themeMeta.setAttribute('content', stuck ? '#f7f5f2' : '#14130e'); }
    };
    syncHeroBar();
    window.addEventListener('scroll', syncHeroBar, { passive: true });
    window.addEventListener('resize', syncHeroBar);
  }

  /* ============================================================
     HERO SLOGAN TILT
     ============================================================ */

  var hero = document.getElementById('hero');
  var slogan = document.getElementById('sloganTilt');
  var heroSloganWrap = document.querySelector('.hero__slogan-wrap');

  function neutral() { return 'perspective(1600px) translate3d(0, 0, 45px) rotateY(0deg) rotateX(0deg)'; }
  if (slogan && !reduceMotion) { slogan.style.transform = neutral(); }

  if (hero && slogan && finePointer && !reduceMotion) {
    var tiltRaf = 0, nextX = 0, nextY = 0;
    hero.addEventListener('pointerenter', function () { slogan.style.transition = 'transform 0s'; });
    hero.addEventListener('pointermove', function (event) {
      nextX = event.clientX; nextY = event.clientY;
      if (tiltRaf) { return; }
      tiltRaf = raf(function () {
        tiltRaf = 0;
        var rect = hero.getBoundingClientRect();
        var x = nextX - rect.left, y = nextY - rect.top;
        var px = clamp(((x - rect.width / 2) / rect.width) * 100, -35, 35);
        var py = clamp(((y - rect.height / 2) / rect.height) * 100, -35, 35);
        slogan.style.transform = 'perspective(1600px) translate3d(0, 0, 45px) rotateY(' +
          (px * 0.7).toFixed(3) + 'deg) rotateX(' + (-py * 0.7).toFixed(3) + 'deg)';
      });
    });
    hero.addEventListener('pointerleave', function () {
      if (tiltRaf) { cancelAnimationFrame(tiltRaf); tiltRaf = 0; }
      slogan.style.transition = 'transform .5s ease';
      slogan.style.transform = neutral();
    });
  }

  /* ============================================================
     FEATURE TILT — 精选项目图片跟着指针轻微倾斜
     ============================================================ */

  var tiltCards = Array.prototype.slice.call(document.querySelectorAll('.feature'));
  if (finePointer && !reduceMotion && tiltCards.length) {
    tiltCards.forEach(function (card) {
      var media = card.querySelector('.feature__media');
      if (!media) { return; }
      var tiltFrame = 0, tx = 0, ty = 0;
      card.addEventListener('pointermove', function (event) {
        var rect = card.getBoundingClientRect();
        tx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
        ty = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
        if (tiltFrame) { return; }
        tiltFrame = raf(function () {
          tiltFrame = 0;
          media.style.transform = 'perspective(1200px) rotateX(' + (-ty * 2.4).toFixed(2) +
            'deg) rotateY(' + (tx * 2.4).toFixed(2) + 'deg)';
        });
      });
      card.addEventListener('pointerleave', function () {
        if (tiltFrame) { cancelAnimationFrame(tiltFrame); tiltFrame = 0; }
        media.style.transform = '';
      });
    });
  }

  /* ============================================================
     MAGNET — 弹力磁吸（夏夏动效库 29-button-magnet 的 DOM 版）
     指针进入按钮外缘 MAG_RADIUS 以内时，按钮朝指针轻轻偏过去，
     离开后衰减回位。只写 translate 属性，不碰元素自身的 transform。
     ============================================================ */

  var magnetEls = Array.prototype.slice.call(document.querySelectorAll('[data-magnet]'));
  if (finePointer && !reduceMotion && magnetEls.length) {
    var MAG_RADIUS = 84;
    var MAG_PULL = 0.34;
    var MAG_MAX = 10;
    var magState = magnetEls.map(function (el) { return { el: el, x: 0, y: 0, tx: 0, ty: 0 }; });
    var magFrame = 0, magX = -1e4, magY = -1e4, magActive = false;

    var magTick = function () {
      magFrame = 0;
      var busy = false, i, s, r, cx, cy, dx, dy, ox, oy, d, f;
      // 先读完所有矩形，再统一写样式，避免读写交错
      for (i = 0; i < magState.length; i++) {
        s = magState[i];
        r = magActive ? s.el.getBoundingClientRect() : null;
        if (r && r.width > 0) {
          cx = r.left + r.width / 2; cy = r.top + r.height / 2;
          dx = magX - cx; dy = magY - cy;
          ox = Math.max(0, Math.abs(dx) - r.width / 2);
          oy = Math.max(0, Math.abs(dy) - r.height / 2);
          d = Math.sqrt(ox * ox + oy * oy);
          f = d >= MAG_RADIUS ? 0 : (1 - d / MAG_RADIUS);
          f = f * f * (3 - 2 * f);
          s.tx = clamp(dx * MAG_PULL, -MAG_MAX, MAG_MAX) * f;
          s.ty = clamp(dy * MAG_PULL, -MAG_MAX, MAG_MAX) * f;
        } else {
          s.tx = 0; s.ty = 0;
        }
      }
      for (i = 0; i < magState.length; i++) {
        s = magState[i];
        s.x += (s.tx - s.x) * 0.22;
        s.y += (s.ty - s.y) * 0.22;
        if (Math.abs(s.tx - s.x) < 0.08 && Math.abs(s.ty - s.y) < 0.08) { s.x = s.tx; s.y = s.ty; }
        if (s.x !== 0 || s.y !== 0 || s.tx !== 0 || s.ty !== 0) {
          s.el.style.translate = s.x.toFixed(2) + 'px ' + s.y.toFixed(2) + 'px';
          busy = true;
        } else if (s.el.style.translate) {
          s.el.style.translate = '';
        }
      }
      if (busy) { magFrame = raf(magTick); }
    };
    var magKick = function () { if (!magFrame) { magFrame = raf(magTick); } };

    window.addEventListener('pointermove', function (event) {
      if (event.pointerType === 'touch') { return; }
      magX = event.clientX; magY = event.clientY;
      magActive = true;
      magKick();
    }, { passive: true });
    var magRest = function () { magActive = false; magKick(); };
    window.addEventListener('pointerleave', magRest);
    window.addEventListener('blur', magRest);
    window.addEventListener('scroll', function () { if (magActive) { magKick(); } }, { passive: true });
    document.addEventListener('visibilitychange', function () { if (document.hidden) { magRest(); } });
  }

  /* ============================================================
     FOOTER GLOW — 页脚黑框的指针触点高光（浮光小样）
     指针在页脚里移动时，把相对页脚左上角的坐标写进 --gx / --gy，
     由 .sitefoot::before 的 radial-gradient 铺一层琥珀高光；
     离开、失焦或切后台就熄掉。滚动时用最后一次指针坐标重算。
     ============================================================ */

  var footGlow = document.querySelector('.sitefoot');
  if (footGlow && finePointer && !reduceMotion) {
    var fgFrame = 0, fgX = 0, fgY = 0, fgOn = false;
    var fgPaint = function () {
      fgFrame = 0;
      var r = footGlow.getBoundingClientRect();
      footGlow.style.setProperty('--gx', (fgX - r.left).toFixed(0) + 'px');
      footGlow.style.setProperty('--gy', (fgY - r.top).toFixed(0) + 'px');
    };
    var fgKick = function () { if (!fgFrame) { fgFrame = raf(fgPaint); } };

    footGlow.addEventListener('pointermove', function (event) {
      if (event.pointerType === 'touch') { return; }
      fgX = event.clientX; fgY = event.clientY;
      if (!fgOn) { fgOn = true; footGlow.classList.add('is-lit'); }
      fgKick();
    }, { passive: true });

    var fgOff = function () { fgOn = false; footGlow.classList.remove('is-lit'); };
    footGlow.addEventListener('pointerleave', fgOff);
    window.addEventListener('blur', fgOff);
    window.addEventListener('scroll', function () { if (fgOn) { fgKick(); } }, { passive: true });
    document.addEventListener('visibilitychange', function () { if (document.hidden) { fgOff(); } });
  }


  /* ============================================================
     REVEALS
     ============================================================ */

  var revealEls = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));
  if ('IntersectionObserver' in window && !reduceMotion) {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.06 });
    revealEls.forEach(function (el) { revealObserver.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* ============================================================
     CAPABILITY PREVIEW
     ============================================================ */

  var capRows = Array.prototype.slice.call(document.querySelectorAll('.cap-row'));
  var capPreviewNum = document.querySelector('[data-cap-preview-num]');
  var capPreviewEn = document.querySelector('[data-cap-preview-en]');
  var capPreviewDesc = document.querySelector('[data-cap-preview-desc]');

  function showCapability(row) {
    if (!row) { return; }
    capRows.forEach(function (item) {
      item.classList.toggle('is-active', item === row);
    });
    if (capPreviewNum) {
      var num = row.querySelector('.cap-row__num');
      capPreviewNum.textContent = num ? num.textContent.trim() : '';
    }
    if (capPreviewEn) {
      var en = row.querySelector('.cap-row__en');
      capPreviewEn.textContent = en ? en.textContent.trim() : '';
    }
    if (capPreviewDesc) {
      var desc = row.querySelector('.cap-row__desc');
      capPreviewDesc.textContent = desc ? desc.textContent.trim() : '';
    }
  }

  capRows.forEach(function (row) {
    row.addEventListener('pointerenter', function () { showCapability(row); });
    row.addEventListener('focusin', function () { showCapability(row); });
  });
  if (capRows.length) {
    showCapability(capRows[0]);
    document.documentElement.classList.add('caps-ready');
  }

  /* ============================================================
     PARALLAX + PROCESS + COUNTERS on scroll
     ============================================================ */

  var parallaxEls = Array.prototype.slice.call(document.querySelectorAll('[data-parallax]'));
  var steps = Array.prototype.slice.call(document.querySelectorAll('[data-step]'));
  var railFill = document.querySelector('.process__rail-fill');
  var stepsBox = document.querySelector('.process__steps');
  var processIndex = document.querySelector('[data-process-index]');
  var scrollQueued = false;

  function onScrollFrame() {
    scrollQueued = false;
    var vh = window.innerHeight;

    if (hero && !reduceMotion) {
      var heroRect = hero.getBoundingClientRect();
      var heroProgress = clamp(-heroRect.top / Math.max(1, heroRect.height), 0, 1);
      if (heroSloganWrap) {
        heroSloganWrap.style.setProperty('--hero-lift', Math.round(-heroProgress * 42) + 'px');
      }
    }

    if (!reduceMotion && parallaxEls.length) {
      parallaxEls.forEach(function (el) {
        var rect = el.getBoundingClientRect();
        if (rect.bottom < -240 || rect.top > vh + 240) { return; }
        var speed = parseFloat(el.getAttribute('data-parallax')) || 0.06;
        var center = rect.top + rect.height / 2 - vh / 2;
        var py = clamp(-center * speed, -20, 20);
        el.style.setProperty('--py', py.toFixed(1) + 'px');
      });
    }

    if (steps.length) {
      var mid = vh * 0.55;
      var stepsRect = stepsBox ? stepsBox.getBoundingClientRect() : null;
      var currentStep = -1;
      steps.forEach(function (step, i) {
        if (step.getBoundingClientRect().top <= mid) { currentStep = i; }
      });
      // 刚进入这一段时，先点亮第一步
      if (currentStep < 0 && stepsRect && stepsRect.top < vh * 0.8 && stepsRect.bottom > vh * 0.2) {
        currentStep = 0;
      }
      steps.forEach(function (step, i) {
        step.classList.toggle('is-active', i === currentStep);
      });
      if (processIndex) {
        processIndex.textContent = currentStep < 0 ? '01' : ('0' + (currentStep + 1)).slice(-2);
      }
      if (railFill && stepsRect) {
        var progress = (mid - stepsRect.top) / Math.max(1, stepsRect.height);
        railFill.style.height = (clamp(progress, 0, 1) * 100).toFixed(1) + '%';
      }
    }
  }

  function queueScrollFrame() {
    if (scrollQueued) { return; }
    scrollQueued = true;
    raf(onScrollFrame);
  }

  window.addEventListener('scroll', queueScrollFrame, { passive: true });
  window.addEventListener('resize', queueScrollFrame);
  onScrollFrame();

  var counters = Array.prototype.slice.call(document.querySelectorAll('[data-count]'));
  function runCounter(el) {
    if (window.__wjRoll && window.__wjRoll(el)) { return; }
    var target = parseInt(el.getAttribute('data-count'), 10) || 0;
    if (reduceMotion) { el.textContent = String(target); return; }
    var started = 0;
    var duration = 1500;
    function tick(now) {
      if (!started) { started = now; }
      var p = clamp((now - started) / duration, 0, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(target * eased));
      if (p < 1) { raf(tick); }
    }
    raf(tick);
  }
  if (counters.length) {
    if ('IntersectionObserver' in window) {
      var countObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            runCounter(entry.target);
            countObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.4 });
      counters.forEach(function (el) { countObserver.observe(el); });
    } else {
      counters.forEach(runCounter);
    }
  }

  /* ============================================================
     LEGAL TOC — 目录随滚动加深（仅桌面端竖排目录）
     ============================================================ */

  var legalToc = document.querySelector('.legal__toc');
  if (legalToc) {
    var tocLinks = Array.prototype.slice.call(legalToc.querySelectorAll('a[href^="#"]'));
    var tocTargets = tocLinks.map(function (a) {
      return document.getElementById(a.getAttribute('href').slice(1));
    });
    var tocFrame = null;
    var tocDesktop = window.matchMedia('(min-width: 1081px)');

    function clearToc() {
      tocLinks.forEach(function (a) {
        a.classList.remove('is-current');
        a.removeAttribute('aria-current');
      });
    }

    function syncToc() {
      tocFrame = null;
      // 横向目录（平板与手机）不做跟随高亮
      if (!tocDesktop.matches) { clearToc(); return; }
      var line = window.innerHeight * 0.42;
      var active = -1;
      for (var i = 0; i < tocTargets.length; i++) {
        var target = tocTargets[i];
        if (!target) { continue; }
        if (target.getBoundingClientRect().top - line <= 0) { active = i; }
      }
      var atBottom = window.innerHeight + window.pageYOffset >= document.documentElement.scrollHeight - 4;
      if (atBottom) { active = tocTargets.length - 1; }
      tocLinks.forEach(function (a, i) {
        var on = (i === active);
        a.classList.toggle('is-current', on);
        if (on) { a.setAttribute('aria-current', 'true'); } else { a.removeAttribute('aria-current'); }
      });
    }

    function queueToc() {
      if (tocFrame) { return; }
      tocFrame = raf(syncToc);
    }

    window.addEventListener('scroll', queueToc, { passive: true });
    window.addEventListener('resize', queueToc);
    if (tocDesktop.addEventListener) { tocDesktop.addEventListener('change', queueToc); }
    syncToc();
  }

  /* ============================================================
     DATA — 项目数据集中在这里，增删改只动这一段
     ============================================================ */

  var GROUPS = [
    { id: 'all', label: '全部' },
    { id: 'web', label: '网页' },
    { id: 'app', label: '软件' },
    { id: 'content', label: '内容与素材' }
  ];

  var PROJECTS = [
    {
      title: '弈码 YIMA',
      group: 'web', sub: '背词工具', form: '网站', by: '青山依旧',
      date: '2026-12-12', hot: 96, year: '2026',
      image: 'assets/covers/cover-yima.webp',
      imageSet: 'assets/covers/cover-yima-600.webp 600w, assets/covers/cover-yima.webp 1200w', placeholder: false,
      en: 'YIMA ENGLISH / VOCABULARY TRAINER',
      desc: '把背单词做成一整套可切换的练习：五档词库、中英互译，选择、拼写、卡片记忆与强化练习都在同一页里完成，也能直接搜任意单词查释义。',
      notes: ['小学 849 词到高考 3867 词，五档词库按阶段切换，不用自己整理词表。', '选择、拼写、卡片记忆与强化互译共用一份进度，学到哪儿一眼看得到。', '不限词库：输入中文查英文、输入英文查释义，词库外的单词联网补上。'],
      link: 'https://yima-words.netlify.app',
      linkLabel: '打开 弈码 YIMA ↗',
      search: '弈码 yima 英语 单词 背单词 词汇 六级 四级 高考 中考 小学 拼写 卡片 互译'
    },
    {
      title: '音频工作台',
      group: 'app', sub: '音频处理', form: '桌面软件',
      date: '2026-12-28', hot: 95, year: '2026',
      image: 'assets/covers/cover-audio.webp',
      imageSet: 'assets/covers/cover-audio-600.webp 600w, assets/covers/cover-audio.webp 1200w', placeholder: false,
      en: 'AUDIO WORKBENCH / DESKTOP APP',
      desc: '在本地把一段音频整理妥当：格式、标签、响度各归其位。核心处理全部在本机完成，默认不联网，转换前后可对照试听。同一网盘文件夹内另附移动端 1.0 压缩包（AudioWorkbench-Mobile-1.0.zip）。',
      notes: ['本地优先：核心转换不把文件上传到服务器。', '一条处理链里完成格式、标签与响度，减少来回切工具。', '转换前后可对照试听，结果保留在自己的机器上。'],
      link: '',
      download: {
        href: 'https://pan.baidu.com/s/1UjRS9IexmET2HN-vKZCzUA',
        meta: '167.9 MB · v1.1.0 · Windows 安装包 · 另附移动端 1.0'
      },
      search: '音频工作台 audio workbench electron 格式 转换 响度 标签 安装包 下载 百度网盘'
    },
    {
      title: '共鸣电台',
      group: 'web', sub: '音乐播放器', form: '网站',
      date: '2026-09-18', hot: 91, year: '2026',
      image: 'assets/covers/cover-radio.webp', placeholder: false,
      en: 'RADIO RESONANCE / WEB AUDIO PLAYER',
      desc: '为团队而做的独立播放器。五首原创曲目由浏览器实时合成，不需要下载音频；支持歌单、搜索、队列、本地导入与系统媒体控制。',
      notes: ['五首曲目由浏览器实时合成，播放器不依赖音频文件分发。', '歌单、搜索、队列与本地导入放在同一个界面里。', '播放器本身也是作品的一部分，视觉与听觉一起设计。'],
      link: 'https://music.wujingcn.top',
      linkLabel: '打开 共鸣电台 ↗',
      linkMore: [{ href: 'https://music.163.com/#/artist?id=127220629', label: '网易云音乐 ↗' }],
      search: '共鸣电台 radio resonance web audio 音乐 播放器 频谱 网易云 music.wujingcn.top'
    },
    {
      title: 'Airplane 专注',
      group: 'web', sub: '专注工具', form: '网站',
      date: '2026-08-12', hot: 82, year: '2026',
      image: 'assets/covers/cover-airplane-color.webp',
      imageSet: 'assets/covers/cover-airplane-color-600.webp 600w, assets/covers/cover-airplane-color.webp 1200w', placeholder: false,
      en: 'AIRPLANE FOCUS / WEB APP',
      desc: '打开地图，选一座机场，把一次专注飞成一段航线。专注计时、飞行记录与机场维基放在同一套视觉里。',
      notes: ['从机场选择开始，而不是从倒计时开始，让专注有具体的起点。', '计时、飞行记录与机场维基共用一张地图和一套视觉。', '每次专注都会留下可回看的航线，而不是一个结束的闹钟。'],
      link: 'https://airfocus.wujingcn.top',
      linkLabel: '打开 Airplane 专注 ↗',
      search: 'airplane focus 专注 地图 网页 番茄钟 机场'
    },
    {
      title: '共鸣工坊',
      group: 'web', sub: '音色合成', form: '网站',
      date: '2026-09-26', hot: 73, year: '2026',
      image: 'assets/covers/cover-forge.webp',
      imageSet: 'assets/covers/cover-forge-600.webp 600w, assets/covers/cover-forge.webp 1200w', placeholder: false,
      en: 'RADIO FORGE / TIMBRE COMPILER',
      desc: '把一首曲子拆成三十四层，再决定它该是什么声音。调好后可直接导入电台，或导出成 WAV、工程文件与 JS 源码。',
      notes: ['把音色拆成 34 层参数，逐层调整而不是套预设。', '调好的音色可以直接带回共鸣电台继续使用。', '支持导出 WAV、工程文件与 JS 源码，保留二次编辑的余地。'],
      link: 'https://mustudio.wujingcn.top',
      linkLabel: '打开 共鸣工坊 ↗',
      search: '共鸣工坊 radio forge 音色 合成 编译 wav 工程文件 mustudio.wujingcn.top'
    },
    {
      title: 'IP 探针',
      group: 'app', sub: '网络监测', form: '移动应用',
      date: '2026-10-22', hot: 70, year: '2026',
      image: 'assets/covers/cover-ip-mask-v2.webp',
      imageSet: 'assets/covers/cover-ip-mask-v2-600.webp 600w, assets/covers/cover-ip-mask-v2.webp 1200w', placeholder: false,
      en: 'IP SCOPE / ANDROID APP',
      desc: '看清自己从哪儿联网，并记下每一次变化。纯网络层出口 IP 监测，v1.1.0 支持 10 / 30 / 60 秒三档自动监测。',
      notes: ['只读取网络层出口 IP，不依赖定位权限。', '10 / 30 / 60 秒三档监测频率，按需要选择。', '把每次变化记下来，方便回看网络出口是否稳定。'],
      link: '',
      download: {
        href: 'https://pan.baidu.com/s/1NvHf-48xJx3pwxJcKAU79g',
        meta: 'Android · v1.1.0 · APK'
      },
      search: 'ip 探针 ip scope android 监测 网络 出口 apk 安装包 下载 百度网盘'
    },
    {
      title: 'L-Mini Tools',
      group: 'web', sub: '工具导航', form: '网站', by: '。',
      date: '2026-08-20', hot: 64, year: '2026',
      image: 'assets/covers/cover-ltool.webp',
      imageSet: 'assets/covers/cover-ltool-600.webp 600w, assets/covers/cover-ltool.webp 1200w', placeholder: false,
      en: 'L-MINI TOOLS / WEB TOOLBOX',
      desc: '把常用工具收进一页。深色模式、移动端适配与一键复制开箱即用，页面内容由团队持续维护。',
      notes: ['把高频小工具收进同一页，减少收藏夹里的来回跳转。', '深色模式、移动端适配与一键复制是基础能力。', '页面内容持续维护，新工具按实际使用频率加入。'],
      link: 'https://ltool.pages.dev',
      linkLabel: '打开 L-Mini Tools ↗',
      search: 'l-mini tools 工具 导航 深色 复制 ltool.pages.dev'
    },
    {
      title: '音乐制作知识库',
      group: 'content', sub: '知识库', form: '内容',
      date: '2026-11-12', hot: 61, year: '2026',
      image: 'assets/covers/cover-knowledge.webp',
      imageSet: 'assets/covers/cover-knowledge-600.webp 600w, assets/covers/cover-knowledge.webp 1200w', placeholder: false,
      en: 'MUSIC PRODUCTION KNOWLEDGE BASE',
      desc: '一套面向独立音乐人的完整制作手册：从创作全流程、调式和声、编曲配器，到录音混音、发行版权，共 17 个可检索分册。',
      notes: ['按制作流程组织，而不是按术语堆目录。', '17 个分册覆盖创作、编曲、录音、混音、发行与版权。', '分册可检索，方便在具体问题里快速定位。'],
      link: '',
      download: {
        href: 'https://pan.baidu.com/s/1JyT7NjAHSttep8fwoVg8Wg',
        meta: '17 分册 · 阅读版'
      },
      search: '音乐制作知识库 编曲 混音 歌词 文档 手册 下载 百度网盘 分册'
    },
    {
      title: '频谱分解台',
      group: 'web', sub: '音频分析', form: '网站',
      date: '2026-10-15', hot: 58, year: '2026',
      image: 'assets/covers/cover-spectrum.webp',
      imageSet: 'assets/covers/cover-spectrum-600.webp 600w, assets/covers/cover-spectrum.webp 1200w', placeholder: false,
      en: 'FREQUENCY DECOMPOSITION / WEB TOOL',
      desc: '把声音摊开——频谱、鼓点与节拍，都在本机显形。零依赖、零网络请求，分析结果可导出 JSON 供后续使用。',
      notes: ['频谱、鼓点与节拍在同一页里对照，不来回切工具。', '零依赖、零网络请求，分析在本机完成。', '结果可导出 JSON，方便继续做可视化或二次处理。'],
      link: 'https://pdfj.wujingcn.top',
      linkLabel: '打开 频谱分解台 ↗',
      search: '频谱分解台 frequency decomposition 音频 鼓点 节拍 pdfj.wujingcn.top'
    },
    {
      title: '明信片',
      group: 'web', sub: '图片工具', form: '网站',
      date: '2026-07-08', hot: 46, year: '2026',
      image: 'assets/covers/cover-postcard.webp',
      imageSet: 'assets/covers/cover-postcard-600.webp 600w, assets/covers/cover-postcard.webp 1200w', placeholder: false,
      en: 'POSTCARD / WEB PAGE',
      desc: '选一张照片，写几句话，寄给自己。5 套纸张主题，Canvas 导出 1200×800 的正反面图片。',
      notes: ['5 套纸张主题，先看纸，再决定照片和字。', '正反面一起导出 1200×800 图片，不需要另开设计软件。', '从选图到导出都在浏览器里完成。'],
      link: 'https://card.wujingcn.top',
      linkLabel: '打开 明信片 ↗',
      search: '明信片 postcard 图片 导出 canvas 纸张 card.wujingcn.top'
    }
  ];

  /* ============================================================
     WORKS
     ============================================================ */

  var gridEl = document.getElementById('workGrid');
  var groupTabs = document.getElementById('groupTabs');
  var subTabs = document.getElementById('subTabs');
  var sortButtons = Array.prototype.slice.call(document.querySelectorAll('.sort button'));
  var searchInput = document.getElementById('searchInput');
  var searchBtn = document.getElementById('searchBtn');
  var countEl = document.getElementById('workCount');
  var emptyEl = document.getElementById('workEmpty');
  var modal = document.getElementById('modal');
  var modalContent = document.getElementById('modalContent');
  var cardsByIndex = [];
  var moreEl = null;
  var lastFocused = null;
  var modalHistory = false;
  var modalCloseTimer = null;
  var currentProjectIndex = -1;
  var pageChrome = [document.querySelector('.topbar'), document.querySelector('.skip'), document.querySelector('main'), document.querySelector('.sitefoot')]
    .filter(Boolean);

  var state = { group: 'all', sub: 'all', query: '', sort: 'curated' };

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function groupLabel(id) {
    for (var i = 0; i < GROUPS.length; i++) { if (GROUPS[i].id === id) { return GROUPS[i].label; } }
    return '';
  }

  var GROUP_TITLES = { all: '全部项目', web: '网页项目', app: '软件项目', content: '内容与素材' };
  var SUB_ORDER = ['音乐播放器', '音色合成', '音频分析', '音频处理', '专注工具', '工具导航', '图片工具', '网络监测', '知识库'];

  function subsOf(group) {
    if (group === 'all') { return []; }
    var seen = [];
    PROJECTS.forEach(function (p) {
      if (p.group === group && seen.indexOf(p.sub) === -1) { seen.push(p.sub); }
    });
    seen.sort(function (a, b) {
      var ia = SUB_ORDER.indexOf(a), ib = SUB_ORDER.indexOf(b);
      if (ia < 0) { ia = 99; }
      if (ib < 0) { ib = 99; }
      return ia - ib;
    });
    return seen;
  }

  function renderGroupTabs() {
    if (!groupTabs) { return; }
    groupTabs.innerHTML = GROUPS.map(function (g) {
      var count = g.id === 'all' ? PROJECTS.length : PROJECTS.filter(function (p) { return p.group === g.id; }).length;
      return '<button class="tab' + (state.group === g.id ? ' is-active' : '') + '" type="button" data-group="' + g.id +
        '" aria-pressed="' + (state.group === g.id) + '">' + g.label + '<span class="tab__count">' + pad2(count) + '</span></button>';
    }).join('');
  }

  function renderSubTabs() {
    if (!subTabs) { return; }
    var subs = subsOf(state.group);
    if (!subs.length) {
      subTabs.hidden = true;
      subTabs.innerHTML = '';
      return;
    }
    subTabs.hidden = false;
    subTabs.innerHTML = ['全部'].concat(subs).map(function (sub) {
      var value = sub === '全部' ? 'all' : sub;
      var active = state.sub === value;
      return '<button class="subtab' + (active ? ' is-active' : '') + '" type="button" data-sub="' + escapeHtml(value) +
        '" aria-pressed="' + active + '">' + escapeHtml(sub) + '</button>';
    }).join('');
  }

  function plateMarkup(project) {
    var en = String(project.en || '').split(' / ')[0];
    return '<div class="work__plate">' +
      '<span class="work__plate-k">WUJING / ' + project.year + '</span>' +
      '<span class="work__plate-t">' + escapeHtml(en) + '</span>' +
      '<span class="work__plate-b">' + escapeHtml(project.form) + ' · ARCHIVE</span>' +
      '</div>';
  }

  function cardMarkup(project, index) {
    var media = project.placeholder
      ? plateMarkup(project)
      : '<img src="' + escapeHtml(project.image) + '"' +
        (project.imageSet ? ' srcset="' + escapeHtml(project.imageSet) + '" sizes="(max-width: 620px) 92vw, (max-width: 1080px) 46vw, 30vw"' : '') +
        ' width="1200" height="675" loading="lazy" decoding="async" alt="' +
        escapeHtml(project.title) + ' 项目封面">';
    return '<article class="work' + (project.placeholder ? ' work--placeholder' : '') + '"' +
      ' data-index="' + index + '"' +
      ' tabindex="0" role="button" aria-label="查看 ' + escapeHtml(project.title) + ' 详情">' +
      '<div class="work__media">' + media + '</div>' +
      '<div class="work__body">' +
        '<span class="work__num">' + pad2(index + 1) + '</span>' +
        '<h3 class="work__title">' + escapeHtml(project.title) + '</h3>' +
        '<span class="work__arrow" aria-hidden="true">↗</span>' +
        '<span class="work__meta">' + escapeHtml(project.form) + ' · ' + escapeHtml(project.sub) +
          (project.by ? ' · ' + escapeHtml(project.by) : '') + '</span>' +
      '</div>' +
      '</article>';
  }

  function renderProjects() {
    if (!gridEl) { return; }
    gridEl.innerHTML = PROJECTS.map(cardMarkup).join('') +
      '<aside class="works__more" hidden aria-label="更多项目与合作">' +
        '<span class="mono">MORE / 未归档</span>' +
        '<p>不是所有东西都适合放进索引。<br>过程记录、未公开项目，或者下一件想做的事，都可以直接问。</p>' +
        '<a class="link-arrow" href="contact.html">写信问一句 <span aria-hidden="true">→</span></a>' +
      '</aside>';
    moreEl = gridEl.querySelector('.works__more');
    cardsByIndex = Array.prototype.slice.call(gridEl.querySelectorAll('.work'));
    gridEl.setAttribute('aria-busy', 'false');
  }

  function matches(project) {
    if (state.group !== 'all' && project.group !== state.group) { return false; }
    if (state.sub !== 'all' && project.sub !== state.sub) { return false; }
    var q = state.query.trim().toLowerCase();
    if (!q) { return true; }
    var haystack = [project.title, project.en, project.form, project.sub, project.meta, project.by, project.desc, project.search]
      .filter(Boolean).join(' ').toLowerCase();
    return haystack.indexOf(q) !== -1;
  }

  function visibleProjects() {
    var list = PROJECTS.filter(matches);
    if (state.sort === 'hot') {
      list.sort(function (a, b) { return b.hot - a.hot; });
    } else if (state.sort === 'recent') {
      list.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    }
    return list;
  }

  function apply() {
    if (!gridEl) { return; }
    var list = visibleProjects();
    cardsByIndex.forEach(function (card) { card.hidden = true; card.classList.remove('is-entering'); });
    list.forEach(function (project, i) {
      var card = cardsByIndex[PROJECTS.indexOf(project)];
      if (!card) { return; }
      card.hidden = false;
      gridEl.appendChild(card);
      var num = card.querySelector('.work__num');
      if (num) { num.textContent = pad2(i + 1); }
      card.style.setProperty('--i', i);
    });
    // re-trigger the entrance animation
    void gridEl.offsetWidth;
    list.forEach(function (project) {
      var card = cardsByIndex[PROJECTS.indexOf(project)];
      if (card && !reduceMotion) { card.classList.add('is-entering'); }
    });
    if (countEl) {
      var listLabel = state.group === 'all' ? '共 ' : String(GROUP_TITLES[state.group] || '').replace(/项目$/, '') + ' · ';
      countEl.textContent = listLabel + (list.length ? pad2(list.length) : '0') + ' 个项目';
    }
    if (emptyEl) { emptyEl.hidden = list.length !== 0; }
    if (moreEl) {
      moreEl.hidden = !(state.group === 'all' && !state.query.trim() && list.length === PROJECTS.length);
      gridEl.appendChild(moreEl);
    }
  }

  function findProject(title) {
    var want = String(title || '').trim();
    for (var i = 0; i < PROJECTS.length; i++) {
      if (PROJECTS[i].title === want) { return PROJECTS[i]; }
    }
    return null;
  }

  function syncUrl(project) {
    if (!window.history || !window.history.replaceState) { return; }
    try {
      var url = new URL(window.location.href);
      if (project) {
        url.searchParams.set('p', project.title);
      } else if (url.searchParams.has('p')) {
        url.searchParams.delete('p');
      } else {
        return;
      }
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (err) { /* ignore */ }
  }

  function setBackgroundInert(on) {
    var targets = pageChrome.filter(Boolean);
    var soundDock = document.querySelector('.sound-dock');
    if (soundDock && targets.indexOf(soundDock) === -1) { targets.push(soundDock); }
    targets.forEach(function (el) {
      if (on) {
        el.setAttribute('inert', '');
        el.setAttribute('aria-hidden', 'true');
      } else {
        el.removeAttribute('inert');
        el.removeAttribute('aria-hidden');
      }
    });
  }

  document.addEventListener('wujing:bootend', function () {
    if (!modal || modal.hidden) { return; }
    setBackgroundInert(true);
    var panel = modal.querySelector('.modal__panel');
    if (panel) { panel.focus({ preventScroll: true }); }
  });

  function detailNavMarkup(index) {
    var prev = index > 0
      ? '<button class="modal__nav-btn" type="button" data-modal-step="-1">← 上一个</button>'
      : '<button class="modal__nav-btn" type="button" data-modal-step="-1" disabled>← 上一个</button>';
    var next = index < PROJECTS.length - 1
      ? '<button class="modal__nav-btn" type="button" data-modal-step="1">下一个 →</button>'
      : '<button class="modal__nav-btn" type="button" data-modal-step="1" disabled>下一个 →</button>';
    return '<div class="modal__nav">' + prev +
      '<span class="modal__nav-index mono">' + pad2(index + 1) + ' / ' + pad2(PROJECTS.length) + '</span>' +
      next + '</div>';
  }

  function openDetail(project, fromHistory, replaceHistory) {
    if (!modal || !modalContent || !project) { return; }
    if (modalCloseTimer) { window.clearTimeout(modalCloseTimer); modalCloseTimer = null; }
    var alreadyOpen = !modal.hidden;
    if (!alreadyOpen) { lastFocused = document.activeElement; }
    modal.classList.remove('is-closing');
    var index = PROJECTS.indexOf(project);
    currentProjectIndex = index;
    var cover = project.placeholder
      ? '<div class="modal__cover modal__cover--plate">' + plateMarkup(project) + '</div>'
      : '<div class="modal__cover"><img src="' + escapeHtml(project.image) + '" width="1200" height="675" alt="' +
        escapeHtml(project.title) + ' 预览"></div>';
    var link = project.link
      ? '<a class="modal__link" href="' + escapeHtml(project.link) + '" target="_blank" rel="noopener noreferrer">' +
        escapeHtml(project.linkLabel || project.link) + '</a>'
      : (project.download
          ? '<span class="modal__none">站内获取 ↓</span>'
          : '<span class="modal__none">暂未公开</span>');
    // 一个项目可能有多个入口（自有站点 + 外部平台），后续的用斜线接在同一格
    if (project.linkMore && project.linkMore.length) {
      link += project.linkMore.map(function (extra) {
        return '<span class="modal__sep" aria-hidden="true">/</span>' +
          '<a class="modal__link" href="' + escapeHtml(extra.href) + '" target="_blank" rel="noopener noreferrer">' +
          escapeHtml(extra.label || extra.href) + '</a>';
      }).join('');
    }
    var notes = '';
    if (project.notes && project.notes.length) {
      notes = '<div class="modal__notes">' +
        '<p class="modal__notes-title mono">项目笔记 / NOTES</p><ul>' +
        project.notes.map(function (note) {
          return '<li>' + escapeHtml(note) + '</li>';
        }).join('') +
        '</ul></div>';
    }
    var dlBlock = '';
    if (project.download) {
      var dlMeta = project.download.meta ? escapeHtml(project.download.meta) : '';
      var dlMail = 'mailto:' + MAIL_TO + '?subject=' + encodeURIComponent('申请获取：' + project.title);
      dlBlock = '<div class="modal__dl">' +
        '<div class="modal__dl-main">' +
          '<p class="modal__dl-title mono">获取 / GET' + (dlMeta ? ' · ' + dlMeta : '') + '</p>' +
          '<div class="modal__dl-row"><span class="modal__dl-k mono">网盘链接</span>' +
            '<span class="modal__dl-field"><span class="modal__dl-url">' + escapeHtml(project.download.href) + '</span>' +
              '<a class="modal__dl-go" href="' + escapeHtml(project.download.href) + '" target="_blank" rel="noopener noreferrer nofollow" aria-label="打开网盘链接"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.6 2.8 L10.8 8 L5.6 13.2"></path></svg></a>' +
            '</span>' +
          '</div>' +
          '<div class="modal__dl-row"><span class="modal__dl-k mono">提取码</span>' +
            '<span class="modal__dl-field modal__dl-field--hint">请见下方说明</span>' +
          '</div>' +
          '<p class="modal__dl-tip">入群后 <b>@Q群管家</b> 发送「密码」，自动回复网盘提取码。</p>' +
          '<div class="modal__dl-actions">' +
            '<button class="modal__dl-copy" type="button" data-copy="' + QQ_GROUP + '">群号 ' + QQ_GROUP + '</button>' +
            '<a class="modal__dl-mail" href="' + dlMail + '">拿不到？写信申请</a>' +
          '</div>' +
        '</div>' +
        '<figure class="modal__dl-qr">' +
          '<img src="assets/qr/qq-group-v2.webp" width="285" height="285" alt="無境 QQ 官方群二维码" loading="lazy" decoding="async">' +
          '<figcaption class="mono">QQ 群 / SCAN</figcaption>' +
        '</figure>' +
      '</div>';
    }
    modalContent.innerHTML =
      cover +
      '<p class="modal__kicker">' + escapeHtml(groupLabel(project.group)) + ' / ' + escapeHtml(project.sub) +
        ' · ' + ((project.link || project.download) ? '公开入口' : '内部档案') + '</p>' +
      '<h3>' + escapeHtml(project.title) + '</h3>' +
      '<p class="modal__en mono">' + escapeHtml(project.en) + ' / ' + project.year + '</p>' +
      '<p class="modal__desc">' + escapeHtml(project.desc) + '</p>' +
      notes +
      dlBlock +
      '<dl class="modal__facts">' +
        '<div><dt>形态</dt><dd>' + escapeHtml(project.form) + '</dd></div>' +
        '<div><dt>用途</dt><dd>' + escapeHtml(project.sub) + '</dd></div>' +
        '<div><dt>年份</dt><dd>' + project.year + '</dd></div>' +
        (project.by ? '<div><dt>制作</dt><dd>' + escapeHtml(project.by) + '</dd></div>' : '') +
        '<div><dt>入口</dt><dd>' + link + '</dd></div>' +
      '</dl>' +
      detailNavMarkup(index);
    modal.hidden = false;
    document.body.classList.add('modal-open');
    document.body.style.overflow = 'hidden';
    var panel = modal.querySelector('.modal__panel');
    if (panel) {
      panel.setAttribute('aria-label', '项目详情：' + project.title);
      panel.focus({ preventScroll: true });
      panel.scrollTop = 0;
    }
    setBackgroundInert(true);

    if (fromHistory) {
      modalHistory = false;
      return;
    }

    var pushed = false;
    try {
      var next = new URL(window.location.href);
      if (next.searchParams.get('p') !== project.title) {
        next.searchParams.set('p', project.title);
        if (alreadyOpen || replaceHistory) {
          window.history.replaceState({ modal: project.title }, '', next.pathname + next.search + next.hash);
        } else {
          window.history.pushState({ modal: project.title }, '', next.pathname + next.search + next.hash);
          modalHistory = true;
          pushed = true;
        }
      }
    } catch (err) {
      if (!alreadyOpen) { modalHistory = false; }
    }
    if (!alreadyOpen && !pushed) {
      modalHistory = false;
      syncUrl(project);
    }
  }

  function closeDetail(fromHistory) {
    if (!modal || modal.hidden || modal.classList.contains('is-closing')) { return; }
    var goBack = !fromHistory && modalHistory;
    var closeDelay = reduceMotion ? 20 : 220;
    modal.classList.add('is-closing');
    if (modalCloseTimer) { window.clearTimeout(modalCloseTimer); }
    modalCloseTimer = window.setTimeout(function () {
      modalCloseTimer = null;
      setBackgroundInert(false);
      modal.classList.remove('is-closing');
      modal.hidden = true;
      if (modalContent) { modalContent.innerHTML = ''; }
      document.body.classList.remove('modal-open');
      document.body.style.overflow = '';
      if (lastFocused && typeof lastFocused.focus === 'function') { lastFocused.focus({ preventScroll: true }); }
      lastFocused = null;
      modalHistory = false;
      if (goBack) {
        var stillHasParam = false;
        try { stillHasParam = new URLSearchParams(window.location.search).has('p'); } catch (err) { stillHasParam = true; }
        if (stillHasParam) {
          try { window.history.back(); } catch (err) { syncUrl(null); }
        } else {
          syncUrl(null);
        }
      } else if (!fromHistory) {
        syncUrl(null);
      }
    }, closeDelay);
  }

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' && event.key !== 'Esc') { return; }
    if (!modal || modal.hidden || modal.classList.contains('is-closing')) { return; }
    event.preventDefault();
    closeDetail();
  });

  function projectFromCard(card) {
    if (!card) { return null; }
    var index = Number(card.getAttribute('data-index'));
    return isNaN(index) ? null : (PROJECTS[index] || null);
  }

  if (gridEl) {
    renderGroupTabs();
    renderSubTabs();
    renderProjects();
    apply();

    if (groupTabs) {
      groupTabs.addEventListener('click', function (event) {
        var button = event.target.closest('.tab');
        if (!button) { return; }
        // 分组签每次筛选都会重排 DOM，键盘用户会丢掉焦点，这里重挂回去
        var keepFocus = document.activeElement === button;
        state.group = button.getAttribute('data-group');
        state.sub = 'all';
        renderGroupTabs();
        renderSubTabs();
        apply();
        if (keepFocus) {
          var fresh = groupTabs.querySelector('.tab[data-group="' + state.group + '"]');
          if (fresh && fresh.focus) { fresh.focus({ preventScroll: true }); }
        }
      });
    }

    if (subTabs) {
      subTabs.addEventListener('click', function (event) {
        var button = event.target.closest('.subtab');
        if (!button) { return; }
        var keepFocus = document.activeElement === button;
        state.sub = button.getAttribute('data-sub');
        renderSubTabs();
        apply();
        if (keepFocus) {
          var fresh = subTabs.querySelector('.subtab[data-sub="' + state.sub + '"]');
          if (fresh && fresh.focus) { fresh.focus({ preventScroll: true }); }
        }
      });
    }

    sortButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        state.sort = button.getAttribute('data-sort');
        sortButtons.forEach(function (item) {
          var active = item === button;
          item.classList.toggle('is-active', active);
          item.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        apply();
      });
    });

    var searchClear = document.getElementById('searchClear');
    var syncClearBtn = function () {
      if (searchClear) { searchClear.hidden = !searchInput.value; }
    };

    if (searchInput) {
      var searchTimer = 0;
      syncClearBtn();
      searchInput.addEventListener('input', function () {
        window.clearTimeout(searchTimer);
        var value = searchInput.value;
        searchTimer = window.setTimeout(function () { state.query = value; apply(); }, 140);
      });
      searchInput.addEventListener('input', syncClearBtn);
      if (searchClear) {
        searchClear.addEventListener('click', function () {
          window.clearTimeout(searchTimer);
          searchInput.value = '';
          state.query = '';
          apply();
          syncClearBtn();
          searchInput.focus();
        });
      }
      searchInput.addEventListener('keydown', function (event) {
        if (event.isComposing || event.keyCode === 229) { return; }
        if (event.key === 'Escape') {
          window.clearTimeout(searchTimer);
          searchInput.value = '';
          state.query = '';
          apply();
          syncClearBtn();
        } else if (event.key === 'Enter') {
          window.clearTimeout(searchTimer);
          state.query = searchInput.value;
          apply();
        }
      });
      document.addEventListener('keydown', function (event) {
        if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) { return; }
        if (modal && !modal.hidden) { return; }
        var active = document.activeElement;
        if (active && (/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) || active.isContentEditable)) { return; }
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      });
    }

    if (searchBtn) {
      searchBtn.addEventListener('click', function () {
        if (!searchInput) { return; }
        state.query = searchInput.value;
        searchInput.focus();
        apply();
      });
    }

    gridEl.addEventListener('click', function (event) {
      var card = event.target.closest('.work');
      if (!card) { return; }
      openDetail(projectFromCard(card));
    });

    gridEl.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') { return; }
      var card = event.target.closest('.work');
      if (!card) { return; }
      event.preventDefault();
      openDetail(projectFromCard(card));
    });

    var query = '';
    try { query = new URLSearchParams(window.location.search).get('p') || ''; } catch (err) { query = ''; }
    var deepLinked = query ? findProject(query) : null;
    if (deepLinked) { openDetail(deepLinked, true); }
  }

  function stepDetail(direction) {
    if (!modal || modal.hidden || currentProjectIndex < 0) { return; }
    var nextIndex = currentProjectIndex + direction;
    if (nextIndex < 0 || nextIndex >= PROJECTS.length) { return; }
    openDetail(PROJECTS[nextIndex], false, true);
  }

  if (modal) {
    modal.addEventListener('click', function (event) {
      if (event.target.hasAttribute('data-close')) { closeDetail(); return; }
      var stepButton = event.target.closest ? event.target.closest('[data-modal-step]') : null;
      if (!stepButton || stepButton.disabled) { return; }
      stepDetail(Number(stepButton.getAttribute('data-modal-step')));
    });
    modal.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { closeDetail(); return; }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        stepDetail(event.key === 'ArrowLeft' ? -1 : 1);
        return;
      }
      if (event.key !== 'Tab') { return; }
      var focusable = modal.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])');
      if (!focusable.length) { return; }
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  window.addEventListener('popstate', function () {
    if (!modal) { return; }
    var current = '';
    try { current = new URLSearchParams(window.location.search).get('p') || ''; } catch (err) { current = ''; }
    if (!current) {
      modalHistory = false;
      if (!modal.hidden) { closeDetail(true); }
      return;
    }
    var project = findProject(current);
    if (project) {
      if (modal.hidden) { openDetail(project, true); }
    } else if (!modal.hidden) {
      closeDetail(true);
    }
  });

  /* ============================================================
     CONTACT
     ============================================================ */

  var contactTabs = Array.prototype.slice.call(document.querySelectorAll('.contact__tab'));
  var contactForms = Array.prototype.slice.call(document.querySelectorAll('.contact__form'));
  var formStatus = document.getElementById('formStatus');
  var sending = false;

  function setStatus(kind, text, linkHref) {
    if (!formStatus) { return; }
    formStatus.className = 'contact__status is-' + kind;
    formStatus.textContent = '';
    var message = document.createElement('span');
    message.textContent = text;
    formStatus.appendChild(message);
    if (linkHref) {
      var anchor = document.createElement('a');
      anchor.href = linkHref;
      anchor.textContent = '改用邮件发送';
      var arrow = document.createElement('span');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = ' →';
      anchor.appendChild(arrow);
      formStatus.appendChild(document.createElement('br'));
      formStatus.appendChild(anchor);
    }
    formStatus.hidden = false;
  }

  function mailSubject(kind, data) {
    var isReport = kind === 'report';
    var category = data.category || data.reason || '其他';
    return '【' + (isReport ? '举报' : '反馈') + '】' + category;
  }

  function mailText(kind, data) {
    var isReport = kind === 'report';
    var category = data.category || data.reason || '其他';
    var lines = [
      '类型：' + (isReport ? '举报' : '反馈'),
      '分类：' + category,
      '称呼：' + (data.name || '（未填写）'),
      '联系方式：' + (data.contact || '（未填写）')
    ];
    if (isReport) { lines.push('举报对象：' + (data.target || '（未填写）')); }
    lines.push('', '内容：', data.message || '', '', '——', '来自 wujingcn.top 相遇页面');
    return lines.join('\n');
  }

  function legacyCopy(text) {
    try {
      var box = document.createElement('textarea');
      box.value = text;
      box.setAttribute('readonly', '');
      box.style.position = 'fixed';
      box.style.top = '0';
      box.style.left = '0';
      box.style.opacity = '0';
      var previousFocus = document.activeElement;
      document.body.appendChild(box);
      box.select();
      box.setSelectionRange(0, text.length);
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      document.body.removeChild(box);
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try { previousFocus.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
      return ok;
    } catch (err) {
      return false;
    }
  }

  // 返回 Promise<boolean>：clipboard.writeText 是异步的，失败后回退到 execCommand
  function copyPlain(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        return navigator.clipboard.writeText(text).then(
          function () { return true; },
          function () { return legacyCopy(text); }
        );
      } catch (err) { /* fall through */ }
    }
    return Promise.resolve(legacyCopy(text));
  }

  // mailto 链接过长会被系统截断。判断与截断统一以「编码后的 URL 长度」为准，
  // 不能拿原始字符数当阈值——中文经 encodeURIComponent 后一字约 9 个字符。
  var MAILTO_LIMIT = 1800;
  var TRUNC_NOTE = '\n\n……（内容较长，完整正文已复制到剪贴板，请在这里粘贴）';

  function buildMailto(subject, body) {
    return 'mailto:' + MAIL_TO +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(body);
  }

  // 返回 { url, truncated }。truncated 为 true 时，url 里的正文已收缩到阈值以内。
  function fitMailto(subject, text) {
    var url = buildMailto(subject, text);
    if (url.length <= MAILTO_LIMIT) {
      return { url: url, truncated: false };
    }
    var cut = Math.min(text.length, 150);
    while (cut > 0) {
      url = buildMailto(subject, text.slice(0, cut) + TRUNC_NOTE);
      if (url.length <= MAILTO_LIMIT) {
        return { url: url, truncated: true };
      }
      cut -= 10;
    }
    return { url: buildMailto(subject, TRUNC_NOTE.replace(/^\n+/, '')), truncated: true };
  }

  contactTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      var kind = tab.getAttribute('data-form');
      contactTabs.forEach(function (item) {
        var active = item === tab;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      contactForms.forEach(function (form) { form.hidden = form.getAttribute('data-kind') !== kind; });
      if (formStatus) { formStatus.hidden = true; }
    });
  });

  contactForms.forEach(function (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var data = Object.fromEntries(new FormData(form).entries());
      if (data.website) { return; }
      var kind = form.getAttribute('data-kind');
      var subject = mailSubject(kind, data);
      var full = mailText(kind, data);
      var fitted = fitMailto(subject, full);

      if (!fitted.truncated) {
        window.location.href = fitted.url;
        setStatus('ok', '已打开你的邮件客户端，检查内容后点发送即可。如果没有弹出邮件应用，请直接发到 ' + MAIL_TO + '。');
        return;
      }

      // 先同步拉起客户端（保住用户手势），再异步确认剪贴板是否真的写入成功
      window.location.href = fitted.url;
      setStatus('info', '已打开你的邮件客户端。内容较长，邮件正文已精简，完整正文正在复制…');
      copyPlain(full).then(function (copied) {
        setStatus('info', copied
          ? '已打开你的邮件客户端。完整正文已复制到剪贴板，粘贴到邮件正文即可。'
          : '已打开你的邮件客户端。自动复制没有成功，请把原文补进邮件，或直接发到 ' + MAIL_TO + '。');
      });
    });
  });

  // 事件委托：详情里的「群号」按钮是每次打开弹层动态生成的，静态查询抓不到
  document.addEventListener('click', function (event) {
    var el = event.target;
    var button = el && el.closest ? el.closest('[data-copy]') : null;
    if (!button) { return; }
    var text = button.getAttribute('data-copy') || '';
    var originalLabel = button.getAttribute('data-label');
    if (originalLabel === null) {
      originalLabel = button.textContent;
      button.setAttribute('data-label', originalLabel);
    }
    var timer = 0;
    var done = function () {
      window.clearTimeout(timer);
      button.textContent = '已复制';
      button.classList.add('is-done');
      timer = window.setTimeout(function () {
        button.textContent = originalLabel;
        button.classList.remove('is-done');
      }, 1600);
    };
    var fallback = function () {
      var input = document.createElement('textarea');
      input.value = text;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      var previousFocus = document.activeElement;
      document.body.appendChild(input);
      input.select();
      input.setSelectionRange(0, text.length);
      var copied = false;
      try { copied = document.execCommand('copy'); } catch (err) { copied = false; }
      document.body.removeChild(input);
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus({ preventScroll: true });
      }
      if (copied) { done(); }
    };
    if (navigator.clipboard && window.isSecureContext) {
      try {
        navigator.clipboard.writeText(text).then(done).catch(fallback);
      } catch (err) {
        fallback();
      }
    } else {
      fallback();
    }
  });

  var countFields = Array.prototype.slice.call(document.querySelectorAll('[data-count-for]'));
  function syncCount(field) {
    var input = document.getElementById(field.getAttribute('data-count-for'));
    if (!input) { return; }
    var max = input.getAttribute('maxlength') || '2000';
    field.textContent = input.value.length + ' / ' + max;
  }
  function syncAllCounts() { countFields.forEach(syncCount); }
  countFields.forEach(function (field) {
    var input = document.getElementById(field.getAttribute('data-count-for'));
    if (!input) { return; }
    input.addEventListener('input', function () { syncCount(field); });
    syncCount(field);
  });

  /* ============================================================
     TEAM / MEMBERS
     ============================================================ */

  var MEMBERS = [
    {
      num: '01', name: '无他', group: 'FOUNDER', role: '创始人 / 产品总监 / 视觉设计', title: '创始人',
      joined: '2025.12', based: '中国', focus: '产品 / 视觉', logo: true,
      avatar: 'assets/members/wuta.webp',
      avatarSet: 'assets/members/wuta-96.webp 96w, assets/members/wuta.webp 640w', w: 640, h: 640,
      bio: '高中生一名，国家级帆船运动员，無境团队唯一创始人，坚持卓越的设计理念。',
      detail: '负责团队的产品方向与视觉设计，习惯从一张草图开始，把想法一步步推到可以上线的状态。相信好的设计不需要解释太多。',
      note: 'assets/members/notes/wuta-note.webp',
      noteSet: 'assets/members/notes/wuta-note-720.webp 720w, assets/members/notes/wuta-note.webp 1453w', noteCaption: '海边的船 / 2026'
    },
    {
      num: '02', name: '风起多意', group: 'FOUNDER', role: '联合创始人 / 产品策划 / 应用总监', title: '联合创始人',
      joined: '2026.07', based: '中国', focus: '产品 / 策划',
      avatar: 'assets/members/fengqi.webp',
      avatarSet: 'assets/members/fengqi-96.webp 96w, assets/members/fengqi.webp 640w', w: 640, h: 640,
      bio: '臭指挥 AI 的中学生，对数码、网络有兴趣和较浅的研究，「無境」命名创意灵感提供者。',
      detail: '负责团队的产品策划与应用方向，喜欢把零散的点子整理成可以执行的计划。',
      note: 'assets/members/notes/fengqi-note.webp',
      noteSet: 'assets/members/notes/fengqi-note-720.webp 720w, assets/members/notes/fengqi-note.webp 1080w',
      noteDim: true,
      noteCaption: '风起多意 / 视觉记录'
    },
    {
      num: '03', name: '。', group: 'PARTNER', role: '合作伙伴 / 工具箱开发者',
      joined: '2026', based: '中国', focus: '工具 / 开发',
      avatar: 'assets/members/liu.webp',
      avatarSet: 'assets/members/liu-96.webp 96w, assets/members/liu.webp 966w', w: 966, h: 1065,
      bio: '工具箱开发者，主要在做 L-Mini Tools。',
      detail: '负责 L-Mini Tools 的设计与开发，喜欢尝试各种工具，也喜欢把工具做得更简单一点。',
      note: 'assets/members/notes/liu-note.webp', noteCaption: 'L-Mini Tools / 视觉记录', noteSmall: true
    },
    {
      num: '04', name: '啥也不想干', group: 'PARTNER', role: '合作伙伴 / 地图与视觉',
      joined: '2026', based: '中国', focus: '地图 / 视觉',
      avatar: 'assets/members/shaye.webp',
      avatarSet: 'assets/members/shaye-96.webp 96w, assets/members/shaye.webp 640w', w: 640, h: 640,
      bio: '一个酷爱研究交通、地图的高中生，擅长 QGIS 地图制作，精通 Adobe Ai、Ps 及 WPS 软件。',
      detail: '为团队提供地图制作与视觉支持，喜欢在真实的地理信息里寻找秩序和美感。',
      note: 'assets/members/notes/shaye-note.webp',
      noteSet: 'assets/members/notes/shaye-note-720.webp 720w, assets/members/notes/shaye-note.webp 1138w', noteCaption: '天山 / 2026'
    },
    {
      num: '05', name: 'Yarent80', group: 'MEDIA', role: '视频宣发 / BILIBILI',
      joined: '2026', based: '中国', focus: 'B站 / 视频',
      avatar: 'assets/members/yarent80.webp',
      avatarSet: 'assets/members/yarent80-96.webp 96w, assets/members/yarent80.webp 320w', w: 320, h: 320,
      bio: '负责在 bilibili 发布视频。',
      detail: '把团队的作品带到 B 站，让更多人看见。',
      note: 'assets/members/notes/yarent80-note.webp',
      noteSet: 'assets/members/notes/yarent80-note-720.webp 720w, assets/members/notes/yarent80-note.webp 1600w',
      noteCaption: 'Yarent80 / 视觉记录'
    },
    {
      num: '06', name: '青山依旧', group: 'MEDIA', role: '合作伙伴 / 视频宣发',
      joined: '2026', based: '中国', focus: '抖音 / 视频 · 弈码开发',
      mail: 'yimadev@outlook.com',
      avatar: 'assets/members/qingshan-v2.webp',
      avatarSet: 'assets/members/qingshan-v2-96.webp 96w, assets/members/qingshan-v2.webp 640w', w: 640, h: 640,
      bio: '一个喜欢做网页和工具的初中生，目前在做英语单词学习网页。',
      detail: '同时参与团队的内容制作，负责抖音平台的视频发布与账号维护。',
      note: 'assets/members/notes/qingshan-note.webp',
      noteSet: 'assets/members/notes/qingshan-note-720.webp 720w, assets/members/notes/qingshan-note.webp 1920w', noteCaption: '青山依旧 / 视觉记录'
    },
    {
      num: '07', name: 'Damon', group: 'PARTNER', role: '合作伙伴',
      joined: '2026', based: '中国', focus: '合作 / 支持',
      avatar: 'assets/members/damon.webp',
      avatarSet: 'assets/members/damon-96.webp 96w, assets/members/damon.webp 640w', w: 640, h: 640,
      bio: '优秀的合作伙伴。',
      detail: '在团队需要的时候提供支持，是那种可以放心把事情交给他的人。',
      note: 'assets/members/notes/damon-note.webp', noteCaption: 'Damon / 视觉记录', noteSmall: true, notePlain: true, noteLight: true
    },
    {
      num: '08', name: '🈚️', emoji: true, group: 'MEMBER', role: '成员 / 视觉与内容',
      joined: '2026', based: '中国', focus: '视觉 / 内容',
      avatar: 'assets/members/wu.webp',
      avatarSet: 'assets/members/wu-96.webp 96w, assets/members/wu.webp 640w', w: 640, h: 640,
      bio: '团队新成员，习惯用线条和表情包说话。',
      detail: '参与团队的视觉与内容制作。',
      note: 'assets/members/notes/wu-note.webp',
      noteSet: 'assets/members/notes/wu-note-720.webp 720w, assets/members/notes/wu-note.webp 1600w',
      noteDim: true,
      noteCaption: '校园 / 2026'
    }
  ];

  var memberGrid = document.getElementById('memberGrid');

  function memberCardMarkup(member, index) {
    var bandClass = 'member-band' + (member.note ? (member.noteLight ? ' member-band--light' : '') : ' member-band--plain');
    var bandImg = member.note
      ? '<img class="member-band__img" src="' + escapeHtml(member.note) + '"' +
        (member.noteSet ? ' srcset="' + escapeHtml(member.noteSet) + '" sizes="(max-width: 1080px) 90vw, 356px"' : '') +
        ' alt="" loading="lazy" decoding="async">'
      : '';
    var avatarClass = 'member-band__avatar' + (member.logo ? ' member-band__avatar--logo' : '');
    return '<article class="work member" data-member="' + index + '" tabindex="0" role="button" aria-label="查看 ' + escapeHtml(member.name) + ' 的档案">' +
      '<div class="' + bandClass + '">' +
        bandImg +
        '<span class="' + avatarClass + '"><img src="' + escapeHtml(member.avatar) + '"' +
          (member.avatarSet ? ' srcset="' + escapeHtml(member.avatarSet) + '" sizes="48px"' : '') +
          ' width="' + member.w + '" height="' + member.h + '" loading="lazy" decoding="async" alt="' +
          escapeHtml(member.name) + ' 的头像"></span>' +
      '</div>' +
      '<div class="work__body">' +
        '<span class="work__num">' + member.num + '</span>' +
        '<h3 class="work__title' + (member.emoji ? ' work__title--emoji' : '') + '">' + escapeHtml(member.name) + '</h3>' +
        '<span class="work__arrow" aria-hidden="true">↗</span>' +
        '<span class="work__meta">' + escapeHtml(member.role) + '</span>' +
      '</div>' +
    '</article>';
  }

  function renderMembers() {
    if (!memberGrid) { return; }
    memberGrid.innerHTML = MEMBERS.map(memberCardMarkup).join('');
  }

  function openMember(member) {
    if (!modal || !modalContent || !member) { return; }
    if (modalCloseTimer) { window.clearTimeout(modalCloseTimer); modalCloseTimer = null; }
    if (modal.hidden) { lastFocused = document.activeElement; }
    modal.classList.remove('is-closing');
    currentProjectIndex = -1;
    var heroClass = 'member-hero' + (member.note ? (member.noteLight ? ' member-hero--light' : '') : ' member-hero--plain') + (member.noteDim ? ' member-hero--dim' : '');
    var heroStyle = '';
    var heroImg = member.note
      ? '<img class="member-hero__img" src="' + escapeHtml(member.note) + '" alt="" decoding="async">'
      : '';
    var heroAvatar = 'member-hero__avatar' + (member.logo ? ' member-hero__avatar--logo' : '');
    var head = '<div class="' + heroClass + '"' + heroStyle + '>' +
      heroImg +
      '<span class="' + heroAvatar + '"><img src="' + escapeHtml(member.avatar) + '" width="' + member.w +
        '" height="' + member.h + '" alt="' + escapeHtml(member.name) + ' 的头像"></span>' +
      '<div class="member-hero__body">' +
        '<p class="modal__kicker">' + escapeHtml(member.role) + '</p>' +
        '<h3' + (member.emoji ? ' class="is-emoji"' : '') + '>' + escapeHtml(member.name) + '</h3>' +
        '<p class="modal__en mono">WUJING / MEMBER ' + member.num + '</p>' +
      '</div>' +
      (member.note && member.noteCaption
        ? '<span class="member-hero__credit mono">FIELD NOTE · ' + escapeHtml(member.noteCaption) + '</span>'
        : '') +
    '</div>';
    modalContent.innerHTML = head +
      '<p class="modal__desc">' + escapeHtml(member.bio) + '</p>' +
      (member.detail ? '<p class="modal__desc" style="margin-top:14px">' + escapeHtml(member.detail) + '</p>' : '') +
      '<dl class="modal__facts">' +
        '<div><dt>加入</dt><dd>' + escapeHtml(member.joined) + '</dd></div>' +
        '<div><dt>所在地</dt><dd>' + escapeHtml(member.based) + '</dd></div>' +
        '<div><dt>侧重</dt><dd>' + escapeHtml(member.focus) + '</dd></div>' +
        '<div><dt>身份</dt><dd>' + escapeHtml(member.title || (member.group === 'FOUNDER' ? '创始人' : (member.group === 'MEDIA' ? '内容宣发' : (member.group === 'MEMBER' ? '成员' : '合作伙伴')))) + '</dd></div>' +
        (member.mail ? '<div><dt>联系</dt><dd><a class="modal__link" href="mailto:' + escapeHtml(member.mail) + '">' + escapeHtml(member.mail) + '</a></dd></div>' : '') +
      '</dl>';
    modal.hidden = false;
    document.body.classList.add('modal-open');
    document.body.style.overflow = 'hidden';
    var panel = modal.querySelector('.modal__panel');
    if (panel) {
      panel.setAttribute('aria-label', '成员档案：' + member.name);
      panel.focus({ preventScroll: true });
      panel.scrollTop = 0;
    }
    setBackgroundInert(true);
    modalHistory = false;
  }

  if (memberGrid) {
    renderMembers();
    memberGrid.addEventListener('click', function (event) {
      var card = event.target.closest('.work');
      if (!card) { return; }
      openMember(MEMBERS[Number(card.getAttribute('data-member'))]);
    });
    memberGrid.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') { return; }
      var card = event.target.closest('.work');
      if (!card) { return; }
      event.preventDefault();
      openMember(MEMBERS[Number(card.getAttribute('data-member'))]);
    });
  }

  /* ============================================================
     DEBUG · 字体自检面板
     入口：?debug=1 或 #debug —— 建议直接把 ?debug=1 存成书签。
     普通访客既看不到入口，也不会有这个 DOM 节点。
     判定依据：font-display: optional 下，字体必须在首屏绘制前就绪才会被采用，
     所以比较字体资源的 responseEnd 与 first-contentful-paint，即可知道
     这次加载吃的到底是 HarmonyOS 还是系统字体。
     ============================================================ */

  function initDebugPanel() {
    var FONT = 'HarmonyOS Sans SC';
    var panel = null;
    var timers = [];

    function clearTimers() {
      for (var i = 0; i < timers.length; i++) { window.clearTimeout(timers[i]); }
      timers = [];
    }

    function findResource() {
      var entries = performance.getEntriesByType('resource') || [];
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].name.indexOf('HarmonyOS_Sans_SC') > -1) { return entries[i]; }
      }
      return null;
    }

    function findFcp() {
      var paints = performance.getEntriesByType('paint') || [];
      for (var i = 0; i < paints.length; i++) {
        if (paints[i].name === 'first-contentful-paint') { return paints[i].startTime; }
      }
      return 0;
    }

    function collect() {
      var raw = findResource();
      var fcp = findFcp();
      var ready = false;
      try { ready = document.fonts.check('600 40px "' + FONT + '"'); } catch (err) {}
      // 被拦截/失败的请求在 Resource Timing 里同样有条目，但体积为 0、字体也不可用，
      // 所以「真的拿到了」要同时看体积或 document.fonts 是否认这个字。
      var delivered = !!(raw && ((raw.decodedBodySize || raw.encodedBodySize) || ready));
      var inTime = !!(delivered && fcp && raw.responseEnd && raw.responseEnd <= fcp);
      return {
        active: ready && inTime,
        ready: ready,
        inTime: inTime,
        delivered: delivered,
        raw: raw,
        cached: !!(delivered && raw.transferSize === 0),
        fcp: fcp,
        size: delivered ? (raw.transferSize || raw.encodedBodySize || raw.decodedBodySize || 0) : 0,
        fontEnd: delivered ? raw.responseEnd : 0,
        duration: delivered ? raw.duration : 0
      };
    }

    function row(key, value, tone) {
      return '<div class="dbg__row"><span class="dbg__k">' + key + '</span>' +
        '<span class="dbg__v' + (tone ? ' ' + tone : '') + '">' + value + '</span></div>';
    }

    function render() {
      if (!panel) { return; }
      var rowsEl = panel.querySelector('.dbg__rows');
      if (!rowsEl) { return; }
      var d = collect();
      var sizeText = d.size ? (d.size / 1048576).toFixed(2) + ' MB' : '—';
      var netText = d.delivered
        ? (d.cached ? '磁盘缓存 · 0 ms' : sizeText + ' · ' + Math.round(d.duration) + ' ms')
        : (d.raw ? '请求未完成' : '未请求');
      var timingText = (d.fcp && d.delivered)
        ? '首屏 ' + Math.round(d.fcp) + ' ms / 字体 ' + Math.round(d.fontEnd) + ' ms'
        : (d.fcp ? '首屏 ' + Math.round(d.fcp) + ' ms / 字体未就绪' : '首屏未记录');
      var dpr = window.devicePixelRatio
        ? window.devicePixelRatio.toFixed(window.devicePixelRatio % 1 ? 1 : 0)
        : '?';

      rowsEl.innerHTML =
        row('判定', d.active ? 'HarmonyOS 生效' : '系统字体回退', d.active ? 'dbg__v--on' : 'dbg__v--off') +
        row('字体资源', netText) +
        row('就绪时刻', timingText) +
        row('首屏前就绪', d.inTime ? '是' : '否', d.inTime ? 'dbg__v--on' : 'dbg__v--off') +
        row('字体状态', d.ready ? '已加载 · 可用' : '未加载') +
        row('视口', window.innerWidth + '×' + window.innerHeight + ' @' + dpr + 'x') +
        row('页面', (window.location.pathname || '/') + (reduceMotion ? ' · 已减弱动效' : ''));

      panel.setAttribute('data-state', d.active ? 'on' : 'off');
      panel.title = d.active
        ? '本次加载使用 HarmonyOS Sans SC'
        : '本次加载使用系统字体（字体未在首屏前就绪）';
    }

    function unmount() {
      clearTimers();
      if (panel) { panel.remove(); panel = null; }
    }

    function mount() {
      if (panel) { return; }
      panel = document.createElement('aside');
      panel.className = 'dbg';
      panel.setAttribute('role', 'status');
      panel.setAttribute('aria-live', 'polite');
      panel.innerHTML =
        '<div class="dbg__head">' +
          '<span class="dbg__title">Debug · 字体自检</span>' +
          '<button class="dbg__close" type="button" aria-label="收起面板">×</button>' +
        '</div>' +
        '<div class="dbg__rows"></div>' +
        '<p class="dbg__note">font-display: optional —— 字体若没在首屏前就绪，本次加载全程用系统字体且不换回；刷新或二次访问命中缓存后才会用上 HarmonyOS。</p>';
      document.body.appendChild(panel);
      panel.querySelector('.dbg__close').addEventListener('click', unmount);

      render();
      timers.push(window.setTimeout(render, 300));
      timers.push(window.setTimeout(render, 1600));
      if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
        document.fonts.ready.then(render);
      }
    }

    var params = null;
    try { params = new URLSearchParams(window.location.search); } catch (err) { params = null; }
    var hashOn = /(^|[&#])debug(=1)?(&|$)/.test(window.location.hash || '');
    var queryOn = !!(params && params.has('debug') && params.get('debug') !== '0');
    if (queryOn || hashOn) { mount(); }
  }


  // 弱网兜底：图片请求偶发被重置或超时后，浏览器不会自己重试，
  // 表现为「图没出来，刷新才有」。这里给失败的图片加两次自动重试。
  var imgRetry = function (event) {
    var img = event.target;
    if (!img || img.tagName !== 'IMG') { return; }
    var tried = Number(img.getAttribute('data-retry') || 0);
    if (tried >= 2) { return; }
    var src = img.getAttribute('src');
    if (!src) { return; }
    img.setAttribute('data-retry', String(tried + 1));
    var url;
    try { url = new URL(src, window.location.href); } catch (err) { return; }
    url.searchParams.set('r', String(tried + 1));
    img.setAttribute('src', url.href);
  };
  document.addEventListener('error', imgRetry, true);

  initDebugPanel();

  // v67：返回上一页（back_forward）时，等页面内容全部渲染完再把滚动位置还原到离开前的那一处
  if (isBackForward && savedScroll > 0) {
    var restoreBehavior = rootEl.style.scrollBehavior;
    rootEl.style.scrollBehavior = 'auto';
    window.scrollTo(0, savedScroll);
    rootEl.style.scrollBehavior = restoreBehavior;
  }

})();