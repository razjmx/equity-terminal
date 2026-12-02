// account.js - personal login and settings sync using Supabase's REST API (plain fetch, no libraries, no CDN).
// Your saved settings (DCF assumptions, quant weights, screener filters, theme, last tabs) are stored per user and follow you across devices.
// Needs: a Supabase project with the table and policy in SETUP-LOGIN.md, public sign-ups switched off, and one user you created.
(function () {
  const C = window.ACCOUNT_CFG || {};
  const btn = document.getElementById('acct');
  if (!C.url || !C.key) { window.TL_AUTH = { gate: false, in: () => true }; if (btn) btn.style.display = 'none'; return; }
  // gate: while signed out, the quant / order-flow / valuation pages are locked (app.js reads this)
  const GATE = C.gate === true; // set gate: true in config.js to lock the quant / order-flow / valuation pages for signed-out visitors
  window.TL_AUTH = { gate: GATE, in: () => !!sess };
  const URL_ = C.url.replace(/\/+$/, ''), SK = 'tl_session', MK = 'tl_sync_meta';
  const skip = k => !k || k.indexOf('tl_') !== 0 || k === SK || k === MK;
  const ls = { get: k => { try { return localStorage.getItem(k) } catch (e) { return null } }, set: (k, v) => { try { Storage.prototype._set.call(localStorage, k, v) } catch (e) { } }, del: k => { try { localStorage.removeItem(k) } catch (e) { } } };
  const J = s => { try { return JSON.parse(s) } catch (e) { return null } };
  let sess = J(ls.get(SK)), meta = J(ls.get(MK)) || {}, timer = null, busy = false, note = '';
  // stamp every settings write with a time so the newer side wins on sync
  if (!Storage.prototype._set) {
    Storage.prototype._set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      Storage.prototype._set.call(this, k, v);
      if (this === window.localStorage && !skip(k)) { meta[k] = Date.now(); Storage.prototype._set.call(localStorage, MK, JSON.stringify(meta)); schedule(); }
    };
  }
  const hdr = tok => {
    const h = { apikey: C.key, 'Content-Type': 'application/json' };
    // sb_publishable_ keys are not JWTs: send them only as apikey, never as a Bearer token
    if (tok) h.Authorization = 'Bearer ' + tok;
    else if (/^eyJ/.test(C.key)) h.Authorization = 'Bearer ' + C.key;
    return h;
  };
  async function auth(path, body) {
    const r = await fetch(URL_ + '/auth/v1/' + path, { method: 'POST', headers: hdr(), body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.msg || j.message || 'Sign-in failed (' + r.status + ')');
    return j;
  }
  function keep(j) {
    sess = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000 - 60000, user: { id: j.user.id, email: j.user.email, name: (j.user.user_metadata && j.user.user_metadata.name) || '' } };
    ls.set(SK, JSON.stringify(sess));
  }
  async function token() {
    if (!sess) return null;
    if (Date.now() < sess.expires_at) return sess.access_token;
    try { keep(await auth('token?grant_type=refresh_token', { refresh_token: sess.refresh_token })); return sess.access_token; }
    catch (e) { sess = null; ls.del(SK); paint(); return null; }
  }
  const mine = () => { const o = {}; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!skip(k)) o[k] = { v: localStorage.getItem(k), t: meta[k] || 0 }; } } catch (e) { } return o; };
  async function sync(first) {
    if (busy || !sess) return false; busy = true; let reload = false;
    try {
      const tk = await token(); if (!tk) return false;
      const g = await fetch(URL_ + '/rest/v1/user_data?select=data&user_id=eq.' + sess.user.id, { headers: hdr(tk) });
      if (!g.ok) throw new Error('Could not read your data (' + g.status + '). Check the database setup.');
      const rows = await g.json(), remote = (rows[0] && rows[0].data) || {}, local = mine(), merged = {};
      for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
        const a = local[k], b = remote[k];
        if (b && (!a || b.t > a.t)) { merged[k] = b; if (!a || a.v !== b.v) { ls.set(k, b.v); meta[k] = b.t; reload = true; } }
        else merged[k] = a;
      }
      ls.set(MK, JSON.stringify(meta));
      const p = await fetch(URL_ + '/rest/v1/user_data?on_conflict=user_id', { method: 'POST', headers: { ...hdr(tk), Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ user_id: sess.user.id, data: merged, updated_at: new Date().toISOString() }) });
      if (!p.ok) throw new Error('Could not save your data (' + p.status + ').');
      note = 'Synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) { note = e.message; }
    finally { busy = false; paint(); }
    if (reload && first) { location.reload(); }
    return true;
  }
  function schedule() { if (!sess) return; clearTimeout(timer); timer = setTimeout(() => sync(false), 2500); }
  // ---- sign up / sign in screens ----
  const ui = { m: 'in', how: 'pw', step: 'form', kind: 'email', email: '', name: '' };
  function outHtml(esc) {
    const open = GATE ? '' : '<p class="acopen"><b>Open for testing.</b> No login needed: every page is open to you. An account only saves your settings across devices. Suggestions are welcome through <a href="mailto:the.analyst.cave@gmail.com?subject=Analyst%20Cave%20feedback">Contact us</a>.</p>';
    const err = '<p class="acerr" id="acerr">' + esc(note) + '</p>';
    if (ui.step === 'code') {
      return open + '<p class="acm" style="font-size:13px">We sent a 6-digit code to <b>' + esc(ui.email) + '</b>. It can take a minute; check spam too.</p>'
        + '<form id="accode"><label>Code<input id="accv" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required></label>' + err + '<button class="primary" type="submit">Verify</button></form>'
        + '<p class="acm"><a href="#" id="acback">Back</a> · <a href="#" id="acresend">Send a new code</a></p>'
        + (ui.kind === 'signup' ? '<p class="acm">No code? You may already have an account. Go back and use Sign in.</p>' : '');
    }
    const tabs = '<div class="actabs"><button type="button" data-m="in" class="' + (ui.m === 'in' ? 'on' : '') + '">Sign in</button><button type="button" data-m="up" class="' + (ui.m === 'up' ? 'on' : '') + '">Create account</button></div>';
    if (ui.m === 'up') {
      return open + tabs + '<form id="acup"><label>Name<input id="acnm" autocomplete="name" required></label><label>Email<input id="acem" type="email" autocomplete="username" required></label>'
        + '<label>Password<input id="acpw" type="password" autocomplete="new-password" minlength="8" required></label><p class="acm">At least 8 characters. We email you a 6-digit code to confirm your address.</p>' + err + '<button class="primary" type="submit">Create account</button></form>';
    }
    const how = '<div class="acsub"><button type="button" data-h="pw" class="' + (ui.how === 'pw' ? 'on' : '') + '">Password</button><button type="button" data-h="code" class="' + (ui.how === 'code' ? 'on' : '') + '">Email me a code</button></div>';
    return open + tabs + how + (ui.how === 'pw'
      ? '<form id="acform"><label>Email<input id="acem" type="email" autocomplete="username" required></label><label>Password<input id="acpw" type="password" autocomplete="current-password" required></label>' + err + '<button class="primary" type="submit">Sign in</button></form><p class="acm">Forgot your password? Use <b>Email me a code</b>.</p>'
      : '<form id="acsend"><label>Email<input id="acem" type="email" autocomplete="username" required></label><p class="acm">We send a 6-digit code. No password needed.</p>' + err + '<button class="primary" type="submit">Send code</button></form>');
  }
  function bindOut() {
    const q = s => box.querySelector(s), E = () => q('#acerr') || { textContent: '' };
    box.querySelectorAll('.actabs button').forEach(b => b.onclick = () => { ui.m = b.dataset.m; ui.step = 'form'; note = ''; paint(); });
    box.querySelectorAll('.acsub button').forEach(b => b.onclick = () => { ui.how = b.dataset.h; note = ''; paint(); });
    const em = q('#acem'); if (em) { em.value = ui.email; em.oninput = () => { ui.email = em.value.trim(); }; }
    const nm = q('#acnm'); if (nm) { nm.value = ui.name; nm.oninput = () => { ui.name = nm.value.trim(); }; }
    const done = async () => { ui.step = 'form'; note = ''; await sync(true); paint(); if (box) box.hidden = true; };
    const f = q('#acform'); if (f) f.onsubmit = async e => { e.preventDefault(); E().textContent = 'Signing in…';
      try { keep(await auth('token?grant_type=password', { email: ui.email, password: q('#acpw').value })); await done(); } catch (x) { E().textContent = x.message; } };
    const up = q('#acup'); if (up) up.onsubmit = async e => { e.preventDefault(); E().textContent = 'Creating your account…';
      try { await auth('signup', { email: ui.email, password: q('#acpw').value, data: { name: ui.name } }); ui.step = 'code'; ui.kind = 'signup'; note = ''; paint(); } catch (x) { E().textContent = x.message; } };
    const sn = q('#acsend'); if (sn) sn.onsubmit = async e => { e.preventDefault(); E().textContent = 'Sending…';
      try { await auth('otp', { email: ui.email, create_user: false }); ui.step = 'code'; ui.kind = 'email'; note = ''; paint(); } catch (x) { E().textContent = /signups? not allowed|not found/i.test(x.message) ? 'No account with this email. Use Create account.' : x.message; } };
    const cd = q('#accode'); if (cd) cd.onsubmit = async e => { e.preventDefault(); E().textContent = 'Checking…';
      try { keep(await auth('verify', { type: ui.kind, email: ui.email, token: q('#accv').value.trim() })); await done(); } catch (x) { E().textContent = /expired|invalid/i.test(x.message) ? 'That code is wrong or has expired. Send a new one.' : x.message; } };
    const bk = q('#acback'); if (bk) bk.onclick = e => { e.preventDefault(); ui.step = 'form'; note = ''; paint(); };
    const rs = q('#acresend'); if (rs) rs.onclick = async e => { e.preventDefault(); E().textContent = 'Sending a new code…';
      try { if (ui.kind === 'signup') await auth('resend', { type: 'signup', email: ui.email }); else await auth('otp', { email: ui.email, create_user: false }); E().textContent = 'A new code is on its way.'; } catch (x) { E().textContent = x.message; } };
  }
  // ---- UI ----
  let box = null;
  let wasIn = null;
  function paint() {
    const nowIn = !!sess;
    document.body.classList.toggle('tl-out', GATE && !nowIn);
    if (wasIn !== null && wasIn !== nowIn) { try { window.dispatchEvent(new Event('tl-auth')); } catch (e) { } }
    wasIn = nowIn;
    if (btn) { btn.classList.toggle('on', !!sess); btn.title = sess ? 'Signed in as ' + sess.user.email : 'Sign in'; }
    // while the site is open to everyone, tell visitors that no login is needed
    if (btn) {
      let chip = document.getElementById('acchip');
      if (!chip && !GATE) { chip = document.createElement('button'); chip.id = 'acchip'; chip.type = 'button'; chip.className = 'acchip'; chip.innerHTML = '<i></i>Testing · no login needed'; chip.title = 'The site is open to everyone while it is being tested. The sign-in is only for the owner\'s synced settings.'; chip.onclick = () => btn.click(); btn.parentNode.insertBefore(chip, btn); }
      if (chip) chip.hidden = !!sess || GATE;
    }
    if (!box) return;
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    box.querySelector('.acbody').innerHTML = sess
      ? `<p class="acm">Signed in as</p>${sess.user.name ? `<p class="acem" style="font-size:15px">${esc(sess.user.name)}</p>` : ''}<p class="acem"${sess.user.name ? ' style="font-weight:400;color:var(--m)"' : ''}>${esc(sess.user.email)}</p><p class="acm">${esc(note || 'Your settings sync automatically.')}</p><div class="acrow"><button id="acsync">Sync now</button><button id="acout">Sign out</button></div><p class="acm" style="margin-top:12px">Synced: DCF assumptions, quant weights, screener filters, theme and last-used tabs.</p>`
      : outHtml(esc);
    { const bd = box.querySelector('.acbody'), dk = document.documentElement.dataset.theme === 'dark', tp = document.documentElement.dataset.tape === '1';
      const sw = (id, label, on) => '<label class="acsw"><span>' + label + '</span><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><i class="swi"></i></label>';
      bd.insertAdjacentHTML('beforeend', '<div class="acset">' + sw('actheme', 'Dark theme', dk) + sw('actape', 'Moving ticker bar', tp) + '<p class="acm">Ticker bar is off by default to save space. Your choices follow you between devices when you are signed in.</p></div>');
      const th = bd.querySelector('#actheme'); if (th) th.onchange = () => { if (window.TL_setTheme) window.TL_setTheme(th.checked ? 'dark' : 'light'); else { document.documentElement.dataset.theme = th.checked ? 'dark' : 'light'; try { localStorage.setItem('tl_theme', th.checked ? 'dark' : 'light'); } catch (e) { } } };
      const cb = bd.querySelector('#actape'); if (cb) cb.onchange = () => { try { localStorage.setItem('tl_tape', cb.checked ? '1' : '0'); } catch (e) { } document.documentElement.dataset.tape = cb.checked ? '1' : '0'; window.dispatchEvent(new Event('resize')); }; }
    if (!sess) bindOut();
    const s = box.querySelector('#acsync'); if (s) s.onclick = () => { note = 'Syncing…'; paint(); sync(true); };
    const o = box.querySelector('#acout'); if (o) o.onclick = () => { sess = null; ls.del(SK); note = ''; paint(); };
  }
  function open() {
    if (!box) { box = document.createElement('div'); box.id = 'acpanel'; box.innerHTML = '<div class="achead"><b>Account</b><button class="acx" aria-label="Close">×</button></div><div class="acbody"></div>'; document.body.appendChild(box); box.querySelector('.acx').onclick = () => { box.hidden = true; }; document.addEventListener('keydown', e => { if (e.key === 'Escape') box.hidden = true; }); document.addEventListener('pointerdown', e => { if (box && !box.hidden && !box.contains(e.target) && !(btn && btn.contains(e.target))) box.hidden = true; }); }
    box.hidden = false; paint();
  }
  if (btn) btn.onclick = () => { if (box && !box.hidden) box.hidden = true; else open(); };
  paint();
  if (sess) sync(true);
})();
