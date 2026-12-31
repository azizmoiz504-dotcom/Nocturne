/* Fakhri Tools: buyer calculators on the guide pages (built into the page by tools/build-pages.js).
   Pipe sizes and walls: ASME B36.10M (carbon steel) and ASME B36.19M (stainless "S" schedules).
   Flange drilling: ASME B16.5 Class 150 and Class 300.
   Weight: plain-end steel, kg/m = (OD - wall) x wall x 0.02466 (the B36.10M formula). */
(function () {
  'use strict';
  const root = document.querySelector('.calc[data-tool]');
  if (!root) return;
  const WA = root.dataset.wa || '';
  const ITEMS = JSON.parse(root.dataset.items || '{}');   // product name -> [slug:index, material]
  const $ = (s, el) => (el || root).querySelector(s);
  const h = (tag, attrs, html) => { const e = document.createElement(tag); Object.assign(e, attrs || {}); if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (v, d) => (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d);
  const waUrl = t => 'https://wa.me/' + WA + '?text=' + encodeURIComponent(t);

  let toastT;
  function toast(msg) {
    let t = document.querySelector('.calc-toast');
    if (!t) { t = h('div', { className: 'calc-toast', role: 'status' }); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.innerHTML = msg; t.classList.add('is-on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), 5200);
  }
  // the quote list is the one on the home page (saved in this browser as ft-rfq: [key, quantity, name, material])
  function addToQuote(name, size, specs, qty) {
    const it = ITEMS[name];
    if (!it) return false;
    const key = it[0] + '|' + size + '|' + specs.join('¦') + '|';
    let list = [];
    try { list = JSON.parse(localStorage.getItem('ft-rfq') || '[]'); } catch (e) {}
    if (!Array.isArray(list)) list = [];
    const same = list.find(r => r[0] === key);
    if (same) same[1] = Math.min(99999, (+same[1] || 0) + qty); else list.push([key, qty, name, it[1]]);
    try { localStorage.setItem('ft-rfq', JSON.stringify(list)); } catch (e) { return false; }
    return list.length;
  }
  const seg = (name, opts, val) => '<div class="seg" role="radiogroup" data-name="' + name + '">' + opts.map(([v, label]) =>
    '<button type="button" role="radio" aria-checked="' + (v === val) + '" data-v="' + esc(v) + '">' + label + '</button>').join('') + '</div>';
  function bindSeg(el, on) {
    el.addEventListener('click', e => {
      const b = e.target.closest('button[data-v]'); if (!b) return;
      el.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      on(b.dataset.v);
    });
  }
  const segVal = el => { const b = el.querySelector('[aria-checked="true"]'); return b ? b.dataset.v : ''; };

  /* ======================= Pipe size and weight ======================= */
  // [size, DN, OD mm, OD inch, {schedule: wall mm}]
  // M.S / G.I: B36.10M. STD = SCH40 up to 10", 12" STD is 9.53. S.S: B36.19M 10S / 40S / 80S
  // (the same as SCH40 / SCH80 up to 8"; at 10" and 12" the S walls are thinner).
  const PIPE = [
    ['¼"', 8, 13.7, '0.540', { s10: 1.65, s40s: 2.24, s80s: 3.02 }],
    ['⅜"', 10, 17.1, '0.675', { s10: 1.65, s40s: 2.31, s80s: 3.20 }],
    ['½"', 15, 21.3, '0.840', { s10: 2.11, std: 2.77, s40: 2.77, s80: 3.73, s160: 4.78, s40s: 2.77, s80s: 3.73 }],
    ['¾"', 20, 26.7, '1.050', { s10: 2.11, std: 2.87, s40: 2.87, s80: 3.91, s160: 5.56, s40s: 2.87, s80s: 3.91 }],
    ['1"', 25, 33.4, '1.315', { s10: 2.77, std: 3.38, s40: 3.38, s80: 4.55, s160: 6.35, s40s: 3.38, s80s: 4.55 }],
    ['1¼"', 32, 42.2, '1.660', { s10: 2.77, std: 3.56, s40: 3.56, s80: 4.85, s160: 6.35, s40s: 3.56, s80s: 4.85 }],
    ['1½"', 40, 48.3, '1.900', { s10: 2.77, std: 3.68, s40: 3.68, s80: 5.08, s160: 7.14, s40s: 3.68, s80s: 5.08 }],
    ['2"', 50, 60.3, '2.375', { s10: 2.77, std: 3.91, s40: 3.91, s80: 5.54, s160: 8.74, s40s: 3.91, s80s: 5.54 }],
    ['2½"', 65, 73.0, '2.875', { s10: 3.05, std: 5.16, s40: 5.16, s80: 7.01, s160: 9.53, s40s: 5.16, s80s: 7.01 }],
    ['3"', 80, 88.9, '3.500', { s10: 3.05, std: 5.49, s40: 5.49, s80: 7.62, s160: 11.13, s40s: 5.49, s80s: 7.62 }],
    ['4"', 100, 114.3, '4.500', { s10: 3.05, std: 6.02, s40: 6.02, s80: 8.56, s160: 13.49, s40s: 6.02, s80s: 8.56 }],
    ['5"', 125, 141.3, '5.563', { s10: 3.40, std: 6.55, s40: 6.55, s80: 9.53, s160: 15.88, s40s: 6.55, s80s: 9.53 }],
    ['6"', 150, 168.3, '6.625', { s10: 3.40, std: 7.11, s40: 7.11, s80: 10.97, s160: 18.26, s40s: 7.11, s80s: 10.97 }],
    ['8"', 200, 219.1, '8.625', { s10: 3.76, std: 8.18, s40: 8.18, s80: 12.70, s160: 23.01, s40s: 8.18, s80s: 12.70 }],
    ['10"', 250, 273.0, '10.750', { s10: 4.19, std: 9.27, s40: 9.27, s80: 15.09, s160: 28.58, s40s: 9.27, s80s: 12.70 }],
    ['12"', 300, 323.8, '12.750', { s10: 4.57, std: 9.53, s40: 10.31, s80: 17.48, s160: 33.32, s40s: 9.53, s80s: 12.70 }]
  ];
  const kgm = (od, t) => (od - t) * t * 0.02466;
  // what we list (tools/seo pages and data.js): schedule buttons per material, with the product's own chip names
  const MATS = {
    ms: { label: 'M.S (carbon steel)', from: '½"', to: '12"', names: { erw: 'M.S PIPES ERW', smls: 'M.S PIPES SEAMLESS' },
      sch: [['std', 'STD', 'SCH STD'], ['s40', 'SCH 40', 'SCH40'], ['s80', 'SCH 80', 'SCH80'], ['s160', 'SCH 160', 'SCH160']] },
    ss: { label: 'S.S (stainless)', from: '¼"', to: '12"', names: { erw: 'SS PIPES ERW', smls: 'SS PIPE SEAMLESS' },
      sch: [['s10', 'SCH 10S', 'SCH10'], ['s40s', 'SCH 40S', 'SCH40'], ['s80s', 'SCH 80S', 'SCH80']] },
    gi: { label: 'G.I (galvanised)', from: '½"', to: '6"', names: { erw: 'G.I PIPES' },
      sch: [['s40', 'SCH 40', 'SH40'], ['s80', 'SCH 80', 'SH80']] }
  };
  const PAGE = JSON.parse(root.dataset.pages || '{}');   // product name -> its page (from the build)
  const sizesOf = m => { const a = PIPE.findIndex(p => p[0] === MATS[m].from), b = PIPE.findIndex(p => p[0] === MATS[m].to); return PIPE.slice(a, b + 1); };

  function pipeTool() {
    root.innerHTML =
      '<div class="calc__grid">' +
      '<div class="calc__form">' +
        '<div class="calc__row"><span class="calc__lbl" id="lMat">Pipe</span>' + seg('mat', Object.keys(MATS).map(k => [k, MATS[k].label]), 'ms') + '</div>' +
        '<div class="calc__row calc__row--2">' +
          '<label class="calc__f"><span class="calc__lbl">Size</span><select id="cSize"></select></label>' +
          '<label class="calc__f"><span class="calc__lbl">Length (metres)</span><input id="cLen" type="number" inputmode="decimal" min="0" max="100000" step="any" value="6"></label>' +
        '</div>' +
        '<div class="calc__row"><span class="calc__lbl">Schedule (wall)</span><div id="cSch"></div></div>' +
        '<div class="calc__row" id="cMake"><span class="calc__lbl">Made as</span>' + seg('make', [['erw', 'ERW (welded)'], ['smls', 'Seamless']], 'erw') + '</div>' +
      '</div>' +
      '<div class="calc__out" aria-live="polite">' +
        '<p class="calc__name" id="oName"></p>' +
        '<div class="calc__tiles">' +
          '<div><span>Outside (OD)</span><b id="oOd"></b><em id="oOdIn"></em></div>' +
          '<div><span>Wall</span><b id="oWall"></b><em id="oWallIn"></em></div>' +
          '<div><span>Inside (bore)</span><b id="oId"></b><em id="oIdIn"></em></div>' +
          '<div><span>Weight per metre</span><b id="oKgm"></b><em>plain end</em></div>' +
        '</div>' +
        '<div class="calc__total"><span id="oLenL"></span><b id="oKg"></b></div>' +
        '<p class="calc__note" id="oNote"></p>' +
        '<div class="calc__act"><a class="btn btn--wa" id="oWa" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.7-.1a15 15 0 0 1-6.6-5.8c-.5-.8-.9-1.7-.9-2.6 0-1 .5-1.5.9-1.9.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg><span>Ask the price on WhatsApp</span></a>' +
          '<a class="btn btn--line" id="oPage">See this pipe</a></div>' +
      '</div>' +
        '<div class="calc__more"><details class="calc__od"><summary>Not sure of the size? Measure the pipe</summary>' +
          '<p>Measure across the outside of the steel pipe, or wrap a tape round it. Type either one.</p>' +
          '<div class="calc__row calc__row--2">' +
            '<label class="calc__f"><span class="calc__lbl">Outside (mm)</span><input id="cOd" type="number" inputmode="decimal" min="0" step="any" placeholder="e.g. 60"></label>' +
            '<label class="calc__f"><span class="calc__lbl">Round it (mm)</span><input id="cCirc" type="number" inputmode="decimal" min="0" step="any" placeholder="e.g. 190"></label>' +
          '</div><p class="calc__hit" id="cOdHit" aria-live="polite"></p>' +
        '</details></div>' +
      '</div>';
    const matEl = $('.seg[data-name="mat"]'), makeEl = $('.seg[data-name="make"]'), sizeEl = $('#cSize'), lenEl = $('#cLen'), schBox = $('#cSch');
    let mat = 'ms', sch = 's40';
    function fillSizes(keep) {
      sizeEl.innerHTML = sizesOf(mat).map(p => '<option value="' + esc(p[0]) + '">' + p[0] + '  ·  DN' + p[1] + '</option>').join('');
      if (keep && sizesOf(mat).some(p => p[0] === keep)) sizeEl.value = keep; else sizeEl.value = '2"';
    }
    function fillSch() {
      const M = MATS[mat];
      if (!M.sch.some(s => s[0] === sch)) sch = M.sch.find(s => /40/.test(s[0]))[0];
      schBox.innerHTML = seg('sch', M.sch.map(s => [s[0], s[1]]), sch);
      bindSeg(schBox.firstChild, v => { sch = v; draw(); });
      $('#cMake').hidden = !M.names.smls;
    }
    function draw() {
      const M = MATS[mat], p = PIPE.find(x => x[0] === sizeEl.value), t = p[4][sch], S = M.sch.find(s => s[0] === sch);
      const len = Math.max(0, Math.min(100000, parseFloat(lenEl.value) || 0));
      const w = kgm(p[2], t), make = M.names.smls ? segVal(makeEl) : 'erw', name = M.names[make];
      $('#oName').textContent = p[0] + ' (DN' + p[1] + ') ' + S[1] + ' ' + M.label.split(' (')[0] + ' pipe';
      $('#oOd').textContent = num(p[2], 1) + ' mm'; $('#oOdIn').textContent = p[3] + ' inch';
      $('#oWall').textContent = num(t, 2) + ' mm'; $('#oWallIn').textContent = num(t / 25.4, 3) + ' inch';
      $('#oId').textContent = num(p[2] - 2 * t, 1) + ' mm'; $('#oIdIn').textContent = num((p[2] - 2 * t) / 25.4, 2) + ' inch';
      $('#oKgm').textContent = num(w, 2) + ' kg';
      $('#oLenL').textContent = len ? (len % 1 ? num(len, 2).replace(/0$/, '') : len) + ' m weighs about' : 'Type a length to see the total';
      $('#oKg').textContent = len ? num(w * len, w * len < 100 ? 1 : 0) + ' kg' : '';
      $('#oNote').innerHTML = mat === 'ss' ? 'Stainless steel is about 1 to 2% heavier than this carbon steel weight.' + (sch !== 's10' && (p[0] === '10"' || p[0] === '12"') ? ' At ' + p[0] + ', SCH ' + (sch === 's40s' ? '40' : '80') + ' (without the S) has a thicker wall: tell us which one you need.' : '')
        : mat === 'gi' ? 'The zinc coating adds a little to this weight.' : sch === 'std' && p[0] === '12"' ? 'At 12", STD (9.53 mm) is thinner than SCH 40 (10.31 mm).' : '';
      const qty = len ? (len % 1 ? num(len, 2) : len) + ' m' + ' (about ' + num(w * len, w * len < 100 ? 1 : 0) + ' kg)' : '';
      $('#oWa').href = waUrl('Hello Fakhri Tools, please send me a price for:\n\n*' + name + '*\nSize: ' + p[0] + ' (DN' + p[1] + ')\nSpecs & ratings: ' + S[2] + '\nQuantity: ' + qty + '\n\nThank you.');
      const pg = PAGE[name]; $('#oPage').hidden = !pg; if (pg) $('#oPage').href = pg;
    }
    bindSeg(matEl, v => { mat = v; const was = sizeEl.value; fillSizes(was); fillSch(); draw(); });
    bindSeg(makeEl, draw);
    sizeEl.addEventListener('change', draw); lenEl.addEventListener('input', draw);
    // measured outside or tape round it -> the nearest steel pipe size
    const od = $('#cOd'), circ = $('#cCirc'), hit = $('#cOdHit');
    function find(fromCirc) {
      const v = fromCirc ? (parseFloat(circ.value) || 0) / Math.PI : parseFloat(od.value) || 0;
      if (fromCirc) od.value = ''; else circ.value = '';
      if (!v) { hit.textContent = ''; return; }
      const best = PIPE.reduce((a, p) => Math.abs(p[2] - v) < Math.abs(a[2] - v) ? p : a);
      if (Math.abs(best[2] - v) > 2.5) { hit.innerHTML = 'No steel pipe size is close to ' + num(v, 1) + ' mm outside. Send us a photo with a tape on it.'; return; }
      const inList = sizesOf(mat).some(p => p[0] === best[0]);
      hit.innerHTML = 'That is a <b>' + best[0] + ' (DN' + best[1] + ')</b> pipe: ' + num(best[2], 1) + ' mm outside.' + (inList ? '' : ' We list ' + MATS[mat].label.split(' (')[0] + ' pipe from ' + MATS[mat].from + ' to ' + MATS[mat].to + '.') + (inList && innerWidth < 900 ? ' The result above shows it.' : '');
      if (inList) { sizeEl.value = best[0]; draw(); }
    }
    od.addEventListener('input', () => find(false)); circ.addEventListener('input', () => find(true));
    fillSizes(); fillSch(); draw();
  }

  /* ======================= Flange bolts ======================= */
  // ASME B16.5: [size, flange OD mm, bolt circle (PCD) mm, PCD inch, bolts, bolt size inch]
  const FL = {
    CL150: [['½"', 90, 60.3, '2⅜', 4, '½'], ['¾"', 100, 69.9, '2¾', 4, '½'], ['1"', 110, 79.4, '3⅛', 4, '½'], ['1¼"', 115, 88.9, '3½', 4, '½'], ['1½"', 125, 98.4, '3⅞', 4, '½'],
      ['2"', 150, 120.7, '4¾', 4, '⅝'], ['2½"', 180, 139.7, '5½', 4, '⅝'], ['3"', 190, 152.4, '6', 4, '⅝'], ['4"', 230, 190.5, '7½', 8, '⅝'], ['5"', 255, 215.9, '8½', 8, '¾'],
      ['6"', 280, 241.3, '9½', 8, '¾'], ['8"', 345, 298.5, '11¾', 8, '¾'], ['10"', 405, 362.0, '14¼', 12, '⅞'], ['12"', 485, 431.8, '17', 12, '⅞'], ['14"', 535, 476.3, '18¾', 12, '1'],
      ['16"', 595, 539.8, '21¼', 16, '1'], ['18"', 635, 577.9, '22¾', 16, '1⅛'], ['20"', 700, 635.0, '25', 20, '1⅛'], ['24"', 815, 749.3, '29½', 20, '1¼']],
    CL300: [['½"', 95, 66.7, '2⅝', 4, '½'], ['¾"', 115, 82.6, '3¼', 4, '⅝'], ['1"', 125, 88.9, '3½', 4, '⅝'], ['1¼"', 135, 98.4, '3⅞', 4, '⅝'], ['1½"', 155, 114.3, '4½', 4, '¾'],
      ['2"', 165, 127.0, '5', 8, '⅝'], ['2½"', 190, 149.2, '5⅞', 8, '¾'], ['3"', 210, 168.3, '6⅝', 8, '¾'], ['4"', 255, 200.0, '7⅞', 8, '¾'], ['5"', 280, 235.0, '9¼', 8, '¾'],
      ['6"', 320, 269.9, '10⅝', 12, '¾'], ['8"', 380, 330.2, '13', 12, '⅞'], ['10"', 445, 387.4, '15¼', 16, '1'], ['12"', 520, 450.9, '17¾', 16, '1⅛'], ['14"', 585, 514.4, '20¼', 20, '1⅛'],
      ['16"', 650, 571.5, '22½', 20, '1¼'], ['18"', 710, 628.7, '24¾', 24, '1¼'], ['20"', 775, 685.8, '27', 24, '1¼'], ['24"', 915, 812.8, '32', 24, '1½']]
  };
  const TYPES = [['SLIP ON', 'Slip-on'], ['WELD NECK', 'Weld neck'], ['BLIND', 'Blind'], ['SOCKET WELD', 'Socket weld'], ['THREADED', 'Threaded']];
  const FMAT = [['cs', 'C.S A105', 'C.S '], ['304', 'S.S 304/304L', 'S.S '], ['316', 'S.S 316/316L', 'S.S ']];

  function flangeTool() {
    const sizes = FL.CL150.map(r => r[0]);
    root.innerHTML =
      '<div class="calc__grid">' +
      '<div class="calc__form">' +
        '<div class="calc__row"><span class="calc__lbl">Class</span>' + seg('cls', [['CL150', 'Class 150'], ['CL300', 'Class 300']], 'CL150') + '</div>' +
        '<div class="calc__row calc__row--2">' +
          '<label class="calc__f"><span class="calc__lbl">Size</span><select id="fSize">' + sizes.map(s => '<option>' + s + '</option>').join('') + '</select></label>' +
          '<label class="calc__f"><span class="calc__lbl">Flanges (pieces)</span><input id="fQty" type="number" inputmode="numeric" min="1" max="9999" step="1" value="2"></label>' +
        '</div>' +
        '<div class="calc__row"><span class="calc__lbl">Type</span>' + seg('type', TYPES, 'SLIP ON') + '</div>' +
        '<div class="calc__row"><span class="calc__lbl">Material</span>' + seg('fmat', FMAT.map(m => [m[0], m[1]]), 'cs') + '</div>' +
      '</div>' +
      '<div class="calc__out" aria-live="polite">' +
        '<p class="calc__name" id="gName"></p>' +
        '<div class="calc__tiles">' +
          '<div><span>Bolts per joint</span><b id="gN"></b><em id="gB"></em></div>' +
          '<div><span>Bolt circle (PCD)</span><b id="gPcd"></b><em id="gPcdIn"></em></div>' +
          '<div><span>Flange outside</span><b id="gOd"></b><em>diameter</em></div>' +
          '<div><span>Joints</span><b id="gJ"></b><em id="gJn"></em></div>' +
        '</div>' +
        '<div class="calc__total"><span id="gTotL"></span><b id="gTot"></b></div>' +
        '<p class="calc__note">Two flanges make one joint, with one gasket between them. Bolt length depends on the flange type and the gasket, so tell us if you need bolts too.</p>' +
        '<div class="calc__act"><button type="button" class="btn btn--dark" id="gAdd">Add to my quote list</button>' +
          '<a class="btn btn--wa" id="gWa" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.7-.1a15 15 0 0 1-6.6-5.8c-.5-.8-.9-1.7-.9-2.6 0-1 .5-1.5.9-1.9.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg><span>Ask on WhatsApp</span></a></div>' +
      '</div>' +
        '<div class="calc__more"><details class="calc__od"><summary>Have a flange but no marking? Find it</summary>' +
          '<p>Count the bolt holes and measure the bolt circle: from the centre of one hole to the centre of the hole straight across. On a 4-hole flange that is across the diagonal.</p>' +
          '<div class="calc__row calc__row--2">' +
            '<label class="calc__f"><span class="calc__lbl">Bolt holes</span><select id="fHoles"><option value="">Choose</option>' + [4, 8, 12, 16, 20, 24].map(n => '<option>' + n + '</option>').join('') + '</select></label>' +
            '<label class="calc__f"><span class="calc__lbl">Bolt circle (mm)</span><input id="fPcd" type="number" inputmode="decimal" min="0" step="any" placeholder="e.g. 190"></label>' +
          '</div><p class="calc__hit" id="fHit" aria-live="polite"></p>' +
        '</details></div>' +
      '</div>';
    const clsEl = $('.seg[data-name="cls"]'), typeEl = $('.seg[data-name="type"]'), matEl = $('.seg[data-name="fmat"]'), sizeEl = $('#fSize'), qtyEl = $('#fQty');
    sizeEl.value = '4"';
    const qty = () => Math.max(1, Math.min(9999, Math.round(parseFloat(qtyEl.value) || 0) || 1));
    function pick() {
      const cls = segVal(clsEl), r = FL[cls].find(x => x[0] === sizeEl.value), m = FMAT.find(x => x[0] === segVal(matEl));
      const name = m[2] + segVal(typeEl) + ' FLANGE', specs = [cls].concat(m[0] === 'cs' ? [] : [m[0] === '304' ? 'F304/304L' : 'F316/316L']);
      return { cls, r, m, name, specs, q: qty() };
    }
    function draw() {
      const { cls, r, m, name, specs, q } = pick(), joints = Math.floor(q / 2);
      $('#gName').textContent = r[0] + ' ' + cls.replace('CL', 'Class ') + ' ' + TYPES.find(t => t[0] === segVal(typeEl))[1].toLowerCase() + ' flange, ' + m[1];
      $('#gN').textContent = r[4] + ' bolts'; $('#gB').textContent = r[5] + '" diameter';
      $('#gPcd').textContent = num(r[2], 1) + ' mm'; $('#gPcdIn').textContent = r[3] + '"';
      $('#gOd').textContent = r[1] + ' mm';
      $('#gJ').textContent = joints || '–'; $('#gJn').textContent = q % 2 ? 'plus 1 single flange' : (joints === 1 ? 'pair of flanges' : 'pairs of flanges');
      $('#gTotL').textContent = joints ? 'Bolts for ' + joints + (joints === 1 ? ' joint' : ' joints') : 'Bolts for one flange to its mate';
      $('#gTot').textContent = (joints || 1) * r[4] + ' × ' + r[5] + '"';
      $('#gWa').href = waUrl('Hello Fakhri Tools, please send me a price for:\n\n*' + name + '*\nSize: ' + r[0] + '\nSpecs & ratings: ' + specs.join(', ') + ' (ASME B16.5)\nQuantity: ' + q + '\n\nThank you.');
      $('#gAdd').disabled = !ITEMS[name];
    }
    [clsEl, typeEl, matEl].forEach(el => bindSeg(el, draw));
    sizeEl.addEventListener('change', draw); qtyEl.addEventListener('input', draw);
    $('#gAdd').addEventListener('click', () => {
      const { r, name, specs, q } = pick(), n = addToQuote(name, r[0], specs, q);
      if (n) toast('Added ' + q + ' × ' + esc(name.toLowerCase()) + ' ' + r[0] + '. <a href="../index.html#quote">Open my quote list (' + n + ')</a>');
      else toast('Could not save the list in this browser. Please use WhatsApp.');
    });
    // bolt holes + bolt circle -> Class 150 / 300 size
    const holes = $('#fHoles'), pcd = $('#fPcd'), hit = $('#fHit');
    function identify() {
      const n = +holes.value, v = parseFloat(pcd.value) || 0;
      if (!n || !v) { hit.textContent = n || v ? 'Type both: the number of holes and the bolt circle.' : ''; return; }
      const found = [];
      for (const cls of ['CL150', 'CL300']) for (const r of FL[cls]) if (r[4] === n && Math.abs(r[2] - v) <= 3) found.push([cls, r]);
      if (!found.length) { hit.innerHTML = 'This does not match an ASME Class 150 or Class 300 flange. It may be PN16 or JIS 10K: send us a photo and these measurements on WhatsApp.'; return; }
      hit.innerHTML = 'It looks like ' + found.map(([cls, r]) => '<button type="button" class="calc__pick" data-c="' + cls + '" data-s="' + esc(r[0]) + '">' + r[0] + ' ' + cls.replace('CL', 'Class ') + '</button>').join(' or ') + '.' +
        '<span>' + found.map(([c, r]) => r[0] + ' ' + c.replace('CL', 'Class ') + ': bolt circle ' + num(r[2], 1) + ' mm, outside ' + r[1] + ' mm, ' + r[5] + '" bolts').join('. ') + '. Tap to use it' + (innerWidth < 900 ? ': the result above changes.' : '.') + '</span>';
    }
    hit.addEventListener('click', e => {
      const b = e.target.closest('.calc__pick'); if (!b) return;
      clsEl.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', String(x.dataset.v === b.dataset.c)));
      sizeEl.value = b.dataset.s; draw();
      root.querySelector('.calc__out').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    holes.addEventListener('change', identify); pcd.addEventListener('input', identify);
    draw();
  }

  if (root.dataset.tool === 'pipe') pipeTool(); else if (root.dataset.tool === 'flange') flangeTool();
  window.FT_CALC = { PIPE, FL, kgm };   // for the tests
})();
