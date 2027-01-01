/* Al Quoz Stock (v4, 2027-01-01): counting only. Search or say an item, pick size and unit, type the number, save.
   Everything is kept on the phone first. With live sync each count also goes to the shop PC, and the boss phone sees it.
   Prices never come from the website: the boss phone gets them from the shop PC after it is connected. */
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


const unesc = x => String(x).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const ago = t => { const m = Math.round((now() - t) / 60000); if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; const d = new Date(t); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };

/* ---------------- stored data ---------------- */
const KEY = 'aq_stock_v3', BKEY = 'aq_boss_v3', PKEY = 'aq_boss_prices';
let st = load(), boss = loadBoss(), PRICES = null;
try { const p = JSON.parse(localStorage.getItem(PKEY) || 'null'); if (p && p.items) PRICES = p; } catch (e) {}
function load() {
  let d = null; try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  d = d || { v: 4, name: '', dev: Math.random().toString(36).slice(2, 8), shopKey: '', recs: [] };
  d.recs = d.recs || []; d.racks = d.racks || {}; d.packs = d.packs || {}; d.mine = d.mine || []; d.recent = d.recent || [];
  return d;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); if (st.sync && typeof syncSoon === 'function' && !SY.busy) syncSoon(); return true; } catch (e) { toast('Phone memory is full. Send the counts to the boss now.', true); return false; } }
function loadBoss() { try { const b = JSON.parse(localStorage.getItem(BKEY) || 'null'); if (b && b.recs) return b; } catch (e) {} return { recs: {}, racks: {}, files: [] }; }
function saveBoss() { try { localStorage.setItem(BKEY, JSON.stringify(boss)); } catch (e) {} }

/* ---------------- products: the website's catalogue + the shop's own list + ones added here ---------------- */
const CATS = window.FT_CATS || [];
const IMG = window.FT_IMG ? '../' + window.FT_IMG : '';
const S = window.AQ_SIZES;
let SHOP = null, ITEMS = [], BYKEY = {}, GROUPS = [];
const UNITS = { pcs: ['Piece', 1], dozen: ['Dozen', 12], pair: ['Pair', 2], box: ['Box', 0], pkt: ['Packet', 0], carton: ['Carton', 0], set: ['Set', 0], m: ['Metre', 0], roll: ['Roll', 0], kg: ['Kg', 0], length: ['Length', 0], sheet: ['Sheet', 0], bag: ['Bag', 0], drum: ['Drum', 0], bundle: ['Bundle', 0], gallon: ['Gallon', 0], ltr: ['Litre', 0] };
const PACKED = { box: 1, pkt: 1, carton: 1, bag: 1, bundle: 1, set: 1, roll: 1 };   // ask "how many pieces in one?"
const uName = u => (UNITS[u] || [u])[0];
const unitKey = u => { const x = String(u || '').toLowerCase(); return ({ nos: 'pcs', pc: 'pcs', pce: 'pcs', piece: 'pcs', kgs: 'kg', mtr: 'm', meter: 'm', pkts: 'pkt', packet: 'pkt', boxes: 'box', doz: 'dozen', rolls: 'roll', sets: 'set', ctn: 'carton', ltr: 'ltr' })[x] || x; };
const uShort = u => ({ pcs: 'pcs', dozen: 'dozen', pkt: 'packet', m: 'm', kg: 'kg', ltr: 'litre' })[u] || String(uName(u)).toLowerCase();
const uWord = u => String(uName(u)).toLowerCase();
function unitsFor(first) {
  const base = ['pcs', 'dozen', 'box', 'pkt', 'carton', 'set'];
  const n = String(first || 'pcs');
  return [n].concat(n === 'm' || n === 'length' ? ['roll', 'pcs'] : n === 'kg' ? ['pcs', 'bag'] : base).filter((x, i, a) => a.indexOf(x) === i).slice(0, 7);
}
function catUnit(name, cat) {
  const n = (name + ' ' + cat).toUpperCase();
  if (/HOSE|TUBE/.test(n) && !/CLAMP|CONNECTOR|FITTING|COUPL/.test(n)) return 'm';
  if (/\bSHEET/.test(n)) return 'sheet';
  if (/PIPE\b|PIPES/.test(n) && !/FITTING|NIPPLE|ELBOW|TEE/.test(n)) return 'length';
  return 'pcs';
}
function shortGroup(g) {
  let t = String(g).replace(/\s*&\s*/g, ' & ').replace(/\s+/g, ' ').trim();
  if (t === t.toUpperCase()) t = t.split(' ').map((w, i) => w.length <= 3 || /[.\d]/.test(w) ? w : (i ? w.toLowerCase() : w[0] + w.slice(1).toLowerCase())).join(' ').replace(/\((\w)/g, (m, a) => '(' + a.toUpperCase());
  return t;
}
// pictures: the website's own photo where there is one; for a shop item, the website photo of the same kind of product
// (every main word of that product in the name, e.g. "CHECK VALVE SWING"); otherwise a simple picture of the kind of thing
const PSTOP = new Set('S.S M.S C.S G.I SS MS CS GI BRASS STAINLESS STEEL CARBON THREADED FORGED 1PCS 2PCS 3PCS PCS BODY NPT BSP BSPT AND WITH TYPE HEAVY DUTY CLASS SCH PSI INCH MM SIZE THE OF FOR'.split(' '));
const KIND = [[/DRILL|\bBIT\b|BITS/, '🛠️'], [/SCREW ?DRIVER/, '🪛'], [/SCREW|BOLT|\bNUTS?\b|WASHER|ANCHOR|FASTENER|RIVET|STUD/, '🔩'], [/NAIL/, '📌'], [/HAMMER|MALLET/, '🔨'], [/SPANNER|WRENCH|PLIER|SOCKET SET|IMPACT SOCKET|SHORT SOCKET|ALLEN|KEY SET/, '🔧'],
  [/CABLE|WIRE|LUG|FLEX/, '🔌'], [/BULB|LAMP|LIGHT|LED|TUBE LIGHT/, '💡'], [/SWITCH|PLUG|SOCKET OUTLET|BREAKER|MCB|DB BOX|ISOLATOR/, '🔌'], [/BATTERY|BATTERIES/, '🔋'], [/TAPE/, '🩹'], [/GLOVE/, '🧤'], [/HELMET|SAFETY|VEST|GOGGLE|MASK|EAR ?PLUG|HARNESS|BOOT|SHOE/, '🦺'],
  [/BRUSH|ROLLER|PAINT|PRIMER|THINNER|SPRAY/, '🖌️'], [/SILICON|SEALANT|GLUE|ADHESIVE|EPOXY|FOAM|GREASE|OIL|WD.?40/, '🧴'], [/DISC|DISK|BLADE|CUTTING|GRINDING|WHEEL|SANDPAPER|ABRASIVE/, '💿'], [/LADDER/, '🪜'], [/LOCK|PADLOCK|HINGE|HANDLE|DOOR/, '🔒'],
  [/CHAIN|SHACKLE|HOOK|ROPE|SLING|PULLEY|HOIST/, '⛓️'], [/WELD|ELECTRODE|ROD/, '⚡'], [/PUMP|MOTOR/, '⚙️'], [/\bTAP\b|MIXER|FAUCET|SHOWER/, '🚰'], [/HOSE|PIPE|ELBOW|\bTEE\b|SOCKET|NIPPLE|UNION|COUPLING|BUSH|REDUCER|FITTING|PLUG|CAP|FLANGE|CLAMP/, '🔧'],
  [/CEMENT|BLOCK|SAND|GYPSUM|BOARD|MESH/, '🧱'], [/MEASURING|TAPE MEASURE|LEVEL|SQUARE|MARKER|PENCIL/, '📏'], [/KNIFE|CUTTER|SCISSOR/, '✂️'], [/BAG|SACK|BOX|CARTON|PLASTIC/, '📦']];
const GKIND = { 'Cable and electrical': '🔌', 'Fasteners': '🔩', 'Pipes and fittings': '🔧', 'Cutting and abrasives': '💿', 'Hand tools': '🔨', 'Safety': '🦺', 'Power tools': '🛠️', 'Lifting, locks and hardware': '🔒', 'Welding': '⚡', 'Building materials': '🧱', 'Paint, chemicals, sealants': '🖌️', 'Pumps and motors': '⚙️' };
function kindOf(name, group) { const n = String(name).toUpperCase(); for (const [re, e] of KIND) if (re.test(n)) return e; return GKIND[group] || '📦'; }
let PHOTOS = null;
function matOf(t) {
  const n = ' ' + String(t).toUpperCase().replace(/\bBR\.\s*/g, 'BRASS ').replace(/[^A-Z0-9.\/]+/g, ' ') + ' ';
  const m = [[/ (U?PVC|CPVC) /, 'pvc'], [/ PPR? /, 'ppr'], [/ PNEUMATIC /, 'pneu'], [/ BRASS | BRONZE /, 'brass'], [/ S\.?S\.? | STAINLESS | SS316 | SS304 /, 'ss'], [/ G\.?I\.? | GALV/, 'gi'], [/ C\.?I\.? | CAST IRON | D\.?I\.? /, 'ci'], [/ C\.?S\.? | M\.?S\.? | CARBON | MILD /, 'cs'], [/ HDPE | POLY /, 'pe'], [/ TYRE | TIRE /, 'tyre'], [/ CP | CHROME /, 'cp']];
  for (const [re, k] of m) if (re.test(n)) return k;
  return '';
}
function likePhoto(name) {
  if (!PHOTOS) { PHOTOS = []; CATS.forEach(c => c.items.forEach(p => { if (!p[3]) return; const core = normName(p[0]).trim().split(' ').filter(w => w.length >= 3 && !PSTOP.has(w) && !/\d/.test(w)); if (core.length >= 2) PHOTOS.push({ core, photo: IMG + p[3], mat: matOf(p[0] + ' ' + (p[4] || '')) }); })); }
  const h = ' ' + normName(String(name).replace(/\bBR\.\s*/gi, 'BRASS ')).trim() + ' '; let best = null;
  const mat = matOf(name);
  // never borrow a photo of another material or kind (a PVC cap must not show a steel cap, a pneumatic elbow not a brass one)
  for (const c of PHOTOS) if ((!best || c.core.length > best.core.length) && c.core.every(w => h.indexOf(' ' + w + ' ') >= 0) && mat === c.mat) best = c;
  return best ? best.photo : '';
}
function buildItems() {
  ITEMS = []; BYKEY = {}; const gs = {};
  const add = (o) => { o.h = normName(o.name + ' ' + (o.group || '') + ' ' + (o.mat || '')); ITEMS.push(o); BYKEY[o.key] = o; gs[o.group] = (gs[o.group] || 0) + 1; };
  CATS.forEach((c, ci) => c.items.forEach((p, pi) => add({ key: c.slug + '#' + pi, name: p[0], group: shortGroup(c.name), photo: p[3] ? IMG + p[3] : '', range: p[2], sizes: S.sizesFor(p[2]),
    red: /×/.test(String(p[2]).split('·')[0]) && !S.sizesFor(p[2]).length, unit: catUnit(p[0], c.name), src: 'cat', mat: p[4] || '' })));
  if (SHOP) SHOP.items.forEach(it => { const lp = likePhoto(it[0]); add({ key: 'L:' + it[0] + '|' + it[1], name: it[0], group: shortGroup(SHOP.groups[it[2]]), unit: it[1], f: it[3], src: 'shop', photo: lp, like: !!lp }); });
  st.mine.forEach(m => { if (!BYKEY[m.key]) add({ key: m.key, name: m.name, group: 'Added here', unit: m.unit || 'pcs', src: 'new', size: m.size || '' }); });
  GROUPS = Object.keys(gs).filter(g => g !== 'Added here').sort((a, b) => gs[b] - gs[a]);
}
const FRAC = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅛': '1/8', '⅜': '3/8' };
function normName(s) { return ' ' + String(s).toUpperCase().replace(/(\d)\s*([½¼¾⅛⅜])/g, '$1-$2').replace(/[½¼¾⅛⅜]/g, c => FRAC[c]).replace(/\bDISC\b/g, 'DISK').replace(/\bINCHES\b/g, 'INCH').replace(/["”″]/g, ' INCH ').replace(/(\d)\s*(MM|MTR|M|KG|HP|V|W|A|PCS)\b/g, '$1$2').replace(/[^A-Z0-9.\/\s½¼¾⅛⅜]/g, ' ').replace(/(^|[^\d.\/])(\d)([1357]\/(?:2|4|8|16))(?!\d)/g, '$1$2-$3').replace(/(\d)\s+(\d+\/\d+)/g, '$1-$2').replace(/\s+/g, ' ').trim() + ' '; }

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


function listen(btn, done) {
  if (rec) { try { rec.stop(); } catch (e) {} rec = null; btn.classList.remove('live'); return; }
  rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = true; rec.maxAlternatives = 3; rec.continuous = false;
  let final = '', best = '';
  const show = t => { const el = $('res'); if (el) el.innerHTML = `<div class="listening"><i></i><b>${t ? '“' + esc(t) + '”' : 'Listening…'}</b><span>Say the item and the number, like “drill bit 10 mm 25”</span></div>`; };
  btn.classList.add('live'); show('');
  rec.onresult = e => {
    let t = ''; for (let i = 0; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) {
      let top = r[0].transcript, ts = -1; for (let a = 0; a < r.length; a++) { const p = parseSaid(r[a].transcript), sc = search(p.q, 1).length ? 10 + (p.qty ? 5 : 0) : (p.qty ? 1 : 0); if (sc > ts) { ts = sc; top = r[a].transcript; } }
      final += ' ' + top; } else t += r[0].transcript; }
    best = (final + ' ' + t).trim(); show(best);
  };
  rec.onerror = e => { btn.classList.remove('live'); rec = null; results();
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Allow the microphone, or use the mic on the keyboard.', true); else if (e.error !== 'aborted' && e.error !== 'no-speech') toast('Did not hear it. Try again.', true); };
  rec.onend = () => { btn.classList.remove('live'); rec = null; const txt = (final || best).trim(); if (txt) { buzz(); done(txt); } else results(); };
  try { rec.start(); } catch (e) { rec = null; btn.classList.remove('live'); results(); }
}
function shrink(file, cb) {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => { const m = 520, k = Math.min(1, m / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); cb(cv.toDataURL('image/jpeg', 0.55)); };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Could not read the photo', true); };
  img.src = url;
}
/* ---------------- records ---------------- */
function allRecs() {
  const m = {};
  Object.values(boss.recs).forEach(r => { m[r.id] = r; });
  st.recs.forEach(r => { m[r.id] = r; });
  return Object.values(m).filter(r => !r.del && (r.kind || 'count') === 'count').sort((a, b) => a.t - b.t);
}
const myRecs = () => st.recs.filter(r => !r.del && (r.kind || 'count') === 'count');
const perOf = r => +r.per > 0 ? +r.per : (UNITS[r.unit] || [0, 0])[1] || 0;   // pieces in one of this unit, if known
function priceOf(key) { if (!PRICES || !key || key.indexOf('L:') !== 0) return null; return PRICES.items[key.slice(2)] || null; }
/* one line per item + size: all the counts of everybody added up (in pieces when the unit says how many) */
function lines(recs) {
  const m = {};
  recs.forEach(r => {
    const k = r.key + '|' + (r.size || '');
    const x = m[k] || (m[k] = { k, key: r.key, item: r.item, group: r.group, size: r.size || '', units: {}, perOf: {}, pcs: 0, allPcs: true, by: {}, byN: {}, n: 0, last: 0, pid: '' });
    const per = perOf(r);
    x.units[r.unit] = r3((x.units[r.unit] || 0) + r.qty);
    if (per) x.pcs = r3(x.pcs + r.qty * per); else x.allPcs = false;
    if (+r.per > 0) x.perOf[r.unit] = +r.per;
    x.by[r.by || '?'] = 1; x.byN[r.by || '?'] = (x.byN[r.by || '?'] || 0) + 1; x.n++; x.last = Math.max(x.last, r.t); if (r.pid) x.pid = r.pid;
  });
  return Object.values(m).map(x => {
    x.total = x.allPcs && x.pcs ? fmt(x.pcs) + ' pcs' : Object.entries(x.units).map(([u, q]) => fmt(q) + ' ' + uShort(u)).join(' + ');
    const p = priceOf(x.key); x.value = 0; x.bought = p ? p[0] : 0;
    // quantity in the unit the shop buys it in (e.g. 3 packets of 10 + 5 pcs = 3.5 packets), so the value is right
    const lu = String(x.key).indexOf('L:') === 0 ? x.key.split('|').pop() : '';
    const luU = unitKey(lu), luPer = luU === 'pcs' ? 1 : (UNITS[luU] || [0, 0])[1] || x.perOf[luU] || 0;
    x.inList = x.allPcs && luPer ? r3(x.pcs / luPer) : (x.units[luU] != null && Object.keys(x.units).length === 1 ? x.units[luU] : null);
    if (x.inList != null && x.allPcs && luU && luU !== 'pcs') x.total += ' (' + fmt(x.inList) + ' ' + uShort(luU) + ')';
    if (p && x.inList != null) x.value = x.inList * p[2];
    return x;
  });
}

/* ---------------- screens ---------------- */
let tab = 'count', q = '', group = '', heard = null;
function top(title, sub, right) {
  $('top').innerHTML = `<header class="hd"><div class="tt"><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div><span id="sy" class="sypill" hidden></span>${right || ''}</header>`;
  pill();
}
function render() { ({ count: vCount, boss: vBoss, mine: vMine })[tab](); fillPhotos(); }

function vWelcome() {
  $('top').innerHTML = '';
  $('app').innerHTML = `<div class="welcome"><img src="icon-192.png" alt="" class="logo"><h1>Stock count</h1><p class="mut">Fakhri Tools Al Quoz</p>
    <label class="lbl" for="nm">Your name</label><input class="f big" id="nm" autocomplete="name" placeholder="e.g. Suresh" value="${esc(st.name)}">
    <button class="btn" id="go">Start counting</button>
    <p class="mut small">Your counts stay on this phone until they reach the boss.</p></div>`;
  const go = () => { const v = $('nm').value.trim(); if (!v) return toast('Type your name', true); st.name = v.slice(0, 40); save(); render(); };
  $('go').onclick = go; $('nm').onkeydown = e => { if (e.key === 'Enter') go(); };
}

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
function vCount() {
  if (!st.name) return vWelcome();
  const mine = myRecs(), today = mine.filter(r => new Date(r.t).toDateString() === new Date().toDateString()).length;
  top('Stock count', `${esc(st.name)} · <b>${mine.length}</b> counted${today && today !== mine.length ? ' · ' + today + ' today' : ''}`, `<button class="iconbtn" id="menu" aria-label="Menu">⋯</button>`);
  $('app').innerHTML = `<div class="searchbar"><div class="sfield"><svg viewBox="0 0 24 24" class="si"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      <input id="q" type="search" inputmode="search" autocomplete="off" placeholder="Search or say an item" value="${esc(q)}">
      ${SR ? '<button class="mic" id="mic" aria-label="Say it"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>' : ''}</div></div>
    <div id="res"></div>`;
  const inp = $('q');
  inp.oninput = () => { q = inp.value; heard = q.trim().length >= 2 ? Object.assign(parseSaid(q), { typed: true }) : null; group = ''; results(); };
  inp.onkeydown = e => { if (e.key === 'Enter') { inp.blur(); const b = document.querySelector('#res [data-k]'); if (b && !$('partial')) b.click(); } };
  const mic = $('mic'); if (mic) mic.onclick = () => listen(mic, txt => { q = ''; inp.value = ''; heard = Object.assign(parseSaid(txt), { text: txt }); results(); });
  $('menu').onclick = menuSheet;
  results();
}
function results() {
  const el = $('res'); if (!el) return;
  let h = '';
  if (heard && heard.q) {
    const L = search(heard.q, 30), part = search.partial;
    if (heard.text) h += `<div class="heard">“${esc(heard.text)}”${heard.qty ? ` <b>→ ${fmt(heard.qty)}${heard.unit ? ' ' + esc(uShort(heard.unit)) : ''}</b>` : ''}</div>`;
    if (!L.length) h += `<div class="empty">Nothing found for “${esc(heard.q)}”.<br>Try fewer words, or add it as a new product.</div>`;
    else { if (part) h += `<div class="hint" id="partial">No exact match. Pick the right one:</div>`; h += `<div class="list">${L.map(itemRow).join('')}</div>`; }
    h += `<button class="rowbtn add" id="addp"><span>＋</span>Add “${esc(heard.q.toLowerCase())}” as a new product</button>`;
  } else if (group) {
    const L = ITEMS.filter(it => it.group === group).slice(0, 300);
    h += `<div class="crumb"><button class="link" id="allg">‹ All groups</button><b>${esc(group)}</b></div><div class="list">${L.map(itemRow).join('')}</div>`;
  } else {
    const mine = myRecs().slice().reverse();
    h += `<button class="rowbtn add" id="addp"><span>＋</span>Add a product that is not in the list</button>`;
    if (mine.length) h += `<h2 class="sec">Just counted<button class="link" id="seeall">See all ${mine.length}</button></h2><div class="list">${mine.slice(0, 6).map(recRow).join('')}</div>`;
    h += `<h2 class="sec">Or pick a group</h2><div class="groups">${GROUPS.map(g => `<button data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>`;
    if (!SHOP) h += `<p class="mut small center">Open the staff link once to add the shop's own list of ${'4,000'} items.</p>`;
  }
  el.innerHTML = h; fillPhotos(el);
  on('[data-k]', 'click', e => itemSheet(BYKEY[e.currentTarget.dataset.k], heard || {}), el);
  on('[data-g]', 'click', e => { group = e.currentTarget.dataset.g; results(); window.scrollTo(0, 0); }, el);
  on('[data-r]', 'click', e => recSheet(e.currentTarget.dataset.r), el);
  const a = $('allg'); if (a) a.onclick = () => { group = ''; results(); };
  const s = $('seeall'); if (s) s.onclick = () => { tab = 'mine'; render(); };
  const ad = $('addp'); if (ad) ad.onclick = () => newSheet(heard && heard.q ? heard.q : '', heard || {});
}
function thumb(it) { const k = kindOf((it && it.name) || '', it && it.group); return it && it.photo ? `<img class="th" src="${esc(it.photo)}" alt="" loading="lazy" data-kind="${k}">` : `<div class="th ph">${k}</div>`; }
document.addEventListener('error', e => { const im = e.target; if (im && im.tagName === 'IMG' && im.classList.contains('th') && im.dataset.kind) { const d = document.createElement('div'); d.className = 'th ph'; d.textContent = im.dataset.kind; im.replaceWith(d); } }, true);
function itemRow(it) {
  const done = myRecs().filter(r => r.key === it.key).length;
  return `<button class="row" data-k="${esc(it.key)}">${thumb(it)}<div class="tx"><b>${esc(it.name)}</b><span>${esc(it.group)}${it.sizes && it.sizes.length ? ' · ' + it.sizes.length + ' sizes' : ''}</span></div>${done ? `<em class="tick">✓ ${done}</em>` : ''}</button>`;
}
function recRow(r) {
  const it = BYKEY[r.key];
  return `<button class="row" data-r="${esc(r.id)}">${r.pid ? `<img class="th" data-pid="${esc(r.pid)}" alt="">` : thumb(it || { name: r.item })}<div class="tx"><b>${esc(r.item)}${r.size ? ' <i>' + esc(r.size) + '</i>' : ''}</b><span>${ago(r.t)}${r.by && r.by !== st.name ? ' · ' + esc(r.by) : ''}${r.sy || !st.sync ? '' : ' · waiting to send'}</span></div><em class="qty">${fmt(r.qty)} <small>${esc(uShort(r.unit))}${perOf(r) > 1 && r.unit !== 'dozen' ? ' of ' + perOf(r) : ''}</small></em></button>`;
}

/* the count: size, unit, number */
function itemSheet(it, hint) {
  if (!it) return;
  const c = { mode: hint.replace ? 'replace' : '', size: it.src === 'new' ? it.size || '' : (hint.size || ''), big: '', small: '', unit: hint.unit && UNITS[hint.unit] ? hint.unit : (st.recent.find(x => x.k === it.key) || {}).u || it.unit || 'pcs', per: '', q: hint.qty ? String(hint.qty) : '' };
  c.per = st.packs[it.key + '|' + c.unit] || '';
  const needSize = () => it.src === 'cat';
  const size = () => it.red ? (c.big && c.small ? c.big + ' × ' + c.small : c.size) : c.size;
  const qn = () => { const n = parseFloat(c.q); return isFinite(n) && n > 0 ? n : 0; };
  const mineBefore = () => hint.replace || (needSize() && !size()) ? [] : myRecs().filter(r => r.key === it.key && (r.size || '') === (size() === '-' ? '' : (size() || '')));
  function draw() {
    const before = allRecs().filter(r => r.key === it.key && (!needSize() || !size() || (r.size || '') === size()));
    let h = `<div class="sh-hd">${thumb(it)}<div><h3>${esc(it.name)}</h3><p class="mut">${esc(it.group)}${it.like ? ' · picture shows the kind' : ''}${it.f ? ' · <span class="warn">costly, count carefully</span>' : ''}</p></div><button class="x" id="cl" aria-label="Close">✕</button></div>`;
    if (needSize()) {
      h += `<div class="lbl">Size</div>`;
      if (it.sizes.length) h += `<div class="chips">${it.sizes.map(s => `<button class="chip${c.size === s ? ' on' : ''}" data-sz="${esc(s)}">${esc(s)}</button>`).join('')}<button class="chip" id="osz">Other…</button></div>`;
      else if (it.red) { h += `<div class="chips">${S.bigsFor(it.range).map(s => `<button class="chip${c.big === s ? ' on' : ''}" data-bg="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
        if (c.big) h += `<div class="lbl sm">× small side</div><div class="chips">${S.LADDER.slice(0, S.LADDER.indexOf(c.big)).reverse().map(s => `<button class="chip${c.small === s ? ' on' : ''}" data-sm="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
        h += `<div class="chips"><button class="chip" id="osz">Type the size</button></div>`; }
      else h += `<div class="chips"><button class="chip${c.size && c.size !== '-' ? ' on' : ''}" id="osz">${c.size && c.size !== '-' ? esc(c.size) : 'Type the size'}</button><button class="chip${c.size === '-' ? ' on' : ''}" data-sz="-">No size</button></div>`;
      if (c.size && it.sizes.length && it.sizes.indexOf(c.size) < 0 && c.size !== '-') h += `<p class="mut small">Size: <b>${esc(c.size)}</b></p>`;
    }
    const mineB = mineBefore();
    if (hint.replace) { const o = st.recs.find(x => x.id === hint.replace); h += `<div class="fixing">Fixing the count${o ? ': <b>' + fmt(o.qty) + ' ' + esc(uShort(o.unit)) + '</b> will be replaced by the new number' : ''}.</div>`; }
    else if (mineB.length) h += `<div class="lbl">You already counted this: ${mineB.map(r => fmt(r.qty) + ' ' + esc(uShort(r.unit))).join(' + ')}</div><div class="seg2"><button class="${c.mode === 'add' ? 'on' : ''}" data-mode="add"><b>＋</b>Add more<small>more stock in another place</small></button><button class="${c.mode === 'replace' ? 'on' : ''}" data-mode="replace"><b>↺</b>Replace<small>the old number was wrong</small></button></div>`;
    if (before.length && !hint.replace && !mineB.length) h += `<div class="already">Already counted${needSize() && size() ? ' in this size' : ''}: ${before.slice(-3).map(r => `<b>${fmt(r.qty)} ${esc(uShort(r.unit))}</b> by ${esc(r.by === st.name ? 'you' : r.by)}`).join(', ')}${before.length > 3 ? ' …' : ''}. A new count is added on top.</div>`;
    h += `<div class="lbl">Counted in</div><div class="chips">${unitsFor(it.unit).concat(UNITS[c.unit] && unitsFor(it.unit).indexOf(c.unit) < 0 ? [c.unit] : []).map(u => `<button class="chip${c.unit === u ? ' on' : ''}" data-u="${u}">${uName(u)}</button>`).join('')}<button class="chip" id="mu">More…</button></div>`;
    if (PACKED[c.unit]) h += `<div class="perrow"><span>Pieces in one ${esc(uShort(c.unit))}</span><input class="f sm" id="per" inputmode="numeric" placeholder="if you know" value="${esc(c.per)}"></div>`;
    if (it.src === 'shop' && c.unit !== it.unit && !(c.unit === 'dozen' && /pcs/i.test(it.unit))) h += `<p class="mut small">The shop buys this in ${esc(uShort(it.unit))}.</p>`;
    h += `<div class="qbox"><div class="qv${c.q ? '' : ' e'}" id="qv">${esc(c.q || '0')}</div><div class="qu">${esc(uShort(c.unit))}</div></div>
      <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-n="${n}">${n}</button>`).join('')}<button data-n=".">.</button><button data-n="0">0</button><button data-n="x" aria-label="Delete">⌫</button></div>
      <button class="btn" id="sv">Save</button>`;
    return h;
  }
  function wire(box) {
    const y = box.scrollTop; box.innerHTML = draw(); box.scrollTop = y;
    const ok = () => { $('sv').disabled = !(qn() && (!needSize() || size()) && (c.mode || !mineBefore().length)); };
    on('[data-mode]', 'click', e => { c.mode = e.currentTarget.dataset.mode; wire(box); }, box);
    $('cl').onclick = closeSheet;
    on('[data-sz]', 'click', e => { c.size = e.currentTarget.dataset.sz; if (!hint.replace) c.mode = ''; wire(box); }, box);
    on('[data-bg]', 'click', e => { c.big = e.currentTarget.dataset.bg; c.small = ''; c.size = ''; wire(box); }, box);
    on('[data-sm]', 'click', e => { c.small = e.currentTarget.dataset.sm; c.size = ''; wire(box); }, box);
    on('[data-u]', 'click', e => { c.unit = e.currentTarget.dataset.u; c.per = st.packs[it.key + '|' + c.unit] || ''; wire(box); }, box);
    $('mu').onclick = () => unitPick(u => { c.unit = u; c.per = st.packs[it.key + '|' + u] || ''; wire(box); });
    const pe = $('per'); if (pe) pe.oninput = () => { c.per = pe.value.replace(/[^\d.]/g, ''); };
    const o = $('osz'); if (o) o.onclick = () => { const s = prompt('Type the size (e.g. 3" × 2", 25 mm)', c.size && c.size !== '-' ? c.size : ''); if (s && s.trim()) { c.size = s.trim().slice(0, 40); c.big = c.small = ''; } wire(box); };
    on('[data-n]', 'click', e => { const n = e.currentTarget.dataset.n; let v = c.q || '';
      if (n === 'x') v = v.slice(0, -1); else if (n === '.') { if (v.indexOf('.') < 0) v = (v || '0') + '.'; } else if (v.replace('.', '').length < 6) v = (v === '0' ? '' : v) + n;
      c.q = v; const e2 = $('qv'); e2.textContent = v || '0'; e2.classList.toggle('e', !v); ok(); }, box);
    ok();
    $('sv').onclick = () => {
      const n = qn(), sz = size(); if (!n || (needSize() && !sz)) return;
      if (n > 5000 && !confirm(fmt(n) + ' ' + uShort(c.unit) + '? Is that right?')) return;
      const per = c.unit === 'dozen' ? 12 : c.unit === 'pair' ? 2 : c.unit === 'pcs' ? 1 : (+c.per > 0 ? +c.per : 0);
      const r = { id: uid(), t: now(), by: st.name, kind: 'count', rack: '', shelf: '', key: it.key, group: it.group, item: it.name, size: sz === '-' ? '' : (sz || ''), type: '', qty: n, unit: c.unit };
      if (per) r.per = per;
      if (it.src === 'shop') r.listUnit = it.unit;
      if (PACKED[c.unit] && per) st.packs[it.key + '|' + c.unit] = per;
      st.recent = [{ k: it.key, u: c.unit }].concat(st.recent.filter(x => x.k !== it.key)).slice(0, 200);
      const gone = c.mode === 'replace' ? (hint.replace ? st.recs.filter(x => x.id === hint.replace) : mineBefore()) : [];
      gone.forEach(x => { x.del = now(); x.sent = 0; });
      st.recs.push(r); if (!save()) { st.recs.pop(); gone.forEach(x => { delete x.del; }); return; }
      buzz(); toast((gone.length ? '✓ Replaced: ' : '✓ ') + fmt(n) + ' ' + uShort(c.unit) + ' · ' + it.name.slice(0, 30) + (r.size ? ' ' + r.size : ''));
      closeSheet(); heard = null; q = ''; render();
      if (needSize() && it.sizes.length > 1 && !hint.replace) setTimeout(() => itemSheet(it, {}), 250);   // next size of the same product
    };
  }
  openSheet('', wire);
}
function unitPick(done) {
  openSheet(`<div class="sh-hd"><div><h3>Counted in</h3></div><button class="x" id="cl">✕</button></div><div class="chips">${Object.keys(UNITS).map(u => `<button class="chip" data-u="${u}">${uName(u)}</button>`).join('')}</div>`, box => {
    $('cl').onclick = closeSheet; on('[data-u]', 'click', e => { const u = e.currentTarget.dataset.u; closeSheet(); setTimeout(() => done(u), 50); }, box); });
}
/* a product that is not in any list: name (and size, photo), then counted like the others; it stays in the search */
function newSheet(name, hint) {
  const c = { name: String(name || '').replace(/\b\d+(\.\d+)?\s*$/, '').trim(), size: '', unit: 'pcs', photo: '' };
  openSheet('', function wire(box) {
    box.innerHTML = `<div class="sh-hd"><div><h3>New product</h3><p class="mut">Not in the list? Add it once. Next time it shows in the search.</p></div><button class="x" id="cl">✕</button></div>
      <label class="lbl" for="pn">Name</label><input class="f" id="pn" value="${esc(c.name)}" placeholder="e.g. Pipe wrench 14 inch">
      <label class="lbl" for="ps">Size <span class="mut">(if any)</span></label><input class="f" id="ps" value="${esc(c.size)}" placeholder='e.g. 1/2" or 25 mm'>
      <div class="lbl">Usually counted in</div><div class="chips">${['pcs', 'dozen', 'box', 'pkt', 'set', 'm', 'roll', 'kg'].map(u => `<button class="chip${c.unit === u ? ' on' : ''}" data-u="${u}">${uName(u)}</button>`).join('')}</div>
      <label class="btn ghost" for="cam">${c.photo ? 'Change the photo' : 'Add a photo (helps the boss)'}</label><input type="file" accept="image/*" capture="environment" id="cam" class="hide">
      ${c.photo ? `<img class="photo" src="${c.photo}" alt="">` : ''}
      <button class="btn" id="nx">Next: count it</button>`;
    $('cl').onclick = closeSheet;
    $('pn').oninput = e => { c.name = e.target.value; }; $('ps').oninput = e => { c.size = e.target.value; };
    on('[data-u]', 'click', e => { c.unit = e.currentTarget.dataset.u; wire(box); }, box);
    $('cam').onchange = e => { const f = e.target.files && e.target.files[0]; if (f) shrink(f, d => { c.photo = d; wire(box); }); };
    $('nx').onclick = () => {
      const nm = c.name.trim().replace(/\s+/g, ' ').slice(0, 80); if (!nm) return toast('Type the name', true);
      const key = 'new:' + (nm + (c.size.trim() ? ' ' + c.size.trim() : '')).toUpperCase().slice(0, 120);
      if (!st.mine.some(m => m.key === key)) st.mine.push({ key, name: nm, size: c.size.trim().slice(0, 40), unit: c.unit });
      save(); buildItems();
      const it = BYKEY[key];
      if (c.photo) { const pid = 'n:' + key; PDB.put(pid, c.photo).catch(() => {}); it.pendingPid = pid; }
      closeSheet(); setTimeout(() => itemSheet(it, { qty: hint && hint.qty, unit: c.unit }), 120);
    };
  });
}
/* one count: fix it (delete, then count again) */
function recSheet(id) {
  const r = st.recs.find(x => x.id === id) || boss.recs[id]; if (!r) return;
  const mine = st.recs.indexOf(r) >= 0;
  openSheet(`<div class="sh-hd">${thumb(BYKEY[r.key] || { name: r.item })}<div><h3>${esc(r.item)}${r.size ? ' ' + esc(r.size) : ''}</h3><p class="mut">${fmt(r.qty)} ${esc(uShort(r.unit))}${perOf(r) > 1 ? ' (' + fmt(r.qty * perOf(r)) + ' pcs)' : ''} · ${esc(r.by || '')} · ${ago(r.t)}</p></div><button class="x" id="cl">✕</button></div>
    ${r.pid ? `<img class="photo" data-pid="${esc(r.pid)}" alt="">` : ''}
    ${mine ? `<button class="btn" id="again">Fix the number</button><button class="btn danger" id="del">Delete this count</button>` : '<p class="mut">Counted on another phone.</p>'}`, box => {
    fillPhotos(box); $('cl').onclick = closeSheet;
    if (!mine) return;
    $('again').onclick = () => { closeSheet(); setTimeout(() => itemSheet(BYKEY[r.key] || { key: r.key, name: r.item, group: r.group, unit: r.unit, src: 'new', size: r.size }, { unit: r.unit, replace: r.id, size: r.size }), 120); };
    $('del').onclick = () => { if (!confirm('Delete this count?\n' + r.item + ' ' + (r.size || '') + ' — ' + fmt(r.qty) + ' ' + uShort(r.unit))) return;
      r.del = now(); r.sent = 0; save(); closeSheet(); toast('Deleted'); render(); };
  });
}

/* all my counts */
function vMine() {
  const L = myRecs().slice().reverse();
  top('My counts', `${L.length} saved on this phone`, `<button class="iconbtn" id="bk" aria-label="Back">✕</button>`);
  $('app').innerHTML = `<div class="searchbar"><div class="sfield"><svg viewBox="0 0 24 24" class="si"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="mq" type="search" placeholder="Search my counts"></div></div><div class="list" id="ml"></div>`;
  const draw = () => { const w = normName($('mq').value).trim().split(' ').filter(Boolean);
    $('ml').innerHTML = L.filter(r => !w.length || w.every(t => normName(r.item + ' ' + r.size).indexOf(t) >= 0)).slice(0, 400).map(recRow).join('') || '<div class="empty">Nothing yet.</div>';
    fillPhotos($('ml')); on('[data-r]', 'click', e => recSheet(e.currentTarget.dataset.r), $('ml')); };
  $('mq').oninput = draw; draw();
  $('bk').onclick = () => { tab = 'count'; render(); };
}

/* menu */
function menuSheet() {
  const un = unsent();
  openSheet(`<div class="sh-hd"><div><h3>${esc(st.name)}</h3><p class="mut">${myRecs().length} counts on this phone</p></div><button class="x" id="cl">✕</button></div>
    ${st.sync ? `<div class="conn ${st.sync.off ? 'bad' : toSync() || refusedN() ? 'wait' : 'ok'}"><b>${st.sync.off ? 'Not connected' : toSync() ? toSync() + ' waiting to reach the boss' : refusedN() ? refusedN() + ' not accepted' : 'Live: every count reaches the boss'}</b>
       <span>${st.sync.off ? 'This phone was cancelled on the shop PC. Ask the boss for a new link.' : refusedN() ? 'Made with an older link. Ask the boss to press "New link" next to your name.' : toSync() ? 'They go by themselves when there is internet.' : st.sync.at ? 'Last sent ' + ago(st.sync.at) : ''}</span></div>` : ''}
    <button class="rowbtn" id="m1"><span>☰</span>My counts</button>
    <button class="rowbtn" id="m2"><span>↗</span>${st.sync ? 'Send a spare copy on WhatsApp' : 'Send counts to the boss (WhatsApp)'}${!st.sync && un ? ` <em class="badge">${un} new</em>` : ''}</button>
    <button class="rowbtn" id="m3"><span>▦</span>Boss view</button>
    <button class="rowbtn" id="m4"><span>✎</span>Change my name</button>
    ${st.sync ? '<button class="rowbtn" id="m5"><span>↻</span>Send now</button>' : ''}`, box => {
    $('cl').onclick = closeSheet;
    $('m1').onclick = () => { closeSheet(); tab = 'mine'; render(); };
    $('m2').onclick = () => { closeSheet(); setTimeout(sendSheet, 120); };
    $('m3').onclick = () => { closeSheet(); tab = 'boss'; render(); };
    $('m4').onclick = () => { const v = prompt('Your name', st.name); if (v && v.trim()) { st.name = v.trim().slice(0, 40); save(); closeSheet(); render(); } };
    const m5 = $('m5'); if (m5) m5.onclick = () => { toast('Sending…'); syncNow().then(() => { closeSheet(); toast(SY.state === 'live' && !toSync() ? '✓ All with the boss' : st.sync.off ? 'This phone was cancelled' : 'No internet: it goes later', !(SY.state === 'live' && !toSync())); render(); }); };
  });
}

/* boss view: what is counted, what it is worth, what needs a look */
let bq = '';
function vBoss() {
  const recs = allRecs(), L = lines(recs), people = {};
  recs.forEach(r => { people[r.by || '?'] = (people[r.by || '?'] || 0) + 1; });
  const value = L.reduce((a, x) => a + x.value, 0), pcs = L.reduce((a, x) => a + (x.allPcs ? x.pcs : 0), 0);
  const look = checks(recs, L);
  top('Boss view', `${recs.length} counts · ${Object.keys(people).length} ${Object.keys(people).length === 1 ? 'person' : 'people'}`, `<button class="iconbtn" id="bk" aria-label="Back">✕</button>`);
  $('app').innerHTML = `<div class="stats"><div><b>${L.length.toLocaleString()}</b><span>items counted</span></div><div><b>${pcs ? Math.round(pcs).toLocaleString() : '—'}</b><span>pieces</span></div>
      <div class="${PRICES ? 'money' : ''}"><b>${PRICES ? money(value) : '—'}</b><span>${PRICES ? 'stock value' : st.sync && st.sync.role === 'boss' ? 'value: after the PC update' : 'value: needs the shop PC'}</span></div></div>
    ${Object.keys(people).length ? `<div class="people">${Object.entries(people).sort((a, b) => b[1] - a[1]).map(([p, n]) => `<span>${esc(p)} <b>${n}</b></span>`).join('')}</div>` : ''}
    ${look.length ? `<h2 class="sec">Needs a look <em class="badge">${look.length}</em></h2><div class="list">${look.slice(0, 8).map(x => `<div class="row static"><div class="tx"><b>${esc(x.t)}</b><span>${esc(x.d)}</span></div></div>`).join('')}</div>` : ''}
    <h2 class="sec">Everything counted</h2>
    <div class="searchbar"><div class="sfield"><svg viewBox="0 0 24 24" class="si"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="bq" type="search" placeholder="Search" value="${esc(bq)}"></div></div>
    <div class="list" id="bl"></div>
    ${PRICES ? notCounted(L) : ''}
    <div class="two"><button class="btn ghost" id="xl">Download Excel</button><label class="btn ghost" for="bf">Open staff files</label><input type="file" id="bf" accept=".json,application/json" multiple class="hide"></div>
    ${PRICES ? '' : `<label class="btn ghost" for="pf">Open the prices file</label><input type="file" id="pf" accept=".json,application/json" class="hide">`}
    <p class="mut small center">${st.sync ? 'Counts arrive here live from the shop PC.' : 'Staff files come on WhatsApp: tap “Open staff files” and pick them.'}${PRICES ? '' : ' The prices file (al-quoz-bought-and-prices.json) shows what the stock is worth; it stays on this phone only.'}</p>`;
  const draw = () => { const w = normName(bq).trim().split(' ').filter(Boolean);
    const F = L.filter(x => !w.length || w.every(t => normName(x.item + ' ' + x.size + ' ' + x.group).indexOf(t) >= 0)).sort((a, b) => b.last - a.last).slice(0, 300);
    $('bl').innerHTML = F.map(x => `<div class="row static">${x.pid ? `<img class="th" data-pid="${esc(x.pid)}" alt="">` : thumb(BYKEY[x.key] || { name: x.item })}<div class="tx"><b>${esc(x.item)}${x.size ? ' <i>' + esc(x.size) + '</i>' : ''}</b><span>${esc(Object.keys(x.by).join(', '))} · ${ago(x.last)}</span></div><em class="qty">${esc(x.total)}${x.value ? `<small>${money(x.value)}</small>` : ''}</em></div>`).join('') || '<div class="empty">No counts yet.</div>';
    fillPhotos($('bl')); };
  $('bq').oninput = e => { bq = e.target.value; draw(); }; draw();
  $('bk').onclick = () => { tab = 'count'; render(); };
  $('xl').onclick = () => excel(recs, L, look);
  $('bf').onchange = e => readFiles(e.target.files);
  const pf = $('pf'); if (pf) pf.onchange = e => readPrices(e.target.files && e.target.files[0]);
}
function notCounted(L) {
  const have = new Set(L.map(x => x.key));
  const miss = Object.entries(PRICES.items).filter(([k, b]) => !have.has('L:' + k) && b[0] > 0 && b[2] > 0).map(([k, b]) => ({ k, v: b[0] * b[2], b })).sort((a, b) => b.v - a.v).slice(0, 10);
  return miss.length ? `<h2 class="sec">Bought a lot, not counted yet</h2><div class="list">${miss.map(m => `<div class="row static"><div class="tx"><b>${esc(m.k.slice(0, m.k.lastIndexOf('|')))}</b><span>bought ${fmt(m.b[0])} ${esc(m.k.split('|').pop().toLowerCase())} · last price AED ${fmt(m.b[2])}</span></div></div>`).join('')}</div>` : '';
}
function checks(recs, L) {
  const out = [];
  L.forEach(x => { Object.entries(x.byN).forEach(([p, n]) => { if (n > 1) out.push({ t: x.item + (x.size ? ' ' + x.size : ''), d: p + ' counted it ' + n + ' times (' + x.total + ' in all). More stock in another place, or counted twice?' }); }); });
  L.forEach(x => { const by = Object.keys(x.by); if (by.length > 1) out.push({ t: x.item + (x.size ? ' ' + x.size : ''), d: 'Counted by ' + by.join(' and ') + ' (' + x.total + '). Two places, or the same stock twice?' }); });
  recs.forEach(r => { if (r.qty >= 2000) out.push({ t: r.item + (r.size ? ' ' + r.size : ''), d: fmt(r.qty) + ' ' + uShort(r.unit) + ' by ' + r.by + '. A typing slip?' }); });
  recs.forEach(r => { if (r.listUnit && r.unit !== r.listUnit && !(perOf(r) && /^(pcs|nos)$/i.test(r.listUnit))) out.push({ t: r.item, d: 'Counted in ' + uShort(r.unit) + ', bought in ' + r.listUnit.toLowerCase() + '.' }); });
  recs.forEach(r => { if (String(r.key).indexOf('new:') === 0) out.push({ t: 'New product: ' + r.item, d: fmt(r.qty) + ' ' + uShort(r.unit) + ', added by ' + r.by + '.' }); });
  return out;
}

/* ---------------- files (spare copy / no internet): send and open ---------------- */
function payload() {
  return Promise.all(st.recs.map(r => r.pid && !r.del ? PDB.get(r.pid).then(p => { const o = Object.assign({}, r); delete o.pid; delete o.sent; if (safePhoto(p)) o.photo = p; return o; }) : Promise.resolve((({ sent, pid, ...o }) => o)(r))))
    .then(recs => JSON.stringify({ kind: 'fakhri-alquoz-stock-count', v: 4, made: new Date().toISOString(), by: st.name, dev: st.dev, recs, racks: [] }));
}
function unsent() { return st.recs.filter(r => !r.sent && !(st.sync && synced(r)) && !(r.del && !r.wasSent)).length; }
function fileBase() { const d = new Date(); return 'stock-' + st.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() + '-' + d.toISOString().slice(0, 10) + '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2); }
function sendSheet() {
  const n = myRecs().length;
  openSheet(`<div class="sh-hd"><div><h3>Send to the boss</h3><p class="mut">All ${n} counts from this phone go in one file. Pick WhatsApp and send it to the boss. Nothing is deleted here.</p></div><button class="x" id="cl">✕</button></div>
    <button class="btn" id="sh">Send on WhatsApp</button><button class="btn ghost" id="dl">Save the file on this phone</button>`, () => {
    $('cl').onclick = closeSheet;
    const ids = st.recs.map(r => r.id); let text = null;
    payload().then(t => { text = t; });   // ready before the tap, so the share keeps the tap
    const done = () => { const set = new Set(ids); st.recs.forEach(r => { if (set.has(r.id)) { r.sent = 1; r.wasSent = 1; } }); save(); };
    $('sh').onclick = () => { if (!text) return toast('One moment…');
      const f = new File([text], fileBase() + '.json', { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], title: 'Stock count ' + st.name, text: 'Stock count from ' + st.name + ': ' + n + ' counts' }).then(() => { done(); closeSheet(); toast('✓ Sent'); render(); }).catch(e => { if (e && e.name !== 'AbortError') toast('Could not send. Use "Save the file".', true); });
      else toast('This phone can\'t send files from here. Save the file and send it from WhatsApp.', true); };
    $('dl').onclick = () => { if (!text) return toast('One moment…'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = fileBase() + '.json'; document.body.appendChild(a); a.click(); a.remove(); done(); toast('✓ Saved in Downloads'); };
  });
}
function readFiles(list) {
  const files = [...list]; let left = files.length, added = 0; const errs = [];
  if (!left) return;
  files.forEach(f => { const rd = new FileReader();
    rd.onload = () => { let d; try { d = JSON.parse(rd.result); } catch (e) {}
      if (!d || d.kind !== 'fakhri-alquoz-stock-count' || !Array.isArray(d.recs)) errs.push(f.name + ': not a count file');
      else d.recs.forEach(r => { if (!r || !r.id || typeof r.id !== 'string' || !(+r.qty >= 0)) return; r = Object.assign({ kind: 'count' }, r);
        ['item', 'group', 'size', 'type', 'unit', 'rack', 'by', 'key', 'listUnit', 'shelf'].forEach(k => { r[k] = r[k] == null ? '' : String(r[k]); }); r.qty = +r.qty; r.per = +r.per > 0 ? +r.per : undefined;
        if (['count', 'in', 'out'].indexOf(r.kind) < 0) r.kind = 'count';
        const ph = r.photo; delete r.photo; delete r.pid;
        if (safePhoto(ph)) { r.pid = 'b:' + r.id; PDB.put(r.pid, ph).catch(() => {}); }
        const o = boss.recs[r.id]; if (!o) added++; if (!o || (r.del && !o.del) || (r.pid && !o.pid)) boss.recs[r.id] = r; });
      if (!--left) { saveBoss(); render(); toast(errs.length ? errs.join(' · ') : '✓ ' + added + ' new counts', !!errs.length); } };
    rd.readAsText(f); });
}
function readPrices(f) {
  if (!f) return; const rd = new FileReader();
  rd.onload = () => { let o; try { o = JSON.parse(rd.result); } catch (e) {}
    if (!o || o.kind !== 'fakhri-alquoz-boss-prices' || !o.items) return toast('That is not the prices file', true);
    PRICES = { items: o.items }; try { localStorage.setItem(PKEY, JSON.stringify(PRICES)); } catch (e) {} toast('✓ Prices open on this phone'); render(); };
  rd.readAsText(f);
}
function excel(recs, L, look) {
  const d = new Date(), sh = [
    { name: 'Stock', widths: [28, 50, 14, 22, 12, 24], rows: [['Group', 'Item', 'Size', 'Counted', 'Pieces', 'Counted by']].concat(L.slice().sort((a, b) => a.group.localeCompare(b.group) || a.item.localeCompare(b.item)).map(x => [x.group, x.item, x.size, x.total, x.allPcs ? x.pcs : '', Object.keys(x.by).join(', ')])) },
    { name: 'Every count', widths: [12, 7, 16, 28, 44, 14, 9, 10, 8], rows: [['Date', 'Time', 'By', 'Group', 'Item', 'Size', 'Qty', 'Unit', 'Pieces']].concat(recs.map(r => { const t = new Date(r.t); return [t.toLocaleDateString('en-GB'), t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), r.by, r.group, r.item, r.size, r.qty, uName(r.unit), perOf(r) ? r.qty * perOf(r) : '']; })) },
    { name: 'Needs a look', widths: [50, 80], rows: [['What', 'Details']].concat(look.map(x => [x.t, x.d])) }
  ];
  if (PRICES) sh.splice(1, 0, { name: 'Value (boss)', widths: [50, 14, 20, 10, 11, 13], rows: [['Item', 'Size', 'Counted', 'Bought', 'Last price', 'Value AED']].concat(L.filter(x => x.value).map(x => { const p = priceOf(x.key); return [x.item, x.size, x.total, x.bought, p ? p[2] : '', Math.round(x.value * 100) / 100]; })) });
  const a = document.createElement('a'); a.href = URL.createObjectURL(AQ_XLSX.make(sh)); a.download = 'al-quoz-stock-' + d.toISOString().slice(0, 10) + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
}

/* ---------------- live sync ---------------- */
var SY = { busy: false, timer: 0, state: '', err: '' };
// Only the shop PC: its host name is kept as a SHA-256 (not written here), so a made-up link can't send counts anywhere else.
const SYNC_HOSTS = [];
const SYNC_HTTP_OK = false;   // https only (tests on a copy flip this for their local server)
function sha256hex(t) { return crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)).then(b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')); }
function hostOk(u) {
  let x; try { x = new URL(u); } catch (e) { return Promise.resolve(false); }
  if (x.pathname !== '/' || x.search || x.hash || x.username || x.password) return Promise.resolve(false);
  if (x.protocol !== 'https:' && !(SYNC_HTTP_OK && x.protocol === 'http:')) return Promise.resolve(false);
  if (!window.crypto || !crypto.subtle) return Promise.resolve(false);
  return sha256hex(x.host.toLowerCase()).then(h => SYNC_HOSTS.indexOf(h) >= 0, () => false);
}
function syncFrom(hash) {
  const m = String(hash || '').match(/[#&]j=([A-Za-z0-9_-]{20,400})/); if (!m) return null;
  try { const o = JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!o || typeof o.u !== 'string' || typeof o.t !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(o.t)) return null;
    return { u: o.u.replace(/\/+$/, ''), t: o.t };
  } catch (e) { return null; }
}
// a connect link: checked against the shop PC, then the person says yes before anything is saved
function connectSync(c) {
  hostOk(c.u).then(ok => {
    if (!ok) { toast('This link is not from the shop PC. Nothing was changed.', true); return; }
    const tmp = { u: c.u, t: c.t };
    return api('GET', '/aq/v1/me', null, tmp).then(me => {
      const who = String(me.name || '').slice(0, 40), role = me.role === 'boss' ? 'boss' : 'staff';
      if (st.sync && st.sync.t === c.t) { toast('Already connected as ' + (st.sync.who || who)); return; }
      const q = (st.sync ? 'This phone is already connected to the shop PC' + (st.sync.who ? ' as ' + st.sync.who : '') + '.\nReplace that with ' : 'Connect this phone to the shop PC as ') + who + (role === 'boss' ? ' (boss)' : '') + '?\n\nIts counts will go to the shop PC over the internet.';
      if (!confirm(q)) { toast('Not connected. Nothing was changed.'); return; }
      SY.state = ''; st.sync = { u: c.u, t: c.t, seq: 0, at: 0, role, who }; st.recs.forEach(r => { delete r.sy; delete r.photoSent; delete r.refused; });
      save(); toast('✓ Connected to the shop PC as ' + who); if (role === 'boss') tab = 'boss'; render(); syncNow();
    }, e => toast(e.status === 401 ? 'This connect link was cancelled. Ask the boss for a new one.' : 'No internet now. Open the connect link again when there is internet.', true));
  });
}
function api(method, path, body, use) {
  const s = use || st.sync; if (!s) return Promise.reject(new Error('off'));
  const ctl = 'AbortController' in window ? new AbortController() : null; const to = setTimeout(() => ctl && ctl.abort(), 25000);
  return fetch(s.u + path, { method, headers: Object.assign({ Authorization: 'Bearer ' + s.t }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined, cache: 'no-store', credentials: 'omit', signal: ctl ? ctl.signal : undefined })
    .then(r => { clearTimeout(to); if (!r.ok) { const e = new Error('http ' + r.status); e.status = r.status; throw e; } return r.json(); }, e => { clearTimeout(to); throw e; });
}
const synced = r => r.sy === (r.del ? 2 : 1);
function toSync() { return st.sync ? st.recs.filter(r => !synced(r) && r.refused !== (r.del ? 2 : 1)).length : 0; }
function refusedN() { return st.sync ? st.recs.filter(r => !synced(r) && r.refused === (r.del ? 2 : 1)).length : 0; }
function syncNow() {
  if (!st.sync || SY.busy || st.sync.off) { if (st.sync && st.sync.off) { SY.state = 'cancelled'; pill(); } return Promise.resolve(); }
  if (navigator.onLine === false) { SY.state = 'off'; pill(); return Promise.resolve(); }
  SY.busy = true;
  return pushAll().then(pullAll).then(() => { SY.state = 'live'; SY.err = ''; st.sync.at = now(); save(); },
    e => { SY.state = e && e.status === 401 ? 'cancelled' : 'off'; SY.err = e && e.message || ''; if (SY.state === 'cancelled') { st.sync.off = 1; save(); } })
    .then(() => { SY.busy = false; pill(); });
}
// in batches: at most 300 records and about 1.5 MB (photos travel with their record, once)
function pushAll() {
  const todo = st.recs.filter(r => !synced(r) && r.refused !== (r.del ? 2 : 1)); const racks = Object.values(st.racks).map(r => ({ name: r.name, shelves: r.shelves, done: r.done || {} }));
  let i = 0, first = true;
  const next = () => {
    if (i >= todo.length && !first) return Promise.resolve();
    const batch = []; let size = 0;
    const take = () => { if (i >= todo.length || batch.length >= 300 || size > 1.5e6) return Promise.resolve();
      const r = todo[i++]; const o = (({ sent, wasSent, pid, sy, ...x }) => x)(r);
      return (r.pid && !r.del && !r.photoSent ? PDB.get(r.pid) : Promise.resolve('')).then(ph => { if (safePhoto(ph) && ph.length < 300000) { o.photo = ph; size += ph.length; } size += 300; batch.push(o); return take(); }); };
    return take().then(() => api('POST', '/aq/v1/push', { recs: batch, racks: first ? racks : [] })).then(res => {
      first = false;
      // a refused record is never shown as sent: it waits, marked, until this phone gets a link that may change it
      const ok = new Set(res.ok || []), no = new Set(res.refused || []);
      st.recs.forEach(r => { if (ok.has(r.id)) { r.sy = r.del ? 2 : 1; delete r.refused; if (!r.del && r.pid) r.photoSent = 1; } else if (no.has(r.id)) r.refused = r.del ? 2 : 1; });
      save(); pill();
      return i < todo.length ? next() : null;
    });
  };
  return next();
}
// everyone else's records come into the same place as opened files (boss.recs), so all screens just work
function pullAll() {
  const step = () => api('GET', '/aq/v1/pull?since=' + (st.sync.seq || 0)).then(res => {
    const mine = new Set(st.recs.map(r => r.id)); let n = 0;
    (res.recs || []).forEach(r => { if (!r || typeof r.id !== 'string' || mine.has(r.id)) return;
      ['item', 'group', 'size', 'type', 'unit', 'rack', 'by', 'key', 'listUnit', 'shelf'].forEach(k => { r[k] = r[k] == null ? '' : String(r[k]); }); r.qty = +r.qty || 0;
      if (['count', 'in', 'out'].indexOf(r.kind) < 0) r.kind = 'count';
      const o = boss.recs[r.id]; if (o && o.pid) r.pid = o.pid; r.live = 1; delete r.photo; boss.recs[r.id] = r; n++; });
    (res.racks || []).forEach(r => { if (!r || typeof r.name !== 'string') return; const o = boss.racks[r.name] || (boss.racks[r.name] = { name: r.name, shelves: 1, done: {} }); o.shelves = Math.min(20, Math.max(o.shelves, +r.shelves || 1)); Object.assign(o.done, r.done || {}); });
    if (typeof res.seq === 'number' && res.seq >= (st.sync.seq || 0)) st.sync.seq = res.seq;
    if (n || (res.racks || []).length) { saveBoss(); save(); if (!document.querySelector('#sheet:not(.hide)') && !(document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) render(); }
    return res.more ? step() : (st.sync.role === 'boss' ? photos().then(getPrices) : null);
  });
  return step();
}
// the boss phone fetches the photos of "not in list" items (a few at a time)
function photos() {
  const want = Object.values(boss.recs).filter(r => r.live && r.hasPhoto && !r.pid && !r.del).slice(0, 12);
  return want.reduce((p, r) => p.then(() => api('GET', '/aq/v1/photo?id=' + encodeURIComponent(r.id)).then(o => { if (safePhoto(o.photo)) { r.pid = 'b:' + r.id; return PDB.put(r.pid, o.photo).then(() => saveBoss()); } }).catch(() => {})), Promise.resolve());
}
function pill() {
  const el = $('sy'); if (!el) return;
  const n = toSync();
  const [cls, txt] = !st.sync ? ['', ''] : SY.state === 'cancelled' || st.sync.off ? ['bad', 'Not connected'] : refusedN() ? ['bad', refusedN() + ' not accepted'] : SY.state === 'live' && !n ? ['ok', 'Live'] : SY.state === 'off' ? ['wait', n ? n + ' waiting' : 'Offline'] : ['wait', n ? 'Sending ' + n : 'Connecting'];
  el.className = 'sypill ' + cls; el.textContent = txt; el.hidden = !st.sync;
}
function syncSoon(ms) { if (!st.sync || st.sync.off || SY.state === 'cancelled') return;   // a cancelled phone stops calling the PC until a new link is opened
 clearTimeout(SY.timer); SY.timer = setTimeout(() => { syncNow().then(() => syncSoon(document.hidden ? 120000 : 20000)); }, ms == null ? 1500 : ms); }
window.addEventListener('online', () => syncSoon(300));
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncSoon(300); });


// the boss phone gets the buying prices from the shop PC (never from the website, never a file to open)
function getPrices() {
  return api('GET', '/aq/v1/prices').then(o => { if (o && o.items && typeof o.items === 'object') { PRICES = { items: o.items }; try { localStorage.setItem(PKEY, JSON.stringify(PRICES)); } catch (e) {} if (tab === 'boss') render(); } }).catch(() => {});
}

/* ---------------- bottom sheet ---------------- */
function openSheet(html, wire) {
  const s = $('sheet'), box = $('sheetBox'); box.innerHTML = html; s.classList.remove('hide'); box.scrollTop = 0; document.body.style.overflow = 'hidden';
  if (wire) wire(box);
}
function closeSheet() { $('sheet').classList.add('hide'); document.body.style.overflow = ''; }
document.querySelector('.sheet-bg').addEventListener('click', closeSheet);


/* ---------------- start ---------------- */
function start() {
  buildItems(); render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
function openShop(k, fromLink) {
  return AQ_LOCK.openKey(window.AQ_SHOP_ENC, k).then(o => { SHOP = o; st.shopKey = k; save(); buildItems(); render(); if (fromLink) toast('✓ Shop list open: ' + o.items.length.toLocaleString() + ' items'); })
    .catch(() => { if (fromLink) toast('This link does not open the list. Ask the boss for the new link.', true); });
}
if (/[?&]mode=boss/.test(location.search) || (st.sync && st.sync.role === 'boss')) tab = 'boss';
const hk = window.AQ_LOCK && AQ_LOCK.keyFrom(location.hash), hj = syncFrom(location.hash);
if (hk || hj) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
window.addEventListener('hashchange', () => { const k = AQ_LOCK.keyFrom(location.hash), j = syncFrom(location.hash); if (!k && !j) return; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} if (k) openShop(k, true); if (j) connectSync(j); });
if (hj) setTimeout(() => connectSync(hj), 0); else if (st.sync) hostOk(st.sync.u).then(ok => { if (ok) syncSoon(500); else { delete st.sync; save(); render(); } });
const key = hk || st.shopKey;
if (key && window.AQ_SHOP_ENC) openShop(key, !!hk).finally(() => { if (!SHOP && !hk) { st.shopKey = ''; save(); } start(); });
else start();
window.AQ_DEBUG = { st: () => st, boss: () => boss, parse: parseSaid, search: (x) => search(x, 5).map(i => i.name), lines: () => lines(allRecs()), save: () => save(), sync: () => syncNow(), sy: () => SY, prices: () => PRICES };
})();
