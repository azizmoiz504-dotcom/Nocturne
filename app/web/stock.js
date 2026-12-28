/* Shared stock for the Bait Al Maqdis app: who is using the phone (PIN), and how many of each item size are on the racks.
 *
 * The count is kept in the office's Google Sheet (app/server/Code.gs). The phone keeps its own copy, so it works with no
 * internet: every change (a count, a sale, goods arrived) waits in a queue on the phone and is sent when there is internet.
 * Each change has its own id, so a change sent twice is counted once.
 *
 * An item size's stock key (the same one the 3D warehouse plan uses):
 *   Bait Al Maqdis / Electrical Items: its part number when no other size of that section has it, else "range|name|size"
 *   Oil Field Items: "range|name|size"
 * and on the server "<section>:<key>", e.g. "bam:K-0025", "me:ME-012", "mabrook:gate-valves|C.S GATE VALVE F/T|2\"".
 *
 * Old phones: Chrome 83 WebView, so no ?. ?? replaceAll .at()
 */
(function () {
  'use strict';
  var W = window, N = W.FTNative || null;
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  };
  var K = { cfg: 'st-cfg', me: 'st-me', snap: 'st-snap', q: 'st-queue', inc: 'st-incoming', ord: 'st-orders', mine: 'st-mine', seen: 'st-seen', pl: 'st-places' };
  var SECS = { bam: 'BAM_DATA', me: 'ME_DATA' };
  K.open = 'st-open';
  (function putBack() {   // balances, customers and prices opened at sign-in (see keepOpen), back where the app reads them
    var S0 = W.FT_SEALED, o = LS.get(K.open, null), m0 = LS.get(K.me, null);
    if (!S0 || !o || o.id !== S0.id || !m0 || !(m0.role === 'owner' || m0.role === 'salesman')) return;
    W.ACCT = o.acct || {}; W.BAM_CLIENTS = o.clients || null;
    var d = W.BAM_DATA, rows = [];
    if (d && d.cats) d.cats.forEach(function (c) { (c.secs || []).forEach(function (s) { (s.items || []).forEach(function (it) { (it.r || []).forEach(function (r) { rows.push(r); }); }); }); });
    if (o.prices && rows.length === o.n) rows.forEach(function (r, i) { if (r.length > 2) r[2] = o.prices[i]; });
  })();

  /* ---------------- stock keys ---------------- */
  var uniq = {};
  function codesOf(sec) {
    if (uniq[sec]) return uniq[sec];
    var n = {}, d = W[SECS[sec]];
    if (d && d.cats) d.cats.forEach(function (c) { c.secs.forEach(function (s) { s.items.forEach(function (i) { i.r.forEach(function (r) { if (r[0]) n[r[0]] = (n[r[0]] || 0) + 1; }); }); }); });
    uniq[sec] = n; return n;
  }
  // a priced row: section 'bam' or 'me', the range id as in the list (no "b-"/"m-"), product name, size, part number
  function rowKey(sec, cat, name, size, code) {
    if (code && codesOf(sec)[code] === 1) return sec + ':' + code;
    return sec + ':' + cat + '|' + name + '|' + (size || '');
  }
  function fkKey(sec, cat, name, size) { return sec + ':' + cat + '|' + name + '|' + (size || ''); }

  /* ---------------- PIN ---------------- */
  function hex(buf) { var b = new Uint8Array(buf), s = ''; for (var i = 0; i < b.length; i++) s += ('0' + b[i].toString(16)).slice(-2); return s; }
  function sha(text) {
    var c = W.crypto && W.crypto.subtle;
    if (!c) return Promise.reject(new Error('no crypto'));
    return c.digest('SHA-256', new TextEncoder().encode(text)).then(hex);
  }
  // the PINs packed in the app (app/auth/people.js, private): work before the office sheet is set up, and with no internet
  function bootPeople() { var a = W.FT_AUTH; return a && a.people ? a.people : []; }
  var ROLE = { owner: 1, salesman: 1, warehouse: 1, review: 1 };   // review: Google Play's checker, a salesman's screens with sample data, never online

  var me = LS.get(K.me, null);   // {name, role, token, p, at}
  function session() { return me && ROLE[me.role] ? { name: me.name, role: me.role, online: !!me.token } : null; }
  function cfg() { var c = LS.get(K.cfg, {}); if (!c.url && W.FT_AUTH && W.FT_AUTH.url) c.url = W.FT_AUTH.url; return c; }
  function url() { return cfg().url || ''; }
  function setUrl(u) { var c = LS.get(K.cfg, {}); c.url = String(u || '').trim(); LS.set(K.cfg, c); }

  /* the boxes packed in the app (tools/seal.cjs): one per person, opened only by their PIN, holding their name, role and,
     for the owner and salesmen, the key to the locked balances, customers and prices (auth/sealed.js) */
  function unb64(t) { var s = atob(t), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function unhex(t) { var u = new Uint8Array(t.length / 2); for (var i = 0; i < u.length; i++) u[i] = parseInt(t.substr(i * 2, 2), 16); return u; }
  function openBox(key, box) { return W.crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.c)).then(function (b) { return new TextDecoder().decode(b); }); }
  var found = {};   // pin -> the person in the app's boxes (one slow PIN check per sign-in)
  function findBoot(pin) {
    if (found[pin]) return found[pin];
    var a = W.FT_AUTH;
    if (!a || !a.people) return Promise.resolve(null);
    if (a.v !== 2) return (found[pin] = sha('bam-app|' + pin).then(function (h) { return a.people.filter(function (x) { return x.h === h; })[0] || null; }));
    var c = W.crypto && W.crypto.subtle; if (!c) return Promise.resolve(null);
    return (found[pin] = c.importKey('raw', new TextEncoder().encode('bam-app|' + pin), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return c.deriveKey({ name: 'PBKDF2', salt: unb64(a.salt), iterations: a.it, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    }).then(function (key) {
      var i = 0;
      function next() { if (i >= a.people.length) return null; return openBox(key, a.people[i++]).then(function (t) { return JSON.parse(t); }, next); }
      return next();
    }).then(null, function () { return null; }));
  }
  // open the locked data with the key and keep it on this phone (its own storage, as the app file used to hold it)
  function keepOpen(k) {
    var S0 = W.FT_SEALED;
    if (!S0 || !k || !me || !(me.role === 'owner' || me.role === 'salesman')) { try { localStorage.removeItem(K.open); } catch (e) {} return Promise.resolve(false); }
    return W.crypto.subtle.importKey('raw', unhex(k), 'AES-GCM', false, ['decrypt']).then(function (key) { return openBox(key, S0); }).then(function (t) {
      var o = JSON.parse(t); o.id = S0.id; return LS.set(K.open, o);
    }).then(null, function () { return false; });
  }

  function login(pin) {
    pin = String(pin || '');
    if (!/^\d{4,8}$/.test(pin)) return Promise.resolve({ ok: false, error: 'pin' });
    var local = function (noSeen) {
      return Promise.all([findBoot(pin), sha('bam-phone|' + pin)]).then(function (h) {
        var b = h[0];
        var all = LS.get(K.seen, {}), seen = noSeen ? null : all[h[1]];
        if (noSeen && all[h[1]]) { delete all[h[1]]; LS.set(K.seen, all); }
        var who = seen || b;
        if (!who) return { ok: false, error: 'pin' };
        me = { name: who.name, role: who.role, token: seen && seen.token || '', p: pin, at: Date.now(), srv: seen ? 1 : 0 };
        LS.set(K.me, me);
        return keepOpen(b && b.k).then(function () { return { ok: true, person: session(), offline: true }; });
      });
    };
    if (!url()) return local();
    return local(false).then(function (r0) { if (r0.ok && me && me.role === 'review') return r0; return post({ op: 'login', pin: pin }).then(function (r) {
      if (r && r.ok) {
        me = { name: r.person.name, role: r.person.role, token: r.token, p: pin, at: Date.now(), srv: 1 };
        LS.set(K.me, me);
        return Promise.all([sha('bam-phone|' + pin), findBoot(pin)]).then(function (h) {
          var s = LS.get(K.seen, {}); s[h[0]] = { name: me.name, role: me.role, token: me.token }; LS.set(K.seen, s);
          return keepOpen(h[1] && h[1].k).then(function () { return { ok: true, person: session() }; });
        });
      }
      return local(r && r.error === 'pin');   // not on the sheet's list (yet): only the PINs packed in the app; the sheet not answering: the PINs this phone knows
    }, function () { return local(false); }); });
  }
  function logout() { me = null; LS.set(K.me, null); try { localStorage.removeItem(K.open); } catch (e) {} }
  // a new app version brings newly locked data: open it again with the PIN of the person signed in, then start again
  if (W.FT_SEALED && me && me.p && (me.role === 'owner' || me.role === 'salesman')) {
    var op0 = LS.get(K.open, null);
    if (!op0 || op0.id !== W.FT_SEALED.id) findBoot(me.p).then(function (b) { return b && b.k ? keepOpen(b.k) : false; }).then(function (ok) {
      var o = LS.get(K.open, null), tried = 0; try { tried = +sessionStorage.getItem('st-open-reload') || 0; } catch (e) {}
      if (ok && o && o.id === W.FT_SEALED.id && !tried) { try { sessionStorage.setItem('st-open-reload', '1'); } catch (e) {} location.reload(); }
    });
  }

  /* ---------------- talking to the office sheet ---------------- */
  var cbN = 0, waits = {};
  W.FT_HTTP_DONE = function (id, status, body) { var w = waits[id]; if (!w) return; delete waits[id]; if (status >= 200 && status < 300) w.ok(body); else w.no(new Error('http ' + status)); };
  function post(obj) {
    var u = url(); if (!u) return Promise.reject(new Error('no link'));
    var body = JSON.stringify(obj);
    var p;
    if (N && N.httpPost) {
      p = new Promise(function (ok, no) { var id = 'h' + (++cbN); waits[id] = { ok: ok, no: no }; N.httpPost(id, u, body); setTimeout(function () { if (waits[id]) { delete waits[id]; no(new Error('timeout')); } }, 45000); });
    } else {
      // text/plain: the sheet's web app takes it without asking the browser's permission first
      p = fetch(u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body, redirect: 'follow' }).then(function (r) { return r.text(); });
    }
    return p.then(function (t) { var j; try { j = JSON.parse(t); } catch (e) { throw new Error('not the stock sheet'); } return j; });
  }
  function test(u) {
    var old = cfg().url; setUrl(u);
    return post({ op: 'hello' }).then(function (r) { if (!r || r.app !== 'bam-stock') throw new Error('not the stock sheet'); return r; })
      .then(null, function (e) { setUrl(old || ''); throw e; });
  }

  /* ---------------- the phone's copy ---------------- */
  var snap = LS.get(K.snap, { rev: 0, q: {}, c: {} });   // q: key -> qty on the sheet; c: key -> counted at least once
  var queue = LS.get(K.q, []);                          // changes not yet on the sheet
  var inc = LS.get(K.inc, {});                          // LPO lines: id -> line
  var plc = LS.get(K.pl, { extra: {}, full: {}, moves: {}, fits: {} }); if (!plc.fits) plc.fits = {}; if (!plc.check) plc.check = {};   // check[key] = why ('miss' | 'over'): count it again   // rack places changed on the map: extra[key][spot], full[spot], moves[key] = spot
  var ords = LS.get(K.ord, {});                         // orders to load: id -> order
  var mine = LS.get(K.mine, []);                        // this phone's last changes, newest first (for "Recent")
  var subs = [];
  function changed(what) { subs.forEach(function (f) { try { f(what); } catch (e) {} }); }
  function onChange(f) { subs.push(f); }
  var wants = LS.get('st-wants', []);   // lost sales the sheet sent (owner), newest last, the last 60 days
  // a write the phone refuses (storage full) must not be lost quietly: the app shows a warning
  function save() {
    var ok = [LS.set(K.snap, snap), LS.set(K.q, queue), LS.set(K.inc, inc), LS.set(K.ord, ords), LS.set(K.pl, plc), LS.set('st-wants', wants)].every(Boolean);
    if (!ok) { try { window.dispatchEvent(new Event('st-savefail')); } catch (e) {} }
    return ok;
  }

  // what the phone shows: the sheet's number, then every change still waiting on the phone
  function info(key) {
    var q = snap.q[key], counted = !!snap.c[key], wait = 0;
    queue.forEach(function (o) {
      if (o.key !== key) return;
      if (o.kind === 'count') { q = o.value; counted = true; wait++; }
      else if (o.kind === 'change' || o.kind === 'receive') { q = (q || 0) + (o.kind === 'receive' ? o.got : o.d); wait++; }
    });
    var on = 0;
    Object.keys(inc).forEach(function (id) { var l = inc[id]; if (l.k === key && l.st !== 'arrived') on += Math.max(0, (l.exp || 0) - (l.got || 0) - waitingGot(id)); });
    return { qty: counted ? Math.max(0, q) : null, over: counted && q < 0 ? -q : 0, counted: counted, waiting: wait, coming: on };   // sold more than was counted: shown as out of stock, never a minus
  }
  function waitingGot(lineId) { var n = 0; queue.forEach(function (o) { if (o.kind === 'receive' && o.line === lineId) n += o.got; }); return n; }
  function qty(key) { var i = info(key); return i.qty; }

  var seq = LS.get('st-seq', 0);
  // this phone's own random name: ids made from an order number alone could meet another phone's
  var dev = LS.get('st-dev', '');
  if (!dev) { dev = (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).slice(-10); LS.set('st-dev', dev); }
  function newId() { seq++; LS.set('st-seq', seq); return (me ? me.name.replace(/\W+/g, '').slice(0, 6) : 'x') + '-' + Date.now().toString(36) + '-' + seq.toString(36) + Math.random().toString(36).slice(2, 6); }
  function add(o) {
    o.id = o.id || newId(); o.t = o.t || Date.now(); o.tk = me && me.token || '';   // sent with the login of the person who made it
    if (queue.some(function (x) { return x.id === o.id; })) return o;
    queue.push(o);
    if (o.kind === 'count' || o.kind === 'change' || o.kind === 'receive') {
      mine.unshift({ kind: o.kind, why: o.why || '', key: o.key, item: o.item || '', size: o.size || '', d: o.d, value: o.value, got: o.got, t: o.t, ref: o.ref || '' });
      mine = mine.slice(0, 60); LS.set(K.mine, mine);
    }
    if (o.kind === 'receive' && inc[o.line]) inc[o.line].wait = true;
    if (o.kind === 'place') setPlace(o.pk, o.key, o.s, o.on !== false);
    // an order made on this phone by the warehouse or the owner shows in Load orders at once (the sheet confirms it later)
    if (o.kind === 'order' && o.order && o.order.id && me && me.role !== 'salesman') {
      if (o.order.st === 'deleted') delete ords[o.order.id];
      else ords[o.order.id] = { id: o.order.id, no: o.order.no, sec: o.order.sec, by: me.name, cust: o.order.cust || '', lines: o.order.lines || [], st: o.order.st || 'to load', at: o.order.at || o.t, loaded: (ords[o.order.id] || {}).loaded || {} };
    }
    if (o.kind === 'load' && ords[o.order]) { var ld = ords[o.order].loaded || {}, who = me ? me.name : '1'; delete ld['s' + o.line]; if (o.done) ld[o.line] = who; else { delete ld[o.line]; if (o.got != null) ld['s' + o.line] = { got: o.got, miss: o.miss ? 1 : 0, by: who }; } ords[o.order].loaded = ld; }
    save(); changed('stock'); soon();
    return o;
  }
  // a count: there are `value` of this size on the racks now
  function count(key, value, about) { return add({ kind: 'count', key: key, value: Math.max(0, Math.round(+value || 0)), sec: about.sec, item: about.item, size: about.size, ref: about.ref || '' }); }
  // a change by d: a sale (-), a sale taken back (+), a correction
  function change(key, d, why, about, id) { d = Math.round(+d || 0); if (!d) return null; return add({ id: id, kind: 'change', key: key, d: d, why: why, sec: about.sec, item: about.item, size: about.size, ref: about.ref || '' }); }
  // goods arrived: `got` of an LPO line (key: the item it is, when the line had none)
  function receive(lineId, got, key, about) {
    var l = inc[lineId]; if (!l) return null;
    if (key && key !== l.k) { add({ kind: 'match', line: lineId, key: key, sec: about.sec, item: about.item, size: about.size }); l.k = key; save(); }
    return add({ kind: 'receive', line: lineId, key: l.k, got: Math.max(0, Math.round(+got || 0)), sec: about.sec, item: about.item || l.text, size: about.size || '' });
  }
  function order(x) { return add({ kind: 'order', order: x }); }
  // the map changed a place: pk 'extra' (key also sits at s), 'full' (shelf s is full), 'move' (key's home is now s)
  function place(pk, key, s, on) { return add({ kind: 'place', pk: pk, key: pk === 'full' ? '' : key, s: s, on: on !== false }); }
  function setPlace(pk, key, s, on) {
    if (pk === 'extra') { var e = plc.extra[key] || {}; if (on) e[s] = 1; else delete e[s]; if (Object.keys(e).length) plc.extra[key] = e; else delete plc.extra[key]; }
    else if (pk === 'full') { if (on) plc.full[s] = 1; else delete plc.full[s]; }
    else if (pk === 'move') { if (on) plc.moves[key] = s; else delete plc.moves[key]; }
    else if (pk === 'fits') { if (on && +s >= 0) plc.fits[key] = +s; else delete plc.fits[key]; }
    else if (pk === 'check') { if (on) plc.check[key] = s; else delete plc.check[key]; }
  }
  function places() {
    var ex = {}; Object.keys(plc.extra).forEach(function (k) { ex[k] = Object.keys(plc.extra[k]); });
    var mv = {}; Object.keys(plc.moves).forEach(function (k) { mv[k] = plc.moves[k]; });
    var ft = {}; Object.keys(plc.fits).forEach(function (k) { ft[k] = plc.fits[k]; });
    var ck = {}; Object.keys(plc.check).forEach(function (k) { ck[k] = plc.check[k]; });
    return { extra: ex, full: Object.keys(plc.full), moves: mv, fits: ft, check: ck };
  }
  // short: {got, miss} when the picker found fewer (or nothing: miss) and the line stays open; every phone sees it
  // a customer wanted it and there was none (a lost sale): the owner sees them in Today
  function want(key, qty, about) { about = about || {}; return add({ kind: 'want', key: key, qty: Math.round(+qty || 0), sec: about.sec || '', item: about.item || '', size: about.size || '' }); }
  function missed() { var mineQ = queue.filter(function (o) { return o.kind === 'want'; }).map(function (o) { return { at: o.t, by: me ? me.name : '', k: o.key, sec: o.sec, item: o.item, size: o.size, q: o.qty, wait: 1 }; }); return wants.concat(mineQ); }
  function load(orderId, line, done, short) { var o = { kind: 'load', order: orderId, line: line, done: !!done }; if (!done && short) { o.got = Math.max(0, +short.got || 0); o.miss = !!short.miss; } return add(o); }

  /* ---------------- sync ---------------- */
  var busy = false, timer = null, lastOk = LS.get('st-lastok', 0), lastErr = '';
  function soon() { clearTimeout(timer); timer = setTimeout(sync, 1200); }
  function sync() {
    if (busy || !url() || !me || me.role === 'review') return Promise.resolve(false);
    if (!me.token) {
      if (!me.p) return Promise.resolve(false);
      busy = true;
      return post({ op: 'login', pin: me.p }).then(function (r) {
        busy = false;
        if (r && r.ok) {
          var tk0 = me.token; me.token = r.token; me.role = r.person.role; me.name = r.person.name; me.srv = 1; LS.set(K.me, me);
          queue.forEach(function (o) { if (!o.tk || o.tk === tk0) o.tk = me.token; }); save();
          changed('me'); return sync();
        }
        if (r && r.error === 'pin') {
          lastErr = 'pin';
          if (me.srv) { logout(); changed('me'); return false; }   // was on the sheet's list, and is no longer: shut out
          changed('net');
        }
        return false;
      }, function (e) { busy = false; lastErr = String(e.message || e); changed('net'); return false; });
    }
    busy = true;
    // changes made by someone who has since logged out on this phone go with their own login
    var other = queue.filter(function (o) { return o.tk && o.tk !== me.token; })[0];
    if (other) {
      var tk = other.tk, theirs = queue.filter(function (o) { return o.tk === tk; }).slice(0, 200);
      return post({ op: 'sync', token: tk, since: 1e15, ops: theirs.map(clean) }).then(function (r) {
        busy = false;
        if (r && (r.ok || r.error === 'login')) {   // sent, or that person was removed: their changes are not taken
          var done = {}; (r.results || theirs).forEach(function (x) { done[x.id] = 1; });
          queue = queue.filter(function (o) { return !(o.tk === tk && (r.error === 'login' || done[o.id])); }); save();
        }
        return sync();
      }, function (e) { busy = false; lastErr = String(e.message || e); changed('net'); return false; });
    }
    var send = queue.slice(0, 200);
    // the orders to load: only the warehouse and the owner get them, from where this phone's copy of them stops
    var seesOrders = true;   // a salesman gets his own orders back (loaded, short), the warehouse and the owner get all
    if (snap.orole !== me.role + ':' + me.name) { snap.orev = 0; ords = {}; snap.orole = me.role + ':' + me.name; }
    if (snap.mrole !== me.role + ':' + me.name) { snap.mrev = 0; snap.mrole = me.role + ':' + me.name; }   // lost sales come to the owner from the start
    return post({ op: 'sync', token: me.token, since: snap.rev || 0, osince: seesOrders ? snap.orev || 0 : 0, msince: me.role === 'owner' ? snap.mrev || 0 : 0, ops: send.map(clean) }).then(function (r) {
      busy = false;
      if (!r || !r.ok) {
        if (r && r.error === 'login') { var dead = me.token; me.token = ''; LS.set(K.me, me); queue.forEach(function (o) { if (o.tk === dead) o.tk = ''; }); if (me.p) soon(); }
        lastErr = r && r.error || 'error'; changed('net'); return false;
      }
      var done = {}; (r.results || []).forEach(function (x) { done[x.id] = x; });
      queue = queue.filter(function (o) { return !done[o.id]; });
      (r.stock || []).forEach(function (s) { snap.q[s.k] = s.q; if (s.c) snap.c[s.k] = 1; });
      (r.incoming || []).forEach(function (l) { var old = inc[l.id]; inc[l.id] = l; if (old && old.k && !l.k) l.k = old.k; });
      (r.places || []).forEach(function (x) { setPlace(x.pk, x.k, x.s, x.on); });
      if (r.missed && r.missed.length) { var seen = {}; wants.forEach(function (w) { seen[w.at + '|' + w.by + '|' + w.k] = 1; }); r.missed.forEach(function (w) { if (!seen[w.at + '|' + w.by + '|' + w.k]) wants.push(w); }); var cut = Date.now() - 60 * 864e5; wants = wants.filter(function (w) { return w.at > cut; }).slice(-1000); }
      (r.orders || []).forEach(function (o) { if (o.st === 'deleted') delete ords[o.id]; else ords[o.id] = o; });
      Object.keys(inc).forEach(function (id) { if (inc[id].st === 'arrived' && Date.now() - (inc[id].at || 0) > 30 * 864e5) delete inc[id]; });
      if (r.person && (r.person.role !== me.role)) { me.role = r.person.role; LS.set(K.me, me); changed('me'); }
      snap.rev = r.rev || snap.rev; if (seesOrders) snap.orev = r.rev || snap.orev; if (me.role === 'owner') snap.mrev = r.rev || snap.mrev;
      save(); lastOk = Date.now(); LS.set('st-lastok', lastOk); lastErr = '';
      changed('stock');
      if (queue.some(function (o) { return send.indexOf(o) < 0; })) soon();   // changes made while this sync was on its way
      return true;
    }, function (e) { busy = false; lastErr = String(e.message || e); changed('net'); return false; });
  }
  function clean(o) { var c = {}; Object.keys(o).forEach(function (k) { if (k !== 'tk') c[k] = o[k]; }); return c; }
  var poll = null;
  function start() {
    if (poll) return;
    poll = setInterval(function () { if (!document.hidden) sync(); }, 30000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
    W.addEventListener('online', function () { sync(); });
    setTimeout(sync, 400);
  }
  function people(req) { if (!me || !me.token) return Promise.reject(new Error('Connect to the stock list first')); req.op = 'people'; req.token = me.token; return post(req); }
  function status() { return { url: url(), lastOk: lastOk, waiting: queue.length, error: lastErr, online: !!(me && me.token) }; }
  // pend: how many of a line this phone has received but not sent yet (so the same goods are never taken in twice)
  function incoming() { return Object.keys(inc).map(function (id) { var l = inc[id], c = {}; for (var k in l) c[k] = l[k]; c.pend = waitingGot(id); return c; }); }
  function orders() { return Object.keys(ords).map(function (id) { return ords[id]; }); }

  // cloud mode: the server's stock number (count + approved moves) is the counted number; changes still waiting on the phone go on top
  // done: order numbers the office has finished (approved, rejected, cancelled, refused): their sales are in the server's number now, or never
  // will be, so they leave the phone's list. A count sent to the office leaves it once a later sync has it (at: when that sync started).
  function cloudStock(m, done, at) {
    if (!m) return; done = done || {};
    Object.keys(m).forEach(function (k) { if (m[k] != null) { snap.q[k] = +m[k] || 0; snap.c[k] = 1; } });
    queue = queue.filter(function (o) { return !((o.kind === 'change' && o.ref && done[o.ref]) || (o.kind === 'count' && o.clSent && at && o.clSent < at)); });
    save(); changed('stock');
  }
  function cloudSent(id) { queue.forEach(function (o) { if (o.id === id) o.clSent = Date.now(); }); save(); }
  function reref(from, to) { queue.forEach(function (o) { if (o.ref === from) o.ref = to; }); save(); }
  W.FT_STOCK = {
    dev: function () { return dev; }, place: place, places: places, rowKey: rowKey, fkKey: fkKey, session: session, login: login, logout: logout, url: url, setUrl: setUrl, test: test,
    want: want, missed: missed, info: info, qty: qty, count: count, change: change, receive: receive, order: order, load: load,
    cloudStock: cloudStock, cloudSent: cloudSent, reref: reref, sync: sync, start: start, onChange: onChange, people: people, status: status, incoming: incoming, orders: orders,
    recent: function () { return mine.slice(); }, sha: sha, _reset: function () { wants = []; snap = { rev: 0, q: {}, c: {} }; queue = []; inc = {}; ords = {}; mine = []; plc = { extra: {}, full: {}, moves: {}, fits: {}, check: {} }; save(); }
  };
})();
