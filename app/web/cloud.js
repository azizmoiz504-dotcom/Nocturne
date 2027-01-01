/* =========================================================
   Sales catalogue app · the BAM cloud server (API v1, thread "Move BAM data to the cloud")
   Off until the app has the server's address (auth/people.js "cloud", or the owner sets it).
   - sign in with phone + PIN; the token is kept, never the PIN
   - /v1/me when opened and every 60 s online; locked or signed out by the owner = the private data is wiped at once
   - no contact with the server for offline_lock_hours (default 72) = the app locks itself until it is online again
   - customers, balances and prices come ONLY from /v1/sync and /v1/catalog after sign-in (nothing private packed in the app)
   - every write (order, payment, return, location) goes through an outbox with its own cid, so sending twice is safe
   - location: only after the person agreed on our own screen, only while the app is open and in work hours,
     plus one point with every order, payment and return. Never in the background.
   ========================================================= */
(function () {
  'use strict';
  var W = window, N = W.FTNative || null;
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  var K = { url: 'cl-url', dev: 'cl-dev', tok: 'cl-tok', me: 'cl-me', phone: 'cl-phone', seen: 'cl-seen', set: 'cl-set', data: 'cl-data', out: 'cl-out', bad: 'cl-bad', loc: 'cl-loc', ok: 'cl-loc-ok', lock: 'cl-lock' };
  var APP = 'bam-sales', VER = (W.FT_VERSION || '');

  function uuid() {
    var b = new Uint8Array(16); (W.crypto || W.msCrypto).getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = ''; for (var i = 0; i < 16; i++) h += ('0' + b[i].toString(16)).slice(-2);
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function base() {
    var u = LS.get(K.url, '') || (W.FT_AUTH && W.FT_AUTH.cloud) || '';
    u = String(u).replace(/\/+$/, '');
    return /^https:\/\/[^\s/]+/.test(u) || /^http:\/\/localhost(:\d+)?$/.test(u) ? u : '';
  }
  function dev() { var d = LS.get(K.dev, ''); if (!d) { d = uuid(); LS.set(K.dev, d); } return d; }
  function settings() { var s = LS.get(K.set, null) || {}; return { every: +s.location_every_min || 5, from: s.work_from || '08:00', to: s.work_to || '20:00', lockH: +s.offline_lock_hours || 72, vat: s.vat_percent == null ? 5 : +s.vat_percent }; }

  /* ---------------- talking to the server ---------------- */
  var cbN = 0, waits = {};
  W.FT_CLOUD_DONE = function (id, status, body) { var w = waits[id]; if (!w) return; delete waits[id]; w(status, body); };
  function call(method, path, body) {
    var u = base(); if (!u) return Promise.resolve({ status: 0, body: null });
    var tok = LS.get(K.tok, ''), txt = body === undefined ? null : JSON.stringify(body);
    var p;
    if (N && N.cloudCall) {
      p = new Promise(function (ok) {
        var id = 'c' + (++cbN); waits[id] = function (st, b) { ok({ st: st, txt: b }); };
        N.cloudCall(id, method, u + path, tok || '', txt);
        setTimeout(function () { if (waits[id]) { delete waits[id]; ok({ st: 0, txt: '' }); } }, 45000);
      });
    } else {
      var h = { Accept: 'application/json' }; if (tok) h.Authorization = 'Bearer ' + tok; if (txt != null) h['Content-Type'] = 'application/json';
      p = fetch(u + path, { method: method, headers: h, body: txt }).then(function (r) { return r.text().then(function (t) { return { st: r.status, txt: t }; }); }, function () { return { st: 0, txt: '' }; });
    }
    return p.then(function (r) {
      var j = null; try { j = r.txt ? JSON.parse(r.txt) : null; } catch (e) { j = null; }
      if (r.st > 0) LS.set(K.seen, Date.now());   // the server answered: the offline clock starts again
      if ((r.st === 401 || r.st === 423) && tok && path !== '/v1/login') lockOut(r.st === 423 ? 'locked' : 'signed_out', j && j.message);
      return { status: r.st, body: j };
    });
  }

  /* ---------------- sign in, sign out, lock ---------------- */
  function login(phone, pin) {
    phone = String(phone || '').replace(/[^\d+]/g, '');
    pin = String(pin || '');
    if (!base()) return Promise.resolve({ ok: false, error: 'off' });
    if (!/^\d{6,8}$/.test(pin)) return Promise.resolve({ ok: false, error: 'pin' });
    return call('POST', '/v1/login', { phone: phone, pin: pin, device: { id: dev(), name: (N && N.deviceName && N.deviceName()) || 'Android', app: APP, version: VER } }).then(function (r) {
      if (r.status === 200 && r.body && r.body.token) {
        LS.set(K.tok, r.body.token); LS.set(K.me, r.body.person); LS.set(K.phone, phone); LS.set(K.seen, Date.now()); LS.del(K.lock);
        return me().then(function () { return sync(); }).then(function () { return { ok: true, person: r.body.person }; }, function () { return { ok: true, person: r.body.person }; });
      }
      if (r.status === 0) return { ok: false, error: 'offline' };
      return { ok: false, error: r.status === 429 ? 'wait' : r.status === 423 ? 'locked' : 'pin', message: r.body && r.body.message };
    });
  }
  // the owner locked or signed this phone out: nothing private stays on it. Unsent orders and payments stay (sent after the same person signs in again).
  function wipe() { LS.del(K.data); LS.del('st-open'); }
  // the owner's lock (a lost or stolen phone): everything private goes, unsent work too. Signed out: the same, but the
  // unsent outbox stays (sent after the same person signs in again). Kept: the order number counter (bam-seq, so a number
  // is never used twice), this phone's id, the server address, language and look.
  var PRIVATE = ['st-orders', 'st-queue', 'st-mine', 'st-incoming', 'st-snap', 'st-places', 'st-wants', 'st-seen', 'bam-orders', 'bam-pays', 'bam-cust', 'bam-list', 'bam-saved', 'bam-searches', 'pay-by', K.loc, K.bad, K.set];
  function wipeAll(keepOut) {
    wipe(); PRIVATE.forEach(LS.del); if (!keepOut) LS.del(K.out);
    try { if (W.indexedDB) W.indexedDB.deleteDatabase('ft-pay'); } catch (e) {}   // cheque and payment photos
  }
  function lockOut(why, msg) {
    var m = LS.get(K.me, null);
    LS.del(K.tok); wipeAll(why !== 'locked'); LS.set(K.lock, { why: why, msg: msg || '', at: Date.now(), person: m && m.id });
    try { W.dispatchEvent(new Event('cl-lock')); } catch (e) {}
  }
  function logout() { var t = LS.get(K.tok, ''); var done = function () { LS.del(K.tok); LS.del(K.me); wipe(); }; if (!t) { done(); return Promise.resolve(); } return call('POST', '/v1/logout', {}).then(done, done); }
  function signedIn() { return !!LS.get(K.tok, '') && !!LS.get(K.me, null); }
  // no answer from the server for too long: lock until it answers again (turning the internet off does not dodge a remote lock for long)
  function offlineLocked() {
    var s = +LS.get(K.seen, 0), x = signedIn() && s > 0 && Date.now() - s > settings().lockH * 3600e3;
    if (x) LS.del(K.data);   // locked for no contact: the shops and balances go too; they come back with the next sync after sign-in
    return x;
  }

  function me() {
    return call('GET', '/v1/me').then(function (r) {
      if (r.status === 200 && r.body) {
        if (r.body.settings) LS.set(K.set, r.body.settings);
        if (r.body.person) LS.set(K.me, r.body.person);
        if (r.body.lock) lockOut('locked', r.body.lock.reason);
      }
      return r;
    });
  }

  /* ---------------- what the server lets this person see ---------------- */
  function data() { return LS.get(K.data, null) || { cursor: '', customers: {}, prices: {}, stock: {}, orders: {}, payments: {}, returns: {}, at: 0, etag: '' }; }
  function sync() {
    var d = data(), rounds = 0, t0 = Date.now();
    function step() {
      return call('GET', '/v1/sync?cursor=' + encodeURIComponent(d.cursor || '')).then(function (r) {
        if (r.status !== 200 || !r.body) return false;
        var b = r.body;
        if (b.customers_full) d.customers = {};
        (b.customers || []).forEach(function (c) { d.customers[c.id] = c; });
        (b.customers_removed || []).forEach(function (id) { delete d.customers[id]; });
        (b.stock || []).forEach(function (s) { d.stock[s.k] = s.q; });
        ['orders', 'payments', 'returns'].forEach(function (k) { (b[k] || []).forEach(function (o) { d[k][o.cid || o.id] = o; }); });
        if (b.settings) LS.set(K.set, b.settings);
        if ('balances_as_of' in b) d.balances_as_of = b.balances_as_of;   // null: no Tally list now (the last one was undone)
        if (b.lock) { lockOut('locked', b.lock.reason); return false; }
        d.cursor = b.cursor || d.cursor; d.at = Date.now();
        if (b.more && ++rounds < 50) return step();
        return true;
      });
    }
    return step().then(function (ok) {
      if (!ok) return false;
      return catalog(d).then(function () { LS.set(K.data, d); if (W.FT_STOCK && W.FT_STOCK.cloudStock) W.FT_STOCK.cloudStock(d.stock, doneNos(d), t0); flush(); try { W.dispatchEvent(new Event('cl-data')); } catch (e) {} return true; });
    });
  }
  function catalog(d) {
    return call('GET', '/v1/catalog').then(function (r) {
      if (r.status === 200 && r.body && r.body.items) { var p = {}; r.body.items.forEach(function (it) { if (it.price_fils != null && it.active !== 0) p[it.key] = it.price_fils; }); d.prices = p; d.etag = r.body.version || ''; }
    });
  }

  // before the app reads them: the server's customers, balances and prices, in the shapes the app already uses
  function apply() {
    if (!signedIn() || offlineLocked()) return false;
    var d = LS.get(K.data, null); if (!d) return false;
    var cs = Object.keys(d.customers).map(function (id) { return d.customers[id]; }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    W.BAM_CLIENTS = { r: [], l: cs.map(function (c) { return [c.name, 0]; }), ids: cs.map(function (c) { return c.id; }), colour: cs.map(function (c) { return c.colour || ''; }) };
    var bal = cs.filter(function (c) { return c.balance_fils != null; });
    W.ACCT = bal.length ? { bam: { at: String(d.balances_as_of || '').slice(0, 10) || new Date(d.at || Date.now()).toISOString().slice(0, 10), l: bal.map(function (c) { return [c.name, c.balance_fils / 100, null, c.oldest_unpaid_days == null ? null : c.oldest_unpaid_days, null, c.emirate || '', null]; }) } } : {};
    var ST = W.FT_STOCK, D = W.BAM_DATA;
    if (ST && ST.cloudStock) ST.cloudStock(d.stock, doneNos(d), 0);
    if (ST && ST.rowKey && D && D.cats) D.cats.forEach(function (c) { (c.secs || []).forEach(function (s) { (s.items || []).forEach(function (it) { (it.r || []).forEach(function (r) {
      if (r.length > 2) { var f = d.prices[ST.rowKey('bam', c.id.replace(/^b-/, ''), it.n, r[1] || '', r[0] || '')]; r[2] = f == null ? null : f / 100; }
    }); }); }); });
    return true;
  }
  // order numbers the office has finished with, and the ones it refused: their sales leave the phone's stock list
  function doneNos(d) {
    var o = {}; Object.keys(d.orders || {}).forEach(function (k) { var x = d.orders[k]; if (x.order_no && x.status && x.status !== 'pending') o[x.order_no] = 1; });
    LS.get(K.bad, []).forEach(function (b) { if (b.path === '/v1/orders' && b.body && b.body.order_no) o[b.body.order_no] = 1; });
    return o;
  }
  // a count made on this phone goes to the office as a one-record stock count file (the same shape as the tablet's)
  function count(r) {
    var rec = { id: r.id, key: r.key, qty: r.qty, s: r.s || '', at: Date.now() }; if (r.ss && r.ss.length) rec.ss = r.ss; if (r.pack) rec.pack = r.pack;
    return queue('/v1/counts', { file: { kind: 'bam-stock-count', v: 1, records: [rec], check: { records: 1, qty: rec.qty } }, sid: r.id });
  }
  function colourOf(name) {
    var d = LS.get(K.data, null); if (!d) return null;
    var k = String(name || '').trim().toLowerCase();
    for (var id in d.customers) { var c = d.customers[id]; if (String(c.name).trim().toLowerCase() === k) return { colour: c.colour || '', why: c.colour_why || '', id: c.id }; }
    return null;
  }

  /* ---------------- the outbox: written on the phone first, sent when online, each with its own cid ---------------- */
  var flushing = false;
  function queue(path, body) {
    var o = LS.get(K.out, []), m = LS.get(K.me, null);
    body.cid = body.cid || uuid();
    o.push({ path: path, body: body, by: m && m.id, at: Date.now() });
    if (!LS.set(K.out, o)) { try { W.dispatchEvent(new Event('st-savefail')); } catch (e) {} }
    flush();
    return body.cid;
  }
  function flush() {
    if (flushing || !signedIn() || offlineLocked()) return Promise.resolve();
    var o = LS.get(K.out, []), m = LS.get(K.me, null);
    var next = o.filter(function (x) { return !x.by || !m || x.by === m.id; })[0];   // only this person's own writes go under their sign-in
    if (!next) return Promise.resolve();
    flushing = true;
    return call('POST', next.path, next.body).then(function (r) {
      flushing = false;
      var left = LS.get(K.out, []).filter(function (x) { return x.body.cid !== next.body.cid; });
      if (r.status >= 200 && r.status < 300) { LS.set(K.out, left); if (next.path === '/v1/counts' && next.body.sid && W.FT_STOCK && W.FT_STOCK.cloudSent) W.FT_STOCK.cloudSent(next.body.sid); return flush(); }
      if (r.status === 409 && r.body && r.body.error === 'order_no_used' && next.path === '/v1/orders' && !next.renum) {   // the office has this number for another shop: the order gets a new number and goes again
        var from = next.body.order_no, to = from + '-' + uuid().replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase();
        var all = LS.get(K.out, []); all.forEach(function (x) { if (x.body.cid === next.body.cid) { x.body.order_no = to; x.renum = 1; } }); LS.set(K.out, all);
        try { W.dispatchEvent(new CustomEvent('cl-renumber', { detail: { from: from, to: to } })); } catch (e) {}
        return flush();
      }
      if (r.status === 0 || r.status === 429 || r.status >= 500 || r.status === 401 || r.status === 423) return;   // try again later
      var bad = LS.get(K.bad, []); bad.unshift({ path: next.path, body: next.body, status: r.status, error: r.body && r.body.error, message: r.body && r.body.message, at: Date.now() });
      LS.set(K.bad, bad.slice(0, 50)); LS.set(K.out, left);   // refused by the server (a wrong line): kept to show, not sent again
      try { W.dispatchEvent(new Event('cl-refused')); } catch (e) {}
      return flush();
    }, function () { flushing = false; });
  }
  var fils = function (v) { return v == null ? null : Math.round(+v * 100); };
  function order(x, keyOf) {
    var c = x.cust || {}, col = colourOf(c.name);
    var body = { order_no: x.no, at: new Date(x.at).toISOString(), customer: col ? { id: col.id } : { name: c.name || '', person: c.person || '', phone: c.phone || '', site: c.site || '' },
      lines: x.lines.map(function (l) { var z = { k: keyOf(l), q: +l.q || 0 }; if (l.p != null) z.p = fils(l.p); if (l.pk && l.pk.per > 1 && l.q % l.pk.per === 0) { z.pk = { u: l.pk.u, n: l.q / l.pk.per, per: l.pk.per }; if (l.pk.s) z.pk.s = 1; } return z; }),
      pay_mode: ({ 'Cash': 'cash', 'Cheque': 'cheque', 'Bank transfer': 'transfer', 'Credit account': 'credit' })[c.pay] || '', delivery: c.delivery || '', note: c.note || '' };
    if (x.cloudCid) body.cid = x.cloudCid;   // an edited order: the same number with a new cid (the owner approves the new version)
    return withGps('order', body).then(function (b) { return queue('/v1/orders', b); });
  }
  function payment(p) {
    var nm = typeof p.cust === 'string' ? p.cust : (p.cust && p.cust.name) || '';   // the app keeps the shop as its name
    var col = colourOf(nm), ch = p.cheque || {};
    var body = { receipt_no: p.no, customer: col ? { id: col.id } : { name: nm }, method: p.method, amount_fils: fils(p.amount), paid_at: new Date(p.at).toISOString(), note: p.note || '' };
    if (p.method === 'cheque') body.cheque = { no: ch.no || '', bank: ch.bank || '', date: ch.date || '' };
    if (p.ref) body.ref = p.ref;
    if (p.cloudCid) body.cid = p.cloudCid;   // sent again after a refusal: the same cid, so the office keeps it once
    return withGps('payment', body).then(function (b) { return queue('/v1/payments', b); });
  }

  /* ---------------- location: only with the person's OK, only in work hours, only while the app is open ---------------- */
  function locState() { return LS.get(K.ok, ''); }          // '' = not asked yet, 'yes', 'no'
  function setLoc(v) { LS.set(K.ok, v === 'yes' ? 'yes' : 'no'); if (v === 'yes') startTimer(); else stopTimer(); }
  function inHours(d) {
    var s = settings(), now = new Date(d || Date.now());
    // Dubai time (UTC+4, no summer time)
    var m = (now.getUTCHours() * 60 + now.getUTCMinutes() + 240) % 1440;
    var toM = function (t) { var p = String(t).split(':'); return (+p[0]) * 60 + (+p[1] || 0); };
    var a = toM(s.from), b = toM(s.to);
    return a <= b ? m >= a && m < b : m >= a || m < b;
  }
  function here() {
    return new Promise(function (ok) {
      if (locState() !== 'yes' || !navigator.geolocation) return ok(null);
      var done = false, t = setTimeout(function () { if (!done) { done = true; ok(null); } }, 12000);
      navigator.geolocation.getCurrentPosition(function (p) { if (done) return; done = true; clearTimeout(t); ok({ lat: Math.round(p.coords.latitude * 1e5) / 1e5, lng: Math.round(p.coords.longitude * 1e5) / 1e5, acc: Math.round(p.coords.accuracy || 0), at: new Date().toISOString() }); },
        function () { if (done) return; done = true; clearTimeout(t); ok(null); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
    });
  }
  function withGps(src, body) { return (inHours() ? here() : Promise.resolve(null)).then(function (g) { if (g) { body.gps = g; addPoint(g, src); } return body; }); }
  function addPoint(g, src) {
    var pts = LS.get(K.loc, []); pts.push({ at: g.at, lat: g.lat, lng: g.lng, acc: g.acc, src: src });
    LS.set(K.loc, pts.slice(-1000)); sendPoints();
  }
  var sendingPts = false;
  function sendPoints() {
    var pts = LS.get(K.loc, []); if (!pts.length || sendingPts || !signedIn() || offlineLocked()) return;
    var part = pts.slice(0, 200); sendingPts = true;
    call('POST', '/v1/location', { points: part }).then(function (r) {
      sendingPts = false;
      if (r.status >= 200 && r.status < 300 || (r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 423 && r.status !== 429)) { LS.set(K.loc, LS.get(K.loc, []).slice(part.length)); if (r.status < 300) sendPoints(); }
    }, function () { sendingPts = false; });
  }
  var timer = null;
  function tick() { if (document.hidden || !signedIn() || !inHours()) return; here().then(function (g) { if (g) addPoint(g, 'timer'); }); }
  function startTimer() { stopTimer(); if (locState() !== 'yes') return; timer = setInterval(tick, settings().every * 60000); tick(); }
  function stopTimer() { if (timer) clearInterval(timer); timer = null; }

  /* ---------------- while the app is open ---------------- */
  var beat = null;
  function start() {
    if (!base() || !signedIn()) return;
    me().then(function () { sync(); flush(); sendPoints(); });
    W.addEventListener('online', function () { if (signedIn()) flush(); });   // the connection is back: send what waits now, not at the next minute
    if (beat) clearInterval(beat);
    beat = setInterval(function () {
      if (document.hidden) return;
      if (offlineLocked()) { try { W.dispatchEvent(new Event('cl-lock')); } catch (e) {} }
      me().then(function (r) { if (r.status === 200) { flush(); sendPoints(); } });
    }, 60000);
    startTimer();
    document.addEventListener('visibilitychange', function () { if (!document.hidden && signedIn()) me().then(function () { sync(); }); });
  }

  W.FT_CLOUD = {
    on: function () { return !!base(); }, url: base, setUrl: function (u) { LS.set(K.url, String(u || '').trim()); },
    login: login, logout: logout, signedIn: signedIn, person: function () { return LS.get(K.me, null); }, phone: function () { return LS.get(K.phone, ''); },
    lock: function () { return LS.get(K.lock, null); }, offlineLocked: offlineLocked, settings: settings,
    myNos: function () { var d = LS.get(K.data, null), o = (d && d.orders) || {}; return Object.keys(o).map(function (k) { return String(o[k].order_no || ''); }).filter(Boolean); },
    count: count, apply: apply, sync: sync, me: me, start: start, flush: flush, order: order, payment: payment, colourOf: colourOf,
    outbox: function () { return LS.get(K.out, []); }, refused: function () { return LS.get(K.bad, []); },
    unrefuse: function (cid) { LS.set(K.bad, LS.get(K.bad, []).filter(function (b) { return !b.body || b.body.cid !== cid; })); },
    loc: locState, setLoc: setLoc, inHours: inHours, dev: dev, _uuid: uuid
  };
})();
// the server's customers, balances and prices into the app before app.js reads them
if (window.FT_CLOUD.on() && window.FT_CLOUD.signedIn() && !window.FT_CLOUD.offlineLocked()) window.FT_CLOUD.apply();
