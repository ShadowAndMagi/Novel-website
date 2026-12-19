/* Shared client logic for static pages: sign-in (6-digit code), comments, reactions, subscribe. */
(function () {
  var SB_URL = 'https://kmlczdtqsvcjffkrvphu.supabase.co';
  var SB_KEY = 'sb_publishable_LBmvnUa8n2c2Txfzb1RYrA_IIYBG-Dp';
  var SITE = 'https://shadowandmagi.github.io/Novel-website';
  var sb = window.supabase.createClient(SB_URL, SB_KEY);
  var user = null, profile = null;

  function esc(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function initials(p) { return p.is_author ? 'S&M' : (p.display_name || '?').split(' ').map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase(); }
  function fmt(iso) { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function $(id) { return document.getElementById(id); }

  /* toast */
  var toastEl = document.createElement('div'); toastEl.className = 'toast'; document.body.appendChild(toastEl);
  function toast(msg, type) { toastEl.textContent = msg; toastEl.className = 'toast show ' + (type || ''); setTimeout(function () { toastEl.classList.remove('show'); }, 3200); }

  /* auth modal */
  var modal = document.createElement('div'); modal.className = 'modal-overlay'; modal.id = 'auth-modal';
  modal.innerHTML = '<div class="modal"><button class="modal-close" id="auth-close">✕</button>' +
    '<h2>Welcome</h2><p class="modal-sub">Enter your email and we\'ll send you a sign-in code.</p>' +
    '<div class="error-msg" id="auth-error"></div>' +
    '<div id="auth-step-1"><div id="auth-name-group" class="form-group" style="display:none"><label>Display name</label><input type="text" id="auth-name" placeholder="How you\'ll appear to others"></div>' +
    '<div class="form-group"><label>Email</label><input type="email" id="auth-email" placeholder="your@email.com"></div>' +
    '<button class="btn-primary wide" id="auth-send">Send code</button>' +
    '<div class="modal-footer" id="auth-toggle">New here? <button id="auth-name-toggle">Set a display name first</button></div></div>' +
    '<div id="auth-step-2" style="display:none"><p class="modal-sub">A 6-digit code was sent to <strong id="auth-email-display"></strong>. Enter it below.</p>' +
    '<div class="form-group"><label>Code</label><input type="text" id="auth-otp" placeholder="123456" maxlength="6" inputmode="numeric" style="font-size:1.4rem;letter-spacing:.3em;text-align:center"></div>' +
    '<button class="btn-primary wide" id="auth-verify">Verify code</button><div class="modal-footer">Wrong email? <button id="auth-back">Go back</button></div></div></div>';
  document.body.appendChild(modal);

  function showErr(m) { var e = $('auth-error'); e.textContent = m; e.classList.add('show'); }
  function resetFlow() { $('auth-step-1').style.display = 'block'; $('auth-step-2').style.display = 'none'; $('auth-error').classList.remove('show'); $('auth-otp').value = ''; }
  function openAuth() { modal.classList.add('open'); resetFlow(); }
  function closeAuth() { modal.classList.remove('open'); }
  $('auth-close').onclick = closeAuth;
  modal.addEventListener('click', function (e) { if (e.target === modal) closeAuth(); });
  $('auth-back').onclick = resetFlow;
  $('auth-name-toggle').onclick = function () {
    var g = $('auth-name-group'), showing = g.style.display !== 'none';
    g.style.display = showing ? 'none' : 'block';
    $('auth-toggle').innerHTML = showing ? 'New here? <button id="auth-name-toggle2">Set a display name first</button>' : 'Display name is optional for existing accounts.';
    var b = $('auth-name-toggle2'); if (b) b.onclick = $('auth-name-toggle').onclick;
  };
  $('auth-send').onclick = async function () {
    var email = $('auth-email').value.trim();
    if (!email) return showErr('Please enter your email.');
    var name = $('auth-name').value.trim();
    var opts = { shouldCreateUser: true }; if (name) opts.data = { display_name: name };
    var r = await sb.auth.signInWithOtp({ email: email, options: opts });
    if (r.error) return showErr(r.error.message);
    $('auth-email-display').textContent = email;
    $('auth-step-1').style.display = 'none'; $('auth-step-2').style.display = 'block';
    toast('Code sent! Check your inbox.', 'success');
  };
  $('auth-verify').onclick = async function () {
    var email = $('auth-email').value.trim(), token = $('auth-otp').value.trim();
    if (token.length < 6) return showErr('Please enter the full 6-digit code.');
    var r = await sb.auth.verifyOtp({ email: email, token: token, type: 'email' });
    if (r.error) return showErr('Invalid or expired code. Try requesting a new one.');
    toast('Signed in!', 'success'); closeAuth();
  };
  $('auth-email').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('auth-send').click(); });
  $('auth-otp').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('auth-verify').click(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeAuth(); });

  /* header auth area */
  function renderNav() {
    var el = $('nav-auth'); if (!el) return;
    if (profile) {
      el.innerHTML = '<span class="avatar-sm" title="' + esc(profile.display_name) + '">' + (profile.avatar_url ? '<img src="' + esc(profile.avatar_url) + '" alt="">' : esc(initials(profile))) + '</span>' +
        (profile.is_author ? '<a href="' + SITE + '/#admin">Admin</a>' : '') + '<button class="btn-ghost" id="signout">Sign out</button>';
      $('signout').onclick = async function () { await sb.auth.signOut(); toast('Signed out.', 'success'); };
    } else {
      el.innerHTML = '<button class="btn-ghost" id="signin">Sign in</button><button class="btn-primary" id="join">Join</button>';
      $('signin').onclick = openAuth; $('join').onclick = openAuth;
    }
  }

  /* comments */
  var sections = [];
  function buildSection(host, novelId, chapterId) {
    var sec = { host: host, novelId: novelId, chapterId: chapterId, sort: 'popular' };
    host.innerHTML = '<h3>' + (chapterId ? 'Chapter discussion' : 'Discussion') + '</h3>' +
      '<div class="comment-sort"><button class="sort-btn active" data-sort="popular">Most agreed</button><button class="sort-btn" data-sort="newest">Newest</button><button class="sort-btn" data-sort="oldest">Oldest</button></div>' +
      '<div class="comment-slot"></div><div class="comments-list"></div>';
    host.querySelectorAll('.sort-btn').forEach(function (b) {
      b.onclick = function () { host.querySelectorAll('.sort-btn').forEach(function (x) { x.classList.remove('active'); }); b.classList.add('active'); sec.sort = b.dataset.sort; loadComments(sec); };
    });
    sections.push(sec); return sec;
  }
  function renderForm(sec) {
    var slot = sec.host.querySelector('.comment-slot');
    if (user) {
      slot.innerHTML = '<div class="comment-form"><textarea rows="3" placeholder="Share your thoughts…"></textarea><div class="comment-form-footer"><button class="btn-primary">Post comment</button></div></div>';
      slot.querySelector('button').onclick = async function () {
        var ta = slot.querySelector('textarea'), body = ta.value.trim(); if (!body) return;
        var p = { user_id: user.id, body: body }; if (sec.novelId) p.novel_id = sec.novelId; if (sec.chapterId) p.chapter_id = sec.chapterId;
        var r = await sb.from('comments').insert(p);
        if (r.error) return toast('Could not post comment.', 'error');
        ta.value = ''; toast('Comment posted.', 'success'); loadComments(sec);
      };
    } else {
      slot.innerHTML = '<div class="login-prompt"><button id="cp-' + Math.random().toString(36).slice(2) + '">Sign in or join free</button> to leave a comment.</div>';
      slot.querySelector('button').onclick = openAuth;
    }
  }
  async function loadComments(sec) {
    var q = sb.from('comments_with_counts').select('*, profiles(display_name, avatar_url, is_author)');
    if (sec.novelId) q = q.eq('novel_id', sec.novelId);
    if (sec.chapterId) q = q.eq('chapter_id', sec.chapterId);
    q = sec.sort === 'popular' ? q.order('agree_count', { ascending: false }) : q.order('created_at', { ascending: sec.sort === 'oldest' });
    var res = await q, list = res.data, mine = {};
    var listEl = sec.host.querySelector('.comments-list');
    if (!list || !list.length) { listEl.innerHTML = '<p class="empty">No comments yet. Be the first to share your thoughts.</p>'; return; }
    if (user) {
      var rr = await sb.from('comment_reactions').select('comment_id, reaction').eq('user_id', user.id).in('comment_id', list.map(function (c) { return c.id; }));
      (rr.data || []).forEach(function (r) { mine[r.comment_id] = r.reaction; });
    }
    listEl.innerHTML = list.map(function (c) {
      var p = c.profiles || { display_name: 'Reader' };
      var canDel = user && (user.id === c.user_id || (profile && profile.is_author));
      return '<div class="comment-card" data-id="' + c.id + '"><div class="comment-header"><span class="avatar-sm sm">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : esc(initials(p))) + '</span>' +
        '<span class="comment-name">' + esc(p.display_name) + '</span>' + (p.is_author ? '<span class="author-badge">Author</span>' : '') + '<span class="comment-time">' + fmt(c.created_at) + '</span></div>' +
        '<div class="comment-body">' + esc(c.body) + '</div><div class="comment-actions">' +
        '<button class="reaction-btn agree ' + (mine[c.id] === 'agree' ? 'active' : '') + '" data-r="agree">✓ Agree <span>' + c.agree_count + '</span></button>' +
        '<button class="reaction-btn disagree ' + (mine[c.id] === 'disagree' ? 'active' : '') + '" data-r="disagree">✗ Disagree <span>' + c.disagree_count + '</span></button>' +
        (canDel ? '<button class="delete-comment-btn" data-del="1">Delete</button>' : '') + '</div></div>';
    }).join('');
    listEl.querySelectorAll('.comment-card').forEach(function (card) {
      var id = card.dataset.id;
      card.querySelectorAll('.reaction-btn').forEach(function (b) {
        b.onclick = async function () {
          if (!user) return openAuth();
          var reaction = b.dataset.r;
          var ex = (await sb.from('comment_reactions').select('*').eq('comment_id', id).eq('user_id', user.id).maybeSingle()).data;
          if (ex) { if (ex.reaction === reaction) await sb.from('comment_reactions').delete().eq('id', ex.id); else await sb.from('comment_reactions').update({ reaction: reaction }).eq('id', ex.id); }
          else await sb.from('comment_reactions').insert({ comment_id: id, user_id: user.id, reaction: reaction });
          loadComments(sec);
        };
      });
      var d = card.querySelector('[data-del]');
      if (d) d.onclick = async function () { if (!confirm('Delete this comment?')) return; await sb.from('comments').delete().eq('id', id); toast('Comment deleted.', 'success'); loadComments(sec); };
    });
  }

  /* subscribe (book page) */
  async function renderSub() {
    var btn = $('sub-btn'); if (!btn) return;
    var on = false;
    if (user) { var r = await sb.from('subscriptions').select('user_id').eq('user_id', user.id).maybeSingle(); on = !!r.data; }
    btn.textContent = on ? '✓ Subscribed' : '☆ Subscribe'; btn.classList.toggle('subscribed', on);
    btn.onclick = async function () {
      if (!user) return openAuth();
      if (on) { await sb.from('subscriptions').delete().eq('user_id', user.id); toast('Unsubscribed', 'success'); }
      else { await sb.from('subscriptions').insert({ user_id: user.id }); toast("Subscribed! You'll hear about new chapters.", 'success'); }
      renderSub();
    };
  }

  function refresh() {
    renderNav(); renderSub();
    sections.forEach(function (s) { renderForm(s); loadComments(s); });
  }
  async function setUser(u) {
    user = u; profile = null;
    if (u) { var r = await sb.from('profiles').select('*').eq('id', u.id).maybeSingle(); profile = r.data; }
    refresh();
  }

  var host = $('comments');
  if (host) { var s = buildSection(host, host.dataset.novel || '', host.dataset.chapter || ''); renderForm(s); loadComments(s); }
  renderNav(); renderSub();
  sb.auth.getSession().then(function (r) { if (r.data.session) setUser(r.data.session.user); });
  sb.auth.onAuthStateChange(function (ev, session) { setUser(session ? session.user : null); });
})();
