/* Studio: write, edit and publish posts from the browser.
   Changes are committed to the GitHub repository through the GitHub API;
   GitHub Pages then rebuilds the site automatically. */
(function () {
  'use strict';

  var CFG = JSON.parse(document.getElementById('siteConfig').textContent);
  var BASE = CFG.baseurl || '';
  var KEY = 'blog-admin';
  var MAX_MB = 95, WARN_MB = 25;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  /* ───────── Auth storage ───────── */
  var auth = null;
  function loadAuth() {
    try { return JSON.parse(localStorage.getItem(KEY) || sessionStorage.getItem(KEY)); } catch (e) { return null; }
  }
  function saveAuth(a, remember) {
    localStorage.removeItem(KEY); sessionStorage.removeItem(KEY);
    (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(a));
  }
  function signOut() {
    localStorage.removeItem(KEY); sessionStorage.removeItem(KEY);
    auth = null; dirty = false; location.hash = ''; route();
  }

  /* ───────── UI helpers ───────── */
  function toast(msg, type, ms) {
    var t = document.createElement('div');
    t.className = 'toast' + (type ? ' ' + type : '');
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, ms || 2600);
  }

  function showView(id) {
    ['viewLogin', 'viewList', 'viewEditor', 'viewComments'].forEach(function (v) { $('#' + v).hidden = v !== id; });
    $('#signOut').hidden = !auth;
    $('#navPosts').hidden = !auth || id === 'viewList';
    $('#navComments').hidden = !auth || id === 'viewComments';
    window.scrollTo(0, 0);
  }

  /* Fit a text box to its content without moving the page.
     Measuring needs the box shrunk for a moment; the parent keeps its height meanwhile
     and the scroll position is put back instantly, so the screen doesn't jump while typing. */
  function autoGrow(el) {
    if (el.offsetParent === null) return; // hidden (e.g. preview mode)
    var parent = el.parentNode, x = window.scrollX, y = window.scrollY;
    parent.style.minHeight = parent.offsetHeight + 'px';
    el.style.height = 'auto';
    var h = el.scrollHeight;
    el.style.height = h + 'px';
    parent.style.minHeight = '';
    if (window.scrollX !== x || window.scrollY !== y) window.scrollTo({ left: x, top: y, behavior: 'instant' });
  }

  /* ───────── Encoding ───────── */
  function b64enc(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64dec(b64) {
    var bin = atob(b64.replace(/\s/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function fileB64(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result).split(',')[1]); };
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }

  /* ───────── GitHub API ───────── */
  function gh(path, opts) {
    opts = opts || {};
    var headers = {
      'Authorization': 'Bearer ' + auth.token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (opts.body) headers['Content-Type'] = 'application/json';
    return fetch('https://api.github.com' + path, {
      method: opts.method || 'GET', headers: headers, body: opts.body, cache: 'no-store'
    }).then(function (res) {
      if (res.ok) return res.status === 204 ? null : res.json();
      return res.json().catch(function () { return {}; }).then(function (j) {
        var msg = j.message || (res.status + ' ' + res.statusText);
        if (res.status === 401) msg = 'Your token is invalid or expired. Please sign in again.';
        var err = new Error(msg); err.status = res.status; throw err;
      });
    });
  }
  function repo() { return '/repos/' + encodeURIComponent(auth.owner) + '/' + encodeURIComponent(auth.repo); }
  function encPath(p) { return p.split('/').map(encodeURIComponent).join('/'); }

  /* Commit several file changes as ONE commit (so the site rebuilds once).
     changes: [{ path, content: base64 | null (null = delete) }] */
  async function commit(message, changes) {
    var ref = await gh(repo() + '/git/ref/heads/' + auth.branch);
    var parent = ref.object.sha;
    var parentCommit = await gh(repo() + '/git/commits/' + parent);
    var tree = [];
    for (var i = 0; i < changes.length; i++) {
      var c = changes[i];
      if (c.content == null) {
        tree.push({ path: c.path, mode: '100644', type: 'blob', sha: null });
      } else {
        var blob = await gh(repo() + '/git/blobs', { method: 'POST', body: JSON.stringify({ content: c.content, encoding: 'base64' }) });
        tree.push({ path: c.path, mode: '100644', type: 'blob', sha: blob.sha });
      }
    }
    var newTree = await gh(repo() + '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: parentCommit.tree.sha, tree: tree }) });
    var newCommit = await gh(repo() + '/git/commits', { method: 'POST', body: JSON.stringify({ message: message, tree: newTree.sha, parents: [parent] }) });
    await gh(repo() + '/git/refs/heads/' + auth.branch, { method: 'PATCH', body: JSON.stringify({ sha: newCommit.sha }) });
    return newCommit;
  }

  /* ───────── Front matter ───────── */
  function parsePost(text) {
    var m = text.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/);
    if (!m) return { fm: {}, body: text };
    var fm = {};
    try { fm = jsyaml.load(m[1]) || {}; } catch (e) { console.warn('Bad front matter', e); }
    return { fm: fm, body: m[2].replace(/^\s*\n/, '') };
  }
  function serialize(fm, body) {
    var yaml = jsyaml.dump(fm, { lineWidth: -1, noRefs: true }).trim();
    return '---\n' + yaml + '\n---\n\n' + body.trim() + '\n';
  }
  function parseDate(v, fallbackName) {
    if (v instanceof Date && !isNaN(v)) return v;
    if (typeof v === 'string') {
      var m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*(Z|[+-]\d{2}:?\d{2})?/);
      if (m) {
        var tz = m[7] ? (m[7] === 'Z' ? 'Z' : m[7].slice(0, 3) + ':' + m[7].replace(':', '').slice(3)) : '';
        var iso = m[1] + '-' + m[2] + '-' + m[3] + 'T' + ('0' + (m[4] || '0')).slice(-2) + ':' + (m[5] || '00') + ':' + (m[6] || '00') + tz;
        var d = new Date(iso);
        if (!isNaN(d)) return d;
      }
    }
    var f = (fallbackName || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return f ? new Date(+f[1], +f[2] - 1, +f[3], 12) : new Date();
  }
  var pad = function (n) { return ('0' + n).slice(-2); };
  function toInputDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function toJekyllDate(d) {
    var off = -d.getTimezoneOffset(), a = Math.abs(off);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':00 ' + (off >= 0 ? '+' : '-') + pad(Math.floor(a / 60)) + ':' + pad(a % 60);
  }
  function normTags(t) {
    if (!t) return [];
    if (typeof t === 'string') return t.split(/[\s,]+/).filter(Boolean);
    return t.map(String);
  }
  function normTracks(m) {
    if (!m) return [];
    return (Array.isArray(m) ? m : [m]).map(function (t) {
      if (typeof t === 'string') return { src: t, title: '', artist: '' };
      return { src: t.src || t.file || t.url || '', title: t.title || '', artist: t.artist || '' };
    }).filter(function (t) { return t.src; });
  }
  function slugify(s) {
    return String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'post';
  }
  function slugFromName(name) { return name.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.[^.]+$/, ''); }
  function liveUrl(post) { return BASE + '/posts/' + (post.fm.slug || slugFromName(post.name)) + '/'; }
  // GitHub Pages lets browsers keep a page for 10 minutes; a fresh query string skips that saved copy
  function fresh(url) { return url + (url.indexOf('?') > -1 ? '&' : '?') + 'v=' + Date.now(); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-fresh]');
    if (a) a.href = fresh(a.getAttribute('data-fresh'));
  }, true);

  /* ───────── Media (uploaded on save) ───────── */
  var pending = {}; // "/assets/music/x.mp3" -> { file, url, done }
  function addPending(file, folder) {
    var mb = file.size / 1048576;
    if (mb > MAX_MB) { toast(file.name + ' is too big (' + mb.toFixed(0) + ' MB). The limit is ' + MAX_MB + ' MB.', 'error', 4000); return null; }
    if (mb > WARN_MB) toast(file.name + ' is ' + mb.toFixed(0) + ' MB. Large files load slowly for readers.', '', 4000);
    var m = file.name.match(/\.([a-z0-9]+)$/i);
    var ext = m ? m[1].toLowerCase() : (folder === 'music' ? 'mp3' : 'png');
    var p = '/assets/' + folder + '/' + slugify(file.name.replace(/\.[^.]+$/, '')) + '-' + Date.now().toString(36) + '.' + ext;
    pending[p] = { file: file, url: URL.createObjectURL(file), done: false };
    return p;
  }
  function mediaUrl(src) {
    if (!src) return '';
    if (pending[src]) return pending[src].url;
    if (/^(https?:|data:|blob:)/.test(src) || src.indexOf('//') === 0) return src;
    return BASE + (src.charAt(0) === '/' ? src : '/' + src);
  }

  /* ───────── Router ───────── */
  var dirty = false, lastHash = location.hash;
  function route() {
    auth = loadAuth();
    if (!auth) return showLogin();
    var h = location.hash;
    if (h.indexOf('#edit=') === 0) openEditor(decodeURIComponent(h.slice(6)));
    else if (h === '#new') openEditor(null);
    else if (h === '#comments') showComments();
    else showList();
  }
  window.addEventListener('hashchange', function () {
    if (dirty && !confirm('You have unsaved changes. Leave without saving?')) {
      history.replaceState(null, '', lastHash || location.pathname);
      return;
    }
    dirty = false; lastHash = location.hash; route();
  });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  $('#signOut').addEventListener('click', function () {
    if (!dirty || confirm('Discard unsaved changes and sign out?')) { dirty = false; signOut(); }
  });
  $('#navPosts').addEventListener('click', function (e) { e.preventDefault(); location.hash = '#posts'; });
  $('#backBtn').addEventListener('click', function (e) { e.preventDefault(); location.hash = '#posts'; });

  /* ───────── Login ───────── */
  function showLogin() {
    showView('viewLogin');
    var guess = (CFG.repository || '').split('/');
    if (!guess[0]) {
      var host = location.hostname.match(/^([^.]+)\.github\.io$/i);
      if (host) {
        guess[0] = host[1];
        guess[1] = BASE ? BASE.replace(/^\//, '').split('/')[0] : location.hostname;
      }
    }
    if (guess[0] && !$('#lgOwner').value) $('#lgOwner').value = guess[0];
    if (guess[1] && !$('#lgRepo').value) $('#lgRepo').value = guess[1];
  }
  $('#loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('#lgError'), btn = $('#lgSubmit');
    err.hidden = true; btn.disabled = true; btn.textContent = 'Connecting…';
    auth = {
      owner: $('#lgOwner').value.trim(),
      repo: $('#lgRepo').value.trim().replace(/\.git$/, ''),
      token: $('#lgToken').value.trim()
    };
    try {
      var info = await gh(repo());
      if (info.permissions && !info.permissions.push) throw new Error('This token can read the repository but cannot write to it. Give it "Contents: Read and write" permission.');
      auth.branch = info.default_branch || 'main';
      saveAuth(auth, $('#lgRemember').checked);
      $('#lgToken').value = '';
      toast('Connected. Welcome back!');
      route();
    } catch (ex) {
      auth = null;
      err.textContent = ex.status === 404
        ? 'Repository not found. Check the username and repository name, and make sure the token has access to this repository.'
        : ex.message;
      err.hidden = false;
    } finally {
      btn.disabled = false; btn.textContent = 'Connect';
    }
  });

  /* ───────── Post list ───────── */
  var posts = [];
  async function loadPosts() {
    var items;
    try { items = await gh(repo() + '/contents/_posts?ref=' + encodeURIComponent(auth.branch)); }
    catch (e) { if (e.status === 404) items = []; else throw e; }
    items = items.filter(function (i) { return i.type === 'file' && /\.(md|markdown|html)$/i.test(i.name); });
    posts = await Promise.all(items.map(async function (i) {
      var blob = await gh(repo() + '/git/blobs/' + i.sha);
      var parsed = parsePost(b64dec(blob.content));
      return { path: i.path, name: i.name, sha: i.sha, fm: parsed.fm, body: parsed.body, date: parseDate(parsed.fm.date, i.name) };
    }));
    posts.sort(function (a, b) { return b.date - a.date; });
    return posts;
  }

  async function showList() {
    showView('viewList');
    var box = $('#postList');
    box.innerHTML = '<p class="loading">Loading posts…</p>';
    try {
      await loadPosts();
      renderList();
    } catch (e) {
      if (e.status === 401) { toast(e.message, 'error', 4000); return signOut(); }
      box.innerHTML = '<div class="empty-state"><h2>Could not load posts</h2><p>' + esc(e.message) + '</p></div>';
    }
  }

  function renderList() {
    var q = ($('#listSearch').value || '').toLowerCase().trim();
    var list = posts.filter(function (p) {
      return !q || (String(p.fm.title || '') + ' ' + normTags(p.fm.tags).join(' ')).toLowerCase().indexOf(q) > -1;
    });
    var drafts = posts.filter(function (p) { return p.fm.published === false; }).length;
    $('#listCount').textContent = posts.length + ' post' + (posts.length === 1 ? '' : 's') + (drafts ? ' · ' + drafts + ' draft' + (drafts === 1 ? '' : 's') : '');
    var box = $('#postList');
    if (!posts.length) {
      box.innerHTML = '<div class="empty-state"><h2>No posts yet</h2><p>Your first post will appear here.</p><p><a class="btn primary" href="#new">Write your first post</a></p></div>';
      return;
    }
    if (!list.length) { box.innerHTML = '<p class="loading">No posts match “' + esc(q) + '”.</p>'; return; }
    box.innerHTML = list.map(function (p) {
      var title = p.fm.title || slugFromName(p.name);
      var tracks = normTracks(p.fm.music);
      var bits = [];
      if (p.fm.published === false) bits.push('<span class="draft">Draft</span>');
      if (tracks.length) bits.push('Soundtrack' + (tracks.length > 1 ? ' (' + tracks.length + ' tracks)' : ''));
      var tags = normTags(p.fm.tags);
      if (tags.length) bits.push(esc(tags.join(', ')));
      return '<div class="post-row" data-path="' + esc(p.path) + '">' +
        '<time>' + p.date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) + '</time>' +
        '<div class="row-main"><p class="row-title">' + esc(title) + '</p>' +
          (bits.length ? '<p class="row-meta">' + bits.join('<span class="sep">·</span>') + '</p>' : '') + '</div>' +
        '<div class="row-actions">' +
          (p.fm.published === false ? '' : '<a class="text-btn" href="' + esc(liveUrl(p)) + '" data-fresh="' + esc(liveUrl(p)) + '" target="_blank" rel="noopener" data-stop>View</a>') +
          '<button type="button" class="btn" data-edit>Edit</button>' +
        '</div></div>';
    }).join('');
  }
  $('#listSearch').addEventListener('input', renderList);
  $('#postList').addEventListener('click', function (e) {
    if (e.target.closest('[data-stop]')) return;
    var row = e.target.closest('.post-row');
    if (row) location.hash = '#edit=' + encodeURIComponent(row.dataset.path);
  });

  /* ───────── Editor ───────── */
  var cur = null; // { path, name, isNew, origFm }
  var tracks = [], cover = '';
  var el = {
    title: $('#edTitle'), desc: $('#edDesc'), body: $('#edBody'), preview: $('#edPreview'),
    date: $('#edDate'), published: $('#edPublished'), tags: $('#edTags'),
    status: $('#edStatus'), save: $('#saveBtn'), del: $('#deleteBtn')
  };

  async function openEditor(path) {
    showView('viewEditor');
    var post = null;
    if (path) {
      post = posts.filter(function (p) { return p.path === path; })[0];
      if (!post) {
        el.status.textContent = 'Loading…';
        try {
          var f = await gh(repo() + '/contents/' + encPath(path) + '?ref=' + encodeURIComponent(auth.branch));
          var parsed = parsePost(b64dec(f.content));
          post = { path: path, name: f.name, sha: f.sha, fm: parsed.fm, body: parsed.body, date: parseDate(parsed.fm.date, f.name) };
        } catch (e) {
          toast(e.status === 404 ? 'That post no longer exists.' : e.message, 'error', 4000);
          location.hash = '#posts';
          return;
        }
      }
    }
    cur = post
      ? { path: post.path, name: post.name, isNew: false, origFm: post.fm }
      : { path: null, name: null, isNew: true, origFm: {} };
    var fm = cur.origFm;
    el.title.value = fm.title || '';
    el.desc.value = fm.description || '';
    el.body.value = post ? post.body : '';
    el.date.value = toInputDate(post ? post.date : new Date());
    el.published.checked = fm.published !== false;
    el.tags.value = normTags(fm.tags).join(', ');
    cover = fm.cover || '';
    tracks = normTracks(fm.music);
    renderCover(); renderTracks(); renderPreview();
    el.del.hidden = cur.isNew;
    updateSaveLabel();
    [el.title, el.desc, el.body].forEach(autoGrow);
    setDirty(false);
    if (cur.isNew) el.title.focus();
  }

  function setDirty(v) {
    dirty = v;
    el.status.classList.toggle('dirty', v);
    el.status.textContent = v ? 'Unsaved changes' : (cur && !cur.isNew ? 'All changes saved' : 'New post');
  }
  function updateSaveLabel() {
    el.save.textContent = el.published.checked ? (cur && !cur.isNew ? 'Update' : 'Publish') : 'Save draft';
  }

  [el.title, el.desc].forEach(function (t) {
    t.addEventListener('input', function () { autoGrow(t); setDirty(true); });
    t.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); (t === el.title ? el.desc : el.body).focus(); }
    });
  });
  el.body.addEventListener('input', function () { autoGrow(el.body); setDirty(true); schedulePreview(); });
  [el.date, el.tags].forEach(function (t) { t.addEventListener('input', function () { setDirty(true); }); });
  el.published.addEventListener('change', function () { updateSaveLabel(); setDirty(true); });
  window.addEventListener('resize', function () { if (!$('#viewEditor').hidden) [el.title, el.desc, el.body].forEach(autoGrow); });

  /* Preview */
  var previewTimer;
  function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(renderPreview, 150); }
  function renderPreview() {
    var md = el.body.value;
    el.preview.innerHTML = md.trim() ? marked.parse(md) : '';
    $$('img', el.preview).forEach(function (img) { img.src = mediaUrl(img.getAttribute('src')); });
    $$('a', el.preview).forEach(function (a) { a.target = '_blank'; a.rel = 'noopener'; });
    var words = (md.match(/\S+/g) || []).length;
    $('#wordCount').textContent = words + ' word' + (words === 1 ? '' : 's') + ' · ' + (Math.floor(words / 200) + 1) + ' min read';
  }
  $('#modeTabs').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    $$('#modeTabs button').forEach(function (x) { x.classList.toggle('active', x === b); });
    $('#edPanes').className = 'ed-panes mode-' + b.dataset.mode;
    renderPreview(); autoGrow(el.body);
  });

  /* Markdown toolbar */
  function insert(before, after, placeholder, block) {
    var ta = el.body, s = ta.selectionStart, e = ta.selectionEnd;
    var sel = ta.value.slice(s, e) || placeholder || '';
    if (block && s > 0 && ta.value.charAt(s - 1) !== '\n') before = '\n' + before;
    ta.focus();
    ta.setSelectionRange(s, e);
    var text = before + sel + after;
    if (!document.execCommand || !document.execCommand('insertText', false, text)) ta.setRangeText(text, s, e, 'end');
    var start = s + before.length;
    ta.setSelectionRange(start, start + sel.length);
    autoGrow(ta); setDirty(true); schedulePreview();
  }
  var CMDS = {
    bold: ['**', '**', 'bold text'], italic: ['*', '*', 'italic text'],
    h2: ['## ', '', 'Heading', true], h3: ['### ', '', 'Subheading', true],
    quote: ['> ', '', 'A memorable line', true], ul: ['- ', '', 'List item', true], ol: ['1. ', '', 'List item', true],
    link: ['[', '](https://)', 'link text'], hr: ['\n---\n\n', '', '', true]
  };
  $('#toolbar').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cmd === 'image') return $('#imgFile').click();
    var c = CMDS[b.dataset.cmd]; insert(c[0], c[1], c[2], c[3]);
  });
  el.body.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    var k = e.key.toLowerCase();
    if (k === 'b') { e.preventDefault(); insert('**', '**', 'bold text'); }
    if (k === 'i') { e.preventDefault(); insert('*', '*', 'italic text'); }
    if (k === 'k') { e.preventDefault(); insert('[', '](https://)', 'link text'); }
  });

  /* Images inside the post body */
  function insertImages(files) {
    Array.prototype.forEach.call(files, function (f) {
      if (!/^image\//.test(f.type)) return;
      var p = addPending(f, 'images');
      if (p) insert('\n![', '](' + p + ')\n', f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), true);
    });
  }
  $('#imgFile').addEventListener('change', function () { insertImages(this.files); this.value = ''; });
  el.body.addEventListener('paste', function (e) {
    var files = e.clipboardData && e.clipboardData.files;
    if (files && files.length) { e.preventDefault(); insertImages(files); }
  });
  dropZone(el.body, function (files) { insertImages(files); });

  function dropZone(node, onFiles) {
    node.addEventListener('dragover', function (e) { e.preventDefault(); node.classList.add('dragover'); });
    node.addEventListener('dragleave', function () { node.classList.remove('dragover'); });
    node.addEventListener('drop', function (e) {
      e.preventDefault(); node.classList.remove('dragover');
      if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
    });
  }

  /* Cover image */
  function renderCover() {
    var img = $('#coverImg');
    img.hidden = !cover; $('#coverEmpty').hidden = !!cover; $('#coverRemove').hidden = !cover;
    $('#coverBox').classList.toggle('has-img', !!cover);
    if (cover) img.src = mediaUrl(cover); else img.removeAttribute('src');
  }
  function setCover(files) {
    var f = Array.prototype.filter.call(files, function (x) { return /^image\//.test(x.type); })[0];
    if (!f) return toast('Please choose an image file.', 'error');
    var p = addPending(f, 'images');
    if (p) { cover = p; renderCover(); setDirty(true); }
  }
  $('#coverBox').addEventListener('click', function () { $('#coverFile').click(); });
  $('#coverBox').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#coverFile').click(); } });
  $('#coverFile').addEventListener('change', function () { if (this.files.length) setCover(this.files); this.value = ''; });
  dropZone($('#coverBox'), setCover);
  $('#coverRemove').addEventListener('click', function () { cover = ''; renderCover(); setDirty(true); });

  /* Soundtrack */
  function renderTracks() {
    var box = $('#trackList');
    box.innerHTML = tracks.map(function (t, i) {
      var name = t.src.split('/').pop();
      return '<div class="track" data-i="' + i + '">' +
        '<div class="track-head"><span class="name" title="' + esc(t.src) + '">' + esc(name) + (pending[t.src] && !pending[t.src].done ? ' (not uploaded yet)' : '') + '</span>' +
          (i > 0 ? '<button type="button" data-act="up" title="Move up">↑</button>' : '') +
          '<button type="button" data-act="remove" title="Remove">✕</button></div>' +
        '<input data-f="title" placeholder="Song title" value="' + esc(t.title) + '">' +
        '<input data-f="artist" placeholder="Artist (optional)" value="' + esc(t.artist) + '">' +
        '<audio controls preload="none" src="' + esc(mediaUrl(t.src)) + '"></audio>' +
      '</div>';
    }).join('');
  }
  function addTracks(files) {
    Array.prototype.forEach.call(files, function (f) {
      if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|aac|ogg|oga|wav|flac|webm)$/i.test(f.name)) {
        return toast(f.name + ' is not an audio file.', 'error');
      }
      var p = addPending(f, 'music');
      if (p) tracks.push({ src: p, title: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), artist: '' });
    });
    renderTracks(); setDirty(true);
  }
  $('#trackDrop').addEventListener('click', function () { $('#trackFile').click(); });
  $('#trackDrop').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#trackFile').click(); } });
  $('#trackFile').addEventListener('change', function () { if (this.files.length) addTracks(this.files); this.value = ''; });
  dropZone($('#trackDrop'), addTracks);
  $('#addTrackUrl').addEventListener('click', function () {
    var url = prompt('Paste a direct link to an audio file (ending in .mp3, .m4a, …):');
    if (!url) return;
    url = url.trim();
    if (!/^https?:\/\//.test(url)) return toast('That doesn’t look like a web link.', 'error');
    tracks.push({ src: url, title: '', artist: '' }); renderTracks(); setDirty(true);
  });
  $('#trackList').addEventListener('input', function (e) {
    var row = e.target.closest('.track'); if (!row || !e.target.dataset.f) return;
    tracks[+row.dataset.i][e.target.dataset.f] = e.target.value; setDirty(true);
  });
  $('#trackList').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]'); if (!b) return;
    var i = +b.closest('.track').dataset.i;
    if (b.dataset.act === 'remove') tracks.splice(i, 1);
    if (b.dataset.act === 'up') tracks.splice(i - 1, 0, tracks.splice(i, 1)[0]);
    renderTracks(); setDirty(true);
  });

  /* Save */
  function buildFrontMatter() {
    var known = ['title', 'date', 'description', 'tags', 'cover', 'music', 'published', 'layout'];
    var fm = {};
    if (cur.origFm.layout) fm.layout = cur.origFm.layout;
    fm.title = el.title.value.trim();
    fm.date = toJekyllDate(new Date(el.date.value || Date.now()));
    if (el.desc.value.trim()) fm.description = el.desc.value.trim();
    var tags = el.tags.value.split(',').map(function (t) { return t.trim().replace(/^#/, '').replace(/\s+/g, '-'); }).filter(Boolean);
    if (tags.length) fm.tags = tags;
    if (cover) fm.cover = cover;
    var t = tracks.map(function (x) {
      var o = { src: x.src };
      if (x.title.trim()) o.title = x.title.trim();
      if (x.artist.trim()) o.artist = x.artist.trim();
      return o;
    });
    if (t.length) fm.music = t.length === 1 ? t[0] : t;
    if (!el.published.checked) fm.published = false;
    Object.keys(cur.origFm).forEach(function (k) { if (known.indexOf(k) < 0) fm[k] = cur.origFm[k]; });
    return fm;
  }

  function newPath(fm) {
    var d = new Date(el.date.value || Date.now());
    var prefix = '_posts/' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '-';
    var base = slugify(fm.title), slug = base, n = 2;
    var taken = function (s) { return posts.some(function (p) { return slugFromName(p.name) === s; }); };
    while (taken(slug)) slug = base + '-' + n++;
    return prefix + slug + '.md';
  }

  var saving = false;
  async function save() {
    if (saving) return;
    if (!el.title.value.trim()) { toast('Give your post a title first.', 'error'); el.title.focus(); return; }
    if (!el.body.value.trim()) { toast('Your post is empty. Write something first!', 'error'); el.body.focus(); return; }
    saving = true; el.save.disabled = true;
    var label = el.save.textContent; el.save.textContent = 'Saving…';
    try {
      if (cur.isNew && !posts.length) { try { await loadPosts(); } catch (e) { /* ignore */ } }
      var fm = buildFrontMatter();
      var path = cur.path || newPath(fm);
      var text = serialize(fm, el.body.value);
      var uploads = Object.keys(pending).filter(function (p) { return !pending[p].done && text.indexOf(p) > -1; });
      var changes = [];
      for (var i = 0; i < uploads.length; i++) {
        el.save.textContent = 'Uploading ' + (i + 1) + '/' + uploads.length + '…';
        changes.push({ path: uploads[i].slice(1), content: await fileB64(pending[uploads[i]].file) });
      }
      el.save.textContent = 'Publishing…';
      changes.push({ path: path, content: b64enc(text) });
      var done = await commit((cur.isNew ? 'New post: ' : 'Update post: ') + fm.title, changes);
      uploads.forEach(function (p) { pending[p].done = true; });

      var name = path.split('/').pop();
      var saved = { path: path, name: name, fm: fm, body: el.body.value, date: new Date(el.date.value) };
      posts = posts.filter(function (p) { return p.path !== path; }).concat([saved]).sort(function (a, b) { return b.date - a.date; });
      cur.path = path; cur.name = name; cur.isNew = false; cur.origFm = fm;
      el.del.hidden = false;
      lastHash = '#edit=' + encodeURIComponent(path);
      history.replaceState(null, '', lastHash);
      setDirty(false); updateSaveLabel(); renderTracks();
      toast(fm.published === false ? 'Draft saved.' : 'Saved. Your site is updating…');
      watchDeploy(done, fm.published === false ? null : liveUrl(saved));
    } catch (e) {
      if (e.status === 401) { toast(e.message, 'error', 5000); }
      else if (e.status === 409 || e.status === 422) toast('Someone else changed the blog at the same moment. Please try again.', 'error', 5000);
      else toast('Could not save: ' + e.message, 'error', 5000);
      el.save.textContent = label;
    } finally {
      saving = false; el.save.disabled = false;
      if (el.save.textContent.indexOf('…') > -1) updateSaveLabel();
    }
  }
  el.save.addEventListener('click', save);
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !$('#viewEditor').hidden) { e.preventDefault(); save(); }
  });

  /* Delete */
  el.del.addEventListener('click', async function () {
    if (!cur || cur.isNew) return;
    if (!confirm('Delete “' + (el.title.value || 'this post') + '” permanently? This removes it from your site.')) return;
    el.del.disabled = true; el.del.textContent = 'Deleting…';
    try {
      var gone = await commit('Delete post: ' + (el.title.value || cur.name), [{ path: cur.path, content: null }]);
      posts = posts.filter(function (p) { return p.path !== cur.path; });
      dirty = false;
      toast('Post deleted. Your site is updating…');
      watchDeploy(gone, null);
      location.hash = '#posts';
    } catch (e) {
      toast('Could not delete: ' + e.message, 'error', 5000);
    } finally {
      el.del.disabled = false; el.del.textContent = 'Delete';
    }
  });

  /* Publish status: watch the live site until GitHub Pages has deployed this change.
     The site is on the same address as this page, so its Last-Modified header can be read. */
  var watchId = 0;
  function setDeploy(state, html) {
    var d = $('#deployStatus');
    d.hidden = false; d.className = 'deploy ' + state;
    d.innerHTML = '<span class="dot"></span>' + html;
  }
  async function watchDeploy(commitObj, url) {
    var id = ++watchId, start = Date.now();
    var since = new Date((commitObj.committer && commitObj.committer.date) || Date.now()).getTime();
    var target = url || (BASE + '/');
    var link = function (label) { return ' <a href="' + esc(target) + '" data-fresh="' + esc(target) + '" target="_blank" rel="noopener">' + label + '</a>'; };
    setDeploy('building', 'Publishing to your site…');
    while (Date.now() - start < 4 * 60000) {
      await sleep(5000);
      if (id !== watchId) return;
      try {
        var res = await fetch(fresh(BASE + '/'), { method: 'HEAD', cache: 'no-store' });
        var lm = Date.parse(res.headers.get('Last-Modified') || '');
        if (lm && lm >= since - 2000) {
          setDeploy('live', 'Live on your site.' + (url ? link('View post') : ''));
          toast('Your site is up to date.');
          return;
        }
      } catch (e) { /* offline or not on GitHub Pages: keep waiting */ }
    }
    setDeploy('error', 'Still publishing. <a href="https://github.com/' + esc(auth.owner) + '/' + esc(auth.repo) + '/actions" target="_blank" rel="noopener">Check progress on GitHub</a>');
  }

  /* ───────── Comments moderation ───────── */
  var MOD_KEY = 'blog-mod';
  function modRpc(fn, args) {
    var key = CFG.supabaseKey, headers = { 'Content-Type': 'application/json', apikey: key };
    if (!/^sb_/.test(key)) headers.Authorization = 'Bearer ' + key;
    return fetch(String(CFG.supabaseUrl).replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: headers, body: JSON.stringify(args) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.message) || 'Request failed');
          return j;
        });
      });
  }
  function showComments() {
    showView('viewComments');
    var configured = CFG.supabaseUrl && CFG.supabaseKey;
    $('#modSetup').hidden = !!configured;
    $('#modList').innerHTML = '';
    if (!configured) { $('#modForm').hidden = true; $('#modLock').hidden = true; return; }
    var pass = sessionStorage.getItem(MOD_KEY);
    if (!pass) { $('#modForm').hidden = false; $('#modLock').hidden = true; $('#modPass').focus(); return; }
    loadComments(pass);
  }
  function loadComments(pass) {
    $('#modForm').hidden = true; $('#modLock').hidden = false;
    var box = $('#modList');
    box.innerHTML = '<p class="loading">Loading comments…</p>';
    modRpc('recent_comments', { p_password: pass }).then(function (rows) {
      sessionStorage.setItem(MOD_KEY, pass);
      if (!rows.length) { box.innerHTML = '<div class="empty-state"><h2>No comments yet</h2><p>New comments from readers will show up here.</p></div>'; return; }
      var titles = {};
      posts.forEach(function (p) { titles['/posts/' + (p.fm.slug || slugFromName(p.name)) + '/'] = p.fm.title; });
      box.innerHTML = rows.map(function (c) {
        return '<div class="mod-row-item" data-id="' + esc(c.id) + '">' +
          '<div class="mod-main"><p class="mod-head"><strong>' + esc(c.name) + '</strong> on <a href="' + esc(BASE + c.post) + '" data-fresh="' + esc(BASE + c.post) + '" target="_blank" rel="noopener">' + esc(titles[c.post] || c.post) + '</a>' +
          '<span class="muted"> · ' + esc(new Date(c.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })) + '</span></p>' +
          '<p class="mod-body">' + esc(c.body) + '</p></div>' +
          '<button type="button" class="btn danger" data-del>Delete</button></div>';
      }).join('');
    }).catch(function (e) {
      sessionStorage.removeItem(MOD_KEY);
      box.innerHTML = '';
      $('#modForm').hidden = false; $('#modLock').hidden = true;
      $('#modError').textContent = e.message; $('#modError').hidden = false;
    });
  }
  $('#modForm').addEventListener('submit', function (e) {
    e.preventDefault();
    $('#modError').hidden = true;
    loadComments($('#modPass').value);
    $('#modPass').value = '';
  });
  $('#modLock').addEventListener('click', function () { sessionStorage.removeItem(MOD_KEY); showComments(); });
  $('#modList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-del]'); if (!b) return;
    var row = b.closest('.mod-row-item');
    if (!confirm('Delete this comment? This can\'t be undone.')) return;
    b.disabled = true; b.textContent = 'Deleting…';
    modRpc('delete_comment', { p_id: +row.dataset.id, p_password: sessionStorage.getItem(MOD_KEY) || '' })
      .then(function () { row.remove(); toast('Comment deleted.'); if (!$('#modList').children.length) showComments(); })
      .catch(function (err) { b.disabled = false; b.textContent = 'Delete'; toast(err.message, 'error', 4000); });
  });
  $('#navComments').addEventListener('click', function (e) { e.preventDefault(); location.hash = '#comments'; });

  route();
})();
