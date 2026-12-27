/* =========================================================
   Sales catalogue app · the order form as a PDF (A4), under the salesman's branch
   FT_ORDER_PDF(order) -> Promise<base64 PDF>
   order = { no, at, brand, accent:[r,g,b], dark:[r,g,b], priced, cust:{...}, shop:{...},
             rows:[{ src, n, group, img, q, p,  code, size ('bam': priced lines, Bait Al Maqdis or Modern Electric)  |  size, spec, mat ('fk': Fakhri Tools or Mabrook) }] }
   priced: the form shows Rate and Amount; a row without a price reads "On request".
   Fakhri Tools products have no prices: the shop confirms them.
   ========================================================= */
(() => {
  'use strict';
  const W = 595.28, H = 841.89, M = 34;
  const C = { ink: [7, 24, 35], mute: [91, 101, 119], light: [244, 246, 248], zebra: [248, 249, 251], line: [222, 226, 232], red: [185, 26, 32], navy: [8, 71, 103], amber: [176, 104, 0], white: [255, 255, 255] };
  const num = v => (Math.round(v * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // the PDF's built-in font prints Western European letters; everything else is written out plainly
  const MAP = { '–': '-', '—': '-', '≤': '<=', '≥': '>=', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅓': '1/3', '‘': "'", '’': "'", '“': '"', '”': '"', '…': '...', ' ': ' ' };
  const clean = s => String(s == null ? '' : s).replace(/[^\x20-\x7e\xa0-\xff]/g, ch => MAP[ch] !== undefined ? MAP[ch] : '?');
  // text that font can't print (Arabic names and notes) is drawn by the phone, as a picture of the words
  const foreign = s => /[^\x20-\x7e\xa0-\xff]/.test(String(s == null ? '' : s).replace(/[^\x20-\x7e\xa0-\xff]/g, ch => MAP[ch] !== undefined ? MAP[ch] : ch));
  const PX = 4, cv = document.createElement('canvas'), cx = cv.getContext('2d');   // 4 px per pt: sharp when printed
  const cfont = (sz, bold) => (bold ? 'bold ' : '') + (sz * PX) + 'px sans-serif';
  const AR = '\u0600-\u065F\u066A-\u06EF\u06FA-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF';   // Arabic letters, not digits
  const rtlRx = new RegExp('^[^A-Za-z' + AR + ']*[' + AR + ']'), rtlText = s => rtlRx.test(s);
  function measure(s, sz, bold) { cx.font = cfont(sz, bold); return cx.measureText(s).width / PX; }
  function wrapForeign(s, sz, bold, w) {
    const out = [];
    String(s).split(/\r?\n/).forEach(par => {
      let line = '';
      par.split(/\s+/).filter(Boolean).forEach(word => {
        const t = line ? line + ' ' + word : word;
        if (!line || measure(t, sz, bold) <= w) line = t; else { out.push(line); line = word; }
      });
      out.push(line);
    });
    return out;
  }
  function picture(s, sz, bold, col) {
    const w = Math.ceil(measure(s, sz, bold) * PX) + 8, h = Math.ceil(sz * 1.45 * PX);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), r = rtlText(s);
    g.font = cfont(sz, bold); g.fillStyle = 'rgb(' + col.join(',') + ')'; g.textBaseline = 'alphabetic';
    g.direction = r ? 'rtl' : 'ltr'; g.textAlign = r ? 'right' : 'left';
    g.fillText(s, r ? w - 4 : 4, Math.round(sz * 1.1 * PX));
    return { url: c.toDataURL('image/png'), w: w / PX, h: h / PX };
  }

  function loadImg(src) {
    return new Promise(res => {
      if (!src) return res(null);
      const i = new Image();
      i.onload = () => res(i); i.onerror = () => res(null);
      i.src = src;
    });
  }
  // photos are shot on white: square JPEG thumbnails, white background
  async function thumb(src, px) {
    const i = await loadImg(src); if (!i || !i.naturalWidth) return null;
    const c = document.createElement('canvas'); c.width = c.height = px;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, px, px);
    const k = Math.min((px - 8) / i.naturalWidth, (px - 8) / i.naturalHeight), w = i.naturalWidth * k, h = i.naturalHeight * k;
    g.drawImage(i, (px - w) / 2, (px - h) / 2, w, h);
    try { return c.toDataURL('image/jpeg', 0.82); } catch (e) { return null; }
  }
  async function logo(src) {
    const i = await loadImg(src); if (!i || !i.naturalWidth) return null;
    const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0);
    try { return { url: c.toDataURL('image/jpeg', 0.92), r: i.naturalHeight / i.naturalWidth }; } catch (e) { return null; }
  }

  // the PDF maker is only loaded the first time an order form is made
  let lib = null;
  const loadLib = () => lib || (lib = new Promise((res, rej) => {
    if (window.jspdf) return res();
    const s = document.createElement('script'); s.src = 'jspdf.umd.min.js'; s.onload = res; s.onerror = () => { lib = null; rej(new Error('PDF maker missing')); };
    document.head.appendChild(s);
  }));

  window.FT_LOAD_PDF = loadLib;   // the app's product pictures and PDFs use it too
  window.FT_ORDER_PDF = async function (x) {
    await loadLib();
    const J = window.jspdf && window.jspdf.jsPDF; if (!J) throw new Error('PDF maker missing');
    const doc = new J({ unit: 'pt', format: 'a4', compress: true });
    const shop = x.shop, cu = x.cust || {}, priced = !!x.priced;
    const acc = x.accent || C.red, dark = x.dark || C.navy;
    // a light brand colour (orange) is darkened a little for small text on white
    const accT = (acc[0] * .3 + acc[1] * .59 + acc[2] * .11) > 140 ? acc.map(v => Math.round(v * .78)) : acc;
    const [lg, thumbs] = await Promise.all([logo(shop.logo), Promise.all(x.rows.map(r => thumb(r.img, 140)))]);
    const cur = { st: 'normal', sz: 10, col: C.ink };
    const font = (st, sz, col) => { cur.st = st; cur.sz = sz; cur.col = col || C.ink; doc.setFont('helvetica', st); doc.setFontSize(sz); doc.setTextColor.apply(doc, cur.col); };
    const fill = col => doc.setFillColor.apply(doc, col);
    const stroke = (col, w) => { doc.setDrawColor.apply(doc, col); doc.setLineWidth(w || 0.6); };
    function text(s, xx, yy, o) {
      if (!foreign(s)) return doc.text(clean(s), xx, yy, o);
      const p = picture(String(s), cur.sz, cur.st === 'bold', cur.col), al = o && o.align;
      doc.addImage(p.url, 'PNG', al === 'right' ? xx - p.w + 1 : al === 'center' ? xx - p.w / 2 : xx - 1, yy - cur.sz * 1.1, p.w, p.h);
    }
    const wrap = (s, w) => foreign(s) ? wrapForeign(s, cur.sz, cur.st === 'bold', w) : doc.splitTextToSize(clean(s), w);
    // several lines, spaced like jsPDF spaces them
    const lines = (ls, xx, yy) => ls.some(foreign) ? ls.forEach((l, i) => text(l, xx, yy + i * cur.sz * doc.getLineHeightFactor())) : doc.text(ls, xx, yy);
    const date = new Date(x.at);
    const dateStr = date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' + date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

    /* ---------- page top ---------- */
    function header(first) {
      fill(acc); doc.rect(0, 0, W, 5, 'F');
      fill(dark); doc.rect(0, 5, W, 1.6, 'F');
      // the logo: wide ones (Fakhri Tools) by width, tall ones (Bait Al Maqdis) by height
      const top = first ? 24 : 20, maxW = first ? 205 : 150, maxH = first ? 72 : 46;
      let lb = top + 34;
      if (lg) { const lw = Math.min(maxW, maxH / lg.r), lh = lw * lg.r; doc.addImage(lg.url, 'JPEG', M, top, lw, lh); lb = top + lh; }
      font('bold', first ? 22 : 15, C.ink); text('ORDER FORM', W - M, first ? 46 : 38, { align: 'right' });
      font('bold', first ? 11.5 : 9.5, accT); text(x.no, W - M, first ? 62 : 51, { align: 'right' });
      font('normal', 8.5, C.mute); text(first ? dateStr : 'continued', W - M, first ? 75 : 62, { align: 'right' });
      if (!first) { const ly = Math.max(74, lb + 8); stroke(C.line, 0.8); doc.line(M, ly, W - M, ly); return ly + 12; }
      const ay = Math.max(86, lb + 12);
      font('normal', 8.2, C.mute);
      text(shop.address, M, ay);
      text([shop.phone && 'Tel ' + shop.phone, shop.mobile && 'Mobile ' + shop.mobile, shop.wa && 'WhatsApp ' + shop.wa, shop.email].filter(Boolean).join('   ·   '), M, ay + 11);
      stroke(C.line, 0.8); doc.line(M, ay + 22, W - M, ay + 22);
      return ay + 36;
    }
    let y = header(true);

    /* ---------- customer and order details ---------- */
    const bw = (W - 2 * M - 12) / 2, pad = 12;
    const phone = String(cu.phone || '').replace(/[\u0660-\u0669\u06F0-\u06F9]/g, c => c.charCodeAt(0) & 15);   // Arabic digits as 0-9
    const custRows = [['Contact', cu.person], ['Phone', phone], ['Address', cu.site]].filter(r => r[1]);
    const ordRows = [['Order no.', x.no], ['Date', dateStr], ['Delivery', !cu.delivery ? '' : cu.delivery === 'deliver' ? 'Deliver to the customer' : 'Collect from the ' + (shop.pickup || 'shop')], ['Needed by', cu.by ? new Date(cu.by + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : ''], ['Payment', cu.pay]].filter(r => r[1]);
    font('bold', 12.5); const nameLines = wrap(cu.name || '-', bw - 2 * pad);
    const lineH = 13.5;
    const kvH = rows => rows.reduce((s, r) => { font('normal', 9); return s + wrap(r[1], bw - 2 * pad - 62).length * 11.5 + 2.5; }, 0);
    const bh = Math.max(20 + nameLines.length * 15 + 6 + kvH(custRows), 20 + kvH(ordRows)) + pad;
    function box(bx, title) {
      fill(C.light); doc.roundedRect(bx, y, bw, bh, 7, 7, 'F');
      fill(title === 'CUSTOMER' ? acc : dark); doc.rect(bx, y + 10, 3, 12, 'F');
      font('bold', 7.5, C.mute); doc.setCharSpace(1.2); text(title, bx + pad, y + 19); doc.setCharSpace(0);
    }
    function kv(bx, yy, rows) {
      rows.forEach(r => {
        font('normal', 7.8, C.mute); text(r[0].toUpperCase(), bx + pad, yy);
        font('bold', 9, C.ink); const ls = wrap(r[1], bw - 2 * pad - 62); lines(ls, bx + pad + 62, yy);
        yy += ls.length * 11.5 + 2.5;
      });
    }
    box(M, 'CUSTOMER');
    font('bold', 12.5, C.ink); lines(nameLines, M + pad, y + 37);
    kv(M, y + 37 + nameLines.length * 15 + 4, custRows);
    box(M + bw + 12, 'ORDER DETAILS');
    kv(M + bw + 12, y + 37, ordRows);
    y += bh + 18;

    /* ---------- items ---------- */
    // columns: # · photo · item · size · qty (· rate · amount when priced)
    const col = priced ? { n: M + 8, ph: M + 26, it: M + 76, sz: W - M - 236, q: W - M - 138, r: W - M - 72, a: W - M - 10 }
                       : { n: M + 8, ph: M + 26, it: M + 76, sz: W - M - 132, q: W - M - 10 };
    const itW = col.sz - col.it - 12, szW = col.q - 40 - col.sz;
    function thead() {
      fill(C.ink); doc.roundedRect(M, y, W - 2 * M, 22, 4, 4, 'F');
      font('bold', 7.6, C.white); doc.setCharSpace(1);
      text('#', col.n, y + 14.5); text('ITEM', col.it, y + 14.5); text('SIZE', col.sz, y + 14.5); text('QTY', col.q, y + 14.5, { align: 'right' });
      if (priced) { text('RATE', col.r, y + 14.5, { align: 'right' }); text('AMOUNT', col.a, y + 14.5, { align: 'right' }); }
      doc.setCharSpace(0);
      y += 22;
    }
    const FOOT = 64;
    function newPage(table) { doc.addPage(); y = header(false); if (table) thead(); }
    thead();
    let sum = 0, ask = 0;
    x.rows.forEach((r, i) => {
      font('bold', 9.8); const nl = wrap(r.n, itW);
      const det = [[shop.codeLabel || 'Part no.', r.code], ['Specs & ratings', r.spec], ['Material', r.mat]].filter(d => d[1]).map(d => { font('normal', 8.3); return { k: d[0], v: d[1], ls: wrap(d[0] + ': ' + d[1], itW) }; });
      font('bold', 9.5); const sl = wrap(r.size || '-', szW);
      const textH = 11 + nl.length * 11.5 + det.reduce((s, d) => s + d.ls.length * 10.5, 0) + 4;
      const rh = Math.max(56, textH + 10, sl.length * 11.5 + 18);
      if (y + rh > H - 50) newPage(true);
      if (i % 2) { fill(C.zebra); doc.rect(M, y, W - 2 * M, rh, 'F'); }
      font('bold', 9, C.mute); text(String(i + 1), col.n, y + 18);
      if (thumbs[i]) { stroke(C.line, 0.6); doc.roundedRect(col.ph - 1, y + 7, 42, 42, 4, 4, 'S'); doc.addImage(thumbs[i], 'JPEG', col.ph, y + 8, 40, 40); }
      else { fill(C.light); doc.roundedRect(col.ph - 1, y + 7, 42, 42, 4, 4, 'F'); }
      let ty = y + 15;
      font('normal', 6.8, C.mute); doc.setCharSpace(0.8); text(String(r.group || '').toUpperCase(), col.it, ty); doc.setCharSpace(0);
      ty += 11;
      font('bold', 9.8, C.ink); lines(nl, col.it, ty); ty += nl.length * 11.5;
      det.forEach(d => {
        d.ls.forEach((l, j) => {
          const tc = /to confirm/.test(d.v);
          if (j === 0) {
            font('normal', 8.3, C.mute); text(d.k + ':', col.it, ty);
            const kw = doc.getTextWidth(d.k + ': ');
            font(tc ? 'bold' : 'normal', 8.3, tc ? C.amber : C.ink); text(l.slice(d.k.length + 2), col.it + kw, ty);
          } else { font(tc ? 'bold' : 'normal', 8.3, tc ? C.amber : C.ink); text(l, col.it, ty); }
          ty += 10.5;
        });
      });
      font('bold', 9.5, /to confirm/.test(r.size) ? C.amber : C.ink); lines(sl, col.sz, y + 26);
      font('bold', 12, C.ink); text(String(r.q), col.q, y + 26, { align: 'right' });
      font('normal', 7, C.mute); text('pcs', col.q, y + 36, { align: 'right' });
      if (r.pk) { font('bold', 7.2, accT); text(r.pk.n + ' ' + r.pk.u + (r.pk.n === 1 ? '' : 's'), col.q, y + 46, { align: 'right' }); font('normal', 6.6, C.mute); text('of ' + r.pk.per + ' pcs' + (r.pk.s ? ' (to confirm)' : ''), col.q, y + 54, { align: 'right' }); }
      if (priced) {
        if (r.p != null) {
          const amt = r.p * r.q; sum += amt;
          font('normal', 9, C.ink); text(num(r.p), col.r, y + 26, { align: 'right' });
          font('bold', 9.5, C.ink); text(num(amt), col.a, y + 26, { align: 'right' });
        } else { ask++; font('bold', 7.8, C.amber); text('On request', col.a, y + 26, { align: 'right' }); }
      }
      y += rh;
      stroke(C.line, 0.5); doc.line(M, y, W - M, y);
    });

    /* ---------- totals, note, signatures ---------- */
    const pcs = x.rows.reduce((s, r) => s + (+r.q || 0), 0);
    const count = x.rows.length + (x.rows.length === 1 ? ' item' : ' items') + '  ·  ' + pcs + ' pcs';
    const vp = +x.vat || 0, ex = vp ? 36 : 0;   // prices are without VAT: VAT is added once, on the whole priced amount
    if (y + (priced ? 70 + ex : 40) > H - FOOT) newPage();
    y += 10;
    if (priced) {
      const tw = 240, tx = W - M - tw, f = Math.round(sum * 100), vf = Math.round(f * vp / 100), s2 = f / 100, vat = vf / 100, tot = (f + vf) / 100;   // whole fils, as the office dashboard
      fill(C.light); doc.roundedRect(tx, y, tw, (ask ? 72 : 52) + ex, 5, 5, 'F');
      font('normal', 8.5, C.mute); text(count, tx + 12, y + 17);
      if (vp) {
        font('normal', 8.8, C.mute); text('Subtotal (without VAT)', tx + 12, y + 35); font('bold', 9.5, C.ink); text(num(s2), W - M - 12, y + 35, { align: 'right' });
        font('normal', 8.8, C.mute); text('VAT ' + vp + '%', tx + 12, y + 52); font('bold', 9.5, C.ink); text(num(vat), W - M - 12, y + 52, { align: 'right' });
      }
      fill(dark); doc.roundedRect(tx, y + 24 + ex, tw, 28, 5, 5, 'F');
      font('bold', 7.8, C.white); doc.setCharSpace(1); text(vp ? 'TOTAL WITH VAT (AED)' : 'TOTAL (AED)', tx + 12, y + 42 + ex); doc.setCharSpace(0);
      font('bold', 13, C.white); text(num(tot), W - M - 12, y + 43 + ex, { align: 'right' });
      if (ask) { font('bold', 7.8, C.amber); text(ask + (ask === 1 ? ' item' : ' items') + ' marked On request, quoted separately', W - M - 12, y + 64 + ex, { align: 'right' }); }
      y += (ask ? 72 : 52) + ex + 16;
    } else {
      fill(C.light); doc.roundedRect(W - M - 210, y, 210, 30, 5, 5, 'F');
      font('bold', 7.8, C.mute); doc.setCharSpace(1); text('TOTAL', W - M - 198, y + 19); doc.setCharSpace(0);
      font('bold', 11.5, C.ink); text(count, W - M - 12, y + 19.5, { align: 'right' });
      y += 46;
    }
    if (cu.note) {
      font('normal', 9); const nl = wrap(cu.note, W - 2 * M - 24);
      const nh = 26 + nl.length * 11.5;
      if (y + nh > H - FOOT) newPage();
      fill([255, 248, 235]); doc.roundedRect(M, y, W - 2 * M, nh, 6, 6, 'F');
      font('bold', 7.5, C.amber); doc.setCharSpace(1.2); text('NOTE', M + 12, y + 15); doc.setCharSpace(0);
      font('normal', 9, C.ink); lines(nl, M + 12, y + 28);
      y += nh + 14;
    }
    const hasFk = x.rows.some(r => /to confirm/.test([r.size, r.spec, r.mat].join(' ')));
    const say = [];
    if (!priced) say.push('Prices and stock are confirmed by ' + shop.short + ' before delivery or collection.');
    else if (ask) say.push('Items marked "On request" are priced by ' + shop.short + ' separately.');
    if (hasFk) say.push('Anything marked "to confirm" is checked with the customer first.');
    font('normal', 8.3); const info = wrap(say.join(' '), W - 2 * M);
    if (y + info.length * 11 + 92 > H - FOOT) newPage();
    font('normal', 8.3, C.mute); if (say.length) lines(info, M, y); y += (say.length ? info.length * 11 : 0) + 48;
    stroke(C.ink, 0.7);
    doc.line(M, y, M + bw, y); doc.line(M + bw + 12, y, W - M, y);
    font('bold', 8, C.ink); text('Customer name, signature & stamp', M, y + 13); text('For ' + shop.name, M + bw + 12, y + 13);
    font('normal', 7.8, C.mute); text('Date:', M, y + 26); text('Date:', M + bw + 12, y + 26);

    /* ---------- footer on every page ---------- */
    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) {
      doc.setPage(p);
      stroke(C.line, 0.6); doc.line(M, H - 40, W - M, H - 40);
      font('normal', 7.5, C.mute);
      text(shop.name + '  ·  ' + shop.city, M, H - 27);
      text(x.no + '  ·  Page ' + p + ' of ' + n, W - M, H - 27, { align: 'right' });
    }
    machineLine(doc, x.machine);
    return btoa(doc.output());
  };

  /* =========================================================
     Statement of account (A4): what one customer still owes, from the office's Tally list
     FT_STATEMENT_PDF(st) -> Promise<base64 PDF>
     st = { shop:{...}, accent, dark, no, at (as-of, YYYY-MM-DD), period ('' = every month), cust:{ name, reg },
            bills:[{ d, ref, v, due, days, od }], ages:[0-30, 31-60, 61-90, 90+], total, overdue, all (whole balance, when a month is shown) }
     ========================================================= */
  window.FT_STATEMENT_PDF = async function (st) {
    await loadLib();
    const J = window.jspdf && window.jspdf.jsPDF; if (!J) throw new Error('PDF maker missing');
    const doc = new J({ unit: 'pt', format: 'a4', compress: true });
    const shop = st.shop, acc = st.accent || C.red, dark = st.dark || C.navy;
    const accT = (acc[0] * .3 + acc[1] * .59 + acc[2] * .11) > 140 ? acc.map(v => Math.round(v * .78)) : acc;
    const AGE = [[34, 163, 90], [205, 145, 0], [232, 104, 22], [211, 47, 37]];
    const lg = await logo(shop.logo);
    const cur = { st: 'normal', sz: 10, col: C.ink };
    const font = (s2, sz, col) => { cur.st = s2; cur.sz = sz; cur.col = col || C.ink; doc.setFont('helvetica', s2); doc.setFontSize(sz); doc.setTextColor.apply(doc, cur.col); };
    const fill = col => doc.setFillColor.apply(doc, col);
    const stroke = (col, w) => { doc.setDrawColor.apply(doc, col); doc.setLineWidth(w || 0.6); };
    function text(s, xx, yy, o) {
      if (!foreign(s)) return doc.text(clean(s), xx, yy, o);
      const p = picture(String(s), cur.sz, cur.st === 'bold', cur.col), al = o && o.align;
      doc.addImage(p.url, 'PNG', al === 'right' ? xx - p.w + 1 : al === 'center' ? xx - p.w / 2 : xx - 1, yy - cur.sz * 1.1, p.w, p.h);
    }
    const wrap = (s, w) => foreign(s) ? wrapForeign(s, cur.sz, cur.st === 'bold', w) : doc.splitTextToSize(clean(s), w);
    const lines = (ls, xx, yy) => ls.forEach((l, i) => text(l, xx, yy + i * cur.sz * 1.18));
    const dt = (iso, long) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: long ? 'long' : 'short', year: 'numeric' });
    const asOf = dt(st.at, true), made = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const period = st.period || 'All unpaid bills';

    function header(first) {
      fill(acc); doc.rect(0, 0, W, 5, 'F');
      fill(dark); doc.rect(0, 5, W, 1.6, 'F');
      const top = first ? 24 : 20, maxW = first ? 205 : 150, maxH = first ? 72 : 46;
      let lb = top + 34;
      if (lg) { const lw = Math.min(maxW, maxH / lg.r), lh = lw * lg.r; doc.addImage(lg.url, 'JPEG', M, top, lw, lh); lb = top + lh; }
      font('bold', first ? 20 : 14, C.ink); text('STATEMENT OF ACCOUNT', W - M, first ? 44 : 36, { align: 'right' });
      font('bold', first ? 11 : 9.5, accT); text(period, W - M, first ? 60 : 50, { align: 'right' });
      font('normal', 8.5, C.mute); text(first ? 'As of ' + asOf : 'continued', W - M, first ? 73 : 61, { align: 'right' });
      if (!first) { const ly = Math.max(74, lb + 8); stroke(C.line, 0.8); doc.line(M, ly, W - M, ly); return ly + 14; }
      const ay = Math.max(88, lb + 12);
      font('normal', 8.2, C.mute);
      text(shop.address, M, ay);
      text([shop.phone && 'Tel ' + shop.phone, shop.mobile && 'Mobile ' + shop.mobile, shop.wa && 'WhatsApp ' + shop.wa, shop.email].filter(Boolean).join('   ·   '), M, ay + 11);
      stroke(C.line, 0.8); doc.line(M, ay + 22, W - M, ay + 22);
      return ay + 36;
    }
    let y = header(true);

    /* ---------- to, and the account summary ---------- */
    const bw = (W - 2 * M - 12) / 2, pad = 12;
    font('bold', 13); const nameLines = wrap(st.cust.name || '-', bw - 2 * pad);
    const sum = [['Statement no.', st.no], ['Period', period], ['As of', asOf], ['Unpaid bills', String(st.bills.length)]];
    const bh = Math.max(52 + nameLines.length * 16 + 30, 34 + sum.length * 15 + 8);
    fill(C.light); doc.roundedRect(M, y, bw, bh, 7, 7, 'F'); fill(acc); doc.rect(M, y + 10, 3, 12, 'F');
    font('bold', 7.5, C.mute); doc.setCharSpace(1.2); text('TO', M + pad, y + 19); doc.setCharSpace(0);
    font('bold', 13, C.ink); lines(nameLines, M + pad, y + 38);
    let cy = y + 38 + nameLines.length * 15.5 + 2;
    if (st.cust.reg) { font('normal', 9, C.mute); text(st.cust.reg + ', UAE', M + pad, cy); cy += 12; }
    const bx = M + bw + 12;
    fill(C.light); doc.roundedRect(bx, y, bw, bh, 7, 7, 'F'); fill(dark); doc.rect(bx, y + 10, 3, 12, 'F');
    font('bold', 7.5, C.mute); doc.setCharSpace(1.2); text('ACCOUNT SUMMARY', bx + pad, y + 19); doc.setCharSpace(0);
    sum.forEach((r, i) => {
      font('normal', 8.6, C.mute); text(r[0], bx + pad, y + 38 + i * 15);
      font('bold', 9, C.ink); text(r[1], bx + bw - pad, y + 38 + i * 15, { align: 'right' });
    });
    y += bh + 14;

    /* ---------- the amount due, and how old it is ---------- */
    const dueW = 168, ag = st.ages || [0, 0, 0, 0];
    fill(dark); doc.roundedRect(M, y, dueW, 62, 7, 7, 'F');
    font('bold', 7.5, C.white); doc.setCharSpace(1.2); text(st.period ? 'DUE FOR ' + st.period.toUpperCase() : 'BALANCE DUE', M + 12, y + 18); doc.setCharSpace(0);
    font('bold', 17, C.white); text('AED ' + num(st.total), M + 12, y + 42);
    if (st.all != null) { font('normal', 7.5, [210, 215, 222]); text('Whole account: AED ' + num(st.all), M + 12, y + 54); }
    const gx = M + dueW + 10, gw = (W - M - gx - 3 * 6) / 4, lab = ['0 - 30 days', '31 - 60 days', '61 - 90 days', 'Over 90 days'];
    ag.forEach((v, i) => {
      const x0 = gx + i * (gw + 6);
      fill(C.light); doc.roundedRect(x0, y, gw, 62, 7, 7, 'F');
      fill(AGE[i]); doc.rect(x0 + 10, y + 11, 18, 3, 'F');
      font('normal', 7.6, C.mute); text(lab[i], x0 + 10, y + 27);
      font('bold', 10.5, v > 0 ? C.ink : C.mute); text(num(v), x0 + 10, y + 45);
    });
    y += 62 + 8;
    if (st.overdue > 0) {
      fill([253, 238, 236]); doc.roundedRect(M, y, W - 2 * M, 24, 6, 6, 'F');
      font('bold', 8.8, AGE[3]); text('Overdue: AED ' + num(st.overdue), M + 12, y + 15.5);
      font('normal', 8.3, C.mute); text('bills unpaid for more than 60 days, or past their due date', M + 12 + doc.getTextWidth('Overdue: AED ' + num(st.overdue)) + 10, y + 15.5);
      y += 24 + 14;
    } else y += 6;

    /* ---------- the bills ---------- */
    const hasDue = st.bills.some(b => b.due);
    const col = hasDue ? { n: M + 10, d: M + 30, r: M + 104, du: M + 220, a: M + 318, am: W - M - 98, b: W - M - 10 } : { n: M + 10, d: M + 34, r: M + 124, a: M + 262, am: W - M - 110, b: W - M - 10 };
    function thead() {
      fill(C.ink); doc.roundedRect(M, y, W - 2 * M, 22, 4, 4, 'F');
      font('bold', 7.4, C.white); doc.setCharSpace(0.9);
      text('#', col.n, y + 14.5); text('DATE', col.d, y + 14.5); text('BILL NO.', col.r, y + 14.5); if (hasDue) text('DUE DATE', col.du, y + 14.5);
      text('AGE', col.a, y + 14.5); text('AMOUNT', col.am, y + 14.5, { align: 'right' }); text('BALANCE', col.b, y + 14.5, { align: 'right' });
      doc.setCharSpace(0);
      y += 22;
    }
    const FOOT = 60;
    function newPage(table) { doc.addPage(); y = header(false); if (table) thead(); }
    thead();
    let run = 0;
    st.bills.forEach((b, i) => {
      const rh = 24;
      if (y + rh > H - FOOT) newPage(true);
      if (b.od && b.v > 0) { fill([253, 243, 242]); doc.rect(M, y, W - 2 * M, rh, 'F'); }
      else if (i % 2) { fill(C.zebra); doc.rect(M, y, W - 2 * M, rh, 'F'); }
      run += b.v;
      const ty = y + 15.5, t = b.days <= 30 ? 0 : b.days <= 60 ? 1 : b.days <= 90 ? 2 : 3;
      font('normal', 8, C.mute); text(String(i + 1), col.n, ty);
      font('bold', 8.8, C.ink); text(dt(b.d), col.d, ty);
      font('normal', 8.8, C.ink); text(b.ref || '-', col.r, ty);
      if (hasDue) { font('normal', 8.8, b.due ? C.ink : C.mute); text(b.due ? dt(b.due) : 'On bill date', col.du, ty); }
      fill(AGE[t]); doc.circle(col.a + 3, ty - 3, 2.6, 'F');
      font('bold', 8.6, AGE[t]); text(b.days + (b.days === 1 ? ' day' : ' days'), col.a + 10, ty);
      font('bold', 9, b.v < 0 ? AGE[0] : C.ink); text((b.v < 0 ? '-' : '') + num(Math.abs(b.v)) + (b.v < 0 ? ' CR' : ''), col.am, ty, { align: 'right' });
      font('normal', 9, C.mute); text(num(run), col.b, ty, { align: 'right' });
      y += rh;
      stroke(C.line, 0.4); doc.line(M, y, W - M, y);
    });

    /* ---------- total, notes ---------- */
    if (y + 70 > H - FOOT) newPage();
    y += 10;
    const tw = 250, tx = W - M - tw;
    fill(C.light); doc.roundedRect(tx, y, tw, 52, 5, 5, 'F');
    font('normal', 8.5, C.mute); text(st.bills.length + (st.bills.length === 1 ? ' unpaid bill' : ' unpaid bills'), tx + 12, y + 17);
    fill(dark); doc.roundedRect(tx, y + 24, tw, 28, 5, 5, 'F');
    font('bold', 7.8, C.white); doc.setCharSpace(1); text('TOTAL DUE (AED)', tx + 12, y + 42); doc.setCharSpace(0);
    font('bold', 13, C.white); text(num(st.total), W - M - 12, y + 43, { align: 'right' });
    font('normal', 8.2, C.mute);
    const note = wrap('This statement lists the bills still unpaid in our books on ' + asOf + '. Payments made after that date are not shown yet. ' +
      'If any amount does not match your records, please contact ' + shop.short + (shop.phone ? ' on ' + shop.phone : '') + '.', tx - M - 20);
    lines(note, M, y + 12);
    y += Math.max(52, note.length * 10 + 14) + 46;
    if (y + 18 < H - FOOT) {
      stroke(C.ink, 0.7); doc.line(M, y, M + 190, y); doc.line(W - M - 190, y, W - M, y);
      font('bold', 8, C.ink); text('Received by (name, signature & stamp)', M, y + 13); text('For ' + shop.name, W - M - 190, y + 13);
    }

    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) {
      doc.setPage(p);
      stroke(C.line, 0.6); doc.line(M, H - 40, W - M, H - 40);
      font('normal', 7.5, C.mute);
      text(shop.name + '  ·  Statement of account  ·  made ' + made, M, H - 27);
      text(st.no + '  ·  Page ' + p + ' of ' + n, W - M, H - 27, { align: 'right' });
    }
    return btoa(doc.output());
  };

  /* =========================================================
     Payment receipt (A4) for money a salesman collected, and the day's collection report for the office
     FT_RECEIPT_PDF(r) -> base64 PDF; FT_COLLECT_PDF({ shop, accent, dark, title, sub, by, list:[r] }) -> base64 PDF
     r = { no, at (ISO time), shop, accent, dark, cust:{ name, reg }, method: 'cash'|'cheque'|'transfer', amount, full,
           bills:[{ d, ref, amt, paid, left }], onAccount, cheque:{ no, bank, date }, ref, by, note, photo:{ url, w, h },
           before, after }
     ========================================================= */
  const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  function words999(n) {
    const h = Math.floor(n / 100), r = n % 100, out = [];
    if (h) out.push(ONES[h] + ' Hundred');
    if (r) out.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? '-' + ONES[r % 10] : ''));
    return out.join(' ');
  }
  function inWords(v) {
    const whole = Math.floor(Math.round(v * 100) / 100), fils = Math.round((v - whole) * 100);
    const parts = [], units = [[1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand']];
    let n = whole;
    units.forEach(([u, name]) => { if (n >= u) { parts.push(words999(Math.floor(n / u)) + ' ' + name); n %= u; } });
    if (n) parts.push(words999(n));
    return 'UAE Dirhams ' + (parts.join(' ') || 'Zero') + (fils ? ' and Fils ' + words999(fils) : '') + ' Only';
  }
  window.FT_IN_WORDS = inWords;
  const METHOD = { cash: 'Cash', cheque: 'Cheque', transfer: 'Bank transfer' };

  function pen(doc) {
    const cur = { st: 'normal', sz: 10, col: C.ink };
    const font = (st, sz, col) => { cur.st = st; cur.sz = sz; cur.col = col || C.ink; doc.setFont('helvetica', st); doc.setFontSize(sz); doc.setTextColor.apply(doc, cur.col); };
    const fill = col => doc.setFillColor.apply(doc, col);
    const stroke = (col, w) => { doc.setDrawColor.apply(doc, col); doc.setLineWidth(w || 0.6); };
    function text(s, xx, yy, o) {
      if (!foreign(s)) return doc.text(clean(s), xx, yy, o);
      const p = picture(String(s), cur.sz, cur.st === 'bold', cur.col), al = o && o.align;
      doc.addImage(p.url, 'PNG', al === 'right' ? xx - p.w + 1 : al === 'center' ? xx - p.w / 2 : xx - 1, yy - cur.sz * 1.1, p.w, p.h);
    }
    const wrap = (s, w) => foreign(s) ? wrapForeign(s, cur.sz, cur.st === 'bold', w) : doc.splitTextToSize(clean(s), w);
    const lines = (ls, xx, yy, lh) => ls.forEach((l, i) => text(l, xx, yy + i * (lh || cur.sz * 1.18)));
    return { font, fill, stroke, text, wrap, lines };
  }
  const dmy = (iso, long) => new Date(iso.length > 10 ? iso : iso + 'T12:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: long ? 'long' : 'short', year: 'numeric' });
  const hm = iso => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  function shopHead(doc, P, x, lg, title, right1, right2, first) {
    const { font, fill, stroke, text } = P, shop = x.shop, acc = x.accent || C.red, dark = x.dark || C.navy;
    const accT = (acc[0] * .3 + acc[1] * .59 + acc[2] * .11) > 140 ? acc.map(v => Math.round(v * .78)) : acc;
    fill(acc); doc.rect(0, 0, W, 5, 'F'); fill(dark); doc.rect(0, 5, W, 1.6, 'F');
    const top = first ? 24 : 20, maxW = first ? 205 : 150, maxH = first ? 72 : 46;
    let lb = top + 34;
    if (lg) { const lw = Math.min(maxW, maxH / lg.r), lh = lw * lg.r; doc.addImage(lg.url, 'JPEG', M, top, lw, lh); lb = top + lh; }
    font('bold', first ? 20 : 14, C.ink); text(title, W - M, first ? 44 : 36, { align: 'right' });
    font('bold', first ? 11 : 9.5, accT); text(right1, W - M, first ? 60 : 50, { align: 'right' });
    font('normal', 8.5, C.mute); text(right2, W - M, first ? 73 : 61, { align: 'right' });
    if (!first) { const ly = Math.max(74, lb + 8); stroke(C.line, 0.8); doc.line(M, ly, W - M, ly); return ly + 14; }
    const ay = Math.max(88, lb + 12);
    font('normal', 8.2, C.mute);
    text(shop.address, M, ay);
    text([shop.phone && 'Tel ' + shop.phone, shop.mobile && 'Mobile ' + shop.mobile, shop.wa && 'WhatsApp ' + shop.wa, shop.email].filter(Boolean).join('   ·   '), M, ay + 11);
    stroke(C.line, 0.8); doc.line(M, ay + 22, W - M, ay + 22);
    return ay + 36;
  }

  // one receipt, starting on the current page
  function drawReceipt(doc, P, r, lg) {
    const { font, fill, stroke, text, wrap, lines } = P, acc = r.accent || C.red, dark = r.dark || C.navy, GREEN = [24, 140, 76];
    let y = shopHead(doc, P, r, lg, 'PAYMENT RECEIPT', r.no, dmy(r.at, true) + ', ' + hm(r.at), true);
    const bw = (W - 2 * M - 12) / 2, pad = 12;
    // received from / amount
    font('bold', 13); const nl = wrap(r.cust.name, bw - 2 * pad);
    const bh = Math.max(46 + nl.length * 15.5 + (r.cust.reg ? 12 : 0), 96);
    fill(C.light); doc.roundedRect(M, y, bw, bh, 7, 7, 'F'); fill(acc); doc.rect(M, y + 10, 3, 12, 'F');
    font('bold', 7.5, C.mute); doc.setCharSpace(1.2); text('RECEIVED FROM', M + pad, y + 19); doc.setCharSpace(0);
    font('bold', 13, C.ink); lines(nl, M + pad, y + 38, 15.5);
    if (r.cust.reg) { font('normal', 9, C.mute); text(r.cust.reg + ', UAE', M + pad, y + 38 + nl.length * 15.5); }
    const bx = M + bw + 12;
    fill(dark); doc.roundedRect(bx, y, bw, bh, 7, 7, 'F');
    font('bold', 7.5, [210, 215, 222]); doc.setCharSpace(1.2); text('AMOUNT RECEIVED', bx + pad, y + 19); doc.setCharSpace(0);
    font('bold', 22, C.white); text('AED ' + num(r.amount), bx + pad, y + 46);
    font('normal', 8.2, [215, 220, 228]); lines(wrap(inWords(r.amount), bw - 2 * pad).slice(0, 3), bx + pad, y + 62, 10);
    y += bh + 12;
    // how it was paid
    const det = [['Paid by', METHOD[r.method] + (r.full ? ' · full payment' : ' · part payment')]];
    if (r.method === 'cheque') {
      det.push(['Cheque no.', r.cheque.no || 'See the photo below'], ['Bank', r.cheque.bank || '-'], ['Cheque date', r.cheque.date ? dmy(r.cheque.date) + (r.cheque.date > r.at.slice(0, 10) ? '  (post-dated)' : '') : '-']);
    }
    if (r.method === 'transfer' && r.ref) det.push(['Transfer ref.', r.ref]);
    det.push(['Received by', r.by || '-']);
    const dh = 16 + Math.ceil(det.length / 2) * 30;
    fill(C.light); doc.roundedRect(M, y, W - 2 * M, dh, 7, 7, 'F');
    det.forEach((d, i) => {
      const cx = M + pad + (i % 2) * ((W - 2 * M) / 2), cy = y + 20 + Math.floor(i / 2) * 30;
      font('normal', 7.6, C.mute); doc.setCharSpace(0.6); text(d[0].toUpperCase(), cx, cy); doc.setCharSpace(0);
      font('bold', 10, C.ink); text(d[1], cx, cy + 13);
    });
    y += dh + 14;
    // the bills it pays
    if (r.bills && r.bills.length) {
      font('bold', 10.5, C.ink); text('Bills paid with this payment', M, y + 4); y += 12;
      const col = { d: M + 10, r: M + 100, a: W - M - 210, p: W - M - 110, l: W - M - 10 };
      fill(C.ink); doc.roundedRect(M, y, W - 2 * M, 20, 4, 4, 'F');
      font('bold', 7.2, C.white); doc.setCharSpace(0.9);
      text('BILL DATE', col.d, y + 13.5); text('BILL NO.', col.r, y + 13.5); text('BILL AMOUNT', col.a, y + 13.5, { align: 'right' }); text('PAID NOW', col.p, y + 13.5, { align: 'right' }); text('STILL DUE', col.l, y + 13.5, { align: 'right' });
      doc.setCharSpace(0); y += 20;
      r.bills.forEach((b, i) => {
        if (y + 22 > H - 120) { doc.addPage(); y = shopHead(doc, P, r, lg, 'PAYMENT RECEIPT', r.no, 'continued', false); }
        if (i % 2) { fill(C.zebra); doc.rect(M, y, W - 2 * M, 21, 'F'); }
        const ty = y + 14;
        font('bold', 8.8, C.ink); text(dmy(b.d), col.d, ty);
        font('normal', 8.8, C.ink); text(b.ref || '-', col.r, ty);
        font('normal', 8.8, C.mute); text(num(b.amt), col.a, ty, { align: 'right' });
        font('bold', 9, GREEN); text(num(b.paid), col.p, ty, { align: 'right' });
        font(b.left > 0.004 ? 'bold' : 'normal', 9, b.left > 0.004 ? C.ink : C.mute); text(b.left > 0.004 ? num(b.left) : 'Paid', col.l, ty, { align: 'right' });
        y += 21; stroke(C.line, 0.4); doc.line(M, y, W - M, y);
      });
      if (r.onAccount > 0.004) { font('normal', 8.5, C.mute); text('On account (not set against a bill): AED ' + num(r.onAccount), M + 10, y + 14); y += 18; }
      y += 12;
    }
    // balance before / after
    if (r.before != null) {
      if (y + 40 > H - 110) { doc.addPage(); y = shopHead(doc, P, r, lg, 'PAYMENT RECEIPT', r.no, 'continued', false); }
      const cw = (W - 2 * M - 16) / 3, cells = [['Balance before', r.before], ['This payment', -r.amount], ['Balance after', r.after]];
      cells.forEach((c, i) => {
        const cx = M + i * (cw + 8);
        fill(i === 2 ? [234, 246, 239] : C.light); doc.roundedRect(cx, y, cw, 40, 6, 6, 'F');
        font('normal', 7.6, C.mute); text(c[0], cx + 10, y + 15);
        font('bold', 11, i === 1 ? GREEN : C.ink); text((c[1] < 0 ? '- ' : '') + 'AED ' + num(Math.abs(c[1])), cx + 10, y + 31);
      });
      y += 52;
    }
    if (r.note) { font('normal', 8.8); const nn = wrap('Note: ' + r.note, W - 2 * M); font('normal', 8.8, C.ink); lines(nn, M, y + 4); y += nn.length * 11 + 8; }
    // the cheque (or slip) photo
    if (r.photo && r.photo.url) {
      const maxW = W - 2 * M, room = H - 160 - y - 18;
      let pw = maxW, ph = pw * r.photo.h / r.photo.w;
      if (ph > room) { if (room > 150) { ph = room; pw = ph * r.photo.w / r.photo.h; } else { doc.addPage(); y = shopHead(doc, P, r, lg, 'PAYMENT RECEIPT', r.no, 'continued', false); ph = Math.min(pw * r.photo.h / r.photo.w, H - 160 - y - 18); pw = ph * r.photo.w / r.photo.h; } }
      font('bold', 7.5, C.mute); doc.setCharSpace(1.2); text(r.method === 'cheque' ? 'CHEQUE' : 'PAYMENT SLIP', M, y + 6); doc.setCharSpace(0);
      stroke(C.line, 0.8); doc.roundedRect(M - 1, y + 11, pw + 2, ph + 2, 4, 4, 'S');
      doc.addImage(r.photo.url, 'JPEG', M, y + 12, pw, ph);
      y += ph + 24;
    }
    // small print and signature
    const say = [];
    if (r.method === 'cheque') say.push('Cheque payments are subject to realisation.');
    say.push('This receipt is for the amount shown above. Balances are from our books and are updated once the payment is posted.');
    if (y + 70 > H - 46) { doc.addPage(); y = shopHead(doc, P, r, lg, 'PAYMENT RECEIPT', r.no, 'continued', false); }
    font('normal', 8); const sl = wrap(say.join(' '), W - 2 * M); font('normal', 8, C.mute); lines(sl, M, y + 4, 10);
    y += sl.length * 10 + 40;
    if (y < H - 50) {
      stroke(C.ink, 0.7); doc.line(M, y, M + 190, y); doc.line(W - M - 190, y, W - M, y);
      font('bold', 8, C.ink); text('Customer signature', M, y + 13); text('Received by ' + (r.by || '') + ' for ' + r.shop.short, W - M - 190, y + 13);
    }
  }
  function pageFeet(doc, P, label) {
    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) {
      doc.setPage(p);
      P.stroke(C.line, 0.6); doc.line(M, H - 40, W - M, H - 40);
      P.font('normal', 7.5, C.mute);
      P.text(label, M, H - 27);
      P.text('Page ' + p + ' of ' + n, W - M, H - 27, { align: 'right' });
    }
  }
  // for the office's computer: one line, tiny and white (it does not show on paper), "BAMDATA1:" + base64 of UTF-8 JSON, on the last page
  function machineLine(doc, m) {
    if (!m) return;
    const b = btoa(unescape(encodeURIComponent(JSON.stringify(m))));
    doc.setPage(doc.getNumberOfPages()); doc.setFont('helvetica', 'normal'); doc.setFontSize(1); doc.setTextColor(255, 255, 255);
    doc.text('BAMDATA1:' + b, 20, doc.internal.pageSize.getHeight() - 6);
  }
  window.FT_RECEIPT_PDF = async function (r) {
    await loadLib();
    const J = window.jspdf && window.jspdf.jsPDF; if (!J) throw new Error('PDF maker missing');
    const doc = new J({ unit: 'pt', format: 'a4', compress: true }), P = pen(doc), lg = await logo(r.shop.logo);
    drawReceipt(doc, P, r, lg);
    pageFeet(doc, P, r.shop.name + '  ·  Payment receipt ' + r.no);
    machineLine(doc, r.machine);
    return btoa(doc.output());
  };
  window.FT_COLLECT_PDF = async function (x) {
    await loadLib();
    const J = window.jspdf && window.jspdf.jsPDF; if (!J) throw new Error('PDF maker missing');
    const doc = new J({ unit: 'pt', format: 'a4', compress: true }), P = pen(doc), lg = await logo(x.shop.logo);
    const { font, fill, stroke, text } = P;
    let y = shopHead(doc, P, x, lg, 'COLLECTION REPORT', x.title, x.sub, true);
    const tot = { cash: 0, cheque: 0, transfer: 0 }, cnt = { cash: 0, cheque: 0, transfer: 0 };
    x.list.forEach(r => { tot[r.method] += r.amount; cnt[r.method]++; });
    const all = x.list.reduce((s, r) => s + r.amount, 0);
    const cw = (W - 2 * M - 24) / 4, cells = [['Total collected', all, x.list.length], ['Cash', tot.cash, cnt.cash], ['Cheques', tot.cheque, cnt.cheque], ['Bank transfer', tot.transfer, cnt.transfer]];
    cells.forEach((c, i) => {
      const cx = M + i * (cw + 8);
      fill(i ? C.light : x.dark || C.navy); doc.roundedRect(cx, y, cw, 52, 6, 6, 'F');
      font('normal', 7.8, i ? C.mute : [210, 215, 222]); text(c[0] + '  (' + c[2] + ')', cx + 10, y + 16);
      font('bold', 12, i ? C.ink : C.white); text('AED ' + num(c[1]), cx + 10, y + 36);
    });
    y += 66;
    if (x.by) { font('normal', 9, C.mute); text('Collected by ' + x.by, M, y); y += 14; }
    const col = { t: M + 8, n: M + 50, c: M + 128, m: M + 318, a: W - M - 10 };
    fill(C.ink); doc.roundedRect(M, y, W - 2 * M, 20, 4, 4, 'F');
    font('bold', 7.2, C.white); doc.setCharSpace(0.9);
    text('TIME', col.t, y + 13.5); text('RECEIPT', col.n, y + 13.5); text('CUSTOMER', col.c, y + 13.5); text('PAID BY', col.m, y + 13.5); text('AMOUNT', col.a, y + 13.5, { align: 'right' });
    doc.setCharSpace(0); y += 20;
    x.list.forEach((r, i) => {
      if (y + 30 > H - 60) { doc.addPage(); y = shopHead(doc, P, x, lg, 'COLLECTION REPORT', x.title, 'continued', false); }
      if (i % 2) { fill(C.zebra); doc.rect(M, y, W - 2 * M, 28, 'F'); }
      font('normal', 8.4, C.mute); text((x.days ? dmy(r.at).slice(0, 6) + ' ' : '') + hm(r.at), col.t, y + 12);
      font('normal', 8.4, C.ink); text(r.no.split('-').slice(-2).join('-'), col.n, y + 12);
      font('bold', 8.6, C.ink); const cn = P.wrap(r.cust.name, col.m - col.c - 10); text(cn[0] + (cn.length > 1 ? '...' : ''), col.c, y + 12);
      font('normal', 7.8, C.mute); text(r.cust.reg || '', col.c, y + 22);
      font('bold', 8.6, C.ink); text(METHOD[r.method], col.m, y + 12);
      font('normal', 7.8, C.mute); text(r.method === 'cheque' ? ((r.cheque.no ? 'No. ' + r.cheque.no : 'photo') + (r.cheque.date ? ' · ' + dmy(r.cheque.date) : '')) : r.method === 'transfer' ? (r.ref || '') : (r.full ? 'full' : 'part'), col.m, y + 22);
      font('bold', 9.4, C.ink); text(num(r.amount), col.a, y + 15, { align: 'right' });
      y += 28; stroke(C.line, 0.4); doc.line(M, y, W - M, y);
    });
    font('normal', 8, C.mute); text('Each receipt follows on its own page, with the cheque photos.', M, y + 16);
    x.list.forEach(r => { doc.addPage(); drawReceipt(doc, P, r, lg); });
    pageFeet(doc, P, x.shop.name + '  ·  Collection report  ·  ' + x.title);
    return btoa(doc.output());
  };
})();
