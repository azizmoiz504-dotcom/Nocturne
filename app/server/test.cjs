// Tests the stock sheet's code (Code.gs) and the phone's side (web/stock.js) together, with a pretend Google Sheet.
//   node app/server/test.cjs
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');

/* ---------------- a pretend Google Sheet ---------------- */
function makeGoogle(code) {
  const sheets = {};
  class Cell { constructor(sh, r) { this.sh = sh; this.r = r; } getRow() { return this.r; } }
  class Range {
    constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr || 1; this.nc = nc || 1; }
    getValues() { const out = []; for (let i = 0; i < this.nr; i++) { const row = this.sh.rows[this.r - 1 + i] || []; const o = []; for (let j = 0; j < this.nc; j++) { const v = row[this.c - 1 + j]; o.push(v === undefined || v === null ? '' : v); } out.push(o); } return out; }
    setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { const R = this.sh.rows[this.r - 1 + i] || (this.sh.rows[this.r - 1 + i] = []); R[this.c - 1 + j] = x; })); return this; }
    setValue(x) { return this.setValues([[x]]); }
    createTextFinder(text) {
      const self = this; let entire = false, mc = false;
      const hit = () => { const out = []; for (let i = 0; i < self.nr; i++) for (let j = 0; j < self.nc; j++) { const R = self.sh.rows[self.r - 1 + i] || []; let v = R[self.c - 1 + j]; v = v === undefined || v === null ? '' : (v instanceof Date ? v.toString() : String(v)); const a = mc ? v : v.toLowerCase(), b = mc ? text : String(text).toLowerCase(); if (entire ? a === b : a.indexOf(b) >= 0) out.push(new Cell(self.sh, self.r + i)); } return out; };
      const f = { matchEntireCell(x) { entire = x; return f; }, matchCase(x) { mc = x; return f; }, findNext() { return hit()[0] || null; }, findAll() { return hit(); } };
      return f;
    }
  }
  class Sheet {
    constructor(n) { this.name = n; this.rows = []; this.hidden = false; }
    getLastRow() { return this.rows.length; }
    appendRow(r) { this.rows.push(r.slice()); }
    setFrozenRows() {}
    getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
    hideSheet() { this.hidden = true; } isSheetHidden() { return this.hidden; }
  }
  const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = new Sheet(n)) };
  const props = {};
  let locked = false;
  const G = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {}, getUi: () => ({ alert() {}, ButtonSet: {}, prompt() { throw new Error('asked for a PIN'); } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    LockService: { getScriptLock: () => ({ waitLock() { if (locked) throw new Error('lock held'); locked = true; }, releaseLock() { locked = false; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(s, 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
      getUuid: () => crypto.randomUUID(), sleep() {}
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ s, setMimeType() { return this; } }) },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }) },
    console, JSON, Math, Date, String, Number, Object, Array, isFinite, Error
  };
  vm.createContext(G);
  vm.runInContext(code || fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'), G);
  // what Set up does, without the sheet's pop-ups
  G.makeSheets_(); props.SALT = 'salt-test'; props.BOT_KEY = 'botkey-test'; props.REV = '0';
  const addPerson = (name, role, pin) => sheets.People.appendRow([name, role, G.hashPin_(pin), 'yes', new Date(), '']);
  const call = obj => JSON.parse(G.doPost({ postData: { contents: JSON.stringify(obj) } }).s);
  return { G, sheets, props, addPerson, call };
}

/* ---------------- a phone running web/stock.js against the pretend sheet ---------------- */
function makePhone(server, opts) {
  opts = opts || {};
  const store = {};
  const W = {
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    crypto: crypto.webcrypto, TextEncoder, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    addEventListener() {}, FT_AUTH: opts.auth || null,
    BAM_DATA: { cats: [{ id: 'kapusi', secs: [{ n: 'S', items: [{ n: 'Bar', r: [['K-1', '5"', 3], ['K-1', '10"', 6], ['K-2', '', 1]] }] }] }] },
    fetch: (u, o) => {
      if (phone.offline) return Promise.reject(new Error('offline'));
      const res = JSON.stringify(server.call(JSON.parse(o.body)));
      return Promise.resolve({ text: () => Promise.resolve(res) });
    },
    Promise, JSON, Math, Date, String, Object, Array, Uint8Array, Error
  };
  W.window = W; W.document = { hidden: false, addEventListener() {} };
  vm.createContext(W);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'stock.js'), 'utf8'), W);
  const phone = { S: W.FT_STOCK, W, offline: false };
  return phone;
}

module.exports = { makeGoogle };
if (require.main === module) (async () => {
  let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
  const srv = makeGoogle();
  srv.addPerson('Owner', 'owner', '111111');
  srv.addPerson('Ravi', 'warehouse', '222222');
  srv.addPerson('Salim', 'salesman', '333333');

  // keys
  const a = makePhone(srv);
  ok(a.S.rowKey('bam', 'kapusi', 'Bar', '5"', 'K-1') === 'bam:kapusi|Bar|5"', 'a part number two sizes share is not the key');
  ok(a.S.rowKey('bam', 'kapusi', 'Bar', '', 'K-2') === 'bam:K-2', 'a unique part number is the key');

  // login: wrong PIN, right PIN
  a.S.setUrl('https://x');
  ok(!(await a.S.login('999999')).ok, 'wrong PIN refused');
  const w = await a.S.login('222222'); ok(w.ok && w.person.role === 'warehouse' && w.person.online, 'warehouse logs in online');

  // a count, then sales from two salesmen
  const key = 'bam:K-2', about = { sec: 'bam', item: 'Bar', size: '' };
  a.S.count(key, 40, about);
  ok(a.S.qty(key) === 40, 'the phone shows its own count straight away');
  ok(await a.S.sync(), 'sync works');
  ok(srv.sheets.Stock.rows.length === 2 && srv.sheets.Stock.rows[1][4] === 40, 'the sheet has 40');

  const b = makePhone(srv); b.S.setUrl('https://x'); ok((await b.S.login('333333')).ok, 'salesman logs in');
  const c = makePhone(srv); c.S.setUrl('https://x'); ok((await c.S.login('111111')).ok, 'owner logs in');
  await b.S.sync(); ok(b.S.qty(key) === 40, 'salesman sees 40');
  b.S.change(key, -5, 'sale', Object.assign({ ref: 'BAM-1' }, about), 'BAM-1|0');
  ok(b.S.qty(key) === 35, 'salesman sees 35 at once, before internet');
  await b.S.sync(); await a.S.sync();
  ok(a.S.qty(key) === 35, 'warehouse sees 35 after the sale');

  // the same sale sent twice is taken off once
  b.S.change(key, -5, 'sale', Object.assign({ ref: 'BAM-1' }, about), 'BAM-1|0');
  await b.S.sync(); await a.S.sync();
  ok(a.S.qty(key) === 35, 'a sale sent twice is counted once');

  // a sale made with no internet, sent later; meanwhile another salesman sells too
  b.offline = true;
  b.S.change(key, -3, 'sale', about, 'BAM-2|0');
  ok(!(await b.S.sync()), 'no internet: the sale waits on the phone');
  ok(b.S.qty(key) === 32 && b.S.status().waiting === 1, 'the phone shows 32 and 1 waiting');
  c.S.change(key, -2, 'sale', about, 'BAM-3|0'); await c.S.sync();
  b.offline = false; await b.S.sync(); await a.S.sync();
  ok(a.S.qty(key) === 30, 'both sales are taken off: 40 - 5 - 3 - 2 = 30');

  // a salesman can't count
  b.S.count(key, 999, about); await b.S.sync(); await a.S.sync();
  ok(a.S.qty(key) === 30, 'a salesman cannot set the count');

  // a recount, with a sale made (on the phone) before the recount but sent after it: the sale is inside the count
  b.offline = true; b.S.change(key, -4, 'sale', about, 'BAM-4|0');
  await new Promise(r => setTimeout(r, 5));
  a.S.count(key, 50, about); await a.S.sync();
  b.offline = false; await b.S.sync(); await a.S.sync();
  ok(a.S.qty(key) === 50, 'a sale made before a recount does not lower the new count');
  // a sale after the recount does
  await new Promise(r => setTimeout(r, 5));
  b.S.change(key, -1, 'sale', about, 'BAM-5|0'); await b.S.sync(); await a.S.sync();
  ok(a.S.qty(key) === 49, 'a sale after the recount lowers it');
  // the sheet clamps a sale at what the racks hold (a phone behind the sheet sends the full sale)
  await new Promise(r => setTimeout(r, 5));
  a.S.count(key, 3, about); await a.S.sync(); await new Promise(r => setTimeout(r, 5));
  b.S.change(key, -10, 'sale', Object.assign({ ref: 'BAM-9' }, about), 'dev:o9|0'); await b.S.sync(); await a.S.sync();
  ok(a.S.qty(key) === 0 && a.S.places().check[key] === 'over', 'selling 10 of 3: the sheet takes 3, stock 0, item on Count again');
  b.S.change(key, 10, 'unsale', Object.assign({ ref: 'BAM-9' }, about), 'dev:o9|0|back'); await b.S.sync(); await a.S.sync();
  ok(a.S.qty(key) === 3 && !a.S.places().check[key], 'cancelling it gives back the 3 and takes it off Count again');
  a.S.count(key, 49, about); await a.S.sync(); await new Promise(r => setTimeout(r, 5));

  // a deleted order puts the stock back
  b.S.change(key, 1, 'unsale', about, 'BAM-5|0|undo'); await b.S.sync(); await a.S.sync();
  ok(a.S.qty(key) === 50, 'a deleted order gives the stock back');

  // the WhatsApp bot: a supplier LPO is on the way; stock goes up only when the warehouse says what came
  ok(!srv.call({ op: 'lpo', key: 'wrong', lpo: { no: 'L1', lines: [{ text: 'x', qty: 1 }] } }).ok, 'the bot needs the right key');
  const r1 = srv.call({ op: 'lpo', key: 'botkey-test', lpo: { no: 'LPO-77', supplier: 'Supplier A', section: 'bam', lines: [{ text: 'Bar', qty: 100, key: key }, { text: 'Unknown thing 2 inch', qty: 10 }] } });
  ok(r1.ok && r1.lines === 2, 'the LPO is taken');
  ok(srv.call({ op: 'lpo', key: 'botkey-test', lpo: { no: 'LPO-77', lines: [{ text: 'Bar', qty: 100 }] } }).already, 'the same LPO twice is kept once');
  await a.S.sync();
  ok(a.S.qty(key) === 50, 'an LPO on the way does not change the stock');
  ok(a.S.info(key).coming === 100, 'it shows 100 on the way');
  const lines = a.S.incoming(); ok(lines.length === 2, 'the warehouse sees both lines');
  // 60 came now (part delivery), 40 later
  a.S.receive('LPO-77#1', 60, '', about); ok(a.S.qty(key) === 110 && a.S.info(key).coming === 40, 'the phone shows 110 and 40 still coming');
  await a.S.sync(); await b.S.sync();
  ok(b.S.qty(key) === 110, 'the salesman sees 110 after goods arrived');
  ok(a.S.incoming().find(l => l.id === 'LPO-77#1').st === 'part', 'the line is a part delivery');
  a.S.receive('LPO-77#1', 40, '', about); await a.S.sync();
  ok(a.S.qty(key) === 150 && a.S.incoming().find(l => l.id === 'LPO-77#1').st === 'arrived', 'all arrived: 150');
  // the line the bot did not know: the warehouse picks the item, then confirms
  a.S.receive('LPO-77#2', 10, 'bam:kapusi|Bar|5"', { sec: 'bam', item: 'Bar', size: '5"' }); await a.S.sync();
  ok(a.S.info('bam:kapusi|Bar|5"').qty === null, 'goods arrived for an item never counted: still shown as not counted');
  ok(srv.sheets.Stock.rows.find(r => r[0] === 'bam:kapusi|Bar|5"')[4] === 10, 'but the sheet holds the 10 that came');
  // a salesman can't confirm deliveries
  const before = srv.sheets.Stock.rows.find(r => r[0] === key)[4];
  srv.call({ op: 'lpo', key: 'botkey-test', lpo: { no: 'LPO-78', section: 'bam', lines: [{ text: 'Bar', qty: 5, key: key }] } });
  await b.S.sync(); b.S.receive('LPO-78#1', 5, '', about); await b.S.sync();
  ok(srv.sheets.Stock.rows.find(r => r[0] === key)[4] === before, 'a salesman cannot confirm goods arrived');

  // orders to load
  b.S.order({ id: 'o1', no: 'BAM-20261224-001', sec: 'bam', cust: 'Test customer', lines: [{ n: 'Bar', s: '', q: 5 }, { n: 'Bar', s: '5"', q: 2 }] });
  await b.S.sync(); await a.S.sync();
  ok(a.S.orders().length === 1 && b.S.orders().length === 1, 'the warehouse sees the order to load; the salesman gets his own order back');
  a.S.load('o1', 0, false, { got: 1 }); await a.S.sync(); await a.S.sync();
  ok(a.S.orders()[0].st !== 'loaded' && a.S.orders()[0].loaded.s0 && a.S.orders()[0].loaded.s0.got === 1 && /"s0":\{"got":1/.test(String(srv.sheets.Orders.rows[1][7])), 'a short pick is kept on the sheet and the line stays open');
  a.S.load('o1', 0, true); a.S.load('o1', 1, true); await a.S.sync(); await a.S.sync();
  ok(!a.S.orders()[0].loaded.s0, 'loading the line clears its short mark');
  await b.S.sync();
  ok(b.S.orders()[0].loaded[0] != null, 'the salesman sees his lines loaded');
  b.S.place('check', 'bam:x1', 'over', true); b.S.place('check', 'bam:x2', 'miss', true); await b.S.sync(); await a.S.sync();
  ok(a.S.places().check['bam:x1'] === 'over' && !a.S.places().check['bam:x2'], 'a salesman can flag an oversold item, nothing else');
  a.S.place('check', 'bam:x1', 'ok', false); await a.S.sync(); await b.S.sync();
  ok(!b.S.places().check['bam:x1'], 'counting again takes it off the list for everyone');
  // the sale and its order in two different syncs: the order still gets its 'over'; a second open oversale keeps the flag
  a.S.count(key, 2, about); await a.S.sync(); await new Promise(r => setTimeout(r, 5));
  b.S.change(key, -5, 'sale', Object.assign({ ref: 'BAM-10' }, about), 'dev:o10|0'); await b.S.sync();
  b.S.order({ id: 'bam-dev-o10', no: 'BAM-10', sec: 'bam', lines: [{ n: 'Bar', q: 5, k: key }] }); await b.S.sync();
  ok(JSON.parse(srv.sheets.Orders.rows.find(r => r[0] === 'bam-dev-o10')[5])[0].over === 3, 'the order line gets over 3 even when its sale came in an earlier sync');
  b.S.change(key, -4, 'sale', Object.assign({ ref: 'BAM-11' }, about), 'dev:o11|0'); b.S.order({ id: 'bam-dev-o11', no: 'BAM-11', sec: 'bam', lines: [{ n: 'Bar', q: 4, k: key }] }); await b.S.sync();
  b.S.change(key, 5, 'unsale', Object.assign({ ref: 'BAM-10' }, about), 'dev:o10|0|back'); b.S.order({ id: 'bam-dev-o10', no: 'BAM-10', sec: 'bam', st: 'deleted', lines: [] }); await b.S.sync(); await a.S.sync();
  ok(a.S.places().check[key] === 'over', 'cancelling one oversold order keeps the flag while another oversold order is open');
  let d0;
  // two phones make the same order number: each order gets only its own oversale
  a.S.count(key, 1, about); await a.S.sync(); await new Promise(r => setTimeout(r, 5));
  b.S.change(key, -3, 'sale', Object.assign({ ref: 'BAM-SAME' }, about), 'pb:x1|0'); b.S.order({ id: 'bam-pb-x1', no: 'BAM-SAME', sec: 'bam', lines: [{ n: 'Bar', q: 3, k: key }] }); await b.S.sync();
  a.S.count(key, 5, about); await a.S.sync(); await new Promise(r => setTimeout(r, 5));
  d0 = makePhone(srv); d0.S.setUrl('https://x'); await d0.S.login('333333');
  d0.S.change(key, -1, 'sale', Object.assign({ ref: 'BAM-SAME' }, about), 'pd:x1|0'); d0.S.order({ id: 'bam-pd-x1', no: 'BAM-SAME', sec: 'bam', lines: [{ n: 'Bar', q: 1, k: key }] }); await d0.S.sync();
  const l1 = JSON.parse(srv.sheets.Orders.rows.find(r => r[0] === 'bam-pb-x1')[5])[0], l2 = JSON.parse(srv.sheets.Orders.rows.find(r => r[0] === 'bam-pd-x1')[5])[0];
  ok(l1.over === 2 && !l2.over, 'two orders with the same number: only the oversold one shows over (' + l1.over + '/' + l2.over + ')');
  // a lost sale reaches the owner only
  b.S.want(key, 20, { sec: 'bam', item: 'Bar', size: '' }); await b.S.sync(); await c.S.sync(); await a.S.sync();
  ok(c.S.missed().some(w => w.k === key && w.q === 20 && w.by) && a.S.missed().length === 0, 'Customer wanted 20: the owner sees it, the warehouse does not');
  ok(a.S.orders()[0].st === 'loaded', 'both lines ticked: loaded');

  // people: only the owner adds them
  ok(!(await a.S.people({})).ok, 'only the owner sees the people list');
  const p1 = await c.S.people({ add: { name: 'New man', role: 'salesman', pin: '444444' } });
  ok(p1.ok && p1.people.length === 4, 'the owner adds a salesman');
  ok(!(await c.S.people({ add: { name: 'Other', role: 'salesman', pin: '444444' } })).ok, 'two people cannot share a PIN');
  const d = makePhone(srv); d.S.setUrl('https://x'); ok((await d.S.login('444444')).ok, 'the new salesman logs in');
  await c.S.people({ off: 'New man' });
  d.S.change(key, -1, 'sale', about, 'X-1'); ok(!(await d.S.sync()), 'a removed person is shut out');
  await d.S.sync(); ok(d.S.session() === null, 'and their phone goes back to the PIN screen');
  // a salesman's sale waiting on the phone, then the owner logs in on that phone: the sale still goes, as the salesman's
  const q0 = srv.sheets.Stock.rows.find(r => r[0] === key)[4];
  b.offline = true; b.S.change(key, -2, 'sale', about, 'BAM-9|0'); b.S.logout();
  b.offline = false; ok((await b.S.login('111111')).ok, 'the owner logs in on the salesman\'s phone');
  await b.S.sync();
  ok(srv.sheets.Stock.rows.find(r => r[0] === key)[4] === q0 - 2 && b.S.status().waiting === 0, 'the waiting sale is sent with the salesman\'s login');
  ok(srv.sheets.Log.rows.some(r => r[9] === 'BAM-9|0' && r[2] === 'Salim'), 'and the Log says Salim sold it');

  // the PINs packed in the app: no sheet yet, or no internet
  const h = crypto.createHash('sha256').update('bam-app|555555').digest('hex');
  const e = makePhone(srv, { auth: { people: [{ h, name: 'Warehouse', role: 'warehouse' }] } });
  ok((await e.S.login('555555')).ok && e.S.session().role === 'warehouse' && !e.S.session().online, 'a packed PIN works with no sheet');
  ok(!(await e.S.login('123456')).ok, 'a wrong PIN is refused with no sheet');
  // Set up copies the packed people onto the People sheet: the same PIN then works on the sheet, online
  const code2 = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8').replace('var PACKED = [];', 'var PACKED = ' + JSON.stringify([{ h, name: 'Warehouse', role: 'warehouse' }, { h: crypto.createHash('sha256').update('bam-app|666666').digest('hex'), name: 'Boss', role: 'owner' }]) + ';');
  const srv2 = makeGoogle(code2); srv2.G.setUp();
  ok(srv2.sheets.People.rows.length === 3 && srv2.sheets.People.rows.slice(1).every(r => /^app:/.test(r[2])), 'Set up puts the packed people on the People sheet (owner too, no PIN asked)');
  const f = makePhone(srv2, { auth: { people: [{ h, name: 'Warehouse', role: 'warehouse' }] } }); f.S.setUrl('https://x');
  ok((await f.S.login('555555')).ok && f.S.session().online && f.S.session().role === 'warehouse', 'a packed PIN logs in online on the sheet');
  ok(!(await f.S.login('777777')).ok, 'a PIN on neither list is refused');
  // a phone that logged in online once can log in again with no internet
  a.offline = true; a.S.logout();
  ok((await a.S.login('222222')).ok && a.S.session().role === 'warehouse', 'logs in again with no internet');

  // rack places changed on the map: an extra place, a full shelf, a move; every phone gets them
  {
    const w1 = makePhone(srv), w2 = makePhone(srv), sm = makePhone(srv);
    for (const ph of [w1, w2, sm]) ph.S.setUrl('https://x');
    await w1.S.login('222222'); await w2.S.login('222222'); await sm.S.login('333333');
    w1.S.place('extra', 'bam:K-2', 'U-E01-2-M', true); w1.S.place('full', '', 'G-C01-1-L', true); w1.S.place('move', 'bam:K-9', 'G-A02-1-L', true);
    ok(w1.S.places().extra['bam:K-2'][0] === 'U-E01-2-M', 'the phone shows its extra place straight away');
    await w1.S.sync(); await w2.S.sync();
    const p2 = w2.S.places();
    ok(p2.extra['bam:K-2'] && p2.extra['bam:K-2'][0] === 'U-E01-2-M' && p2.full[0] === 'G-C01-1-L' && p2.moves['bam:K-9'] === 'G-A02-1-L', 'another phone gets the extra place, the full shelf and the move');
    ok(srv.sheets.Places.rows.filter(r => r[0] !== 'check').length === 4, 'the Places sheet has the three rows');
    w2.S.place('extra', 'bam:K-2', 'U-E01-2-M', false); await w2.S.sync(); await w1.S.sync();
    ok(!w1.S.places().extra['bam:K-2'] && srv.sheets.Places.rows.filter(r => r[0] !== 'check').length === 4, 'emptying the extra place reaches the first phone (same row, not a new one)');
    w1.S.place('fits', 'bam:K-2', '40', true); w1.S.place('fits', 'bam:K-2', '35', true); await w1.S.sync(); await w2.S.sync();
    ok(w2.S.places().fits['bam:K-2'] === 35 && srv.sheets.Places.rows.filter(r => r[0] !== 'check').length === 5, 'how many fitted at home reaches the other phone (one row per item)');
    sm.S.place('full', '', 'G-B01-1-L', true); await sm.S.sync();
    ok(srv.sheets.Places.rows.filter(r => r[0] !== 'check').length === 5, 'a salesman cannot change places');
  }

  // the log keeps every change
  ok(srv.sheets.Log.rows.length > 15, 'the Log sheet records the changes');
  console.log('server + phone stock tests: ' + n + ' passed');
})().catch(e => { console.error('FAILED:', e.message); console.error(e.stack); process.exit(1); });
