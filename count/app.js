/* Al Quoz Stock — staff count by voice or tap, rack by rack; the boss sees the shop fill up.
   Everything is kept on the phone (localStorage). Counts travel between phones as files (Send / Open files).
   Prices never come from the site: the boss opens a private prices file on his own phone. */
(function () {
'use strict';

/* ---------------- helpers ---------------- */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const money = n => 'AED ' + Math.round(n).toLocaleString('en-US');
const now = () => Date.now();
const uid = () => st.dev + '-' + now().toString(36) + Math.random().toString(36).slice(2, 5);
let tt;
function toast(msg, bad) { const t = $('toast'); t.textContent = msg; t.className = 'toast on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => { t.className = 'toast' + (bad ? ' bad' : ''); }, bad ? 3800 : 1700); }
function buzz() { try { navigator.vibrate && navigator.vibrate(18); } catch (e) {} }
const r3 = n => Math.round(n * 1000) / 1000;
const safePhoto = s => typeof s === 'string' && s.length < 400000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(s);
/* photos live in IndexedDB (big), records only keep pid = the photo's id */
const PDB = (() => { let dbp;
  const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('aq_photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  return {
    put: (k, v) => db().then(d => new Promise((res, rej) => { const t = d.transaction('p', 'readwrite'); t.objectStore('p').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); })),
    get: k => db().then(d => new Promise(res => { const q = d.transaction('p').objectStore('p').get(k); q.onsuccess = () => res(q.result || ''); q.onerror = () => res(''); })).catch(() => ''),
    del: k => db().then(d => { d.transaction('p', 'readwrite').objectStore('p').delete(k); }).catch(() => {})
  }; })();
function fillPhotos(root) { (root || document).querySelectorAll('img[data-pid]').forEach(im => { const k = im.dataset.pid; im.removeAttribute('data-pid'); PDB.get(k).then(v => { if (safePhoto(v)) im.src = v; else im.remove(); }); }); }
function photoTag(r, cls) { return r && r.pid ? `<img${cls ? ' class="' + cls + '"' : ''} data-pid="${esc(r.pid)}" alt="">` : ''; }
function on(sel, ev, fn, root) { (root || document).querySelectorAll(sel).forEach(e => e.addEventListener(ev, fn)); }

/* ---------------- stored data ---------------- */
const KEY = 'aq_stock_v3', OLD = 'aq_count_v1', BKEY = 'aq_boss_v3', PKEY = 'aq_boss_prices';
let st = load();
let boss = loadBoss();
let PRICES = null; try { const p = JSON.parse(localStorage.getItem(PKEY) || 'null'); if (p && p.items) PRICES = p; } catch (e) {}
function load() {
  let d = null; try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (!d) {
    d = { v: 3, name: '', dev: Math.random().toString(36).slice(2, 8), shopKey: '', noCode: false, racks: {}, recs: [], cur: null, sentAt: 0, sentN: 0, mins: {}, layout: {} };
    // bring over counts made with the first version of the page
    try { const o = JSON.parse(localStorage.getItem(OLD) || 'null');
      if (o && o.recs) { d.name = o.name || ''; d.dev = o.dev || d.dev; d.shopKey = o.shopKey || ''; d.noCode = !!o.noCode;
        d.recs = o.recs.map(r => Object.assign({ kind: 'count', rack: r.place || 'Old count', shelf: '' }, r)); d.sentN = o.sentN || 0; d.sentAt = o.sentAt || 0; } } catch (e) {}
  }
  d.racks = d.racks || {}; d.mins = d.mins || {}; d.layout = d.layout || {};
  return d;
}
function unesc(x) { return String(x).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); return true; } catch (e) { toast('Phone memory is full. Send counts to the boss now.', true); return false; } }
function loadBoss() { try { const b = JSON.parse(localStorage.getItem(BKEY) || 'null'); if (b && b.recs) return b; } catch (e) {} return { recs: {}, racks: {}, files: [] }; }
function saveBoss() {
  try { localStorage.setItem(BKEY, JSON.stringify(boss)); }
  catch (e) { const lite = JSON.parse(JSON.stringify(boss)); Object.values(lite.recs).forEach(r => { if (r.photo) { r.photo = ''; r.hadPhoto = 1; } }); try { localStorage.setItem(BKEY, JSON.stringify(lite)); } catch (e2) {} }
}

/* ---------------- item list ---------------- */
const CATS = window.FT_CATS || [];
const IMG = window.FT_IMG ? '../' + window.FT_IMG : '';
const S = window.AQ_SIZES;
const GICON = { 'Cable and electrical': '🔌', 'Fasteners': '🔩', 'Pipes and fittings': '🚰', 'Other': '📦', 'Cutting and abrasives': '💿', 'Hand tools': '🔧', 'Safety': '🦺', 'Power tools': '🛠️', 'Lifting, locks and hardware': '🔒', 'Welding': '⚡', 'Building materials': '🧱', 'Paint, chemicals, sealants': '🎨', 'Pumps and motors': '⚙️' };
const UNIT_HI = { pcs: 'पीस', box: 'डिब्बा', set: 'सेट', m: 'मीटर', roll: 'रोल', sheet: 'शीट', kg: 'किलो', length: 'लंबाई', pkt: 'पैकेट', pair: 'जोड़ी', bag: 'बोरी', drum: 'ड्रम', gallon: 'गैलन', carton: 'कार्टन', bundle: 'बंडल' };
let SHOP = null, ITEMS = [], BYKEY = {};
function catUnits(name, cat) {
  const n = (name + ' ' + cat).toUpperCase();
  if (/HOSE|TUBE/.test(n) && !/CLAMP|CONNECTOR|FITTING|COUPL/.test(n)) return ['m', 'roll', 'pcs'];
  if (/SHEET/.test(n)) return ['sheet', 'kg', 'pcs'];
  if (/PIPE\b|PIPES/.test(n) && !/FITTING|NIPPLE|ELBOW|TEE/.test(n)) return ['length', 'm', 'pcs'];
  return ['pcs', 'box', 'set'];
}
const FRAC = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅛': '1/8', '⅜': '3/8' };
function normName(s) { return ' ' + String(s).toUpperCase().replace(/(\d)\s*([½¼¾⅛⅜])/g, '$1-$2').replace(/[½¼¾⅛⅜]/g, c => FRAC[c]).replace(/\bDISC\b/g, 'DISK').replace(/\bINCHES\b/g, 'INCH').replace(/["”″]/g, ' INCH ').replace(/(\d)\s*(MM|MTR|M|KG|HP|V|W|A|PCS)\b/g, '$1$2').replace(/[^A-Z0-9.\/\s½¼¾⅛⅜]/g, ' ').replace(/(^|[^\d.\/])(\d)([1357]\/(?:2|4|8|16))(?!\d)/g, '$1$2-$3').replace(/(\d)\s+(\d+\/\d+)/g, '$1-$2').replace(/\s+/g, ' ').trim() + ' '; }
function buildItems() {
  ITEMS = []; BYKEY = {};
  if (SHOP) SHOP.items.forEach((it, i) => {
    const o = { key: 'L:' + it[0] + '|' + it[1], name: it[0], group: SHOP.groups[it[2]], unit: it[1], units: [it[1]].concat(['pcs', 'box', 'pkt', 'set', 'm', 'roll', 'kg'].filter(u => u !== it[1])).slice(0, 6), f: it[3], src: 'shop' };
    o.h = normName(o.name); ITEMS.push(o); BYKEY[o.key] = o;
  });
  CATS.forEach((c, ci) => c.items.forEach((p, pi) => {
    const o = { key: c.slug + '#' + pi, name: p[0], group: c.name, photo: p[3] ? IMG + p[3] : '', range: p[2], sizes: S.sizesFor(p[2]), red: /×/.test(String(p[2]).split('·')[0]) && !S.sizesFor(p[2]).length,
      vars: [].concat((window.FT_CHOICES ? window.FT_CHOICES.matOpts(p[4]).opts : []).filter((x, i, a) => a.length > 1), window.FT_CHOICES ? window.FT_CHOICES.specOpts(p[1]) : []).filter((x, i, a) => a.indexOf(x) === i),
      units: catUnits(p[0], c.name), src: 'cat', mat: p[4] || '' };
    o.unit = o.units[0]; o.h = normName(o.name + ' ' + c.name + ' ' + o.mat); ITEMS.push(o); BYKEY[o.key] = o;
  }));
}
const NUMW = { ZERO: 0, ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX: 6, SEVEN: 7, EIGHT: 8, NINE: 9, TEN: 10, ELEVEN: 11, TWELVE: 12, THIRTEEN: 13, FOURTEEN: 14, FIFTEEN: 15, SIXTEEN: 16, SEVENTEEN: 17, EIGHTEEN: 18, NINETEEN: 19, TWENTY: 20, THIRTY: 30, FORTY: 40, FIFTY: 50, SIXTY: 60, SEVENTY: 70, EIGHTY: 80, NINETY: 90, HUNDRED: 100 };
const UNITW = { PIECE: 'pcs', PIECES: 'pcs', PCS: 'pcs', PC: 'pcs', NOS: 'pcs', BOX: 'box', BOXES: 'box', PACKET: 'pkt', PACKETS: 'pkt', PKT: 'pkt', ROLL: 'roll', ROLLS: 'roll', METER: 'm', METERS: 'm', METRE: 'm', METRES: 'm', MTR: 'm', SET: 'set', SETS: 'set', KG: 'kg', KILO: 'kg', KILOS: 'kg', PAIR: 'pair', PAIRS: 'pair', BAG: 'bag', BAGS: 'bag', CARTON: 'carton', LENGTH: 'length', LENGTHS: 'length' };
/* "drill bit 10 mm 12 pieces" -> {q:"DRILL BIT 10MM", qty:12, unit:'pcs'} */
function parseSaid(text) {
  let s = String(text || '').toUpperCase().replace(/[,]/g, ' ').replace(/\bHALF INCH\b/g, '1/2 INCH').replace(/\bQUARTER INCH\b/g, '1/4 INCH').replace(/\bTHREE QUARTER INCH\b/g, '3/4 INCH').replace(/\bINCHES\b/g, 'INCH').replace(/\bMILLIMET(?:RE|ER)S?\b/g, 'MM').replace(/\bPOINT\b/g, '.');
  s = s.replace(/\b([A-Z]+)\b/g, (w) => NUMW[w] != null ? String(NUMW[w]) : w).replace(/(\d+)\s+(\d)\b/g, (m, a, b) => (a.endsWith('0') && +a >= 20 && +a < 100) ? String(+a + +b) : m);
  let words = s.split(/\s+/).filter(Boolean), qty = 0, unit = '';
  if (words.length && UNITW[words[words.length - 1]]) { unit = UNITW[words.pop()]; }
  if (words.length > 1 && /^\d+(\.\d+)?$/.test(words[words.length - 1]) && !/^(MM|INCH|M|KG)$/.test(words[words.length - 1])) qty = parseFloat(words.pop());
  else if (words.length > 1 && /^\d+(\.\d+)?$/.test(words[0]) && !/^(MM|INCH)$/.test(words[1] || '')) qty = parseFloat(words.shift());   // "12 drill bits"
  if (words.length && UNITW[words[words.length - 1]] && !unit) unit = UNITW[words.pop()];
  return { q: words.join(' '), qty, unit };
}
function search(q, limit) {
  const words = normName(q).trim().split(' ').filter(w => w && w.length > 0).map(w => w.replace(/S$/, '').length > 2 ? w.replace(/S$/, '') : w);
  if (!words.length) return [];
  const out = [];
  for (const it of ITEMS) {
    let sc = 0, hit = 0, numMiss = 0;
    for (const w of words) {
      let i = it.h.indexOf(w);
      if (/^\d/.test(w)) { while (i >= 0 && (/[\d.\/-]/.test(it.h[i - 1] || ' ') || (/\d$/.test(w) && /[\d.\/-]/.test(it.h[i + w.length] || ' ')))) i = it.h.indexOf(w, i + 1); }   // "50MM" must not hit "150MM"; "1" must not hit "1/2", "12" or "1-1/2"
      if (i >= 0) { hit++; sc += w.length + (it.h[i - 1] === ' ' ? 2 : 0) + (/\d/.test(w) ? 3 : 0); } else if (/^\d/.test(w)) numMiss++;
    }
    if (hit && hit >= Math.max(1, words.length - (words.length > 2 ? 1 : 0))) { if (hit === words.length) sc += 6; if (numMiss) sc -= 20; sc -= it.name.length / 60; out.push({ it, sc, part: hit < words.length }); }
  }
  out.sort((a, b) => b.sc - a.sc);
  const res = out.slice(0, limit || 40);
  search.partial = !!(res[0] && res[0].part);   // the best one misses a word that was said (often the size): never pick it by itself
  return res.map(x => x.it);
}

/* ---------------- records, racks, stock ---------------- */
function allRecs() {
  const m = {};
  Object.values(boss.recs).forEach(r => { m[r.id] = r; });
  st.recs.forEach(r => { m[r.id] = r; });
  return Object.values(m).filter(r => !r.del).sort((a, b) => a.t - b.t);
}
function myRecs() { return st.recs.filter(r => !r.del); }
function rackNo(n) { const m = String(n).match(/(\d+)/); return m ? +m[1] : 999; }
function allRacks() {
  const m = {};
  const add = (r, mine) => { if (!r || !r.name) return; const o = m[r.name] || (m[r.name] = { name: r.name, shelves: 1, done: {}, t: r.t || 0 });
    o.shelves = Math.max(o.shelves, r.shelves || 1); Object.assign(o.done, r.done || {}); if (r.x != null && (mine || o.x == null)) { o.x = r.x; o.y = r.y; o.rot = r.rot; } };
  Object.values(boss.racks || {}).forEach(r => add(r));
  Object.values(st.racks).forEach(r => add(r, true));
  allRecs().forEach(r => { if (r.kind === 'count' && r.rack && !m[r.rack]) add({ name: r.rack, shelves: Math.max(1, +r.shelf || 1) }); else if (r.kind === 'count' && m[r.rack] && +r.shelf > m[r.rack].shelves) m[r.rack].shelves = +r.shelf; });
  Object.keys(st.layout).forEach(n => { if (m[n]) Object.assign(m[n], st.layout[n]); });
  return Object.values(m).sort((a, b) => rackNo(a.name) - rackNo(b.name) || a.name.localeCompare(b.name));
}
function rackState(rk, recs) {
  const lines = recs.filter(r => r.kind === 'count' && r.rack === rk.name);
  const doneN = Object.keys(rk.done || {}).filter(k => +k >= 1 && +k <= rk.shelves).length;
  const shelvesWith = new Set(lines.map(r => String(r.shelf)));
  const pct = rk.shelves ? doneN / rk.shelves : 0;
  return { lines: lines.length, doneN, pct, s: doneN >= rk.shelves ? 2 : (lines.length || doneN ? 1 : 0), shelvesWith };
}
function priceOf(r) { if (!PRICES || !r.key || r.key.indexOf('L:') !== 0) return 0; const b = PRICES.items[r.key.slice(2)]; return b && (r.unit === (r.listUnit || r.key.split('|').pop())) ? b[2] : 0; }
function lineKey(r) { return [r.key, r.size || '', r.type || '', r.unit].join('|'); }
/* stock per item line: counted + in - out, and where it is */
function stockLines(recs) {
  const m = {};
  const lastCount = {};   // a move made before an item's latest count is already inside that count
  recs.forEach(r => { if (r.kind === 'count') { const k = lineKey(r); lastCount[k] = Math.max(lastCount[k] || 0, r.t || 0); } });
  recs.forEach(r => {
    const k = lineKey(r);
    const x = m[k] || (m[k] = { k, key: r.key, item: r.item, group: r.group, size: r.size || '', type: r.type || '', unit: r.unit, counted: 0, inQ: 0, outQ: 0, early: 0, where: {}, by: {}, n: 0, photo: '', listUnit: r.listUnit });
    if (r.kind === 'in' || r.kind === 'out') { if (lastCount[k] && (r.t || 0) <= lastCount[k]) { x.early++; return; } if (r.kind === 'in') x.inQ += r.qty; else x.outQ += r.qty; }
    else { x.counted += r.qty; const w = r.rack + (r.shelf ? ' · S' + r.shelf : ''); x.where[w] = r3((x.where[w] || 0) + r.qty); x.by[r.by] = 1; x.n++; }
  });
  return Object.values(m).map(x => { x.counted = r3(x.counted); x.inQ = r3(x.inQ); x.outQ = r3(x.outQ); x.bal = r3(x.counted + x.inQ - x.outQ); x.price = priceOf(x); x.value = Math.max(0, x.bal) * x.price; return x; });
}

/* ---------------- screens ---------------- */
let tab = 'shop', sub = null, mapMode = 'progress', editMap = false;
function bar(title, small, back, right) {
  $('top').innerHTML = `<div class="bar">${back ? '<button class="bk" id="bk" aria-label="Back">‹</button>' : ''}<h1>${esc(title)}${small ? '<small>' + esc(small) + '</small>' : ''}</h1>${right || ''}</div>`;
  if (back) $('bk').onclick = back;
}
function setTab(t, s) { tab = t; sub = s || null; render(); window.scrollTo(0, 0); }
on('#tabs button', 'click', e => setTab(e.currentTarget.dataset.tab));
function render() { render0(); fillPhotos(); }
function render0() {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (!st.name) { $('tabs').classList.add('hide'); return vWelcome(); }
  $('tabs').classList.remove('hide');
  ({ shop: vShop, count: vCount, find: vFind, moves: vMoves, boss: vBoss })[tab]();
}

/* welcome */
function vWelcome() {
  bar('Al Quoz Stock', 'Fakhri Tools · Al Quoz');
  $('app').innerHTML = `<div class="card" style="text-align:center;padding:26px 18px">
    <img src="icon-192.png" alt="" style="width:88px;height:88px;border-radius:22px;box-shadow:var(--sh)">
    <h2 style="margin:14px 0 4px;font-size:24px;letter-spacing:-.02em">Count the shop, rack by rack</h2>
    <p class="mut" style="margin:0 0 16px">Say the item and the number, or tap it. Everything is saved on this phone.</p>
    <input class="f" id="nm" autocomplete="name" placeholder="Your name · आपका नाम" style="text-align:center">
    <button class="btn" id="go">Start<span class="hi">शुरू करें</span></button></div>
    ${SHOP ? '<div class="note blue">✓ Shop list is open on this phone: ' + SHOP.items.length.toLocaleString() + ' items.</div>' : (window.AQ_SHOP_ENC ? '<div class="note">Open the <b>staff link</b> from the boss once, so you can find all shop items by name.</div>' : '')}`;
  $('go').onclick = () => { const n = $('nm').value.trim(); if (!n) return toast('Type your name', true); st.name = n; save(); setTab(tab === 'boss' ? 'boss' : 'shop'); };
}

/* SHOP: progress + map */
function vShop() {
  const recs = allRecs(), racks = allRacks();
  if (sub && sub.rack) return vRack(sub.rack);
  const stt = racks.map(r => rackState(r, recs)), done = stt.filter(s => s.s === 2).length;
  const pct = racks.length ? Math.round(done / racks.length * 100) : 0;
  const counts = recs.filter(r => r.kind === 'count');
  const value = PRICES ? stockLines(recs).reduce((a, x) => a + x.value, 0) : 0;
  bar('Al Quoz Stock', st.name + ' · Fakhri Tools Al Quoz', null, `<button class="pill" id="snd">📤 ${unsent() ? unsent() + ' to send' : 'Send'}</button>`);
  let h = `<div class="hero">${ring(pct)}<div style="flex:1"><div class="k">Racks finished</div><div class="v">${done} of ${racks.length || 0}</div>
    <div class="mut">${counts.length.toLocaleString()} counts · ${new Set(counts.map(r => r.key)).size.toLocaleString()} different items${PRICES ? ' · <b style="color:var(--ok2)">' + money(value) + '</b> on the shelves' : ''}</div></div></div>`;
  if (!racks.length) h += `<div class="card"><h3>Start here</h3><p class="mut" style="margin:0 0 6px">Add the racks of the shop. Give each rack a number (stick a paper on it), and say how many shelves it has. It takes a few seconds.</p>
    <button class="btn" id="add1">＋ Add the first rack</button></div>`;
  else {
    h += mapHtml(racks, recs);
    h += `<div class="row2"><button class="btn dark" id="add">＋ Add rack</button><button class="btn" id="cnt">🎙️ Count</button></div>`;
  }
  if (!SHOP && window.AQ_SHOP_ENC) h += `<div class="note">Open the <b>staff link</b> the boss sent on WhatsApp once, to find all ${'4,000+'} shop items by name.</div>`;
  $('app').innerHTML = h;
  bindMap(racks);
  $('snd').onclick = sendSheet;
  const a = $('add') || $('add1'); if (a) a.onclick = () => addRackSheet();
  const c = $('cnt'); if (c) c.onclick = () => setTab('count');
}
function ring(pct, size, color) {
  size = size || 96; const r = size / 2 - 8, c = 2 * Math.PI * r;
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="10"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color || 'url(#g1)'}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}" style="transition:stroke-dashoffset .8s"/>
    <defs><linearGradient id="g1" x1="0" x2="1"><stop offset="0" stop-color="#10b981"/><stop offset="1" stop-color="#059669"/></linearGradient></defs></svg><b>${pct}%</b></div>`;
}
/* map: 12 columns; a rack is 3 x 1 cells (or 1 x 3 turned) */
const COLS = 12;
function autoPlace(racks) {
  let placed = 0;   // once a rack has been shown somewhere it keeps that spot (saved), so moving one rack never shuffles the others
  const taken = new Set(); racks.forEach(r => { if (r.x != null) cells(r).forEach(c => taken.add(c)); });
  racks.forEach(r => {
    if (r.x != null) return;
    for (let y = 0; y < 90; y += 3) for (let x = 0; x <= COLS - 3; x += 4) {
      const t = { x, y, rot: 0 }; if (cells(t).every(c => !taken.has(c))) { r.x = x; r.y = y; r.rot = 0; cells(r).forEach(c => taken.add(c)); st.layout[r.name] = { x, y, rot: 0 }; placed = 1; return; }
    }
  });
  if (placed) save();
}
function cells(r) { const w = r.rot ? 2 : 3, hh = r.rot ? 3 : 2, out = []; for (let i = 0; i < w; i++) for (let j = 0; j < hh; j++) out.push((r.x + i) + ',' + (r.y + j)); return out; }
function mapHtml(racks, recs) {
  autoPlace(racks);
  const rows = Math.max(8, ...racks.map(r => r.y + (r.rot ? 3 : 2) + 2));
  const val = {}; let maxV = 0;
  if (PRICES) { stockLines(recs.filter(r => r.kind === 'count')).forEach(() => {}); recs.forEach(r => { if (r.kind !== 'count') return; const v = r.qty * priceOf(r); val[r.rack] = (val[r.rack] || 0) + v; }); maxV = Math.max(0, ...Object.values(val)); }
  const tiles = racks.map(r => {
    const s = rackState(r, recs), v = val[r.name] || 0;
    const fillH = mapMode === 'value' && PRICES ? (maxV ? Math.max(6, v / maxV * 100) : 0) : Math.round(s.pct * 100) || (s.lines ? 12 : 0);
    const style = mapMode === 'value' && PRICES ? `background:linear-gradient(0deg,rgba(124,58,237,${0.15 + 0.5 * (maxV ? v / maxV : 0)}),rgba(124,58,237,.05))` : '';
    const lbl = mapMode === 'value' && PRICES ? (v ? money(v) : '—') : (s.s === 2 ? '✓ done' : s.lines ? s.lines + (s.lines === 1 ? ' count' : ' counts') : r.shelves + ' shelves');
    return `<div class="rk st${s.s}${mapMode === 'value' && PRICES && v ? ' hot' : ''}" data-rk="${esc(r.name)}" data-x="${r.x}" data-y="${r.y}" data-rot="${r.rot ? 1 : 0}"
      style="left:calc(${r.x} * var(--c));top:calc(${r.y} * var(--c));width:calc(${r.rot ? 2 : 3} * var(--c) - 6px);height:calc(${r.rot ? 3 : 2} * var(--c) - 6px)">
      <div class="fill" style="height:${fillH}%;${style}"></div><b>${esc(r.name.replace(/^Rack\s*/i, 'Rack '))}</b><small>${esc(lbl)}</small></div>`;
  }).join('');
  return `<div class="mapwrap"><div class="maptools"><div class="seg"><button data-mm="progress" class="${mapMode === 'progress' ? 'on' : ''}">Progress</button>${PRICES ? `<button data-mm="value" class="${mapMode === 'value' ? 'on' : ''}">Money</button>` : ''}</div>
    <button class="btn ghost sm" id="edm" style="margin:0">${editMap ? '✓ Done moving' : '✥ Move racks'}</button></div>
    <div class="map" id="map" style="--rows:${rows}">${tiles}<div class="door">DOOR</div></div>
    <div class="legend">${mapMode === 'value' && PRICES ? '<span><i style="background:#c4b5fd"></i>More money = darker</span>' : '<span><i style="background:#e2e8f0"></i>Not started</span><span><i style="background:#fcd34d"></i>Counting</span><span><i style="background:#6ee7b7"></i>Finished</span>'}<span>${editMap ? 'Drag a rack to move it. Tap to turn it.' : 'Tap a rack to open it.'}</span></div></div>`;
}
function bindMap(racks) {
  const map = $('map'); if (!map) return;
  const size = () => { const c = map.clientWidth / COLS; map.style.setProperty('--c', c + 'px'); map.style.height = (c * +map.style.getPropertyValue('--rows')) + 'px'; map.style.backgroundSize = c + 'px ' + c + 'px'; return c; };
  let c = size(); window.onresize = () => { c = size(); };
  on('[data-mm]', 'click', e => { mapMode = e.currentTarget.dataset.mm; render(); });
  $('edm').onclick = () => { editMap = !editMap; render(); };
  map.querySelectorAll('.rk').forEach(el => {
    const name = el.dataset.rk;
    if (!editMap) { el.onclick = () => { setTab('shop', { rack: name }); }; return; }
    let sx, sy, ox, oy, moved = false;
    el.onpointerdown = e => { e.preventDefault(); el.setPointerCapture(e.pointerId); sx = e.clientX; sy = e.clientY; ox = +el.dataset.x; oy = +el.dataset.y; moved = false; el.classList.add('drag'); };
    el.onpointermove = e => { if (!el.classList.contains('drag')) return; const dx = Math.round((e.clientX - sx) / c), dy = Math.round((e.clientY - sy) / c); if (dx || dy) moved = true;
      const rot = +el.dataset.rot, nx = Math.max(0, Math.min(COLS - (rot ? 2 : 3), ox + dx)), ny = Math.max(0, oy + dy); el.style.left = (nx * c) + 'px'; el.style.top = (ny * c) + 'px'; el.dataset.nx = nx; el.dataset.ny = ny; };
    el.onpointerup = () => { el.classList.remove('drag');
      const L = st.layout[name] = st.layout[name] || { x: ox, y: oy, rot: +el.dataset.rot };
      const was = { x: L.x, y: L.y, rot: L.rot };
      if (moved) { L.x = +el.dataset.nx; L.y = +el.dataset.ny; } else { L.rot = L.rot ? 0 : 1; if (L.x > COLS - (L.rot ? 2 : 3)) L.x = COLS - (L.rot ? 2 : 3); }
      const mine = new Set(cells(L)), others = allRacks().filter(r => r.name !== name && r.x != null);
      if (others.some(r => cells(r).some(c => mine.has(c)))) { Object.assign(L, was); toast('Another rack is there. Put it on an empty spot.', true); }
      if (st.racks[name]) Object.assign(st.racks[name], L);
      save(); render(); };
  });
}
function addRackSheet(after) {
  const names = allRacks().map(r => r.name), n = Math.max(0, ...names.map(rackNo).filter(x => x < 999)) + 1;
  let shelves = 4;
  openSheet(`<h3 style="margin:4px 2px 10px;font-size:20px">New rack</h3>
    <div class="lbl">Rack name</div><input class="f" id="rn" value="Rack ${n}">
    <div class="lbl">How many shelves? <span class="mut">(top to bottom)</span></div>
    <div class="chips" id="sh">${[1, 2, 3, 4, 5, 6, 7, 8].map(i => `<button class="chip${i === shelves ? ' on' : ''}" data-s="${i}">${i}</button>`).join('')}</div>
    <p class="mut">Floor, store room or a pile outside? Name it that way and pick 1.</p>
    <button class="btn" id="ok">Add rack</button>`);
  on('#sh .chip', 'click', e => { shelves = +e.currentTarget.dataset.s; document.querySelectorAll('#sh .chip').forEach(x => x.classList.toggle('on', +x.dataset.s === shelves)); });
  $('ok').onclick = () => {
    const name = $('rn').value.trim().replace(/\s+/g, ' '); if (!name) return toast('Type a name', true);
    if (names.some(x => x.toLowerCase() === name.toLowerCase()) && !confirm(name + ' is already there. Change its shelves to ' + shelves + '?')) return;
    st.racks[name] = Object.assign(st.racks[name] || { done: {} }, { name, shelves, t: now() }); save(); closeSheet(); buzz(); toast('✓ ' + name + ' added');
    if (after) after(name); else render();
  };
}

/* one rack: shelves top to bottom */
function vRack(name) {
  const recs = allRecs(), rk = allRacks().find(r => r.name === name);
  if (!rk) { sub = null; return render(); }
  const s = rackState(rk, recs);
  bar(name, rk.shelves + ' shelves · ' + s.lines + ' counts', () => setTab('shop'));
  let h = `<div class="rackview">`;
  for (let i = 1; i <= rk.shelves; i++) {
    const L = recs.filter(r => r.kind === 'count' && r.rack === name && String(r.shelf) === String(i)), d = rk.done && rk.done[i];
    const v = PRICES ? L.reduce((a, r) => a + r.qty * priceOf(r), 0) : 0;
    h += `<button class="shelf ${d ? 'done' : L.length ? 'part' : ''}" data-sh="${i}"><div class="n">${d ? '✓' : i}</div><div class="t"><b>Shelf ${i}${i === 1 ? ' (top)' : i === rk.shelves && rk.shelves > 1 ? ' (bottom)' : ''}</b>
      <span class="mut">${L.length ? L.length + ' items counted' : 'Not counted yet'}${v ? ' · ' + money(v) : ''}${d ? ' · finished' : ''}</span></div><div class="go">›</div></button>`;
  }
  h += `</div><button class="btn" id="cnt">🎙️ Count ${esc(name)}</button>`;
  const L = recs.filter(r => r.kind === 'count' && r.rack === name);
  if (L.length) h += `<h2 class="sec">On this rack</h2>` + L.slice().reverse().slice(0, 80).map(r => recRow(r, true)).join('');
  h += `<button class="btn ghost" id="shl" style="margin-top:18px">Change number of shelves</button>`;
  $('app').innerHTML = h;
  on('[data-sh]', 'click', e => { st.cur = { rack: name, shelf: +e.currentTarget.dataset.sh }; save(); setTab('count'); });
  $('cnt').onclick = () => { const first = [...Array(rk.shelves).keys()].map(i => i + 1).find(i => !(rk.done && rk.done[i])) || 1; st.cur = { rack: name, shelf: first }; save(); setTab('count'); };
  $('shl').onclick = () => { const n = prompt('How many shelves does ' + name + ' have?', rk.shelves); if (n && +n >= 1 && +n <= 20) { st.racks[name] = Object.assign(st.racks[name] || { name, done: {} }, { name, shelves: Math.max(+n, ...L.map(r => +r.shelf || 1)) }); save(); render(); } };
  bindRecRows();
}
function recRow(r, mineOnly) {
  const it = BYKEY[r.key], img = it && it.photo;
  const del = r.by === st.name && st.recs.some(x => x.id === r.id);
  return `<div class="item">${r.pid ? photoTag(r) : img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">` : `<div class="ic">${GICON[r.group] || '📦'}</div>`}
    <div class="t"><b>${esc(r.item)}</b><span>${esc([r.size, r.type].filter(Boolean).join(' · '))}${r.size || r.type ? ' · ' : ''}${esc(r.rack)}${r.shelf ? ' · shelf ' + r.shelf : ''} · ${esc(r.by)}</span></div>
    <div class="q">${r.kind === 'out' ? '−' : r.kind === 'in' ? '+' : ''}${fmt(r.qty)} <small>${esc(r.unit)}</small></div>${del ? `<button class="x" data-del="${esc(r.id)}" aria-label="Delete">🗑</button>` : ''}</div>`;
}
function bindRecRows() {
  on('[data-del]', 'click', e => { const r = st.recs.find(x => x.id === e.currentTarget.dataset.del);
    if (r && confirm('Delete this?\n' + r.item + ' ' + (r.size || '') + ' — ' + r.qty + ' ' + r.unit)) { r.del = now(); r.sent = 0; if (r.pid) { PDB.del(r.pid); r.pid = ''; } save(); render(); } });
}

/* COUNT: the shelf you are on, voice + search */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let heard = null, rec = null;
function vCount() {
  const racks = allRacks();
  if (!st.cur || !racks.find(r => r.name === st.cur.rack)) {
    bar('Count', 'Pick the rack you are at');
    $('app').innerHTML = (racks.length ? `<h2 class="sec">Which rack are you at? <span class="hi">आप किस रैक पर हैं?</span></h2><div class="chips">${racks.map(r => `<button class="chip" data-r="${esc(r.name)}" style="min-width:90px;padding:14px">${esc(r.name)}</button>`).join('')}</div>` : '<div class="empty"><i>🗄️</i>No racks yet.</div>') +
      `<button class="btn dark" id="add" style="margin-top:16px">＋ Add rack</button>`;
    on('[data-r]', 'click', e => { st.cur = { rack: e.currentTarget.dataset.r, shelf: 1 }; save(); render(); });
    $('add').onclick = () => addRackSheet(name => { st.cur = { rack: name, shelf: 1 }; save(); render(); });
    return;
  }
  const rk = racks.find(r => r.name === st.cur.rack), shelf = st.cur.shelf || 1;
  const recs = allRecs().filter(r => r.kind === 'count' && r.rack === rk.name && String(r.shelf) === String(shelf));
  bar('Counting', st.name, null, `<button class="pill" id="snd">📤 ${unsent() ? unsent() + ' to send' : 'Send'}</button>`);
  let h = `<div class="where"><div style="flex:1"><span class="mut" style="color:#94a3b8">You are at <span style="display:inline">· यहाँ गिन रहे हैं</span></span><b style="display:block">${esc(rk.name)} · Shelf ${shelf}<span style="font-size:14px;font-weight:600;opacity:.7"> of ${rk.shelves}</span></b></div><button id="chg">Change</button></div>`;
  if (SR) h += `<button class="mic" id="mic"><i>🎙️</i><span>Tap and say item + number<span class="hi">आइटम और गिनती बोलें</span></span></button>`;
  h += `<input class="search" id="q" placeholder="${SR ? 'Or type' : 'Type or tap 🎤 on the keyboard'}: e.g. cable lug 50mm 40" autocomplete="off" enterkeyhint="search">`;
  h += `<div id="res">${heard ? resultsHtml(heard) : ''}</div>`;
  h += `<h2 class="sec">On this shelf (${recs.length})</h2>` + (recs.length ? recs.slice().reverse().map(r => recRow(r)).join('') : '<p class="mut" style="margin:0 4px">Nothing yet. Start at the left of the shelf.</p>');
  h += `<div class="row2" style="margin-top:12px"><button class="btn ghost" id="oth">📷 Not in list</button><button class="btn ok" id="done">✓ Shelf done</button></div>`;
  $('app').innerHTML = h;
  bindRecRows();
  $('snd').onclick = sendSheet;
  $('chg').onclick = () => openSheet(`<h3 style="margin:4px 2px 10px">Where are you?</h3><div class="lbl">Shelf of ${esc(rk.name)}</div><div class="chips">${[...Array(rk.shelves).keys()].map(i => `<button class="chip${i + 1 === shelf ? ' on' : ''}" data-s="${i + 1}">${i + 1}${rk.done && rk.done[i + 1] ? '<small>✓</small>' : ''}</button>`).join('')}</div>
    <div class="lbl">Other rack</div><div class="chips">${racks.map(r => `<button class="chip${r.name === rk.name ? ' on' : ''}" data-r="${esc(r.name)}">${esc(r.name)}</button>`).join('')}</div><button class="btn dark" id="add2" style="margin-top:14px">＋ Add rack</button>`, box => {
      on('[data-s]', 'click', e => { st.cur.shelf = +e.currentTarget.dataset.s; save(); closeSheet(); render(); }, box);
      on('[data-r]', 'click', e => { st.cur = { rack: e.currentTarget.dataset.r, shelf: 1 }; save(); closeSheet(); render(); }, box);
      $('add2').onclick = () => { closeSheet(); addRackSheet(name => { st.cur = { rack: name, shelf: 1 }; save(); render(); }); };
    });
  $('done').onclick = () => {
    const R = st.racks[rk.name] = st.racks[rk.name] || { name: rk.name, shelves: rk.shelves, done: {} }; R.shelves = Math.max(R.shelves || 1, rk.shelves); R.done = Object.assign({}, rk.done, R.done); R.done[shelf] = now(); save(); buzz();
    heard = null;
    if (shelf < rk.shelves) { st.cur.shelf = shelf + 1; save(); toast('✓ Shelf ' + shelf + ' done. Now shelf ' + (shelf + 1)); render(); }
    else { toast('🎉 ' + rk.name + ' finished!'); st.cur = null; save(); setTab('shop'); }
  };
  $('oth').onclick = () => otherSheet({ kind: 'count', rack: rk.name, shelf });
  const q = $('q');
  q.oninput = () => { const v = q.value.trim(); heard = v.length >= 2 ? Object.assign(parseSaid(v), { text: v, typed: true }) : null; $('res').innerHTML = heard ? resultsHtml(heard) : ''; bindResults({ kind: 'count', rack: rk.name, shelf }); };
  q.onkeydown = e => { if (e.key === 'Enter') { const b = document.querySelector('#res [data-k]'); if (b && !$('nosize')) b.click(); else if ($('nosize')) toast('No exact match: tap the right item', true); } };
  bindResults({ kind: 'count', rack: rk.name, shelf });
  const mic = $('mic'); if (mic) mic.onclick = () => listen(mic, txt => { heard = Object.assign(parseSaid(txt), { text: txt }); q.value = ''; $('res').innerHTML = resultsHtml(heard); bindResults({ kind: 'count', rack: rk.name, shelf }); });
}
function listen(btn, done) {
  if (rec) { try { rec.stop(); } catch (e) {} rec = null; btn.classList.remove('live'); return; }
  rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = true; rec.maxAlternatives = 3; rec.continuous = false;
  const span = btn.querySelector('span'), orig = span.innerHTML; let final = '', best = '';
  btn.classList.add('live'); span.innerHTML = 'Listening… say item + number';
  rec.onresult = e => {
    let t = ''; for (let i = 0; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) {
      // pick the alternative that matches an item best
      let top = r[0].transcript, ts = -1; for (let a = 0; a < r.length; a++) { const p = parseSaid(r[a].transcript), s = search(p.q, 1).length ? 10 + (p.qty ? 5 : 0) : (p.qty ? 1 : 0); if (s > ts) { ts = s; top = r[a].transcript; } }
      final += ' ' + top; } else t += r[0].transcript; }
    best = (final + ' ' + t).trim(); span.innerHTML = '“' + esc(best) + '”';
  };
  rec.onerror = e => { btn.classList.remove('live'); span.innerHTML = orig; rec = null;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Allow the microphone for this page, or tap 🎤 on the keyboard.', true); else if (e.error !== 'aborted' && e.error !== 'no-speech') toast('Did not hear it. Try again.', true); };
  rec.onend = () => { btn.classList.remove('live'); span.innerHTML = orig; rec = null; const txt = (final || best).trim(); if (txt) { buzz(); done(txt); } };
  try { rec.start(); } catch (e) { rec = null; btn.classList.remove('live'); span.innerHTML = orig; }
}
function resultsHtml(hd) {
  const L = hd.q ? search(hd.q, 8) : [];
  let h = hd.typed ? '' : `<div class="heard"><em>I heard</em>“${esc(hd.text)}”${hd.qty ? ` → <b>${fmt(hd.qty)}${hd.unit ? ' ' + hd.unit : ''}</b>` : ''}</div>`;
  if (!L.length) return h + `<div class="note">No item found for “${esc(hd.q || hd.text)}”. Say it another way, or use 📷 Not in list.</div>`;
  const miss = search.partial;
  if (miss) h += `<div class="note" id="nosize">No exact match for every word (maybe that size is not in the list). Tap the right item below, or use 📷 Not in list.</div>`;
  h += (hd.typed || miss ? '' : '<p class="mut" style="margin:4px 4px 8px">Tap the right one:</p>') + L.map((it, i) => itemRow(it, i === 0 && !hd.typed && !miss, hd.qty ? `<div class="q">${fmt(hd.qty)} <small>${esc(hd.unit || it.unit)}</small></div>` : '')).join('');
  return h;
}
function itemRow(it, best, right) {
  return `<button class="item${best ? ' best' : ''}" data-k="${esc(it.key)}">${it.photo ? `<img src="${esc(it.photo)}" alt="" loading="lazy" onerror="this.outerHTML='<div class=ic>📦</div>'">` : `<div class="ic">${GICON[it.group] || '📦'}</div>`}
    <div class="t"><b>${it.f ? '⭐ ' : ''}${esc(it.name)}</b><span>${esc(it.group)}${it.src === 'cat' && it.range ? ' · ' + esc(it.range) : ''}</span></div>${right || ''}</button>`;
}
function bindResults(ctx) { on('#res [data-k]', 'click', e => itemSheet(BYKEY[e.currentTarget.dataset.k], Object.assign({ qty: heard && heard.qty, unit: heard && heard.unit }, ctx))); }

/* item sheet: size, type, unit, number pad */
function itemSheet(it, ctx) {
  if (!it) return;
  const c = { size: '', big: '', small: '', vari: [], unit: ctx.unit && it.units.indexOf(ctx.unit) >= 0 ? ctx.unit : it.unit, q: ctx.qty ? String(ctx.qty) : '' };
  const kind = ctx.kind || 'count';
  function draw() {
    const where = kind === 'count' ? allRecs().filter(r => r.kind === 'count' && r.key === it.key && r.rack === ctx.rack && String(r.shelf) === String(ctx.shelf)) : [];
    const doneS = {}; where.forEach(r => { doneS[r.size || ''] = (doneS[r.size || ''] || 0) + r.qty; });
    let h = `<div class="ph">${it.photo ? `<img src="${esc(it.photo)}" alt="" onerror="this.remove()">` : `<div class="ic">${GICON[it.group] || '📦'}</div>`}<div><b>${it.f ? '⭐ ' : ''}${esc(it.name)}</b><span class="mut">${esc(it.group)}</span>
      ${kind !== 'count' ? `<div><span class="badge ${kind === 'in' ? 'g' : 'r'}">${kind === 'in' ? 'STOCK IN' : 'STOCK OUT'}</span></div>` : `<div class="mut">${esc(ctx.rack)} · shelf ${ctx.shelf}</div>`}
      ${it.f ? '<div class="mut" style="color:#b45309">Costly item: count carefully</div>' : ''}</div></div>`;
    if (it.src === 'cat') {
      h += `<div class="lbl">Size · साइज़</div>`;
      if (it.sizes.length) h += `<div class="chips">${it.sizes.map(s => `<button class="chip${c.size === s ? ' on' : ''}${doneS[s] ? ' done' : ''}" data-sz="${esc(s)}">${esc(s)}${doneS[s] ? '<small>✓ ' + fmt(doneS[s]) + '</small>' : ''}</button>`).join('')}<button class="chip" id="osz">Other</button></div>`;
      else if (it.red) { h += `<div class="mut">Big side</div><div class="chips">${S.bigsFor(it.range).map(s => `<button class="chip${c.big === s ? ' on' : ''}" data-bg="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
        if (c.big) h += `<div class="mut" style="margin-top:8px">Small side</div><div class="chips">${S.LADDER.slice(0, S.LADDER.indexOf(c.big)).reverse().map(s => `<button class="chip${c.small === s ? ' on' : ''}" data-sm="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
        h += `<div class="chips" style="margin-top:8px"><button class="chip" id="osz">Type size</button></div>`; }
      else h += `<div class="chips"><button class="chip${c.size && c.size !== '-' ? ' on' : ''}" id="osz">${c.size && c.size !== '-' ? esc(c.size) : 'Type size'}</button><button class="chip${c.size === '-' ? ' on' : ''}" data-sz="-">No size</button></div>`;
      if (c.size && it.sizes.indexOf(c.size) < 0 && c.size !== '-' && it.sizes.length) h += `<div class="mut" style="margin-top:6px">Size: <b>${esc(c.size)}</b></div>`;
      if (it.vars.length) h += `<div class="lbl">Type / class <span class="mut">(tap if you know)</span></div><div class="chips">${it.vars.map(x => `<button class="chip${c.vari.indexOf(x) >= 0 ? ' on' : ''}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
    } else if (where.length) h += `<div class="note blue">Already counted here: <b>${fmt(where.reduce((a, r) => a + r.qty, 0))}</b>. A new count adds to it.</div>`;
    h += `<div class="lbl">How many? · कितने?</div><div class="chips" style="margin-bottom:8px">${it.units.map(u => `<button class="chip${c.unit === u ? ' on' : ''}" data-u="${esc(u)}">${esc(u)}<small>${UNIT_HI[u] || ''}</small></button>`).join('')}</div>`;
    if (it.src === 'shop' && c.unit !== it.unit) h += `<div class="note">The shop buys this in <b>${esc(it.unit)}</b>. Use ${esc(c.unit)} only if it is really kept that way.</div>`;
    h += `<div class="qty${c.q ? '' : ' e'}" id="qv">${esc(c.q || '0')}</div><div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-n="${n}">${n}</button>`).join('')}<button data-n=".">.</button><button data-n="0">0</button><button class="x" data-n="x">⌫</button></div>
      <button class="btn ${kind === 'out' ? '' : 'ok'}" id="sv" style="margin-top:12px">${kind === 'in' ? 'Add to stock' : kind === 'out' ? 'Take out of stock' : 'Save count'}<span class="hi">सेव करें</span></button>`;
    return h;
  }
  function size() { return it.red ? (c.big && c.small ? c.big + ' × ' + c.small : c.size) : c.size; }
  function qn() { const n = parseFloat(c.q); return isFinite(n) && n > 0 ? n : 0; }
  function wire(box) {
    const y = box.scrollTop; box.innerHTML = draw(); box.scrollTop = y;
    const ok = () => { $('sv').disabled = !(qn() && (it.src === 'shop' || size())); };
    on('[data-sz]', 'click', e => { c.size = e.currentTarget.dataset.sz; wire(box); }, box);
    on('[data-bg]', 'click', e => { c.big = e.currentTarget.dataset.bg; c.small = ''; c.size = ''; wire(box); }, box);
    on('[data-sm]', 'click', e => { c.small = e.currentTarget.dataset.sm; c.size = ''; wire(box); }, box);
    on('[data-v]', 'click', e => { const x = e.currentTarget.dataset.v, i = c.vari.indexOf(x); if (i >= 0) c.vari.splice(i, 1); else c.vari.push(x); wire(box); }, box);
    on('[data-u]', 'click', e => { c.unit = e.currentTarget.dataset.u; wire(box); }, box);
    const o = $('osz'); if (o) o.onclick = () => { const s = prompt('Type the size (e.g. 3" × 2", 25 mm)', c.size && c.size !== '-' ? c.size : ''); if (s && s.trim()) { c.size = s.trim(); c.big = c.small = ''; } wire(box); };
    on('[data-n]', 'click', e => { const n = e.currentTarget.dataset.n; let q = c.q || '';
      if (n === 'x') q = q.slice(0, -1); else if (n === '.') { if (q.indexOf('.') < 0) q = (q || '0') + '.'; } else if (q.replace('.', '').length < 6) q = (q === '0' ? '' : q) + n;
      c.q = q; const e2 = $('qv'); e2.textContent = q || '0'; e2.classList.toggle('e', !q); ok(); }, box);
    ok();
    $('sv').onclick = () => {
      const q = qn(), sz = size(); if (!q || (it.src === 'cat' && !sz)) return;
      if (q > 5000 && !confirm(q + ' ' + c.unit + '? Is this right?')) return;
      const r = { id: uid(), t: now(), by: st.name, kind, rack: ctx.rack || '', shelf: ctx.shelf || '', key: it.key, group: it.group, item: it.name, size: sz === '-' ? '' : (sz || ''), type: c.vari.join(', '), qty: q, unit: c.unit, note: ctx.note || '' };
      if (it.src === 'shop') r.listUnit = it.unit;
      st.recs.push(r); if (!save()) { st.recs.pop(); return; }
      buzz(); toast((kind === 'out' ? '✓ Out: ' : kind === 'in' ? '✓ In: ' : '✓ Saved: ') + fmt(q) + ' ' + r.unit + (r.size ? ' · ' + r.size : ''));
      heard = null; closeSheet(); render();
      if (it.src === 'cat' && kind === 'count' && it.sizes.length) setTimeout(() => itemSheet(it, Object.assign({}, ctx, { qty: 0, unit: '' })), 250);   // next size of the same product
    };
  }
  openSheet('', wire);
}
/* item not on any list: photo + name */
function shrink(file, cb) {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => { const m = 520, k = Math.min(1, m / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); cb(cv.toDataURL('image/jpeg', 0.55)); };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Could not read the photo', true); };
  img.src = url;
}
function otherSheet(ctx) {
  const c = { photo: '', name: '', size: '', unit: 'pcs', q: '' };
  function wire(box) {
    box.innerHTML = `<h3 style="margin:4px 2px 8px;font-size:20px">Item not in the list</h3>
      <label class="btn dark" for="cam">📷 ${c.photo ? 'Take photo again' : 'Take a photo'}<span class="hi">फोटो लें</span></label><input type="file" accept="image/*" capture="environment" id="cam" class="hide">
      ${c.photo ? `<img class="photo" src="${c.photo}" alt="">` : ''}
      <div class="lbl">Name (if you know)</div><input class="f" id="on" value="${esc(c.name)}" placeholder="e.g. pipe wrench 14 inch">
      <div class="lbl">Size (if you know)</div><input class="f" id="os" value="${esc(c.size)}">
      <div class="lbl">How many?</div><div class="chips" style="margin-bottom:8px">${['pcs', 'box', 'pkt', 'set', 'm', 'roll', 'kg'].map(u => `<button class="chip${c.unit === u ? ' on' : ''}" data-u="${u}">${u}<small>${UNIT_HI[u] || ''}</small></button>`).join('')}</div>
      <div class="qty${c.q ? '' : ' e'}" id="qv">${esc(c.q || '0')}</div><div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-n="${n}">${n}</button>`).join('')}<button data-n=".">.</button><button data-n="0">0</button><button class="x" data-n="x">⌫</button></div>
      <button class="btn ok" id="sv" style="margin-top:12px">Save</button>`;
    const qn = () => { const n = parseFloat(c.q); return isFinite(n) && n > 0 ? n : 0; };
    const ok = () => { $('sv').disabled = !(qn() && (c.photo || c.name.trim())); };
    $('on').oninput = e => { c.name = e.target.value; ok(); }; $('os').oninput = e => { c.size = e.target.value; };
    $('cam').onchange = e => { const f = e.target.files && e.target.files[0]; if (f) shrink(f, d => { c.photo = d; wire(box); }); };
    on('[data-u]', 'click', e => { c.unit = e.currentTarget.dataset.u; wire(box); }, box);
    on('[data-n]', 'click', e => { const n = e.currentTarget.dataset.n; let q = c.q || ''; if (n === 'x') q = q.slice(0, -1); else if (n === '.') { if (q.indexOf('.') < 0) q = (q || '0') + '.'; } else if (q.replace('.', '').length < 6) q = (q === '0' ? '' : q) + n; c.q = q; $('qv').textContent = q || '0'; $('qv').classList.toggle('e', !q); ok(); }, box);
    ok();
    $('sv').onclick = () => { const q = qn(); if (!q) return;
      const r = { id: uid(), t: now(), by: st.name, kind: ctx.kind || 'count', rack: ctx.rack || '', shelf: ctx.shelf || '', key: 'other:' + (c.name.trim().toUpperCase() || uid()), group: 'NOT IN LIST', item: c.name.trim() || '(photo only)', size: c.size.trim(), type: '', qty: q, unit: c.unit };
      const fin = () => { st.recs.push(r); if (!save()) { st.recs.pop(); return; } buzz(); toast('✓ Saved: ' + fmt(q) + ' ' + c.unit); closeSheet(); render(); };
      if (c.photo) PDB.put(r.id, c.photo).then(() => { r.pid = r.id; fin(); }).catch(() => { toast('Could not keep the photo. Saved without it.', true); fin(); }); else fin(); };
  }
  openSheet('', wire);
}

/* FIND: where is it + how many */
function vFind() {
  bar('Find', 'Where is it? How many?');
  $('app').innerHTML = `<input class="search" id="q" placeholder="Item name… (e.g. smoke detector)" autocomplete="off" value="${esc(sub && sub.q || '')}"><div id="res"></div>`;
  const q = $('q');
  const run = () => {
    const v = q.value.trim(); sub = { q: v };
    if (v.length < 2) { $('res').innerHTML = '<div class="empty"><i>🔎</i>Type an item to see which rack and shelf it is on.</div>'; return; }
    const lines = stockLines(allRecs()), words = normName(v).trim().split(' ');
    const hits = lines.filter(x => words.every(w => normName(x.item + ' ' + x.size).indexOf(w) >= 0)).sort((a, b) => b.bal - a.bal).slice(0, 40);
    let h = hits.length ? hits.map(x => `<div class="card" style="padding:13px"><div style="display:flex;gap:10px;align-items:flex-start"><div style="flex:1"><b>${esc(x.item)}</b>${x.size ? ' <span class="badge b">' + esc(x.size) + '</span>' : ''}${x.type ? ' <span class="mut">' + esc(x.type) + '</span>' : ''}
      <div class="mut" style="margin-top:4px">📍 ${Object.keys(x.where).length ? Object.entries(x.where).map(([w, n]) => esc(w) + ': <b>' + fmt(n) + '</b>').join(' · ') : 'not on a shelf yet'}</div>
      ${x.inQ || x.outQ || x.early ? `<div class="mut">${x.n ? 'Counted ' + fmt(x.counted) : 'Not counted yet'}${x.inQ ? ' · in +' + fmt(x.inQ) : ''}${x.outQ ? ' · out −' + fmt(x.outQ) : ''}${x.early ? ' · ' + x.early + ' move' + (x.early === 1 ? '' : 's') + ' before the count left out' : ''}</div>` : ''}</div>
      <div style="text-align:right"><div style="font-size:24px;font-weight:850">${fmt(x.bal)}</div><div class="mut">${esc(x.unit)}</div>${x.price ? '<div class="mut">' + money(x.value) + '</div>' : ''}</div></div></div>`).join('') : '';
    const notYet = search(v, 6).filter(it => !lines.some(x => x.key === it.key));
    if (notYet.length) h += `<h2 class="sec">Not counted yet</h2>` + notYet.map(it => itemRow(it, false, '<span class="badge">0 counted</span>')).join('');
    $('res').innerHTML = h || '<div class="empty"><i>🤷</i>Nothing found.</div>';
    on('#res [data-k]', 'click', e => { const it = BYKEY[e.currentTarget.dataset.k]; if (it) toast(it.name + ': not counted yet'); });
  };
  q.oninput = run; run();
}

/* IN / OUT after the count */
function vMoves() {
  const k = (sub && sub.k) || 'out';
  bar('Stock in / out', 'After the count: keep stock right');
  const recent = allRecs().filter(r => r.kind === 'in' || r.kind === 'out').slice().reverse().slice(0, 40);
  $('app').innerHTML = `<div class="seg" style="display:flex;margin-bottom:10px"><button style="flex:1" data-k="out" class="${k === 'out' ? 'on' : ''}">⬆ Out (sold / used)</button><button style="flex:1" data-k="in" class="${k === 'in' ? 'on' : ''}">⬇ In (goods came)</button></div>
    ${SR ? `<button class="mic" id="mic" style="padding:16px"><i>🎙️</i><span>Say item + number</span></button>` : ''}
    <input class="search" id="q" placeholder="Item… e.g. cutting disc 4 inch 20" autocomplete="off"><div id="res"></div>
    <h2 class="sec">Last moves</h2>${recent.length ? recent.map(r => recRow(r)).join('') : '<p class="mut" style="margin:0 4px">No moves yet. Use this after the count, when goods are sold or arrive.</p>'}`;
  on('.seg [data-k]', 'click', e => { sub = { k: e.currentTarget.dataset.k }; render(); });
  bindRecRows();
  const ctx = { kind: k, rack: '', shelf: '' }, q = $('q');
  q.oninput = () => { const v = q.value.trim(); heard = v.length >= 2 ? Object.assign(parseSaid(v), { text: v, typed: true }) : null; $('res').innerHTML = heard ? resultsHtml(heard) : ''; bindResults(ctx); };
  const mic = $('mic'); if (mic) mic.onclick = () => listen(mic, txt => { heard = Object.assign(parseSaid(txt), { text: txt }); $('res').innerHTML = resultsHtml(heard); bindResults(ctx); });
}

/* BOSS: put the phones together, money, what to check */
let bossTab = 'next';
function vBoss() {
  const recs = allRecs(), lines = stockLines(recs), racks = allRacks();
  const counted = lines.filter(x => x.counted > 0);
  const value = lines.reduce((a, x) => a + x.value, 0);
  const todo = checks(recs, lines, racks);
  bar('Boss', (boss.files.length ? boss.files.length + ' files opened · ' : '') + recs.length + ' records', null);
  let h = `<div class="stats">
    <div class="stat money"><b>${PRICES ? money(value) : '—'}</b><span>${PRICES ? 'stock value counted (last price, no VAT)' : 'open the prices file to see money'}</span></div>
    <div class="stat"><b>${racks.filter(r => rackState(r, recs).s === 2).length}/${racks.length}</b><span>racks finished</span></div>
    <div class="stat"><b>${counted.length.toLocaleString()}</b><span>item lines counted</span></div>
    <div class="stat warn"><b>${todo.length}</b><span>things to check</span></div></div>`;
  h += `<div class="row2"><label class="btn dark" for="fi" style="margin:0">📂 Open staff files</label><button class="btn ghost" id="xl" style="margin:0">⬇ Excel</button></div><input type="file" id="fi" accept=".json,application/json" multiple class="hide">`;
  h += PRICES ? `<p class="mut" style="margin:8px 4px">🔑 Prices file open on this phone · <a href="#" id="pl">remove</a></p>` : `<div class="card" style="margin-top:10px"><b>🔑 Money and "bought vs counted"</b><p class="mut" style="margin:4px 0 8px">Open the private prices file (al-quoz-bought-and-prices.json). It stays on this phone and is never online.</p><label class="btn sm" for="pf">Open prices file</label><input type="file" id="pf" accept=".json,application/json" class="hide"></div>`;
  h += `<div class="seg" style="display:flex;margin:14px 0 10px;overflow:auto">${[['next', 'Check next'], ['stock', 'Stock'], ['value', 'Bought vs counted'], ['reorder', 'Reorder'], ['people', 'People']].map(([k, t]) => `<button style="flex:1;white-space:nowrap" data-bt="${k}" class="${bossTab === k ? 'on' : ''}">${t}</button>`).join('')}</div><div id="bv"></div>`;
  $('app').innerHTML = h;
  on('[data-bt]', 'click', e => { bossTab = e.currentTarget.dataset.bt; vBoss(); });
  $('fi').onchange = e => { readFiles(e.target.files); e.target.value = ''; };
  const pf = $('pf'); if (pf) pf.onchange = e => readPrices(e.target.files[0]);
  const pl = $('pl'); if (pl) pl.onclick = e => { e.preventDefault(); if (confirm('Remove the prices from this phone?')) { localStorage.removeItem(PKEY); PRICES = null; render(); } };
  $('xl').onclick = () => excel(recs, lines, todo);
  const bv = $('bv');
  if (bossTab === 'next') bv.innerHTML = todo.length ? todo.slice(0, 120).map(t => `<div class="todo"><i>${t.i}</i><div style="flex:1"><b>${esc(t.t)}</b><span class="mut">${t.d}</span>${t.rec ? photoTag(t.rec, 'photo') : ''}</div></div>`).join('') : `<div class="empty"><i>✅</i>Nothing to check right now.${recs.length ? '' : '<br>Open the files the staff send on WhatsApp.'}</div>`;
  fillPhotos(bv);
  if (bossTab === 'stock') {
    const L = lines.filter(x => x.counted || x.inQ || x.outQ).sort((a, b) => a.group.localeCompare(b.group) || a.item.localeCompare(b.item));
    bv.innerHTML = `<input class="search" id="bq" placeholder="Search…"><div class="tw"><table id="bt"></table></div>`;
    const draw = () => { const w = normName($('bq').value).trim().split(' ').filter(Boolean);
      $('bt').innerHTML = '<tr><th>Item</th><th>Size</th><th style="text-align:right">Stock</th><th>Unit</th><th>Where</th>' + (PRICES ? '<th style="text-align:right">AED</th>' : '') + '</tr>' +
        L.filter(x => !w.length || w.every(t => normName(x.item + ' ' + x.size + ' ' + Object.keys(x.where).join(' ')).indexOf(t) >= 0)).slice(0, 600).map(x => `<tr><td>${esc(x.item)}<div class="mut">${esc(x.group)}</div></td><td>${esc(x.size)}${x.type ? '<div class="mut">' + esc(x.type) + '</div>' : ''}</td><td class="n">${fmt(x.bal)}</td><td>${esc(x.unit)}</td><td class="mut">${esc(Object.entries(x.where).map(([a, b]) => a + ': ' + fmt(b)).join(', '))}</td>${PRICES ? '<td class="n">' + (x.value ? fmt(x.value) : '') + '</td>' : ''}</tr>`).join(''); };
    $('bq').oninput = draw; draw();
  } else if (bossTab === 'value') {
    if (!PRICES) bv.innerHTML = '<div class="empty"><i>🔑</i>Open the prices file first.</div>';
    else {
      const V = valueRows(recs);
      bv.innerHTML = `<p class="mut">"Bought" = everything on the Al Quoz LPOs (Jun 2025 to Feb 2026). Some was sold, so counted should be less. More than bought = a count or unit mistake, or an LPO we don't have.</p><div class="tw"><table><tr><th>Item</th><th style="text-align:right">Counted</th><th style="text-align:right">Bought</th><th style="text-align:right">Price</th><th style="text-align:right">Value</th></tr>` +
        V.slice(0, 800).map(x => `<tr><td>${esc(x.item)}<div class="mut">${esc(x.unit)}${x.over ? ' · <span class="badge r">more than bought</span>' : ''}${!x.b ? ' · not on LPOs' : ''}</div></td><td class="n">${fmt(x.qty)}</td><td class="n" style="font-weight:500">${fmt(x.bought)}</td><td class="n" style="font-weight:500">${fmt(x.price)}</td><td class="n">${fmt(x.value)}</td></tr>`).join('') + `</table></div>`;
    }
  } else if (bossTab === 'reorder') {
    const L = lines.filter(x => x.counted || x.inQ || x.outQ);
    const low = L.filter(x => st.mins[x.k] != null && x.bal <= st.mins[x.k]);
    bv.innerHTML = `<p class="mut">Set a minimum for items you never want to run out of. When stock (count + in − out) drops to it, the item shows here.</p>` +
      (low.length ? '<h2 class="sec">Order now</h2>' + low.map(x => `<div class="todo"><i>🛒</i><div style="flex:1"><b>${esc(x.item)} ${esc(x.size)}</b><span class="mut">Stock ${fmt(x.bal)} ${esc(x.unit)} · minimum ${fmt(st.mins[x.k])}${x.price ? ' · last price AED ' + fmt(x.price) : ''}</span></div></div>`).join('') : '<div class="note blue">Nothing to reorder yet.</div>') +
      `<h2 class="sec">Set minimums</h2><input class="search" id="mq" placeholder="Find item…"><div id="ml"></div>`;
    const drawM = () => { const w = normName($('mq').value).trim().split(' ').filter(Boolean);
      $('ml').innerHTML = L.filter(x => !w.length || w.every(t => normName(x.item).indexOf(t) >= 0)).slice(0, 60).map(x => `<div class="item"><div class="t"><b>${esc(x.item)} ${esc(x.size)}</b><span>Stock ${fmt(x.bal)} ${esc(x.unit)}</span></div><button class="btn ghost sm" data-min="${esc(x.k)}">${st.mins[x.k] != null ? 'Min ' + fmt(st.mins[x.k]) : 'Set min'}</button></div>`).join('');
      on('[data-min]', 'click', e => { const k = e.currentTarget.dataset.min, v = prompt('Minimum to keep (empty = none)', st.mins[k] != null ? st.mins[k] : ''); if (v === null) return; if (v.trim() === '') delete st.mins[k]; else if (isFinite(+v)) st.mins[k] = +v; save(); vBoss(); }); };
    $('mq').oninput = drawM; drawM();
  } else if (bossTab === 'people') {
    const P = {}; recs.forEach(r => { const p = P[r.by] || (P[r.by] = { n: 0, racks: new Set(), first: r.t, last: r.t }); p.n++; if (r.rack) p.racks.add(r.rack); p.first = Math.min(p.first, r.t); p.last = Math.max(p.last, r.t); });
    bv.innerHTML = Object.keys(P).length ? Object.entries(P).map(([n, p]) => `<div class="item"><div class="ic">👤</div><div class="t"><b>${esc(n)}</b><span>${esc([...p.racks].join(', '))}</span><span style="display:block">${new Date(p.first).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} → ${new Date(p.last).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span></div><div class="q">${p.n}</div></div>`).join('') : '<div class="empty"><i>👥</i>No counts yet.</div>';
  }
}
function valueRows(recs) {
  const m = {};
  recs.forEach(r => { if (r.kind !== 'count' || !r.key || r.key.indexOf('L:') !== 0) return; const k = r.key.slice(2), b = PRICES.items[k], u = r.listUnit || k.split('|').pop();
    const x = m[k] || (m[k] = { item: r.item, unit: u, qty: 0, b, other: [] }); if (r.unit === u) x.qty += r.qty; else x.other.push(r.qty + ' ' + r.unit); });
  return Object.values(m).map(x => { x.qty = r3(x.qty); x.price = x.b ? x.b[2] : 0; x.bought = x.b ? x.b[0] : 0; x.value = Math.round(x.qty * x.price * 100) / 100; x.over = x.b && x.qty > x.bought + 1e-9; return x; }).sort((a, b) => b.value - a.value);
}
function checks(recs, lines, racks) {
  const out = [];
  racks.forEach(r => { const s = rackState(r, recs); if (s.s === 1) out.push({ i: '🟨', t: r.name + ': ' + s.doneN + ' of ' + r.shelves + ' shelves finished', d: s.lines + ' counts so far' }); });
  const seen = {}; recs.filter(r => r.kind === 'count').forEach(r => { const k = [lineKey(r), r.rack, r.shelf].join('|'); (seen[k] = seen[k] || []).push(r); });
  Object.values(seen).forEach(g => { const p = {}; g.forEach(r => { p[r.by] = (p[r.by] || 0) + r.qty; }); if (Object.keys(p).length > 1) out.push({ i: '👥', t: 'Counted twice? ' + g[0].item + ' ' + (g[0].size || ''), d: esc(g[0].rack + (g[0].shelf ? ' · shelf ' + g[0].shelf : '') + ' — ' + Object.entries(p).map(([a, b]) => a + ': ' + b).join(', ')) }); });
  recs.forEach(r => {
    if (r.qty >= 2000) out.push({ i: '🔢', t: 'Very big number: ' + fmt(r.qty) + ' ' + r.unit, d: esc(r.item + ' · ' + r.rack + ' · ' + r.by) });
    if (r.item === '(photo only)') out.push({ i: '📷', t: 'Name this item (' + fmt(r.qty) + ' ' + r.unit + ')', d: esc(r.rack + ' · ' + r.by), rec: r });
    if (r.listUnit && r.unit !== r.listUnit) out.push({ i: '📏', t: 'Different unit: ' + r.item, d: esc('Counted ' + r.qty + ' ' + r.unit + ', bought in ' + r.listUnit + ' · ' + r.rack) });
  });
  if (PRICES) {
    valueRows(recs).filter(x => x.over).forEach(x => out.push({ i: '⚠️', t: 'More than bought: ' + x.item, d: 'Counted ' + fmt(x.qty) + ', bought ' + fmt(x.bought) + ' ' + esc(x.unit) }));
    const have = new Set(recs.map(r => r.key));
    const cm = Object.entries(PRICES.items).filter(([k, b]) => b[4] && !have.has('L:' + k)).sort((a, b) => b[1][0] * b[1][2] - a[1][0] * a[1][2]);
    if (cm.length) out.push({ i: '⭐', t: cm.length + ' costly items not counted yet', d: 'Make sure each one is found and counted (zero is fine). Biggest first:<br>' +
      cm.slice(0, 12).map(([k, b]) => '• ' + esc(k.slice(0, k.lastIndexOf('|'))) + ' <span style="opacity:.7">(bought ' + fmt(b[0]) + ' ' + esc(k.split('|').pop()) + ' · AED ' + fmt(b[2]) + ')</span>').join('<br>') + (cm.length > 12 ? '<br>…and ' + (cm.length - 12) + ' more in Excel' : ''), all: cm });
  }
  return out;
}

/* files: send (staff) and open (boss) */
function payload() {
  return Promise.all(st.recs.map(r => r.pid && !r.del ? PDB.get(r.pid).then(p => { const o = Object.assign({}, r); delete o.pid; delete o.sent; if (safePhoto(p)) o.photo = p; return o; }) : Promise.resolve((({ sent, pid, ...o }) => o)(r))))
    .then(recs => JSON.stringify({ kind: 'fakhri-alquoz-stock-count', v: 3, made: new Date().toISOString(), by: st.name, dev: st.dev, recs, racks: Object.values(st.racks).map(r => Object.assign({}, r, st.layout[r.name] || {})) }));
}
function unsent() { return st.recs.filter(r => !r.sent && !(r.del && !r.wasSent)).length; }
function fileBase() { const d = new Date(); return 'stock-' + st.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() + '-' + d.toISOString().slice(0, 10) + '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2); }
function sendSheet() {
  const n = myRecs().length, un = unsent();
  openSheet(`<h3 style="margin:4px 2px 6px;font-size:20px">Send counts to the boss</h3><p class="mut" style="margin:0 2px 10px">${un ? '<b>' + un + ' new since the last send.</b> ' : ''}All ${n} records from this phone go in one file. Pick WhatsApp and send it to the boss. Nothing is deleted here.<span class="hi">WhatsApp चुनें और बॉस को भेजें।</span></p>
    <button class="btn ok" id="sh">📤 Send (WhatsApp)</button><button class="btn ghost" id="dl">⬇ Save file on this phone</button>
    <button class="btn ghost" id="nm" style="margin-top:16px">Change my name (${esc(st.name)})</button>`, () => {
    let ids = st.recs.map(r => r.id), text = null;
    payload().then(t => { text = t; });   // ready before the tap, so the share keeps the tap
    const done = () => { const set = new Set(ids); st.recs.forEach(r => { if (set.has(r.id)) { r.sent = 1; r.wasSent = 1; } }); st.sentAt = now(); save(); };
    $('sh').onclick = () => { if (!text) return toast('One moment…');
      const f = new File([text], fileBase() + '.json', { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], title: 'Stock count ' + st.name, text: 'Stock count from ' + st.name + ': ' + n + ' records' }).then(() => { done(); closeSheet(); toast('✓ Sent'); render(); }).catch(e => { if (e && e.name !== 'AbortError') toast('Could not send. Use "Save file".', true); });
      else toast('This phone can\'t send files from here. Use "Save file" and send it from WhatsApp.', true); };
    $('dl').onclick = () => { if (!text) return toast('One moment…'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = fileBase() + '.json'; document.body.appendChild(a); a.click(); a.remove(); done(); toast('✓ Saved in Downloads'); };
    $('nm').onclick = () => { const v = prompt('Your name', st.name); if (v && v.trim()) { st.name = v.trim(); save(); closeSheet(); render(); } };
  });
}
function readFiles(list) {
  const files = [...list]; let left = files.length, added = 0; const errs = [];
  if (!left) return;
  files.forEach(f => { const rd = new FileReader();
    rd.onload = () => { let d; try { d = JSON.parse(rd.result); } catch (e) {}
      if (!d || d.kind !== 'fakhri-alquoz-stock-count' || !Array.isArray(d.recs)) errs.push(f.name + (/\.csv$/i.test(f.name) ? ': open the .json file (the .csv is only for Excel)' : ': not a count file'));
      else {
        d.recs.forEach(r => { if (!r || !r.id || typeof r.id !== 'string' || !(+r.qty >= 0)) return; r = Object.assign({ kind: 'count' }, r); if (!r.rack) r.rack = r.place || 'Old count';
          ['item', 'group', 'size', 'type', 'unit', 'rack', 'by', 'key', 'listUnit'].forEach(k => { if (r[k] != null) r[k] = String(r[k]); }); r.qty = +r.qty; r.shelf = r.shelf == null ? '' : String(r.shelf);
          if (['count', 'in', 'out'].indexOf(r.kind) < 0) r.kind = 'count';
          const ph = r.photo; delete r.photo; delete r.pid;
          if (safePhoto(ph)) { r.pid = 'b:' + r.id; PDB.put(r.pid, ph).catch(() => {}); }
          const o = boss.recs[r.id]; if (!o) added++; if (!o || (r.del && !o.del) || (r.pid && !o.pid)) boss.recs[r.id] = r; });
        (Array.isArray(d.racks) ? d.racks : []).filter(r => r && typeof r.name === 'string').forEach(r => { r.shelves = Math.min(20, Math.max(1, +r.shelves || 1)); const o = boss.racks[r.name] || (boss.racks[r.name] = { name: r.name, shelves: 1, done: {} }); o.shelves = Math.max(o.shelves, r.shelves || 1); Object.assign(o.done, r.done || {}); });
        boss.files.push(f.name);
      }
      if (!--left) { saveBoss(); render(); toast(errs.length ? errs.join(' · ') : '✓ ' + added + ' new records', !!errs.length); } };
    rd.readAsText(f); });
}
function readPrices(f) {
  if (!f) return; const rd = new FileReader();
  rd.onload = () => { let o; try { o = JSON.parse(rd.result); } catch (e) {}
    if (!o || o.kind !== 'fakhri-alquoz-boss-prices' || !o.items) return toast('That is not the prices file', true);
    try { localStorage.setItem(PKEY, rd.result); } catch (e) {} PRICES = o; toast('✓ Prices open on this phone'); render(); };
  rd.readAsText(f);
}
function excel(recs, lines, todo) {
  const d = new Date(), sh = [
    { name: 'Stock', widths: [28, 44, 14, 18, 10, 8, 10, 10, 40], rows: [['Group', 'Item', 'Size', 'Type', 'Stock', 'Unit', 'Counted', 'In − out', 'Where']].concat(lines.filter(x => x.counted || x.inQ || x.outQ).sort((a, b) => a.group.localeCompare(b.group) || a.item.localeCompare(b.item)).map(x => [x.group, x.item, x.size, x.type, x.bal, x.unit, x.counted, x.inQ - x.outQ, Object.entries(x.where).map(([a, b]) => a + ': ' + b).join(', ')])) },
    { name: 'Every record', widths: [12, 7, 16, 8, 14, 6, 28, 44, 14, 9, 8], rows: [['Date', 'Time', 'By', 'Kind', 'Rack', 'Shelf', 'Group', 'Item', 'Size', 'Qty', 'Unit']].concat(recs.map(r => { const t = new Date(r.t); return [t.toLocaleDateString('en-GB'), t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), r.by, r.kind, r.rack, r.shelf, r.group, r.item, r.size, r.qty, r.unit]; })) },
    { name: 'Check', widths: [70, 70], rows: [['What', 'Details']].concat(todo.filter(t => !t.all).map(t => [t.t, unesc(String(t.d).replace(/<[^>]+>/g, ''))])) }
  ];
  const cm = todo.find(t => t.all); if (cm) sh.push({ name: 'Costly not counted', widths: [50, 10, 8, 12], rows: [['Item', 'Bought', 'Unit', 'Last price']].concat(cm.all.map(([k, b]) => [k.slice(0, k.lastIndexOf('|')), b[0], k.split('|').pop(), b[2]])) });
  if (PRICES) sh.splice(1, 0, { name: 'Value (boss)', widths: [46, 10, 8, 10, 11, 13], rows: [['Item', 'Counted', 'Unit', 'Bought', 'Last price', 'Value AED']].concat(valueRows(recs).map(x => [x.item, x.qty, x.unit, x.bought, x.price, Math.round(x.value * 100) / 100])) });
  const a = document.createElement('a'); a.href = URL.createObjectURL(AQ_XLSX.make(sh)); a.download = 'al-quoz-stock-' + d.toISOString().slice(0, 10) + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
}

/* bottom sheet */
function openSheet(html, wire) {
  const s = $('sheet'), box = $('sheetBox'); box.innerHTML = html; s.classList.remove('hide'); box.scrollTop = 0; document.body.style.overflow = 'hidden';
  if (wire) wire(box);
}
function closeSheet() { $('sheet').classList.add('hide'); document.body.style.overflow = ''; }
document.querySelector('.sheet-bg').addEventListener('click', closeSheet);

/* ---------------- start ---------------- */
function start() {
  st.recs.forEach(r => { if (r.photo) { const p = r.photo; delete r.photo; if (safePhoto(p)) { r.pid = r.id; PDB.put(r.id, p).catch(() => {}); } } }); save();
  if (/[?&]mode=boss/.test(location.search)) tab = 'boss';
  buildItems(); render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
function openShop(k, fromLink) {
  return AQ_LOCK.openKey(window.AQ_SHOP_ENC, k).then(o => { SHOP = o; st.shopKey = k; st.noCode = false; save(); buildItems(); render(); if (fromLink) toast('✓ Shop list open: ' + o.items.length.toLocaleString() + ' items'); })
    .catch(() => { if (fromLink) toast('This link does not open the list. Ask the boss for the new link.', true); });
}
const hk = window.AQ_LOCK && AQ_LOCK.keyFrom(location.hash);
if (hk) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
window.addEventListener('hashchange', () => { const k = AQ_LOCK.keyFrom(location.hash); if (!k) return; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} openShop(k, true); });
const key = hk || st.shopKey;
if (key && window.AQ_SHOP_ENC) openShop(key, !!hk).finally(() => { if (!SHOP) { if (!hk) { st.shopKey = ''; save(); } start(); } else if (!ITEMS.length) start(); else start(); });
else start();
window.AQ_DEBUG = { st: () => st, boss: () => boss, parse: parseSaid, search: (q) => search(q, 5).map(i => i.name), stock: () => stockLines(allRecs()) };
})();
