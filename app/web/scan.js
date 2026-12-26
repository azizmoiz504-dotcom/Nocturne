/* =========================================================
   Sales catalogue app · a document scanner for cheques and transfer slips (works like a scanning app)
   FT_SCAN(photo dataURL) -> Promise<{ url: JPEG dataURL, w, h } | 'retake' | null>
   1. finds the paper's four corners by itself; the salesman can drag them (a magnifier shows the corner under the finger)
   2. straightens the paper flat (perspective correction)
   3. cleans it: "Clear" takes out shadows and makes the paper white, "Original" keeps the photo's colours, "Black & white" for faint print
   Everything runs on the phone; nothing is sent anywhere.
   ========================================================= */
(() => {
  'use strict';
  const T = (s) => (window.FT_T ? window.FT_T(s) : s);
  const MAXOUT = 2000;   // the cleaned picture's longest side, in pixels: sharp enough to read a cheque's small print

  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

  /* ---------- finding the paper ---------- */
  // the biggest light patch that is not the whole picture; its outermost points are the corners
  function findCorners(img) {
    const S = 320, k = S / Math.max(img.naturalWidth, img.naturalHeight);
    const w = Math.max(8, Math.round(img.naturalWidth * k)), h = Math.max(8, Math.round(img.naturalHeight * k));
    const c = canvasOf(w, h), g = c.getContext('2d');
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, n = w * h, L = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    const B = blur(L, w, h, 2);
    // Otsu: the brightness that best splits the picture in two
    const hist = new Array(256).fill(0); for (let i = 0; i < n; i++) hist[Math.min(255, B[i] | 0)]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, th = 128;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; const wF = n - wB; if (!wF) break;
      sB += i * hist[i]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; th = i; }
    }
    const tryMask = bright => {
      const seen = new Uint8Array(n), q = new Int32Array(n);
      let bestC = null;
      for (let s0 = 0; s0 < n; s0++) {
        if (seen[s0] || (B[s0] > th) !== bright) continue;
        let qh = 0, qt = 0; q[qt++] = s0; seen[s0] = 1;
        let cnt = 0, edge = 0, tl = [0, 0, 1e9], tr = [0, 0, -1e9], br = [0, 0, -1e9], bl = [0, 0, 1e9];
        while (qh < qt) {
          const p = q[qh++], x = p % w, y = (p / w) | 0; cnt++;
          if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge++;
          if (x + y < tl[2]) tl = [x, y, x + y]; if (x - y > tr[2]) tr = [x, y, x - y];
          if (x + y > br[2]) br = [x, y, x + y]; if (x - y < bl[2]) bl = [x, y, x - y];
          const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
          for (const m of nb) if (m >= 0 && !seen[m] && (B[m] > th) === bright) { seen[m] = 1; q[qt++] = m; }
        }
        if (!bestC || cnt > bestC.cnt) bestC = { cnt, edge, pts: [tl, tr, br, bl] };
      }
      return bestC;
    };
    const area = (p) => { let a = 0; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; a += p[i][0] * p[j][1] - p[j][0] * p[i][1]; } return Math.abs(a) / 2; };
    for (const bright of [true, false]) {
      const r = tryMask(bright);
      if (!r) continue;
      const qa = area(r.pts) / n;
      // a real piece of paper: a good part of the photo, not touching every edge, and close to a four-sided shape
      if (qa > 0.12 && qa < 0.97 && r.cnt / (area(r.pts) || 1) > 0.8 && r.edge < (w + h) * 1.2) {
        return r.pts.map(p => [Math.min(1, Math.max(0, (p[0] + 0.5) / w)), Math.min(1, Math.max(0, (p[1] + 0.5) / h))]);
      }
    }
    return null;
  }
  function blur(src, w, h, r) {   // box blur, twice
    let a = src, b = new Float32Array(w * h);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < h; y++) { let s = 0, cnt = 0; for (let x = -r; x < w + r; x++) { if (x + r < w) { s += a[y * w + x + r]; cnt++; } if (x - r - 1 >= 0) { s -= a[y * w + x - r - 1]; cnt--; } if (x >= 0 && x < w) b[y * w + x] = s / cnt; } }
      const c = new Float32Array(w * h);
      for (let x = 0; x < w; x++) { let s = 0, cnt = 0; for (let y = -r; y < h + r; y++) { if (y + r < h) { s += b[(y + r) * w + x]; cnt++; } if (y - r - 1 >= 0) { s -= b[(y - r - 1) * w + x]; cnt--; } if (y >= 0 && y < h) c[y * w + x] = s / cnt; } }
      a = c;
    }
    return a;
  }

  /* ---------- straightening ---------- */
  // the 3x3 matrix that takes the flat picture's (u, v) to the photo's (x, y)
  function homography(dst, srcPts) {
    const A = [], bb = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = dst[i], [x, y] = srcPts[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); bb.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); bb.push(y);
    }
    const n = 8;
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [bb[c], bb[p]] = [bb[p], bb[c]];
      const d = A[c][c] || 1e-12;
      for (let r = 0; r < n; r++) { if (r === c) continue; const f = A[r][c] / d; if (!f) continue; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; bb[r] -= f * bb[c]; }
    }
    const hh = bb.map((v, i) => v / A[i][i]);
    return [hh[0], hh[1], hh[2], hh[3], hh[4], hh[5], hh[6], hh[7], 1];
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function warp(img, quad) {   // quad: four corners in photo pixels, clockwise from top left
    const W0 = Math.max(dist(quad[0], quad[1]), dist(quad[3], quad[2])), H0 = Math.max(dist(quad[0], quad[3]), dist(quad[1], quad[2]));
    const k = Math.min(1, MAXOUT / Math.max(W0, H0)), W = Math.max(40, Math.round(W0 * k)), H = Math.max(40, Math.round(H0 * k));
    const sc = canvasOf(img.naturalWidth, img.naturalHeight), sg = sc.getContext('2d'); sg.drawImage(img, 0, 0);
    const S = sg.getImageData(0, 0, sc.width, sc.height).data, sw = sc.width, shh = sc.height;
    const M = homography([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], quad);
    const out = canvasOf(W, H), og = out.getContext('2d'), od = og.createImageData(W, H), D = od.data;
    for (let v = 0; v < H; v++) {
      for (let u = 0; u < W; u++) {
        const z = M[6] * u + M[7] * v + 1, x = (M[0] * u + M[1] * v + M[2]) / z, y = (M[3] * u + M[4] * v + M[5]) / z;
        const x0 = Math.min(sw - 2, Math.max(0, x | 0)), y0 = Math.min(shh - 2, Math.max(0, y | 0)), fx = Math.min(1, Math.max(0, x - x0)), fy = Math.min(1, Math.max(0, y - y0));
        const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, o = (v * W + u) * 4;
        for (let ch = 0; ch < 3; ch++) {
          const a = S[i00 + ch] + (S[i10 + ch] - S[i00 + ch]) * fx, b = S[i01 + ch] + (S[i11 + ch] - S[i01 + ch]) * fx;
          D[o + ch] = a + (b - a) * fy;
        }
        D[o + 3] = 255;
      }
    }
    og.putImageData(od, 0, 0);
    return out;
  }

  /* ---------- cleaning ---------- */
  function filtered(src, mode) {
    const W = src.width, H = src.height, out = canvasOf(W, H), g = out.getContext('2d');
    g.drawImage(src, 0, 0);
    if (mode === 'orig') return out;
    const id = g.getImageData(0, 0, W, H), d = id.data, n = W * H, L = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    // the paper's own light at each spot (a wide blur), worked out small and fast
    const s = Math.max(1, Math.round(Math.max(W, H) / 400)), w2 = Math.ceil(W / s), h2 = Math.ceil(H / s), Ls = new Float32Array(w2 * h2);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) Ls[y * w2 + x] = L[Math.min(H - 1, y * s) * W + Math.min(W - 1, x * s)];
    const bg = blur(maxFilter(Ls, w2, h2, 4), w2, h2, Math.max(4, Math.round(Math.max(w2, h2) / 22)));
    const bgAt = (x, y) => bg[Math.min(h2 - 1, (y / s) | 0) * w2 + Math.min(w2 - 1, (x / s) | 0)];
    if (mode === 'bw') {
      const loc = blur(Ls, w2, h2, Math.max(3, Math.round(Math.max(w2, h2) / 60)));
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, m = loc[Math.min(h2 - 1, (y / s) | 0) * w2 + Math.min(w2 - 1, (x / s) | 0)];
        const v = L[i] < Math.min(m * 0.86, bgAt(x, y) * 0.8) ? 20 : 255;
        d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
      }
    } else {   // clear: paper white, ink dark, colours kept
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, b = Math.max(40, bgAt(x, y)), f = 248 / b;
        for (let ch = 0; ch < 3; ch++) {
          let v = d[i * 4 + ch] * f;
          v = v > 255 ? 255 : v;
          v = 255 - (255 - v) * 1.35;   // more contrast for the ink
          d[i * 4 + ch] = v < 0 ? 0 : v > 255 ? 255 : v;
        }
      }
    }
    g.putImageData(id, 0, 0);
    return out;
  }
  function maxFilter(a, w, h, r) {   // the lightest nearby value: takes thin dark writing out of the paper's light
    const b = new Float32Array(w * h), c = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) m = Math.max(m, a[y * w + k]); b[y * w + x] = m; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) m = Math.max(m, b[k * w + x]); c[y * w + x] = m; }
    return c;
  }
  function turned(c, q) {   // a canvas turned q quarter turns to the right
    q = ((q % 4) + 4) % 4; if (!q) return c;
    const o = q % 2 ? canvasOf(c.height, c.width) : canvasOf(c.width, c.height), g = o.getContext('2d');
    g.translate(o.width / 2, o.height / 2); g.rotate(q * Math.PI / 2); g.drawImage(c, -c.width / 2, -c.height / 2);
    return o;
  }
  function rotated(img) {   // a quarter turn to the right
    const c = canvasOf(img.naturalHeight || img.height, img.naturalWidth || img.width), g = c.getContext('2d');
    g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(img, 0, 0);
    return loadImg(c.toDataURL('image/jpeg', 0.92));
  }

  /* ---------- the screen ---------- */
  const css = `
.scan{position:fixed;top:0;right:0;bottom:0;left:0;z-index:120;display:flex;flex-direction:column;background:#0b0c0f;color:#fff;font-family:inherit;-webkit-user-select:none;user-select:none}
.scan__top{display:flex;align-items:center;justify-content:space-between;padding:calc(10px + env(safe-area-inset-top,0px)) 14px 10px}
.scan__top b{font-size:16px;font-weight:600}
.scan__x{height:40px;padding:0 12px;border-radius:12px;color:#fff;background:rgba(255,255,255,.1);font-size:14px;font-weight:600}
.scan__turn{width:48px;padding:0;display:flex;align-items:center;justify-content:center}.scan__turn svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.scan__tip{margin:0 14px 8px;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.1);color:#fff;font-size:13.5px;text-align:center}
.scan__hint{margin:0 16px 8px;text-align:center;font-size:13px;color:#b8bcc6}
.scan__stage{position:relative;flex:1;min-height:0;margin:0 12px;touch-action:none}
.scan__stage canvas{position:absolute;display:block}
.scan__stage svg{position:absolute;overflow:visible}
.scan__h{position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;touch-action:none}
.scan__h::after{content:"";position:absolute;left:13px;top:13px;width:20px;height:20px;border-radius:50%;background:#fff;border:3px solid var(--sc,#1fa855);box-shadow:0 2px 8px rgba(0,0,0,.5)}
.scan__loupe{position:absolute;width:110px;height:110px;border-radius:50%;border:3px solid #fff;box-shadow:0 6px 20px rgba(0,0,0,.6);overflow:hidden;pointer-events:none;display:none}
.scan__loupe canvas{position:static}
.scan__bar{display:flex;align-items:center;padding:12px 12px calc(14px + env(safe-area-inset-bottom,0px))}
.scan__tool{display:flex;flex-direction:column;align-items:center;justify-content:center;flex:1;min-width:0;height:58px;margin:0 3px;border-radius:14px;color:#fff;background:rgba(255,255,255,.08);font-size:11.5px;font-weight:600;line-height:1.15;text-align:center}
.scan__tool svg{width:22px;height:22px;margin-bottom:4px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.scan__tool.is-on{background:#fff;color:#111}
.scan__go{flex:1.4;background:var(--sc,#1fa855)}
.scan__busy{position:absolute;left:50%;top:50%;margin:-22px 0 0 -22px;width:44px;height:44px;border-radius:50%;border:4px solid rgba(255,255,255,.25);border-top-color:#fff;animation:scanspin .8s linear infinite}
@keyframes scanspin{to{transform:rotate(360deg)}}`;
  const ICON = {
    rot: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
    auto: '<svg viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M9 12l2 2 4-4"/></svg>',
    full: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    ok: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>'
  };
  let styled = false, closer = null;
  window.FT_SCAN_BACK = () => { if (closer) { closer(); return true; } return false; };

  // opts.wide: the result always lies wide (a cheque); the Turn button then turns it upside down, so it stays wide
  window.FT_SCAN = function (dataUrl, accent, opts) {
    opts = opts || {};
    if (!styled) { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); styled = true; }
    return new Promise(async resolve => {
      const el = document.createElement('div'); el.className = 'scan'; if (accent) el.style.setProperty('--sc', accent);
      document.body.appendChild(el);
      let img; try { img = await loadImg(dataUrl); } catch (e) { el.remove(); return resolve(null); }
      let quad = null, step = 'crop', flat = null, mode = 'clear', done = false;
      const finish = v => { if (done) return; done = true; closer = null; el.remove(); resolve(v); };
      closer = () => { if (step === 'look') cropStep(); else finish(null); };
      const fit = () => {   // where the photo sits on the screen
        const st = el.querySelector('.scan__stage'), r = st.getBoundingClientRect();
        const iw = img.naturalWidth, ih = img.naturalHeight, k = Math.min(r.width / iw, r.height / ih);
        return { k, x: (r.width - iw * k) / 2, y: (r.height - ih * k) / 2, w: iw * k, h: ih * k };
      };
      const auto = () => { const c = findCorners(img); return (c || [[.06, .08], [.94, .08], [.94, .92], [.06, .92]]).map(p => [p[0] * img.naturalWidth, p[1] * img.naturalHeight]); };
      const fullQuad = () => [[0, 0], [img.naturalWidth, 0], [img.naturalWidth, img.naturalHeight], [0, img.naturalHeight]];

      function cropStep() {
        step = 'crop';
        el.innerHTML = '<div class="scan__top"><button class="scan__x" data-s="x">' + T('Cancel') + '</button><b>' + T('Adjust the corners') + '</b><button class="scan__x" data-s="retake">' + ICON.cam.replace('<svg', '<svg width="18" height="18" style="vertical-align:-4px;fill:none;stroke:#fff;stroke-width:1.8"') + '</button></div>' +
          '<p class="scan__hint">' + T('Drag the green dots to the corners of the cheque') + '</p>' +
          '<div class="scan__stage"><canvas></canvas><svg><polygon fill="rgba(31,168,85,.16)" stroke="var(--sc,#1fa855)" stroke-width="2.5" stroke-linejoin="round"/></svg>' +
          [0, 1, 2, 3].map(i => '<div class="scan__h" data-h="' + i + '"></div>').join('') + '<div class="scan__loupe"><canvas width="220" height="220" style="width:110px;height:110px"></canvas></div></div>' +
          '<div class="scan__bar"><button class="scan__tool" data-s="rot">' + ICON.rot + T('Turn') + '</button><button class="scan__tool" data-s="auto">' + ICON.auto + T('Find edges') + '</button>' +
          '<button class="scan__tool" data-s="full">' + ICON.full + T('Whole photo') + '</button><button class="scan__tool scan__go" data-s="next">' + ICON.next + T('Next') + '</button></div>';
        if (!quad) quad = auto();
        requestAnimationFrame(paintCrop);
      }
      function paintCrop() {
        const st = el.querySelector('.scan__stage'); if (!st) return;
        const f = fit(), cv = st.querySelector('canvas'), dpr = window.devicePixelRatio || 1;
        cv.style.left = f.x + 'px'; cv.style.top = f.y + 'px'; cv.style.width = f.w + 'px'; cv.style.height = f.h + 'px';
        if (cv.width !== Math.round(f.w * dpr)) { cv.width = Math.round(f.w * dpr); cv.height = Math.round(f.h * dpr); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); }
        const sv = st.querySelector('svg'); sv.style.left = '0'; sv.style.top = '0'; sv.setAttribute('width', st.clientWidth); sv.setAttribute('height', st.clientHeight);
        const P = quad.map(p => [f.x + p[0] * f.k, f.y + p[1] * f.k]);
        sv.querySelector('polygon').setAttribute('points', P.map(p => p.join(',')).join(' '));
        st.querySelectorAll('[data-h]').forEach(hd => { const p = P[+hd.dataset.h]; hd.style.left = p[0] + 'px'; hd.style.top = p[1] + 'px'; });
      }
      function loupe(i, show) {
        const st = el.querySelector('.scan__stage'), lp = st.querySelector('.scan__loupe');
        if (!show) { lp.style.display = 'none'; return; }
        const f = fit(), p = quad[i], cx = f.x + p[0] * f.k, cy = f.y + p[1] * f.k;
        lp.style.display = 'block'; lp.style.left = (cx - 55) + 'px'; lp.style.top = (cy - 150 < 0 ? cy + 40 : cy - 150) + 'px';
        const g = lp.querySelector('canvas').getContext('2d'), sz = 55 / (f.k * 2.5);   // 2.5 times bigger than on the screen
        g.fillStyle = '#000'; g.fillRect(0, 0, 220, 220);
        g.drawImage(img, p[0] - sz, p[1] - sz, sz * 2, sz * 2, 0, 0, 220, 220);
        g.strokeStyle = '#1fa855'; g.lineWidth = 3; g.beginPath(); g.moveTo(110, 90); g.lineTo(110, 130); g.moveTo(90, 110); g.lineTo(130, 110); g.stroke();
      }
      async function lookStep() {
        step = 'look';
        el.innerHTML = '<div class="scan__top"><button class="scan__x" data-s="back">' + T('Back') + '</button><b>' + T('Check it is clear') + '</b><button class="scan__x scan__turn" data-s="turn" aria-label="' + T('Turn') + '">' + ICON.rot + '</button></div>' +
          (opts.wide ? '<p class="scan__tip">' + T('Turn it until the writing is the right way up') + '</p>' : '') +
          '<div class="scan__stage"><div class="scan__busy"></div></div>' +
          '<div class="scan__bar"><button class="scan__tool' + (mode === 'clear' ? ' is-on' : '') + '" data-m="clear">' + ICON.auto + T('Clear') + '</button><button class="scan__tool' + (mode === 'orig' ? ' is-on' : '') + '" data-m="orig">' + ICON.full + T('Original') + '</button>' +
          '<button class="scan__tool' + (mode === 'bw' ? ' is-on' : '') + '" data-m="bw">' + ICON.full.replace('<rect', '<rect fill="currentColor"') + T('Black & white') + '</button><button class="scan__tool scan__go" data-s="use">' + ICON.ok + T('Use it') + '</button></div>';
        await new Promise(r => setTimeout(r, 30));
        if (!flat) { flat = warp(img, quad); if (opts.wide && flat.height > flat.width) flat = turned(flat, 1); }
        showLook();
      }
      let shown = null;
      function showLook() {
        const st = el.querySelector('.scan__stage'); if (!st) return;
        shown = filtered(flat, mode);
        const r = st.getBoundingClientRect(), k = Math.min(r.width / shown.width, r.height / shown.height);
        shown.style.width = shown.width * k + 'px'; shown.style.height = shown.height * k + 'px';
        shown.style.left = (r.width - shown.width * k) / 2 + 'px'; shown.style.top = (r.height - shown.height * k) / 2 + 'px';
        shown.style.borderRadius = '6px'; shown.style.boxShadow = '0 8px 30px rgba(0,0,0,.6)';
        st.innerHTML = ''; st.appendChild(shown);
      }

      let drag = -1;
      el.addEventListener('pointerdown', e => {
        const hd = e.target.closest('[data-h]'); if (!hd) return;
        drag = +hd.dataset.h; hd.setPointerCapture && hd.setPointerCapture(e.pointerId); loupe(drag, true); e.preventDefault();
      });
      el.addEventListener('pointermove', e => {
        if (drag < 0) return;
        const st = el.querySelector('.scan__stage'), r = st.getBoundingClientRect(), f = fit();
        quad[drag] = [Math.min(img.naturalWidth, Math.max(0, (e.clientX - r.left - f.x) / f.k)), Math.min(img.naturalHeight, Math.max(0, (e.clientY - r.top - f.y) / f.k))];
        flat = null; paintCrop(); loupe(drag, true);
      });
      const up = () => { if (drag >= 0) { loupe(drag, false); drag = -1; } };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      el.addEventListener('click', async e => {
        const m = e.target.closest('[data-m]');
        if (m) { mode = m.dataset.m; el.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('is-on', x === m)); showLook(); return; }
        const b = e.target.closest('[data-s]'); if (!b) return;
        const s = b.dataset.s;
        if (s === 'x') finish(null);
        else if (s === 'retake') finish('retake');
        else if (s === 'back') cropStep();
        else if (s === 'auto') { quad = auto(); flat = null; paintCrop(); }
        else if (s === 'full') { quad = fullQuad(); flat = null; paintCrop(); }
        else if (s === 'rot') { img = await rotated(img); quad = auto(); flat = null; const cv = el.querySelector('.scan__stage canvas'); if (cv) cv.width = 1; paintCrop(); }
        else if (s === 'next') lookStep();
        else if (s === 'turn' && flat) { flat = turned(flat, opts.wide ? 2 : 1); showLook(); }
        else if (s === 'use' && shown) finish({ url: shown.toDataURL('image/jpeg', mode === 'bw' ? 0.8 : 0.85), w: shown.width, h: shown.height });
      });
      window.addEventListener('resize', () => { if (step === 'crop') { const cv = el.querySelector('.scan__stage canvas'); if (cv) cv.width = 1; paintCrop(); } else if (flat) showLook(); });
      cropStep();
    });
  };
  // for tests: the pieces on their own
  window.FT_SCAN_PARTS = { findCorners, warp, filtered, loadImg, turned };
})();
