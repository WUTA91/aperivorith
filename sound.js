(function () {
  'use strict';

  if (!window.Audio) { return; }

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var TRACKS = [
    {
      src: 'assets/audio/fangxing.mp3',
      title: '方兴',
      artist: '铁痕电台-MSR / VISION SOUND / Salty Salt'
    },
    {
      src: 'assets/audio/honglu.mp3',
      title: '洪炉',
      artist: '铁痕电台-MSR / SKa2or'
    }
  ];

  var AUTO_KEY = 'wujing-bgm-autoplay';
  var VOLUME_KEY = 'wujing-bgm-volume';
  var PAUSED_KEY = 'wujing-bgm-paused';
  var PLAYING_KEY = 'wujing-bgm-playing';
  var TRACK_KEY = 'wujing-bgm-track';

  var audio = new Audio();
  // 首屏只注册元素，不设置 src、不下载；进入网站后由 startBuffering 开始缓冲。
  audio.preload = 'none';
  audio.setAttribute('playsinline', '');
  audio.setAttribute('data-track', '0');
  audio.className = 'sound-audio';

  // 背景音乐只在「用户真的想听」时才开始缓冲。
  // 之前是进站 12 秒后无条件下载整首 5.76 MB，在弱网（宿舍 / 家用宽带跨境到
  // Cloudflare 只有几十 KB/s）会把带宽吃满，首屏图片排不上队，表现为
  // 「图出不来、刷新几次才出现」。现在改成：打开声音面板 / 点播放 / 开了
  // 自动播放时用户第一次手势，才真正发请求。
  var bufferingStarted = false;
  function startBuffering() {
    if (bufferingStarted) { return; }
    bufferingStarted = true;
    var idx = (typeof current === 'number' && TRACKS[current]) ? current : 0;
    try {
      if (!audio.getAttribute('src')) {
        audio.src = TRACKS[idx].src;
        audio.setAttribute('data-track', String(idx));
      }
      audio.preload = 'auto';
      audio.load();
    } catch (error) {}
  }

  var dock = document.createElement('div');
  dock.className = 'sound-dock';
  dock.innerHTML =
    '<button class="sound-top" type="button" title="回到顶部" aria-label="回到顶部" aria-hidden="true" tabindex="-1">' +
      '<span class="sound-top__ring" aria-hidden="true"></span>' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"></path></svg>' +
    '</button>' +
    '<button class="sound-toggle" type="button" title="背景音乐控制" aria-expanded="false" aria-controls="wujing-sound-panel" aria-label="打开背景音乐控制">' +
      '<span class="sound-toggle__bars" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<span class="sound-toggle__label">声音</span>' +
    '</button>' +
    '<div class="sound-panel" id="wujing-sound-panel" hidden>' +
      '<div class="sound-panel__head">' +
        '<span class="sound-panel__kicker"><i class="sound-panel__dot" aria-hidden="true"></i>BGM / 背景音乐</span>' +
        '<span>02 TRACKS</span>' +
      '</div>' +
      '<div class="sound-panel__now" aria-live="polite">' +
        '<div class="sound-panel__now-copy">' +
          '<span class="sound-panel__eyebrow" data-now-state>待播放</span>' +
          '<strong data-now-title>方兴</strong>' +
          '<span data-now-artist>铁痕电台-MSR / VISION SOUND / Salty Salt</span>' +
        '</div>' +
        '<span class="sound-panel__index" data-now-index aria-hidden="true">01</span>' +
      '</div>' +
      '<div class="sound-progress" aria-hidden="true"><i data-progress></i></div>' +
      '<div class="sound-time"><span data-time-current>00:00</span><span data-time-total>--:--</span></div>' +
      '<button class="sound-play" type="button" aria-pressed="false" data-play>' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="icon-play" d="M8 5l11 7-11 7V5z"></path><path class="icon-pause" d="M8 5h3v14H8zM13 5h3v14h-3z"></path></svg>' +
        '<span data-play-label>播放背景音乐</span>' +
      '</button>' +
      '<div class="sound-panel__section"><span>曲目 / TRACKS</span><span data-track-position>01 / 02</span></div>' +
      '<div class="sound-tracks" role="group" aria-label="背景音乐曲目">' +
        '<button type="button" data-track-index="0" aria-pressed="true"><span>01</span>方兴</button>' +
        '<button type="button" data-track-index="1" aria-pressed="false"><span>02</span>洪炉</button>' +
      '</div>' +
      '<div class="sound-panel__section"><span>设置 / SETTINGS</span><span>默认静音</span></div>' +
      '<label class="sound-option"><span>打开浏览器时自动播放</span><input type="checkbox" data-autoplay></label>' +
      '<p class="sound-panel__hint" data-hint>默认关闭。打开浏览器时不会自动播放。</p>' +
      '<div class="sound-volume">' +
        '<div class="sound-volume__head"><span>音量 / VOLUME</span><output data-volume-value>32</output></div>' +
        '<input type="range" min="0" max="100" step="1" aria-label="背景音乐音量" data-volume>' +
        '<div class="sound-volume__scale"><span>静音</span><span>100</span></div>' +
      '</div>' +
    '</div>';
  document.body.appendChild(dock);
  dock.appendChild(audio);
  if (document.body.classList.contains('modal-open')) {
    dock.setAttribute('inert', '');
    dock.setAttribute('aria-hidden', 'true');
  }

  var toggle = dock.querySelector('.sound-toggle');
  var topButton = dock.querySelector('.sound-top');
  var panel = dock.querySelector('.sound-panel');
  var nowState = dock.querySelector('[data-now-state]');
  var nowTitle = dock.querySelector('[data-now-title]');
  var nowArtist = dock.querySelector('[data-now-artist]');
  var nowIndex = dock.querySelector('[data-now-index]');
  var trackPosition = dock.querySelector('[data-track-position]');
  var playButton = dock.querySelector('[data-play]');
  var playLabel = dock.querySelector('[data-play-label]');
  var autoCheckbox = dock.querySelector('[data-autoplay]');
  var hint = dock.querySelector('[data-hint]');
  var volume = dock.querySelector('[data-volume]');
  var volumeValue = dock.querySelector('[data-volume-value]');
  var progress = dock.querySelector('[data-progress]');
  var timeCurrent = dock.querySelector('[data-time-current]');
  var timeTotal = dock.querySelector('[data-time-total]');
  var trackButtons = Array.prototype.slice.call(dock.querySelectorAll('[data-track-index]'));

  // 缓冲入口：碰右下角声音区就够；开了「打开浏览器时自动播放」的，则从第一次手势起准备。
  dock.addEventListener('pointerdown', startBuffering, { passive: true, once: true });
  if (readAuto()) {
    document.addEventListener('pointerdown', startBuffering, { passive: true, once: true });
    document.addEventListener('keydown', startBuffering, { once: true });
  }

  var current = 0;
  var playing = false;
  var pending = false;
  var failed = false;
  var autoArmed = false;
  var panelOpen = false;
  var panelAnim = null;
  var panelSeq = 0;
  var resumeRequested = false;
  var resumeTimer = 0;
  var resumeTries = 0;
  var topRaf = 0;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function readStore(storeName, key) {
    try { return window[storeName].getItem(key); } catch (error) { return null; }
  }

  function writeStore(storeName, key, value) {
    try { window[storeName].setItem(key, value); } catch (error) { /* storage unavailable */ }
  }

  function removeStore(storeName, key) {
    try { window[storeName].removeItem(key); } catch (error) { /* storage unavailable */ }
  }

  function readAuto() {
    var value = readStore('localStorage', AUTO_KEY);
    return value === 'on' || value === '1';
  }

  function readPaused() {
    return readStore('sessionStorage', PAUSED_KEY) === '1';
  }

  function readVolume() {
    var value = parseFloat(readStore('localStorage', VOLUME_KEY));
    return isNaN(value) ? 0.32 : clamp(value, 0, 1);
  }

  function paintVolume(value) {
    var percent = Math.round(value * 100);
    volume.value = String(percent);
    volumeValue.textContent = String(percent);
    volume.style.setProperty('--level', percent + '%');
  }

  function formatTime(seconds) {
    if (!isFinite(seconds) || seconds < 0) { return '--:--'; }
    var total = Math.floor(seconds);
    var minutes = Math.floor(total / 60);
    var rest = total % 60;
    return (minutes < 10 ? '0' : '') + minutes + ':' + (rest < 10 ? '0' : '') + rest;
  }

  function paintTopButton() {
    if (!topButton) { return; }
    var scrollTop = window.pageYOffset || 0;
    var shouldShow = scrollTop > 420 || document.activeElement === topButton;
    var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    var readPercent = clamp(scrollTop / maxScroll, 0, 1) * 100;
    topButton.classList.toggle('is-visible', shouldShow);
    topButton.tabIndex = shouldShow ? 0 : -1;
    topButton.setAttribute('aria-hidden', shouldShow ? 'false' : 'true');
    topButton.style.setProperty('--read', readPercent.toFixed(1) + '%');
  }

  function onTopScroll() {
    if (topRaf) { return; }
    topRaf = window.requestAnimationFrame(function () {
      topRaf = 0;
      paintTopButton();
    });
  }

  function paintProgress() {
    if (!progress || !timeCurrent || !timeTotal) { return; }
    var duration = isFinite(audio.duration) ? audio.duration : 0;
    var currentTime = isFinite(audio.currentTime) ? audio.currentTime : 0;
    var percent = duration ? clamp(currentTime / duration, 0, 1) * 100 : 0;
    progress.style.width = percent.toFixed(2) + '%';
    timeCurrent.textContent = formatTime(currentTime);
    timeTotal.textContent = duration ? formatTime(duration) : '--:--';
  }

  function paintTrackButtons() {
    trackButtons.forEach(function (button) {
      var index = Number(button.getAttribute('data-track-index'));
      var active = index === current;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function setHint() {
    if (failed) {
      hint.textContent = '音频加载失败，请检查网络后重试。';
    } else if (pending) {
      hint.textContent = '浏览器阻止了播放，点一下页面或「继续」即可开始。';
    } else if (autoArmed) {
      hint.textContent = '已开启自动播放：点击页面任意位置开始。';
    } else if (autoCheckbox.checked) {
      hint.textContent = '已开启：下次进入时，点击页面任意位置开始。';
    } else {
      hint.textContent = '默认关闭。打开浏览器时不会自动播放。';
    }
  }

  function updateMediaSession() {
    if (!('mediaSession' in navigator) || typeof window.MediaMetadata !== 'function') { return; }
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: TRACKS[current].title,
        artist: TRACKS[current].artist,
        album: '零号委托OST（下）'
      });
    } catch (error) { /* metadata unsupported */ }
  }

  function updateUI() {
    var track = TRACKS[current];

    nowTitle.textContent = track.title;
    nowArtist.textContent = track.artist;
    if (nowIndex) { nowIndex.textContent = ('0' + (current + 1)).slice(-2); }
    if (trackPosition) {
      trackPosition.textContent = ('0' + (current + 1)).slice(-2) + ' / ' + ('0' + TRACKS.length).slice(-2);
    }
    nowState.textContent = playing ? '正在播放' : (pending ? '等待继续' : (autoArmed ? '等待点击' : '待播放'));
    toggle.classList.toggle('is-on', playing);
    toggle.classList.toggle('is-pending', pending);
    toggle.setAttribute('aria-expanded', panelOpen ? 'true' : 'false');
    toggle.setAttribute('aria-label', panelOpen ? '关闭背景音乐控制' : '打开背景音乐控制');
    var playText = playing ? '暂停播放' : (pending ? '继续播放' : (autoArmed ? '开始播放' : '播放背景音乐'));
    playButton.classList.toggle('is-on', playing);
    playButton.setAttribute('aria-pressed', playing ? 'true' : 'false');
    playButton.setAttribute('aria-label', playText);
    playLabel.textContent = playText;
    setHint();
    paintTrackButtons();
    updateMediaSession();
    paintProgress();
  }

  function loadTrack(index, force) {
    current = (index + TRACKS.length) % TRACKS.length;
    writeStore('sessionStorage', TRACK_KEY, String(current));
    var track = TRACKS[current];
    if (force || audio.getAttribute('data-track') !== String(current)) {
      audio.setAttribute('data-track', String(current));
      audio.src = track.src;
      audio.preload = 'none';
      audio.load();
    }
    updateUI();
  }

  function onPlayStarted() {
    playing = true;
    pending = false;
    failed = false;
    autoArmed = false;
    audio.preload = 'auto';
    removeStore('sessionStorage', PAUSED_KEY);
    writeStore('sessionStorage', PLAYING_KEY, '1');
    writeStore('sessionStorage', TRACK_KEY, String(current));
    updateUI();
  }

  function onPlayRejected() {
    playing = false;
    pending = true;
    updateUI();
  }

  function playCurrent() {
    failed = false;
    if (!audio.getAttribute('src')) { loadTrack(current, true); }
    var promise;
    try {
      promise = audio.play();
    } catch (error) {
      onPlayRejected();
      return;
    }
    if (promise && typeof promise.then === 'function') {
      promise.then(onPlayStarted).catch(onPlayRejected);
    } else {
      onPlayStarted();
    }
  }

  function pauseManual() {
    audio.pause();
    playing = false;
    pending = false;
    autoArmed = false;
    writeStore('sessionStorage', PAUSED_KEY, '1');
    writeStore('sessionStorage', PLAYING_KEY, '0');
    updateUI();
  }

  function togglePlay() {
    if (playing || (!audio.paused && audio.readyState > 2)) {
      pauseManual();
    } else {
      autoArmed = false;
      removeStore('sessionStorage', PAUSED_KEY);
      pending = false;
      playCurrent();
    }
  }

  function restorePanelFocus() {
    if (panel && panel.contains(document.activeElement)) {
      toggle.focus({ preventScroll: true });
    }
  }

  function openPanel(open) {
    if (!panel) { return; }
    if (open === panelOpen && !panelAnim) { return; }
    panelOpen = open;
    panelSeq += 1;
    var seq = panelSeq;
    if (panelAnim && panelAnim.cancel) { panelAnim.cancel(); panelAnim = null; }

    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? '关闭背景音乐控制' : '打开背景音乐控制');

    if (reduceMotion || !panel.animate) {
      if (!open) { restorePanelFocus(); }
      panel.hidden = !open;
      return;
    }

    if (open) {
      panel.hidden = false;
      panelAnim = panel.animate([
        { opacity: 0, transform: 'translate3d(0, 12px, 0) scale(0.98)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }
      ], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      panelAnim.onfinish = function () {
        if (seq === panelSeq) { panelAnim = null; }
      };
      return;
    }

    if (panel.hidden) { return; }
    panelAnim = panel.animate([
      { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      { opacity: 0, transform: 'translate3d(0, 10px, 0) scale(0.985)' }
    ], { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)' });
    panelAnim.onfinish = function () {
      if (seq === panelSeq) {
        restorePanelFocus();
        panel.hidden = true;
        panelAnim = null;
      }
    };
  }

  function resumeOnFirstGesture(event) {
    if (dock.contains(event.target)) { return; }
    if (document.documentElement.getAttribute('data-boot') === 'on' || document.documentElement.getAttribute('data-boot') === 'leaving') { return; }
    if ((!autoArmed && !pending) || playing || failed || readPaused()) { return; }
    autoArmed = false;
    pending = false;
    playCurrent();
  }

  function tryResumeSaved() {
    resumeTimer = 0;
    if (!resumeRequested) { return; }
    var bootState = document.documentElement.getAttribute('data-boot');
    if (bootState === 'on' || bootState === 'leaving') {
      resumeTries += 1;
      if (resumeTries < 40) {
        resumeTimer = window.setTimeout(tryResumeSaved, 600);
      }
      return;
    }
    resumeRequested = false;
    if (readPaused()) { return; }
    playCurrent();
  }

  toggle.addEventListener('click', function (event) {
    event.stopPropagation();
    openPanel(panel.hidden);
  });

  if (topButton) {
    topButton.addEventListener('click', function () {
      openPanel(false);
      try {
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      } catch (error) {
        window.scrollTo(0, 0);
      }
      var mainNode = document.getElementById('main');
      if (mainNode) {
        try { mainNode.focus({ preventScroll: true }); }
        catch (error) { mainNode.focus(); }
      }
      paintTopButton();
    });
    topButton.addEventListener('blur', paintTopButton);
    window.addEventListener('scroll', onTopScroll, { passive: true });
    window.addEventListener('resize', paintTopButton, { passive: true });
    window.addEventListener('pageshow', paintTopButton);
  }

  playButton.addEventListener('click', togglePlay);

  trackButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      var index = Number(button.getAttribute('data-track-index'));
      if (index === current && playing) { return; }
      failed = false;
      pending = false;
      autoArmed = false;
      removeStore('sessionStorage', PAUSED_KEY);
      if (index !== current) { loadTrack(index, true); }
      playCurrent();
    });
  });

  document.addEventListener('pointerdown', resumeOnFirstGesture, { passive: true });
  document.addEventListener('keydown', resumeOnFirstGesture);

  document.addEventListener('click', function (event) {
    if (!dock.contains(event.target)) { openPanel(false); }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !panel.hidden) { openPanel(false); }
  });

  autoCheckbox.addEventListener('change', function () {
    writeStore('localStorage', AUTO_KEY, autoCheckbox.checked ? 'on' : 'off');
    autoArmed = false;
    if (autoCheckbox.checked) { removeStore('sessionStorage', PAUSED_KEY); }
    updateUI();
  });

  volume.addEventListener('input', function () {
    var value = clamp(parseInt(volume.value, 10) / 100, 0, 1);
    audio.volume = value;
    paintVolume(value);
    writeStore('localStorage', VOLUME_KEY, String(value));
  });

  audio.addEventListener('play', onPlayStarted);
  audio.addEventListener('playing', onPlayStarted);
  audio.addEventListener('pause', function () {
    if (!audio.ended) {
      playing = false;
      updateUI();
    }
  });
  audio.addEventListener('ended', function () {
    loadTrack(current + 1, true);
    playCurrent();
  });
  audio.addEventListener('timeupdate', paintProgress);
  audio.addEventListener('durationchange', paintProgress);
  audio.addEventListener('loadedmetadata', paintProgress);
  audio.addEventListener('emptied', paintProgress);
  audio.addEventListener('error', function () {
    playing = false;
    failed = true;
    updateUI();
  });

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', function () {
        removeStore('sessionStorage', PAUSED_KEY);
        pending = false;
        playCurrent();
      });
      navigator.mediaSession.setActionHandler('pause', pauseManual);
      navigator.mediaSession.setActionHandler('nexttrack', function () {
        loadTrack(current + 1, true);
        playCurrent();
      });
      navigator.mediaSession.setActionHandler('previoustrack', function () {
        loadTrack(current - 1, true);
        playCurrent();
      });
    } catch (error) { /* media session actions unsupported */ }
  }

  window.addEventListener('pagehide', function () {
    if (!audio.paused) {
      writeStore('sessionStorage', PLAYING_KEY, '1');
      writeStore('sessionStorage', TRACK_KEY, String(current));
    }
    audio.pause();
  });

  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) { return; }
    if (readStore('sessionStorage', PLAYING_KEY) !== '1' || readPaused()) { return; }
    resumeRequested = true;
    resumeTries = 0;
    tryResumeSaved();
  });

  var savedVolume = readVolume();
  audio.volume = savedVolume;
  paintVolume(savedVolume);

  var savedTrack = parseInt(readStore('sessionStorage', TRACK_KEY), 10);
  if (!isNaN(savedTrack) && savedTrack >= 0 && savedTrack < TRACKS.length) {
    loadTrack(savedTrack, true);
  } else {
    loadTrack(0, false);
  }

  resumeRequested = readStore('sessionStorage', PLAYING_KEY) === '1' && !readPaused();
  var autoOn = readAuto();
  autoCheckbox.checked = autoOn;
  autoArmed = autoOn && !readPaused();
  updateUI();
  paintTopButton();

  if (resumeRequested) {
    resumeTimer = window.setTimeout(tryResumeSaved, 120);
  }
})();
