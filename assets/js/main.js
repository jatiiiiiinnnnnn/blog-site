(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- Owner shortcuts (only shown when signed in to /admin/) ---------- */
  var siteBase = document.body.getAttribute('data-baseurl') || '';
  if (localStorage.getItem('blog-admin') || sessionStorage.getItem('blog-admin')) {
    var nav = $('.nav');
    if (nav) {
      var w = document.createElement('a');
      w.href = siteBase + '/admin/#new';
      w.className = 'nav-write';
      w.textContent = 'New post';
      nav.appendChild(w);
    }
    var art = $('article.post[data-path]'), meta = $('#postMeta');
    if (art && meta && art.dataset.path) {
      var ed = document.createElement('a');
      ed.href = siteBase + '/admin/#edit=' + encodeURIComponent(art.dataset.path);
      ed.className = 'edit-link';
      ed.textContent = 'Edit';
      meta.appendChild(ed);
    }
  }

  /* ---------- Toast ---------- */
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, 1800);
  }

  /* ---------- Search & tag filters (home page) ---------- */
  var grid = $('#postGrid');
  if (grid) {
    var input = $('#searchInput'), chips = $$('#tagFilters button'), empty = $('#emptyState');
    var cards = $$('.entry', grid), activeTag = '';

    var apply = function () {
      var q = (input.value || '').trim().toLowerCase(), shown = 0;
      cards.forEach(function (c) {
        var tags = (c.dataset.tags || '').split(',');
        var tagOk = !activeTag || (activeTag === '__music' ? c.dataset.music === '1' : tags.indexOf(activeTag) > -1);
        var textOk = !q || (c.dataset.title + ' ' + c.dataset.text + ' ' + c.dataset.tags).indexOf(q) > -1;
        var ok = tagOk && textOk;
        c.style.display = ok ? '' : 'none';
        if (ok) shown++;
      });
      empty.hidden = shown > 0;
    };
    var setTag = function (tag) {
      activeTag = tag;
      chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.tag === tag)); });
      apply();
    };
    chips.forEach(function (c) { c.addEventListener('click', function () { setTag(c.dataset.tag); }); });
    input.addEventListener('input', apply);

    var urlTag = new URLSearchParams(location.search).get('tag');
    if (urlTag) setTag(urlTag.toLowerCase());
  }

  /* ---------- Copy link ---------- */
  var copy = $('#copyLink');
  if (copy) {
    copy.addEventListener('click', function () {
      var url = copy.dataset.url && copy.dataset.url.indexOf('http') === 0 ? copy.dataset.url : location.href;
      if (navigator.share && /Mobi/i.test(navigator.userAgent)) {
        navigator.share({ title: document.title, url: url }).catch(function () {});
        return;
      }
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject())
        .then(function () { toast('Link copied to clipboard'); })
        .catch(function () { prompt('Copy this link:', url); });
    });
  }

  /* ---------- Music player ---------- */
  var dataEl = $('#musicData');
  if (!dataEl) return;

  var raw;
  try { raw = JSON.parse(dataEl.textContent); } catch (e) { return; }
  if (!raw) return;

  var baseurl = dataEl.dataset.baseurl || '';
  var resolve = function (src) {
    if (!src) return '';
    if (/^(https?:)?\/\//.test(src) || src.indexOf('data:') === 0) return src;
    if (src.charAt(0) !== '/') src = '/' + src;
    return baseurl + src;
  };
  // `music` may be a string, an object, or a list of either
  var list = Array.isArray(raw) ? raw : [raw];
  var tracks = list.map(function (t) {
    if (typeof t === 'string') t = { src: t };
    return { src: resolve(t.src || t.file || t.url), title: t.title || 'Soundtrack', artist: t.artist || '' };
  }).filter(function (t) { return t.src; });
  if (!tracks.length) return;

  var player = $('#player'), audio = $('#audio'), playBtn = $('#playBtn');
  var titleEl = $('#trackTitle'), artistEl = $('#trackArtist');
  var cur = $('#curTime'), dur = $('#durTime');
  var progress = $('#progress'), fill = $('#progressFill');
  var prevBtn = $('#prevBtn'), nextBtn = $('#nextBtn'), loopBtn = $('#loopBtn');
  var muteBtn = $('#muteBtn'), vol = $('#volume');
  var invite = $('#soundtrackInvite');
  var idx = 0;

  player.hidden = false;
  document.body.classList.add('has-player');

  if (tracks.length > 1) { prevBtn.hidden = false; nextBtn.hidden = false; }

  var savedVol = parseFloat(localStorage.getItem('player-volume'));
  audio.volume = isNaN(savedVol) ? 0.7 : savedVol;
  vol.value = audio.volume;

  var fmt = function (s) {
    if (!isFinite(s)) return '0:00';
    s = Math.floor(s);
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  };
  var load = function (i, autoplay) {
    idx = (i + tracks.length) % tracks.length;
    var t = tracks[idx];
    audio.src = t.src;
    titleEl.textContent = t.title;
    artistEl.textContent = t.artist || (tracks.length > 1 ? 'Track ' + (idx + 1) + ' of ' + tracks.length : '');
    var it = $('#inviteTrack');
    if (it) it.textContent = t.title + (t.artist ? ' by ' + t.artist : '');
    fill.style.width = '0%'; cur.textContent = '0:00'; dur.textContent = '0:00';
    if (autoplay) audio.play().catch(function () {});
  };
  var toggle2 = function () {
    if (audio.paused) audio.play().catch(function () { toast('Could not play this track'); });
    else audio.pause();
  };

  playBtn.addEventListener('click', toggle2);
  if (invite) invite.addEventListener('click', toggle2);
  prevBtn.addEventListener('click', function () {
    if (audio.currentTime > 3) audio.currentTime = 0; else load(idx - 1, true);
  });
  nextBtn.addEventListener('click', function () { load(idx + 1, true); });

  var loop = localStorage.getItem('player-loop') === '1';
  var setLoop = function (v) {
    loop = v; loopBtn.classList.toggle('on', v);
    audio.loop = v && tracks.length === 1;
    localStorage.setItem('player-loop', v ? '1' : '0');
  };
  setLoop(loop);
  loopBtn.addEventListener('click', function () { setLoop(!loop); });

  var setPlaying = function (on) {
    player.classList.toggle('playing', on);
    playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
    if (invite) {
      invite.classList.toggle('is-playing', on);
      $('.listen-label', invite).textContent = on ? 'Now playing' : 'Listen while you read';
    }
  };
  audio.addEventListener('play', function () { setPlaying(true); });
  audio.addEventListener('pause', function () { setPlaying(false); });
  audio.addEventListener('loadedmetadata', function () { dur.textContent = fmt(audio.duration); });
  audio.addEventListener('timeupdate', function () {
    var p = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
    fill.style.width = p + '%';
    progress.setAttribute('aria-valuenow', Math.round(p));
    cur.textContent = fmt(audio.currentTime);
  });
  audio.addEventListener('ended', function () {
    if (tracks.length > 1 && (loop || idx < tracks.length - 1)) load(idx + 1, true);
  });
  audio.addEventListener('error', function () {
    titleEl.textContent = 'Track not found';
    artistEl.textContent = '';
  });

  // Seeking (click or drag)
  var seekTo = function (clientX) {
    var r = progress.getBoundingClientRect();
    var p = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    if (audio.duration) audio.currentTime = p * audio.duration;
  };
  var dragging = false;
  progress.addEventListener('pointerdown', function (e) { dragging = true; progress.setPointerCapture(e.pointerId); seekTo(e.clientX); });
  progress.addEventListener('pointermove', function (e) { if (dragging) seekTo(e.clientX); });
  progress.addEventListener('pointerup', function () { dragging = false; });
  progress.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
    if (e.key === 'ArrowLeft') audio.currentTime = Math.max(0, audio.currentTime - 5);
  });

  // Volume
  vol.addEventListener('input', function () {
    audio.volume = parseFloat(vol.value);
    audio.muted = false;
    localStorage.setItem('player-volume', vol.value);
  });
  muteBtn.addEventListener('click', function () { audio.muted = !audio.muted; });
  audio.addEventListener('volumechange', function () {
    player.classList.toggle('muted', audio.muted || audio.volume === 0);
  });

  // Space bar toggles play when not typing
  document.addEventListener('keydown', function (e) {
    if (e.code !== 'Space' || /INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) return;
    e.preventDefault(); toggle2();
  });

  // Lock-screen / media keys
  if ('mediaSession' in navigator) {
    audio.addEventListener('play', function () {
      var t = tracks[idx];
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: document.title });
    });
    navigator.mediaSession.setActionHandler('play', function () { audio.play(); });
    navigator.mediaSession.setActionHandler('pause', function () { audio.pause(); });
    if (tracks.length > 1) {
      navigator.mediaSession.setActionHandler('nexttrack', function () { load(idx + 1, true); });
      navigator.mediaSession.setActionHandler('previoustrack', function () { load(idx - 1, true); });
    }
  }

  load(0, false);
})();
