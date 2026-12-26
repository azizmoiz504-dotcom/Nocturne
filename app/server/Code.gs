/**
 * Bait Al Maqdis sales app: the shared stock list (Google Sheet + Apps Script web app).
 *
 * Paste this whole file into Extensions > Apps Script of a new Google Sheet, then
 * Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 * Then reload the sheet and use the menu "Stock app" > "Set up" once.
 *
 * Sheets (made by Set up; people may read them, and fix a stock number by recounting in the app):
 *   Stock     one row per item size: what is on the racks now
 *   Log       every change: counts, sales, deliveries, corrections (never edited)
 *   Incoming  supplier LPO lines on the way (from the WhatsApp bot) and what arrived
 *   Orders    salesmen's orders, for the warehouse to load
 *   People    who may open the app: name, role (owner / salesman / warehouse), PIN (kept as a hash)
 *   Places    rack places the warehouse changed on the map: extra places for goods that did not fit, full shelves, moves
 *
 * How stock is worked out, so a sale made offline and sent later is never lost or counted twice:
 *   qty = last count + every change made after that count (by the time it was made on the phone).
 * Every change carries its own id; the same change sent twice is applied once.
 */

var VERSION = 1;
// The people whose PINs are packed in the app (filled in only in the owner's private copy of this file, made by
// app/tools/make_pins.py): Set up puts them on the People sheet, so the same PINs work on the sheet from day one.
var PACKED = [];   // [{h: sha256('bam-app|' + pin), name, role}]
var ROLES = ['owner', 'salesman', 'warehouse'];
var SHEETS = {
  Stock: ['key', 'section', 'item', 'size', 'qty', 'counted_qty', 'counted_at', 'changes_since_count', 'counted_by', 'updated', 'rev'],
  Log: ['time', 'received', 'person', 'kind', 'key', 'change', 'value', 'ref', 'note', 'op_id'],
  Incoming: ['line_id', 'lpo', 'supplier', 'section', 'key', 'item_text', 'expected', 'received', 'status', 'created', 'updated', 'rev'],
  Orders: ['id', 'no', 'section', 'salesman', 'customer', 'lines', 'status', 'loaded', 'created', 'updated', 'rev'],
  People: ['name', 'role', 'pin_hash', 'active', 'added', 'last_seen'],
  Places: ['kind', 'key', 'spot', 'on', 'by', 'updated', 'rev'],   // extra: an item also sits at spot; full: that shelf is full; move: the item's new home; fits: spot holds how many fitted at home
  Missed: ['time', 'person', 'key', 'section', 'item', 'size', 'qty', 'rev'],   // a customer wanted it but there was none: a lost sale
  Tokens: ['token', 'name', 'created', 'last_seen']
};
var COL = {};   // COL.Stock.key = 1 ... (1-based)
Object.keys(SHEETS).forEach(function (s) { COL[s] = {}; SHEETS[s].forEach(function (h, i) { COL[s][h] = i + 1; }); });

/* ---------------- the sheet's own menu ---------------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Stock app')
    .addItem('Set up', 'setUp')
    .addItem('Show the bot key', 'showBotKey')
    .addItem('New bot key', 'newBotKey')
    .addToUi();
}

function setUp() {
  var ui = SpreadsheetApp.getUi();
  makeSheets_();
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SALT')) p.setProperty('SALT', Utilities.getUuid());
  if (!p.getProperty('BOT_KEY')) p.setProperty('BOT_KEY', newKey_());
  if (!p.getProperty('REV')) p.setProperty('REV', '0');
  var have = rows_('People').map(function (r) { return r[COL.People.name - 1]; });
  PACKED.forEach(function (x) { if (x && x.h && x.name && ROLES.indexOf(x.role) >= 0 && have.indexOf(x.name) < 0) sheet_('People').appendRow([x.name, x.role, 'app:' + x.h, 'yes', new Date(), '']); });
  var owners = rows_('People').filter(function (r) { return r[COL.People.role - 1] === 'owner' && r[COL.People.active - 1] !== 'no'; });
  if (!owners.length) {
    var name = ui.prompt('Your name (the owner)', ui.ButtonSet.OK).getResponseText().trim() || 'Owner';
    var pin = ui.prompt('Choose your PIN for the app (4 to 8 numbers)', ui.ButtonSet.OK).getResponseText().trim();
    if (!/^\d{4,8}$/.test(pin)) { ui.alert('The PIN must be 4 to 8 numbers. Run Set up again.'); return; }
    sheet_('People').appendRow([name, 'owner', hashPin_(pin), 'yes', new Date(), '']);
  }
  ui.alert('Ready. Copy this link into the app (Stock > Stock list link), or send it to Claude:\n\n' + (ScriptApp.getService().getUrl() || '(first: Deploy > New deployment > Web app)'));
}
function showBotKey() { SpreadsheetApp.getUi().alert('Bot key (give it only to your WhatsApp bot):\n\n' + PropertiesService.getScriptProperties().getProperty('BOT_KEY')); }
function newBotKey() { PropertiesService.getScriptProperties().setProperty('BOT_KEY', newKey_()); showBotKey(); }

function makeSheets_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) { sh.appendRow(SHEETS[name]); sh.setFrozenRows(1); }
  });
  var t = ss.getSheetByName('Tokens'); if (t && !t.isSheetHidden()) t.hideSheet();
}

/* ---------------- the web app ---------------- */
function doGet() { return out_({ ok: true, app: 'bam-stock', version: VERSION }); }

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, error: 'bad request' }); }
  try { return out_(handle_(req)); }
  catch (x) { return out_({ ok: false, error: String(x && x.message || x) }); }
}

function handle_(req) {
  var op = req.op;
  if (op === 'hello') return { ok: true, app: 'bam-stock', version: VERSION };
  if (op === 'login') return login_(req);
  if (op === 'lpo') return lpoFromBot_(req);
  var me = who_(req.token);
  if (!me) return { ok: false, error: 'login' };
  if (op === 'sync') return sync_(me, req);
  if (op === 'people') return people_(me, req);
  return { ok: false, error: 'unknown op' };
}

/* ---------------- people and PINs ---------------- */
function hashPin_(pin) {
  var salt = PropertiesService.getScriptProperties().getProperty('SALT') || '';
  return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pin, Utilities.Charset.UTF_8));
}
function appHash_(pin) {   // a PIN packed in the app, as Set up copied it onto the People sheet
  return 'app:' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'bam-app|' + pin, Utilities.Charset.UTF_8));
}
function login_(req) {
  var pin = String(req.pin || '');
  if (!/^\d{4,8}$/.test(pin)) return { ok: false, error: 'pin' };
  var h = hashPin_(pin), ha = appHash_(pin), list = rows_('People'), C = COL.People;
  for (var i = 0; i < list.length; i++) {
    var r = list[i];
    if ((r[C.pin_hash - 1] === h || r[C.pin_hash - 1] === ha) && r[C.active - 1] !== 'no') {
      var tok = newKey_();
      lock_(function () { sheet_('Tokens').appendRow([tok, r[C.name - 1], new Date(), new Date()]); });
      return { ok: true, token: tok, person: { name: r[C.name - 1], role: r[C.role - 1] } };
    }
  }
  Utilities.sleep(800);   // slows down guessing
  return { ok: false, error: 'pin' };
}
function who_(token) {
  if (!token) return null;
  var t = find_('Tokens', 'token', token); if (!t) return null;
  var name = t.values[COL.Tokens.name - 1];
  var p = find_('People', 'name', name);
  if (!p || p.values[COL.People.active - 1] === 'no') return null;
  return { name: name, role: p.values[COL.People.role - 1] };
}
function people_(me, req) {
  if (me.role !== 'owner') return { ok: false, error: 'owner only' };
  var C = COL.People;
  return lock_(function () {
    if (req.add) {
      var a = req.add, name = String(a.name || '').trim(), role = String(a.role || ''), pin = String(a.pin || '');
      if (!name || ROLES.indexOf(role) < 0 || !/^\d{4,8}$/.test(pin)) return { ok: false, error: 'name, role and a 4 to 8 number PIN' };
      var h = hashPin_(pin), ha = appHash_(pin);
      if (rows_('People').some(function (r) { return (r[C.pin_hash - 1] === h || r[C.pin_hash - 1] === ha) && r[C.active - 1] !== 'no' && r[C.name - 1] !== name; })) return { ok: false, error: 'pin taken' };
      var ex = find_('People', 'name', name);
      if (ex) sheet_('People').getRange(ex.row, 1, 1, 4).setValues([[name, role, h, 'yes']]);
      else sheet_('People').appendRow([name, role, h, 'yes', new Date(), '']);
    }
    if (req.off) {
      var f = find_('People', 'name', String(req.off));
      if (f && f.values[C.name - 1] !== me.name) sheet_('People').getRange(f.row, C.active).setValue('no');
    }
    return { ok: true, people: rows_('People').map(function (r) { return { name: r[C.name - 1], role: r[C.role - 1], active: r[C.active - 1] !== 'no' }; }) };
  });
}

/* ---------------- sync: the phone sends its changes and gets everything changed since `since` ---------------- */
function sync_(me, req) {
  // one lock for the changes AND the reading: a phone must never read the new revision number before the rows
  // written under it are there, or it would skip them for good
  return lock_(function () { return syncLocked_(me, req); });
}
function syncLocked_(me, req) {
  var ops = req.ops || [], results = []; OVER_ = {};
  if (ops.length) {
    var rev = nextRev_();
    ops.slice(0, 500).forEach(function (o) {
      try { results.push({ id: o.id, ok: applyOp_(me, o, rev) }); }
      catch (x) { results.push({ id: o.id, ok: false, error: String(x && x.message || x) }); }
    });
    SpreadsheetApp.flush();
  }
  var since = +req.since || 0;
  return {
    ok: true, results: results, rev: +PropertiesService.getScriptProperties().getProperty('REV') || 0,
    person: me,
    stock: changed_('Stock', since).map(function (r) { var C = COL.Stock; return { k: r[C.key - 1], q: num_(r[C.qty - 1]), c: r[C.counted_at - 1] !== '' }; }),
    incoming: changed_('Incoming', since).map(function (r) { var C = COL.Incoming; return { id: r[C.line_id - 1], lpo: r[C.lpo - 1], sup: r[C.supplier - 1], sec: r[C.section - 1], k: r[C.key - 1], text: r[C.item_text - 1], exp: num_(r[C.expected - 1]), got: num_(r[C.received - 1]), st: r[C.status - 1], at: time_(r[C.created - 1]) }; }),
    missed: me.role !== 'owner' ? [] : changed_('Missed', req.msince != null ? +req.msince || 0 : since).map(function (r) { var C = COL.Missed; return { at: time_(r[C.time - 1]), by: r[C.person - 1], k: r[C.key - 1], sec: r[C.section - 1], item: r[C.item - 1], size: r[C.size - 1], q: num_(r[C.qty - 1]) }; }),
    places: changed_('Places', since).map(function (r) { var C = COL.Places; return { pk: r[C.kind - 1], k: r[C.key - 1], s: r[C.spot - 1], on: r[C.on - 1] !== 'no' }; }),
    orders: changed_('Orders', req.osince != null ? +req.osince || 0 : since).filter(function (r) { return me.role !== 'salesman' || String(r[COL.Orders.salesman - 1]) === me.name; }).map(function (r) { var C = COL.Orders; return { id: r[C.id - 1], no: r[C.no - 1], sec: r[C.section - 1], by: r[C.salesman - 1], cust: r[C.customer - 1], lines: parse_(r[C.lines - 1]), st: r[C.status - 1], loaded: parse_(r[C.loaded - 1]) || {}, at: time_(r[C.created - 1]) }; })
  };
}

// one change from a phone. Kinds:
//   count   {key, sec, item, size, value, t}        a person counted this size: there are `value` now
//   change  {key, sec, item, size, d, why, ref, t}   sale (-), sale undone (+), correction (+/-)
//   receive {line, got, t}                          the warehouse confirms what arrived of an LPO line (adds to stock)
//   match   {line, key, sec, item, size}            the warehouse says which item an LPO line is
//   order   {order}                                 a salesman's order (new or changed), for the warehouse to load
//   load    {order, line, done}                     a line ticked as loaded on the truck
function applyOp_(me, o, rev) {
  if (!o || !o.id) return false;
  if (find_('Log', 'op_id', o.id)) return true;   // already applied
  var t = o.t ? new Date(o.t) : new Date();
  if (o.kind === 'count') {
    if (me.role === 'salesman') throw new Error('not allowed');
    var v = Math.max(0, Math.round(+o.value || 0));
    var s = stockRow_(o, rev), C = COL.Stock, sh = sheet_('Stock');
    var at = s.values[C.counted_at - 1];
    log_(t, me.name, 'count', o.key, '', v, o.ref || '', o.note || '', o.id);
    if (at === '' || t >= new Date(at)) {
      var after = changesAfter_(o.key, t);
      sh.getRange(s.row, C.qty, 1, 5).setValues([[v + after, v, t, after, me.name]]);
    }
    sh.getRange(s.row, C.updated, 1, 2).setValues([[new Date(), rev]]);
    return true;
  }
  if (o.kind === 'change') {
    var d = Math.round(+o.d || 0); if (!d) return true;
    if (me.role === 'salesman' && ['sale', 'unsale'].indexOf(o.why) < 0) throw new Error('not allowed');
    if (o.why === 'unsale' && /\|back$/.test(String(o.id || ''))) {   // a cancelled sale gives back what that sale really took
      var sale = logByOp_(String(o.id).replace(/\|back$/, ''));
      if (sale) { d = -num_(sale[COL.Log.change - 1]); if (/^over /.test(String(sale[COL.Log.note - 1])) && !otherOver_(o.key, okOfOp_(o.id))) setCheck_(o.key, 'over', false, me.name, rev); if (!d) { log_(t, me.name, 'unsale', o.key, 0, '', o.ref || '', '', o.id); return true; } }
    }
    addChange_(o, d, t, me.name, o.why || 'change', o.ref || '', o.note || '', rev);
    return true;
  }
  if (o.kind === 'receive' || o.kind === 'match') {
    if (me.role === 'salesman') throw new Error('not allowed');
    var f = find_('Incoming', 'line_id', o.line); if (!f) throw new Error('no such LPO line');
    var I = COL.Incoming, sh2 = sheet_('Incoming'), row = f.values;
    if (o.kind === 'match') {
      sh2.getRange(f.row, I.section, 1, 1).setValue(o.sec || '');
      sh2.getRange(f.row, I.key, 1, 1).setValue(o.key || '');
      sh2.getRange(f.row, I.updated, 1, 2).setValues([[new Date(), rev]]);
      log_(t, me.name, 'match', o.key, '', '', row[I.lpo - 1], o.item || '', o.id);
      return true;
    }
    var key = row[I.key - 1] || o.key; if (!key) throw new Error('choose the item first');
    var got = Math.max(0, Math.round(+o.got || 0)), before = num_(row[I.received - 1]), exp = num_(row[I.expected - 1]);
    var total = before + got;
    sh2.getRange(f.row, I.received, 1, 2).setValues([[total, total >= exp ? 'arrived' : (total > 0 ? 'part' : 'open')]]);
    sh2.getRange(f.row, I.updated, 1, 2).setValues([[new Date(), rev]]);
    if (got) addChange_({ key: key, sec: row[I.section - 1] || o.sec, item: o.item || row[I.item_text - 1], size: o.size || '' }, got, t, me.name, 'arrived', row[I.lpo - 1], row[I.supplier - 1], rev, o.id);
    else log_(t, me.name, 'arrived', key, 0, '', row[I.lpo - 1], 'nothing came', o.id);
    return true;
  }
  if (o.kind === 'order') {
    var x = o.order || {}; if (!x.id) return false;
    var OC = COL.Orders, ex = find_('Orders', 'id', x.id), sh3 = sheet_('Orders');
    (x.lines || []).forEach(function (l) { var xk = okOfOrder_(x.id), ov = xk ? (OVER_[xk + '|' + l.k] || (l.k ? overFromLog_(xk, String(l.k)) : 0)) : 0; if (ov) l.over = ov; else if (l.k) delete l.over; });   // the sale may have come in an earlier sync   // what the sheet found oversold
    var vals = [x.id, x.no || '', x.sec || '', me.name, x.cust || '', JSON.stringify(x.lines || []), x.st || 'to load', ex ? ex.values[OC.loaded - 1] : '{}', ex ? ex.values[OC.created - 1] : new Date(x.at || Date.now()), new Date(), rev];
    if (x.st === 'deleted' && ex) vals[OC.status - 1] = 'deleted';
    if (ex) sh3.getRange(ex.row, 1, 1, vals.length).setValues([vals]); else sh3.appendRow(vals);
    log_(t, me.name, 'order', '', '', '', x.no || x.id, x.st || '', o.id);
    return true;
  }
  if (o.kind === 'place') {   // {pk: extra | full | move | fits, key, s, on}; fits: s is the most that fitted at the item's home place
    var pk = String(o.pk || '');
    if (me.role === 'salesman' && !(pk === 'check' && o.s === 'over' && o.on !== false)) throw new Error('not allowed');   // a salesman may only flag an oversold item
    var pkey = pk === 'full' ? '' : String(o.key || ''), spot = String(o.s || '');
    if (['extra', 'full', 'move', 'fits', 'check'].indexOf(pk) < 0 || !spot || (pk !== 'full' && !pkey) || (pk === 'fits' && !(+spot >= 0))) throw new Error('bad place');
    var P = COL.Places, psh = sheet_('Places'), prow = 0, pr = rows_('Places');
    for (var q = 0; q < pr.length; q++) if (pr[q][P.kind - 1] === pk && String(pr[q][P.key - 1]) === pkey && (pk === 'move' || pk === 'fits' || pk === 'check' || String(pr[q][P.spot - 1]) === spot)) { prow = q + 2; break; }
    var pv = [pk, pkey, spot, o.on === false ? 'no' : 'yes', me.name, new Date(), rev];
    if (prow) psh.getRange(prow, 1, 1, pv.length).setValues([pv]); else psh.appendRow(pv);
    log_(t, me.name, 'place', pkey, '', '', pk, spot + (o.on === false ? ' off' : ''), o.id);
    return true;
  }
  if (o.kind === 'want') {   // {key, qty, sec, item, size}: a customer wanted it, there was none
    var wq = Math.round(+o.qty || 0); if (!o.key || wq <= 0) throw new Error('bad want');
    sheet_('Missed').appendRow([t, me.name, String(o.key), o.sec || '', o.item || '', o.size || '', wq, rev]);
    log_(t, me.name, 'wanted', o.key, '', wq, '', '', o.id);
    return true;
  }
  if (o.kind === 'load') {
    if (me.role === 'salesman') throw new Error('not allowed');
    var g = find_('Orders', 'id', o.order); if (!g) throw new Error('no such order');
    var L = COL.Orders, loaded = parse_(g.values[L.loaded - 1]) || {};
    delete loaded['s' + o.line];   // s<line>: the picker found fewer ({got, miss}); the line stays open until it is loaded
    if (o.done) loaded[o.line] = me.name; else { delete loaded[o.line]; if (o.got != null) loaded['s' + o.line] = { got: Math.max(0, +o.got || 0), miss: o.miss ? 1 : 0, by: me.name }; }
    var lines = parse_(g.values[L.lines - 1]) || [];
    var all = lines.length && lines.every(function (l, i) { return loaded[i] != null; });
    sheet_('Orders').getRange(g.row, L.status, 1, 2).setValues([[all ? 'loaded' : 'to load', JSON.stringify(loaded)]]);
    sheet_('Orders').getRange(g.row, L.updated, 1, 2).setValues([[new Date(), rev]]);
    log_(t, me.name, 'load', '', '', o.done ? 1 : 0, g.values[L.no - 1], String(o.line), o.id);
    return true;
  }
  return false;
}

function addChange_(o, d, t, person, why, ref, note, rev, opId) {
  var s = stockRow_(o, rev), C = COL.Stock, sh = sheet_('Stock'), v = s.values;
  var at = v[C.counted_at - 1], counts = at === '' || t > new Date(at);
  if (why === 'sale' && d < 0 && at !== '' && counts) {   // never below 0: take what the racks hold, the rest is oversold
    var have = Math.max(0, num_(v[C.qty - 1])), over = -d - Math.min(-d, have);
    if (over > 0) { d += over; note = 'over ' + over; OVER_[okOfOp_(o.id) + '|' + o.key] = over; setCheck_(o.key, 'over', true, person, rev); }
  }
  log_(t, person, why, o.key, d, '', ref, note, opId || o.id);
  if (!d) { sh.getRange(s.row, C.updated, 1, 2).setValues([[new Date(), rev]]); return; }
  if (counts) {
    sh.getRange(s.row, C.qty, 1, 1).setValue(num_(v[C.qty - 1]) + d);
    sh.getRange(s.row, C.changes_since_count, 1, 1).setValue(num_(v[C.changes_since_count - 1]) + d);
  }
  sh.getRange(s.row, C.updated, 1, 2).setValues([[new Date(), rev]]);
}
// the sum of changes to `key` made after `t` (for a count that arrives after changes made later than it)
function changesAfter_(key, t) {
  var sh = sheet_('Log'), C = COL.Log, n = 0;
  var hits = sh.getRange(2, C.key, Math.max(1, sh.getLastRow() - 1), 1).createTextFinder(key).matchEntireCell(true).findAll();
  hits.forEach(function (cell) {
    var r = sh.getRange(cell.getRow(), 1, 1, SHEETS.Log.length).getValues()[0];
    if (r[C.kind - 1] !== 'count' && r[C.change - 1] !== '' && new Date(r[C.time - 1]) > t) n += num_(r[C.change - 1]);
  });
  return n;
}
function stockRow_(o, rev) {
  var f = find_('Stock', 'key', o.key);
  if (f) return f;
  if (!o.key) throw new Error('no item');
  sheet_('Stock').appendRow([o.key, o.sec || '', o.item || '', o.size || '', 0, '', '', 0, '', new Date(), rev]);
  return find_('Stock', 'key', o.key);
}
var OVER_ = {};   // this sync's oversold lines: 'order no|key' -> pieces sold beyond the stock (written onto the order's lines)
function logByOp_(opId) {
  var sh = sheet_('Log'), C = COL.Log; if (!opId || sh.getLastRow() < 2) return null;
  var hit = sh.getRange(2, C.op_id, sh.getLastRow() - 1, 1).createTextFinder(opId).matchEntireCell(true).findNext();
  return hit ? sh.getRange(hit.getRow(), 1, 1, SHEETS.Log.length).getValues()[0] : null;
}
// an order is matched to its sales by the phone's own order id, never by its number: "dev:xid" from
// the sale's op id "dev:xid|line" and from the order row id "sec-dev-xid"
function okOfOp_(id) { var m = /^([a-z0-9]+:[a-z0-9]+)\|/.exec(String(id || '')); return m ? m[1] : ''; }
function okOfOrder_(id) { var m = /-([a-z0-9]+)-([a-z0-9]+)$/.exec(String(id || '')); return m ? m[1] + ':' + m[2] : ''; }
function overFromLog_(ok, key) {   // the 'over N' note of this order's sale of this item
  var sh = sheet_('Log'), C = COL.Log; if (sh.getLastRow() < 2) return 0;
  var hits = sh.getRange(2, C.op_id, sh.getLastRow() - 1, 1).createTextFinder(ok + '|').matchEntireCell(false).findAll(), n = 0;
  hits.forEach(function (c) { var r = sh.getRange(c.getRow(), 1, 1, SHEETS.Log.length).getValues()[0]; var m = /^over (\d+)/.exec(String(r[C.note - 1])); if (r[C.kind - 1] === 'sale' && String(r[C.key - 1]) === key && String(r[C.op_id - 1]).indexOf(ok + '|') === 0 && m) n += +m[1]; });
  return n;
}
function otherOver_(key, exceptOk) {   // another open order oversold this item too: keep it on Count again
  var C = COL.Orders;
  return rows_('Orders').some(function (r) { if ((exceptOk && okOfOrder_(r[C.id - 1]) === exceptOk) || r[C.status - 1] === 'deleted' || r[C.status - 1] === 'loaded') return false; return (parse_(r[C.lines - 1]) || []).some(function (l) { return l.k === key && l.over > 0; }); });
}
function setCheck_(key, why, on, person, rev) {   // the Count again list (Places kind 'check', one row per item)
  var P = COL.Places, psh = sheet_('Places'), pr = rows_('Places'), row = 0;
  for (var q = 0; q < pr.length; q++) if (pr[q][P.kind - 1] === 'check' && String(pr[q][P.key - 1]) === key) { row = q + 2; break; }
  if (!row && !on) return;
  var pv = ['check', key, why, on ? 'yes' : 'no', person, new Date(), rev];
  if (row) psh.getRange(row, 1, 1, pv.length).setValues([pv]); else psh.appendRow(pv);
}
function log_(t, person, kind, key, change, value, ref, note, opId) {
  sheet_('Log').appendRow([t, new Date(), person, kind, key || '', change === '' ? '' : change, value === '' ? '' : value, ref || '', note || '', opId || '']);
}

/* ---------------- the WhatsApp bot: a supplier LPO, goods on the way ---------------- */
// {op:"lpo", key:"<bot key>", lpo:{no, supplier, section, lines:[{text, qty, key?}]}}
// Nothing is added to stock here: the warehouse confirms what actually arrived in the app.
function lpoFromBot_(req) {
  var p = PropertiesService.getScriptProperties();
  if (!req.key || req.key !== p.getProperty('BOT_KEY')) { Utilities.sleep(800); return { ok: false, error: 'key' }; }
  var l = req.lpo || {}, lines = (l.lines || []).filter(function (x) { return x && (+x.qty > 0) && (x.text || x.key); });
  if (!l.no || !lines.length) return { ok: false, error: 'an LPO needs no and lines with text and qty' };
  return lock_(function () {
    var C = COL.Incoming;
    if (rows_('Incoming').some(function (r) { return String(r[C.lpo - 1]) === String(l.no); })) return { ok: true, already: true };
    var rev = nextRev_(), now = new Date();
    lines.slice(0, 300).forEach(function (x, i) {
      sheet_('Incoming').appendRow([l.no + '#' + (i + 1), l.no, l.supplier || '', l.section || x.section || '', x.key || '', String(x.text || ''), Math.round(+x.qty), 0, 'open', now, now, rev]);
    });
    log_(now, 'WhatsApp bot', 'lpo', '', '', lines.length, l.no, l.supplier || '', 'lpo-' + l.no);
    return { ok: true, lines: lines.length };
  });
}

/* ---------------- helpers ---------------- */
function sheet_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) { makeSheets_(); sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name); }
  return sh;
}
function rows_(name) { var sh = sheet_(name), n = sh.getLastRow() - 1; return n > 0 ? sh.getRange(2, 1, n, SHEETS[name].length).getValues() : []; }
function find_(name, col, value) {
  if (value === '' || value == null) return null;
  var sh = sheet_(name), n = sh.getLastRow() - 1; if (n < 1) return null;
  var c = sh.getRange(2, COL[name][col], n, 1).createTextFinder(String(value)).matchEntireCell(true).matchCase(true).findNext();
  if (!c) return null;
  return { row: c.getRow(), values: sh.getRange(c.getRow(), 1, 1, SHEETS[name].length).getValues()[0] };
}
function changed_(name, since) { var rc = COL[name].rev - 1; return rows_(name).filter(function (r) { return (+r[rc] || 0) > since; }); }
function nextRev_() { var p = PropertiesService.getScriptProperties(), r = (+p.getProperty('REV') || 0) + 1; p.setProperty('REV', String(r)); return r; }
function lock_(fn) { var l = LockService.getScriptLock(); l.waitLock(25000); try { return fn(); } finally { SpreadsheetApp.flush(); l.releaseLock(); } }
function num_(v) { var n = +v; return isFinite(n) ? n : 0; }
function time_(v) { return v instanceof Date ? v.getTime() : (v ? new Date(v).getTime() : 0); }
function parse_(s) { try { return s ? JSON.parse(s) : null; } catch (x) { return null; } }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function newKey_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
