/* Likes, comments and sharing at the bottom of each post.
   Likes and comments are stored in Supabase (see supabase/setup.sql);
   without the keys in _config.yml only the Share button shows. */
(function () {
  'use strict';
  var root = document.getElementById('engage');
  if (!root) return;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- Share ---------- */
  var shareBtn = $('shareBtn'), menu = $('shareMenu');
  var setMenu = function (open) {
    if (open) menu.classList.toggle('down', shareBtn.getBoundingClientRect().top < 320); // not enough room above
    menu.hidden = !open; shareBtn.setAttribute('aria-expanded', String(open));
  };
  shareBtn.addEventListener('click', function () {
    var url = $('copyLink').dataset.url;
    if (navigator.share && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      navigator.share({ title: document.title, url: /^http/.test(url) ? url : location.href }).catch(function () {});
      return;
    }
    setMenu(menu.hidden);
  });
  document.addEventListener('click', function (e) { if (!menu.hidden && !e.target.closest('.share-wrap')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a, button')) setTimeout(function () { setMenu(false); }, 150); });

  /* ---------- Likes and comments ---------- */
  var API = (root.dataset.supabaseUrl || '').replace(/\/+$/, '');
  var KEY = root.dataset.supabaseKey || '';
  var POST = root.dataset.post;
  if (!API || !KEY) return;

  var visitor = localStorage.getItem('sideb-visitor');
  if (!visitor) {
    visitor = (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    }));
    localStorage.setItem('sideb-visitor', visitor);
  }

  function rpc(fn, args) {
    var headers = { 'Content-Type': 'application/json', apikey: KEY };
    if (!/^sb_/.test(KEY)) headers.Authorization = 'Bearer ' + KEY; // older "anon" JWT keys
    return fetch(API + '/rest/v1/rpc/' + fn, { method: 'POST', headers: headers, body: JSON.stringify(args) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.message) || 'Something went wrong. Please try again.');
          return j;
        });
      });
  }

  var likeBtn = $('likeBtn'), likeLabel = $('likeLabel');
  var jump = $('commentJump'), commentLabel = $('commentLabel');
  var section = $('comments'), list = $('commentList'), total = $('commentTotal'), empty = $('commentEmpty');
  var form = $('commentForm'), nameIn = $('cName'), bodyIn = $('cBody'), msg = $('commentMsg'), submit = $('commentSubmit');
  var state = { likes: 0, liked: false, comments: [] };

  likeBtn.hidden = false; jump.hidden = false; section.hidden = false;
  nameIn.value = localStorage.getItem('sideb-name') || '';

  function renderLikes() {
    likeBtn.setAttribute('aria-pressed', String(state.liked));
    likeBtn.classList.toggle('liked', state.liked);
    likeLabel.textContent = state.likes ? state.likes + (state.likes === 1 ? ' like' : ' likes') : 'Like';
  }

  var HUES = [350, 218, 36, 168, 262, 12, 196, 328];
  function hue(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return HUES[h % HUES.length]; }
  var rtf = window.Intl && Intl.RelativeTimeFormat ? new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }) : null;
  function ago(iso) {
    var d = new Date(iso), s = (d - Date.now()) / 1000, a = Math.abs(s);
    if (!rtf || a > 60 * 60 * 24 * 30) return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    if (a < 60) return rtf.format(Math.round(s), 'second');
    if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
    if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
    return rtf.format(Math.round(s / 86400), 'day');
  }

  function commentEl(c, fresh) {
    var li = document.createElement('li');
    li.className = 'comment' + (fresh ? ' fresh' : '');
    var av = document.createElement('span');
    av.className = 'comment-avatar';
    av.style.setProperty('--h', hue(c.name));
    av.textContent = c.name.trim().charAt(0).toUpperCase();
    var main = document.createElement('div');
    main.className = 'comment-main';
    var head = document.createElement('p');
    head.className = 'comment-head';
    var who = document.createElement('strong'); who.textContent = c.name;
    var when = document.createElement('time'); when.dateTime = c.created_at; when.textContent = ago(c.created_at);
    when.title = new Date(c.created_at).toLocaleString();
    head.appendChild(who); head.appendChild(when);
    var body = document.createElement('p');
    body.className = 'comment-body';
    body.textContent = c.body;
    main.appendChild(head); main.appendChild(body);
    li.appendChild(av); li.appendChild(main);
    return li;
  }

  function renderComments() {
    var n = state.comments.length;
    total.textContent = n ? '(' + n + ')' : '';
    commentLabel.textContent = n ? n + (n === 1 ? ' comment' : ' comments') : 'Comment';
    empty.hidden = n > 0;
    list.innerHTML = '';
    state.comments.forEach(function (c) { list.appendChild(commentEl(c)); });
  }

  rpc('get_post', { p_post: POST, p_visitor: visitor })
    .then(function (d) {
      state.likes = d.likes || 0; state.liked = !!d.liked; state.comments = d.comments || [];
      renderLikes(); renderComments();
    })
    .catch(function () {
      likeBtn.hidden = true; jump.hidden = true; section.hidden = true; // service unreachable: keep the page clean
    });

  var liking = false;
  likeBtn.addEventListener('click', function () {
    if (liking) return;
    liking = true;
    var before = { likes: state.likes, liked: state.liked };
    state.liked = !state.liked; state.likes += state.liked ? 1 : -1;
    renderLikes();
    if (state.liked) { likeBtn.classList.remove('pop'); void likeBtn.offsetWidth; likeBtn.classList.add('pop'); }
    rpc('toggle_like', { p_post: POST, p_visitor: visitor })
      .then(function (d) { state.likes = d.likes; state.liked = d.liked; renderLikes(); })
      .catch(function () { state.likes = before.likes; state.liked = before.liked; renderLikes(); })
      .then(function () { liking = false; });
  });

  function say(text, bad) { msg.textContent = text; msg.classList.toggle('bad', !!bad); }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var name = nameIn.value.trim(), body = bodyIn.value.trim();
    if (!name) { say('Please enter your name.', true); nameIn.focus(); return; }
    if (body.length < 2) { say('Please write a comment first.', true); bodyIn.focus(); return; }
    submit.disabled = true; submit.textContent = 'Posting…'; say('');
    rpc('add_comment', { p_post: POST, p_name: name, p_body: body, p_trap: $('cTrap').value })
      .then(function (c) {
        localStorage.setItem('sideb-name', name);
        state.comments.push(c);
        renderComments();
        var last = list.lastElementChild;
        if (last) last.classList.add('fresh');
        bodyIn.value = '';
        say('Thanks! Your comment is posted.');
      })
      .catch(function (err) { say(err.message, true); })
      .then(function () { submit.disabled = false; submit.textContent = 'Post comment'; });
  });
  bodyIn.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') form.requestSubmit();
  });
})();
