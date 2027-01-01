/* =========================================================
   Sales catalogue app: Fakhri Tools, Bait Al Maqdis, Mabrook and Modern Electric in one.
   The salesman picks his branch once (Settings can change it). The look, logo, products,
   cart, orders and order form all follow the branch; each branch sees only its own products
   and keeps its own cart and orders.
   Bait Al Maqdis: bam/data.js, Modern Electric: me/data.js (with prices, packed in the app).
   Fakhri Tools and Mabrook: the website's own js/data.js (no prices, refreshed from the website).
   One page; every screen is a "view" stacked inside its tab, like a native app.
   ========================================================= */
/* Older phones (built-in browser before 2020) ignore "gap" between items in a row.
   There, the same space is added as margins instead. Newer phones skip this. */
(() => {
  const t = document.createElement('div');
  t.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
  t.appendChild(document.createElement('div')); t.appendChild(document.createElement('div'));
  document.documentElement.appendChild(t); const ok = t.scrollHeight === 1; t.remove();
  if (ok) return;
  const px = v => parseFloat(v) || 0;
  let queued = false;
  const fix = () => {
    queued = false;
    const all = document.body.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      const el = all[i]; if (el.__gapDone) continue;
      const cs = getComputedStyle(el); el.__gapDone = true;
      if (cs.display !== 'flex' && cs.display !== 'inline-flex') continue;
      const cg = px(cs.columnGap), rg = px(cs.rowGap); if (!cg && !rg) continue;
      const col = cs.flexDirection.indexOf('column') === 0, wrap = cs.flexWrap !== 'nowrap', rtl = cs.direction === 'rtl';
      el.__gapFix = () => {
        const kids = [].filter.call(el.children, k => getComputedStyle(k).position !== 'absolute' && getComputedStyle(k).display !== 'none');
        kids.forEach((k, j) => {
          const last = j === kids.length - 1;
          if (col) { if (!last && rg) k.style.marginBottom = rg + 'px'; }
          else { if ((!last || wrap) && cg) k.style[rtl ? 'marginLeft' : 'marginRight'] = cg + 'px'; if (wrap && rg) k.style.marginBottom = rg + 'px'; }
        });
        if (!col && wrap && rg) el.style.marginBottom = (px(cs.marginBottom) - rg) + 'px';
      };
      el.__gapFix();
    }
  };
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(fix); } };
  const go = () => { new MutationObserver(ms => { ms.forEach(m => { if (m.target.__gapFix) m.target.__gapFix(); }); later(); }).observe(document.body, { childList: true, subtree: true }); later(); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();

(() => {
  'use strict';
  const N = window.FTNative || null;                 // the phone (null when opened in a browser)
  const WEB = window.FT_WEB || null;                 // web builds: where photos live, and a branch fixed by the build
  const CFG = window.FT_CONFIG || {};
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  // Arabic keyboards type ٠-٩ (or ۰-۹): read them as 0-9
  const digits = s => String(s == null ? '' : s).replace(/[\u0660-\u0669]/g, c => c.charCodeAt(0) - 0x660).replace(/[\u06F0-\u06F9]/g, c => c.charCodeAt(0) - 0x6F0);
  const qtyIn = v => { const d = digits(v).replace(/[\s,'\u066C]/g, '').match(/\d+/); return d ? +d[0] : null; };
  const h = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  };
  const buzz = () => { try { N && N.vibrate && N.vibrate(); } catch (e) {} };
  const nfmt = n => Number(n).toLocaleString('en-US');
  const money = v => 'AED ' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const round2 = v => Math.round(v * 100) / 100;

  /* ================= light (the default) or dark, picked in Settings ================= */
  let theme = store.get('app-theme', 'light') === 'dark' ? 'dark' : 'light';
  const fkLogo = () => theme === 'dark' ? 'img/logo-lockup-dark.png' : 'img/logo-lockup.png';   // its grey line made light
  function paintTheme() {
    root.setAttribute('data-theme', theme);
    const m = $('meta[name=theme-color]'); if (m) m.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim() || '#ffffff');
    try { if (N && N.setTheme) N.setTheme(theme); } catch (e) {}   // the phone's top and bottom bars
  }
  function setTheme(th) {
    theme = th === 'dark' ? 'dark' : 'light';
    store.set('app-theme', theme);
    paintTheme();
    $$('img.hero__logo--fk').forEach(i => { i.src = fkLogo(); });
  }
  paintTheme();

  /* ================= branch ================= */
  const LOCK = WEB && WEB.brand ? WEB.brand : (window.FT_SHOP || '');   // the iPhone web app is Fakhri Tools only; the Mabrook app is Mabrook only
  // Each shop sees only its own products. Two kinds of list:
  //   'fk'    the Fakhri Tools website's list (sizes, specs and material picked on the product, no prices): Fakhri Tools and Mabrook
  //   'rows'  a packed list where every product has lines [part no., size, price]: Bait Al Maqdis (bam/) and Modern Electric (me/)
  // order: pre + date (ymd or dmy) + a number of `pad` digits, e.g. BAM-20261028-001, AQ-281026-01
  const BRANDS = {
    fakhri: {
      id: 'fakhri', kind: 'fk', name: 'Fakhri Tools', full: 'Fakhri Tools & Workshop Materials Trading LLC', where: 'Al Quoz, Dubai',
      logo: 'img/logo-lockup.png', pdfLogo: 'img/logo-lockup.png', pdfAccent: [185, 26, 32], pdfDark: [17, 24, 39],
      address: 'Warehouse 8, 8th Street, Al Quoz Industrial Area 3, Dubai', city: 'Al Quoz, Dubai',
      phone: CFG.phoneDisplay || '+971 4 285 0135', email: CFG.email || 'dxbsales@ftools.com',
      wa: CFG.whatsappDigits || '971522767034', waShow: CFG.whatsappDisplay || '+971 52 276 7034',
      wm: 'img/logo-stacked.png', pickup: 'Al Quoz shop', deliveryNote: true, order: { pre: 'AQ-', date: 'dmy', pad: 2 },
      prices: false, keys: { list: 'ft-list', orders: 'ft-orders', cust: 'ft-cust', saved: 'ft-saved', searches: 'ft-searches', seq: 'ft-seq' }
    },
    bam: {
      id: 'bam', kind: 'rows', dir: 'bam', data: 'BAM_DATA', ar: 'BAM_AR', cid: 'b-', clients: 'BAM_CLIENTS',
      name: 'Bait Al Maqdis', full: 'Bait Al Maqdis Building Materials Trading LLC', where: 'Jurf, Ajman',
      logo: 'bam/logo.png', pdfLogo: 'bam/logo-navy.png', pdfAccent: [245, 130, 31], pdfDark: [20, 20, 22],
      address: 'Exhibition Showroom No.06, Jurf Industrial Zone 1, Emirate-Ajman', city: 'Jurf, Ajman',
      phone: '+971 6 529 4533', email: 'baitalmaqdisuae@gmail.com', wa: '', waShow: '', order: { pre: 'BAM-', date: 'ymd', pad: 3 },
      first: ['sgs', 'kapusi'], pdfs: 'BAM_PDFS', tag: 'TOOLS & MORE', head: '#ffffff', sec: 'Bait Al Maqdis',
      prices: true, vat: 5, keys: { list: 'bam-list', orders: 'bam-orders', cust: 'bam-cust', saved: 'bam-saved', searches: 'bam-searches', seq: 'bam-seq' }
    },
    mabrook: {
      id: 'mabrook', kind: 'fk', name: 'Mabrook', full: 'Mabrook Hardware Trading LLC', where: 'Ajman',
      logo: 'shops/mabrook-logo.png', pdfLogo: 'shops/mabrook-pdf.jpg', pdfAccent: [132, 0, 0], pdfDark: [93, 93, 93],
      address: 'Ajman, UAE', city: 'Ajman', phone: '', email: '', wa: '', waShow: '',
      pickup: 'shop', order: { pre: 'MB-', date: 'dmy', pad: 2 }, sec: 'Oil Field Items',
      prices: false, keys: { list: 'mb-list', orders: 'mb-orders', cust: 'mb-cust', saved: 'mb-saved', searches: 'mb-searches', seq: 'mb-seq' }
    },
    me: {
      id: 'me', kind: 'rows', dir: 'me', data: 'ME_DATA', ar: 'ME_AR', cid: 'm-', codeLabel: 'Tally item',
      name: 'Modern Electric', full: 'Modern Electric House Trading L.L.C.', where: 'Jurf, Ajman',
      logo: 'shops/me-logo.png', pdfLogo: 'shops/me-pdf.jpg', pdfAccent: [10, 63, 166], pdfDark: [243, 144, 25],
      address: 'Jurf Industrial Area, Zone 2, Ajman, UAE', city: 'Jurf, Ajman',
      phone: '+971 6 747 0540', mobile: '+971 55 882 6217', email: 'vduelec@gmail.com', wa: '', waShow: '', order: { pre: 'ME-', date: 'ymd', pad: 3 }, head: '#ffffff', sec: 'Electrical Items',
      prices: true, keys: { list: 'me-list', orders: 'me-orders', cust: 'me-cust', saved: 'me-saved', searches: 'me-searches', seq: 'me-seq' }
    }
  };
  Object.keys(BRANDS).forEach(id => { const b = BRANDS[id]; if (b.kind === 'rows' ? !window[b.data] : !window.FT_CATS) delete BRANDS[id]; });   // a build without that list
  if (LOCK) Object.keys(BRANDS).forEach(id => { if (id !== LOCK) delete BRANDS[id]; });
  // the main app (2.27): Bait Al Maqdis with three sections (its own range, Electrical Items, Oil Field Items),
  // a PIN for everyone and the shared stock. Fakhri Tools is no longer in it (the iPhone web app keeps it).
  const APP = !LOCK && !WEB && !!window.FT_STOCK;
  const SECS = ['bam', 'me', 'mabrook'];
  if (APP) {
    delete BRANDS.fakhri; SECS.slice().forEach(id => { if (!BRANDS[id]) SECS.splice(SECS.indexOf(id), 1); });
    // 2.28 (owner): the whole app is Bait Al Maqdis. Electrical Items and Oil Field Items keep their products and their own
    // cart, orders and order numbers, but no other company's name, logo, colours, icon, order form or contact details.
    const B = BRANDS.bam;
    if (B) {
      B.sec = 'Building Materials';
      ['me', 'mabrook'].forEach(id => {
        const b = BRANDS[id]; if (!b) return;
        ['name', 'full', 'where', 'logo', 'pdfLogo', 'pdfAccent', 'pdfDark', 'address', 'city', 'phone', 'email', 'wa', 'waShow', 'tag', 'head'].forEach(k => { b[k] = B[k]; });
        delete b.mobile; delete b.pickup;
        b.order = { pre: id === 'me' ? 'BAM-E-' : 'BAM-O-', date: 'ymd', pad: 3 };
      });
    }
  }
  // the main app keeps the section on the page (the phone's icon stays Bait Al Maqdis for all three)
  let brandId = LOCK || (APP ? store.get('app-brand', '') : '') || (N && N.brand ? N.brand() : '') || store.get('app-brand', '');
  if (APP && !BRANDS[brandId]) { brandId = BRANDS.bam ? 'bam' : SECS[0]; store.set('app-brand', brandId); }   // a phone that was on Fakhri Tools: its saved orders stay on the phone
  if (APP && BRANDS.bam) try { if (N && N.brand && N.setBrand && N.brand() !== 'bam') N.setBrand('bam'); } catch (e) {}   // a phone left on the old Mabrook or Modern Electric icon
  if (!BRANDS[brandId]) brandId = Object.keys(BRANDS).length === 1 ? Object.keys(BRANDS)[0] : '';
  // an update from the Fakhri Tools-only app (v1.5 and earlier) with its cart or orders on the phone: that salesman is Fakhri Tools
  if (!brandId && BRANDS.fakhri && ['list', 'orders', 'cust'].some(k => store.get(BRANDS.fakhri.keys[k], null) != null)) {
    brandId = 'fakhri'; store.set('app-brand', brandId);
    try { if (N && N.setBrand) N.setBrand(brandId); } catch (e) {}
  }
  const BR = BRANDS[brandId] || BRANDS.fakhri || BRANDS[Object.keys(BRANDS)[0]];
  const BAM = brandId === 'bam';
  const ROWS = BR.kind === 'rows';   // a priced list with part numbers (Bait Al Maqdis, Modern Electric)
  root.setAttribute('data-brand', APP && BRANDS.bam ? 'bam' : brandId && BRANDS[brandId] ? brandId : 'none');   // the main app: Bait Al Maqdis colours in every section
  root.setAttribute('data-sec', brandId || 'none');
  document.title = (BR.sec || BR.name) + ' Catalogue';
  const secName = b => APP && b.sec ? b.sec : b.name;   // what the screens call a shop: in the main app, its section

  /* ================= language: English, or Arabic for the screens ================= */
  // English or Arabic for every screen; in the main app also Hindi or Urdu for the PIN, stock and warehouse screens (the rest stays English)
  const LANG = (x => (x === 'ar' || (APP && (x === 'hi' || x === 'ur'))) ? x : 'en')(store.get('app-lang', 'en'));
  let lang = LANG === 'ar' ? 'ar' : 'en';
  root.lang = LANG; root.dir = LANG === 'ar' || LANG === 'ur' ? 'rtl' : 'ltr';
  const AR = {
    "Added: {n} × {q}": "تمت الإضافة: {n} × {q}", "Adding {n}": "إضافة {n}", "Already on the first screen": "أنت في الشاشة الأولى", "At the end": "في النهاية", "At the top": "في الأعلى", "Choose the customer": "اختر العميل", "Closed": "تم الإغلاق", "Closed the order": "تم إغلاق الطلب", "Customer: {n}": "العميل: {n}", "Didn’t catch a product. Say it again, or say “open” and a range": "لم أفهم المنتج. قله مرة ثانية، أو قل «افتح» واسم الفئة", "It is open": "إنه مفتوح", "Later": "لاحقاً", "Less": "أقل", "Mic off": "المايك متوقف", "Mic off. Tap the mic to talk": "المايك متوقف. اضغط على المايك للتحدث", "More": "المزيد", "No size like that here": "لا يوجد مقاس مثل هذا هنا", "Not in the list. Tap “Use” to keep this name": "غير موجود في القائمة. اضغط «استخدم» لحفظ هذا الاسم", "Nothing to choose on this screen": "لا يوجد شيء للاختيار في هذه الشاشة", "Nothing yet. Say a product, or open a range and tap Add.": "لا شيء بعد. قل اسم منتج، أو افتح فئة واضغط إضافة.", "OK. Say the customer any time": "حسناً. قل اسم العميل في أي وقت", "Opened {n}": "تم فتح {n}", "Order": "الطلب", "Quantity": "الكمية", "Say a number to open one": "قل رقماً لفتح واحد", "Say first, second… or the price": "قل الأول، الثاني… أو السعر", "Say the name, choose or type": "قل الاسم أو اختره أو اكتبه", "Say which one: a number or the name": "قل أي واحد: رقم أو اسم", "Scrolled down": "تم النزول", "Scrolled up": "تم الصعود", "Searching “{q}”": "البحث عن «{q}»", "Stop voice ordering": "إيقاف الطلب بالصوت", "The order is empty": "الطلب فارغ", "The order so far": "الطلب حتى الآن", "There are only {n} on screen": "يوجد {n} فقط على الشاشة", "This one has only one size": "هذا المنتج له مقاس واحد فقط", "Type a quantity and tap Add, or say “10 pieces”": "اكتب الكمية واضغط إضافة، أو قل «10 قطع»", "Type a quantity and tap Add, or say “second one, 10 pieces” or the price": "اكتب الكمية واضغط إضافة، أو قل «الثاني، 10 قطع» أو السعر", "Which one? Say the number or tap the name": "أي واحد؟ قل الرقم أو اضغط على الاسم", "Who is the order for?": "لمن هذا الطلب؟", "{n} found. Say a number to open one": "تم العثور على {n}. قل رقماً لفتح واحد", "{n} on the order form. Check it, then send it.": "{n} في نموذج الطلب. راجعه ثم أرسله.", "{n} pieces": "{n} قطعة", "{n} sizes fit. Say first, second… or the price": "{n} مقاسات مناسبة. قل الأول، الثاني… أو السعر", "{q} of which size? Say first, second… or the price": "{q} من أي مقاس؟ قل الأول، الثاني… أو السعر", "{q} × {n}: choose the size on the page": "{q} × {n}: اختر المقاس في الصفحة", "{q} × {n}: which size?": "{q} × {n}: أي مقاس؟",
    'Cart only':'السلة فقط','Say the customer and the products, or tap a product below.':'قل اسم العميل والمنتجات، أو اضغط على منتج بالأسفل.','Say it, choose or type':'قله أو اختره أو اكتبه','Change':'تغيير','Choose from list':'اختر من القائمة','Customer name':'اسم العميل','Tap or say a product':'اضغط أو قل اسم المنتج','Tap here to close':'اضغط هنا للإغلاق','Tap the card to close':'اضغط على البطاقة للإغلاق','Qty':'الكمية','{n} on the order':'{n} في الطلب','Added':'تمت الإضافة','from':'من','Stop listening':'إيقاف الاستماع','Start listening':'بدء الاستماع','Listening…':'أسمعك…','Getting ready…':'جارٍ التجهيز…','Mic off · tap to talk':'المايك متوقف · اضغط للتحدث','No internet. Trying again…':'لا يوجد إنترنت. نحاول مرة ثانية…','Choose the customer first':'اختر العميل أولاً','Choose which “{n}”, or close it':'اختر أي “{n}” أو أغلقه','{n} sizes cost {a}. Say which one.':'{n} مقاسات بسعر {a}. قل أي واحد.','No size costs {a} here':'لا يوجد مقاس بسعر {a} هنا','There are only {n}':'يوجد {n} فقط','Say which size: first, second… or the price':'قل أي مقاس: الأول، الثاني… أو السعر','{n} products cost {a}. Say which one.':'{n} منتجات بسعر {a}. قل أي واحد.','Nothing here costs {a}':'لا شيء هنا بسعر {a}',
    'Add these items to the current cart and change its customer?':'إضافة المنتجات إلى السلة الحالية وتغيير العميل؟', 'Tap to speak':'اضغط للتحدث', 'Order form':'نموذج طلب','Customer or product':'العميل أو المنتج','Type':'كتابة','Already in cart':'في السلة مسبقاً','Choose a product':'اختر منتجاً','Castor wheels':'عجلات','No match. Try a different size or colour.':'لا توجد نتيجة. جرّب مقاساً أو لوناً آخر.', 'Finish choosing each item first':'اختر كل منتج أولاً','Say a customer or tap to choose':'قل اسم العميل أو اضغط لاختياره','Change customer':'تغيير العميل','Choose another':'اختر غيره','Search products':'ابحث عن المنتجات','Listening':'جارٍ الاستماع',
    "Order by voice": "اطلب بالصوت", "Change size": "غيّر المقاس", "Search by voice": "ابحث بالصوت", "Speak": "تكلّم", "Try again": "حاول مرة ثانية", "Is it one of these?": "هل هو واحد من هذه؟", "Or": "أو", "Fix what was heard": "صحّح ما سُمع", "Type the order": "اكتب الطلب", "Speak instead": "تكلّم بدل الكتابة", "Done": "تم", "Edit": "تعديل", "Start over": "ابدأ من جديد", "Say the customer and the products": "قل اسم العميل والمنتجات", "Got it, one moment…": "تمام، لحظة…", "Didn't catch that. Tap the mic and speak again, a little closer.": "ما سمعنا جيداً. اضغط المايك وتكلّم مرة ثانية وقرّب الهاتف.", "Voice typing needs the internet. Check the connection and try again.": "الكتابة بالصوت تحتاج إنترنت. تأكد من الاتصال وحاول مرة ثانية.", "The microphone is busy. Close any call or recording and try again.": "المايك مشغول. أغلق أي مكالمة أو تسجيل وحاول مرة ثانية.", "This phone has no voice typing. Turn on Google voice typing, or type the order instead.": "هذا الهاتف ما فيه كتابة بالصوت. شغّل الكتابة الصوتية من Google أو اكتب الطلب.", "Voice typing didn't start. Try again, or type the order instead.": "الكتابة بالصوت ما اشتغلت. حاول مرة ثانية أو اكتب الطلب.", "Allow the microphone to order by voice.": "اسمح باستخدام المايك للطلب بالصوت.", "Voice typing stopped. Tap the mic and try again.": "توقفت الكتابة بالصوت. اضغط المايك وحاول مرة ثانية.", "Tap the mic and say the order": "اضغط المايك وقل الطلب", "Allow the microphone, then speak": "اسمح بالمايك ثم تكلّم", "Speak in the window that opened": "تكلّم في النافذة التي فُتحت", "Listening… speak now": "أسمعك… تكلّم الآن", "Starting the microphone…": "تشغيل المايك…", "{n} on the list": "{n} في القائمة", "Say the customer first, then each product with its size and quantity.": "قل اسم العميل أولاً، ثم كل منتج مع مقاسه وكميته.", "Done speaking": "انتهيت من الكلام", "Type it instead": "اكتبه بدل ذلك", "e.g. Al Waha, 2 pipe wrench 18 inch and 5 SGS1010": "مثال: الواحة، 2 مفتاح بايب 18 إنش و 5 SGS1010", "Separate products with \"and\" or a comma.": "افصل بين المنتجات بـ \"و\" أو بفاصلة.", "Find products": "ابحث عن المنتجات", "Not found": "غير موجود", "Did you mean": "هل تقصد", "Search for it": "ابحث عنه", "Which one?": "أي واحد؟", "Choose a size": "اختر المقاس", "Size to confirm": "المقاس يحتاج تأكيد", "More choices": "خيارات أكثر", "Heard": "سمعنا", "Add the customer: tap the mic and say the name": "أضف العميل: اضغط المايك وقل الاسم", "Which customer?": "أي عميل؟", "Use “{n}”": "استخدم “{n}”", "Check the order": "راجع الطلب", "No products yet. Tap Speak more and say them.": "لا توجد منتجات بعد. اضغط تكلّم أكثر وقلها.", "Speak more": "تكلّم أكثر", "Make order form ({n})": "اعمل نموذج الطلب ({n})", "Make order form": "اعمل نموذج الطلب", "Only add to the cart": "أضف إلى السلة فقط", "{n} still need a size": "{n} تحتاج مقاس", "Type the order first": "اكتب الطلب أولاً", "Tap again to clear": "اضغط مرة ثانية للمسح", "Choose a size for {p}": "اختر مقاس {p}", "{n} added. Check the order form, then send it.": "تمت إضافة {n}. راجع نموذج الطلب ثم أرسله.", "{n} added to the cart": "تمت إضافة {n} إلى السلة",
    "A photo of the transfer slip (optional)": "صورة إيصال التحويل (اختياري)", "All in Tally": "الكل مسجّل في تالي", "Anything the office should know": "أي شيء يجب أن يعرفه المكتب", "Back to the customer": "العودة إلى العميل", "Balance after this payment": "الرصيد بعد هذه الدفعة", "Balance now {a}": "الرصيد الآن {a}", "Bank": "البنك", "Bills paid": "الفواتير المدفوعة", "Cheque date": "تاريخ الشيك", "Cheque no.": "رقم الشيك", "Choose full or part payment.": "اختر دفعة كاملة أو جزئية.", "Choose how they paid.": "اختر طريقة الدفع.", "Collected": "تم التحصيل", "Collection report": "تقرير التحصيل", "Could not make the receipt. Try again.": "تعذّر إعداد الإيصال. حاول مرة أخرى.", "Could not make the report. Try again.": "تعذّر إعداد التقرير. حاول مرة أخرى.", "Date": "التاريخ", "Day report": "تقرير اليوم", "Delete this payment": "حذف هذه الدفعة", "Delete this payment?": "حذف هذه الدفعة؟", "Full amount": "المبلغ كاملاً", "Hold the phone flat over it, in good light": "ثبّت الهاتف فوقه في إضاءة جيدة", "How did they pay?": "كيف دفعوا؟", "How much?": "كم المبلغ؟", "In Tally": "في تالي", "Making the receipt…": "جارٍ إعداد الإيصال…", "Making the report…": "جارٍ إعداد التقرير…", "No bill ticked: the payment goes to the oldest bills first.": "لم تحدد فاتورة: تُخصم الدفعة من أقدم الفواتير أولاً.", "No payments yet": "لا توجد دفعات بعد", "Not in Tally yet": "لم تُسجّل في تالي بعد", "Oldest bill": "أقدم فاتورة", "Only if it was saved by mistake. The balance goes back up by {a}.": "فقط إذا حُفظت بالخطأ. سيرتفع الرصيد مرة أخرى بمقدار {a}.", "Open a customer, tick the bills they paid and tap Record payment.": "افتح عميلاً، حدد الفواتير المدفوعة واضغط تسجيل دفعة.", "Paid by": "طريقة الدفع", "Part payment": "دفعة جزئية", "Payment deleted": "تم حذف الدفعة", "Payment receipt": "إيصال دفع", "Payment saved": "تم حفظ الدفعة", "Payments collected": "الدفعات المحصّلة", "Post-dated cheque: it can be cashed from {d}": "شيك مؤجل: يمكن صرفه من {d}", "Put the date written on the cheque.": "أدخل التاريخ المكتوب على الشيك.", "Receipt": "إيصال", "Receipt copied": "تم نسخ الإيصال", "Receipt for the customer": "إيصال للعميل", "Receipt ready": "الإيصال جاهز", "Receipt {n}": "إيصال {n}", "Received by": "استلمها", "Received from": "استُلم من", "Record a payment": "تسجيل دفعة", "Record payment": "تسجيل دفعة", "Report ready": "التقرير جاهز", "Save payment": "حفظ الدفعة", "Saved on this phone. Send the report to the office so they can post them in Tally.": "محفوظة على هذا الهاتف. أرسل التقرير إلى المكتب ليسجلوها في تالي.", "Send receipt on WhatsApp": "إرسال الإيصال عبر واتساب", "Send report to the office": "إرسال التقرير إلى المكتب", "Start typing the bank": "ابدأ بكتابة اسم البنك", "Take a photo of the cheque, or type its number.": "صوّر الشيك أو اكتب رقمه.", "Take again": "إعادة التصوير", "That is more than the ticked bills ({a}). Tick more bills first.": "هذا أكثر من الفواتير المحددة ({a}). حدد فواتير أكثر أولاً.", "The cheque": "الشيك", "The phone is full. Delete old payments, then try again.": "ذاكرة الهاتف ممتلئة. احذف دفعات قديمة ثم حاول مرة أخرى.", "The transfer": "التحويل", "Tick the bills they are paying, then tap Record payment.": "حدد الفواتير التي يدفعونها، ثم اضغط تسجيل دفعة.", "Transfer ref.": "مرجع التحويل", "Transfer reference (optional)": "مرجع التحويل (اختياري)", "Type how much": "اكتب المبلغ", "Type the amount they paid.": "اكتب المبلغ المدفوع.", "Type the details as well, or instead of the photo": "اكتب التفاصيل أيضاً، أو بدلاً من الصورة", "Whole balance": "الرصيد كاملاً", "Write who received the payment.": "اكتب اسم من استلم الدفعة.", "Your name": "اسمك", "or choose a photo from the gallery": "أو اختر صورة من المعرض", "part payment": "دفعة جزئية", "ticked": "محددة", "{a} collected": "تم تحصيل {a}", "{a} collected by you, not in Tally yet": "حصّلت {a}، لم تُسجّل في تالي بعد", "{a} not in Tally yet": "{a} لم تُسجّل في تالي بعد", "{a} still due": "يتبقى {a}", "{a} will still be due": "سيتبقى {a}", "{n} oldest bills": "أقدم {n} فواتير", "1 payment": "دفعة واحدة", "{n} payments": "{n} دفعات", "Notes and coins": "أوراق وعملات", "Photo or details": "صورة أو تفاصيل", "To our account": "إلى حسابنا", "Adjust the corners": "اضبط الزوايا", "Black & white": "أبيض وأسود", "Check it is clear": "تأكد أنه واضح", "Drag the green dots to the corners of the cheque": "اسحب النقاط الخضراء إلى زوايا الشيك", "Find edges": "إيجاد الحواف", "Next": "التالي", "Original": "الأصلي", "Turn": "تدوير", "Use it": "استخدمها", "Whole photo": "الصورة كاملة", "Scan the cheque": "مسح الشيك", "Scan the slip": "مسح الإيصال",
    "Balances": "الأرصدة", "Emirate": "الإمارة", "All emirates": "كل الإمارات", "owes {a}": "عليه {a}", "advance {a}": "دفعة مقدمة {a}", "nothing due": "لا شيء مستحق", "Nothing due": "لا شيء مستحق", "{a} overdue": "{a} متأخر", "Balance as of {d}": "الرصيد بتاريخ {d}", "Balance due": "الرصيد المستحق", "Advance with us": "دفعة مقدمة لدينا", "Overdue": "متأخر", "As of {d}": "بتاريخ {d}", "None": "لا يوجد", "Oldest unpaid bill": "أقدم فاتورة غير مدفوعة", "{n} days": "{n} يوم", "Unpaid bills": "فواتير غير مدفوعة", "As of": "بتاريخ", "Copy balance": "نسخ الرصيد", "Balance copied": "تم نسخ الرصيد", "No balances yet": "لا توجد أرصدة بعد", "The office loads them from Tally. Once they are in, every customer's balance shows here.": "يحمّلها المكتب من تالي. بعدها يظهر هنا رصيد كل عميل.", "Owe us": "عليهم مبالغ", "Advance": "دفعة مقدمة", "oldest {n} days": "الأقدم {n} يوم", "Paid in advance": "مدفوع مقدماً", "Not overdue": "غير متأخر", "advance": "مقدماً", "Search to find the rest": "ابحث لإيجاد البقية", "No customer found": "لم يتم العثور على عميل", "Try part of the name.": "جرّب جزءاً من الاسم.", "From Tally, as of {d}": "من تالي، بتاريخ {d}", "{n} days old": "عمرها {n} يوم", "To collect": "للتحصيل", "A to Z": "أ إلى ي", "Biggest first": "الأكبر أولاً", "1 customer": "عميل واحد", "{n} customers": "{n} عملاء", "1 bill": "فاتورة واحدة", "{n} bills": "{n} فواتير", "days": "يوم", "Statement of account": "كشف حساب", "Due for {m}": "المستحق عن {m}", "Whole account": "الحساب كاملاً", "Making the statement…": "جارٍ إعداد الكشف…", "Statement ready": "الكشف جاهز", "Could not make the statement. Try again.": "تعذّر إعداد الكشف. حاول مرة أخرى.", "Total for {m}": "إجمالي {m}", "Statement for {m}": "كشف حساب {m}", "Statement, all unpaid bills": "كشف حساب، كل الفواتير غير المدفوعة", "All months": "كل الأشهر", "Send statement on WhatsApp": "إرسال الكشف عبر واتساب", "View PDF": "عرض PDF", "Share PDF": "مشاركة PDF", "Copy text": "نسخ النص", "Or send it as a WhatsApp message": "أو أرسله كرسالة واتساب", "credit": "دائن", "due {d}": "يستحق {d}", "Date · Bill no.": "التاريخ · رقم الفاتورة", "Age": "العمر", "Amount": "المبلغ", "Newest first": "الأحدث أولاً", "Unpaid by age, in days": "غير المدفوع حسب العمر، بالأيام", "Oldest first": "الأقدم أولاً", "Unpaid for more than 60 days": "غير مدفوع لأكثر من 60 يوماً",
    'Home': 'الرئيسية', 'Orders': 'الطلبات', 'PDFs': 'ملفات PDF', 'Cart': 'السلة', 'Settings': 'الإعدادات',
    'Product': 'فئات', 'Categories': 'المنتجات', 'TOOLS & MORE': 'أدوات وأكثر',
    'Search {n} products': 'ابحث في {n} منتج', 'Search products, sizes or part numbers': 'ابحث عن منتج أو مقاس أو رقم قطعة',
    'Search products or sizes': 'ابحث عن منتج أو مقاس',
    'Branch': 'الفرع', 'Language': 'اللغة', 'Look': 'المظهر', 'Light': 'فاتح', 'Dark': 'داكن', 'Which branch are you from?': 'من أي فرع أنت؟',
    'You can change it later in Settings.': 'يمكنك تغييره لاحقًا من الإعدادات.',
    'Cancel': 'إلغاء', 'Current branch': 'الفرع الحالي',
    'The app icon, name, colours and order form change to {b}. Each branch keeps its own cart and orders.': 'تتغير أيقونة التطبيق واسمه وألوانه ونموذج الطلب إلى {b}. يحتفظ كل فرع بسلته وطلباته.',
    '{n} sizes': '{n} مقاسات', '1 size': 'مقاس واحد', '{n} products': '{n} منتج', '1 product': 'منتج واحد',
    '{n} items': '{n} أصناف', '1 item': 'صنف واحد', '{n} pcs': '{n} قطعة', '{n} orders': '{n} طلبات', '1 order': 'طلب واحد',
    'from': 'من', 'Price on request': 'السعر عند الطلب', 'On request': 'عند الطلب', 'Add': 'إضافة', 'Spec sheet': 'جدول المواصفات',
    'All': 'الكل', 'Tap a card to see the prices': 'اضغط على البطاقة لرؤية الأسعار', 'Mode': 'الوضع', 'Ordering': 'الطلب', 'Take order': 'أخذ طلب', 'This month on this phone': 'هذا الشهر على هذا الهاتف', 'Order value': 'قيمة الطلبات', 'Payments collected': 'المدفوعات المحصلة', 'Sales and warehouse': 'المبيعات والمستودع', 'Contact person (optional)': 'الشخص المسؤول (اختياري)', 'Who to ask for': 'من نسأل عنه', 'This order has nothing to pick': 'لا يوجد في هذا الطلب ما يُجمع', 'Counted. It is locked.': 'تم العد. إنه مقفل.', 'A count cannot be changed on the phone. If it is wrong, tell the owner: he fixes it in the dashboard.': 'لا يمكن تغيير العد على الهاتف. إذا كان خطأ، أخبر المالك: هو يصححه في لوحة التحكم.', 'Are you sure?': 'هل أنت متأكد؟', 'After this it cannot be changed.': 'بعد هذا لا يمكن تغييره.', 'No, go back': 'لا، ارجع', 'Yes, save {n}': 'نعم، احفظ {n}', 'For the owner to check': 'للمالك ليتحقق', 'Turn': 'تدوير', 'Turn it until the writing is the right way up': 'أدره حتى تصبح الكتابة في الاتجاه الصحيح', 'Address or site (optional)': 'العنوان أو الموقع (اختياري)', 'Area, building or site name': 'المنطقة أو المبنى أو اسم الموقع', 'Anything else': 'أي شيء آخر', 'Contact, phone and address are saved for this customer and filled in next time.': 'يُحفظ الهاتف والعنوان لهذا العميل ويُملأ تلقائياً في المرة القادمة.', 'Details filled in from the last order': 'تم ملء البيانات من آخر طلب', 'Show customer': 'عرض للعميل', 'Preview': 'معاينة', 'Ordering mode (tap for Preview)': 'وضع الطلب (اضغط للمعاينة)', 'Preview mode (tap for Ordering)': 'وضع المعاينة (اضغط للطلب)', 'Tap a card to open it big': 'اضغط على البطاقة لفتحها كبيرة', 'Ordering: a tapped card opens big': 'الطلب: البطاقة تفتح كبيرة', 'Preview: a tapped card turns over in place': 'معاينة: البطاقة تنقلب في مكانها', 'Prices': 'الأسعار', 'in cart': 'في السلة',
    'Added to the cart': 'تمت الإضافة إلى السلة', 'Open cart': 'فتح السلة', 'Removed': 'تمت الإزالة', 'Undo': 'تراجع',
    'Your cart is empty': 'سلة التسوق فارغة', 'Browse products': 'تصفح المنتجات', 'Add products, then place the order from here.': 'أضف المنتجات ثم أكمل الطلب من هنا.',
    'Items': 'عدد الأصناف', 'Pieces': 'القطع', 'Priced subtotal': 'المجموع الفرعي', 'Awaiting price': 'بانتظار السعر', 'Total': 'الإجمالي',
    'Subtotal (without VAT)': 'المجموع بدون الضريبة', 'VAT {p}%': 'ضريبة القيمة المضافة {p}%', 'Total with VAT': 'الإجمالي مع الضريبة', 'Dozen': 'دزينة', 'Packet': 'باكيت', 'Box': 'علبة', 'Carton': 'كرتون', 'Bag': 'كيس', 'Bundle': 'ربطة', 'Pair': 'زوج', 'pcs': 'قطعة', 'Order in': 'اطلب بـ', 'Contact': 'الشخص المسؤول', 'Needed by': 'مطلوب بتاريخ', 'Keep {n}': 'أبقِ {n}', 'Do not add': 'لا تُضف', 'How many pcs in one {u}?': 'كم قطعة في {u} واحد؟', 'For example 10': 'مثلاً 10', 'Type a whole number from 2 to 9999': 'اكتب رقماً كاملاً من 2 إلى 9999', 'Too many: at most {n}': 'كثير جداً: الحد {n}', 'Save': 'حفظ', 'The office did not take {n}: {m}': 'المكتب لم يقبل {n}: {m}', 'a record': 'سجلًا', 'Good to sell on credit': 'البيع بالآجل مقبول', 'Careful: old money unpaid or near the limit': 'انتبه: مبالغ قديمة غير مدفوعة أو قريب من الحد', 'Cash only, or the owner must approve': 'نقدًا فقط، أو بموافقة المالك', 'Red shop: cash only': 'محل أحمر: نقدًا فقط', '{n} is marked red by the office. Take cash, or the order waits for the owner to approve it.': 'المكتب وضع {n} باللون الأحمر. خذ نقدًا، أو ينتظر الطلب موافقة المالك.', 'Send to the owner': 'أرسل للمالك', 'Your mobile number': 'رقم جوالك', 'Type your mobile number first': 'اكتب رقم جوالك أولاً', 'No internet. Connect, then try again.': 'لا يوجد إنترنت. اتصل ثم حاول مرة أخرى.', 'Too many tries. Wait a little, then try again.': 'محاولات كثيرة. انتظر قليلاً ثم حاول.', 'The owner locked this app.': 'قام المالك بقفل التطبيق.', 'Wrong number or PIN. Try again.': 'الرقم أو الرمز غير صحيح. حاول مرة أخرى.', 'This app is not for your role.': 'هذا التطبيق ليس لعملك.', 'You were signed out. Type your PIN again.': 'تم تسجيل خروجك. اكتب رمزك مرة أخرى.', 'Connect to the internet, then type your PIN.': 'اتصل بالإنترنت ثم اكتب رمزك.', 'Share your location at work?': 'مشاركة موقعك أثناء العمل؟', 'Not now': 'ليس الآن', 'Agree': 'موافق', 'Location at work': 'الموقع أثناء العمل', 'On': 'تشغيل', 'Off': 'إيقاف', 'While this app is open in work hours ({a} to {b}), it saves where you are every {n} minutes, and once with each order, payment and return.': 'عندما يكون التطبيق مفتوحاً في ساعات العمل ({a} إلى {b})، يحفظ موقعك كل {n} دقائق، ومرة مع كل طلب ودفعة ومرتجع.', 'Only the owner sees it, on the office map, to plan visits and check deliveries. Nothing is saved when the app is closed. You can change this any time in Settings.': 'لا يراه إلا المالك على خريطة المكتب لتنظيم الزيارات ومتابعة التوصيل. لا يُحفظ شيء والتطبيق مغلق. يمكنك تغيير ذلك في الإعدادات متى شئت.', 'Change to {u}?': 'التغيير إلى {u}؟', '{q} is not a whole number of {u} ({per} pcs each). Make it {n} {u} ({m})?': '{q} ليست عدداً كاملاً من {u} (كل {u} = {per} قطعة). هل تجعلها {n} {u} ({m})؟', 'The phone is full: stock changes could not be saved. Delete some old orders or photos, then try again.': 'ذاكرة الهاتف ممتلئة: لم يتم حفظ تغييرات المخزون. احذف بعض الطلبات أو الصور القديمة ثم حاول مرة أخرى.',
    'Proceed to checkout': 'إتمام الطلب', 'Empty cart': 'إفراغ السلة', 'Empty the cart?': 'إفراغ السلة؟', 'Remove': 'إزالة', 'Change': 'تعديل',
    'All {n} will be removed.': 'ستتم إزالة كل {n}.',
    'Checkout': 'إتمام الطلب', 'Back to cart': 'العودة إلى السلة', 'Saved customers': 'العملاء المحفوظون', 'Saved on this phone': 'محفوظ على هذا الهاتف',
    'Find a customer': 'ابحث عن عميل', 'Customer name': 'اسم العميل', 'Phone number (optional)': 'رقم الهاتف (اختياري)', 'Note (optional)': 'ملاحظة (اختياري)',
    'Delivery address, site name, anything else': 'عنوان التوصيل أو اسم الموقع أو أي شيء آخر', 'Place order': 'تأكيد الطلب', 'Save these details': 'حفظ هذه البيانات',
    'Saved': 'تم الحفظ', 'Type the customer name': 'اكتب اسم العميل', 'Type a phone number the shop can call': 'اكتب رقم هاتف يمكن للمحل الاتصال به',
    'Customer (company or workshop)': 'العميل (شركة أو ورشة)', 'Phone / WhatsApp': 'الهاتف / واتساب', 'Location or site (optional)': 'الموقع (اختياري)',
    'Delivery': 'التوصيل', 'Collect from shop': 'استلام من المحل', 'Deliver': 'توصيل', 'Payment (optional)': 'الدفع (اختياري)',
    'Cash': 'نقدًا', 'Card': 'بطاقة', 'Bank transfer': 'تحويل بنكي', 'Cheque': 'شيك', 'Credit account': 'حساب آجل',
    'Delivery anywhere in the UAE is for orders from AED 5,000. The shop confirms it with the price.': 'التوصيل داخل الإمارات للطلبات من 5,000 درهم. يؤكده المحل مع السعر.',
    'Anything the shop should know': 'أي شيء يجب أن يعرفه المحل',
    'Order placed': 'تم استلام الطلب', 'Order number': 'رقم الطلب', 'Order form (PDF)': 'نموذج الطلب (PDF)', 'Send on WhatsApp': 'إرسال عبر واتساب',
    'Send to the shop on WhatsApp': 'إرسال إلى المحل عبر واتساب', 'View my orders': 'عرض طلباتي', 'Continue shopping': 'متابعة التسوق',
    'Copy order as text': 'نسخ الطلب كنص', 'Repeat order': 'تكرار الطلب', 'Delete order': 'حذف الطلب', 'Delete order {no}?': 'حذف الطلب {no}؟',
    'It is only removed from this phone.': 'يُحذف من هذا الهاتف فقط.', 'Delete': 'حذف', 'Order deleted': 'تم حذف الطلب',
    'All orders': 'كل الطلبات', 'No orders yet': 'لا توجد طلبات بعد', 'Orders you place will be listed here.': 'ستظهر الطلبات التي تقوم بها هنا.',
    'Find an order': 'ابحث عن طلب', 'Placed on': 'تاريخ الطلب', 'Name': 'الاسم', 'Phone': 'الهاتف', 'Note': 'ملاحظة', 'Location': 'الموقع', 'Payment': 'الدفع',
    'Open': 'فتح', 'Share': 'مشاركة', 'Making the order form…': 'جارٍ إعداد نموذج الطلب…', 'Order form ready': 'نموذج الطلب جاهز',
    'Could not make the order form. Try again.': 'تعذر إعداد نموذج الطلب. حاول مرة أخرى.', 'Copied': 'تم النسخ',
    'Replace the cart?': 'استبدال السلة؟', 'The cart already has {n}. They will be replaced by this order.': 'السلة تحتوي على {n}. سيتم استبدالها بهذا الطلب.',
    'Replace': 'استبدال', 'Order copied into the cart': 'تم نسخ الطلب إلى السلة',
    'Nothing found for "{q}"': 'لا توجد نتائج لـ "{q}"', 'Try a shorter word or a part number.': 'جرّب كلمة أقصر أو رقم قطعة.', '{n} found': 'تم العثور على {n}',
    '{n} with a similar spelling': '{n} بتهجئة مشابهة', 'Recent': 'عمليات البحث الأخيرة', 'Clear': 'مسح', 'Jump to a category': 'انتقل إلى فئة',
    'App version': 'إصدار التطبيق', 'Products': 'المنتجات', 'Product list': 'قائمة المنتجات', 'Last check': 'آخر تحقق', 'Not yet': 'ليس بعد',
    'Check for new products': 'البحث عن منتجات جديدة', 'Checking…': 'جارٍ التحقق…', 'As packed in the app': 'كما في التطبيق',
    'Always the newest from the website': 'دائمًا الأحدث من الموقع', 'Updated from the website {w}': 'تم التحديث من الموقع {w}',
    'Prices are packed in the app. New prices come with an app update.': 'الأسعار مضمّنة في التطبيق. تصل الأسعار الجديدة مع تحديث التطبيق.',
    'Prices are not shown. The shop confirms prices on WhatsApp.': 'لا تظهر الأسعار. يؤكد المحل الأسعار عبر واتساب.',
    'Prices are not shown. The shop confirms them.': 'لا تظهر الأسعار. يؤكدها المحل.',
    'New products from the shop are ready': 'منتجات جديدة من المحل جاهزة', 'Refresh': 'تحديث', 'You already have the newest list': 'لديك أحدث قائمة',
    'No internet. The saved catalogue still works.': 'لا يوجد إنترنت. الكتالوج المحفوظ يعمل.', 'Could not reach the website. Try again later.': 'تعذر الوصول إلى الموقع. حاول لاحقًا.',
    'Size': 'المقاس', 'Specs & ratings': 'المواصفات', 'Material': 'المادة', 'choose one': 'اختر واحدًا', 'Not sure': 'غير متأكد',
    'tap the ones you need': 'اختر ما تحتاجه', 'Add to cart': 'أضف إلى السلة', 'More in this category': 'المزيد من هذه الفئة', 'See full details': 'عرض التفاصيل',
    'Choose a size, or tap Not sure': 'اختر مقاسًا أو اضغط غير متأكد', 'Choose the specs & ratings, or tap Not sure': 'اختر المواصفات أو اضغط غير متأكد',
    'Choose a material, or tap Not sure': 'اختر المادة أو اضغط غير متأكد', 'Save changes': 'حفظ التغييرات', 'Changed': 'تم التعديل',
    'Catalogues to open or send': 'كتالوجات للفتح أو الإرسال', 'Customer': 'العميل', 'Order form': 'نموذج الطلب',
    'just now': 'الآن', 'English': 'English', 'Search': 'بحث', 'Back': 'رجوع', 'Close': 'إغلاق', 'No longer in the catalogue': 'لم يعد في الكتالوج',
    'Pinch or double-tap to zoom': 'كبّر بإصبعين أو اضغط مرتين', 'Order copied': 'تم نسخ الطلب', 'quoted separately': 'تُسعّر بشكل منفصل',
    '{n} on request, quoted separately': '{n} عند الطلب، تُسعّر بشكل منفصل', 'Continue': 'متابعة', 'Full name': 'الاسم الكامل',
    'The order could not be saved: the phone is full. Delete some old orders, then try again.': 'تعذّر حفظ الطلب: ذاكرة الهاتف ممتلئة. احذف بعض الطلبات القديمة ثم حاول مرة أخرى.',
    'Prices on request. The shop quotes them separately.': 'الأسعار عند الطلب. يُسعّرها المحل بشكل منفصل.',
    'Top range': 'فئة مميزة', 'Top ranges': 'الفئات المميزة', 'More ranges': 'فئات أخرى', 'All categories': 'كل الفئات', 'Ranges': 'الفئات',
    'Part numbers': 'أرقام القطع', '{n} sections': '{n} أقسام', '1 section': 'قسم واحد', 'PDF catalogues': 'كتالوجات PDF',
    '{n} catalogues to open or send on WhatsApp': '{n} كتالوج للفتح أو الإرسال عبر واتساب', 'Select': 'تحديد', 'Catalogue': 'الكتالوج',
    'Choose': 'اختيار', 'Chosen': 'تم الاختيار', 'Catalogues': 'الكتالوجات', '{n} PDF catalogues. Tap a cover to open it.': '{n} كتالوج PDF. اضغط على الغلاف لفتحه.',
    'Other apps': 'تطبيقات أخرى', 'PDF catalogue': 'كتالوج PDF', 'Chosen products': 'المنتجات المختارة', 'Send': 'إرسال', '{n} chosen': 'تم اختيار {n}',
    'Choose products': 'اختر المنتجات', 'Tap Send for a picture, PDF or text': 'اضغط إرسال لصورة أو PDF أو نص', 'Tap the products to send': 'اضغط على المنتجات لإرسالها',
    'Part no.': 'رقم القطعة', 'Price': 'السعر', 'Product details': 'تفاصيل المنتجات', '{n} pages': '{n} صفحات', 'Send this product': 'إرسال هذا المنتج',
    'Send {n}': 'إرسال {n}', 'Picture': 'صورة', 'Text': 'نص', 'A picture holds up to {n} products. Send more as a PDF.': 'الصورة تتسع حتى {n} منتجات. أرسل أكثر كملف PDF.',
    'Show prices': 'إظهار الأسعار', 'The price of each size is shown': 'يظهر سعر كل مقاس', 'Sizes and part numbers only, no prices': 'المقاسات وأرقام القطع فقط، بدون أسعار', 'Clear the chosen products': 'إلغاء اختيار المنتجات',
    'Could not make it. Try again.': 'تعذر الإعداد. حاول مرة أخرى.'
  };
  const RAR = ROWS && window[BR.ar] || {};   // the shop's own Arabic word list (Bait Al Maqdis, Modern Electric)
  const BAR_ = RAR.dict || {}, SPECW = RAR.spec || {};
  const BLOW = {}; Object.keys(BAR_).forEach(k => { BLOW[k.toLowerCase()] = BAR_[k]; });
  // screen words: t('Search {n} products', { n: 597 })
  function micBtn() { return window.FT_VOICE_TEXT ? '<span class="sbmic" role="button" data-voice="search" aria-label="' + esc(t('Search by voice')) + '">' + I.mic + '</span>' : ''; }
  const XT = window.FT_XT || { ar: {}, hi: {}, ur: {} };   // web/lang-stock.js: the words of the PIN, stock and warehouse screens
  let SAYL = null;   // while a line is built to be said in another language (Urdu said with a Hindi voice)
  const t = (s, v) => { const LL = SAYL || LANG; let x = !SAYL && lang === 'ar' ? (AR[s] || XT.ar[s] || BAR_[s] || s) : (LL === 'ar' ? (AR[s] || XT.ar[s] || BAR_[s] || s) : (LL !== 'en' && XT[LL] && XT[LL][s]) || s); if (v) Object.keys(v).forEach(k => { x = x.split('{' + k + '}').join(v[k]); }); return x; };
  window.FT_T = s => t(s);   // the cheque scanner's words
  // Bait Al Maqdis names and sizes in Arabic from their own word list (only used on their products; Fakhri Tools names stay as written)
  const tn = s => lang === 'ar' && s ? (BAR_[s] || BLOW[String(s).toLowerCase().replace(/\s+/g, ' ').trim()] || s) : s;
  const ts = s => lang === 'ar' && s ? String(s).replace(/[A-Za-z]+/g, w => SPECW[w.toUpperCase()] || w) : (s || '');
  const RTL_CH = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
  const bd = s => { s = s == null ? '' : String(s); return lang === 'ar' && s && !RTL_CH.test(s) ? '<bdi dir="ltr">' + esc(s) + '</bdi>' : esc(s); };
  const cnt = (n, w) => n === 1 ? t('1 ' + w) : t('{n} ' + w + 's', { n: nfmt(n) });
  const pcs = n => t('{n} pcs', { n: nfmt(n) });

  /* ================= icons ================= */
  const I = {
    mic: '<svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>',
    pdf: '<svg viewBox="0 0 24 24" class="ico"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6"/><path d="M9 13h6M9 17h6"/></svg>',
    back: '<svg viewBox="0 0 24 24" class="ico flipx-rtl"><path d="M15 5l-7 7 7 7"/></svg>',
    chev: '<svg viewBox="0 0 24 24" class="ico flipx-rtl"><path d="M9 5l7 7-7 7"/></svg>',
    down: '<svg viewBox="0 0 24 24" class="ico"><path d="M6 9l6 6 6-6"/></svg>',
    sun: '<svg viewBox="0 0 24 24" class="ico"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" class="ico"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" class="ico"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    x: '<svg viewBox="0 0 24 24" class="ico"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    search: '<svg viewBox="0 0 24 24" class="ico"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>',
    share: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 15V3M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v8h14v-8"/></svg>',
    flip: '<svg viewBox="0 0 24 24" class="ico"><path d="M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4"/></svg>',
    zoom: '<svg viewBox="0 0 24 24" class="ico"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    wa: '<svg viewBox="0 0 24 24" class="ico-f"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.2-.9.9-.9 2.2s.9 2.6 1.1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.7-.3z"/></svg>',
    user: '<svg viewBox="0 0 24 24" class="ico"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    copy: '<svg viewBox="0 0 24 24" class="ico"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
    trash: '<svg viewBox="0 0 24 24" class="ico"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    sort: '<svg viewBox="0 0 24 24" class="ico"><path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5"/></svg>',
    sync: '<svg viewBox="0 0 24 24" class="ico"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/></svg>',
    gear: '<svg viewBox="0 0 24 24" class="ico"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    box: '<svg viewBox="0 0 24 24" class="ico"><path d="M3 7.5 12 3l9 7.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>',
    bal: '<svg viewBox="0 0 24 24" class="ico"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><path d="M4 7.5V18a2 2 0 0 0 2 2h14V8H6.5A2.5 2.5 0 0 1 4 5.5"/><circle cx="16" cy="14" r="1.3"/></svg>',
    cartBig: '<svg viewBox="0 0 24 24" class="ico"><path d="M3 4h2.5l2.2 11h10.6L20.5 7H7"/><circle cx="9.5" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/></svg>',
    doc: '<svg viewBox="0 0 24 24" class="ico"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/></svg>',
    eye: '<svg viewBox="0 0 24 24" class="ico"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    bag: '<svg viewBox="0 0 24 24" class="ico"><path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
    select: '<svg viewBox="0 0 24 24" class="ico"><rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M8 12.2l2.8 2.8L16.2 9.5"/></svg>',
    image: '<svg viewBox="0 0 24 24" class="ico"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
    text: '<svg viewBox="0 0 24 24" class="ico"><path d="M4 6h16M4 11h16M4 16h10"/></svg>',
    truck: '<svg viewBox="0 0 24 24" class="ico"><path d="M2 6h11v10H2zM13 9h4.5l3.5 3.5V16h-8"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" class="ico"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
    pin: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>',
    minus: '<svg viewBox="0 0 24 24" class="ico"><path d="M5 12h14"/></svg>',
    count: '<svg viewBox="0 0 24 24" class="ico"><rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V3h6v1M8.5 11l2 2 4-4M8.5 17h7"/></svg>',
    load: '<svg viewBox="0 0 24 24" class="ico"><path d="M3 20h18M5 20V10h6v10M13 20v-6h6v6M8 10V6h3"/><path d="M14 9.5 17 6.5 20 9.5M17 6.5V12"/></svg>',
    warn: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 3 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.3"/></svg>',
    cube: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 2.8 20.5 7.5v9L12 21.2 3.5 16.5v-9z"/><path d="M3.5 7.5 12 12.2l8.5-4.7M12 12.2v9"/></svg>',
    clock: '<svg viewBox="0 0 24 24" class="ico"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    dots: '<svg viewBox="0 0 24 24" class="dots"><circle cx="4" cy="4" r="2"/><circle cx="12" cy="4" r="2"/><circle cx="20" cy="4" r="2"/><circle cx="4" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="20" cy="12" r="2"/><circle cx="4" cy="20" r="2"/><circle cx="12" cy="20" r="2"/><circle cx="20" cy="20" r="2"/></svg>'
  };

  /* ================= toast ================= */
  let toastT;
  function toast(msg, act, fn, ms) {
    const tt = $('#toast');
    tt.innerHTML = '<span>' + esc(msg) + '</span>' + (act ? '<button>' + esc(act) + '</button>' : '');
    if (act) $('button', tt).onclick = () => { tt.classList.remove('is-on'); fn(); };
    tt.classList.add('is-on');
    clearTimeout(toastT); toastT = setTimeout(() => tt.classList.remove('is-on'), ms || (act ? 6000 : 2600));
  }

  /* ================= first start: which branch? ================= */
  function branchCard(id, on) {
    const b = BRANDS[id];
    return '<button class="bcard bcard--' + id + (on ? ' is-on' : '') + '" data-brand="' + id + '"><span class="bcard__logo"><img src="' + esc(b.logo) + '" alt=""></span>' +
      '<span class="bcard__t"><b>' + esc(t(secName(b))) + '</b><span>' + esc(APP && b.sec !== b.name ? b.name : b.where) + '</span></span>' + (on ? '<i class="bcard__on">' + I.check + '</i>' : '<i class="bcard__go">' + I.chev + '</i>') + '</button>';
  }
  let switchingShop = false;
  function setBrand(id) {
    if (switchingShop || !BRANDS[id] || id === brandId) return;
    switchingShop = true;
    store.set('app-brand', id);
    try { sessionStorage.removeItem('ft-routes'); } catch (e) {}
    if (APP) { try { sessionStorage.setItem('ft-tab', tab); } catch (e) {} location.reload(); return; }   // a section: same icon, same name; stay on the same tab
    try { if (N && N.setBrand) N.setBrand(id); } catch (e) {}
    // Android applies the icon and shop preference on the UI thread.
    // Reload as soon as it acknowledges the choice, without a fixed pause.
    let frames = 0;
    function reopen() {
      try {
        if (N && N.brand && N.setBrand && N.brand() !== id && ++frames < 20) {
          requestAnimationFrame(reopen);
          return;
        }
      } catch (e) {}
      location.reload();
    }
    requestAnimationFrame(reopen);
  }
  if (!brandId) {
    const f = h('<div id="first"><div class="first__in"><h1>' + esc(t('Which branch are you from?')) + '</h1><p>' + esc(t('You can change it later in Settings.')) + '</p>' +
      '<div class="first__list">' + Object.keys(BRANDS).map(id => branchCard(id, false)).join('') + '</div>' +
      '<button class="langpill langpill--first" data-lang>' + (lang === 'ar' ? 'English' : 'عربي') + '</button></div></div>');
    document.body.appendChild(f);
    f.addEventListener('click', e => {
      const b = e.target.closest('[data-brand]'); if (b) { b.classList.add('is-on'); buzz(); setBrand(b.dataset.brand); return; }
      if (e.target.closest('[data-lang]')) { store.set('app-lang', lang === 'ar' ? 'en' : 'ar'); location.reload(); }
    });
    const s = $('#splash'); if (s) s.remove();
    document.body.classList.remove('is-booting');
    window.FT = { back: () => false };
    return;
  }


  /* ================= PIN: the whole app is locked; each person has a PIN, and their PIN says what they do =================
     salesman: the catalogue, orders, balances, cart (and the stock on every size)
     warehouse: the catalogue with Count on every size, and the Stock tab (count, goods arrived, load orders)
     owner: everything, plus the people and the stock list link */
  const ST = APP ? window.FT_STOCK : null;
  // the cloud server (web/cloud.js), once the app has its address: phone + PIN, and the private data only from the server
  const CLOUD = APP && window.FT_CLOUD && window.FT_CLOUD.on() ? window.FT_CLOUD : null;
  if (CLOUD && ST && ST.session() && (!CLOUD.signedIn() || CLOUD.offlineLocked())) ST.logout();
  const ME = ST ? ST.session() : null;
  if (APP && !ME) { pinScreen(); return; }
  if (CLOUD) {
    window.addEventListener('cl-lock', () => { ST.logout(); location.reload(); });
    // the server said no to something the phone sent (a product it doesn't know, a wrong amount): say so, it is not sent again
    window.addEventListener('cl-renumber', e => { const d = e.detail || {}; if (!d.from || !d.to) return; putOrders(getOrders().map(o => o.no === d.from ? Object.assign({}, o, { no: d.to }) : o)); if (ST && ST.reref) ST.reref(d.from, d.to); const ov = stacks.orders && stacks.orders[0]; if (ov) ov.dirty = true; toast(t('Order {a} is now {b}: the office already had that number.', { a: d.from, b: d.to }), '', null, 9000); });
    // payments refused before 2.39 because the shop's name was not sent: send them again with the name (same cid)
    if (CLOUD && CLOUD.signedIn()) setTimeout(() => { CLOUD.refused().filter(r => r.path === '/v1/payments' && r.body && r.body.customer && !r.body.customer.id && !r.body.customer.name).forEach(r => {
      const p = PAYS.find(x => x.no === r.body.receipt_no); if (!p) return;
      CLOUD.unrefuse(r.body.cid); CLOUD.payment(Object.assign({}, p, { cloudCid: r.body.cid }));
    }); }, 1500);
    window.addEventListener('cl-refused', () => { const r = CLOUD.refused()[0]; if (r) toast(t('The office did not take {n}: {m}', { n: (r.body && (r.body.order_no || r.body.receipt_no)) || t('a record'), m: r.message || r.error || '' }), '', null, 12000); });
    CLOUD.start();
  }
  const REVIEW = !!ME && ME.role === 'review';   // Google Play's checker: a salesman's screens, no prices, no customers, no balances, nothing sent
  const ROLE = REVIEW ? 'salesman' : ME ? ME.role : '';
  if (REVIEW) {
    if (window.BAM_DATA && window.BAM_DATA.cats) window.BAM_DATA.cats.forEach(c => (c.secs || []).forEach(sc => (sc.items || []).forEach(it => (it.r || []).forEach(r => { if (r.length > 2) r[2] = null; }))));
    window.BAM_CLIENTS = { r: [], l: [] }; window.ACCT = null;
  }
  // only Building Materials goods are stored in the Bait Al Maqdis warehouse; the other sections are sold, not counted
  const STK = !!ME && brandId === 'bam';
  if (APP && ROLE === 'warehouse' && brandId !== 'bam' && BRANDS.bam) { store.set('app-brand', 'bam'); location.reload(); return; }
  const CAN_COUNT = STK && (ROLE === 'warehouse' || ROLE === 'owner');
  if (ROLE) root.classList.add('role-' + ROLE);
  function pinScreen() {
    const CLP = window.FT_CLOUD && window.FT_CLOUD.on() ? window.FT_CLOUD : null;
    const LANGS = [['en', 'English'], ['ar', 'عربي'], ['hi', 'हिन्दी'], ['ur', 'اردو']];
    const el = h('<div id="pin" class="pin"><div class="pin__in">' +
      '<div class="pin__logo"><img src="bam/logo.png" alt="Bait Al Maqdis" onerror="this.style.display=\'none\'"><small>' + esc(t('Sales and warehouse')) + '</small></div>' +
      '<div class="pin__card"><h1>' + esc(t('Enter your PIN')) + '</h1><p class="pin__msg" data-msg>' + esc(t('Ask the owner for your PIN')) + '</p>' +
      (CLP ? '<input class="pin__phone" data-phone type="tel" inputmode="tel" autocomplete="tel" placeholder="' + esc(t('Your mobile number')) + '" value="' + esc(CLP.phone() || '') + '">' : '') +
      '<div class="pin__dots" data-dots></div>' +
      '<div class="pin__pad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => '<button data-k="' + n + '">' + n + '</button>').join('') +
        '<button data-k="del" class="pin__del" aria-label="' + esc(t('Delete')) + '">⌫</button><button data-k="0">0</button><button data-k="ok" class="pin__ok" aria-label="' + esc(t('Open')) + '">' + I.check + '</button></div>' + '</div>' +
      '<div class="pin__langs">' + LANGS.map(l => '<button data-pl="' + l[0] + '"' + (l[0] === LANG ? ' class="is-on"' : '') + '>' + l[1] + '</button>').join('') + '</div>' +
      '</div></div>');
    document.body.appendChild(el);
    const sp = $('#splash'); if (sp) sp.remove();
    document.body.classList.remove('is-booting');
    let pin = '', busy = false, wrong = store.get('st-wrong', { n: 0, at: 0 });
    const dots = $('[data-dots]', el), msg = $('[data-msg]', el);
    const lk = CLP && CLP.lock();
    if (lk) msg.textContent = lk.why === 'locked' ? t('The owner locked this app.') + (lk.msg ? ' ' + lk.msg : '') : t('You were signed out. Type your PIN again.');
    else if (CLP && CLP.offlineLocked()) msg.textContent = t('Connect to the internet, then type your PIN.');
    const paint = () => { dots.innerHTML = Array.from({ length: Math.max(6, pin.length) }, (x, i) => '<i' + (i < pin.length ? ' class="is-on"' : '') + '></i>').join(''); };
    function tryPin() {
      if (busy || pin.length < 4) return;
      const wait = wrong.n >= 5 ? 30000 - (Date.now() - wrong.at) : 0;
      if (wait > 0) { msg.textContent = t('Too many tries. Wait {n} seconds.', { n: Math.ceil(wait / 1000) }); return; }
      busy = true; el.classList.add('is-busy'); msg.textContent = t('Checking…');
      if (CLP) { cloudPin(); return; }
      ST.login(pin).then(r => {
        busy = false; el.classList.remove('is-busy');
        if (r.ok) { store.set('st-wrong', { n: 0, at: 0 }); buzz(); el.classList.add('is-ok'); msg.textContent = t('Welcome, {n}', { n: r.person.name }); setTimeout(() => location.reload(), 350); return; }
        wrong = { n: wrong.n + 1, at: Date.now() }; store.set('st-wrong', wrong);
        pin = ''; paint(); buzz(); el.classList.remove('is-shake'); void el.offsetWidth; el.classList.add('is-shake');
        msg.textContent = t('Wrong PIN. Try again.');
      }, () => { busy = false; el.classList.remove('is-busy'); msg.textContent = t('Something went wrong. Try again.'); });
    }
    function cloudPin() {
      const ph = $('[data-phone]', el), phone = ph ? ph.value : '';
      const fail = m => { busy = false; el.classList.remove('is-busy'); pin = ''; paint(); buzz(); el.classList.remove('is-shake'); void el.offsetWidth; el.classList.add('is-shake'); msg.textContent = m; };
      if (String(phone).replace(/\D/g, '').length < 9) { busy = false; el.classList.remove('is-busy'); msg.textContent = t('Type your mobile number first'); if (ph) ph.focus(); return; }
      CLP.login(phone, pin).then(r => {
        if (!r.ok) return fail(r.error === 'offline' ? t('No internet. Connect, then try again.') : r.error === 'wait' ? t('Too many tries. Wait a little, then try again.') : r.error === 'locked' ? t('The owner locked this app.') : t('Wrong number or PIN. Try again.'));
        const role = { owner: 'owner', admin: 'owner', salesman: 'salesman', storekeeper: 'warehouse', review: 'review' }[r.person.role];
        if (!role) return fail(t('This app is not for your role.'));
        store.set('st-me', { name: r.person.name, role, token: '', p: '', at: Date.now(), srv: 0, cloud: 1 });
        busy = false; el.classList.remove('is-busy'); buzz(); el.classList.add('is-ok'); msg.textContent = t('Welcome, {n}', { n: r.person.name }); setTimeout(() => location.reload(), 350);
      }, () => fail(t('Something went wrong. Try again.')));
    }
    el.addEventListener('click', e => {
      const l = e.target.closest('[data-pl]'); if (l) { store.set('app-lang', l.dataset.pl); location.reload(); return; }
      const k = e.target.closest('[data-k]'); if (!k || busy) return;
      buzz();
      const x = k.dataset.k;
      if (x === 'del') pin = pin.slice(0, -1); else if (x === 'ok') { tryPin(); return; } else if (pin.length < 8) pin += x;
      paint();
      if (pin.length === 6 && !CLP) setTimeout(tryPin, 120);
    });
    paint();
    window.FT = { back: () => false };
  }

  /* ================= products: only the branch's own list ================= */
  const K = BR.keys;
  // { id, src, name, tile, items: [product] }; src 'bam' is a product with priced lines (Bait Al Maqdis or Modern Electric), 'fk' a website product
  const BCATS = [], FCATS = [];
  const P = [], byId = new Map();   // every product

  /* ---- Bait Al Maqdis and Modern Electric: every product has rows [part no., size, price or null] ---- */
  const DIR = ROWS ? BR.dir + '/' : '';
  if (ROWS) {
    window[BR.data].cats.forEach(c0 => {
      const c = { id: BR.cid + c0.id, src: 'bam', name: c0.name, tile: c0.cover ? DIR + c0.cover : '', secs: [], items: [] };
      const seen = {};   // two products may share a name (different photo or sizes): x tells them apart in the cart
      c0.secs.forEach(s => {
        c.secs.push(s.n);
        s.items.forEach(it => {
          const x = seen[it.n] = (seen[it.n] || 0) + 1;
          const o = { id: c.id + '/' + c.items.length, src: 'bam', c, sec: s.n, n: it.n, x: x - 1, img: it.img ? DIR + it.img : '', r: it.r, spec: (it.spec || []).map(x => DIR + x) };
          c.items.push(o); byId.set(o.id, o);
        });
      });
      if (!c.tile) c.tile = (c.items.find(o => o.img) || {}).img || '';
      c.lede = c0.lede || '';
      BCATS.push(c);
    });
    // the ranges a shop wants on top of its home screen (Bait Al Maqdis: SGS, then Kapusi), the rest as listed
    const FIRST = (BR.first || []).map(x => BR.cid + x), rank = c => { const i = FIRST.indexOf(c.id); return i < 0 ? FIRST.length + BCATS.indexOf(c) : i; };
    const at = new Map(BCATS.map(c => [c, rank(c)]));
    BCATS.sort((a, b) => at.get(a) - at.get(b));
  }

  /* ---- Fakhri Tools and Mabrook: the website's list; sizes, specs and material are chosen on the product ---- */
  const IMG = WEB && WEB.img ? WEB.img : 'p/';
  const MATS = [['Bronze', /bronze/i], ['Brass', /brass/i], ['Stainless', /\bS\.S\b|\bSS(?:3\d\d\w*)?\b|[Ss]tainless/], ['Carbon steel', /\bC\.S\b|\bCS\b|[Ff]orged [Ss]teel/], ['Cast iron', /\bC\.I\b|\bCI\b|[Cc]ast [Ii]ron/], ['Ductile iron', /\bD\.I\b|\bDI\b|[Dd]uctile/], ['Galvanised', /\bG\.I\b|\bGI\b|[Gg]alvani[sz]ed/], ['Mild steel', /\bM\.S\b|\bMS\b|[Mm]ild [Ss]teel/], ['Aluminium', /alumin/i], ['Rubber', /rubber|neoprene|EPDM|NBR/i], ['PVC', /\bPVC\b/], ['Acrylic', /acrylic/i]];
  function materialOf(name) {
    let best = null, at = 1e9;
    MATS.forEach(([m, r]) => { const k = String(name).search(r); if (k > -1 && k < at) { at = k; best = m; } });
    return best;
  }
  const raw = ROWS ? [] : (window.FT_CATS || []).filter(c => c && Array.isArray(c.items));
  // a broken download of the Fakhri Tools list never strands the app: go back to the packed one (once)
  if (!ROWS && !raw.length && N && N.resetData) { let tried = false; try { tried = !!sessionStorage.getItem('ft-reset'); sessionStorage.setItem('ft-reset', '1'); } catch (e) {} if (!tried) { N.resetData(); return; } }
  raw.forEach(c0 => {
    const c = { id: c0.slug, src: 'fk', slug: c0.slug, fam: c0.fam, name: c0.name, items: [] };
    c0.items.forEach((it, i) => {
      const o = { id: c0.slug + '/' + i, src: 'fk', c, n: it[0], specs: it[1] || [], size: it[2] || '', img: it[3] ? IMG + it[3] : '', matSet: it[4] || '' };
      o.mat = o.matSet && o.matSet !== 'Other' ? o.matSet : (materialOf(o.n) || '');
      o.group = materialOf(o.mat) || materialOf(o.n) || (o.mat ? o.mat.split(/[(,&]/)[0].trim() : '');
      c.items.push(o); byId.set(o.id, o);
    });
    c.tile = c0.cover ? IMG + c0.cover : (c.items.find(o => o.img) || {}).img || '';
    FCATS.push(c);
  });
  const CATS = ROWS ? BCATS : FCATS;
  CATS.forEach(c => c.items.forEach(o => P.push(o)));
  const isB = o => !!o && o.src === 'bam';
  const lb = l => l.src === 'bam';   // a cart line of a priced product (older Fakhri Tools lines have no src)
  const catBy = id => CATS.find(c => c.id === id);
  const shortCat = s => String(s).replace(/\s*\(.*\)\s*$/, '').trim();

  /* ---- Fakhri Tools sizes (same rules as the website's size picker) ---- */
  const LADDER = ['⅛"', '¼"', '⅜"', '½"', '¾"', '1"', '1¼"', '1½"', '2"', '2½"', '3"', '3½"', '4"', '5"', '6"', '8"', '10"', '12"', '14"', '16"', '18"', '20"', '22"', '24"', '26"', '28"', '30"', '32"', '34"', '36"', '40"', '42"', '48"'];
  const rung = x => LADDER.indexOf(x);
  const IN = '(\\d*[⅛¼⅜½¾]?"|\\d+\\/\\d+")';
  const RX_RANGE = new RegExp('^' + IN + ' – ' + IN + '$'), RX_PAIR = new RegExp('^' + IN + ' × ' + IN + ' – ' + IN + ' × ' + IN + '$'), RX_RANGEX = new RegExp('^' + IN + ' – ' + IN + ' × ' + IN + '$');
  function ladder(a, b, fam) {
    const i = rung(a), j = b === 'any' ? LADDER.length - 1 : rung(b);
    if (i < 0 || j < i) return null;
    return LADDER.slice(i, j + 1).filter(x => x !== '3½"' || fam === 'fittings' || x === a || x === b);
  }
  const SPEC = new Map();
  function sizeSpec(o) {
    if (SPEC.has(o.id)) return SPEC.get(o.id);
    let s = o.size || '', len = '', note = '', sp = null, m;
    const dot = s.split(' · ');
    if (dot.length > 1) { s = dot[0]; if (/–/.test(dot[1])) len = dot[1]; else note = dot[1]; }
    if (!s) sp = { t: 'text', hint: '' };
    else if (/ – any size$/.test(s)) { const l = ladder(s.split(' – ')[0], 'any', o.c.fam); if (l) sp = { t: 'sel', opts: l }; }
    else if ((m = s.match(RX_PAIR)) && m[1] === m[2] && m[3] === m[4]) { const l = ladder(m[1], m[3], o.c.fam); if (l) sp = { t: 'sel', opts: l }; }
    else if (m) {
      const L = ladder(m[1], m[3], o.c.fam), S = ladder(m[2], m[4], o.c.fam);
      if (L && S) sp = { t: 'pair', L, S, lt: rung(m[1]) > rung(m[2]) && rung(m[3]) > rung(m[4]) };
    }
    else if ((m = s.match(RX_RANGEX))) {
      const l = ladder(m[1], m[2], o.c.fam);
      if (l && rung(m[3]) > -1 && rung(m[3]) < rung(m[2])) sp = { t: 'sel', opts: l.concat(m[2] + ' × ' + m[3]) };
      else if (l) { sp = { t: 'sel', opts: l }; len = 'up to ' + m[3]; }
    }
    else if ((m = s.match(RX_RANGE))) { const l = ladder(m[1], m[2], o.c.fam); if (l) sp = { t: 'sel', opts: l }; }
    else if (/, | \/ /.test(s)) sp = { t: 'sel', opts: s.replace(/ bottom connection$/, '').split(/, | \/ /) };
    else if (!/–|TO/.test(s)) sp = { t: 'one', v: s };
    if (!sp) sp = { t: 'text', hint: s };
    sp.len = len; sp.note = note;
    SPEC.set(o.id, sp);
    return sp;
  }
  const CH = window.FT_CHOICES || { specOpts: c => [...new Set(c || [])], matOpts: x => ({ opts: x ? [x] : [], note: '', full: x || '' }) };
  const SPECS = new Map();
  const specOpts = o => { if (!SPECS.has(o.id)) SPECS.set(o.id, CH.specOpts(o.specs)); return SPECS.get(o.id); };
  const matOpts = o => CH.matOpts(o.mat);
  const hasChoices = o => { const sp = sizeSpec(o); return sp.t === 'sel' || sp.t === 'pair' || (sp.t === 'text' && !!o.size) || !!sp.len || specOpts(o).length > 1 || matOpts(o).opts.length > 1; };

  /* ================= the cart (one per branch; may hold products of both) =================
     Bait Al Maqdis product: { src: 'bam', k: category, n: product, x: which product of that name (left out for the first), c: part no., s: size, p: price when added, q }
     Fakhri Tools product:   { src: 'fk', k: category, n: product, m: material set, z: the product's size range, s: size, sp: [specs], mt: material, q } */
  let lines = store.get(K.list, []).filter(l => l && l.n && l.q > 0);
  let cust = store.get(K.cust, {});
  // customers' phone and address, kept on this phone: every placed order adds or updates them (a blank never wipes what is known)
  const CUSTF = ['person', 'phone', 'site'];
  const custKey = n => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();
  function custFind(name) { const k = custKey(name); return k ? store.get(K.saved, []).find(c => custKey(c.name) === k) || null : null; }
  function custRemember(c) {
    const name = String(c.name || '').trim().replace(/\s+/g, ' '); if (!name) return;
    const old = custFind(name) || {}; const z = { name: name };
    CUSTF.forEach(f => { const v = String(c[f] || '').trim(); z[f] = v || old[f] || ''; });
    const rest = store.get(K.saved, []).filter(x => custKey(x.name) !== custKey(name));
    rest.unshift(z); store.set(K.saved, rest.slice(0, 500)); VCUST = null;
  }
  // fills the empty boxes from what is known about this customer; true when something was filled
  function custFill(o) { const c = custFind(o.name); if (!c) return false; let did = false; CUSTF.forEach(f => { if (!String(o[f] || '').trim() && c[f]) { o[f] = c[f]; did = true; } }); return did; }
  const saveLines = () => { store.set(K.list, lines); updateBadge(); VDH.sync(); };
  const lineKey = l => lb(l) ? ['b', l.k, l.n, l.x || 0, l.c || '', l.s || ''].join('|') : ['f', l.k, l.n, l.m, l.z || '', l.s, (l.sp || []).join('¦'), l.mt || ''].join('|');
  // the product a line points at, or null when it left the catalogue
  function lineProduct(l) {
    const c = catBy(l.k);
    if (lb(l)) {
      if (!c) return null;
      const has = o => o.n === l.n && o.r.some(r => r[0] === (l.c || null) && r[1] === (l.s || null));
      return c.items.find(o => has(o) && o.x === (l.x || 0)) || c.items.find(has) || null;
    }
    const pool = c && c.src === 'fk' ? c.items : FCATS.reduce((a, x) => a.concat(x.items), []);
    const same = o => o.n === l.n && o.matSet === l.m && (l.z == null || o.size === l.z);   // older lines have no z
    return pool.find(same) || pool.find(o => o.n === l.n && o.matSet === l.m) || P.find(o => o.src === 'fk' && o.n === l.n && o.matSet === l.m) || P.find(o => o.src === 'fk' && o.n === l.n) || null;
  }
  const lineRow = (l, o) => o ? o.r.find(r => r[0] === (l.c || null) && r[1] === (l.s || null)) : null;
  // Bait Al Maqdis: today's price from the catalogue (orders keep the price they were placed with); Fakhri Tools: no price
  function linePrice(l, o) { if (!lb(l)) return null; const r = lineRow(l, o === undefined ? lineProduct(l) : o); return r ? r[2] : (l.p == null ? null : l.p); }
  // items, pieces, total of the priced ones, how many wait for a price, how many have a price
  function totals(ls, snap) {
    let items = ls.length, q = 0, sum = 0, ask = 0, priced = 0, b = 0;
    ls.forEach(l => { q += l.q; if (lb(l)) b++; const p = snap ? (lb(l) ? l.p : null) : linePrice(l); if (p == null) ask++; else { priced++; sum += p * l.q; } });
    return { items, q, sum: round2(sum), ask, priced, b };
  }
  // prices in the app are WITHOUT VAT; the order adds it once, on the whole priced amount
  const vatP = () => (BR && BR.vat) || 0;
  // in whole fils, the same way the office dashboard works it out: round(subtotal_fils * 5 / 100)
  const vatOf = sum => Math.round(Math.round(sum * 100) * vatP() / 100) / 100;
  const gross = sum => (Math.round(sum * 100) + Math.round(vatOf(sum) * 100)) / 100;
  // units: the quantity is always kept in pieces (stock, prices, the office); a line may be ordered in dozens or packets
  const PKW = { dozen: 'Dozen', pair: 'Pair', packet: 'Packet', box: 'Box', carton: 'Carton', bag: 'Bag', bundle: 'Bundle' };
  function packsOf(l) {
    if (!lb(l)) return [];
    const k = ST && ST.rowKey ? ST.rowKey(brandId, rawCat(l.k), l.n, l.s || '', l.c || '') : '';
    const m = (window.BAM_PACKS || {})[k] || {}, mine = (store.get(MYPK, {}) || {})[k] || {}, out = [['dozen', 12], ['pair', 2]];
    Object.keys(PKW).forEach(u => { const own = !(+m[u] > 1), n = +(own ? mine[u] : m[u]); if (u !== 'dozen' && u !== 'pair' && n > 1 && n <= 9999 && n === Math.floor(n)) out.push(own ? [u, n, 1] : [u, n]); });
    return out;
  }
  const MYPK = K.list.split('-')[0] + '-mypk';   // packet, box... sizes typed on this phone: rowKey -> { unit: pcs }
  // a size row before it is in the cart: every unit, with its size when known (0 = ask how many are inside)
  const rowL = (o, j) => ({ src: 'bam', k: o.c.id, n: o.n, c: o.r[j][0], s: o.r[j][1] });
  function rowUnits(o, j) {
    const known = packsOf(rowL(o, j)), out = known.slice();
    Object.keys(PKW).forEach(u => { if (!known.some(z => z[0] === u)) out.push([u, 0]); });
    return out;
  }
  const RU = {};   // the unit picked on each size row: id|j -> unit
  function teachPack(o, j, u, n) {
    const k = ST && ST.rowKey ? ST.rowKey(brandId, rawCat(o.c.id), o.n, o.r[j][1] || '', o.r[j][0] || '') : '';
    const all = store.get(MYPK, {}) || {}; all[k] = all[k] || {}; all[k][u] = n; store.set(MYPK, all);
  }
  // a line's unit counts only while its pieces are a whole number of that unit
  const pkOk = l => !!(l && l.pk && l.pk.per > 1 && l.q % l.pk.per === 0 && PKW[l.pk.u]);
  const perOf = l => pkOk(l) ? l.pk.per : 1;
  const pkN = l => l.q / l.pk.per;
  const pkEn = l => pkOk(l) ? nfmt(pkN(l)) + ' ' + PKW[l.pk.u] + (pkN(l) === 1 ? '' : 's') + ' of ' + l.pk.per : '';
  const pkTxt = l => pkOk(l) ? nfmt(pkN(l)) + ' ' + t(PKW[l.pk.u]) + ' (' + pcs(l.q) + ')' : '';
  // Bait Al Maqdis: how many of one size are in the cart
  const rowLine = (o, j) => { const r = o.r[j]; return lines.find(l => lb(l) && l.k === o.c.id && l.n === o.n && (l.x || 0) === o.x && (l.c || null) === r[0] && (l.s || null) === r[1]); };
  const qtyOf = (o, j) => { const l = rowLine(o, j); return l ? l.q : 0; };
  const qtyAll = o => isB(o) ? o.r.reduce((s, r, j) => s + qtyOf(o, j), 0) : lines.filter(l => !lb(l) && l.k === o.c.id && l.n === o.n && l.m === o.matSet && (l.z == null || l.z === o.size)).reduce((s, l) => s + l.q, 0);
  function setRowQty(o, j, q, pk, sure) {
    const r = o.r[j], l = rowLine(o, j), prev = l ? l.q : 0;
    q = Math.max(0, Math.min(99999, q | 0));
    if (!sure && q > prev && stockAsk(o, j, q, pk, prev)) return false;
    if (l && !q) lines.splice(lines.indexOf(l), 1);
    else if (l) { l.q = q; if (pk && q % pk.per === 0) l.pk = pk; else if (l.pk && q % l.pk.per) delete l.pk; }
    else if (q) { const nl = { src: 'bam', k: o.c.id, n: o.n, c: r[0], s: r[1], p: r[2], q }; if (o.x) nl.x = o.x; if (pk && q % pk.per === 0) nl.pk = pk; lines.push(nl); }
    saveLines(); paintItem(o); markDirty();
    return true;
  }
  function addFk(o, pick, q) {
    const l = { src: 'fk', k: o.c.id, n: o.n, m: o.matSet, z: o.size, s: pick.s, sp: pick.sp, mt: pick.mt, q };
    const ex = lines.find(x => lineKey(x) === lineKey(l));
    if (ex) ex.q = Math.min(99999, ex.q + q); else lines.push(l);
    saveLines(); paintItem(o); markDirty();
  }
  // the cart, checkout and order screens are drawn again when next shown; the one on screen now (under a sheet) straight away
  function markDirty() {
    ['cart', 'orders'].forEach(tb => (stacks[tb] || []).forEach(v => { v.dirty = true; }));
    const v = (tab === 'cart' || tab === 'orders') && top();
    if (v && v.refresh) { const y = v.el.scrollTop; v.refresh(); v.el.scrollTop = y; }
  }

  /* ---- Fakhri Tools: a line written out the website's way; anything not chosen reads "to confirm" ---- */
  function describe(l, o) {
    const sp = o ? sizeSpec(o) : { t: 'text' }, m = o ? matOpts(o) : { opts: l.m ? [l.m] : [], note: '', full: l.m || '' }, specs = o ? specOpts(o) : [];
    let size = '';
    if ((o && o.size) || (l.s && l.s !== '?')) {
      const [base, len] = String(l.s || '?').split(' · ');
      size = !base || base === '?' ? 'to confirm' + (o && o.size && sp.t !== 'one' ? ' (we offer ' + o.size.split(' · ')[0] + ')' : '') : base.replace(/\?/g, 'to confirm');
      if (len) size += ', length ' + len;
    }
    const sps = (l.sp || []).filter(x => x !== '?');   // "?" = Not sure: reads "to confirm (options)", like the size
    const spec = sps.length ? sps.join(', ') : specs.length === 1 ? specs[0] : specs.length ? 'to confirm' + (specs.length <= 6 ? ' (' + specs.join(' / ') + ')' : '') : '';
    const mat = !m.opts.length ? '' : m.opts.length === 1 ? (l.mt === '?' ? 'to confirm (' + m.full + ')' : m.full) : l.mt && m.opts.includes(l.mt) ? l.mt + (m.note ? ' (' + m.note + ')' : '') : 'to confirm (' + m.opts.join(' / ') + ')';
    return { size, spec, mat };
  }
  const groupOfLine = (l, o) => o ? o.c.name : ((catBy(l.k) || {}).name || '');
  // one line as a short description under its name, for the cart, orders and messages
  function lineSub(l, o, html) {
    if (lb(l)) { const x = [l.c, ts(l.s)].filter(Boolean).join(' · '); return html ? bd(x) : x; }
    const d = describe(l, o);
    if (!html) return [d.size && 'Size: ' + d.size, d.spec && 'Specs: ' + d.spec, d.mat && 'Material: ' + d.mat].filter(Boolean).join(' · ');
    const part = (k, v) => v ? '<span class="lp"><i>' + esc(t(k)) + '</i> ' + (/^to confirm/.test(v) ? '<u>' + esc(v) + '</u>' : esc(v)) + '</span>' : '';
    return part('Size', d.size) + part('Specs & ratings', d.spec) + part('Material', d.mat);
  }
  const lineImg = (l, o) => o ? o.img : '';
  const lineName = l => lb(l) ? tn(l.n) : l.n;

  /* ================= orders ================= */
  const getOrders = () => store.get(K.orders, []);
  const putOrders = list => store.set(K.orders, list.slice(0, 300));
  // a short code for the person who makes the order, so two salesmen never make the same number on the same day
  function whoCode() {
    const cp = CLOUD && CLOUD.signedIn() ? CLOUD.person() : null;
    if (cp && cp.id != null) return (String(cp.name || '').toUpperCase().replace(/[^A-Z]/g, '') + 'XXX').slice(0, 3) + String(cp.id).toUpperCase().padStart(2, '0') + String(CLOUD.dev ? CLOUD.dev() : '').replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() + '-';   // the server's person number and 2 letters of this phone: never the same for two people or two phones
    const me = STK && ST.session && ST.session(); if (!me || !me.name) return '';
    const nm = String(me.name), L = (nm.toUpperCase().replace(/[^A-Z]/g, '') + 'XXX').slice(0, 3);
    let h = 0; for (let i = 0; i < nm.length; i++) h = (h * 31 + nm.charCodeAt(i)) % 1296;
    return L + h.toString(36).toUpperCase().padStart(2, '0') + '-';
  }
  function nextOrderNo() {
    const d = new Date(Date.now() + 4 * 3600e3), p2 = n => String(n).padStart(2, '0');
    const OR = BR.order;
    const stamp = OR.date === 'ymd' ? d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) : p2(d.getUTCDate()) + p2(d.getUTCMonth() + 1) + String(d.getUTCFullYear()).slice(2);
    const pre = OR.pre + stamp + '-' + whoCode();
    const used = getOrders().map(o => o.no).concat(CLOUD && CLOUD.myNos ? CLOUD.myNos() : []).filter(no => no.indexOf(pre) === 0).map(no => ({ no }))   // also the numbers the office already has from this person (a new phone or a reinstall starts after them)
      .filter(o => o.no.indexOf(pre) === 0).map(o => +o.no.slice(pre.length) || 0), last = store.get(K.seq, {});
    const n = Math.max(used.length ? Math.max.apply(null, used) : 0, last.pre === pre ? +last.n || 0 : 0) + 1;   // a deleted order's number is not used again
    store.set(K.seq, { pre, n });
    return pre + String(n).padStart(OR.pad, '0');
  }
  const when2 = ms => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  // the order as text: for WhatsApp and "Copy order as text" (always English, the shop reads it)
  function orderText(x) {
    const c = x.cust || {}, out = [BR.name + ' - Order ' + x.no, 'Date: ' + when2(x.at)];
    if (c.name) out.push('Customer: ' + c.name);
    if (c.phone) out.push('Phone: ' + c.phone);
    if (c.site) out.push('Address: ' + c.site);
    if (c.delivery) out.push('Delivery: ' + (c.delivery === 'deliver' ? 'Deliver to the customer' : 'Customer collects from the ' + (BR.pickup || 'shop')));
    if (c.pay) out.push('Payment: ' + c.pay);
    if (c.by) out.push('Needed by: ' + c.by);
    if (c.person) out.push('Contact: ' + c.person);
    const items = x.lines.map((l, i) => {
      const o = lineProduct(l), num = (x.lines.length > 1 ? (i + 1) + '. ' : '');
      if (lb(l)) return num + l.n + '\n   ' + [l.c && BR.codeLabel ? BR.codeLabel + ': ' + l.c : l.c, l.s].filter(Boolean).concat(['Qty ' + nfmt(l.q) + ' pcs' + (pkOk(l) ? ' (' + pkEn(l) + (l.pk.s ? ', size to confirm' : '') + ')' : '') + (l.p != null ? ' x ' + money(l.p) + ' = ' + money(round2(l.p * l.q)) : ' - price on request')]).join(' · ');
      const d = describe(l, o);
      return [num + l.n, 'Group: ' + groupOfLine(l, o), d.size && 'Size: ' + d.size, d.spec && 'Specs & ratings: ' + d.spec, d.mat && 'Material: ' + d.mat, 'Quantity: ' + nfmt(l.q)].filter(Boolean).join('\n');
    });
    let tail = '';
    const tt = totals(x.lines, true);
    if (tt.priced) tail = '\n\n' + (vatP() ? 'Subtotal (without VAT): ' + money(tt.sum) + '\nVAT ' + vatP() + '%: ' + money(vatOf(tt.sum)) + '\nTotal with VAT: ' + money(gross(tt.sum)) : 'Total: ' + money(tt.sum)) + (tt.ask ? '\n' + tt.ask + (tt.ask === 1 ? ' item' : ' items') + ' on request, quoted separately.' : '');
    else tail = '\n\nPlease confirm price and stock.';
    return out.join('\n') + '\n\nItems (' + x.lines.length + '):\n\n' + items.join('\n\n') + tail + (c.note ? '\n\nNote: ' + c.note : '');
  }
  function pdfData(x) {
    const c = x.cust || {};
    return {
      no: x.no, at: x.at, cust: c, priced: x.lines.some(l => lb(l) && l.p != null), vat: vatP(), brand: BR.id, accent: BR.pdfAccent, dark: BR.pdfDark,
      rows: x.lines.map(l => {
        const o = lineProduct(l);
        if (lb(l)) return { src: 'bam', n: l.n, group: o ? o.c.name : ((catBy(l.k) || {}).name || ''), img: lineImg(l, o), code: l.c || '', size: l.s || '', q: l.q, p: l.p, pk: pkOk(l) ? { u: PKW[l.pk.u], n: pkN(l), per: l.pk.per, s: l.pk.s ? 1 : 0 } : null };
        const d = describe(l, o);
        return { src: 'fk', n: l.n, group: groupOfLine(l, o), img: lineImg(l, o), size: d.size, spec: d.spec, mat: d.mat, q: l.q, p: null };
      }),
      shop: { name: BR.full, short: BR.name, address: BR.address, city: BR.city, phone: BR.phone, mobile: BR.mobile || '', wa: BR.waShow, email: BR.email, logo: BR.pdfLogo, pickup: BR.pickup || 'shop', codeLabel: BR.codeLabel || '' },
      machine: orderMachine(x)
    };
  }
  // for the office's computer (the WhatsApp group helper): one hidden line "BAMDATA1:" + base64 of this JSON in the PDF
  function orderMachine(x) {
    if (brandId !== 'bam' || !BRANDS.bam) return null;
    const c = x.cust || {}, cu = {};
    ['name', 'person', 'phone', 'site', 'pay', 'delivery', 'note'].forEach(k => { if (c[k]) cu[k] = String(c[k]); });
    const key = l => lb(l) && ST && ST.rowKey ? ST.rowKey(brandId, rawCat(l.k), l.n, l.s || '', l.c || '') : '';
    return { t: 'order', no: x.no, id: x.id, at: new Date(x.at).toISOString(), sec: BR.id, by: ME ? ME.name : '', cust: cu,
      lines: x.lines.map(l => { const z = { k: key(l), c: l.c || '', n: l.n, s: l.s || '', q: +l.q || 0 }; if (lb(l) && l.p != null) z.p = +l.p; if (pkOk(l)) { z.pk = { u: l.pk.u, n: pkN(l), per: l.pk.per }; if (l.pk.s) z.pk.s = 1; } return z; }),
      total: x.total != null ? x.total : null, vat: x.total != null && vatP() ? vatOf(x.total) : null, gross: x.total != null && vatP() ? gross(x.total) : null, vatp: vatP() };
  }
  function payMachine(p) {
    if (brandId !== 'bam') return null;
    const ch = p.cheque || {};
    return { t: 'payment', no: p.no, at: new Date(p.at).toISOString(), cust: tidy(p.cust), amount: String(p.amount), method: p.method,
      cheque: p.method === 'cheque' ? { no: ch.no || '', bank: ch.bank || '', date: ch.date || '' } : null, ref: p.ref || '', by: p.by || '', note: p.note || '' };
  }
  let pdfBusy = false;
  // how: 'view' (open it), 'wa' (WhatsApp: the shop's chat for Fakhri Tools, choose a chat for Bait Al Maqdis) or 'share'
  async function orderPdf(x, how) {
    if (pdfBusy) return; pdfBusy = true;
    toast(t('Making the order form…'));
    try {
      const b64 = await window.FT_ORDER_PDF(pdfData(x));
      const name = 'Order-form-' + x.no + '.pdf', cap = BR.name + ' order ' + x.no + (x.cust && x.cust.name ? ' · ' + x.cust.name : '');
      window.__lastPdf = b64;
      if (N && how === 'view' && N.viewFile) N.viewFile(b64, name, 'application/pdf');
      else if (N && N.shareFile) N.shareFile(b64, name, 'application/pdf', how === 'wa' ? orderText(x) : cap, how === 'wa' ? (BR.wa || 'wa') : '');
      else webPdf(b64, name, cap, how === 'view');
      toast(t('Order form ready'));
    } catch (e) { toast(t('Could not make the order form. Try again.')); }
    pdfBusy = false;
  }
  // browser / iPhone: show the PDF, or hand it to the share menu (Safari needs a fresh tap if making it took long)
  function webPdf(b64, name, cap, view) {
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    if (window.FT_PDF_VIEW) return window.FT_PDF_VIEW(u8, name);   // a page that shows PDFs itself (the browser preview)
    const blob = new Blob([u8], { type: 'application/pdf' }), url = URL.createObjectURL(blob);
    let file = null; try { file = new File([u8], name, { type: 'application/pdf' }); } catch (e) {}
    const viaShare = () => navigator.share({ files: [file], title: cap }).catch(e => { if (e && e.name === 'NotAllowedError') toast(t('Order form ready'), t('Share'), viaShare, 12000); });
    if (!view && file && navigator.canShare && navigator.canShare({ files: [file] })) return viaShare();
    if (view && window.open(url, '_blank')) return;
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  const waLink = (digits, text) => 'https://wa.me/' + (digits || '') + '?text=' + encodeURIComponent(text);
  function phoneDigits(p) {
    let d = digits(p).replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('0')) d = '971' + d.slice(1);
    else if (/^5\d{8}$/.test(d)) d = '971' + d;
    return d.length >= 9 ? d : '';
  }
  function open(url) { if (N && N.open) N.open(url); else if (/^(tel|mailto|sms):/.test(url)) location.href = url; else window.open(url, '_blank'); }
  function copy(text, msg) {
    const done = () => toast(msg || t('Copied'));
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => oldCopy(text, done));
    else oldCopy(text, done);
  }
  function oldCopy(text, done) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} ta.remove(); done(); }

  /* ================= pieces of UI ================= */
  // a photo on white, fading in once loaded
  function photo(src, alt, extra) {
    return '<div class="ph' + (src ? ' is-loading' : ' ph--none') + (extra ? ' ' + extra : '') + '">' + (src ? '<img src="' + esc(src) + '" alt="' + esc(alt || '') + '" decoding="async" loading="lazy">' : '') + '</div>';
  }
  function wirePhotos(r) {
    $$('.ph img', r).forEach(img => {
      if (img.__wired) return; img.__wired = true;
      const done = () => { img.classList.add('is-in'); img.parentNode.classList.remove('is-loading'); };
      const fail = () => { const p = img.parentNode; if (!p) return; p.classList.remove('is-loading'); p.classList.add('ph--none'); img.remove(); };
      const again = () => { const src = img.getAttribute('src'); if (!src || img.__again) return fail(); img.__again = true; img.addEventListener('error', fail, { once: true }); setTimeout(() => { img.src = src + (src.indexOf('?') < 0 ? '?' : '&') + 'again=1'; }, 1200); };
      if (img.complete && img.naturalWidth) done();
      else {
        img.addEventListener('load', done, { once: true });
        if (img.complete && img.getAttribute('src')) again();
        else img.addEventListener('error', again, { once: true });
      }
    });
  }
  const bar = (title, right) => '<header class="bar"><button class="ib" data-back aria-label="' + esc(t('Back')) + '">' + I.back + '</button><div class="bar__t">' + esc(title) + '</div>' + (right || '') + '</header>';
  const pageHead = (title, right, backLabel) => '<header class="phead">' + (backLabel ? '<button class="phead__back" data-back>' + I.back + esc(backLabel) + '</button>' : '') + '<div class="phead__row"><h1>' + esc(title) + '</h1>' + (right || '') + '</div></header>';
  // minOne: the quantity cannot go below 1 here (Remove takes it away), so − is greyed out at 1
  function stepper(q, attrs, minOne) {
    return '<div class="st"' + (attrs || '') + '><button data-st="-1" aria-label="Less"' + (minOne && q <= 1 ? ' disabled' : '') + '>−</button><input inputmode="numeric" aria-label="Quantity" value="' + q + '"><button data-st="1" aria-label="More">+</button></div>';
  }
  function qtyBox(start, onChange) {
    let n = start;
    const el = h(stepper(n, '', true));
    const inp = $('input', el), less = $('[data-st="-1"]', el);
    const set = v => { n = Math.max(1, Math.min(99999, v)); inp.value = n; less.disabled = n <= 1; onChange && onChange(n); };
    el.addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (b) { set(n + +b.dataset.st); buzz(); } });
    inp.addEventListener('change', () => { const d = qtyIn(inp.value); set(d != null ? d : n); });
    inp.addEventListener('focus', () => inp.select());
    return { el, get: () => n, set };
  }
  function updateBadge(pop) {
    const b = $('#badge'); if (!b) return;
    const n = lines.length;
    b.hidden = !n; b.textContent = n > 99 ? '99+' : n;
    if (pop) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  }
  function flyToCart(src) {
    updateBadge(true); buzz();
    const tb = $('#tabs [data-tab="cart"]');
    if (!src || !tb || reduce || !src.getAttribute) return;
    const a = src.getBoundingClientRect(), tr = tb.getBoundingClientRect();
    if (!a.width) return;
    const s = Math.min(a.width, a.height, 140);
    const f = h('<div class="fly"><img src="' + esc(src.getAttribute('src') || '') + '" alt=""></div>');
    Object.assign(f.style, { left: (a.left + a.width / 2 - s / 2) + 'px', top: (a.top + a.height / 2 - s / 2) + 'px', width: s + 'px', height: s + 'px' });
    document.body.appendChild(f);
    const dx = tr.left + tr.width / 2 - (a.left + a.width / 2), dy = tr.top + 14 - (a.top + a.height / 2);
    f.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: 'translate(' + dx * .35 + 'px,' + (dy * .2 - 70) + 'px) scale(.7)', opacity: 1, offset: .4 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.12)', opacity: .5 }
    ], { duration: 720, easing: 'cubic-bezier(.5,0,.3,1)' }).onfinish = () => { f.remove(); updateBadge(true); };
  }

  /* ---- Bait Al Maqdis: price line on a card, and one size row with its price and Add ---- */
  function priceLine(o) {
    const ps = o.r.map(r => r[2]).filter(p => p != null);
    if (!ps.length) return '<span class="pl pl--ask">' + esc(t('Price on request')) + '</span>';
    const lo = Math.min.apply(null, ps), same = ps.length === o.r.length && ps.every(p => p === lo);
    return '<span class="pl">' + (same ? '' : '<i>' + esc(t('from')) + '</i> ') + money(lo) + '</span>';
  }
  const sizesLine = o => o.r.length > 1 ? cnt(o.r.length, 'size') : (ts(o.r[0][1]) || o.r[0][0] || '');
  function rowHTML(o, j) {
    const r = o.r[j], q = qtyOf(o, j);
    if (ROLE === 'warehouse') return '<div class="row row--wh" data-row="' + o.id + '|' + j + '"><div class="row__l"><b>' + bd(ts(r[1]) || r[0]) + '</b>' + (r[1] && r[0] ? '<small>' + bd(r[0]) + '</small>' : '') + stkTag(rowKeyOf(o, j)) + placeChip(rowKeyOf(o, j)) + '</div>' +
      '<div class="row__r"><button class="rcount" data-count="' + o.id + '|' + j + '">' + I.count + '<span>' + esc(t('Count')) + '</span></button></div></div>';
    return '<div class="row' + (q ? ' is-in' : '') + '" data-row="' + o.id + '|' + j + '"><div class="row__l"><b>' + bd(ts(r[1]) || r[0]) + '</b>' + (r[1] && r[0] ? '<small>' + bd(r[0]) + '</small>' : '') + (STK ? stkTag(rowKeyOf(o, j)) + placeChip(rowKeyOf(o, j)) + wantBtn(rowKeyOf(o, j)) : '') + (q ? '' : unitSel(o, j)) + '</div>' +
      '<div class="row__r"><span class="row__p">' + (r[2] != null ? money(r[2]) : '<em>' + esc(t('On request')) + '</em>') + '</span>' +
      (q ? rowStep(o, j) : '<span class="raddw"><input class="rqty" inputmode="numeric" pattern="[0-9]*" placeholder="' + esc(t('Qty')) + '" aria-label="' + esc(t('Quantity')) + '"><button class="radd" data-radd>+ ' + esc(t('Add')) + '</button></span>') + '</div></div>';
  }
  // Order in: pcs, Dozen (12), Pair (2), and Packet, Box, Carton, Bag, Bundle (with the size, or "..." to type it once)
  function unitSel(o, j) {
    const on = RU[o.id + '|' + j] || '';
    return '<label class="runit"><span>' + esc(t('Order in')) + '</span><select data-runit aria-label="' + esc(t('Order in')) + '"><option value=""' + (on ? '' : ' selected') + '>' + esc(t('pcs')) + '</option>' +
      rowUnits(o, j).map(z => '<option value="' + z[0] + '"' + (on === z[0] ? ' selected' : '') + '>' + esc(t(PKW[z[0]])) + (z[1] ? ' (' + z[1] + ' ' + esc(t('pcs')) + ')' : ' …') + '</option>').join('') + '</select></label>';
  }
  function rowStep(o, j) {
    const l = rowLine(o, j);
    if (!l || !pkOk(l)) return stepper(qtyOf(o, j)) + '<small class="row__pk">' + esc(t('pcs')) + '</small>';
    return stepper(pkN(l)) + '<small class="row__pk">' + esc(t(PKW[l.pk.u])) + ' = ' + esc(pcs(l.q)) + '</small>';
  }
  const qtyTag = o => { const q = qtyAll(o); return '<span class="qtag"' + (q ? '' : ' hidden') + '>' + (q ? esc(nfmt(q) + ' ' + t('in cart')) : '') + '</span>'; };
  // the card in a category: the front shows the product, a tap flips it over to every size with its price
  function flipCard(o, d) {
    const name = esc(tn(o.n));
    return '<div class="flip tile" style="animation-delay:' + d + 'ms" data-item="' + o.id + '">' +
      '<div class="flip__in">' +
        '<div class="face face--front" data-flip role="button" tabindex="0">' + photo(o.img, o.n) + qtyTag(o) + stkFront(o) + '<i class="selbox" aria-hidden="true">' + I.check + '</i>' +
          '<div class="face__t"><b>' + name + '</b><span class="face__s">' + bd(sizesLine(o)) + '</span>' + priceLine(o) + '</div>' +
          '<i class="flipi" aria-hidden="true">' + I.flip + '</i></div>' +
        '<div class="face face--back"><div class="back__h" data-flip><b>' + name + '</b><small class="back__close">' + esc(t('Tap the card to close')) + '</small><button class="flipi flipi--share" data-share1="' + o.id + '" aria-label="' + esc(t('Share')) + '">' + I.share + '</button><i class="flipi flipi--back">' + I.flip + '</i></div>' +
          '<div class="rows">' + o.r.map((r, j) => rowHTML(o, j)).join('') + '</div>' +
          (o.spec.length ? '<button class="specbtn" data-spec="' + o.id + '">' + I.zoom + esc(t('Spec sheet')) + '</button>' : '') +
        '</div>' +
      '</div></div>';
  }
  // the same sizes and prices in a sheet (from search and the cart)
  function itemSheet(o) {
    const body = h('<div data-item="' + o.id + '" class="isheet"><div class="shead">' + photo(o.img, o.n, 'ph--zoom') + '<div><small>' + esc(tn(o.c.name)) + ' · ' + esc(tn(o.sec)) + '</small><b>' + esc(tn(o.n)) + '</b>' + qtyTag(o) + '</div></div>' +
      '<div class="rows rows--sheet">' + o.r.map((r, j) => rowHTML(o, j)).join('') + '</div>' +
      (o.spec.length ? '<button class="specbtn" data-spec="' + o.id + '">' + I.zoom + esc(t('Spec sheet')) + '</button>' : '') +
      '<div class="prow2 sacts"><button class="btn btn--ghost" data-selone="' + o.id + '">' + I.select + '<span>' + esc(t(SEL.has(o.id) ? 'Chosen' : 'Choose')) + '</span></button>' +
        '<button class="btn btn--main" data-share1="' + o.id + '">' + I.share + esc(t('Share')) + '</button></div>' +
      '<button class="btn btn--ghost btn--full" data-go="c/' + o.c.id + '">' + esc(tn(o.c.name)) + ' ' + I.chev + '</button></div>');
    if (SEL.has(o.id)) $('[data-selone]', body).classList.add('is-on');
    const ph = $('.ph', body); ph.addEventListener('click', () => o.img && zoom(o.img));
    openSheet(body);
  }
  // after the cart changes, every place that shows this product shows the new quantities
  function paintItem(o) {
    $$('[data-item="' + o.id + '"]').forEach(box => {
      if (isB(o)) $$('.row', box).forEach(r => {
        const j = +r.dataset.row.split('|')[1];
        const ae = document.activeElement;
        if (ae && ae.tagName === 'INPUT' && r.contains(ae)) return;   // a quantity being typed
        const fresh = h(rowHTML(o, j)); r.replaceWith(fresh);
      });
      const tag = $('.qtag', box); if (tag) { const q = qtyAll(o); tag.hidden = !q; tag.textContent = q ? nfmt(q) + ' ' + t('in cart') : ''; }
      const add = $('.qadd', box); if (add) { const on = qtyAll(o) > 0; add.classList.toggle('is-in', on); add.innerHTML = on ? I.check : I.plus; }
    });
  }
  // size rows: + Add, the − / + stepper, or a typed quantity (anywhere on screen)
  document.addEventListener('click', e => {
    const row = e.target.closest('[data-row]'); if (!row) return;
    const [id, j] = row.dataset.row.split('|'), o = byId.get(id); if (!o) return;
    if (e.target.closest('[data-want]')) { e.stopPropagation(); const [id2, j2] = e.target.closest('[data-row]').dataset.row.split('|'), o2 = byId.get(id2); if (o2) wantSheet(o2, +j2); return; }
    if (e.target.closest('[data-runit]')) { e.stopPropagation(); return; }
    if (e.target.closest('[data-radd]')) {
      e.stopPropagation(); const qi = $('.rqty', row), want = qi ? qtyIn(qi.value) : null, n = want && want > 0 ? want : 1;
      const u = RU[id + '|' + j] || '', z = u ? packsOf(rowL(o, +j)).find(x => x[0] === u) : null;
      if (u && !z) { askPer(o, +j, u, () => { paintItem(o); const b = $('[data-row="' + id + '|' + j + '"] [data-radd]'); if (b) { const qi2 = $('.rqty', b.closest('[data-row]')); if (qi2) qi2.value = String(n); b.click(); } }); return; }
      const per = z ? z[1] : 1, max = Math.floor(99999 / per);
      if (n > max) { toast(t('Too many: at most {n}', { n: nfmt(max) + ' ' + (z ? t(PKW[u]) : t('pcs')) })); return; }
      if (!setRowQty(o, +j, n * per, z ? (z[2] ? { u, per, s: 1 } : { u, per }) : null)) return; flyToCart($('.ph img.is-in', row.closest('[data-item]') || document.body)); toast(t('Added to the cart'), t('Open cart'), () => switchTab('cart')); return; }
    const st = e.target.closest('[data-st]'); if (st) { e.stopPropagation(); buzz(); const l = rowLine(o, +j), per = l ? perOf(l) : 1; if (!setRowQty(o, +j, Math.min(Math.floor(99999 / per) * per, qtyOf(o, +j) + +st.dataset.st * per))) paintItem(o); }
  });
  // the unit picked before Add; a packet, box... with no known size asks how many are inside, once per product
  document.addEventListener('change', e => {
    const sel = e.target.closest && e.target.closest('[data-runit]'); if (!sel) return;
    const row = sel.closest('[data-row]'), id = row.dataset.row.split('|')[0], j = +row.dataset.row.split('|')[1], o = byId.get(id); if (!o) return;
    const u = sel.value; RU[id + '|' + j] = u; buzz();
    if (u && !packsOf(rowL(o, j)).some(x => x[0] === u)) askPer(o, j, u, () => paintItem(o), () => { RU[id + '|' + j] = ''; paintItem(o); });
  });
  function askPer(o, j, u, done, cancel) {
    const nm = t(PKW[u]), b = h('<div><h3>' + esc(t('How many pcs in one {u}?', { u: nm })) + '</h3><p class="sub">' + esc(o.n + (o.r[j][1] ? ' · ' + ts(o.r[j][1]) : '')) + '</p>' +
      '<input class="field" data-per inputmode="numeric" pattern="[0-9]*" placeholder="' + esc(t('For example 10')) + '"><p class="sub warn" data-perbad hidden>' + esc(t('Type a whole number from 2 to 9999')) + '</p>' +
      '<div class="prow2"><button class="btn btn--ghost" data-close>' + esc(t('Cancel')) + '</button><button class="btn btn--main" data-ok>' + esc(t('Save')) + '</button></div></div>');
    let ok = false;
    $('[data-ok]', b).onclick = () => {
      const v = String($('[data-per]', b).value || '').trim();
      if (!/^[0-9]+$/.test(v) || +v < 2 || +v > 9999) { $('[data-perbad]', b).hidden = false; return; }
      ok = true; teachPack(o, j, u, +v); closeSheet(); done();
    };
    $$('[data-close]', b).forEach(x => x.addEventListener('click', () => { if (!ok && cancel) cancel(); }));
    openSheet(b); setTimeout(() => { const f = $('[data-per]', b); if (f) f.focus(); }, 250);
  }
  document.addEventListener('change', e => {
    const row = e.target.closest('[data-row]'); if (!row || e.target.tagName !== 'INPUT' || e.target.classList.contains('rqty') || e.target.hasAttribute('data-per')) return;
    const [id, j] = row.dataset.row.split('|'), o = byId.get(id), d = qtyIn(e.target.value);
    e.target.blur();
    if (o) { const l = rowLine(o, +j), per = l ? perOf(l) : 1; if (!setRowQty(o, +j, d != null ? Math.min(Math.floor(99999 / per), d) * per : qtyOf(o, +j))) paintItem(o); }
  });
  document.addEventListener('focusin', e => { if (e.target.closest('.st') && e.target.tagName === 'INPUT') e.target.select(); });
  // a typed quantity + Enter adds it
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('rqty')) { e.preventDefault(); e.target.blur(); const b = $('[data-radd]', e.target.closest('[data-row]')); if (b) b.click(); } });

  // Preview mode: a tapped card turns over where it is, in its own place on the grid (the look from before 2.21). One at a time.
  function flipTo(card, on) {
    if (on === card.classList.contains('is-flipped')) return;
    clearTimeout(card.__flat);
    if (on) {
      const box = card.closest('.view') || document;
      $$('.flip.is-flipped', box).forEach(c => { if (c !== card) flipTo(c, false); });
      card.classList.add('is-3d'); void card.offsetWidth; card.classList.add('is-flipped');
    } else { card.classList.remove('is-flipped', 'is-big'); card.__flat = setTimeout(() => { if (!card.classList.contains('is-flipped')) card.classList.remove('is-3d'); }, 650); }
  }
  // two ways to use the product cards, chosen on each category page and kept per shop:
  // 'order' = a tapped card opens the product big, full screen (big boxes for the salesman); 'preview' = the card just turns over in place
  const MODE_KEY = K.list.split('-')[0] + '-mode';
  function cardMode() { let m = ''; try { m = localStorage.getItem(MODE_KEY) || ''; } catch (e) {} return m === 'preview' ? 'preview' : 'order'; }
  function setCardMode(m) { try { localStorage.setItem(MODE_KEY, m); } catch (e) {} }
  const bigView = () => !!VDH.focus && cardMode() === 'order';
  // the switch: one small button in a category's top bar, showing the mode it is in (eye = Preview, bag = Ordering)
  // the big two-way switch under a category's head, with words: Take order | Show customer
  const modeSeg = () => '<div class="mseg" role="group" aria-label="' + esc(t('Mode')) + '">' +
    '<button class="mseg__b' + (cardMode() === 'order' ? ' is-on' : '') + '" data-setmode="order" aria-pressed="' + (cardMode() === 'order') + '">' + I.bag + '<span>' + esc(t('Take order')) + '</span></button>' +
    '<button class="mseg__b' + (cardMode() === 'preview' ? ' is-on' : '') + '" data-setmode="preview" aria-pressed="' + (cardMode() === 'preview') + '">' + I.eye + '<span>' + esc(t('Show customer')) + '</span></button></div>';
  function paintMode() { document.documentElement.classList.toggle('is-preview', cardMode() === 'preview'); }
  paintMode();

  /* ---- Fakhri Tools: a product card (tap = product page, + = add) ---- */
  const fkCard = (o, d) => '<div class="pcard tile" style="animation-delay:' + d + 'ms" data-item="' + o.id + '" data-go="p/' + o.id + '" role="button" tabindex="0">' +
    '<button class="qadd' + (qtyAll(o) ? ' is-in' : '') + '" data-add="' + o.id + '" aria-label="' + esc(t('Add to cart')) + '">' + (qtyAll(o) ? I.check : I.plus) + '</button>' +
    photo(o.img, o.n) + '<div class="pcard__t"><b>' + esc(o.n) + '</b>' + (o.size ? '<span>' + bd(o.size.split(' · ')[0]) + '</span>' : '') + '</div></div>';
  // one row in search results and lists
  const openAttr = o => isB(o) ? 'data-sheet="' + o.id + '"' : 'data-go="p/' + o.id + '"';
  const pName = o => isB(o) ? tn(o.n) : o.n;
  const cName = c => c.src === 'bam' ? tn(c.name) : c.name;
  const catLabel = c => c.src === 'bam' ? tn(c.name) : shortCat(c.name);   // short name, for tiles and lists
  const prodRow = (o, mark) => '<button class="prow" ' + openAttr(o) + '>' + photo(o.img, o.n) +
    '<div class="prow__t"><small>' + esc(catLabel(o.c)) + '</small><b>' + (mark ? mark(pName(o)) : esc(pName(o))) + '</b>' +
    (isB(o) ? '<span>' + bd(sizesLine(o)) + ' · ' + priceLine(o) + '</span>' : (o.size ? '<span>' + bd(o.size.split(' · ')[0]) + '</span>' : '')) + '</div>' + (STK && isB(o) ? '<i class="stkr" data-s="' + frontState(o) + '"></i>' : '') + I.chev + '</button>';   // the stock dot: green, orange, red, without opening the product

  /* ================= views and tabs ================= */
  const stage = $('#stage');
  // the PDF catalogues packed in the app (Bait Al Maqdis): one per group (app/tools/bam_pdfs.cjs), or the list's own printed ones
  const PDFS = (ROWS && ((BR.pdfs && window[BR.pdfs]) || window[BR.data].pdfs) || []).map(p => ({
    id: p.id || '', file: p.file, cover: p.cover ? DIR + p.cover : '', title: p.title, n: p.n || 0, pages: p.pages || 0, mb: p.mb, sub: p.sub || ''
  }));
  const pdfOf = c => PDFS.find(p => p.id && BR.cid + p.id === c.id);
  // balances: only in the app, never on the public web app. The warehouse has the catalogue and its Stock tab; the owner has everything
  const TABS = ROLE === 'warehouse' ? ['home', 'wh'] : ['home'].concat(ROLE === 'owner' && STK ? ['wh'] : [], ['orders'], PDFS.length ? ['pdfs'] : [], WEB || REVIEW ? [] : ['bal'], ['cart']);
  const TAB_ICON = {
    home: '<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    orders: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18H6z"/><path d="M9 3v2h6V3M9 10h6M9 14h6"/></svg>',
    pdfs: '<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6"/><text x="7.4" y="17.6" font-size="5.2" font-weight="700" stroke="none" fill="currentColor" font-family="sans-serif">PDF</text></svg>',
    cart: '<svg viewBox="0 0 24 24"><path d="M3 4h2.5l2.2 11h10.6L20.5 7H7"/><circle cx="9.5" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/></svg>',
    bal: '<svg viewBox="0 0 24 24"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><path d="M4 7.5V18a2 2 0 0 0 2 2h14V8H6.5A2.5 2.5 0 0 1 4 5.5"/><circle cx="16" cy="14" r="1.3"/></svg>',
    wh: '<svg viewBox="0 0 24 24"><path d="M3 9.5 12 4l9 5.5V20H3z"/><path d="M7 20v-7h10v7M7 16.5h10"/></svg>'
  };
  const TAB_NAME = { home: 'Home', orders: 'Orders', pdfs: 'PDFs', bal: 'Balances', cart: 'Cart', wh: 'Stock' };
  $('#tabs').innerHTML = '<div class="tabs__in" style="grid-template-columns:repeat(' + TABS.length + ',1fr)">' + TABS.map(tb => '<button data-tab="' + tb + '"' + (tb === 'home' ? ' class="is-on"' : '') + '>' + TAB_ICON[tb] + '<span>' + esc(t(TAB_NAME[tb])) + '</span>' + (tb === 'cart' ? '<b id="badge" hidden>0</b>' : '') + '</button>').join('') +
    '<i id="tabInk" style="width:' + (100 / TABS.length) + '%"></i></div>';
  const stacks = {}; TABS.forEach(tb => { stacks[tb] = []; });
  let tab = 'home', busy = false;
  let vDismiss = () => false, vFab = () => {}, vOnClose = () => {}, vSearchFor = '';
  const VDH = { sync: () => {}, back: () => false, results: () => null, focus: null, num: () => {} };   // the voice driver's hooks (set up with the voice code)   // the voice mic button (set up further down) and a search to run that came from the voice list
  const top = () => { const st = stacks[tab]; return st ? st[st.length - 1] : null; };
  window.FT_ROUTE = () => { const v = top(); return v ? v.route : ''; }; window.FT_TOPEL = () => { const v = top(); return v ? v.el : null; };   // for the tests

  function build(route) {
    const [kind, a, b] = route.split('/');
    let v = null;
    if (kind === 'home') v = viewHome();
    else if (kind === 'c') v = viewCat(a);
    else if (kind === 'p') v = viewProduct(a + '/' + b);
    else if (kind === 'search') v = viewSearch();
    else if (kind === 'settings') v = viewSettings();
    else if (kind === 'cart') v = viewCart();
    else if (kind === 'checkout') v = viewCheckout();
    else if (kind === 'placed') v = viewPlaced(a);
    else if (kind === 'orders') v = viewOrders();
    else if (kind === 'order') v = viewOrder(a);
    else if (kind === 'pdfs' && TABS.indexOf('pdfs') >= 0) v = viewPdfs();
    else if (kind === 'bal') v = viewBal();
    else if (kind === 'vr') v = VDH.results();
    else if (STK && kind === 'wh') v = viewWh();
    else if (STK && kind === 'whin') v = viewWhIn();
    else if (STK && kind === 'whld') v = viewWhLoad();
    else if (STK && kind === 'whlow') v = viewWhLow(a);
    else if (STK && kind === 'whrack') v = viewWhRack(a ? decodeURIComponent(a) : '');
    else if (STK && kind === 'whlog') v = viewWhLog();
    else if (STK && kind === 'whday' && ROLE === 'owner') v = viewWhDay();
    else if (STK && kind === 'whppl' && ROLE === 'owner') v = viewWhPeople();
    else if (STK && kind === 'whlink' && ROLE === 'owner') v = viewWhLink();
    if (!v && STK && kind === 'wh') v = viewHome();
    if (!v) v = (kind === 'cart' || kind === 'orders' || kind === 'pdfs' || kind === 'bal') && stacks.cart ? viewCart() : viewHome();
    v.el.classList.add('view');
    v.route = route; v.el.dataset.route = route;
    wirePhotos(v.el);
    return v;
  }
  function show(v, on) { if(!on) vDismiss(v.el); v.el.style.visibility = on ? '' : 'hidden'; v.el.classList.toggle('is-under', !on); if (on && v.onShow) v.onShow(); if (!on && v.onHide) v.onHide(); if (on) { vFab(); VDH.num(); } }
  const rtl = () => root.dir === 'rtl';

  let fromImg = null;   // the photo that was tapped, for the zoom-into-place animation
  function go(route, opts = {}) {
    if (busy) return;
    const st = stacks[tab], prev = top();
    const v = build(route);
    stage.appendChild(v.el);
    st.push(v);
    saveRoutes();
    if (opts.instant || reduce) { if (prev) show(prev, false); show(v, true); fromImg = null; return; }
    busy = true;
    const hero = fromImg && $('[data-hero]', v.el);
    const ease = 'cubic-bezier(.16,1,.3,1)', dir = rtl() ? -1 : 1;
    let anim, prevAnim;
    if (hero && fromImg.isConnected) {
      anim = v.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' });
      flyHero(fromImg, hero);
      if (prev) prevAnim = prev.el.animate([{ opacity: 1, transform: 'none' }, { opacity: .2, transform: 'scale(.96)' }], { duration: 400, easing: ease, fill: 'forwards' });
    } else {
      anim = v.el.animate([{ transform: 'translateX(' + (100 * dir) + '%)' }, { transform: 'none' }], { duration: 440, easing: ease });
      if (prev) prevAnim = prev.el.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(' + (-26 * dir) + '%)', opacity: .35 }], { duration: 440, easing: ease, fill: 'forwards' });
    }
    show(v, true);
    fromImg = null;
    anim.onfinish = () => { busy = false; if (prev) { if (prevAnim) prevAnim.cancel(); show(prev, false); } };
  }
  function flyHero(src, dst) {
    const a = src.getBoundingClientRect(), img = $('img', dst);
    if (!img || !a.width) return;
    const g = h('<div class="ghost"><img src="' + esc(src.getAttribute('src')) + '" alt=""></div>');
    const r0 = getComputedStyle(src.closest('.ph') || src).borderRadius;
    Object.assign(g.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', borderRadius: r0 });
    $('img', g).style.padding = getComputedStyle(src).padding;
    document.body.appendChild(g);
    dst.style.visibility = 'hidden';
    requestAnimationFrame(() => {
      const b = dst.getBoundingClientRect(), ip = getComputedStyle(img).padding;
      const an = g.animate([
        { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', borderRadius: r0 },
        { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px', borderRadius: getComputedStyle(dst).borderRadius }
      ], { duration: 500, easing: 'cubic-bezier(.2,.9,.2,1)', fill: 'forwards' });
      $('img', g).animate([{ padding: getComputedStyle(src).padding }, { padding: ip }], { duration: 500, easing: 'cubic-bezier(.2,.9,.2,1)', fill: 'forwards' });
      an.onfinish = () => { dst.style.visibility = ''; const di = $('img', dst); if (di) { di.classList.add('is-in'); dst.classList.remove('is-loading'); } g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).onfinish = () => g.remove(); };
    });
  }
  function pop(instant) {
    const st = stacks[tab];
    if (st.length < 2 || busy) return false;
    const v = st.pop(), prev = top();
    saveRoutes();
    show(prev, true);
    if (prev.dirty && prev.refresh) prev.refresh();
    if (instant || reduce) { v.el.remove(); if (v.onHide) v.onHide(); return true; }
    busy = true;
    const ease = 'cubic-bezier(.16,1,.3,1)', dir = rtl() ? -1 : 1;
    prev.el.animate([{ transform: 'translateX(' + (-26 * dir) + '%)', opacity: .35 }, { transform: 'none', opacity: 1 }], { duration: 400, easing: ease });
    if (v.onHide) v.onHide();
    v.el.animate([{ transform: 'none' }, { transform: 'translateX(' + (100 * dir) + '%)' }], { duration: 400, easing: ease }).onfinish = () => { v.el.remove(); busy = false; };
    return true;
  }
  // drop every screen above the first in a tab, with no animation
  function resetTab(tb) { const st = stacks[tb]; while (st.length > 1) { const v = st.pop(); v.el.remove(); } }
  function switchTab(tb, route) {
    if (busy || !stacks[tb]) return;
    { const tt = $('#toast'); if (tt && tb !== tab) { tt.classList.remove('is-on'); clearTimeout(toastT); } }   // a message from the last screen does not stay over the next one
    $$('#tabs [data-tab]').forEach(b => b.classList.toggle('is-on', b.dataset.tab === tb));
    $('#tabInk').style.transform = 'translateX(' + (TABS.indexOf(tb) * 100 * (rtl() ? -1 : 1)) + '%)';
    if (tb === tab && !route) {
      const st = stacks[tab];
      if (st.length > 1) { while (st.length > 2) { const v = st.splice(st.length - 2, 1)[0]; v.el.remove(); } pop(); }
      else if (st[0]) { st[0].el.scrollTo({ top: 0, behavior: 'smooth' }); if (st[0].onRetap) st[0].onRetap(); }
      return;
    }
    const was = top();
    tab = tb;
    if (!stacks[tb].length) { const v = build(tb); stage.appendChild(v.el); stacks[tb].push(v); }
    const v = top();
    if (was && was !== v) show(was, false);
    show(v, true);
    if (v.dirty && v.refresh) v.refresh();
    if (!reduce) v.el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.16,1,.3,1)' });
    saveRoutes();
    if (route) go(route);
  }
  function saveRoutes() { try { sessionStorage.setItem('ft-routes', JSON.stringify({ brand: brandId, tab, st: Object.fromEntries(TABS.map(tb => [tb, stacks[tb].map(v => v.route)])) })); } catch (e) {} }

  // Android back button: close what is open, then step back, then go Home; false = leave the app
  function back() {
    if (window.FT_SCAN_BACK && window.FT_SCAN_BACK()) return true;
    if (STK && WH3D_BACK && WH3D_BACK()) return true;
    if (!$('#zoom').hidden) { closeZoom(); return true; }
    if (!$('#sheet').hidden) { if (sheetBack) { const f = sheetBack; sheetBack = null; f(); } else closeSheet(); return true; }
    if (VDH.back()) return true;
    if (busy) return true;
    if (vDismiss(top() && top().el)) return true;
    const fl = $('.flip.is-flipped', top() && top().el); if (fl) { flipTo(fl, false); return true; }
    if (selecting || SEL.size) { endSelect(); return true; }
    if (pop()) return true;
    if (tab !== 'home') { switchTab('home'); return true; }
    return false;
  }

  // one tap handler for everything
  document.addEventListener('click', e => {
    const tg = e.target;
    // choosing and sending products, and a group's catalogue
    if (tg.closest('[data-selmode]')) { setSelecting(!selecting); buzz(); return; }
    if (tg.closest('[data-selx]')) { endSelect(); return; }
    if (tg.closest('[data-selshare]')) { const its = [...SEL].map(id => byId.get(id)).filter(Boolean); if (its.length) shareSheet(its, true); return; }
    const s1 = tg.closest('[data-share1]');
    if (s1) { e.stopPropagation(); const o = byId.get(s1.dataset.share1); if (o) shareSheet([o], false); return; }
    const so = tg.closest('[data-selone]');
    if (so) { const o = byId.get(so.dataset.selone); if (o) { toggleSel(o); const on = SEL.has(o.id); so.classList.toggle('is-on', on); $('span', so).textContent = t(on ? 'Chosen' : 'Choose'); buzz(); } return; }
    const ps = tg.closest('[data-pdfsheet]');
    if (ps) { const p = PDFS.find(x => x.id === ps.dataset.pdfsheet); if (p) pdfSheet(p); return; }
    const add = tg.closest('[data-add]');
    if (add) { e.stopPropagation(); quickAdd(byId.get(add.dataset.add), add); return; }
    const sh = tg.closest('[data-sheet]');
    if (sh) { const o = byId.get(sh.dataset.sheet); if (o) { if (bigView() && isB(o)) VDH.focus(o); else itemSheet(o); } return; }
    const sp = tg.closest('[data-spec]');
    if (sp) { const o = byId.get(sp.dataset.spec); if (o) zoom(o.spec[0]); return; }
    const goEl = tg.closest('[data-go]');
    if (goEl) {
      fromImg = $('.ph img.is-in', goEl) || null;
      if (goEl.closest('#sheet')) { closeSheet(); fromImg = null; }
      const r = goEl.dataset.go;
      if (r === 'search' || r.indexOf('c/') === 0 || r.indexOf('p/') === 0 || r === 'settings') { if (tab !== 'home') { switchTab('home'); setTimeout(() => go(r), 360); return; } }
      go(r); return;
    }
    if (tg.closest('[data-back]')) { back(); return; }
    const tb = tg.closest('[data-tab]');
    if (tb) { switchTab(tb.dataset.tab); return; }
    if (tg.closest('[data-lang]')) { setLang(lang === 'ar' ? 'en' : 'ar'); return; }
    const ext = tg.closest('[data-open]');
    if (ext) { open(ext.dataset.open); return; }
  });
  function setLang(l) { store.set('app-lang', l); saveRoutes(); try { sessionStorage.setItem('ft-reload', '1'); } catch (e) {} location.reload(); }
  const langPill = () => !(WEB && WEB.brand) || lang === 'ar' ? '<button class="langpill" data-lang>' + (lang === 'ar' ? 'English' : 'عربي') + '</button>' : '';

  /* ================= HOME ================= */
  // a category tile: a product photo on white with the name under it, for both companies
  function catTile(c, i) {
    const d = Math.min(i, 14) * 28;
    return '<button class="ctile ctile--fk tile" style="animation-delay:' + d + 'ms" data-cat data-go="c/' + c.id + '">' + photo(c.tile, c.name) + '<b>' + esc(catLabel(c)) + '</b></button>';
  }
  // the branch's logo at the top of Home: Bait Al Maqdis with its tag line, the others as they are
  function heroLogo() {
    if (BAM || (APP && BRANDS.bam && BR.logo === BRANDS.bam.logo)) return '<img class="hero__logo hero__logo--bam" src="bam/logo.png" alt="Bait Al Maqdis">';
    if (brandId === 'fakhri') return '<img class="hero__logo hero__logo--fk" src="' + fkLogo() + '" alt="Fakhri Tools &amp; Workshop Materials Trading LLC">';
    return '<span class="hero__plate hero__plate--' + brandId + '"><img class="hero__logo hero__logo--' + brandId + '" src="' + esc(BR.logo) + '" alt="' + esc(BR.full) + '"></span>';
  }
  /* Bait Al Maqdis home: the logo with the shop's numbers, search, its top ranges big, the PDF catalogues, then every group */
  // the top of Home: Settings, the language (or, in the main app, who is using the phone), then the three sections
  function homeTop() {
    return '<div class="home__top"><button class="ib ib--soft" data-go="settings" aria-label="' + esc(t('Settings')) + '">' + I.gear + '</button>' +
      (ME ? '<button class="mechip" data-go="settings"><i>' + esc(initials(ME.name)) + '</i><span>' + esc(ME.name) + '<small>' + esc(t(ROLE_NAME[ROLE])) + '</small></span></button>' : langPill()) + '</div>' +
      secBar() + (ROLE === 'warehouse' ? '<p class="wk-hint">' + I.count + '<span>' + esc(t('Tap a product, then Count')) + '</span></p>' : '');
  }
  function viewHomeRows() {
    const top = (BR.first || []).map(x => catBy(BR.cid + x)).filter(Boolean), rest = CATS.filter(c => top.indexOf(c) < 0);
    const parts = P.reduce((a, o) => a + o.r.length, 0);
    const feat = (c, i) => '<button class="fcard tile" style="animation-delay:' + (60 + i * 70) + 'ms" data-cat data-go="c/' + c.id + '">' +
      '<span class="fcard__t"><small>' + esc(t('Top range')) + '</small><b>' + esc(catLabel(c)) + '</b><span>' + esc(cnt(c.items.length, 'product')) + ' · ' + esc(cnt(c.secs.length, 'section')) + '</span>' +
      '<em>' + esc(t('Open')) + I.chev + '</em></span>' + photo(c.tile, c.name) + '</button>';
    const tile = (c, i) => '<button class="btile tile" style="animation-delay:' + (Math.min(i, 12) * 30 + 120) + 'ms" data-cat data-go="c/' + c.id + '">' + photo(c.tile, c.name) +
      '<span class="btile__t"><b>' + esc(catLabel(c)) + '</b><span>' + esc(cnt(c.items.length, 'product')) + '</span></span></button>';
    const el = h('<section class="home home--rows">' +
      homeTop() +
      '<div class="bhero tile">' + heroLogo() +
        '<div class="bstats"><div><b>' + nfmt(P.length) + '</b><span>' + esc(t('Products')) + '</span></div><div><b>' + nfmt(CATS.length) + '</b><span>' + esc(t('Ranges')) + '</span></div><div><b>' + nfmt(parts) + '</b><span>' + esc(t('Part numbers')) + '</span></div></div></div>' +
      '<button class="searchbox searchbox--big" data-go="search">' + I.search + '<span>' + esc(t('Search {n} products', { n: nfmt(P.length) })) + '</span>' + micBtn() + '</button>' +
      (top.length ? '<h2 class="bh">' + esc(t('Top ranges')) + '</h2><div class="feat">' + top.map(feat).join('') + '</div>' : '') +
      '<h2 class="bh">' + esc(t(top.length ? 'More ranges' : 'All categories')) + '<span>' + nfmt(rest.length) + '</span></h2>' +
      '<div class="bgrid">' + rest.map(tile).join('') + '</div>' +
      '<p class="foot">' + esc(BR.full) + (N && N.version ? '<br>' + esc(t('App version')) + ' ' + esc(N.version()) : '') + '</p>' +
      '</section>');
    return { el };
  }
  function viewHome() {
    if (BAM) return viewHomeRows();
    const el = h('<section class="home">' +
      homeTop() +
      '<div class="hero">' + heroLogo() + '</div>' +
      '<button class="searchbox" data-go="search">' + I.search + '<span>' + esc(t('Search {n} products', { n: nfmt(P.length) })) + '</span>' + micBtn() + '</button>' +
      '<h2 class="sech">' + I.dots + '<span>' + esc(t('Product')) + ' <em>' + esc(t('Categories')) + '</em></span></h2>' +
      '<div class="cats">' + CATS.map(catTile).join('') + '</div>' +
      '<p class="foot">' + esc(BR.full) + (N && N.version ? '<br>' + esc(t('App version')) + ' ' + esc(N.version()) : '') + '</p>' +
      '</section>');
    return { el };
  }

  /* ================= ONE CATEGORY ================= */
  function viewCat(id) {
    const c = catBy(id);
    if (!c) return null;
    const CB = c.src === 'bam';
    const groups = CB ? c.secs : [...new Set(c.items.map(o => o.group).filter(Boolean))];
    const gOf = o => CB ? o.sec : o.group;
    const gName = g => CB ? tn(g) : g;
    let cur = '';
    const pdf = CB ? pdfOf(c) : null;
    const el = h('<section class="' + (CB ? 'catv' : '') + '">' + bar(cName(c), '<button class="ib" data-go="search" aria-label="' + esc(t('Search')) + '">' + I.search + '</button>' +
        (CB ? (ROLE === 'warehouse' ? '' : '<button class="ib ib--sel" data-selmode aria-label="' + esc(t('Select')) + '">' + I.select + '</button>') : '')) +
      (CB ? '<div class="chead">' + photo(c.tile, c.name) + '<div class="chead__t"><b>' + esc(cnt(c.items.length, 'product')) + '</b><span data-modehint>' + esc(t(cardMode() === 'order' ? 'Tap a card to open it big' : 'Tap a card to see the prices')) + '</span></div>' +
        (pdf ? '<button class="chead__pdf" data-pdfsheet="' + esc(pdf.id) + '">' + I.pdf + '<span>' + esc(t('Catalogue')) + '</span></button>' : '') + '</div>' +
        (ROLE === 'warehouse' ? '' : modeSeg()) : '') +
      (groups.length > 1 ? '<div class="chips">' + [''].concat(groups).map(g => '<button class="chip' + (g === cur ? ' is-on' : '') + '" data-g="' + esc(g) + '">' + esc(g ? gName(g) : t('All')) + ' <b>' + (g ? c.items.filter(o => gOf(o) === g).length : c.items.length) + '</b></button>').join('') + '</div>' : '') +
      '<div class="view__pad">' + (CB ? '' : '<p class="hint">' + esc(cnt(c.items.length, 'product')) + '</p>') + '<div id="grid"></div></div></section>');
    const v = { el };
    function fill() {
      const g = $('#grid', el), list = c.items.filter(o => !cur || gOf(o) === cur);
      let html = '', last = null, i = 0;
      list.forEach(o => {
        if (CB && !cur && groups.length > 1 && o.sec !== last) { if (last !== null) html += '</div>'; html += '<h3 class="gsec">' + esc(tn(o.sec)) + '</h3><div class="pgrid">'; last = o.sec; }
        else if (last === null) { html += '<div class="pgrid">'; last = ''; }
        html += CB ? flipCard(o, Math.min(i, 8) * 40) : fkCard(o, Math.min(i, 8) * 40);
        i++;
      });
      g.innerHTML = html + '</div>';
      wirePhotos(g);
      if (CB) paintSel(g);
    }
    fill();
    el.addEventListener('click', e => {
      const ch = e.target.closest('.chip[data-g]');
      if (ch) { cur = ch.dataset.g; $$('.chip', el).forEach(x => x.classList.toggle('is-on', x === ch)); fill(); el.scrollTo({ top: 0 }); ch.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); return; }
      if (e.target.closest('[data-share1]')) return;   // the share button on the back of a card (the tap handler below)
      const mb = e.target.closest('[data-setmode]');
      if (mb) {
        const m = mb.dataset.setmode; if (m === cardMode()) return;
        buzz(); setCardMode(m); paintMode();
        $$('.mseg').forEach(x => { x.outerHTML = modeSeg(); });
        $$('[data-modehint]').forEach(x => { x.textContent = t(m === 'order' ? 'Tap a card to open it big' : 'Tap a card to see the prices'); });
        $$('.flip.is-flipped').forEach(x => flipTo(x, false));
        toast(t(m === 'order' ? 'Ordering: a tapped card opens big' : 'Preview: a tapped card turns over in place'));
        return;
      }
      // choosing products to send: a tap picks or drops the card instead of turning it over
      if (CB && (selecting || held)) {
        const card = e.target.closest('.flip');
        if (card && !held) { const o = byId.get(card.dataset.item); if (o) { toggleSel(o); buzz(); } }
        held = false; return;
      }
      // a tap anywhere on a card turns it (the big card closes the same way), except on its buttons and boxes
      const card = e.target.closest('.flip');
      if (card && !e.target.closest('button,input,a,.st,[data-spec],[data-share1]')) { const o = byId.get(card.dataset.item); buzz(); if (bigView() && o) VDH.focus(o); else flipTo(card, !card.classList.contains('is-flipped')); }
    });
    // a long press on a card starts choosing products to send, with that one chosen
    let held = false, hold = null, hx = 0, hy = 0;
    if (CB) {
      el.addEventListener('touchstart', e => {
        const card = e.target.closest('.flip'); if (!card || card.classList.contains('is-flipped') || e.touches.length > 1) return;
        hx = e.touches[0].clientX; hy = e.touches[0].clientY; clearTimeout(hold);
        hold = setTimeout(() => { hold = null; const o = byId.get(card.dataset.item); if (!o) return; held = true; if (!selecting) setSelecting(true); if (!SEL.has(o.id)) toggleSel(o); buzz(); }, 480);
      }, { passive: true });
      el.addEventListener('touchmove', e => { if (hold && (Math.abs(e.touches[0].clientX - hx) > 10 || Math.abs(e.touches[0].clientY - hy) > 10)) { clearTimeout(hold); hold = null; } }, { passive: true });
      el.addEventListener('touchend', () => { if (hold) { clearTimeout(hold); hold = null; } if (held) setTimeout(() => { held = false; }, 400); }, { passive: true });
      el.addEventListener('contextmenu', e => { if (e.target.closest('.flip')) e.preventDefault(); });
    }
    v.refresh = () => { c.items.forEach(paintItemQuiet); paintSel(el); v.dirty = false; };
    v.onShow = () => paintSel(el);
    return v;
  }
  function paintItemQuiet(o) { if ($('[data-item="' + o.id + '"]')) paintItem(o); }

  /* ================= ONE PRODUCT (Fakhri Tools) ================= */
  const WM = BR.wm ? '<img class="wm" src="' + BR.wm + '" alt="" aria-hidden="true" draggable="false">' : '';   // Fakhri Tools marks its own photos
  function viewProduct(id) {
    const o = byId.get(id);
    if (!o || isB(o)) return null;
    const sibs = o.c.items.filter(x => x !== o);
    const el = h('<section class="pview">' + bar(o.n) +
      '<div class="phero"><div data-hero class="ph-wrap">' + photo(o.img, o.n) + '</div>' + (o.img ? WM + '<button class="phero__zoom" data-zoom aria-label="Zoom">' + I.zoom + '</button>' : '') + '</div>' +
      '<div class="pbody" data-item="' + o.id + '">' +
        '<button class="crumb" data-go="c/' + o.c.id + '">' + esc(catLabel(o.c)) + ' ' + I.chev + '</button>' +
        '<h1>' + esc(o.n) + '</h1>' +
        '<div id="pk"></div>' +
        (ROLE === 'warehouse' ? '' : '<div class="addrow"><div id="qty"></div><button class="btn btn--main" id="addBtn">' + I.plus + esc(t('Add to cart')) + '</button></div>') + fkStockHTML(o) +
        (sibs.length ? '<h3 class="rail__h">' + esc(t('More in this category')) + '</h3><div class="rail">' + sibs.slice(0, 12).map(x => '<button class="mini" data-go="p/' + x.id + '">' + photo(x.img, x.n) + '<b>' + esc(x.n) + '</b></button>').join('') + '</div>' : '') +
      '</div></section>');
    const v = { el };
    const pk = picker(o); $('#pk', el).appendChild(pk.el);
    if (ROLE === 'warehouse') { $('#pk', el).hidden = true; return v; }
    const q = qtyBox(1); $('#qty', el).replaceWith(q.el);
    $('#addBtn', el).addEventListener('click', () => {
      if (!pk.check()) return;
      addFk(o, pk.read(), q.get());
      flyToCart($('.phero .ph img', el));
      toast(t('Added to the cart'), t('Open cart'), () => switchTab('cart'));
      pk.reset(); q.set(1);
    });
    const z = $('[data-zoom]', el); if (z) z.addEventListener('click', () => zoom(o.img));
    $('.phero .ph', el).addEventListener('click', () => o.img && zoom(o.img));
    return v;
  }

  /* choice buttons, same rules as the website's product window: one size, any specs & ratings, one material.
     Anything left open is sent as "to confirm". */
  function picker(o, cur) {
    const sp = sizeSpec(o), specs = specOpts(o), m = matOpts(o);
    const el = h('<div class="pk"></div>');
    let s = sp.t === 'one' ? sp.v : '', a = '', b = '', sps = new Set(specs.length === 1 ? specs : []), mt = '';
    const hdr = (x, y) => '<div class="pk__h"><b>' + esc(t(x)) + '</b>' + (y ? '<span>' + esc(t(y)) + '</span>' : '') + '</div>';
    const chip = (row, val, on, extra) => '<button class="sz' + (on ? ' is-on' : '') + (extra || '') + '" data-row2="' + row + '" data-v="' + esc(val) + '">' + (val === '?' ? esc(t('Not sure')) : bd(val)) + '</button>';
    function draw() {
      let x = '';
      if (sp.t === 'one') x = '<div class="pkg">' + hdr('Size') + '<div class="sizes">' + chip('one', sp.v, true) + '</div></div>';
      else if (sp.t === 'sel') x = '<div class="pkg" data-g="size">' + hdr('Size', 'choose one') + '<div class="sizes">' + sp.opts.map(val => chip('s', val, s === val)).join('') + chip('s', '?', s === '?', ' sz--ask') + '</div></div>';
      else if (sp.t === 'pair') {
        const lim = sp.lt && a && a !== '?' ? rung(a) : 99;
        x = '<div class="pkg" data-g="size">' + hdr('Size', sp.lt ? 'big end, then small end' : 'both ends') +
          '<p class="pk__sub">' + (sp.lt ? 'Big end' : 'First end') + '</p><div class="sizes">' + sp.L.map(val => chip('a', val, a === val)).join('') + chip('a', '?', a === '?', ' sz--ask') + '</div>' +
          '<p class="pk__sub">' + (sp.lt ? 'Small end' : 'Second end') + '</p><div class="sizes">' + sp.S.map(val => chip('b', val, b === val, sp.lt && rung(val) >= lim ? ' is-off' : '')).join('') + chip('b', '?', b === '?', ' sz--ask') + '</div></div>';
      } else if (o.size || sp.len) x = '<div class="pkg">' + hdr('Size', sp.hint ? 'we offer ' + sp.hint : '') + '<input class="field" data-t maxlength="40" placeholder="' + esc(sp.hint ? 'Type the size (' + sp.hint + ')' : 'Size, if the customer knows it') + '"></div>';
      if (sp.len) x += '<p class="pk__sub">Length</p><input class="field" data-len maxlength="30" placeholder="Length (' + esc(sp.len) + ')">';
      if (sp.note) x += '<p class="note">' + esc(sp.note) + '</p>';
      if (specs.length) x += '<div class="pkg" data-g="specs">' + hdr('Specs & ratings', specs.length > 1 ? 'tap the ones you need' : '') + '<div class="sizes">' + specs.map(val => chip('sp', val, sps.has(val))).join('') + (specs.length > 1 ? chip('sp', '?', sps.has('?'), ' sz--ask') : '') + '</div></div>';
      if (m.opts.length) x += '<div class="pkg" data-g="mat">' + hdr('Material', m.opts.length > 1 ? 'choose one' : '') + '<div class="sizes">' + (m.opts.length > 1 ? m.opts.map(val => chip('mt', val, mt === val)).join('') : '<button class="sz' + (mt !== '?' ? ' is-on' : '') + '" data-row2="mt" data-v="' + esc(m.opts[0]) + '">' + esc(m.full) + '</button>') + chip('mt', '?', mt === '?', ' sz--ask') + '</div>' + (m.note && m.opts.length > 1 ? '<p class="pk__n">' + esc(m.note) + '</p>' : '') + '</div>';
      const keep = { tx: $('[data-t]', el) && $('[data-t]', el).value, len: $('[data-len]', el) && $('[data-len]', el).value };
      el.innerHTML = x;
      if (keep.tx && $('[data-t]', el)) $('[data-t]', el).value = keep.tx;
      if (keep.len && $('[data-len]', el)) $('[data-len]', el).value = keep.len;
    }
    el.addEventListener('click', e => {
      const c = e.target.closest('.sz'); if (!c) return;
      const row = c.dataset.row2, val = c.dataset.v;
      if (row === 'one') return;
      if (row === 's') s = s === val ? '' : val;
      else if (row === 'a') { a = a === val ? '' : val; if (sp.lt && a && a !== '?' && b && b !== '?' && rung(b) >= rung(a)) b = ''; }
      else if (row === 'b') b = b === val ? '' : val;
      else if (row === 'sp') { if (sps.has(val)) sps.delete(val); else { if (val === '?') sps.clear(); else sps.delete('?'); sps.add(val); } }   // "Not sure" or specs, not both
      else if (row === 'mt') mt = m.opts.length > 1 ? (mt === val ? '' : val) : val === '?' && mt !== '?' ? '?' : '';   // one material: it, or Not sure
      buzz(); draw();
    });
    if (cur) {
      const [base, len] = String(cur.s || '').split(' · ');
      if (sp.t === 'sel' && (sp.opts.includes(base) || base === '?')) s = base;
      if (sp.t === 'pair' && base) { const [x, y] = base === '?' ? ['?', '?'] : base.split(' × '); a = x || ''; b = y || ''; }
      sps = new Set((cur.sp || []).filter(val => val === '?' ? specs.length > 1 : specs.includes(val)));
      mt = (m.opts.length > 1 && m.opts.includes(cur.mt)) || (cur.mt === '?' && m.opts.length) ? cur.mt : '';
      draw();
      const tx = $('[data-t]', el); if (tx && base && base !== '?') tx.value = base;
      const l = $('[data-len]', el); if (l && len) l.value = len;
    } else draw();
    function read() {
      let size = '';
      if (sp.t === 'one') size = sp.v;
      else if (sp.t === 'sel') size = s || (o.size ? '?' : '');
      else if (sp.t === 'pair') size = !a && !b ? '?' : (a === '?' || !a) && (b === '?' || !b) ? '?' : (sp.L.length === 1 ? sp.L[0] : a || '?') + ' × ' + (b || '?');
      else { const tx = $('[data-t]', el); size = (tx ? tx.value.replace(/[|·¦]/g, ' ').trim() : '') || (o.size ? '?' : ''); }
      const l = $('[data-len]', el), len = l ? l.value.replace(/[|·¦]/g, ' ').trim() : '';
      if (len) size = (size || '?') + ' · ' + len;
      return { s: size, sp: specs.filter(val => sps.has(val)).concat(sps.has('?') ? ['?'] : []), mt: m.opts.length > 1 || mt === '?' ? mt : '' };
    }
    // like the website: a size, the specs and the material (when there are several) need a pick or "Not sure" first
    function check() {
      const miss = (sp.t === 'sel' && !s) || (sp.t === 'pair' && (a === '?' ? false : !(sp.L.length === 1 || a) || !b)) ? 'size' : specs.length > 1 && !sps.size ? 'specs' : m.opts.length > 1 && !mt ? 'mat' : '';
      if (!miss) return true;
      const g = $('[data-g="' + miss + '"]', el);
      if (g) { g.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (!reduce) g.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'none' }], { duration: 300 }); g.classList.remove('is-miss'); void g.offsetWidth; g.classList.add('is-miss'); }
      buzz();
      toast(t({ size: 'Choose a size, or tap Not sure', specs: 'Choose the specs & ratings, or tap Not sure', mat: 'Choose a material, or tap Not sure' }[miss]));
      return false;
    }
    function reset() { s = sp.t === 'one' ? sp.v : ''; a = ''; b = ''; mt = ''; sps = new Set(specs.length === 1 ? specs : []); const tx = $('[data-t]', el); if (tx) tx.value = ''; const l = $('[data-len]', el); if (l) l.value = ''; draw(); }
    return { el, read, reset, check };
  }
  // the + on a Fakhri Tools card: one-size products go straight in, others ask for the choices first
  function quickAdd(o, btn) {
    if (!o) return;
    const card = btn.closest('.pcard');
    if (!hasChoices(o)) {
      addFk(o, picker(o).read(), 1);
      flyToCart(card && $('.ph img', card));
      toast(t('Added to the cart'), t('Open cart'), () => switchTab('cart'));
      return;
    }
    const pk = picker(o), q = qtyBox(1);
    const body = h('<div><div class="shead">' + photo(o.img, o.n) + '<div><small>' + esc(catLabel(o.c)) + '</small><b>' + esc(o.n) + '</b></div></div><div id="spk"></div>' +
      '<div class="addrow"><div id="sq"></div><button class="btn btn--main" id="sadd">' + I.plus + esc(t('Add to cart')) + '</button></div>' +
      '<button class="btn btn--ghost btn--full" style="margin-top:10px" data-go="p/' + o.id + '">' + esc(t('See full details')) + '</button></div>');
    $('#spk', body).appendChild(pk.el); $('#sq', body).replaceWith(q.el);
    $('#sadd', body).addEventListener('click', () => {
      if (!pk.check()) return;
      addFk(o, pk.read(), q.get());
      const src = card && $('.ph img', card);
      closeSheet();
      setTimeout(() => flyToCart(src), 120);
      toast(t('Added to the cart'), t('Open cart'), () => switchTab('cart'));
    });
    openSheet(body);
  }

  /* ================= SEARCH ================= */
  const FRAC = [['1-1/2', '1½'], ['1 1/2', '1½'], ['1-1/4', '1¼'], ['1 1/4', '1¼'], ['2-1/2', '2½'], ['2 1/2', '2½'], ['3-1/2', '3½'], ['1/2', '½'], ['3/4', '¾'], ['1/4', '¼'], ['3/8', '⅜'], ['1/8', '⅛']];
  function norm(s) {
    s = ' ' + digits(s).toLowerCase() + ' ';
    FRAC.forEach(([a, b]) => { s = s.split(a).join(b); });
    return s.replace(/(\d[½¼¾⅜⅛]?|[½¼¾⅜⅛])\s*(?:inch|in|'')(?=\W)/g, '$1"')
      .replace(/\bs\.s\.?/g, 'ss').replace(/\bc\.s\.?/g, 'cs').replace(/\bg\.i\.?/g, 'gi').replace(/\bm\.s\.?/g, 'ms').replace(/\bc\.i\.?/g, 'ci').replace(/\bd\.i\.?/g, 'di')
      .replace(/\bss\s?(304|316)l?\b/g, 'ss $1').replace(/(\d)\s*#/g, '$1 lb').replace(/\bnrv\b/g, 'non return check')
      .replace(/stainless( steel)?/g, 'stainless ss').replace(/carbon steel/g, 'carbon cs').replace(/galvani[sz]ed/g, 'galvanised gi').replace(/mild steel/g, 'mild ms').replace(/cast iron/g, 'cast ci').replace(/ductile( iron)?/g, 'ductile di')
      .replace(/(\d)\s*mm\b/g, '$1mm').replace(/[^\w"½¼¾⅜⅛؀-ۿ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const codeN = s => digits(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const HAY = new Map();
  function hay(o) {
    if (HAY.has(o.id)) return HAY.get(o.id);
    let x;
    if (isB(o)) {
      const ar = tn(o.n) !== o.n ? tn(o.n) : (BAR_[o.n] || BLOW[o.n.toLowerCase()] || '');
      x = { name: norm(o.n + ' ' + ar).split(' '), rest: norm([o.sec, o.c.name, BAR_[o.sec] || '', BAR_[o.c.name] || ''].join(' ')).split(' '),
        codes: o.r.map(r => codeN(r[0])).filter(Boolean), sizes: new Set(o.r.map(r => norm(r[1] || '').replace(/\s/g, '')).filter(Boolean)), raw: o.r.map(r => norm(r[1] || '')).join(' ') };
    } else {
      const sp = sizeSpec(o);
      x = { name: norm(o.n).split(' '), rest: norm([o.mat, o.specs.join(' '), o.c.name].join(' ')).split(' '), codes: [],
        sizes: new Set((sp.t === 'sel' ? sp.opts : sp.t === 'pair' ? sp.L.concat(sp.S) : sp.t === 'one' ? [sp.v] : []).map(z => z.replace(/\s/g, ''))), raw: o.size.replace(/\s/g, '') };
    }
    HAY.set(o.id, x); return x;
  }
  function search(q) {
    const toks = norm(q).split(' ').filter(Boolean), qc = codeN(q);
    if (!toks.length) return [];
    const out = [];
    P.forEach((o, idx) => {
      const hh = hay(o); let score = 0;
      if (qc.length >= 3 && hh.codes.some(c => c === qc)) { out.push({ o, score: 100, idx }); return; }
      if (qc.length >= 3 && hh.codes.some(c => c.indexOf(qc) === 0)) { out.push({ o, score: 50, idx }); return; }
      for (const tk of toks) {
        const isSize = /^\d+[½¼¾⅜⅛]?"$|^[½¼¾⅜⅛]"$/.test(tk);
        if (isSize) { if (hh.sizes.has(tk) || hh.raw.includes(tk)) { score += 1; continue; } return; }
        if (hh.name.some(w => w.startsWith(tk))) score += 3;
        else if (hh.rest.some(w => w.startsWith(tk))) score += 1;
        else if (/^\d+$/.test(tk) && (hh.sizes.has(tk + '"') || hh.raw.includes(tk))) score += 1;
        else if (hh.raw.includes(tk)) score += 1;
        else return;
      }
      out.push({ o, score, idx });
    });
    return out.sort((x, y) => y.score - x.score || x.idx - y.idx).map(x => x.o);
  }
  // typing mistakes ("camlok", "flang", "hamer"): a word one or two letters off still counts
  function near(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 99;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function fuzzy(q) {
    const toks = norm(q).split(' ').filter(Boolean);
    if (!toks.length || toks.every(tk => tk.length < 4)) return [];
    return P.filter(o => {
      const hh = hay(o), words = hh.name.concat(hh.rest);
      return toks.every(tk => tk.length < 4 ? words.some(w => w.startsWith(tk)) || hh.raw.includes(tk) : words.some(w => w.startsWith(tk) || near(tk, w.slice(0, tk.length + 1)) <= (tk.length > 6 ? 2 : 1) || near(tk, w) <= (tk.length > 6 ? 2 : 1)));
    });
  }
  let recentQ = store.get(K.searches, []);
  function viewSearch() {
    const el = h('<section><div class="sbar"><button class="ib" data-back aria-label="' + esc(t('Back')) + '">' + I.back + '</button><label class="sfield">' + I.search + '<input type="search" enterkeyhint="search" autocomplete="off" placeholder="' + esc(t(ROWS ? 'Search products, sizes or part numbers' : 'Search products or sizes')) + '"><button class="ib" data-clear aria-label="' + esc(t('Clear')) + '" hidden>' + I.x + '</button>' + micBtn('search') + '</label></div><div class="view__pad" id="sres"></div></section>');
    const v = { el }, inp = $('input', el), res = $('#sres', el), clr = $('[data-clear]', el);
    let tm = null;
    function idle() {
      res.innerHTML = (recentQ.length ? '<div class="h-sec"><h2>' + esc(t('Recent')) + '</h2><button data-clr>' + esc(t('Clear')) + '</button></div><div class="sugg">' + recentQ.map(s => '<button class="chip" data-q="' + esc(s) + '">' + esc(s) + '</button>').join('') + '</div>' : '') +
        '<div class="h-sec"><h2>' + esc(t('Jump to a category')) + '</h2></div><div class="plist">' + CATS.map(c => '<button class="prow" data-go="c/' + c.id + '">' + photo(c.tile, c.name) + '<div class="prow__t"><b>' + esc(catLabel(c)) + '</b><span>' + esc(cnt(c.items.length, 'product')) + '</span></div>' + I.chev + '</button>').join('') + '</div>';
      wirePhotos(res);
    }
    function remember(q) { recentQ = [q].concat(recentQ.filter(x => x.toLowerCase() !== q.toLowerCase())).slice(0, 8); store.set(K.searches, recentQ); }
    function run(rem) {
      const q = inp.value.trim();
      clr.hidden = !q;
      if (!q) return idle();
      let r = search(q), fz = false; if (typeof window.FTVoiceSearch === 'function') r = window.FTVoiceSearch(q, r);
      if (!r.length) { r = fuzzy(q); fz = r.length > 0; }
      const toks = q.toLowerCase().split(/\s+/).filter(x => x.length > 0).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const rx = toks.length ? new RegExp('(' + toks.join('|') + ')', 'gi') : null;
      const mark = s => {
        s = String(s); if (!rx || fz) return esc(s);
        let out = '', at = 0;
        s.replace(rx, (m, g, i) => { out += esc(s.slice(at, i)) + '<mark>' + esc(m) + '</mark>'; at = i + m.length; return m; });
        return out + esc(s.slice(at));
      };
      res.innerHTML = '<p class="scount">' + (r.length ? esc(fz ? t('{n} with a similar spelling', { n: cnt(r.length, 'product') }) : t('{n} found', { n: cnt(r.length, 'product') })) : '') + '</p>' + (r.length ? '<div class="plist">' + r.slice(0, 150).map(o => prodRow(o, mark)).join('') + '</div>' :
        '<div class="empty">' + I.search.replace('<svg', '<svg width="56" height="56"') + '<b>' + esc(t('Nothing found for "{q}"', { q })) + '</b>' + esc(t('Try a shorter word or a part number.')) + '</div>');
      wirePhotos(res);
      if (rem && r.length) remember(q);
    }
    inp.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => run(false), 120); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { run(true); inp.blur(); } });
    res.addEventListener('click', e => {
      const c = e.target.closest('[data-q]'); if (c) { inp.value = c.dataset.q; run(true); return; }
      if (e.target.closest('[data-clr]')) { recentQ = []; store.set(K.searches, []); idle(); return; }
      if (e.target.closest('[data-go],[data-sheet]') && inp.value.trim()) remember(inp.value.trim());
    });
    clr.addEventListener('click', e => { e.preventDefault(); inp.value = ''; run(false); inp.focus(); });
    el.addEventListener('scroll', () => { if (document.activeElement === inp) inp.blur(); }, { passive: true });
    if (vSearchFor) { inp.value = vSearchFor; vSearchFor = ''; }
    run(false);
    v.onShow = () => { if (!inp.value) setTimeout(() => { if ($('#sheet').hidden && top() === v && !inp.value) inp.focus(); }, 360); };
    return v;
  }

  /* ================= SETTINGS ================= */
  function when(ms) {
    const d = (Date.now() - ms) / 1000;
    if (d < 90) return t('just now');
    if (d < 3600) return Math.round(d / 60) + ' min ago';
    if (d < 86400) return Math.round(d / 3600) + ' h ago';
    return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }
  function catalogueBox() {
    const kv = [[t('Products'), cnt(P.length, 'product') + ' · ' + CATS.length + ' ' + (lang === 'ar' ? 'فئة' : 'categories')]];
    if (ROWS) kv.push([t('Prices'), t('Prices are packed in the app. New prices come with an app update.')]);
    else {
      const ch = N && N.lastChange ? +N.lastChange() : 0, ck = N && N.lastCheck ? +N.lastCheck() : 0;
      kv.push([t('Product list'), N ? (ch ? t('Updated from the website {w}', { w: when(ch) }) : t('As packed in the app')) : t('Always the newest from the website')]);
      if (N) kv.push([t('Last check'), ck ? when(ck) : t('Not yet')]);
      kv.push([t('Prices'), t(BR.wa ? 'Prices are not shown. The shop confirms prices on WhatsApp.' : 'Prices are not shown. The shop confirms them.')]);
    }
    return '<div class="kv">' + kv.map(r => '<div><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>').join('') + '</div>' +
      (FCATS.length ? '<button class="btn btn--ghost btn--full" style="margin-top:12px" id="syncBtn">' + I.sync + esc(t('Check for new products')) + '</button>' : '');
  }
  // the person's own month on this phone: orders, their value, payments collected
  function myMonth() {
    if (!ME || ROLE === 'warehouse') return '';
    const d = new Date(), from = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    const os = getOrders().filter(o => o.at >= from && o.st !== 'deleted' && !o.cancelled);
    const val = os.reduce((a, o) => a + (+o.total || 0), 0);
    const ps = PAYS.filter(p => p.at >= from && (!p.by || p.by === ME.name));
    const paid = ps.reduce((a, p) => a + (+p.amount || 0), 0);
    const cell = (n, l) => '<div><b>' + bd(n) + '</b><small>' + esc(l) + '</small></div>';
    return '<div class="mymonth"><p>' + esc(t('This month on this phone')) + '</p><div class="mymonth__g">' +
      cell(nfmt(os.length), t('Orders')) + cell('AED ' + nfmt(Math.round(val)), t('Order value')) + cell('AED ' + nfmt(Math.round(paid)), t('Payments collected')) + '</div></div>';
  }
  function viewSettings() {
    const el = h('<section>' + bar(t('Settings')) + '<div class="view__pad">' +
      (ME ? '<h3 class="slab">' + esc(t('You')) + '</h3><div class="mebox"><i>' + esc(initials(ME.name)) + '</i><span><b>' + esc(ME.name) + '</b><small>' + esc(t(ROLE_NAME[ROLE])) + '</small></span><button class="btn btn--ghost" data-logout>' + esc(t('Log out')) + '</button></div>' + myMonth() +
        '<div class="wk-net" data-net></div>' : '') +
      (LOCK ? '' : '<h3 class="slab">' + esc(t(APP ? 'Section' : 'Branch')) + '</h3><div class="blist">' + (APP ? SECS : Object.keys(BRANDS)).map(id => branchCard(id, id === brandId)).join('') + '</div>') +
      '<h3 class="slab">' + esc(t('Language')) + '</h3><div class="segs' + (APP ? ' segs--4' : '') + '">' + (APP ? [['en', 'English'], ['ar', 'العربية'], ['hi', 'हिन्दी'], ['ur', 'اردو']] : [['en', 'English'], ['ar', 'العربية']]).map(l => '<button class="seg' + (LANG === l[0] ? ' is-on' : '') + '" data-setlang="' + l[0] + '">' + l[1] + '</button>').join('') + '</div>' +
      (APP ? '<p class="hint">' + esc(t('Hindi and Urdu are used on the PIN, stock and warehouse screens and for reading out; the rest is in English.')) + '</p>' : '') +
      (CLOUD && ROLE === 'salesman' ? '<h3 class="slab">' + esc(t('Location at work')) + '</h3><div class="segs"><button class="seg' + (CLOUD.loc() === 'yes' ? ' is-on' : '') + '" data-setloc="yes">' + esc(t('On')) + '</button><button class="seg' + (CLOUD.loc() !== 'yes' ? ' is-on' : '') + '" data-setloc="no">' + esc(t('Off')) + '</button></div>' : '') +
      '<h3 class="slab">' + esc(t('Look')) + '</h3><div class="segs">' + ['light', 'dark'].map(th => '<button class="seg seg--th' + (theme === th ? ' is-on' : '') + '" data-settheme="' + th + '">' + (th === 'light' ? I.sun : I.moon) + esc(t(th === 'light' ? 'Light' : 'Dark')) + '</button>').join('') + '</div>' +
      '<h3 class="slab">' + esc(t('Products')) + '</h3><div id="catBox">' + catalogueBox() + '</div>' +
      '<p class="foot">' + esc(BR.full) + '<br>' + esc(BR.address) + [[BR.phone, BR.mobile, BR.email].filter(Boolean).join(' · ')].filter(Boolean).map(x => '<br>' + esc(x)).join('') + (N && N.version ? '<br>' + esc(t('App version')) + ' ' + esc(N.version()) : '') + '</p>' +
      '</div></section>');
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-brand]');
      if (b && b.dataset.brand !== brandId) {
        // ask first: a slip of the finger in Settings would restart the app as another shop
        const to = BRANDS[b.dataset.brand];
        if (APP) { buzz(); setBrand(to.id); return; }   // a section of the same shop: no question
        confirmSheet(t('Switch to {b}?', { b: to.name }), t('The app icon, name, colours and order form change to {b}. Each branch keeps its own cart and orders.', { b: to.name }), t('Switch'), () => { buzz(); setBrand(to.id); });
        return;
      }
      const l = e.target.closest('[data-setlang]'); if (l && l.dataset.setlang !== LANG) setLang(l.dataset.setlang);
      const sl = e.target.closest('[data-setloc]');
      if (sl && CLOUD) { if (sl.dataset.setloc === 'yes' && CLOUD.loc() !== 'yes') locSheet(() => $$('[data-setloc]', el).forEach(z => z.classList.toggle('is-on', z.dataset.setloc === CLOUD.loc()))); else { CLOUD.setLoc(sl.dataset.setloc); $$('[data-setloc]', el).forEach(z => z.classList.toggle('is-on', z.dataset.setloc === CLOUD.loc())); } return; }
      if (e.target.closest('[data-logout]')) confirmSheet(t('Log out?'), t('The next person types their own PIN. Orders and stock changes stay on the phone.'), t('Log out'), () => { ST.logout(); if (CLOUD) CLOUD.logout().then(() => location.reload()); else location.reload(); });
      const th = e.target.closest('[data-settheme]');
      if (th && th.dataset.settheme !== theme) { setTheme(th.dataset.settheme); $$('[data-settheme]', el).forEach(b => b.classList.toggle('is-on', b.dataset.settheme === theme)); buzz(); }
    });
    return { el, onShow() { const cb = $('#catBox', el); if (cb && !$('.spin', cb)) cb.innerHTML = catalogueBox(); } };
  }

  // the cart line's unit buttons: Pieces, Dozen, and any packet size the office has set for this product
  function unitRow(l, i) {
    const ps = packsOf(l); if (!ps.length) return '';
    const on = pkOk(l) ? l.pk.u : '';
    return '<div class="line__u" data-lu="' + i + '"><span>' + esc(t('Order in')) + '</span><button data-u=""' + (on ? '' : ' class="is-on"') + '>' + esc(t('pcs')) + '</button>' +
      ps.map(z => '<button data-u="' + z[0] + '"' + (on === z[0] ? ' class="is-on"' : '') + '>' + esc(t(PKW[z[0]])) + (z[0] === 'dozen' || z[0] === 'pair' ? '' : ' <i>' + z[1] + '</i>') + '</button>').join('') +
      (on ? '<b>= ' + esc(pcs(l.q)) + '</b>' : '') + '</div>';
  }

  /* ================= CART ================= */
  function viewCart() {
    const el = h('<section></section>');
    const v = { el };
    function draw() {
      const tt = totals(lines), mixed = tt.b > 0;
      el.innerHTML = pageHead(t('Cart'), lines.length ? '<button class="ib ib--soft" data-clearall aria-label="' + esc(t('Empty cart')) + '">' + I.trash + '</button>' : '') + '<div class="view__pad">' +
        (lines.length ? '<div class="lines">' + lines.map((l, i) => {
          const o = lineProduct(l), p = linePrice(l, o);
          return '<div class="line" data-i="' + i + '">' + photo(lineImg(l, o), l.n) +
            '<div class="line__t"' + (o ? ' ' + openAttr(o) : '') + '><b>' + esc(lineName(l)) + '</b><span class="line__s">' + lineSub(l, o, true) + '</span>' +
              (mixed ? '<span class="line__p">' + (p != null ? money(p) + (l.q > 1 ? ' <i>× ' + nfmt(l.q) + ' = ' + money(round2(p * l.q)) + '</i>' : '') : '<em>' + esc(t('Price on request')) + '</em>') + '</span>' : '') +
              (o ? '' : '<span class="line__s warn">' + esc(t('No longer in the catalogue')) + '</span>') + cartStk(l) + '</div>' +
            '<div class="line__bot">' + stepper(l.q / perOf(l), ' data-lq="' + i + '"', true) + '<span class="line__links">' + (!lb(l) && o && hasChoices(o) ? '<button data-chg="' + i + '">' + esc(t('Change')) + '</button>' : '') + '<button data-del="' + i + '">' + esc(t('Remove')) + '</button></span></div>' + unitRow(l, i) + '</div>';
        }).join('') + '</div>' +
        '<div class="card sum">' + sumRows(tt) + cartShort() +
          '<button class="btn btn--main btn--full" data-checkout>' + esc(t('Proceed to checkout')) + '</button>' +
          '<button class="btn btn--ghost btn--full" data-clearall>' + esc(t('Empty cart')) + '</button></div>'
        : '<div class="empty">' + I.cartBig.replace('<svg', '<svg width="60" height="60"') + '<b>' + esc(t('Your cart is empty')) + '</b>' + esc(t('Add products, then place the order from here.')) + '<br><br><button class="btn btn--main" data-tab="home">' + esc(t('Browse products')) + '</button></div>') +
        '</div>';
      wirePhotos(el);
      v.dirty = false;
    }
    el.addEventListener('click', e => {
      const tg = e.target;
      const st = tg.closest('[data-lq] [data-st]');
      if (st) { const l = lines[+st.closest('[data-lq]').dataset.lq]; if (!l) return draw(); const per = perOf(l); buzz(); cartQty(l, Math.max(per, Math.min(Math.floor(99999 / per) * per, l.q + +st.dataset.st * per))); return; }
      const un = tg.closest('[data-lu] [data-u]');
      if (un) {
        const l = lines[+un.closest('[data-lu]').dataset.lu]; if (!l) return draw();
        const u = un.dataset.u, pk = packsOf(l).find(z => z[0] === u);
        buzz();
        if (!u || !pk) { delete l.pk; saveLines(); draw(); return; }
        const per = pk[1], set = q => { l.pk = pk[2] ? { u, per, s: 1 } : { u, per }; l.q = q; saveLines(); afterChange(l); draw(); };
        if (l.q % per === 0) { set(l.q); return; }
        // the pieces don't make whole packs: never change the customer's quantity without asking
        const up = Math.min(Math.floor(99999 / per) * per, Math.ceil(l.q / per) * per), nm = t(PKW[u]);
        confirmSheet(t('Change to {u}?', { u: nm }), t('{q} is not a whole number of {u} ({per} pcs each). Make it {n} {u} ({m})?', { q: pcs(l.q), u: nm, per: per, n: nfmt(up / per), m: pcs(up) }), t('Change'), () => set(up));
        return;
      }
      const d = tg.closest('[data-del]');
      if (d) {
        const row = d.closest('.line'), gone = lines[+d.dataset.del];
        if (row.classList.contains('is-gone')) return;
        if (!gone) return draw();
        row.classList.add('is-gone');
        setTimeout(() => {
          const i = lines.indexOf(gone); if (i < 0) return;
          lines.splice(i, 1); saveLines(); afterChange(gone); draw();
          toast(t('Removed'), t('Undo'), () => { if (lines.indexOf(gone) > -1) return; lines.splice(Math.min(i, lines.length), 0, gone); saveLines(); afterChange(gone); draw(); });
        }, 260);
        return;
      }
      if (tg.closest('[data-clearall]')) { confirmSheet(t('Empty the cart?'), t('All {n} will be removed.', { n: cnt(lines.length, 'item') }), t('Empty cart'), () => { const was = lines; lines = []; saveLines(); was.forEach(afterChange); draw(); }); return; }
      if (tg.closest('[data-checkout]')) { go('checkout'); return; }
      const cg = tg.closest('[data-chg]');
      if (cg) { changeLine(+cg.dataset.chg, draw); return; }
    });
    el.addEventListener('change', e => {
      const box = e.target.closest('[data-lq]'); if (!box) return;
      const l = lines[+box.dataset.lq], d = qtyIn(e.target.value); if (!l) return draw();
      const per = perOf(l); cartQty(l, d != null ? Math.max(per, Math.min(Math.floor(99999 / per) * per, d * per)) : l.q);
    });
    // a new quantity in the cart: more than the stock asks first, the same as on the product
    function cartQty(l, q) {
      const o = lb(l) ? lineProduct(l) : null, j = o ? o.r.findIndex(r => r[0] === (l.c || null) && r[1] === (l.s || null)) : -1;
      if (o && j > -1 && q > l.q) { if (!setRowQty(o, j, q)) { draw(); return; } afterChange(l); draw(); return; }
      l.q = q; saveLines(); afterChange(l); draw();
    }
    draw();
    v.refresh = draw;
    v.onShow = () => { if (v.dirty) draw(); };
    return v;
  }
  // the salesman sees the stock of every line, and how many lines ask for more than the racks hold (the order still goes)
  function cartStk(l) {
    if (!STK) return '';
    const k = lineStockKey(l); if (!k) return '';
    const i = ST.info(k);
    if (i.qty != null && l.q > i.qty) return '<span class="stk" data-s="out"><i class="stk__dot"></i><span class="stk__t">' + esc(i.qty > 0 ? t('Only {n} in stock', { n: nfmt(i.qty) }) : t('Out of stock')) + '</span>' + (i.coming ? '<span class="stk__on">' + I.truck + nfmt(i.coming) + '</span>' : '') + '</span>';
    return '<span class="stk" data-s="' + stkState(i).s + '">' + stkInner(k) + '</span>';
  }
  function cartShort() {
    if (!STK) return '';
    const n = lines.filter(l => { const k = lineStockKey(l), q = k ? ST.info(k).qty : null; return q != null && l.q > q; }).length;
    return n ? '<p class="sum__n warn">' + I.warn + esc(t('{n} more than in stock: tell the customer, or check with the warehouse', { n: cnt(n, 'item') })) + '</p>' : '';
  }
  let failAt = 0;
  window.addEventListener('st-savefail', () => { if (Date.now() - failAt < 60000) return; failAt = Date.now(); toast(t('The phone is full: stock changes could not be saved. Delete some old orders or photos, then try again.'), '', null, 9000); });
  function locSheet(after) {
    if (!CLOUD) return;
    const s = CLOUD.settings();
    const b = h('<div class="locask"><h3>' + esc(t('Share your location at work?')) + '</h3>' +
      '<p class="sub">' + esc(t('While this app is open in work hours ({a} to {b}), it saves where you are every {n} minutes, and once with each order, payment and return.', { a: s.from, b: s.to, n: s.every })) + '</p>' +
      '<p class="sub">' + esc(t('Only the owner sees it, on the office map, to plan visits and check deliveries. Nothing is saved when the app is closed. You can change this any time in Settings.')) + '</p>' +
      '<div class="prow2"><button class="btn btn--ghost" data-locno>' + esc(t('Not now')) + '</button><button class="btn btn--main" data-locyes>' + esc(t('Agree')) + '</button></div></div>');
    $('[data-locyes]', b).onclick = () => { CLOUD.setLoc('yes'); closeSheet(); after && after(); };
    $('[data-locno]', b).onclick = () => { CLOUD.setLoc('no'); closeSheet(); after && after(); };
    openSheet(b);
  }
  if (CLOUD && ROLE === 'salesman' && !CLOUD.loc()) setTimeout(() => locSheet(), 1200);
  function afterChange(l) { const o = lineProduct(l); if (o) paintItemQuiet(o); }
  function sumRows(tt, snap) {
    const r = (k, val, cls) => '<div class="sum__r' + (cls ? ' ' + cls : '') + '"><span>' + esc(k) + '</span><b>' + val + '</b></div>';
    if (!tt.priced) return r(t('Items'), esc(nfmt(tt.items))) + r(t('Pieces'), esc(nfmt(tt.q))) + '<p class="sum__n">' + esc(t(tt.b ? 'Prices on request. The shop quotes them separately.' : BR.wa ? 'Prices are not shown. The shop confirms prices on WhatsApp.' : 'Prices are not shown. The shop confirms them.')) + '</p>';
    return r(t('Items'), esc(nfmt(tt.items))) + (tt.ask ? r(t('Priced subtotal'), money(tt.sum)) + r(t('Awaiting price'), esc(cnt(tt.ask, 'item'))) : '') +
      (vatP() ? r(t('Subtotal (without VAT)'), money(tt.sum)) + r(t('VAT {p}%', { p: vatP() }), money(vatOf(tt.sum))) + r(t('Total with VAT'), money(gross(tt.sum)), 'sum__r--total') : r(t('Total'), money(tt.sum), 'sum__r--total')) + (tt.ask ? '<p class="sum__n">' + esc(t('{n} on request, quoted separately', { n: cnt(tt.ask, 'item') })) + '</p>' : '');
  }
  function changeLine(i, redraw) {
    const l = lines[i], o = lineProduct(l); if (!o) return;
    const pk = picker(o, l);
    const body = h('<div><div class="shead">' + photo(o.img, o.n) + '<div><small>' + esc(catLabel(o.c)) + '</small><b>' + esc(o.n) + '</b></div></div><div id="spk"></div><button class="btn btn--main btn--full" style="margin-top:18px" id="ssave">' + I.check + esc(t('Save changes')) + '</button></div>');
    $('#spk', body).appendChild(pk.el);
    $('#ssave', body).onclick = () => {
      if (!pk.check()) return;
      const pick = pk.read(), nl = Object.assign({}, l, { s: pick.s, sp: pick.sp, mt: pick.mt });
      const dup = lines.findIndex((x, j) => j !== i && lineKey(x) === lineKey(nl));
      if (dup > -1) { lines[dup].q = Math.min(99999, lines[dup].q + l.q); lines.splice(i, 1); } else lines[i] = nl;
      saveLines(); closeSheet(); redraw(); toast(t('Changed'));
    };
    openSheet(body);
  }

  /* ================= CHECKOUT: place the order (no WhatsApp needed) ================= */
  const PAY = ['Cash', 'Card', 'Bank transfer', 'Cheque', 'Credit account'];
  function viewCheckout() {
    const el = h('<section></section>');
    const v = { el };
    if (!ROWS && !cust.delivery) cust.delivery = 'pickup';
    const saveCust = () => store.set(K.cust, cust);
    let bookOpen = false, region = -1, bq = '';
    const CL = BR.clients && window[BR.clients] ? window[BR.clients] : { r: [], l: [] };   // the shop's own customer list (Bait Al Maqdis)
    const field = (key, label, ph, type, req) => '<label class="flab">' + esc(label) + (req ? ' *' : '') + (type === 'area' ? '<textarea class="field" data-c="' + key + '" placeholder="' + esc(ph) + '">' + esc(cust[key] || '') + '</textarea>' :
      '<input class="field" data-c="' + key + '"' + (type === 'tel' ? ' inputmode="tel" type="tel"' : '') + ' placeholder="' + esc(ph) + '" value="' + esc(cust[key] || '') + '">') + '</label>';
    const seg = (key, val, label) => '<button class="seg' + (cust[key] === val ? ' is-on' : '') + '" data-opt="' + key + '" data-val="' + esc(val) + '">' + esc(t(label)) + '</button>';
    function book() {
      const saved = store.get(K.saved, []);
      const list = CL.l.filter(c => (region < 0 || c[1] === region) && (!bq || c[0].toLowerCase().indexOf(bq.toLowerCase()) > -1));
      const mine = saved.filter(c => !bq || (c.name + ' ' + (c.phone || '')).toLowerCase().indexOf(bq.toLowerCase()) > -1);
      return '<div class="book' + (bookOpen ? ' is-open' : '') + '"><button class="book__h" data-book>' + I.user + '<b>' + esc(t('Saved customers')) + '</b><span>' + (CL.l.length + saved.length) + '</span>' + I.down + '</button>' +
        (bookOpen ? '<div class="book__b"><label class="sfield sfield--sm">' + I.search + '<input data-bq placeholder="' + esc(t('Find a customer')) + '" value="' + esc(bq) + '"></label>' +
          (CL.r.length ? '<div class="chips chips--wrap">' + ['-1'].concat(CL.r.map((_, i) => String(i))).map(i => '<button class="chip' + (+i === region ? ' is-on' : '') + '" data-region="' + i + '">' + esc(+i < 0 ? t('All') : CL.r[+i]) + ' <b>' + (+i < 0 ? CL.l.length : CL.l.filter(c => c[1] === +i).length) + '</b></button>').join('') + '</div>' : '') +
          '<div class="book__list">' + (mine.length ? '<p class="book__sub">' + esc(t('Saved on this phone')) + '</p>' + mine.map((c, i) => '<button data-pickmine="' + saved.indexOf(c) + '"><b>' + esc(c.name) + '</b>' + (c.phone ? '<span>' + esc(c.phone) + '</span>' : '') + '</button>').join('') : '') +
            list.slice(0, 300).map(c => { const b = balOf(c[0]), mk = CLOUD ? CLOUD.colourOf(c[0]) : null; return '<button data-pick="' + esc(c[0]) + '"><b>' + (mk && MARKW[mk.colour] ? '<i class="sdot sdot--' + mk.colour + '"></i>' : '') + esc(c[0]) + '</b><span>' + esc([CL.r[c[1]] || '', b ? balShort(b) : ''].filter(Boolean).join(' · ')) + '</span></button>'; }).join('') + '</div></div>' : '') + '</div>';
    }
    // shops whose name has the typed words, best first (for suggestions, and for "Did you mean")
    function shopsLike(q, max) {
      const w = custKey(q).split(' ').filter(Boolean); if (!w.length) return [];
      const all = CL.l.map(c => c[0]), qk = custKey(q);
      const hit = all.filter(n => { const k = custKey(n); return k !== qk && w.every(x => k.indexOf(x) > -1); }).sort((a, b) => (custKey(a).indexOf(w[0]) === 0 ? 0 : 1) - (custKey(b).indexOf(w[0]) === 0 ? 0 : 1) || a.length - b.length);
      if (hit.length >= max || qk.length < 3) return hit.slice(0, max);
      // a wrong letter or two: every typed word is close to a word of the shop name ("Dev Grean Shop" finds "Dev Green Shop")
      const near = (x, y) => { if (y.indexOf(x) === 0 && x.length >= 3) return true; const lim = x.length >= 7 ? 2 : x.length >= 4 ? 1 : 0; return lim > 0 && Math.abs(x.length - y.length) <= lim && edits(x, y) <= lim; };
      const close = all.filter(n => { const k = custKey(n); if (k === qk || hit.indexOf(n) > -1) return false; const nw = k.split(' '); return edits(qk, k) <= 2 || w.every(x => nw.some(y => near(x, y))); })
        .sort((a, b) => edits(qk, custKey(a)) - edits(qk, custKey(b)));
      return hit.concat(close).slice(0, max);
    }
    function edits(a, b) {   // how many letters differ (added, missing or changed)
      if (Math.abs(a.length - b.length) > 3) return 9;
      let p = []; for (let j = 0; j <= b.length; j++) p.push(j);
      for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c.push(Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))); p = c; }
      return p[b.length];
    }
    function sugHTML(q) {
      const l = String(q || '').trim().length >= 2 ? shopsLike(q, 5) : [];
      return '<div class="sugs" data-sug>' + l.map(n => { const mk = CLOUD ? CLOUD.colourOf(n) : null; return '<button class="chip" data-sugpick="' + esc(n) + '">' + (mk && MARKW[mk.colour] ? '<i class="sdot sdot--' + mk.colour + '"></i>' : '') + esc(n) + '</button>'; }).join('') + '</div>';
    }
    function draw() {
      const tt = totals(lines);
      el.innerHTML = pageHead(t('Checkout'), '', t('Back to cart')) + '<div class="view__pad">' +
        (!lines.length ? '<div class="empty">' + I.cartBig.replace('<svg', '<svg width="60" height="60"') + '<b>' + esc(t('Your cart is empty')) + '</b><br><button class="btn btn--main" data-tab="home">' + esc(t('Browse products')) + '</button></div></div>' :
        '<div class="card sum">' + sumRows(tt) + '</div>' +
        (ROWS ? '<div id="book">' + book() + '</div>' +
          field('name', t('Customer name'), t('Full name'), 'text', true) + sugHTML(cust.name) + shopMark(cust.name) + balNote(cust.name) + lastNote(cust.name) + field('person', t('Contact person (optional)'), t('Who to ask for'), 'text') + field('phone', t('Phone number (optional)'), '05X XXX XXXX', 'tel') + field('site', t('Address or site (optional)'), t('Area, building or site name'), 'text') + field('note', t('Note (optional)'), t('Anything else'), 'area') +
          '<p class="flab">' + esc(t('Payment (optional)')) + '</p><div class="segs segs--wrap">' + PAY.map(p => seg('pay', p, p)).join('') + '</div>' +
          '<p class="hint hint--save">' + esc(t('Contact, phone and address are saved for this customer and filled in next time.')) + '</p>'
          : field('name', t('Customer (company or workshop)'), '', 'text', true) + shopMark(cust.name) + balNote(cust.name) + lastNote(cust.name) + field('phone', t('Phone / WhatsApp'), '05X XXX XXXX', 'tel', true) + field('site', t('Location or site (optional)'), '', 'text') +
            '<p class="flab">' + esc(t('Delivery')) + '</p><div class="segs">' + seg('delivery', 'pickup', 'Collect from shop') + seg('delivery', 'deliver', 'Deliver') + '</div>' +
            (cust.delivery === 'deliver' && BR.deliveryNote ? '<p class="note">' + esc(t('Delivery anywhere in the UAE is for orders from AED 5,000. The shop confirms it with the price.')) + '</p>' : '') +
            '<p class="flab">' + esc(t('Payment (optional)')) + '</p><div class="segs segs--wrap">' + PAY.map(p => seg('pay', p, p)).join('') + '</div>' +
            field('note', t('Note (optional)'), t('Anything the shop should know'), 'area')) +
        '<button class="btn btn--main btn--full btn--big" data-place>' + esc(t('Place order')) + '</button>' +
        (ROWS ? '<button class="btn btn--ghost btn--full" data-savecust>' + esc(t('Save these details')) + '</button>' : '') +
        '</div>');
    }
    el.addEventListener('change', e => {
      if (!e.target.matches('[data-c="name"]')) return;
      if (custFill(cust)) { saveCust(); const y = el.scrollTop; draw(); el.scrollTop = y; toast(t('Details filled in from the last order')); }
    });
    const redrawBook = () => { const b = $('#book', el); if (!b) return; const y = $('.book__list', b) ? $('.book__list', b).scrollTop : 0; b.innerHTML = book(); const l = $('.book__list', b); if (l) l.scrollTop = y; };
    el.addEventListener('input', e => {
      const f = e.target.closest('[data-c]'); if (f) { cust[f.dataset.c] = f.value; f.classList.remove('is-bad'); saveCust(); if (f.dataset.c === 'name') { const sg = $('[data-sug]', el); if (sg) sg.outerHTML = sugHTML(cust.name); const ln = $('[data-last]', el); if (ln) ln.outerHTML = lastNote(cust.name); const mk = $('[data-mark]', el); if (mk) mk.outerHTML = shopMark(cust.name); } return; }
      if (e.target.matches('[data-bq]')) { bq = e.target.value; const b = $('#book', el); const list = h(book()); $('.book__list', b).replaceWith($('.book__list', list)); }
    });
    el.addEventListener('click', e => {
      const tg = e.target;
      const rl = tg.closest('[data-replast]'); if (rl) { const x = getOrders().find(z => z.id === rl.dataset.replast); if (x) { buzz(); const go = () => { lines = x.lines.filter(l => lineProduct(l)).map(l => { const z = Object.assign({}, l); if (lb(l)) z.p = linePrice(l); return z; }); saveLines(); lines.forEach(afterChange); const cv = stacks.cart[0]; if (cv) cv.dirty = true; draw(); toast(t('Order copied into the cart')); }; if (lines.length) confirmSheet(t('Replace the cart?'), t('The cart already has {n}. They will be replaced by this order.', { n: cnt(lines.length, 'item') }), t('Replace'), go); else go(); } return; }
      const o = tg.closest('[data-opt]');
      if (o) { const k = o.dataset.opt; cust[k] = cust[k] === o.dataset.val && k === 'pay' ? '' : o.dataset.val; saveCust(); buzz(); const y = el.scrollTop; draw(); el.scrollTop = y; return; }
      if (tg.closest('[data-book]')) { bookOpen = !bookOpen; redrawBook(); return; }
      const rg = tg.closest('[data-region]'); if (rg) { region = +rg.dataset.region; redrawBook(); return; }
      const sgb = tg.closest('[data-sugpick]'); if (sgb) { if (custKey(cust.name) !== custKey(sgb.dataset.sugpick)) { cust.person = ''; cust.phone = ''; cust.site = ''; } cust.name = sgb.dataset.sugpick; custFill(cust); saveCust(); const y = el.scrollTop; draw(); el.scrollTop = y; buzz(); return; }
      const pk = tg.closest('[data-pick]'); if (pk) { if (custKey(cust.name) !== custKey(pk.dataset.pick)) { cust.person = ''; cust.phone = ''; cust.site = ''; } cust.name = pk.dataset.pick; custFill(cust); saveCust(); bookOpen = false; const y = el.scrollTop; draw(); el.scrollTop = y; buzz(); return; }
      const pm = tg.closest('[data-pickmine]');
      if (pm) { const c = store.get(K.saved, [])[+pm.dataset.pickmine]; if (c) { cust.name = c.name; cust.person = c.person || ''; cust.phone = c.phone || ''; cust.site = c.site || ''; saveCust(); } bookOpen = false; const y = el.scrollTop; draw(); el.scrollTop = y; buzz(); return; }
      if (tg.closest('[data-savecust]')) {
        if (!String(cust.name || '').trim()) { bad(['name']); return; }
        const saved = store.get(K.saved, []).filter(c => c.name.toLowerCase() !== cust.name.trim().toLowerCase());
        custRemember(cust);
        toast(t('Saved')); redrawBook(); return;
      }
      if (tg.closest('[data-place]')) place();
    });
    function bad(keys) {
      keys.forEach(k => { const f = $('[data-c="' + k + '"]', el); if (!f) return; f.classList.add('is-bad'); if (!reduce) f.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'none' }], { duration: 300 }); });
      const f0 = $('[data-c="' + keys[0] + '"]', el); if (f0) f0.scrollIntoView({ block: 'center', behavior: 'smooth' });
      buzz(); toast(keys[0] === 'name' ? t('Type the customer name') : t('Type a phone number the shop can call'));
    }
    function place(sure) {
      if (!lines.length) { draw(); return; }
      const mk = CLOUD ? CLOUD.colourOf(cust.name) : null;
      if (mk && mk.colour === 'red' && cust.pay !== 'Cash' && sure !== true) {
        const rb = h('<div><h3>' + esc(t('Red shop: cash only')) + '</h3><p class="sub">' + esc(t('{n} is marked red by the office. Take cash, or the order waits for the owner to approve it.', { n: cust.name })) + '</p><button class="btn btn--main btn--full" data-cash>' + esc(t('Cash: the customer pays now')) + '</button><button class="btn btn--ghost btn--full" data-owner>' + esc(t('Send to the owner')) + '</button><button class="btn btn--ghost btn--full" data-close>' + esc(t('Cancel')) + '</button></div>');
        $('[data-cash]', rb).onclick = () => { cust.pay = 'Cash'; saveCust(); closeSheet(); place(true); };
        $('[data-owner]', rb).onclick = () => { closeSheet(); place(true); };
        openSheet(rb); return;
      }
      // a name that is not one of the shops: ask before a new shop is made
      if (CLOUD && ROWS && sure !== true && sure !== 'new' && CL.l.length && String(cust.name || '').trim() && !CL.l.some(c => custKey(c[0]) === custKey(cust.name))) {
        const near = shopsLike(cust.name, 4);
        const nb = h('<div><h3>' + esc(t('New shop?')) + '</h3><p class="sub">' + esc(t('{n} is not in your shop list.', { n: cust.name.trim() })) + (near.length ? ' ' + esc(t('Did you mean:')) : '') + '</p>' + near.map(n => '<button class="btn btn--ghost btn--full" data-near="' + esc(n) + '">' + esc(n) + '</button>').join('') + '<button class="btn btn--main btn--full" data-new>' + esc(t('Yes, a new shop')) + '</button><button class="btn btn--ghost btn--full" data-close>' + esc(t('Cancel')) + '</button></div>');
        nb.addEventListener('click', e => { const n = e.target.closest('[data-near]'); if (n) { closeSheet(); cust.name = n.dataset.near; custFill(cust); saveCust(); draw(); place(); } });
        $('[data-new]', nb).onclick = () => { closeSheet(); place('new'); };
        openSheet(nb); return;
      }
      const miss = [['name', !String(cust.name || '').trim()], ['phone', !ROWS && !phoneDigits(cust.phone)]].filter(x => x[1]).map(x => x[0]);
      if (miss.length) return bad(miss);
      const c = {}; Object.keys(cust).forEach(k => { const val = String(cust[k] == null ? '' : cust[k]).trim(); if (val) c[k] = val; });
      const x = { id: Date.now().toString(36), no: nextOrderNo(), at: Date.now(), cust: c, lines: lines.map(l => { const z = Object.assign({}, l); if (lb(l)) z.p = linePrice(l); return z; }) };
      if (totals(x.lines, true).priced) x.total = totals(x.lines, true).sum;
      const all = getOrders(); all.unshift(x);
      if (!putOrders(all)) { toast(t('The order could not be saved: the phone is full. Delete some old orders, then try again.'), '', null, 9000); return; }
      if (CLOUD && brandId === 'bam') CLOUD.order(x, l => lb(l) && ST ? ST.rowKey(brandId, rawCat(l.k), l.n, l.s || '', l.c || '') : '');
      try { custRemember(c); } catch (er) {}
      try { stockSold(x); putOrders(all); } catch (er) {}   // stockSold notes on each line what it took off
      const was = lines; lines = []; saveLines(); was.forEach(afterChange);
      cust = ROWS ? {} : { delivery: 'pickup' }; saveCust();
      const ov = stacks.orders[0]; if (ov) ov.dirty = true;
      buzz();
      resetTab('cart'); const cv = stacks.cart[0]; if (cv) cv.refresh();
      stage.appendChild(el); // keep this screen on top while the next one slides in
      stacks.cart.push(v);
      go('placed/' + x.id);
      setTimeout(() => { const i = stacks.cart.indexOf(v); if (i > -1) { stacks.cart.splice(i, 1); el.remove(); saveRoutes(); } }, 600);
    }
    draw();
    v.refresh = draw;
    return v;
  }

  /* ================= ORDER PLACED ================= */
  function viewPlaced(id) {
    const x = getOrders().find(z => z.id === id);
    if (!x) return null;
    const tt = totals(x.lines, true);
    const el = h('<section class="placed"><div class="view__pad">' +
      '<div class="done"><div class="done__tick"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></div>' +
      '<h1>' + esc(t('Order placed')) + '</h1><p>' + esc(t('Order number')) + '</p><p class="done__no">' + esc(x.no) + '</p>' +
      '<p class="done__sub">' + esc(x.cust.name || '') + ' · ' + esc(cnt(tt.items, 'item')) + (tt.priced ? ' · ' + money(gross(tt.sum)) : ' · ' + esc(pcs(tt.q))) + '</p></div>' +
      '<button class="btn btn--main btn--full btn--big" data-k="pdf">' + I.pdf + esc(t('Order form (PDF)')) + '</button>' +
      '<button class="btn btn--wa btn--full" data-k="wa">' + I.wa + esc(t(BR.wa ? 'Send to the shop on WhatsApp' : 'Send on WhatsApp')) + '</button>' +
      '<button class="btn btn--ghost btn--full" data-k="orders">' + esc(t('View my orders')) + '</button>' +
      '<button class="btn btn--link btn--full" data-k="more">' + esc(t('Continue shopping')) + '</button>' +
      '</div></section>');
    el.addEventListener('click', e => {
      const k = e.target.closest('[data-k]'); if (!k) return;
      const w = k.dataset.k;
      if (w === 'pdf') orderPdf(x, 'view');
      else if (w === 'wa') orderPdf(x, 'wa');
      else if (w === 'orders') { resetTab('cart'); switchTab('orders'); setTimeout(() => go('order/' + x.id), 380); }
      else { resetTab('cart'); switchTab('home'); }
    });
    return { el };
  }

  /* ================= ORDERS ================= */
  function ordersHTML(list) {
    if (!list.length) return '<div class="empty">' + I.doc.replace('<svg', '<svg width="60" height="60"') + '<b>' + esc(t('No orders yet')) + '</b>' + esc(t('Orders you place will be listed here.')) + '</div>';
    let last = '';
    return list.map(x => {
      const day = new Date(x.at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
      const head = day !== last ? '<p class="oday">' + esc(day) + '</p>' : ''; last = day;
      const tt = totals(x.lines, true);
      return head + '<button class="order tile" data-order="' + x.id + '"><div class="order__top"><b>' + esc(x.cust.name || '—') + '</b><span class="pill">' + esc(x.no) + '</span></div>' +
        '<span class="order__s">' + esc(cnt(tt.items, 'item')) + ' · ' + (tt.priced ? money(gross(tt.sum)) : esc(pcs(tt.q))) + ' · ' + new Date(x.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '</span>' +
        '<div class="order__thumbs">' + x.lines.slice(0, 5).map(l => photo(lineImg(l, lineProduct(l)), l.n)).join('') + (x.lines.length > 5 ? '<i>+' + (x.lines.length - 5) + '</i>' : '') + '</div></button>';
    }).join('');
  }
  function viewOrders() {
    const el = h('<section></section>');
    const v = { el };
    let q = '';
    const match = x => (x.no + ' ' + (x.cust.name || '') + ' ' + (x.cust.phone || '') + ' ' + x.lines.map(l => l.n + ' ' + (l.c || '')).join(' ')).toLowerCase().indexOf(q.toLowerCase()) > -1;
    function draw() {
      const all = getOrders();
      el.innerHTML = pageHead(t('Orders')) + '<div class="view__pad">' +
        (all.length > 3 ? '<label class="sfield sfield--sm">' + I.search + '<input type="search" placeholder="' + esc(t('Find an order')) + '" value="' + esc(q) + '"></label>' : '') +
        '<div class="orders" id="olist">' + ordersHTML(q ? all.filter(match) : all) + '</div></div>';
      wirePhotos(el);
      const inp = $('input', el);
      if (inp) inp.addEventListener('input', () => { q = inp.value; const ol = $('#olist', el); ol.innerHTML = ordersHTML(getOrders().filter(match)); wirePhotos(ol); });
      v.dirty = false;
    }
    el.addEventListener('click', e => { const o = e.target.closest('[data-order]'); if (o) go('order/' + o.dataset.order); });
    draw();
    v.refresh = draw;
    v.onShow = () => { if (v.dirty) draw(); };
    return v;
  }
  // what the warehouse did with a line of this phone's order (the sheet sends it back): loaded, picked fewer, not found, oversold
  function lineState(x, i, l) {
    if (!STK || x.cancelled) return '';
    const so = ST.orders().find(z => z.id === brandId + '-' + ST.dev() + '-' + x.id), sh = so ? shortOf(so, i) : null;
    const tag = (c, txt) => '<em class="' + c + '">' + esc(txt) + '</em>';
    if (so && so.loaded && so.loaded[i] != null) return tag('wk-ok', t('Loaded on the truck'));
    if (sh) return tag('wk-part', sh.miss ? t('Not found on the rack') : t('Picked {n} of {m}', { n: sh.got, m: l.q }));
    const ov = so ? (so.lines && so.lines[i] || {}).over : l.over;
    if (ov) return tag('wk-part', t('Sold more than the count') + ' (' + nfmt(ov) + ')');
    return '';
  }
  function viewOrder(id) {
    const x = getOrders().find(z => z.id === id);
    if (!x) return null;
    const c = x.cust, tt = totals(x.lines, true);
    const kv = [[t('Placed on'), new Date(x.at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })], [t('Name'), c.name], [t('Phone'), c.phone], [t('Location'), c.site],
      [t('Delivery'), !c.delivery ? '' : c.delivery === 'deliver' ? t('Deliver') : t('Collect from shop')], [t('Payment'), c.pay ? t(c.pay) : ''], [t('Needed by'), c.by], [t('Contact'), c.person], [t('Note'), c.note]].filter(r => r[1]);
    const el = h('<section>' + pageHead(x.no, '', t('All orders')) + '<div class="view__pad">' +
      '<div class="card kv2">' + kv.map(r => '<div><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>').join('') +
        (tt.priced && vatP() ? '<div class="sum__r"><span>' + esc(t('Subtotal (without VAT)')) + '</span><b>' + money(tt.sum) + '</b></div><div class="sum__r"><span>' + esc(t('VAT {p}%', { p: vatP() })) + '</span><b>' + money(vatOf(tt.sum)) + '</b></div>' : '') +
        '<div class="sum__r sum__r--total"><span>' + esc(t(tt.priced && vatP() ? 'Total with VAT' : 'Total')) + '</span><b>' + (tt.priced ? money(gross(tt.sum)) : esc(cnt(tt.items, 'item') + ' · ' + pcs(tt.q))) + '</b></div>' +
        (tt.priced && tt.ask ? '<p class="sum__n">' + esc(t('{n} on request, quoted separately', { n: cnt(tt.ask, 'item') })) + '</p>' : '') + '</div>' +
      '<div class="lines lines--ro">' + x.lines.map((l, li) => { const o = lineProduct(l);
        return '<div class="line">' + photo(lineImg(l, o), l.n) + '<div class="line__t"' + (o ? ' ' + openAttr(o) : '') + '><b>' + esc(lineName(l)) + '</b><span class="line__s">' + (lb(l) ? bd([l.c, ts(l.s), 'qty ' + (pkOk(l) ? pkTxt(l) : nfmt(l.q))].filter(Boolean).join(' · ')) : lineSub(l, o, true)) + '</span>' + lineState(x, li, l) +
          (lb(l) ? '<span class="line__p">' + (l.p != null ? money(round2(l.p * l.q)) : '<em>' + esc(t('On request')) + '</em>') + '</span>' : '<span class="line__q">× ' + nfmt(l.q) + '</span>') + '</div></div>'; }).join('') + '</div>' +
      '<button class="btn btn--main btn--full btn--big" data-k="pdf">' + I.pdf + esc(t('Order form (PDF)')) + '</button>' +
      '<button class="btn btn--wa btn--full" data-k="wa">' + I.wa + esc(t(BR.wa ? 'Send to the shop on WhatsApp' : 'Send on WhatsApp')) + '</button>' +
      '<button class="btn btn--ghost btn--full" data-k="copy">' + I.copy + esc(t('Copy order as text')) + '</button>' +
      '<button class="btn btn--ghost btn--full" data-k="repeat">' + I.sync + esc(t('Repeat order')) + '</button>' +
      (x.cancelled ? '<p class="hint">' + esc(t('Cancelled: the goods went back into stock.')) + '</p>' : canCancel(x) ? '<button class="btn btn--ghost btn--full" data-k="cancel">' + I.x + esc(t('Cancel order (goods back into stock)')) + '</button>' : '') +
      '<button class="btn btn--danger btn--full" data-k="del">' + I.trash + esc(t('Delete order')) + '</button>' +
      '</div></section>');
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-k]'); if (!b) return;
      const k = b.dataset.k;
      if (k === 'pdf') orderPdf(x, 'view');
      else if (k === 'wa') orderPdf(x, 'wa');
      else if (k === 'copy') copy(orderText(x), t('Order copied'));
      else if (k === 'repeat') {
        const load = () => {
          lines = x.lines.filter(l => lineProduct(l)).map(l => { const z = Object.assign({}, l); if (lb(l)) z.p = linePrice(l); return z; });
          cust = Object.assign({}, c, { note: '' }); store.set(K.cust, cust); saveLines(); lines.forEach(afterChange);
          resetTab('cart'); const cv = stacks.cart[0]; if (cv) cv.refresh();
          switchTab('cart'); toast(t('Order copied into the cart'));
        };
        if (lines.length) confirmSheet(t('Replace the cart?'), t('The cart already has {n}. They will be replaced by this order.', { n: cnt(lines.length, 'item') }), t('Replace'), load); else load();
      }
      else if (k === 'cancel' && canCancel(x) && !freshEnough(x)) toast(t('Connect to the internet first, so the app knows the warehouse has not loaded it.'), '', null, 6000);
      else if (k === 'cancel' && canCancel(x)) confirmSheet(t('Cancel order {no}?', { no: x.no }), t('The customer does not want it. The goods go back into stock for everyone, and the warehouse will not load it.'), t('Cancel order'), () => {
        try { stockUnsold(x); } catch (er) {}
        putOrders(getOrders().map(z => z.id === id ? Object.assign({}, z, { cancelled: Date.now() }) : z)); const ov = stacks.orders[0]; if (ov) ov.dirty = true; pop(); toast(t('Order cancelled'));
      });
      // deleting only tidies this phone: the sale stays (an old order that was delivered must not put stock back)
      else if (k === 'del') confirmSheet(t('Delete order {no}?', { no: x.no }), t('It is only removed from this phone.') + (STK && !x.cancelled ? ' ' + t('The stock does not change. To put the goods back, use Cancel order.') : ''), t('Delete'), () => {
        putOrders(getOrders().filter(z => z.id !== id)); const ov = stacks.orders[0]; if (ov) ov.dirty = true; pop(); toast(t('Order deleted'));
      });
    });
    return { el };
  }

  /* ================= BALANCES: what each customer owes the shop, from the office's Tally list =================
     app/acct/balances.js (private, made by app/tools/acct_import.py from a Tally export) holds, per shop:
     { at: 'YYYY-MM-DD', l: [[name, owed, overdue, oldest bill in days, open bills, emirate, unpaid by age [0-30, 31-60, 61-90, 90+ days]]] }.  owed above 0 = they owe
     us, below 0 = they paid in advance.  Nothing here goes online: it is only what was packed in this app. */
  const ACCT_ = (window.ACCT && window.ACCT[brandId]) || null;
  const BAL = ACCT_ && ACCT_.l ? ACCT_.l.map(r => ({ n: r[0], v: +r[1] || 0, od: r[2] == null ? null : +r[2], days: r[3] == null ? null : +r[3], bills: r[4] == null ? null : +r[4], reg: r[5] || '', age: r[6] || null, bl: r[7] || null })) : [];
  const balKey = s => String(s || '').toUpperCase().replace(/&/g, ' AND ').replace(/\b(L\.?\s?L\.?\s?C|O\.?P\.?C|S\.?P\.?C|EST|CO|TRADING|TRAD|TR)\b\.?/g, ' ').replace(/[^A-Z0-9؀-ۿ]+/g, '');
  const BALMAP = {}; BAL.forEach(b => { const k = balKey(b.n); if (k && !BALMAP[k]) BALMAP[k] = b; });
  const balOf = name => { const k = balKey(name); return k && k.length > 2 ? BALMAP[k] || null : null; };
  const balAt = () => { if (!ACCT_ || !ACCT_.at) return ''; const d = new Date(ACCT_.at + 'T12:00:00'); try { return d.toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ACCT_.at; } };
  const balAge = () => ACCT_ && ACCT_.at ? Math.floor((Date.now() - new Date(ACCT_.at + 'T12:00:00').getTime()) / 864e5) : 0;
  const amt = v => 'AED ' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amt0 = v => 'AED ' + Math.round(Math.abs(v)).toLocaleString('en-US');   // whole dirhams, for the big totals
  const amtK = v => { v = Math.abs(v); return v >= 1e6 ? (v / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : v >= 1e4 ? Math.round(v / 1e3) + 'K' : v >= 1e3 ? (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(Math.round(v)); };
  // money and its decimals, the decimals smaller
  const amtH = v => { const s = amt(v), i = s.lastIndexOf('.'); return '<span dir="ltr">' + s.slice(0, i) + '<i>' + s.slice(i) + '</i></span>'; };
  // Tally names are in capitals: shown as "Al Waha Building Materials Trading LLC", short words like LLC kept
  const UPW = /^(L\.?L\.?C\.?|LLC|FZE|FZC|FZCO|FZ|UAE|WLL|SPC|OPC|DMCC|JLT|JAFZA|MEP|HVAC|GI|SS|MS|CS|PVC|PPR|UPVC|HDPE|AC|BR|FES|DIP|II|III|IV|ME|BAM|KSA|USA|UK)$/;
  const tidy = s => /[a-z]/.test(s) ? s : String(s).replace(/[A-Z0-9][A-Z0-9.'&]*/g, w => UPW.test(w) || /\..*\./.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase());
  const AGES = ['0–30', '31–60', '61–90', '90+'];
  const fdate = iso => { const d = new Date(iso + 'T12:00:00'); try { return d.toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return iso; } };
  const daysTo = iso => ACCT_ && ACCT_.at ? Math.round((new Date(ACCT_.at + 'T12:00:00') - new Date(iso + 'T12:00:00')) / 864e5) : 0;
  // one unpaid bill: [date, bill no, amount, due date (only with credit days)] -> how old, and is it overdue (over 60 days, or past its own due date)
  const billOf = (x, b) => {
    const days = daysTo(x[0]), v = +x[2] || 0, paid = b && b.paid ? b.paid[(x[0] + '|' + (x[1] || ''))] || 0 : 0;   // paid: collected on this phone, not in Tally yet
    return { d: x[0], ref: x[1] || '', v, due: x[3] || '', days, od: x[3] ? daysTo(x[3]) > 0 : days > 60, paid, left: Math.round((v - paid) * 100) / 100 };
  };
  const ageTone = d => d == null ? 0 : d <= 30 ? 0 : d <= 60 ? 1 : d <= 90 ? 2 : 3;
  const ageBar = (a, cls) => { const s = a ? a.reduce((x, y) => x + y, 0) : 0; return s > 0 ? '<i class="abar ' + (cls || '') + '">' + a.map((x, i) => x > 0 ? '<i class="a' + i + '" style="width:' + (x / s * 100).toFixed(2) + '%"></i>' : '').join('') + '</i>' : ''; };
  const balShort = b => b.v > 0.004 ? t('owes {a}', { a: amt(b.v) }) : b.v < -0.004 ? t('advance {a}', { a: amt(b.v) }) : t('nothing due');
  /* ================= PAYMENTS a salesman collects (cash, cheque, bank transfer) =================
     Kept on this phone until the office posts them in Tally. Until then they lower the balances shown here. A payment counts
     as posted once the Tally list is newer than its day, or once a bill it paid has changed in Tally. Cheque photos are kept
     in the phone's own storage (IndexedDB), the payments in localStorage. Nothing goes online. */
  const PK = BR.keys.list.split('-')[0] + '-pays';
  let PAYS = store.get(PK, []);
  const payKey = (d, ref) => d + '|' + (ref || '');
  const PDB = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      try { const r = indexedDB.open('ft-pay', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); }
    }));
    const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const x = db.transaction('photos', mode), q = fn(x.objectStore('photos')); x.oncomplete = () => res(q && q.result); x.onerror = () => rej(x.error); }));
    return { put: (k, v) => tx('readwrite', s => s.put(v, k)).then(() => true), get: k => tx('readonly', s => s.get(k)).then(v => v || null).catch(() => null), del: k => tx('readwrite', s => s.delete(k)).catch(() => null) };
  })();
  function payPending(p) {
    if (!ACCT_ || !ACCT_.at) return true;
    if (ACCT_.at > p.at.slice(0, 10)) return false;
    const b = BAL.find(z => z.n === p.cust); if (!b) return false;
    return (p.bills || []).every(x => (b.bl || []).some(y => y[0] === x.d && (y[1] || '') === x.ref && Math.abs(+y[2] - x.amt) < 0.01));
  }
  // the balances as they stand after the payments not yet in Tally
  function applyPays() {
    BAL.forEach(b => {
      if (!b.raw) b.raw = { v: b.v, od: b.od, age: b.age ? b.age.slice() : null, days: b.days };
      const ps = PAYS.filter(p => p.cust === b.n && payPending(p));
      b.paid = {}; b.pend = 0; b.pendN = ps.length;
      ps.forEach(p => { b.pend += p.amount; (p.bills || []).forEach(x => { const k = payKey(x.d, x.ref); b.paid[k] = (b.paid[k] || 0) + x.paid; }); });
      b.pend = round2(b.pend); b.v = round2(b.raw.v - b.pend);
      if (b.bl && ps.length) {
        let od = 0, days = 0; const age = [0, 0, 0, 0];
        b.bl.forEach(y => { const x = billOf(y, b); if (x.left > 0.004) { if (x.od) od += x.left; age[ageTone(x.days)] += x.left; days = Math.max(days, x.days); } });
        b.od = round2(Math.min(od, Math.max(0, b.v))); b.age = age.map(round2); b.days = days;
      } else { b.od = b.raw.od == null ? null : round2(Math.max(0, Math.min(b.raw.od, Math.max(0, b.v)))); b.age = b.raw.age; b.days = b.raw.days; }
    });
  }
  applyPays();
  const pendAll = () => PAYS.filter(payPending);
  const METH = { cash: 'Cash', cheque: 'Cheque', transfer: 'Bank transfer' };
  const BANKS = ['Emirates NBD', 'First Abu Dhabi Bank (FAB)', 'Abu Dhabi Commercial Bank (ADCB)', 'Mashreq', 'Dubai Islamic Bank', 'Abu Dhabi Islamic Bank (ADIB)', 'Emirates Islamic',
    'RAKBANK', 'Commercial Bank of Dubai (CBD)', 'National Bank of Fujairah (NBF)', 'Sharjah Islamic Bank', 'Bank of Sharjah', 'Ajman Bank', 'Al Hilal Bank', 'United Arab Bank',
    'Commercial Bank International (CBI)', 'National Bank of Umm Al Qaiwain', 'Invest Bank', 'HSBC', 'Standard Chartered', 'Citibank', 'Habib Bank AG Zurich', 'Bank of Baroda', 'Arab Bank', 'Wio Bank'];
  const todayIso = () => { const d = new Date(), z = n => (n < 10 ? '0' : '') + n; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };
  function payNo() {
    let dev = store.get('pay-dev', ''); if (!dev) { dev = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.charAt(Math.random() * 24 | 0) + 'ABCDEFGHJKLMNPQRSTUVWXYZ'.charAt(Math.random() * 24 | 0); store.set('pay-dev', dev); }
    const k = PK + '-seq', n = (store.get(k, 0) || 0) + 1; store.set(k, n);
    return 'RCV-' + todayIso().slice(2).replace(/-/g, '') + '-' + dev + '-' + ('00' + n).slice(-3);
  }
  // a photo from the phone's camera (or gallery), cleaned up by the scanner
  let photoN = 0; const photoWait = {};
  window.FT_PHOTO = (id, b64) => { const f = photoWait[id]; delete photoWait[id]; if (f) f(b64 ? 'data:image/jpeg;base64,' + b64 : null); };
  function getPhoto(camera) {
    if (N && N.takePhoto) return new Promise(res => { const id = 'ph' + (++photoN); photoWait[id] = res; N.takePhoto(id, !!camera); });
    return new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; if (camera) i.setAttribute('capture', 'environment');
      i.onchange = () => { const f = i.files && i.files[0]; if (!f) return res(null); const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(f); };
      i.click();
    });
  }
  async function scanPhoto(camera, wide) {
    for (;;) {
      const raw = await getPhoto(camera); if (!raw) return null;
      const r = await window.FT_SCAN(raw, getComputedStyle(root).getPropertyValue('--wa').trim() || '#1fa855', { wide: !!wide });
      if (r === 'retake') { camera = true; continue; }
      return r;
    }
  }
  const shopOf = () => ({ name: BR.full, short: BR.name, address: BR.address, city: BR.city, phone: BR.phone, mobile: BR.mobile || '', wa: BR.waShow, email: BR.email, logo: BR.pdfLogo });
  async function recData(p) {
    const ph = p.photo ? await PDB.get(p.id) : null;
    return { no: p.no, at: p.at, shop: shopOf(), accent: BR.pdfAccent, dark: BR.pdfDark, cust: { name: tidy(p.cust), reg: p.reg }, method: p.method, amount: p.amount, full: p.full,
      bills: p.bills, onAccount: p.onAccount, cheque: p.cheque || {}, ref: p.ref, by: p.by, note: p.note, photo: ph || (p.photoUrl ? { url: p.photoUrl, w: p.photoW, h: p.photoH } : null), before: p.before, after: p.after, machine: payMachine(p) };
  }
  function payLine(p) {
    return '*' + BR.full + '*\n' + t('Payment receipt') + ' ' + p.no + '\n\n' + t('Received from') + ': *' + tidy(p.cust) + '*\n' + t('Amount') + ': *' + amt(p.amount) + '*\n' + t('Paid by') + ': ' + t(METH[p.method]) +
      (p.method === 'cheque' ? (p.cheque.no ? '\n' + t('Cheque no.') + ': ' + p.cheque.no : '') + (p.cheque.bank ? '\n' + t('Bank') + ': ' + p.cheque.bank : '') + (p.cheque.date ? '\n' + t('Cheque date') + ': ' + fdate(p.cheque.date) : '') : '') +
      (p.method === 'transfer' && p.ref ? '\n' + t('Transfer ref.') + ': ' + p.ref : '') +
      (p.bills.length ? '\n\n' + t('Bills paid') + ':' + p.bills.map(x => '\n' + fdate(x.d) + (x.ref ? ' · ' + x.ref : '') + ' · ' + amt(x.paid) + (x.left > 0.004 ? ' (' + t('{a} still due', { a: amt(x.left) }) + ')' : '')).join('') : '') +
      '\n\n' + t('Balance after this payment') + ': ' + amt(p.after) + '\n' + t('Received by') + ': ' + p.by + '\n' + new Date(p.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  async function recPdf(p, how) {
    if (pdfBusy) return; pdfBusy = true;
    toast(t('Making the receipt…'));
    try {
      const b64 = await window.FT_RECEIPT_PDF(await recData(p));
      const name = 'Receipt-' + p.no + '.pdf', cap = BR.name + ' · ' + t('Payment receipt') + ' ' + p.no + ' · ' + tidy(p.cust) + ' · ' + amt(p.amount);
      window.__lastPdf = b64;
      if (N && how === 'view' && N.viewFile) N.viewFile(b64, name, 'application/pdf');
      else if (N && N.shareFile) N.shareFile(b64, name, 'application/pdf', cap, how === 'wa' ? 'wa' : '');
      else webPdf(b64, name, cap, how === 'view');
      toast(t('Receipt ready'));
    } catch (e) { toast(t('Could not make the receipt. Try again.')); }
    pdfBusy = false;
  }
  async function reportPdf(list, title, how) {
    if (pdfBusy || !list.length) return; pdfBusy = true;
    toast(t('Making the report…'));
    try {
      const recs = []; for (const p of list) recs.push(await recData(p));
      const bys = [...new Set(list.map(p => p.by).filter(Boolean))];
      const b64 = await window.FT_COLLECT_PDF({ shop: shopOf(), accent: BR.pdfAccent, dark: BR.pdfDark, title, sub: cnt(list.length, 'payment') + ' · AED ' + list.reduce((s, p) => s + p.amount, 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), by: bys.join(', '), days: new Set(list.map(p => p.at.slice(0, 10))).size > 1, list: recs });
      const name = 'Collections-' + title.replace(/[^A-Za-z0-9]+/g, '-') + '.pdf', cap = BR.name + ' · ' + t('Collection report') + ' · ' + title;
      window.__lastPdf = b64;
      if (N && how === 'view' && N.viewFile) N.viewFile(b64, name, 'application/pdf');
      else if (N && N.shareFile) N.shareFile(b64, name, 'application/pdf', cap, how === 'wa' ? 'wa' : '');
      else webPdf(b64, name, cap, how === 'view');
      toast(t('Report ready'));
    } catch (e) { toast(t('Could not make the report. Try again.')); }
    pdfBusy = false;
  }
  function refreshBal() { applyPays(); const v = stacks.bal && stacks.bal[0]; if (v && v.refresh) v.refresh(); }

  /* ---- the payment, step by step: how they paid, how much, the cheque, who received it ---- */
  function payFlow(b, keys) {
    const ALLB = (b.bl || []).map(y => billOf(y, b)).filter(x => x.left > 0.004);
    const chosen = keys.length ? ALLB.filter(x => keys.indexOf(payKey(x.d, x.ref)) > -1) : [];
    const free = !chosen.length;                       // nothing ticked: it pays the oldest bills first
    const total = round2(free ? Math.max(0, b.v) : chosen.reduce((s, x) => s + x.left, 0));
    const S = { m: '', full: null, a: 0, chq: { no: '', bank: '', date: todayIso() }, ref: '', photo: null, by: store.get('pay-by', ''), note: '' };
    const OPT = (k, ic, lab, sub) => '<button class="popt" data-pm="' + k + '">' + ic + '<b>' + esc(t(lab)) + '</b><small>' + esc(t(sub)) + '</small></button>';
    const IC = {
      cash: '<svg viewBox="0 0 24 24" class="ico"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/></svg>',
      cheque: '<svg viewBox="0 0 24 24" class="ico"><rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M6 10h7M6 14h4M14.5 14.5c1-1.6 2-1.6 2.6 0s1.5 1.6 2.4 0"/></svg>',
      transfer: '<svg viewBox="0 0 24 24" class="ico"><path d="M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18"/></svg>',
      cam: '<svg viewBox="0 0 24 24" class="ico"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>'
    };
    const cumul = []; let run = 0; (free ? ALLB : chosen).slice(0, 3).forEach((x, i) => { run += x.left; if (run < total - 0.004) cumul.push([i ? t('{n} oldest bills', { n: i + 1 }) : t('Oldest bill'), round2(run)]); });
    if (total > 100) cumul.push(['50%', round2(total / 2)]);
    const body = h('<div class="pay">' +
      '<button class="pay__back" data-p="back">' + I.back + esc(t('Back')) + '</button>' +
      '<h3>' + esc(t('Record a payment')) + '</h3><p class="pay__who" dir="auto">' + esc(tidy(b.n)) + (b.reg ? ' · ' + esc(b.reg) : '') + '</p>' +
      '<div class="pay__bills">' + (free ? '<p class="pay__free">' + esc(t('No bill ticked: the payment goes to the oldest bills first.')) + '</p>' :
        chosen.map(x => '<div><span>' + bd(fdate(x.d)) + ' <small dir="ltr">' + esc(x.ref) + '</small></span><b>' + amtH(x.left) + '</b></div>').join('')) +
        '<div class="pay__sum"><span>' + esc(free ? t('Whole balance') : cnt(chosen.length, 'bill')) + '</span><b>' + amtH(total) + '</b></div></div>' +
      '<h4>' + esc(t('How did they pay?')) + '</h4><div class="popts popts--3">' + OPT('cash', IC.cash, 'Cash', 'Notes and coins') + OPT('cheque', IC.cheque, 'Cheque', 'Photo or details') + OPT('transfer', IC.transfer, 'Bank transfer', 'To our account') + '</div>' +
      '<div data-sec="amt" hidden><h4>' + esc(t('How much?')) + '</h4><div class="popts popts--2">' +
        '<button class="popt" data-pf="1"><b>' + esc(t('Full amount')) + '</b><small>' + bd(amt(total)) + '</small></button>' +
        '<button class="popt" data-pf="0"><b>' + esc(t('Part payment')) + '</b><small>' + esc(t('Type how much')) + '</small></button></div>' +
        '<div data-sec="part" hidden><label class="pay__amt"><span>AED</span><input data-pa inputmode="decimal" placeholder="0.00" autocomplete="off"></label>' +
          (cumul.length ? '<div class="chips pay__quick">' + cumul.map(c => '<button class="chip" data-pq="' + c[1] + '">' + esc(c[0]) + ' <b>' + bd(amtK(c[1])) + '</b></button>').join('') + '</div>' : '') +
          '<p class="pay__left" data-pl></p></div></div>' +
      '<div data-sec="chq" hidden><h4>' + esc(t('The cheque')) + '</h4><div class="pay__ph" data-ph></div>' +
        '<p class="pay__or">' + esc(t('Type the details as well, or instead of the photo')) + '</p>' +
        '<div class="pay__f2"><label class="fld"><span>' + esc(t('Cheque no.')) + '</span><input data-cn inputmode="numeric" autocomplete="off" placeholder="000123"></label>' +
          '<label class="fld"><span>' + esc(t('Cheque date')) + '</span><input data-cd type="date" value="' + S.chq.date + '"></label></div>' +
        '<label class="fld"><span>' + esc(t('Bank')) + '</span><input data-cb list="payBanks" autocomplete="off" placeholder="' + esc(t('Start typing the bank')) + '"></label>' +
        '<datalist id="payBanks">' + BANKS.map(x => '<option value="' + esc(x) + '">').join('') + '</datalist><p class="pay__pdc" data-pdc hidden></p></div>' +
      '<div data-sec="trf" hidden><h4>' + esc(t('The transfer')) + '</h4><label class="fld"><span>' + esc(t('Transfer reference (optional)')) + '</span><input data-tr autocomplete="off"></label>' +
        '<p class="pay__or">' + esc(t('A photo of the transfer slip (optional)')) + '</p><div class="pay__ph" data-ph2></div></div>' +
      '<div data-sec="end" hidden><label class="fld"><span>' + esc(t('Received by')) + '</span><input data-by autocomplete="name" placeholder="' + esc(t('Your name')) + '" value="' + esc(S.by) + '"></label>' +
        '<label class="fld"><span>' + esc(t('Note (optional)')) + '</span><textarea data-nt rows="2" placeholder="' + esc(t('Anything the office should know')) + '"></textarea></label>' +
        '<p class="pay__err" data-err hidden></p><button class="btn btn--main btn--full btn--big pay__save" data-p="save"></button></div></div>');
    const sec = k => $('[data-sec="' + k + '"]', body);
    const amount = () => S.full ? total : S.a;
    function photoBox(box) {
      box.innerHTML = S.photo ? '<div class="pay__shot"><img src="' + S.photo.url + '" alt=""><div><button class="btn btn--ghost" data-p="cam">' + IC.cam + esc(t('Take again')) + '</button><button class="btn btn--ghost" data-p="rmph">' + I.x + esc(t('Remove')) + '</button></div></div>' :
        '<button class="pay__scan" data-p="cam">' + IC.cam + '<b>' + esc(t(S.m === 'cheque' ? 'Scan the cheque' : 'Scan the slip')) + '</b><small>' + esc(t('Hold the phone flat over it, in good light')) + '</small></button>' +
        '<button class="pay__gal" data-p="gal">' + esc(t('or choose a photo from the gallery')) + '</button>';
    }
    function paint() {
      $$('[data-pm]', body).forEach(x => x.classList.toggle('is-on', x.dataset.pm === S.m));
      $$('[data-pf]', body).forEach(x => x.classList.toggle('is-on', S.full !== null && (x.dataset.pf === '1') === S.full));
      sec('amt').hidden = !S.m; sec('part').hidden = S.full !== false;
      sec('chq').hidden = S.m !== 'cheque'; sec('trf').hidden = S.m !== 'transfer';
      sec('end').hidden = !S.m || S.full === null;
      if (S.m === 'cheque') photoBox($('[data-ph]', body)); if (S.m === 'transfer') photoBox($('[data-ph2]', body));
      const a = amount(), left = round2(total - a);
      $('[data-pl]', body).innerHTML = S.full === false && a > 0 ? (a > total + 0.004 && !free ? '<em>' + esc(t('That is more than the ticked bills ({a}). Tick more bills first.', { a: amt(total) })) + '</em>' :
        esc(t('{a} will still be due', { a: amt(Math.max(0, left)) }))) : '';
      const pd = $('[data-pdc]', body); const d = S.chq.date; pd.hidden = !(S.m === 'cheque' && d && d > todayIso()); if (!pd.hidden) pd.textContent = t('Post-dated cheque: it can be cashed from {d}', { d: fdate(d) });
      $('[data-p="save"]', body).innerHTML = I.check + esc(t('Save payment')) + (a > 0 ? ' · ' + bd(amt(a)) : '');
    }
    function problem() {
      const a = amount();
      if (!S.m) return t('Choose how they paid.');
      if (S.full === null) return t('Choose full or part payment.');
      if (!(a > 0)) return t('Type the amount they paid.');
      if (!free && a > total + 0.004) return t('That is more than the ticked bills ({a}). Tick more bills first.', { a: amt(total) });
      if (S.m === 'cheque' && !S.photo && !S.chq.no.trim()) return t('Take a photo of the cheque, or type its number.');
      if (S.m === 'cheque' && !S.chq.date) return t('Put the date written on the cheque.');
      if (!S.by.trim()) return t('Write who received the payment.');
      return '';
    }
    async function save() {
      const err = problem(), eb = $('[data-err]', body);
      if (err) { eb.textContent = err; eb.hidden = false; buzz(); return; }
      eb.hidden = true;
      const a = round2(amount()), list = free ? ALLB : chosen;
      let rest = a; const bills = [];
      list.forEach(x => { if (rest <= 0.004) return; const pd = round2(Math.min(x.left, rest)); rest = round2(rest - pd); bills.push({ d: x.d, ref: x.ref, amt: x.v, paid: pd, left: round2(x.left - pd) }); });
      const p = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), no: payNo(), at: new Date().toISOString(), cust: b.n, reg: b.reg, method: S.m, amount: a,
        full: S.full && !free ? true : a >= total - 0.004, bills, onAccount: round2(rest), cheque: S.m === 'cheque' ? { no: S.chq.no.trim(), bank: S.chq.bank.trim(), date: S.chq.date } : null,
        ref: S.m === 'transfer' ? S.ref.trim() : '', by: S.by.trim(), note: S.note.trim(), photo: !!S.photo, before: b.v, after: round2(b.v - a) };
      if (S.photo) {
        const ok = await PDB.put(p.id, S.photo).catch(() => false);
        if (!ok) { p.photoUrl = S.photo.url; p.photoW = S.photo.w; p.photoH = S.photo.h; }
      }
      PAYS.push(p);
      if (!store.set(PK, PAYS)) { PAYS.pop(); eb.textContent = t('The phone is full. Delete old payments, then try again.'); eb.hidden = false; return; }
      store.set('pay-by', p.by);
      if (CLOUD && brandId === 'bam') CLOUD.payment(p);
      buzz(); refreshBal();
      payDone(b, p);
    }
    body.addEventListener('input', e => {
      const x = e.target;
      if (x.matches('[data-pa]')) { S.a = Math.max(0, parseFloat(String(x.value).replace(/[^\d.]/g, '')) || 0); paint(); }
      else if (x.matches('[data-cn]')) S.chq.no = x.value;
      else if (x.matches('[data-cb]')) S.chq.bank = x.value;
      else if (x.matches('[data-cd]')) { S.chq.date = x.value; paint(); }
      else if (x.matches('[data-tr]')) S.ref = x.value;
      else if (x.matches('[data-by]')) S.by = x.value;
      else if (x.matches('[data-nt]')) S.note = x.value;
    });
    body.addEventListener('click', async e => {
      const m = e.target.closest('[data-pm]'); if (m) { S.m = m.dataset.pm; paint(); return; }
      const f = e.target.closest('[data-pf]');
      if (f) { S.full = f.dataset.pf === '1'; paint(); if (!S.full) { const i = $('[data-pa]', body); setTimeout(() => i.focus(), 60); } return; }
      const qk = e.target.closest('[data-pq]'); if (qk) { S.a = +qk.dataset.pq; $('[data-pa]', body).value = S.a.toFixed(2); paint(); return; }
      const k = e.target.closest('[data-p]'); if (!k) return;
      const w = k.dataset.p;
      if (w === 'back') balSheet(b, keys);
      else if (w === 'cam' || w === 'gal') { const r = await scanPhoto(w === 'cam', S.m === 'cheque'); if (r && r.url) { S.photo = r; paint(); } }
      else if (w === 'rmph') { S.photo = null; paint(); }
      else if (w === 'save') save();
    });
    openSheet(body); sheetBack = () => balSheet(b, keys);
    paint();
  }
  function payDone(b, p) {
    const body = h('<div class="paydone"><div class="paydone__ok">' + I.check + '</div><h3>' + esc(t('Payment saved')) + '</h3>' +
      '<p class="paydone__a">' + amtH(p.amount) + '</p><p class="paydone__s" dir="auto">' + esc(t(METH[p.method])) + ' · ' + esc(tidy(p.cust)) + '</p>' +
      '<p class="paydone__no">' + esc(t('Receipt {n}', { n: p.no })) + '<br>' + esc(t('Balance now {a}', { a: amt(p.after) })) + '</p>' +
      '<div class="bstate"><p class="bstate__t">' + I.pdf + '<b>' + esc(t('Receipt for the customer')) + '</b></p>' +
        '<button class="btn btn--wa btn--full btn--big" data-r="wa">' + I.wa + esc(t('Send receipt on WhatsApp')) + '</button>' +
        '<div class="bstate__row"><button class="btn btn--ghost" data-r="view">' + I.pdf + '<span>' + esc(t('View PDF')) + '</span></button><button class="btn btn--ghost" data-r="share">' + I.share + '<span>' + esc(t('Share PDF')) + '</span></button><button class="btn btn--ghost" data-r="copy">' + I.copy + '<span>' + esc(t('Copy text')) + '</span></button></div></div>' +
      '<button class="btn btn--ghost btn--full" data-r="cust">' + esc(t('Back to the customer')) + '</button></div>');
    body.addEventListener('click', e => { const k = e.target.closest('[data-r]'); if (!k) return; const w = k.dataset.r;
      if (w === 'cust') balSheet(BAL.find(z => z.n === p.cust) || b); else if (w === 'copy') copy(payLine(p), t('Receipt copied')); else recPdf(p, w); });
    openSheet(body); sheetBack = () => balSheet(BAL.find(z => z.n === p.cust) || b);
  }
  /* ---- everything collected on this phone, day by day, with the report for the office ---- */
  function paysSheet() {
    const list = PAYS.slice().sort((x, y) => y.at < x.at ? -1 : 1), days = [...new Set(list.map(p => p.at.slice(0, 10)))];
    const pend = pendAll(), pt = pend.reduce((s, p) => s + p.amount, 0);
    const row = p => { const ok = payPending(p); return '<button class="payrow" data-py="' + p.id + '"><span class="payrow__i payrow__i--' + p.method + '">' + esc(t(METH[p.method]).charAt(0)) + '</span><span class="payrow__t"><b dir="auto">' + esc(tidy(p.cust)) + '</b><small>' +
      esc(new Date(p.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })) + ' · ' + esc(t(METH[p.method])) + (p.method === 'cheque' && p.cheque && p.cheque.no ? ' ' + esc(p.cheque.no) : '') + ' · ' + esc(p.by) + '</small></span>' +
      '<span class="payrow__v">' + amtH(p.amount) + '<small class="' + (ok ? 'is-pend' : 'is-in') + '">' + esc(t(ok ? 'Not in Tally yet' : 'In Tally')) + '</small></span></button>'; };
    const body = h('<div class="pays"><h3>' + esc(t('Payments collected')) + '</h3><p class="sub">' + esc(t('Saved on this phone. Send the report to the office so they can post them in Tally.')) + '</p>' +
      (pend.length ? '<div class="pays__sum"><small>' + esc(t('Not in Tally yet')) + '</small><b>' + amtH(pt) + '</b><span>' + esc(cnt(pend.length, 'payment')) + '</span>' +
        '<button class="btn btn--wa btn--full" data-rp="pend">' + I.wa + esc(t('Send report to the office')) + '</button></div>' : '') +
      (days.length ? days.map(d => { const L = list.filter(p => p.at.slice(0, 10) === d); return '<div class="pays__day"><div class="pays__dh"><b>' + bd(fdate(d)) + '</b><span>' + bd(amt(L.reduce((s, p) => s + p.amount, 0))) + '</span>' +
        '<button class="chip" data-rp="' + d + '">' + I.pdf + esc(t('Day report')) + '</button></div>' + L.map(row).join('') + '</div>'; }).join('') :
        '<div class="empty"><b>' + esc(t('No payments yet')) + '</b>' + esc(t('Open a customer, tick the bills they paid and tap Record payment.')) + '</div>') + '</div>');
    body.addEventListener('click', e => {
      const r = e.target.closest('[data-rp]');
      if (r) { const d = r.dataset.rp; if (d === 'pend') reportPdf(pendAll().sort((x, y) => x.at < y.at ? -1 : 1), t('Not in Tally yet') + ', ' + new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), 'wa'); else reportPdf(list.filter(p => p.at.slice(0, 10) === d).reverse(), new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), 'wa'); return; }
      const y = e.target.closest('[data-py]'); if (y) payDetail(PAYS.find(p => p.id === y.dataset.py));
    });
    openSheet(body);
  }
  function payDetail(p) {
    if (!p) return;
    const kv = [[t('Amount'), amt(p.amount)], [t('Paid by'), t(METH[p.method]) + (p.full ? '' : ' · ' + t('part payment'))], [t('Customer'), tidy(p.cust)],
      p.cheque && p.cheque.no ? [t('Cheque no.'), p.cheque.no] : null, p.cheque && p.cheque.bank ? [t('Bank'), p.cheque.bank] : null, p.cheque && p.cheque.date ? [t('Cheque date'), fdate(p.cheque.date)] : null,
      p.ref ? [t('Transfer ref.'), p.ref] : null, [t('Received by'), p.by], [t('Date'), new Date(p.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })],
      [t('Receipt'), p.no], [t('In Tally'), t(payPending(p) ? 'Not yet' : 'Yes')], p.note ? [t('Note'), p.note] : null].filter(Boolean);
    const body = h('<div class="bsheet"><h3>' + esc(t('Payment')) + ' · ' + bd(amt(p.amount)) + '</h3><div class="kv2">' + kv.map(r => '<div><span>' + esc(r[0]) + '</span><b>' + bd(r[1]) + '</b></div>').join('') + '</div>' +
      '<div class="pay__shot" data-im hidden><img alt=""></div>' +
      '<div class="bstate"><button class="btn btn--wa btn--full btn--big" data-r="wa">' + I.wa + esc(t('Send receipt on WhatsApp')) + '</button>' +
      '<div class="bstate__row"><button class="btn btn--ghost" data-r="view">' + I.pdf + '<span>' + esc(t('View PDF')) + '</span></button><button class="btn btn--ghost" data-r="share">' + I.share + '<span>' + esc(t('Share PDF')) + '</span></button><button class="btn btn--ghost" data-r="copy">' + I.copy + '<span>' + esc(t('Copy text')) + '</span></button></div></div>' +
      '<button class="pay__del" data-r="del">' + esc(t('Delete this payment')) + '</button></div>');
    if (p.photo) PDB.get(p.id).then(ph => { const u = ph ? ph.url : p.photoUrl; if (u) { const w = $('[data-im]', body); $('img', w).src = u; w.hidden = false; } });
    body.addEventListener('click', e => { const k = e.target.closest('[data-r]'); if (!k) return; const w = k.dataset.r;
      if (w === 'copy') copy(payLine(p), t('Receipt copied'));
      else if (w === 'del') confirmSheet(t('Delete this payment?'), t('Only if it was saved by mistake. The balance goes back up by {a}.', { a: amt(p.amount) }), t('Delete'), () => {
        PAYS = PAYS.filter(z => z.id !== p.id); store.set(PK, PAYS); PDB.del(p.id); refreshBal(); toast(t('Payment deleted')); });
      else recPdf(p, w); });
    openSheet(body); sheetBack = paysSheet;
  }

  // the last order for this customer on this phone: when, what it held, one tap to repeat it; and what each cart line cost last time
  function lastOrderOf(name) {
    const n = String(name || '').trim().toLowerCase(); if (n.length < 2) return null;
    return getOrders().find(x => !x.cancelled && String((x.cust && x.cust.name) || '').trim().toLowerCase() === n) || null;
  }
  function lastNote(name) {
    const x = lastOrderOf(name); if (!x) return '<div data-last></div>';
    const day = new Date(x.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const same = lines.map(l => { const p = x.lines.find(z => lineKey(z) === lineKey(l)); return p ? { l, p } : null; }).filter(Boolean);
    return '<div data-last class="lastn"><p>' + I.clock + '<span><b>' + esc(t('Last order {d}', { d: day })) + '</b> · ' + esc(cnt(x.lines.length, 'item')) + '</span><button class="btn btn--ghost" data-replast="' + x.id + '">' + esc(t('Repeat it')) + '</button></p>' +
      same.slice(0, 6).map(z => '<small dir="auto">' + esc(lineName(z.l)) + (z.l.s ? ' ' + bd(ts(z.l.s)) : '') + ': ' + esc(t('last time {q} pcs', { q: nfmt(z.p.q) })) + (z.p.p != null ? ' @ ' + money(z.p.p) : '') + (z.p.p != null && z.l.p != null && z.l.p < z.p.p ? ' · <b class="lastn__lo">' + esc(t('cheaper now')) + '</b>' : '') + '</small>').join('') + '</div>';
  }
  // the shop's colour from the office (cloud): green = fine, amber = careful, red = cash only or the owner approves. The dashboard sets the rules.
  const MARKW = { green: 'Good to sell on credit', amber: 'Careful: old money unpaid or near the limit', red: 'Cash only, or the owner must approve' };
  function shopMark(name) {
    const m = CLOUD && name ? CLOUD.colourOf(name) : null;
    if (!m || !MARKW[m.colour]) return '<span data-mark hidden></span>';
    return '<p class="smark smark--' + m.colour + '" data-mark><i></i><span><b>' + esc(t(MARKW[m.colour])) + '</b>' + (m.why ? '<small>' + esc(m.why) + '</small>' : '') + '</span></p>';
  }
  function balNote(name) {
    const b = balOf(name);
    if (!b) return '';
    return '<p class="balnote' + (b.od > 0 ? ' balnote--od' : b.v > 0.004 ? '' : ' balnote--ok') + '">' + I.bal + '<span><b>' + bd(balShort(b)) + '</b>' +
      (b.od > 0 ? ' · ' + esc(t('{a} overdue', { a: amt(b.od) })) : '') + '<small>' + esc(t('Balance as of {d}', { d: balAt() })) + '</small></span></p>';
  }
  const monName = ym => { const d = new Date(ym + '-15T12:00:00'); try { return d.toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric' }); } catch (e) { return ym; } };
  const monShort = ym => { const d = new Date(ym + '-15T12:00:00'); try { return d.toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { month: 'short', year: 'numeric' }); } catch (e) { return ym; } };
  const monEn = ym => new Date(ym + '-15T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  // the bills of one month ('' = all), with their total, overdue part and ages
  function balPart(b, mon) {
    const L = (b.bl || []).map(y => billOf(y, b)).filter(x => (!mon || x.d.slice(0, 7) === mon) && (x.left > 0.004 || x.v < 0));
    const tot = L.reduce((s, x) => s + x.left, 0), od = L.reduce((s, x) => s + (x.od && x.left > 0 ? x.left : 0), 0);
    const ages = [0, 0, 0, 0]; L.forEach(x => { if (x.left > 0) ages[ageTone(x.days)] += x.left; });
    return { L, tot: mon ? tot : b.v, od: mon ? Math.min(od, Math.max(tot, 0)) : (b.od || 0), ages: mon || !b.age ? ages : b.age };
  }
  function balText(b, mon) {
    const P = balPart(b, mon);
    return '*' + BR.full + '*\n' + t('Statement of account') + (mon ? ' · ' + monName(mon) : '') + '\n\n*' + tidy(b.n) + '*' + (b.reg ? '\n' + b.reg : '') + '\n\n' +
      (P.tot > 0.004 ? t(mon ? 'Due for {m}' : 'Balance due', { m: monName(mon) }) + ': *' + amt(P.tot) + '*' : P.tot < -0.004 ? t('Advance with us') + ': ' + amt(P.tot) : t('Nothing due')) +
      (P.od > 0 ? '\n' + t('Overdue') + ': ' + amt(P.od) : '') + (mon ? '\n' + t('Whole account') + ': ' + amt(b.v) : '') +
      (P.L.length ? '\n\n' + t('Unpaid bills') + ' (' + nfmt(P.L.length) + '):' + P.L.map(x => '\n' + fdate(x.d) + (x.ref ? ' · ' + x.ref : '') + ' · ' + amt(x.left) + (x.v < 0 ? ' ' + t('credit') : '') + (x.paid > 0.004 ? ' (' + t('{a} collected', { a: amt(x.paid) }) + ')' : '') + ' · ' + t('{n} days', { n: nfmt(x.days) })).join('') : '') +
      '\n\n' + t('As of {d}', { d: balAt() });
  }
  // the statement as an A4 PDF: view it, send it to a WhatsApp chat, or to any app
  async function balPdf(b, mon, how) {
    if (pdfBusy) return; pdfBusy = true;
    toast(t('Making the statement…'));
    try {
      const P = balPart(b, mon), no = 'SOA-' + (ACCT_.at || '').replace(/-/g, '') + (mon ? '-' + mon.replace('-', '') : '');
      const b64 = await window.FT_STATEMENT_PDF({
        no, at: ACCT_.at, period: mon ? monEn(mon) : '', accent: BR.pdfAccent, dark: BR.pdfDark, cust: { name: tidy(b.n), reg: b.reg },
        bills: P.L.map(x => ({ d: x.d, ref: x.ref + (x.paid > 0.004 ? ' (part paid)' : ''), v: x.left, due: x.due, days: x.days, od: x.od })), ages: P.ages, total: P.tot, overdue: P.od, all: mon ? b.v : null,
        shop: { name: BR.full, short: BR.name, address: BR.address, city: BR.city, phone: BR.phone, mobile: BR.mobile || '', wa: BR.waShow, email: BR.email, logo: BR.pdfLogo }
      });
      const name = 'Statement-' + tidy(b.n).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + (mon ? '-' + monEn(mon).replace(' ', '-') : '') + '.pdf';
      const cap = BR.name + ' · ' + t('Statement of account') + ' · ' + tidy(b.n) + (mon ? ' · ' + monName(mon) : '') + ' · ' + amt(P.tot);
      window.__lastPdf = b64;
      if (N && how === 'view' && N.viewFile) N.viewFile(b64, name, 'application/pdf');
      else if (N && N.shareFile) N.shareFile(b64, name, 'application/pdf', cap, how === 'wa' ? 'wa' : '');
      else webPdf(b64, name, cap, how === 'view');
      toast(t('Statement ready'));
    } catch (e) { toast(t('Could not make the statement. Try again.')); }
    pdfBusy = false;
  }
  function balSheet(b, keep) {
    const kv = [[t('Overdue'), b.od > 0 ? amt(b.od) : (b.od === 0 ? t('None') : '')], [t('Oldest unpaid bill'), b.days > 0 ? t('{n} days', { n: nfmt(b.days) }) : ''],
      [t('Unpaid bills'), b.bills && !b.bl ? nfmt(b.bills) : ''], [t('As of'), balAt()]].filter(r => r[1]);
    const ALL = b.bl ? b.bl.map(y => billOf(y, b)) : [];
    const MONS = [...new Set(ALL.map(x => x.d.slice(0, 7)))].sort().reverse();
    const sel = new Set((keep || []).filter(k => ALL.some(x => payKey(x.d, x.ref) === k && x.left > 0.004)));
    let bsort = 'old', mon = '';
    const bills = () => { const L = ALL.filter(x => !mon || x.d.slice(0, 7) === mon); return (bsort === 'old' ? L : L.slice().reverse()).map(x => {
      const k = payKey(x.d, x.ref), done = x.left <= 0.004 && x.v > 0, on = sel.has(k);
      return '<div class="bbill' + (x.od && x.left > 0.004 ? ' is-od' : '') + (done ? ' is-paid' : '') + (on ? ' is-sel' : '') + '"' + (done || x.v <= 0 ? '' : ' data-tick="' + esc(k) + '"') + '>' +
        '<span class="bbill__ck">' + (done ? I.check : on ? I.check : '') + '</span><span class="bbill__d"><b>' + bd(fdate(x.d)) + '</b><small dir="ltr">' + esc(x.ref) + '</small></span>' +
        '<span class="bbill__age t' + ageTone(x.days) + '">' + (done ? esc(t('Collected')) : esc(t('{n} days', { n: nfmt(x.days) })) + (x.due ? '<small>' + esc(t('due {d}', { d: fdate(x.due) })) + '</small>' : '')) + '</span>' +
        '<b class="bbill__v' + (x.v < 0 ? ' is-cr' : '') + '">' + amtH(done ? x.v : x.left) + (x.v < 0 ? '<small>' + esc(t('credit')) + '</small>' : x.paid > 0.004 && !done ? '<small>' + esc(t('{a} collected', { a: amtK(x.paid) })) + '</small>' : '') + '</b></div>'; }).join(''); };
    const foot = () => { const P = balPart(b, mon); return '<span>' + esc(mon ? t('Total for {m}', { m: monName(mon) }) : t('Total')) + (P.od > 0 ? '<small>' + esc(t('{a} overdue', { a: amt(P.od) })) + '</small>' : '') + '</span><b>' + amtH(P.tot) + '</b>'; };
    const stLabel = () => mon ? t('Statement for {m}', { m: monName(mon) }) : t('Statement, all unpaid bills');
    const selSum = () => round2(ALL.filter(x => sel.has(payKey(x.d, x.ref))).reduce((s, x) => s + x.left, 0));
    const bar = () => sel.size ? '<span><b>' + esc(cnt(sel.size, 'bill') + ' ' + t('ticked')) + '</b>' + bd(amt(selSum())) + '</span><button class="btn btn--main" data-bk="pay">' + esc(t('Record payment')) + '</button>' : '';
    const tone = b.v <= 0.004 ? ' is-ok' : ' t' + ageTone(b.days);
    const body = h('<div class="bsheet"><div class="bsheet__h"><span class="bav' + tone + '">' + esc(initials(b.n)) + '</span><div><h3 dir="auto">' + esc(tidy(b.n)) + '</h3>' + (b.reg ? '<span>' + esc(b.reg) + '</span>' : '') + '</div></div>' +
      '<div class="bsheet__big' + (b.od > 0 ? ' is-od' : b.v > 0.004 ? '' : ' is-ok') + '"><small>' + esc(t(b.v > 0.004 ? 'Balance due' : b.v < -0.004 ? 'Advance with us' : 'Nothing due')) + '</small><b>' + amtH(b.v) + '</b>' +
        (b.pend > 0.004 ? '<p class="bsheet__pend">' + I.check + esc(t('{a} collected by you, not in Tally yet', { a: amt(b.pend) })) + '</p>' : '') +
        (b.age && b.v > 0.004 ? '<p class="acap">' + esc(t('Unpaid by age, in days')) + '</p>' + ageBar(b.age, 'abar--big') + '<div class="aleg">' + b.age.map((x, i) => '<div class="' + (x > 0 ? '' : 'is-zero') + '"><span><i class="a' + i + '"></i>' + bd(AGES[i]) + '</span><b>' + bd(x > 0 ? amtK(x) : '0') + '</b></div>').join('') + '</div>' : '') + '</div>' +
      '<button class="btn btn--main btn--full btn--big bpaybtn" data-bk="pay">' + I.check + esc(t('Record a payment')) + '</button>' +
      '<div class="kv2">' + kv.map(r => '<div><span>' + esc(r[0]) + '</span><b>' + bd(r[1]) + '</b></div>').join('') + '</div>' +
      (ALL.length ? '<div class="bbills"><div class="bbills__h"><b>' + esc(t('Unpaid bills')) + ' <i data-bn>' + nfmt(ALL.length) + '</i></b><button class="chip chip--sort" data-bk="sort">' + I.sort + '<span>' + esc(t('Oldest first')) + '</span></button></div>' +
        '<p class="bbills__tip">' + esc(t('Tick the bills they are paying, then tap Record payment.')) + '</p>' +
        (MONS.length > 1 ? '<div class="chips bmons">' + [''].concat(MONS).map(m => '<button class="chip' + (m === mon ? ' is-on' : '') + '" data-bm="' + m + '">' + esc(m ? monShort(m) : t('All months')) + (m ? ' <b>' + nfmt(ALL.filter(x => x.d.slice(0, 7) === m).length) + '</b>' : '') + '</button>').join('') + '</div>' : '') +
        '<div class="bbills__th"><span></span><span>' + esc(t('Date · Bill no.')) + '</span><span>' + esc(t('Age')) + '</span><span>' + esc(t('Amount')) + '</span></div>' +
        '<div class="bbills__l">' + bills() + '</div><div class="bbills__tot">' + foot() + '</div></div>' : '') +
      '<div class="bstate"><p class="bstate__t">' + I.pdf + '<b data-bst>' + esc(stLabel()) + '</b></p>' +
        '<button class="btn btn--wa btn--full btn--big" data-bk="pwa">' + I.wa + esc(t('Send statement on WhatsApp')) + '</button>' +
        '<div class="bstate__row"><button class="btn btn--ghost" data-bk="pview">' + I.pdf + '<span>' + esc(t('View PDF')) + '</span></button><button class="btn btn--ghost" data-bk="pshare">' + I.share + '<span>' + esc(t('Share PDF')) + '</span></button><button class="btn btn--ghost" data-bk="copy">' + I.copy + '<span>' + esc(t('Copy text')) + '</span></button></div>' +
        '<button class="bstate__txt" data-bk="wa">' + esc(t('Or send it as a WhatsApp message')) + '</button></div>' +
      '<div class="paybar" data-pbar>' + bar() + '</div></div>');
    const repaint = () => { $('.bbills__l', body).innerHTML = bills(); const pb = $('[data-pbar]', body); pb.innerHTML = bar(); pb.classList.toggle('is-on', sel.size > 0); };
    body.addEventListener('click', e => {
      const tk = e.target.closest('[data-tick]');
      if (tk) { const k = tk.dataset.tick; if (sel.has(k)) sel.delete(k); else sel.add(k); buzz(); repaint(); return; }
      const m = e.target.closest('[data-bm]');
      if (m) { mon = m.dataset.bm; $$('[data-bm]', body).forEach(x => x.classList.toggle('is-on', x === m)); $('.bbills__tot', body).innerHTML = foot();
        $('[data-bn]', body).textContent = nfmt(balPart(b, mon).L.length); $('[data-bst]', body).textContent = stLabel(); repaint(); return; }
      const k = e.target.closest('[data-bk]'); if (!k) return;
      const w = k.dataset.bk;
      if (w === 'sort') { bsort = bsort === 'old' ? 'new' : 'old'; $('span', k).textContent = t(bsort === 'old' ? 'Oldest first' : 'Newest first'); repaint(); return; }
      if (w === 'pay') payFlow(b, ALL.filter(x => sel.has(payKey(x.d, x.ref))).map(x => payKey(x.d, x.ref)));
      else if (w === 'pwa') balPdf(b, mon, 'wa'); else if (w === 'pview') balPdf(b, mon, 'view'); else if (w === 'pshare') balPdf(b, mon, 'share');
      else if (w === 'wa') open(waLink('', balText(b, mon))); else copy(balText(b, mon), t('Balance copied'));
    });
    openSheet(body);
    if (sel.size) repaint();
  }
  function initials(n) {
    const w = String(n).replace(/[^A-Za-z0-9؀-ۿ ]+/g, ' ').split(/\s+/).filter(x => x && !/^(AL|EL|THE|AND|OF)$/i.test(x));
    return ((w[0] || '?').charAt(0) + (w[1] ? w[1].charAt(0) : '')).toUpperCase();
  }
  function viewBal() {
    const el = h('<section class="bal"></section>');
    const v = { el };
    let q = '', f = 'all', rg = '', ag = -1, sort = store.get('bal-sort', 'big');
    if (!BAL.length) {
      el.innerHTML = pageHead(t('Balances')) + '<div class="view__pad"><div class="empty">' + I.bal.replace('<svg', '<svg width="60" height="60"') + '<b>' + esc(t('No balances yet')) + '</b>' +
        esc(t('The office loads them from Tally. Once they are in, every customer\'s balance shows here.')) + '</div></div>';
      return v;
    }
    function draw() {
    const due = BAL.filter(b => b.v > 0.004), od = BAL.filter(b => b.od > 0), adv = BAL.filter(b => b.v < -0.004);
    const sum = a => a.reduce((x, b) => x + b.v, 0), odSum = od.reduce((x, b) => x + b.od, 0);
    const AG = [0, 1, 2, 3].map(i => BAL.reduce((x, b) => x + (b.age ? b.age[i] : 0), 0)), agSum = AG.reduce((x, y) => x + y, 0);
    const old = balAge();
    const REGS = [...new Set(BAL.map(b => b.reg).filter(Boolean))].sort();
    const FIL = [['all', t('All'), BAL.length], ['od', t('Overdue'), od.length], ['adv', t('Advance'), adv.length]].filter(x => x[0] === 'all' || x[2]);
    const SORTS = { big: t('Biggest first'), old: t('Oldest first'), az: t('A to Z') };
    const row = b => {
      const ok = b.v <= 0.004, sub = [b.reg, b.bills ? cnt(b.bills, 'bill') : '', b.days > 0 && !ok ? t('{n} days', { n: nfmt(b.days) }) : ''].filter(Boolean);
      return '<button class="brow" data-bal="' + BAL.indexOf(b) + '"><span class="bav' + (ok ? ' is-ok' : ' t' + ageTone(b.days)) + '">' + esc(initials(b.n)) + '</span>' +
        '<span class="brow__t"><b dir="auto">' + esc(tidy(b.n)) + '</b><span class="brow__s">' + sub.map(x => bd(x)).join(' · ') + '</span>' + (ok ? '' : ageBar(b.age)) + '</span>' +
        '<span class="brow__v' + (ok ? ' is-ok' : '') + '">' + amtH(b.v) + (b.od > 0 ? '<small class="is-od">' + esc(t('{a} overdue', { a: amtK(b.od) })) + '</small>' :
          b.v < -0.004 ? '<small>' + esc(t('advance')) + '</small>' : ok ? '<small>' + esc(t('Nothing due')) + '</small>' : '<small class="is-fine">' + esc(t('Not overdue')) + '</small>') + '</span></button>';
    };
    function list() {
      const qq = norm(q);
      let a = BAL.filter(b => (!rg || b.reg === rg) && (ag < 0 || (b.age && b.age[ag] > 0)) && (f === 'all' || (f === 'od' ? b.od > 0 : b.v < -0.004)) && (!qq || norm(b.n + ' ' + b.reg).indexOf(qq) > -1));
      a = a.slice().sort(sort === 'az' ? (x, y) => x.n.localeCompare(y.n) : sort === 'old' ? (x, y) => (y.days || 0) - (x.days || 0) || y.v - x.v :
        ag >= 0 ? (x, y) => y.age[ag] - x.age[ag] : f === 'od' ? (x, y) => y.od - x.od : (x, y) => Math.abs(y.v) - Math.abs(x.v));
      const tot = a.reduce((x, b) => x + b.v, 0);
      return (a.length ? '<p class="balrows__n">' + esc(cnt(a.length, 'customer')) + '<b>' + bd(amt0(tot)) + '</b></p>' + a.slice(0, 400).map(row).join('') + (a.length > 400 ? '<p class="foot">' + esc(t('Search to find the rest')) + '</p>' : '') :
        '<div class="empty"><b>' + esc(t('No customer found')) + '</b>' + esc(t('Try part of the name.')) + '</div>');
    }
    v.list = list;
    const chip = (on, data, label, n) => '<button class="chip' + (on ? ' is-on' : '') + '" ' + data + '>' + esc(label) + ' <b>' + nfmt(n) + '</b></button>';
    const P = pendAll(), pt = P.reduce((s, p) => s + p.amount, 0);
    el.innerHTML = pageHead(t('Balances')) + '<div class="view__pad">' +
      '<div class="baltot"><div class="baltot__top"><small>' + esc(t('To collect')) + '</small><b>' + bd(amt0(sum(due))) + '</b>' +
        '<span>' + esc(cnt(due.length, 'customer')) + '</span></div>' +
        (agSum > 0 ? '<p class="acap">' + esc(t('Unpaid by age, in days')) + '</p>' + ageBar(AG, 'abar--hero') + '<div class="aleg aleg--hero">' + AG.map((x, i) => '<button data-ag="' + i + '"' + (x > 0 ? '' : ' class="is-zero"') + '><span><i class="a' + i + '"></i>' + bd(AGES[i]) + '</span><b>' + bd(amtK(x)) + '</b></button>').join('') + '</div>' : '') +
        (od.length ? '<div class="baltot__od">' + I.bal + '<span><b>' + bd(t('{a} overdue', { a: amt0(odSum) })) + '</b> · ' + esc(cnt(od.length, 'customer')) + (agSum > 0 ? '<small>' + esc(t('Unpaid for more than 60 days')) + '</small>' : '') + '</span></div>' : '') +
        '<p class="baltot__at' + (old > 3 ? ' is-old' : '') + '">' + I.sync + '<span>' + esc(t('From Tally, as of {d}', { d: balAt() })) + (old > 3 ? ' · ' + esc(t('{n} days old', { n: nfmt(old) })) : '') + '</span></p></div>' +
      (PAYS.length ? '<button class="bcoll" data-coll><span class="bcoll__i">' + I.check + '</span><span class="bcoll__t"><b>' + esc(t('Payments collected')) + '</b><small>' +
        esc(P.length ? t('{a} not in Tally yet', { a: amt(pt) }) + ' · ' + cnt(P.length, 'payment') : t('All in Tally')) + '</small></span>' + I.chev + '</button>' : '') +
      '<label class="sfield sfield--sm">' + I.search + '<input type="search" data-bq placeholder="' + esc(t('Find a customer')) + '" value="' + esc(q) + '"></label>' +
      '<div class="chips bal__chips">' + FIL.map(x => chip(x[0] === f, 'data-bf="' + x[0] + '"', x[1], x[2])).join('') +
        '<button class="chip chip--sort" data-bs>' + I.sort + '<span>' + esc(SORTS[sort] || SORTS.big) + '</span></button></div>' +
      (REGS.length > 1 ? '<div class="chips bal__chips">' + [''].concat(REGS).map(x => chip(x === rg, 'data-br="' + esc(x) + '"', x || t('All emirates'), x ? BAL.filter(b => b.reg === x).length : BAL.length)).join('') + '</div>' : '') +
      '<div class="balrows" id="balrows">' + list() + '</div></div>';
    $('[data-bq]', el).addEventListener('input', e => { q = e.target.value; redraw(); });
    if (ag >= 0) { $$('[data-ag]', el).forEach(x => x.classList.toggle('is-on', +x.dataset.ag === ag)); }
    }
    const redraw = () => { $('#balrows', el).innerHTML = v.list(); };
    draw();
    v.refresh = () => { const sc = el.scrollTop; draw(); el.scrollTop = sc; v.dirty = false; };
    el.addEventListener('click', e => {
      if (e.target.closest('[data-coll]')) { paysSheet(); return; }
      const r = e.target.closest('[data-bal]'); if (r) { balSheet(BAL[+r.dataset.bal]); return; }
      const a = e.target.closest('[data-ag]'); if (a) { const i = +a.dataset.ag; ag = ag === i ? -1 : i; $$('[data-ag]', el).forEach(x => x.classList.toggle('is-on', +x.dataset.ag === ag)); el.classList.toggle('is-ag', ag >= 0); redraw(); return; }
      const c = e.target.closest('[data-bf]'); if (c) { f = c.dataset.bf; $$('[data-bf]', el).forEach(x => x.classList.toggle('is-on', x === c)); redraw(); return; }
      const br = e.target.closest('[data-br]'); if (br) { rg = br.dataset.br; $$('[data-br]', el).forEach(x => x.classList.toggle('is-on', x === br)); redraw(); return; }
      const s2 = e.target.closest('[data-bs]'); if (s2) { sort = sort === 'big' ? 'old' : sort === 'old' ? 'az' : 'big'; store.set('bal-sort', sort); $('span', s2).textContent = SORTS[sort]; redraw(); }
    });
    return v;
  }

  /* ================= PDFs: the catalogues packed in the app (Bait Al Maqdis: one per group) ================= */
  const pdfTitle = p => tn(t(p.title));
  const pdfMeta = p => p.n ? cnt(p.n, 'product') + ' · ' + t('{n} pages', { n: p.pages }) + ' · ' + p.mb + ' MB' : t(p.sub) + ' · ' + p.mb + ' MB';
  // open it, send it straight to WhatsApp, or hand it to any app
  function pdfDo(p, how) {
    const path = DIR + p.file;
    if (N && how === 'open' && N.viewAsset) return N.viewAsset(path);
    if (N && how === 'wa' && N.shareAssetWa) return N.shareAssetWa(path, pdfTitle(p));
    if (N && N.shareAsset) return N.shareAsset(path, pdfTitle(p));
    if (window.FT_PDF_VIEW) return fetch(path).then(r => r.arrayBuffer()).then(buf => window.FT_PDF_VIEW(new Uint8Array(buf), p.title));
    if (how === 'open') return window.open(path, '_blank');
    shareWebFile(path, p.title);
  }
  function viewPdfs() {
    const list = PDFS;
    const el = h('<section class="pdfv">' + pageHead(t('Catalogues')) + '<div class="view__pad"><p class="hint">' + esc(t('{n} PDF catalogues. Tap a cover to open it.', { n: nfmt(list.length) })) + '</p>' +
      '<div class="pdfgrid">' + list.map((p, i) =>
        '<div class="pdfk tile" style="animation-delay:' + Math.min(i, 10) * 40 + 'ms">' +
          '<button class="pdfk__cv" data-pdf="' + i + '" data-how="open" aria-label="' + esc(t('Open')) + '">' + (p.cover ? '<img src="' + esc(p.cover) + '" alt="" loading="lazy">' : '<span class="pdfk__ph">' + I.pdf + '</span>') + '<i>PDF</i></button>' +
          '<b>' + esc(pdfTitle(p)) + '</b><span>' + esc(p.n ? cnt(p.n, 'product') + ' · ' + t('{n} pages', { n: p.pages }) : pdfMeta(p)) + '</span>' +
          '<span class="pdfk__b"><button class="btn btn--wa" data-pdf="' + i + '" data-how="wa" aria-label="WhatsApp">' + I.wa + '<span>' + esc(t('Send')) + '</span></button>' +
          '<button class="btn btn--ghost" data-pdf="' + i + '" data-how="share" aria-label="' + esc(t('Other apps')) + '">' + I.share + '</button></span>' +
        '</div>').join('') + '</div></div></section>');
    el.addEventListener('click', e => { const b = e.target.closest('[data-pdf]'); if (!b) return; buzz(); pdfDo(list[+b.dataset.pdf], b.dataset.how); });
    return { el };
  }
  // one group's catalogue, from that group's screen
  function pdfSheet(p) {
    const b = h('<div class="psheet"><div class="psheet__h">' + (p.cover ? '<img src="' + esc(p.cover) + '" alt="">' : '') + '<div><small>' + esc(t('PDF catalogue')) + '</small><b>' + esc(pdfTitle(p)) + '</b><span>' + esc(pdfMeta(p)) + '</span></div></div>' +
      '<button class="btn btn--wa btn--full btn--big" data-how="wa">' + I.wa + esc(t('Send on WhatsApp')) + '</button>' +
      '<div class="prow2"><button class="btn btn--ghost" data-how="open">' + I.pdf + esc(t('Open')) + '</button><button class="btn btn--ghost" data-how="share">' + I.share + esc(t('Other apps')) + '</button></div></div>');
    b.addEventListener('click', e => { const x = e.target.closest('[data-how]'); if (x) { buzz(); closeSheet(); pdfDo(p, x.dataset.how); } });
    openSheet(b);
  }

  /* ================= choosing products to send a customer (Bait Al Maqdis, Modern Electric) =================
     Select (or a long press on a card) starts it; taps choose cards in any group or from search; Send makes a picture, a PDF
     or a text of just those products, with or without prices, for WhatsApp or any app. */
  const SEL = new Set();
  let selecting = false;
  const selbar = ROWS ? h('<div id="selbar" role="region" aria-label="' + esc(t('Chosen products')) + '"><button class="selbar__x" data-selx aria-label="' + esc(t('Cancel')) + '">' + I.x + '</button>' +
    '<div class="selbar__t"><b></b><span></span></div><button class="selbar__go" data-selshare>' + I.share + '<span>' + esc(t('Send')) + '</span></button></div>') : null;
  if (selbar) document.body.appendChild(selbar);
  function paintSel(r) {
    if (!ROWS) return;
    $$('.flip[data-item]', r || document).forEach(c => c.classList.toggle('is-sel', SEL.has(c.dataset.item)));
    document.body.classList.toggle('is-selecting', selecting);
    const on = selecting || SEL.size > 0;
    selbar.classList.toggle('is-on', on);
    $('b', selbar).textContent = SEL.size ? t('{n} chosen', { n: nfmt(SEL.size) }) : t('Choose products');
    $('span', selbar).textContent = t(SEL.size ? 'Tap Send for a picture, PDF or text' : 'Tap the products to send');
    $('[data-selshare]', selbar).disabled = !SEL.size;
    vFab();
  }
  function setSelecting(on) {
    if (on && ROLE === 'warehouse') return;   // choosing products to send a customer is for salesmen
    selecting = on;
    if (on) $$('.flip.is-flipped').forEach(c => flipTo(c, false));
    if (!on) SEL.clear();
    paintSel();
  }
  function toggleSel(o) {
    if (ROLE === 'warehouse') return;
    if (SEL.has(o.id)) SEL.delete(o.id); else SEL.add(o.id);
    selecting = true;
    paintSel();
  }
  function endSelect() { setSelecting(false); }

  /* ---- what is sent: a picture (one long image), PDF pages (A4) or text ---- */
  const SW = 1080, SP = 40, BW = SW - 2 * SP, PAGE_H = Math.round(SW * 297 / 210);
  const FONT = '"Poppins","Segoe UI",Tahoma,sans-serif';
  const imgs = {};
  const loadImg = src => imgs[src] || (imgs[src] = new Promise(res => {
    if (!src) return res(null);
    const i = new Image(); i.onload = () => res(i.naturalWidth ? i : null); i.onerror = () => res(null); i.src = src;
  }));
  const rgb = a => 'rgb(' + a.join(',') + ')';
  const darkHead = () => { const c = (BR.head || '#ffffff').replace('#', ''); return parseInt(c.slice(0, 2), 16) + parseInt(c.slice(2, 4), 16) + parseInt(c.slice(4, 6), 16) < 300; };
  function canvas(w, hh) { const c = document.createElement('canvas'); c.width = w; c.height = Math.max(1, Math.ceil(hh)); return c; }
  // drawing in reading order: x from the left in English, from the right in Arabic
  function pen(c) {
    const g = c.getContext('2d'), W = c.width, r = lang === 'ar';
    g.direction = r ? 'rtl' : 'ltr'; g.textBaseline = 'alphabetic';
    return {
      g, r,
      x: (x, w) => r ? W - x - (w || 0) : x,
      text(s, x, y, end) { s = String(s); g.direction = r && RTL_CH.test(s) ? 'rtl' : 'ltr'; g.textAlign = (!!end) !== r ? 'right' : 'left'; g.fillText(s, r ? W - x : x, y); },
      font(w, px) { g.font = w + ' ' + px + 'px ' + FONT; }
    };
  }
  function rr(g, x, y, w, hh, r) {
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + hh - r);
    g.quadraticCurveTo(x + w, y + hh, x + w - r, y + hh); g.lineTo(x + r, y + hh); g.quadraticCurveTo(x, y + hh, x, y + hh - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  function fitText(g, s, max) { s = String(s); if (g.measureText(s).width <= max) return s; while (s.length > 1 && g.measureText(s + '…').width > max) s = s.slice(0, -1); return s + '…'; }
  function wrapText(g, s, max, lines) {
    const out = []; let cur = '';
    String(s).split(/\s+/).filter(Boolean).forEach(w => {
      const tryS = cur ? cur + ' ' + w : w;
      if (!cur || g.measureText(tryS).width <= max) cur = tryS; else { out.push(cur); cur = w; }
    });
    if (cur) out.push(cur);
    const fixed = out.map(l => fitText(g, l, max));
    if (fixed.length > lines) { fixed.length = lines; fixed[lines - 1] = fitText(g, fixed[lines - 1] + ' …', max); }
    return fixed;
  }
  function contain(g, img, x, y, w, hh) {
    const k = Math.min(w / img.naturalWidth, hh / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k;
    g.drawImage(img, x + (w - iw) / 2, y + (hh - ih) / 2, iw, ih);
  }
  const ACC = () => rgb(BR.pdfAccent || [238, 122, 20]);
  // one product: photo, group, name, and a table of its sizes, part numbers and (if asked) prices
  async function productCard(o, prices) {
    const PAD = 30, PH = 220, TX = PAD + PH + 30, TW = BW - TX - PAD, img = await loadImg(o.img);
    const meas = pen(canvas(10, 10)), g0 = meas.g;
    meas.font('700', 34); const name = wrapText(g0, tn(o.n), TW, 3);
    const label = (lang === 'ar' ? tn(o.c.name) + ' · ' + tn(o.sec) : (o.c.name + ' · ' + o.sec).toUpperCase());
    const hasSize = o.r.some(r => r[1]), hasCode = o.r.some(r => r[0]);
    meas.font('600', 23); const codeW = hasCode ? Math.max.apply(null, o.r.map(r => g0.measureText(r[0] || '').width)) : 0;
    const stacked = hasSize && hasCode && codeW > 330;   // long codes (Modern Electric's Tally names): under the size
    const RH = stacked ? 76 : 46, HH = 42, BL = stacked ? 34 : 31;
    // a long list of sizes goes in two columns side by side
    const NC = !stacked && o.r.length > 4 && codeW < (prices ? 190 : 250) ? 2 : 1, PER = Math.ceil(o.r.length / NC), CG = 26;
    const topH = Math.max(PH, 34 + name.length * 44 + 46);
    const H = PAD + topH + 20 + HH + PER * RH + PAD;
    const c = canvas(BW, H), p = pen(c), g = p.g;
    g.fillStyle = '#ffffff'; rr(g, 1, 1, BW - 2, H - 2, 26); g.fill(); g.strokeStyle = '#e4e0d9'; g.lineWidth = 2; g.stroke();
    // photo
    g.save(); rr(g, p.x(PAD, PH), PAD, PH, PH, 18); g.clip(); g.fillStyle = '#ffffff'; g.fillRect(p.x(PAD, PH), PAD, PH, PH);
    if (img) contain(g, img, p.x(PAD, PH) + 14, PAD + 14, PH - 28, PH - 28);
    else { g.fillStyle = '#f2f0ec'; g.fillRect(p.x(PAD, PH), PAD, PH, PH); }
    g.restore(); g.strokeStyle = '#ece9e4'; rr(g, p.x(PAD, PH), PAD, PH, PH, 18); g.stroke();
    // words
    g.fillStyle = ACC(); p.font('600', 19); p.text(fitText(g, label, TW), TX, PAD + 26);
    g.fillStyle = '#17181c'; p.font('700', 34); name.forEach((l, i) => p.text(l, TX, PAD + 34 + 40 + i * 44));
    g.fillStyle = '#6d7079'; p.font('400', 22);
    const meta = o.r.length > 1 ? cnt(o.r.length, 'size') : [ts(o.r[0][1]), o.r[0][0]].filter(Boolean).join(' · ');
    p.text(fitText(g, meta, TW), TX, PAD + 34 + 40 + name.length * 44 + 10);
    // the table: size, part no. and price, in one or two columns
    const y0 = PAD + topH + 20, CW = (BW - 2 * PAD - (NC - 1) * CG) / NC, two = NC > 1;
    const PW = prices ? (two ? 150 : 210) : 0, fs = two ? 22 : 24;
    for (let k = 0; k < NC; k++) {
      const x0 = PAD + k * (CW + CG), rows = o.r.slice(k * PER, k * PER + PER), xEnd = x0 + CW, codeEnd = xEnd - (prices ? PW + 20 : 0);
      if (!rows.length) continue;
      let y = y0;
      g.fillStyle = '#6d7079'; p.font('600', 17);
      p.text((hasSize ? t('Size') : t(BR.codeLabel || 'Part no.')).toUpperCase(), x0 + 12, y + 28);
      if (hasSize && hasCode && !stacked) p.text(t(BR.codeLabel || 'Part no.').toUpperCase(), codeEnd - 12, y + 28, true);
      if (prices) p.text(t('Price').toUpperCase(), xEnd - 12, y + 28, true);
      g.fillStyle = '#17181c'; g.fillRect(p.x(x0, CW), y + HH - 3, CW, 3);
      y += HH;
      rows.forEach((r, i) => {
        if (i % 2) { g.fillStyle = '#f8f6f2'; g.fillRect(p.x(x0, CW), y, CW, RH); }
        g.fillStyle = '#eeebe6'; g.fillRect(p.x(x0, CW), y + RH - 1, CW, 1);
        p.font('600', fs - 1); const cw = hasCode && !stacked && r[0] ? g.measureText(r[0]).width : 0;
        const sizeMax = (prices ? xEnd - PW - 20 : xEnd) - x0 - 24 - (hasSize && hasCode && !stacked ? cw + 24 : 0);
        if (hasSize) {
          g.fillStyle = '#17181c'; p.font('500', fs); p.text(fitText(g, ts(r[1]) || '–', sizeMax), x0 + 12, y + BL);
          if (hasCode && stacked) { g.fillStyle = '#6d7079'; p.font('400', 19); p.text(fitText(g, r[0] || '', (prices ? xEnd - PW - 20 : xEnd) - x0 - 24), x0 + 12, y + 64); }
          else if (hasCode) { g.fillStyle = '#17181c'; p.font('600', fs - 1); p.text(r[0] || '–', codeEnd - 12, y + BL, true); }
        } else { g.fillStyle = '#17181c'; p.font('600', fs - 1); p.text(fitText(g, r[0] || '–', sizeMax), x0 + 12, y + BL); }
        if (prices) {
          const has = r[2] != null; g.fillStyle = has ? ACC() : '#8b8e95'; p.font(has ? '700' : '400', has ? fs : 18);
          p.text(has ? money(r[2]) : t('On request'), xEnd - 12, y + (stacked ? 40 : BL), true);
        }
        y += RH;
      });
    }
    return c;
  }
  // the shop's band at the top: its logo, and how to reach it
  async function headBand(w, hh, small) {
    const c = canvas(w, hh), p = pen(c), g = p.g, dark = darkHead(), logo = await loadImg(dark ? BR.logo : (BR.pdfLogo || BR.logo));   // a white band takes the dark logo
    g.fillStyle = BR.head || '#ffffff'; g.fillRect(0, 0, w, hh);
    g.fillStyle = ACC(); g.fillRect(0, hh - 8, w, 8);
    if (logo) { const lh = small ? 58 : 104, lw = Math.min(small ? 260 : 380, logo.naturalWidth * lh / logo.naturalHeight); contain(g, logo, p.x(SP, lw), (hh - 8 - lh) / 2, lw, lh); }
    g.fillStyle = ACC(); p.font('600', small ? 16 : 18); p.text(t('Product details').toUpperCase(), w - SP, small ? 40 : 58, true);
    g.fillStyle = dark ? '#ffffff' : '#17181c'; p.font('700', small ? 24 : 32); p.text(BR.phone || BR.name, w - SP, small ? 72 : 102, true);
    if (!small && BR.email) { g.fillStyle = dark ? '#b9bac0' : '#6d7079'; p.font('400', 20); p.text(BR.email, w - SP, 138, true); }
    return c;
  }
  function footBand(w, hh, pageNo) {
    const c = canvas(w, hh), p = pen(c), g = p.g;
    g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, w, hh); g.fillStyle = '#d9d5ce'; g.fillRect(SP, 0, w - 2 * SP, 2);
    g.fillStyle = '#17181c'; p.font('700', 22); p.text(fitText(g, BR.full, w - 2 * SP - 140), SP, 44);
    g.fillStyle = '#6d7079'; p.font('400', 19); p.text(fitText(g, BR.address, w - 2 * SP - 140), SP, 74);
    if (hh > 100) { g.fillStyle = ACC(); p.font('600', 19); p.text([BR.phone, BR.mobile, BR.email].filter(Boolean).join('  ·  '), SP, 104); }
    if (pageNo) { g.fillStyle = '#17181c'; p.font('700', 20); p.text(pageNo, w - SP, 44, true); }
    return c;
  }
  const today = () => { const d = new Date(); try { return d.toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d.toDateString(); } };
  // asPdf: A4 pages; otherwise one picture with every product
  async function sendPages(items, prices, asPdf) {
    try { await Promise.all(['400', '500', '600', '700'].map(w => document.fonts.load(w + ' 30px Poppins'))); } catch (e) {}
    const cards = [];
    for (const o of items) cards.push(await productCard(o, prices));
    const BG = '#f4f2ee', GAP = 18, SUB = 60;
    const subLine = (p, y) => { p.g.fillStyle = '#6d7079'; p.font('400', 22); p.text(today() + '  ·  ' + cnt(items.length, 'product'), SP, y); };
    if (!asPdf) {
      const HB = 176, FB = 140, H = HB + SUB + cards.reduce((a, c) => a + c.height + GAP, 0) + 10 + FB;
      const c = canvas(SW, H), p = pen(c), g = p.g;
      g.fillStyle = BG; g.fillRect(0, 0, SW, H);
      g.drawImage(await headBand(SW, HB), 0, 0); subLine(p, HB + 40);
      let y = HB + SUB; cards.forEach(cd => { g.drawImage(cd, SP, y); y += cd.height + GAP; });
      g.drawImage(footBand(SW, FB), 0, H - FB);
      return [c];
    }
    // pages: the full band on the first, a small one after; cards never split (a very tall one is made smaller)
    const pages = [], FB = 96;
    let c = null, p = null, y = 0, bottom = 0, held = 0;
    const newPage = async () => {
      c = canvas(SW, PAGE_H); p = pen(c); p.g.fillStyle = BG; p.g.fillRect(0, 0, SW, PAGE_H);
      const first = !pages.length, hh = first ? 176 : 100;
      p.g.drawImage(await headBand(SW, hh, !first), 0, 0);
      y = hh + (first ? SUB : 30); if (first) subLine(p, hh + 40);
      bottom = PAGE_H - FB - 20; pages.push(c); held = 0;
    };
    await newPage();
    for (const cd of cards) {
      let w = cd.width, hh = cd.height;
      const room = bottom - (pages.length === 1 ? 176 + SUB : 130);
      if (hh > room) { const k = room / hh; w *= k; hh = room; }
      if (y + hh > bottom && held) await newPage();
      p.g.drawImage(cd, SP + (BW - w) / 2, y, w, hh); y += hh + GAP; held++;
    }
    pages.forEach((pg, i) => pg.getContext('2d').drawImage(footBand(SW, FB, pages.length > 1 ? (i + 1) + ' / ' + pages.length : ''), 0, PAGE_H - FB));
    return pages;
  }
  async function pagesPdf(pages) {
    await window.FT_LOAD_PDF();
    const J = window.jspdf && window.jspdf.jsPDF; if (!J) throw new Error('PDF maker missing');
    const doc = new J({ unit: 'mm', format: 'a4', compress: true });
    pages.forEach((c, i) => { if (i) doc.addPage(); doc.addImage(c.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, 210, 297); });
    return doc.output('datauristring').split(',')[1];
  }
  function shareText(items, prices) {
    const L = ['*' + BR.full + '*', t('Product details'), ''];
    items.forEach((o, i) => {
      L.push((i + 1) + '. *' + tn(o.n) + '* (' + tn(o.c.name) + ')');
      o.r.forEach(r => {
        const bits = [ts(r[1]), r[0]].filter(Boolean);
        if (prices) bits.push(r[2] != null ? money(r[2]) : t('Price on request'));
        L.push('    • ' + bits.join('  ·  '));
      });
      L.push('');
    });
    L.push([BR.phone, BR.mobile, BR.email].filter(Boolean).join(' · '));
    L.push(BR.address);
    return L.join('\n');
  }
  // browser: the share menu, or a download
  function webFile(b64, name, mime, cap) {
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    let file = null; try { file = new File([u8], name, { type: mime }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: cap }).catch(() => {});
    const url = URL.createObjectURL(new Blob([u8], { type: mime })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function sendMade(m, how, items) {
    const d = new Date(), z = n => (n < 10 ? '0' : '') + n;
    const name = (BR.order.pre || '') + 'products-' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes());
    const cap = BR.name + ' · ' + cnt(items.length, 'product');
    if (m.kind === 'txt') {
      window.__lastSend = { kind: 'txt', how, size: m.text.length };
      if (how === 'wa') return open(waLink('', m.text));
      if (N && N.share) return N.share(cap, m.text);
      if (navigator.share) return navigator.share({ text: m.text }).catch(() => {});
      return copy(m.text, t('Copied'));
    }
    const pic = m.kind === 'pic';
    const b64 = pic ? m.pages[0].toDataURL('image/jpeg', 0.9).split(',')[1] : await pagesPdf(m.pages);
    const file = name + (pic ? '.jpg' : '.pdf'), mime = pic ? 'image/jpeg' : 'application/pdf';
    window.__lastSend = { kind: m.kind, how, size: b64.length, name: file };
    if (N && N.shareFile) return N.shareFile(b64, file, mime, how === 'wa' ? '' : cap, how === 'wa' ? 'wa' : '');
    webFile(b64, file, mime, cap);
  }
  let shareFmt = 'pic';
  const PIC_MAX = 10;
  function shareSheet(items, fromSel) {
    const many = items.length > PIC_MAX;
    let fmt = many && shareFmt === 'pic' ? 'pdf' : shareFmt, prices = !!store.get(BR.id + '-share-prices', false), job = 0, made = null;
    const b = h('<div class="ssheet"><h3>' + esc(items.length === 1 ? t('Send this product') : t('Send {n}', { n: cnt(items.length, 'product') })) + '</h3>' +
      '<div class="segs segs--3">' + [['pic', 'Picture', I.image], ['pdf', 'PDF', I.pdf], ['txt', 'Text', I.text]].map(f => '<button class="seg seg--ic' + (f[0] === fmt ? ' is-on' : '') + '" data-fmt="' + f[0] + '"' + (f[0] === 'pic' && many ? ' disabled' : '') + '>' + f[2] + '<span>' + esc(t(f[1])) + '</span></button>').join('') + '</div>' +
      (many ? '<p class="snote">' + esc(t('A picture holds up to {n} products. Send more as a PDF.', { n: PIC_MAX })) + '</p>' : '') +
      '<label class="tgl"><span><b>' + esc(t('Show prices')) + '</b><small data-psub></small></span><input type="checkbox" data-prices' + (prices ? ' checked' : '') + '><i aria-hidden="true"></i></label>' +
      '<div class="sprev" data-prev></div>' +
      '<div class="prow2"><button class="btn btn--wa" data-send="wa">' + I.wa + '<span>WhatsApp</span></button><button class="btn btn--ghost" data-send="any">' + I.share + '<span>' + esc(t('Other apps')) + '</span></button></div>' +
      (fromSel ? '<button class="btn btn--link btn--full" data-selclr>' + esc(t('Clear the chosen products')) + '</button>' : '') + '</div>');
    const prev = $('[data-prev]', b), psub = $('[data-psub]', b);
    async function draw() {
      const my = ++job; made = null;
      psub.textContent = t(prices ? 'The price of each size is shown' : 'Sizes and part numbers only, no prices');
      b.classList.add('is-making');
      prev.innerHTML = '<div class="sprev__wait"><span class="spin"></span></div>';
      try {
        if (fmt === 'txt') { const tx = shareText(items, prices); made = { kind: 'txt', text: tx }; prev.innerHTML = '<pre class="sprev__txt"></pre>'; $('pre', prev).textContent = tx; }
        else {
          const pages = await sendPages(items, prices, fmt === 'pdf');
          if (my !== job) return;
          made = { kind: fmt, pages };
          prev.innerHTML = '';
          const im = new Image(); im.className = 'sprev__img'; im.alt = ''; im.src = pages[0].toDataURL('image/jpeg', 0.8); prev.appendChild(im);
          if (pages.length > 1) prev.insertAdjacentHTML('beforeend', '<p class="sprev__n">' + esc(t('{n} pages', { n: pages.length })) + '</p>');
        }
      } catch (e) { if (my === job) prev.innerHTML = '<p class="snote">' + esc(t('Could not make it. Try again.')) + '</p>'; }
      if (my === job) b.classList.remove('is-making');
    }
    b.addEventListener('click', async e => {
      const f = e.target.closest('[data-fmt]');
      if (f) { if (f.disabled || f.dataset.fmt === fmt) return; fmt = shareFmt = f.dataset.fmt; $$('[data-fmt]', b).forEach(x => x.classList.toggle('is-on', x === f)); buzz(); draw(); return; }
      if (e.target.closest('[data-selclr]')) { endSelect(); closeSheet(); return; }
      const s = e.target.closest('[data-send]'); if (!s || !made) return;
      buzz(); s.classList.add('is-busy');
      try { await sendMade(made, s.dataset.send, items); } catch (err) { toast(t('Could not make it. Try again.')); s.classList.remove('is-busy'); return; }
      s.classList.remove('is-busy');
      closeSheet(); if (fromSel) endSelect();
    });
    $('[data-prices]', b).addEventListener('change', e => { prices = e.target.checked; store.set(BR.id + '-share-prices', prices); buzz(); draw(); });
    openSheet(b); draw();
  }

  async function shareWebFile(path, title) {
    try {
      const blob = await (await fetch(path)).blob(), name = path.split('/').pop();
      const file = new File([blob], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title }).catch(() => {});
    } catch (e) {}
    const a = document.createElement('a'); a.href = path; a.download = path.split('/').pop(); document.body.appendChild(a); a.click(); a.remove();
  }

  /* ================= SHARED STOCK (2.27): how many are on the racks, for everyone =================
     web/stock.js keeps the numbers (the office's Google Sheet, app/server/Code.gs, with a copy on the phone and a queue
     for no internet). Here: the stock on every size, a count screen for the warehouse, goods that arrived from a supplier
     LPO, orders to load, and the owner's people and link screens. Made for people who may not read well: big pictures,
     big numbers, colours (green = there, orange = few, red = none, grey = not counted), and the phone reads it out. */
  const LOW = 5;   // this many or fewer: "only N left"
  const rawCat = id => ROWS && String(id).indexOf(BR.cid) === 0 ? String(id).slice(BR.cid.length) : String(id);
  const rowKeyOf = (o, j) => ST.rowKey(brandId, rawCat(o.c.id), o.n, o.r[j][1] || '', o.r[j][0] || '');
  const fkKeyOf = (o, size) => ST.fkKey(brandId, o.c.id, o.n, size);
  function lineStockKey(l) {
    if (!STK) return '';
    if (lb(l)) return ST.rowKey(brandId, rawCat(l.k), l.n, l.s || '', l.c || '');
    const base = String(l.s || '').split(' · ')[0].trim();
    if (!base || base.indexOf('?') >= 0) return '';   // "Not sure" of the size: nothing to take off
    return ST.fkKey(brandId, l.k, l.n, base);
  }
  // key -> the product and size it is, in this section
  let KEYS = null;
  function keyIndex() {
    if (KEYS) return KEYS;
    KEYS = new Map();
    P.forEach(o => { if (isB(o)) o.r.forEach((r, j) => KEYS.set(rowKeyOf(o, j), { o, j, size: r[1] || '', code: r[0] || '' })); else fkSizes(o).forEach(sz => KEYS.set(fkKeyOf(o, sz), { o, j: -1, size: sz, code: '' })); });
    return KEYS;
  }
  // the sizes of an Oil Field Items product the warehouse can count
  function fkSizes(o) {
    const sp = sizeSpec(o);
    if (sp.t === 'one') return [sp.v];
    if (sp.t === 'sel') return sp.opts.slice();
    if (sp.t === 'pair') { const out = []; sp.L.forEach(a => sp.S.forEach(b => { if (!sp.lt || rung(b) < rung(a)) out.push(a + ' × ' + b); })); return out; }
    return o.size ? [] : [''];
  }
  const aboutOf = (o, size) => ({ sec: brandId, item: o ? o.n : '', size: size || '' });

  function stkState(i) {
    if (i.qty == null) return { s: 'na', txt: t('Not counted') };
    if (i.qty <= 0) return { s: 'out', txt: t('Out of stock') };
    if (i.qty <= LOW) return { s: 'low', txt: t('Only {n} left', { n: nfmt(i.qty) }) };
    return { s: 'ok', txt: t('{n} in stock', { n: nfmt(i.qty) }) };
  }
  function stkInner(key) {
    const i = ST.info(key), st = stkState(i);
    return '<i class="stk__dot"></i><span class="stk__t">' + esc(st.txt) + '</span>' + (i.coming ? '<span class="stk__on">' + I.truck + nfmt(i.coming) + '</span>' : '');
  }
  const stkTag = key => STK && key ? '<span class="stk" data-stk="' + esc(key) + '" data-s="' + stkState(ST.info(key)).s + '"' + (CAN_COUNT ? ' role="button"' : '') + '>' + stkInner(key) + '</span>' : '';
  // the front of a card: one dot for the product (green when any size is there)
  function stkFront(o) {
    if (!STK || !isB(o)) return '';
    return '<span class="stkf" data-stkf="' + o.id + '" data-s="' + frontState(o) + '"><i></i></span>';
  }
  function frontState(o) {
    let any = false, some = false, low = false;
    o.r.forEach((r, j) => { const q = ST.info(rowKeyOf(o, j)).qty; if (q == null) return; any = true; if (q > 0) some = true; if (q > 0 && q <= LOW) low = true; });
    return !any ? 'na' : !some ? 'out' : low ? 'low' : 'ok';
  }
  function paintStock() {
    if (!STK) return;
    $$('[data-stk]').forEach(el => { const k = el.dataset.stk, s = stkState(ST.info(k)).s; el.dataset.s = s; el.innerHTML = stkInner(k); });
    $$('[data-stkf]').forEach(el => { const o = byId.get(el.dataset.stkf); if (o) el.dataset.s = frontState(o); });
    $$('[data-whn]').forEach(el => { const n = whCounts()[el.dataset.whn] || 0; el.textContent = n ? nfmt(n) : ''; el.hidden = !n; });
    paintNet();
    if (WH3D_STOCK) WH3D_STOCK();
    const v = top(); if (v && v.live) v.live();
  }
  function paintNet() {
    $$('[data-net]').forEach(el => { const s = netState(); el.dataset.s = s.s; el.innerHTML = '<i></i>' + esc(s.txt); });
  }
  function netState() {
    const st = ST.status();
    if (CLOUD && CLOUD.signedIn()) { const w = CLOUD.outbox().length; return w ? { s: 'warn', txt: t('{n} waiting to send', { n: nfmt(w) }) } : { s: 'ok', txt: t('Live stock') }; }   // cloud: what waits is the outbox
    if (!st.url) return { s: 'off', txt: t('On this phone only') };
    if (!st.online) return { s: 'warn', txt: t(st.error === 'pin' ? 'Not on the stock list yet' : 'Connecting…') };
    if (st.waiting) return { s: 'warn', txt: t('{n} waiting to send', { n: nfmt(st.waiting) }) };
    if (st.error && Date.now() - st.lastOk > 120000) return { s: 'warn', txt: t('No internet: saved on the phone') };
    return { s: 'ok', txt: t('Live stock') };
  }
  function whCounts() {
    const inc = ST.incoming().filter(l => l.st !== 'arrived' && !l.wait && (!l.sec || l.sec === 'bam')).length;
    const ld = whOrders().filter(o => o.st !== 'loaded' && o.st !== 'deleted').length;
    return { in: inc, load: ld, ck: Object.keys(ST.places().check).length };
  }

  // the phone reads a line out (the warehouse may not read well)
  // what to say: a string, or a function that builds it (so Urdu can be said in Hindi on a phone or computer with no Urdu voice)
  const sayIn = (x, l) => { if (typeof x !== 'function') return String(x); SAYL = l; try { return String(x()); } finally { SAYL = null; } };
  function sayVoice(l) {
    const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [], of = x => vs.filter(v => String(v.lang).toLowerCase().replace('_', '-').indexOf(x) === 0)[0];
    if (!vs.length) return null;
    const want = l === 'ur' ? ['ur', 'hi'] : [l];
    for (let i = 0; i < want.length; i++) { const v = of(want[i]); if (v) return { v, l: want[i] }; }
    return null;
  }
  function speak(x) {
    const lg = LANG;
    try { if (N && N.speak) { N.speak(sayIn(x, lg), lg); return; } } catch (e) {}
    try {
      const v = sayVoice(lg), l = v ? v.l : lg, u = new SpeechSynthesisUtterance(sayIn(x, l));
      u.lang = v ? v.v.lang : ({ en: 'en-IN', ar: 'ar-AE', hi: 'hi-IN', ur: 'ur-PK' }[lg] || 'en-IN'); if (v) u.voice = v.v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  }
  try { if (window.speechSynthesis) speechSynthesis.getVoices(); } catch (e) {}
  const sizeSay = s => String(s || '').replace(/"/g, ' ' + t('inch') + ' ').replace(/×/g, ' ' + t('by') + ' ').replace(/\s+/g, ' ').trim();
  function sayStock(name, size, key) {
    const i = ST.info(key), st = stkState(i);
    speak(() => name + (size ? ', ' + sizeSay(size) : '') + '. ' + (i.qty == null ? t('Not counted') : t('{n} pieces', { n: i.qty }) + '.'));
    return st;
  }

  // the rack place from the 3D warehouse plan (fakhri/app/warehouse-3d/app-pack: places.js)
  function placeOf(key) {
    const PL = window.BAM_PLACES; if (!PL || !PL.items || !key || key.indexOf('bam:') !== 0) return null;
    const it = PL.items[key.slice(4)]; if (!it) return null;
    const mv = STK && ST.places().moves[key], id = mv && PL.spots && PL.spots[mv] ? mv : it.s;   // chosen on the map (the racks start empty)
    const sp = id && PL.spots && PL.spots[id]; if (!sp) return null; return { id, spot: sp };
  }
  // the extra places on the map (goods that did not fit in the home place), as places
  function extrasOf(key) {
    const PL = window.BAM_PLACES; if (!STK || !PL || !PL.spots) return [];
    return (ST.places().extra[key] || []).filter(id => PL.spots[id]).map(id => ({ id, spot: PL.spots[id] }));
  }
  const has3D = () => !!(window.BAM_PLACES && window.FT_WH3D);
  // a place in words: "Rack D02 · Level 2 · Upper floor"; short: "D02-2" (the floors are named as on the map)
  const FLOOR = { G: 'Ground floor', U: 'Upstairs', T: 'Top floor' };   // as the map says them
  // the rack's own name from the warehouse rack plan (BAM_PLACES.racks, e.g. "3B1"); never built from the shelf id
  const rackOf = (floor, rack) => { const R = (window.BAM_PLACES || {}).racks || {}; return R[floor + '-' + rack] || R[rack] || null; };
  const rackShort = (floor, rack) => { const x = rackOf(floor, rack); return x && x.short ? x.short : rack; };
  const rackName = (floor, rack) => rack === 'L' ? t('Long rack') : t('Rack {r}', { r: rackShort(floor, rack) });   // the long rack is not 'Rack Long'
  const rackClosed = (floor, rack) => { const x = rackOf(floor, rack); return !!(x && x.closed); };
  function placeText(pl, short) {
    const sp = pl && pl.spot; if (!pl) return ''; if (!sp) return pl.id;
    const r = rackShort(sp.floor, sp.rack);
    return short ? r + '-' + sp.level : rackName(sp.floor, sp.rack) + ' · ' + t('Shelf {n}', { n: sp.level }) + ' · ' + t(FLOOR[sp.floor] || FLOOR.G);
  }
  // a small rack chip next to a size: tap it to see the place on the map (or hear it, without the map)
  const placeChip = key => { const pl = STK && ROLE !== 'salesman' && placeOf(key); if (!pl) return ''; const x = extrasOf(key).length; return '<span class="wk-pchip" role="button" data-map="' + esc(key) + '">' + I.pin + bd(placeText(pl, true)) + (x ? '<i>+' + x + '</i>' : '') + '</span>'; };
  function showPlace(key) {
    const pl = placeOf(key); if (!pl) return;
    if (has3D()) { closeSheet(); open3D({ key }); return; }
    toast(placeText(pl)); speak(() => placeText(pl));
  }
  document.addEventListener('click', e => {
    const c = STK && e.target.closest('[data-map]'); if (!c) return;
    e.stopPropagation(); e.preventDefault(); buzz(); showPlace(c.dataset.map);
  }, true);

  /* ---- a big number pad (counts and deliveries) ---- */
  // a lost sale: none on the racks, the customer wanted some. One tap and a number; the owner sees it in Today
  const wantBtn = key => { const i = STK && key && ROLE !== 'warehouse' ? ST.info(key) : null; return i && i.qty === 0 ? '<button class="wantb" data-want>' + esc(t('Customer wanted it')) + '</button>' : ''; };
  function wantSheet(o, j) {
    const key = rowKeyOf(o, j), size = o.r[j][1] || o.r[j][0] || ''; let val = null;
    const b = h('<div><h3>' + esc(t('Customer wanted it')) + '</h3><p class="sub" dir="auto">' + esc(pName(o)) + (size ? ' · ' + bd(ts(size)) : '') + '</p><p class="wk-ask">' + esc(t('How many did the customer want?')) + '</p><div data-padbox>' + padHTML('') + '</div>' +
      '<button class="btn btn--main btn--full" data-ok disabled>' + esc(t('Save the lost sale')) + '</button></div>');
    wirePad($('[data-padbox]', b), null, v => { val = v; $('[data-ok]', b).disabled = !(val > 0); });
    $('[data-ok]', b).onclick = () => { if (!(val > 0)) return; ST.want(key, val, aboutOf(o, size)); buzz(); closeSheet(); toast(t('Saved. The owner will see it.')); };
    openSheet(b);
  }
  function padHTML(v) {
    return '<div class="wk-num" data-padv>' + (v === '' || v == null ? '<span class="wk-num__ph">0</span>' : esc(nfmt(+v))) + '</div>' +
      '<div class="wk-pad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => '<button data-pad="' + n + '">' + n + '</button>').join('') +
      '<button data-pad="c" class="wk-pad__c" aria-label="' + esc(t('Clear')) + '">C</button><button data-pad="0">0</button><button data-pad="del" class="wk-pad__del" aria-label="' + esc(t('Delete')) + '">⌫</button></div>';
  }
  function wirePad(box, start, onChange) {
    let v = start == null ? '' : String(start);
    const paint = () => { const d = $('[data-padv]', box); d.innerHTML = v === '' ? '<span class="wk-num__ph">0</span>' : esc(nfmt(+v)); onChange(v === '' ? null : +v); };
    box.addEventListener('click', e => {
      const k = e.target.closest('[data-pad]'); if (!k) return;
      e.stopPropagation(); buzz();
      const x = k.dataset.pad;
      if (x === 'del') v = v.slice(0, -1); else if (x === 'c') v = ''; else if (v.length < 5) v = (v === '0' ? '' : v) + x;
      paint();
    });
    return { set(n) { v = n == null ? '' : String(n); paint(); }, get: () => (v === '' ? null : +v) };
  }

  /* ---- count one size, once: there are N on the racks now. After that it is locked (the owner fixes a wrong count in the dashboard) ---- */
  function countSheet(o, j, size, key, opts) {
    opts = opts || {};
    const i0 = ST.info(key), name = pName(o), pl = placeOf(key), locked = !!i0.counted;
    let mode = 'count', val = null, unit = '', per = 1;
    // units: pcs, Dozen 12, Pair 2, the office's sizes, and Packet/Box... that ask how many are inside (Building Materials only)
    const UN = j >= 0 && isB(o) && !locked ? rowUnits(o, j) : null;
    const pcsOf = () => (val == null ? null : val * per);
    const body = h('<div class="wk-cs">' +
      '<div class="wk-cs__h">' + photo(o.img, o.n) + '<div><small>' + esc(secName(BR)) + ' · ' + esc(tn(o.c.name)) + '</small><b dir="auto">' + esc(name) + '</b>' + (size ? '<span class="wk-size">' + bd(ts(size)) + '</span>' : '') +
        (j >= 0 && o.r[j][0] && o.r[j][1] ? '<small class="wk-code">' + bd(o.r[j][0]) + '</small>' : '') + '</div>' +
        '<button class="ib wk-say" data-say aria-label="' + esc(t('Read it out')) + '">' + I.speaker + '</button></div>' +
      '<div class="wk-now" data-s="' + stkState(i0).s + '"><span>' + esc(t('On the racks now')) + '</span><b>' + (i0.qty == null ? '?' : nfmt(i0.qty)) + '</b>' + (i0.qty == null ? '<em>' + esc(t('Never counted: count it once')) + '</em>' : '') + (i0.coming ? '<em>' + I.truck + ' ' + esc(t('{n} coming from a supplier', { n: nfmt(i0.coming) })) + '</em>' : '') + '</div>' +
      (pl ? '<button class="wk-place" data-3d>' + I.pin + '<span><small>' + esc(t('Rack place')) + '</small><b>' + esc(placeText(pl)) + '</b></span>' + (has3D() ? '<em>' + esc(t('Show in 3D')) + I.chev + '</em>' : '') + '</button>' : '') +
      extrasOf(key).map(x => '<div class="wk-xpl"><span>' + I.pin + '<small>' + esc(t('Extra place')) + '</small><b>' + esc(placeText(x)) + '</b></span>' + (CAN_COUNT ? '<button class="btn btn--ghost" data-xoff="' + esc(x.id) + '">' + esc(t('Empty now')) + '</button>' : '') + '</div>').join('') +
      (locked ? '<div class="wk-lock">' + I.check + '<div><b>' + esc(t('Counted. It is locked.')) + '</b><span>' + esc(t('A count cannot be changed on the phone. If it is wrong, tell the owner: he fixes it in the dashboard.')) + '</span></div></div>' +
        (opts.skip ? '<button class="btn btn--main btn--full wk-save" data-skip>' + esc(t('Next')) + ' ›</button>' : '<button class="btn btn--main btn--full wk-save" data-close>' + esc(t('OK')) + '</button>') :
      '<p class="wk-ask" data-ask></p>' +
      (UN ? '<div class="wk-units" data-units><span>' + esc(t('Count in')) + '</span>' + [['', 1]].concat(UN).map(z => '<button class="chip' + (z[0] ? '' : ' is-on') + '" data-wu="' + z[0] + '">' + esc(z[0] ? t(PKW[z[0]]) : t('Pieces')) + (z[0] && z[0] !== 'dozen' && z[0] !== 'pair' && z[1] ? ' <i>' + z[1] + '</i>' : '') + '</button>').join('') + '</div>' +
        '<div class="wk-per" data-perbox hidden><label data-perq></label><input class="field" data-wper inputmode="numeric" pattern="[0-9]*" placeholder="' + esc(t('For example 10')) + '"><p class="sub warn" data-perbad hidden>' + esc(t('Type a whole number from 2 to 9999')) + '</p></div>' : '') +
      '<div data-padbox>' + padHTML('') + '</div>' + (UN ? '<p class="wk-tot" data-tot></p>' : '') +
      '<button class="btn btn--main btn--full wk-save" data-save disabled>' + I.check + '<span data-savet></span></button>') +
      '</div>');
    // walking a rack: Back, "3 of 18" and Skip sit at the very top, where they show without scrolling
    if (opts.step || opts.skip || opts.back) body.insertBefore(h('<div class="wk-walkb">' +
      (opts.back ? '<button class="wk-walkb__b" data-back1 aria-label="' + esc(t('Back to the last one')) + '">‹ ' + esc(t('Back')) + '</button>' : '<span class="wk-walkb__b wk-walkb__b--off"></span>') +
      '<p class="wk-step">' + esc(opts.step || '') + '</p>' +
      (opts.skip ? '<button class="wk-walkb__b" data-skip>' + esc(t('Skip')) + ' ›</button>' : '<span class="wk-walkb__b wk-walkb__b--off"></span>') + '</div>'), body.firstChild);
    const ask = $('[data-ask]', body), save = $('[data-save]', body), savet = $('[data-savet]', body);
    function paint() {
      if (locked) return;
      $$('[data-m]', body).forEach(b => b.classList.toggle('is-on', b.dataset.m === mode));
      ask.textContent = t(mode === 'count' ? 'How many are there? Count them all.' : mode === 'add' ? 'How many more did you find?' : 'How many to take off (broken or missing)?');
      const cur = ST.info(key).qty, n = pcsOf(), go3 = mode === 'count' && to3D();
      if (UN) { const tt = $('[data-tot]', body); tt.textContent = unit && val != null ? nfmt(val) + ' ' + t(PKW[unit]) + ' = ' + pcs(n) : ''; }
      save.disabled = val == null || (mode !== 'count' && !val) || (unit && per < 2) || n > 99999;
      savet.textContent = val == null ? t('Type the number') : n > 99999 ? t('Too many: at most {n}', { n: pcs(99999) }) : go3 ? t('Next: choose the rack') : mode === 'count' ? t('Save: {n} on the racks', { n: nfmt(n) }) + (cur != null && cur !== n ? ' (' + t('was {n}', { n: nfmt(cur) }) + ')' : '') : mode === 'add' ? t('Add {n}', { n: nfmt(n) }) + (cur != null ? ' → ' + nfmt(cur + n) : '') : t('Take off {n}', { n: nfmt(n) }) + (cur != null ? ' → ' + nfmt(Math.max(0, cur - n)) : '');
    }
    // a Building Materials count goes on to the warehouse map to choose the rack and blocks, then it is saved
    function to3D() { return has3D() && String(key).indexOf('bam:') === 0 && !opts.step && !opts.skip && !opts.no3d; }   // walking a rack: the place is that rack already
    function pickUnit(u) {
      unit = u; const z = UN.find(x => x[0] === u); per = u ? (z && z[1]) || 0 : 1;
      $$('[data-wu]', body).forEach(b => b.classList.toggle('is-on', b.dataset.wu === u));
      const pb = $('[data-perbox]', body); pb.hidden = !(u && !per);
      if (u && !per) { $('[data-perq]', body).textContent = t('How many pcs in one {u}?', { u: t(PKW[u]) }); const f = $('[data-wper]', body); f.value = ''; setTimeout(() => f.focus(), 50); speak(() => t('How many pcs in one {u}?', { u: t(PKW[u]) })); }
      else speak(() => (u ? t(PKW[u]) : t('Pieces')));
      paint();
    }
    const pad = locked ? null : wirePad($('[data-padbox]', body), null, v => { val = v; paint(); });
    if (UN) $('[data-wper]', body).addEventListener('input', e => {
      const v = String(e.target.value || '').trim(), okv = /^[0-9]+$/.test(v) && +v >= 2 && +v <= 9999;
      $('[data-perbad]', body).hidden = okv || !v; per = okv ? +v : 0; paint();
    });
    body.addEventListener('click', e => {
      if (e.target.closest('[data-say]')) { sayStock(name, size, key); return; }
      const wu = e.target.closest('[data-wu]'); if (wu) { buzz(); pickUnit(wu.dataset.wu); return; }
      if (e.target.closest('[data-skip]') && opts.skip) { buzz(); closeSheet(); setTimeout(opts.skip, 300); return; }
      if (e.target.closest('[data-back1]') && opts.back) { buzz(); closeSheet(); setTimeout(opts.back, 300); return; }
      if (e.target.closest('[data-3d]') && has3D()) { closeSheet(); open3D({ key }); return; }
      const xo = e.target.closest('[data-xoff]');
      if (xo) { buzz(); ST.place('extra', key, xo.dataset.xoff, false); xo.closest('.wk-xpl').remove(); toast(t('Extra place is free again')); paintStock(); return; }
      if (e.target.closest('[data-save]') && val != null && !locked && !ST.info(key).counted && !save.disabled) {
        // one last check, read out, because it cannot be changed afterwards
        const n = pcsOf(), uTxt = unit ? nfmt(val) + ' ' + t(PKW[unit]) + ' (' + pcs(n) + ')' : '', go3 = to3D(), pk = unit ? { u: unit, n: val, per } : null;
        if (unit && UN.some(x => x[0] === unit && !x[1])) teachPack(o, j, unit, per);   // a size typed here is kept for this product
        const sure = h('<div class="wk-sure"><h3>' + esc(t('Are you sure?')) + '</h3><p class="wk-sure__n">' + esc(nfmt(n)) + ' <small>' + esc(t('pcs')) + '</small></p>' + (uTxt ? '<p class="wk-sure__u">' + esc(uTxt) + '</p>' : '') + '<p class="sub">' + esc(name) + (size ? ' · ' + esc(ts(size)) : '') + '</p>' +
          '<p class="wk-sure__w">' + esc(t('After this it cannot be changed.')) + '</p>' + (go3 ? '<p class="sub">' + esc(t('Next, choose the rack and blocks on the map.')) + '</p>' : '') +
          '<div class="prow2"><button class="btn btn--ghost" data-no>' + esc(t('No, go back')) + '</button><button class="btn btn--main" data-yes>' + esc(go3 ? t('Yes, choose the rack') : t('Yes, save {n}', { n: nfmt(n) })) + '</button></div></div>');
        speak(() => t('Are you sure?') + ' ' + (unit ? nfmt(val) + ' ' + t(PKW[unit]) + ', ' : '') + t('{n} pieces', { n: n }) + '. ' + t('After this it cannot be changed.'));
        buzz(); closeSheet();
        setTimeout(() => {
          sure.addEventListener('click', ev => {
            if (ev.target.closest('[data-no]')) { closeSheet(); setTimeout(() => countSheet(o, j, size, key, opts), 300); return; }
            if (!ev.target.closest('[data-yes]')) return;
            if (ST.info(key).counted) { closeSheet(); toast(t('Counted. It is locked.')); return; }
            if (go3) { buzz(); closeSheet(); setTimeout(() => open3D({ key, add: { qty: n, pk }, done: opts.done, back: () => countSheet(o, j, size, key, Object.assign({}, opts, { pre: { unit, val, per } })) }), 300); return; }
            const ce = ST.count(key, n, aboutOf(o, size)); checked(key); if (CLOUD && CLOUD.signedIn() && ce) CLOUD.count({ id: ce.id, key, qty: n, s: opts.step || ST.places().moves[key] || '', pack: pk ? { u: pk.u, n: pk.n, per: pk.per } : null });
            const q = ST.info(key).qty;
            buzz(); closeSheet(); paintStock();
            toast(t('Saved: {n} on the racks', { n: nfmt(q) }));
            speak(() => t('Saved') + '. ' + t('{n} pieces', { n: q }));
            if (opts.done) opts.done(q);
          });
          openSheet(sure);
        }, 300);
      }
    });
    if (opts.pre && UN && !locked) { if (opts.pre.unit) { pickUnit(opts.pre.unit); if (!per && opts.pre.per > 1) { per = opts.pre.per; const f = $('[data-wper]', body); f.value = String(per); $('[data-perbox]', body).hidden = false; } } if (opts.pre.val != null) { val = opts.pre.val; pad.set(val); } }
    paint();
    openSheet(body);
  }
  // a stock tag or a Count button was tapped
  function countFor(o, j, size) {
    if (!CAN_COUNT) { const k = j >= 0 ? rowKeyOf(o, j) : fkKeyOf(o, size); sayStock(pName(o), j >= 0 ? o.r[j][1] : size, k); return; }
    if (j >= 0) countSheet(o, j, o.r[j][1] || '', rowKeyOf(o, j));
    else countSheet(o, -1, size, fkKeyOf(o, size));
  }
  // Oil Field Items: every size of a product with its stock (on the product page)
  function fkStockHTML(o) {
    if (!STK) return '';
    const sz = fkSizes(o);
    if (!sz.length) return '';
    return '<div class="wk-fk"><h3 class="slab">' + esc(t('Stock by size')) + '</h3><div class="wk-fk__l">' +
      sz.map(s => '<button class="wk-fk__r" data-fkc="' + o.id + '" data-size="' + esc(s) + '"><b>' + bd(ts(s) || t('One size')) + '</b>' + stkTag(fkKeyOf(o, s)) + (CAN_COUNT ? '<em>' + esc(t('Count')) + '</em>' : '') + '</button>').join('') + '</div></div>';
  }
  document.addEventListener('click', e => {
    if (!STK) return;
    const c = e.target.closest('[data-count]');
    if (c) { e.stopPropagation(); const [id, j] = c.dataset.count.split('|'), o = byId.get(id); if (o) { buzz(); countFor(o, +j); } return; }
    const f = e.target.closest('[data-fkc]');
    if (f) { e.stopPropagation(); const o = byId.get(f.dataset.fkc); if (o) { buzz(); countFor(o, -1, f.dataset.size); } return; }
    const s = e.target.closest('[data-stk]');
    if (s && s.closest('[data-row]')) { e.stopPropagation(); const [id, j] = s.closest('[data-row]').dataset.row.split('|'), o = byId.get(id); if (o) { buzz(); countFor(o, +j); } }
  }, true);

  /* ---- a sale takes it off for everyone; a deleted order puts it back ---- */
  function stockSold(x) {
    if (!STK) return;
    // never below 0: take off only what the racks hold; the rest is 'oversold' and the item goes on the Count again list
    x.lines.forEach((l, i) => { const k = lineStockKey(l); if (!k || !(l.q > 0)) return;
      // with the sheet, the sheet decides (its count is newer than this phone's); without it, this phone does
      const have = ST.status().url ? null : ST.info(k).qty, d = have == null ? l.q : Math.min(l.q, have);
      l.tk = d; if (d < l.q) { l.over = l.q - d; ST.place('check', k, 'over', true); }
      if (d > 0) ST.change(k, -d, 'sale', { sec: brandId, item: l.n, size: l.s || '', ref: x.no }, ST.dev() + ':' + x.id + '|' + i); });
    ST.order({ id: brandId + '-' + ST.dev() + '-' + x.id, no: x.no, sec: brandId, at: x.at, cust: (x.cust && x.cust.name) || '', lines: x.lines.map(l => { const z = { n: l.n, s: l.s || '', c: l.c || '', q: l.q, k: lineStockKey(l), img: (lineProduct(l) || {}).img || '', over: l.over || 0 }; if (pkOk(l)) z.pk = { u: l.pk.u, per: l.pk.per }; return z; }) });
  }
  // an order can be cancelled (goods back) while the warehouse has not started loading it
  function canCancel(x) {
    if (!STK || x.cancelled) return false;
    const o = ST.orders().find(z => z.id === brandId + '-' + ST.dev() + '-' + x.id);
    return !o || (o.st !== 'loaded' && o.st !== 'deleted' && !(o.loaded && Object.keys(o.loaded).some(i => /^\d+$/.test(i) ? o.loaded[i] != null : !!(o.loaded[i] && o.loaded[i].got > 0))));
  }
  // cancelling needs the sheet's latest word on the order (the warehouse may have loaded it meanwhile); no sheet set up: this phone decides
  function freshEnough(x) {
    const s = ST.status(); if (!s.url) return true;
    if (!ST.orders().find(z => z.id === brandId + '-' + ST.dev() + '-' + x.id) && s.waiting) return true;   // not sent yet: the warehouse never saw it
    return !!s.lastOk && Date.now() - s.lastOk < 10 * 60 * 1000;
  }
  function stockUnsold(x) {
    if (!STK) return;
    if (!ST.status().url) x.lines.forEach(l => { const k = lineStockKey(l); if (k && l.over && ST.places().check[k] === 'over') ST.place('check', k, 'ok', false); });   // no sheet: this phone clears its own oversold flag
    x.lines.forEach((l, i) => { const k = lineStockKey(l), back = l.tk != null ? l.tk : l.q; if (k && back > 0) ST.change(k, back, 'unsale', { sec: brandId, item: l.n, size: l.s || '', ref: x.no }, ST.dev() + ':' + x.id + '|' + i + '|back'); });
    ST.order({ id: brandId + '-' + ST.dev() + '-' + x.id, no: x.no, sec: brandId, st: 'deleted', lines: [] });
  }
  // a salesman adding more than the racks hold hears about it (the order still goes: the count may be old)
  // stock guard: crossing what the racks hold asks once: take what there is, order anyway, or leave it
  // more than the stock: nothing goes in the cart until the salesman answers (true = asked, wait)
  function stockAsk(o, j, q, pk, prev) {
    if (!STK || ROLE === 'warehouse') return false;
    const i = ST.info(rowKeyOf(o, j));
    if (i.qty == null || q <= i.qty || (prev || 0) > i.qty) return false;
    const l = rowLine(o, j), unit = pk || (l && pkOk(l) ? { u: l.pk.u, per: l.pk.per } : null), per = unit ? unit.per : 1;
    const msg = (i.qty > 0 ? t('Only {n} in stock', { n: nfmt(i.qty) }) : t('Out of stock')) + (i.coming ? ' · ' + t('{n} coming', { n: nfmt(i.coming) }) : '');
    if ($('#sheet').classList.contains('is-open')) { toast(msg, '', null, 3600); return false; }   // another sheet (voice, a picker) is open: add it and just say it
    const whole = per > 1 ? Math.floor(i.qty / per) : 0, take = whole ? whole * per : Math.max(0, i.qty);
    const asked = unit ? nfmt(q / per) + ' ' + t(PKW[unit.u]) + ' (' + pcs(q) + ')' : pcs(q);
    const lab = whole ? t('Add {n}', { n: nfmt(whole) + ' ' + t(PKW[unit.u]) + ' (' + pcs(take) + ')' }) : t('Add {n}', { n: pcs(take) });
    const b = h('<div><h3>' + esc(msg) + '</h3><p class="sub">' + esc(t('You asked for {n}.', { n: asked })) + '</p><div class="prow2">' +
      (take > 0 ? '<button class="btn btn--main" data-take>' + esc(lab) + '</button>' : '<button class="btn btn--ghost" data-close>' + esc(prev ? t('Keep {n}', { n: pcs(prev) }) : t('Do not add')) + '</button>') +
      '<button class="btn btn--ghost" data-anyway>' + esc(t('Order anyway')) + '</button></div></div>');
    const tk = $('[data-take]', b); if (tk) tk.onclick = () => { closeSheet(); setRowQty(o, j, take, whole ? unit : null, true); toast(t('Added to the cart'), t('Open cart'), () => switchTab('cart')); };
    $('[data-anyway]', b).onclick = () => { closeSheet(); setRowQty(o, j, q, unit, true); toast(t('Added to the cart'), t('Open cart'), () => switchTab('cart')); };
    openSheet(b);
    return true;
  }

  /* ================= STOCK tab (warehouse and owner) ================= */
  function secBar() {
    if (!APP || SECS.length < 2 || ROLE === 'warehouse') return '';
    return '<div class="secbar" role="tablist">' + SECS.map(id => '<button role="tab" class="secbar__b' + (id === brandId ? ' is-on' : '') + '" data-sec="' + id + '">' + SEC_ICON[id] + '<span>' + esc(t(BRANDS[id].sec)) + '</span></button>').join('') + '</div>';
  }
  const SEC_ICON = {
    bam: '<svg viewBox="0 0 24 24" class="ico"><path d="M14.5 5.5a4 4 0 0 0 4.9 4.9l-8.6 8.6a2 2 0 1 1-2.8-2.8l8.6-8.6"/><path d="M14.5 5.5 17 3l4 4-2.5 2.5"/></svg>',
    me: '<svg viewBox="0 0 24 24" class="ico"><path d="M13 2 5 13.5h6L10 22l8-11.5h-6z"/></svg>',
    mabrook: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z"/><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5"/></svg>'
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-sec]'); if (!b || !APP) return;
    if (b.dataset.sec === brandId) return;
    b.classList.add('is-on'); buzz();
    try { sessionStorage.setItem('ft-sec-tab', tab === 'wh' ? 'wh' : ''); } catch (er) {}
    setBrand(b.dataset.sec);
  });
  function tile(go, icon, label, sub, n, cls) {
    return '<button class="wk-tile ' + (cls || '') + '" ' + go + '><span class="wk-tile__i">' + icon + '</span><span class="wk-tile__t"><b>' + esc(label) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + (n ? '<i class="wk-badge" data-whn="' + n + '" hidden></i>' : '') + '</button>';
  }
  const shortOf = (o, i) => { const s = o && o.loaded && o.loaded['s' + i]; return s && typeof s === 'object' && !(o.loaded[i] != null) ? s : null; };   // the picker found fewer: {got, miss}
  const checked = key => { if (ST.places().check[key]) ST.place('check', key, 'ok', false); };   // counted again: off the Count again list
  const whOrders = () => ST.orders().filter(o => !o.sec || o.sec === 'bam');   // only Building Materials orders are loaded from this warehouse
  const racksHere = () => !!(window.BAM_PLACES && window.BAM_PLACES.spots && brandId === 'bam');
  function viewWh() {
    const el = h('<section class="wk">' +
      '<div class="wk-top"><div class="wk-hi"><small>' + esc(t('Hello')) + '</small><b>' + esc(ME.name) + '</b><span class="wk-role">' + esc(t(ROLE_NAME[ROLE])) + '</span></div><button class="ib ib--soft" data-go="settings" aria-label="' + esc(t('Settings')) + '">' + I.gear + '</button></div>' +
      '<div class="wk-net" data-net></div>' + '<div class="wk-sum" data-sum></div>' +
      // the 4 jobs first, big, with a red number where work is waiting; the name is read out as the screen opens
      '<div class="wk-grid wk-grid--big">' +
        (racksHere() && Object.keys(rackIndex()).length ? tile('data-go="whrack"', I.count, t('Count stock'), t('Rack by rack, with photos'), 'ck', 'wk-tile--count wk-tile--big') : tile('data-whgo="count"', I.count, t('Count stock'), t('Tap a product, then Count'), 'ck', 'wk-tile--count wk-tile--big')) +
        tile('data-go="whin"', I.truck, t('Goods arrived'), t('From supplier LPOs'), 'in', 'wk-tile--in wk-tile--big') +
        tile('data-go="whld"', I.load, t('Load orders'), t('Orders to put on the truck'), 'load', 'wk-tile--load wk-tile--big') +
        tile('data-go="search"', I.search, t('Find an item'), t('Search or say it'), '', 'wk-tile--find wk-tile--big') +
      '</div><div class="wk-grid">' +
        tile('data-go="whlow"', I.warn, t('Low and out of stock'), t('What to order'), '', 'wk-tile--low') +
        (has3D() ? tile('data-3d', I.cube, t('Warehouse map'), t('See where things go in 3D'), '', 'wk-tile--3d') : '') +
        (CAN_COUNT && Object.keys(ST.places().check).length ? tile('data-go="whlow/ck"', I.warn, t('For the owner to check'), t('{n}: not found or sold out', { n: cnt(Object.keys(ST.places().check).length, 'item') }), '', 'wk-tile--low') : '') +
        (racksHere() ? tile('data-go="whlow/na"', I.pin, t('Not counted yet'), t('Every item still to count'), '', 'wk-tile--rack') : '') +
        tile('data-go="whlog"', I.clock, t('My last changes'), '', '', 'wk-tile--log') +
        (ROLE === 'owner' ? tile('data-go="whday"', I.clock, t('Today'), t('Sales, lost sales, what to order'), '', 'wk-tile--day') : '') +
        (ROLE === 'owner' ? tile('data-go="whppl"', I.user, t('People and PINs'), t('Who can open the app'), '', 'wk-tile--ppl') + tile('data-go="whlink"', I.sync, t('Stock list link'), t('The office Google Sheet'), '', 'wk-tile--link') : '') +
      '</div>' +
      '<p class="foot">' + esc(t('Stock is counted once. Every sale takes it off for everyone; goods that arrive put it back up.')) + '</p></section>');
    el.addEventListener('click', e => {
      const c = e.target.closest('[data-whgo="count"]');
      if (c) { buzz(); switchTab('home'); toast(t('Tap a product, then Count'), '', null, 4000); speak(() => t('Tap a product, then Count')); return; }
      if (e.target.closest('[data-3d]')) { buzz(); open3D({}); }
      const tl = e.target.closest('.wk-tile--big'); if (tl && ROLE === 'warehouse') { const b = $('b', tl); if (b) speak(b.textContent); }
    });
    // out / few left / not counted in this section, and what is on the way: a tap opens that list
    function sum() {
      const n = { out: 0, low: 0, na: 0 };
      keyIndex().forEach((m, key) => { const s = stkState(ST.info(key)).s; if (n[s] != null) n[s]++; });
      const on = ST.incoming().filter(l => l.st !== 'arrived' && (!l.sec || l.sec === brandId)).length;
      $('[data-sum]', el).innerHTML = [['out', 'Out of stock'], ['low', 'Few left'], ['na', 'Not counted']].map(x => '<button class="wk-sum__b" data-s="' + x[0] + '" data-go="whlow/' + x[0] + '"><b>' + nfmt(n[x[0]]) + '</b><small>' + esc(t(x[1])) + '</small></button>').join('') +
        '<button class="wk-sum__b" data-s="on" data-go="whin"><b>' + nfmt(on) + '</b><small>' + esc(t('On the way')) + '</small></button>';
    }
    sum();
    const v = { el, live: sum, onShow() { sum(); paintStock(); ST.sync(); } };
    return v;
  }

  /* ---- Goods arrived: supplier LPOs on the way (from the WhatsApp bot); stock goes up only when the warehouse says what came ---- */
  function viewWhIn() {
    const el = h('<section class="wk">' + bar(t('Goods arrived')) + '<div class="view__pad"><div class="wk-net" data-net></div><div data-list></div></div></section>');
    const list = $('[data-list]', el);
    function draw() {
      const all = ST.incoming().filter(l => l.st !== 'arrived' && (!l.sec || l.sec === 'bam')).sort((a, b) => (a.at || 0) - (b.at || 0));
      if (!all.length) { list.innerHTML = '<div class="empty">' + I.truck + '<b>' + esc(t('Nothing on the way')) + '</b><p>' + esc(t('Supplier LPOs from the WhatsApp group show here. When the goods come, tap what came.')) + '</p></div>'; return; }
      const by = {}; all.forEach(l => { (by[l.lpo] = by[l.lpo] || []).push(l); });
      const nPut = has3D() && CAN_COUNT ? all.filter(l => l.k && String(l.k).indexOf('bam:') === 0 && keyIndex().get(l.k) && (l.exp || 0) - (l.got || 0) - (l.pend || 0) > 0).length : 0;
      list.innerHTML = (nPut ? '<button class="btn btn--main btn--full wk-put3d" data-put3d>' + I.cube + esc(t('Put away with the map')) + ' · ' + bd(nfmt(nPut)) + '</button>' : '') + Object.keys(by).map(no => {
        const ls = by[no], f = ls[0];
        const ready = ls.filter(l => l.k && keyIndex().get(l.k) && Math.max(0, (l.exp || 0) - (l.got || 0) - (l.pend || 0)) > 0);
        return '<div class="wk-lpo"><div class="wk-lpo__h"><b>' + (/^lpo/i.test(no) ? '' : esc(t('LPO')) + ' ') + bd(no) + '</b><span>' + esc(f.sup || '') + (f.at ? ' · ' + esc(when2(f.at)) : '') + '</span></div>' + (ready.length > 1 && ready.length === ls.length ? '<button class="btn btn--main btn--full wk-lpoall" data-lpoall="' + esc(no) + '">' + I.check + esc(t('Everything on this LPO came')) + '</button>' : '') + ls.map(inLine).join('') + '</div>';
      }).join('');
      wirePhotos(list);
    }
    function inLine(l) {
      const m = l.k ? keyIndex().get(l.k) : null, other = l.k && !m && l.sec && l.sec !== brandId && BRANDS[l.sec];
      const got = (l.got || 0) + (l.pend || 0), left = Math.max(0, (l.exp || 0) - got), pct = l.exp ? Math.min(100, Math.round(100 * got / l.exp)) : 0;
      return '<div class="wk-in' + (l.wait ? ' is-wait' : '') + '" data-line="' + esc(l.id) + '">' + (m ? photo(m.o.img, m.o.n) : '<span class="wk-in__ic">' + I.box + '</span>') +
        '<div class="wk-in__t"><b dir="auto">' + esc(m ? pName(m.o) : l.text) + '</b>' + (m && m.size ? '<span class="wk-size">' + bd(ts(m.size)) + '</span>' : '') + (m && l.text && l.text !== m.o.n ? '<small dir="auto">' + esc(l.text) + '</small>' : '') +
          '<div class="wk-bar"><i style="width:' + pct + '%"></i></div><small>' + esc(t('Ordered {a} · came {b}', { a: nfmt(l.exp || 0), b: nfmt(got) })) + '</small>' +
          (l.wait ? '<small class="wk-ok">' + I.check + esc(t('Saved, sending…')) + '</small>' : '') + '</div>' +
        '<div class="wk-in__b">' + (l.k && m && !left ? '' : other ? '<button class="btn btn--ghost" data-sec="' + esc(l.sec) + '">' + esc(t('Open {s}', { s: t(BRANDS[l.sec].sec) })) + '</button>' :
          !l.k || (!m && !other) ? '<button class="btn btn--main" data-match>' + I.search + esc(t('Which item?')) + '</button>' :
          '<button class="btn btn--main wk-all" data-all>' + I.check + esc(t('All {n} came', { n: nfmt(left) })) + '</button><button class="btn btn--ghost" data-some>' + esc(t('Some came')) + '</button>') + '</div></div>';
    }
    el.addEventListener('click', e => {
      if (e.target.closest('[data-put3d]')) { buzz(); open3D({ put: true }); return; }
      const la = e.target.closest('[data-lpoall]');
      if (la) { const ls = ST.incoming().filter(l => l.lpo === la.dataset.lpoall && l.st !== 'arrived'); confirmSheet(t('Everything on this LPO came?'), t('{n} lines, each with the full number ordered.', { n: ls.length }), t('Yes, all came'), () => {
        ls.forEach(l => { const m = l.k ? keyIndex().get(l.k) : null, left = Math.max(0, (l.exp || 0) - (l.got || 0) - (l.pend || 0)); if (m && left > 0) { ST.receive(l.id, left, '', aboutOf(m.o, m.size)); } }); buzz(); toast(t('Added to the stock')); draw(); paintStock(); }); return; }
      const row = e.target.closest('[data-line]'); if (!row) return;
      const l = ST.incoming().find(x => x.id === row.dataset.line); if (!l) return;
      const m = l.k ? keyIndex().get(l.k) : null, left = Math.max(0, (l.exp || 0) - (l.got || 0) - (l.pend || 0));
      if (e.target.closest('[data-all]') && m && left > 0) { buzz(); ST.receive(l.id, left, '', aboutOf(m.o, m.size)); cameIn(l.k, left); draw(); paintStock(); return; }
      if (e.target.closest('[data-some]') && m) { buzz(); someCame(l, m, draw); return; }
      if (e.target.closest('[data-match]')) { buzz(); pickItem(l.text, (key, mm) => someCame(Object.assign({}, l, { k: key }), mm, draw, key)); }
    });
    draw();
    return { el, live: draw, onShow() { draw(); paintNet(); ST.sync(); } };
  }
  function someCame(l, m, redraw, newKey) {
    const left = Math.max(0, (l.exp || 0) - (l.got || 0) - (l.pend || 0));
    let val = null;
    const body = h('<div class="wk-cs"><div class="wk-cs__h">' + photo(m.o.img, m.o.n) + '<div><small>' + esc(t('LPO')) + ' ' + bd(l.lpo) + '</small><b dir="auto">' + esc(pName(m.o)) + '</b>' + (m.size ? '<span class="wk-size">' + bd(ts(m.size)) + '</span>' : '') + '</div></div>' +
      '<div class="wk-now"><span>' + esc(t('Still to come')) + '</span><b>' + nfmt(left) + '</b></div>' +
      '<p class="wk-ask">' + esc(t('How many came now?')) + '</p><div data-padbox>' + padHTML('') + '</div>' +
      '<button class="btn btn--main btn--full wk-save" data-save disabled>' + I.check + '<span data-savet>' + esc(t('Type the number')) + '</span></button></div>');
    wirePad($('[data-padbox]', body), null, v => { val = v; const s = $('[data-save]', body); s.disabled = val == null; $('[data-savet]', body).textContent = val == null ? t('Type the number') : t('Add {n} to the stock', { n: nfmt(val) }); });
    $('[data-save]', body).addEventListener('click', () => {
      if (val == null) return;
      ST.receive(l.id, val, newKey || '', aboutOf(m.o, m.size));
      buzz(); closeSheet(); cameIn(newKey || l.k, val); redraw(); paintStock();
    });
    openSheet(body);
  }
  // after goods came in: say how many, and where they go on the racks
  function cameIn(key, n) {
    const pl = placeOf(key), msg = t('Added {n} to the stock', { n: nfmt(n) });
    if (!pl) { toast(msg); speak(() => t('Added {n} to the stock', { n: n })); return; }
    toast(msg + ' · ' + placeText(pl, true), has3D() ? t('Show where it goes') : '', () => showPlace(key), 7000);
    speak(() => t('Added {n} to the stock', { n: n }) + '. ' + t('Put it on {p}', { p: placeText(pl) }));
  }
  // choose the product and size an LPO line is (the bot wrote it in its own words)
  function pickItem(text, done) {
    const body = h('<div class="wk-pick"><h3>' + esc(t('Which item is it?')) + '</h3><p class="wk-pick__q" dir="auto">' + esc(text || '') + '</p>' +
      '<div class="sfield"><input type="search" data-q placeholder="' + esc(t('Search products or sizes')) + '" dir="auto"></div><div class="wk-pick__l" data-l></div></div>');
    const q = $('[data-q]', body), l = $('[data-l]', body);
    function fill() {
      const s = String(q.value || '').trim(), res = (s ? search(s) : []).slice(0, 24);
      l.innerHTML = res.length ? res.map(o => '<div class="wk-pick__p"><div class="wk-pick__ph">' + photo(o.img, o.n) + '<b dir="auto">' + esc(pName(o)) + '</b></div><div class="wk-pick__s">' +
        (isB(o) ? o.r.map((r, j) => '<button data-pk="' + esc(rowKeyOf(o, j)) + '">' + bd(ts(r[1]) || r[0] || t('One size')) + '</button>').join('') : fkSizes(o).map(sz => '<button data-pk="' + esc(fkKeyOf(o, sz)) + '">' + bd(ts(sz) || t('One size')) + '</button>').join('')) + '</div></div>').join('') :
        '<p class="hint">' + esc(t(s ? 'Nothing found. Try fewer words.' : 'Type a word from the item name')) + '</p>';
      wirePhotos(l);
    }
    q.addEventListener('input', fill);
    l.addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (!b) return; const m = keyIndex().get(b.dataset.pk); if (!m) return; buzz(); closeSheet(); setTimeout(() => done(b.dataset.pk, m), 320); });
    q.value = String(text || '').replace(/\b\d+\s*(pcs?|nos?|pieces?|ctn|cartons?|box(es)?)\b/ig, '').trim().split(/\s+/).slice(0, 2).join(' ');
    fill();
    openSheet(body);
    setTimeout(() => { try { q.focus(); } catch (e) {} }, 350);
  }

  /* ---- Load orders: salesmen's orders, ticked line by line as they go on the truck ---- */
  // the lines of an order in walking order: ground floor first, rack by rack (1A, 1B … 6E), the lowest shelf first; no place last
  // the walking order of a pick: the same as the warehouse map walks it (pack v7): first everything upstairs,
  // then ground-floor goods under 20 kg, then the heavy ones (20 kg and more); inside each part by the place's number o
  const itemOf = key => { const PL = window.BAM_PLACES; return PL && PL.items && key && key.indexOf('bam:') === 0 ? PL.items[key.slice(4)] || null : null; };
  const HEAVY = 20;
  function walkOrder(lines) {
    return lines.map((x, i) => { const pl = x.k ? placeOf(x.k) : null, it = itemOf(x.k), kg = it && it.kg || 0;
      const sp = pl && pl.spot, part = !sp ? 3 : sp.floor !== 'G' ? 0 : kg >= HEAVY ? 2 : 1;
      return { x, i, pl: sp ? pl : null, kg, heavy: kg >= 20 ? '2 people' : kg >= 8 ? 'Careful, heavy' : '', part, g: sp ? sp.floor + '-' + sp.rack : '~' }; })
      .sort((a, b) => a.part - b.part || (a.pl && b.pl ? (+a.pl.spot.o || 0) - (+b.pl.spot.o || 0) : 0) || a.i - b.i);
  }
  // a line's photo: the one saved with the order, else the product's own photo from the map list
  const linePhoto = x => { if (x.img) return x.img; const it = itemOf(x.k), PL = window.BAM_PLACES; const pr = it && PL.products && PL.products[it.p]; return pr && pr.img ? 'bam/' + pr.img : ''; };
  function viewWhLoad() {
    const el = h('<section class="wk">' + bar(t('Load orders')) + '<div class="view__pad"><div class="wk-net" data-net></div><div data-list></div></div></section>');
    const list = $('[data-list]', el);
    let open = '';
    function draw() {
      const all = whOrders().filter(o => o.st !== 'deleted').sort((a, b) => (a.st === 'loaded') - (b.st === 'loaded') || (a.at || 0) - (b.at || 0));
      if (!all.length) { list.innerHTML = '<div class="empty">' + I.load + '<b>' + esc(t('No orders to load')) + '</b><p>' + esc(t('Orders the salesmen place show here.')) + '</p></div>'; return; }
      list.innerHTML = all.slice(0, 60).map(o => {
        const ld = o.loaded || {}, n = (o.lines || []).length, done = (o.lines || []).filter((x, i) => ld[i] != null).length, isOpen = open === o.id;
        return '<div class="wk-ord' + (o.st === 'loaded' ? ' is-done' : '') + (isOpen ? ' is-open' : '') + '" data-ord="' + esc(o.id) + '">' +
          '<button class="wk-ord__h" data-tog><span class="wk-ord__ic">' + (o.st === 'loaded' ? I.check : I.load) + '</span><span><b>' + esc(o.cust || o.no) + '</b><small>' + bd(o.no) + ' · ' + esc(o.by || '') + (o.at ? ' · ' + esc(when2(o.at)) : '') + '</small></span><em>' + nfmt(done) + '/' + nfmt(n) + '</em></button>' +
          (isOpen ? '<div class="wk-ord__l">' + walkOrder(o.lines || []).map((w, j, W) => { const x = w.x, i = w.i, xs = x.k ? extrasOf(x.k) : [];
            return (j === 0 || w.g !== W[j - 1].g ? '<h3 class="wk-walk' + (w.pl && w.pl.spot.floor !== 'G' ? ' is-up' : '') + '">' + (w.pl ? (w.pl.spot.floor !== 'G' ? '<i class="wk-up">&#8593;</i>' : '') + '<b>' + esc(rackShort(w.pl.spot.floor, w.pl.spot.rack)) + '</b><span>' + esc(rackName(w.pl.spot.floor, w.pl.spot.rack)) + ' · ' + esc(t(FLOOR[w.pl.spot.floor] || FLOOR.G)) + '</span>' : '<span>' + esc(t('No rack place')) + '</span>') + '</h3>' : '') +
            '<button class="wk-tick' + (ld[i] != null ? ' is-on' : '') + '" data-tick="' + i + '">' + (linePhoto(x) ? photo(linePhoto(x), x.n) : '<span class="wk-in__ic">' + I.box + '</span>') +
            '<span class="wk-tick__t"><b dir="auto">' + esc(tn(x.n)) + '</b>' + (x.s ? '<span class="wk-size">' + bd(ts(x.s)) + '</span>' : '') + (w.pl ? '<small>' + I.pin + esc(t('Shelf {n}', { n: w.pl.spot.level })) + (xs.length ? ' · ' + esc(t('also at {p}', { p: xs.map(z => placeText(z, true)).join(', ') })) : '') + '</small>' : '') + (w.heavy ? '<em class="wk-heavy">' + esc(t(w.heavy)) + '</em>' : '') + (shortOf(o, i) ? '<em class="wk-part">' + esc(shortOf(o, i).miss ? t('Not found on the rack: tell the owner') : t('Picked {n} of {m}', { n: shortOf(o, i).got, m: x.q })) + '</em>' : '') + '</span><span class="wk-tick__q">× ' + (pkOk(x) ? nfmt(pkN(x)) + ' ' + esc(t(PKW[x.pk.u])) + '<small>' + esc(pcs(x.q)) + '</small>' : nfmt(x.q)) + '</span><i class="wk-tick__box">' + I.check + '</i></button>'; }).join('') +
            (done < n ? (has3D() && o.sec === 'bam' ? '<button class="btn btn--ghost btn--full" data-pick3d>' + I.cube + esc(t('Pick with the warehouse map')) + '</button>' : '') + '<button class="btn btn--main btn--full" data-allld>' + I.check + esc(t('All loaded')) + '</button>' : '') + '</div>' : '') + '</div>';
      }).join('');
      wirePhotos(list);
    }
    el.addEventListener('click', e => {
      const box = e.target.closest('[data-ord]'); if (!box) return;
      const o = ST.orders().find(x => x.id === box.dataset.ord); if (!o) return;
      if (e.target.closest('[data-tog]')) { open = open === o.id ? '' : o.id; buzz(); draw(); return; }
      const tk = e.target.closest('[data-tick]');
      if (tk) { const i = +tk.dataset.tick, on = !(o.loaded && o.loaded[i] != null); ST.load(o.id, i, on); buzz(); if (on) { const x = o.lines[i]; speak(() => tn(x.n) + (x.s ? ', ' + sizeSay(x.s) : '') + ', ' + (pkOk(x) ? nfmt(pkN(x)) + ' ' + t(PKW[x.pk.u]) + ', ' : '') + t('{n} pieces', { n: x.q }) + '. ' + t('Loaded')); } draw(); return; }
      if (e.target.closest('[data-pick3d]')) { buzz(); open3D({ order: o }); return; }
      if (e.target.closest('[data-allld]')) {
        const all = () => { (o.lines || []).forEach((x, i) => { if (!(o.loaded && o.loaded[i] != null)) ST.load(o.id, i, true); }); buzz(); toast(t('Loaded')); draw(); };
        const sh = (o.lines || []).filter((x, i) => shortOf(o, i)).length;   // the picker found fewer on these: ask before calling them loaded
        if (sh) confirmSheet(t('{n} lines are short. Load anyway?', { n: sh }), t('Only say yes if the missing pieces were found and are on the truck.'), t('Load anyway'), all); else all();
      }
    });
    draw();
    return { el, live: draw, onShow() { draw(); paintNet(); ST.sync(); } };
  }

  /* ---- Today (owner): sales per salesman, lost sales, out of stock, what to order. Shared only when the owner taps Send ---- */
  function dayText() {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0); const since = d0.getTime(), m30 = Date.now() - 30 * 864e5;
    const ords = ST.orders().filter(o => o.st !== 'deleted' && (o.at || 0) >= since);
    const by = {}; ords.forEach(o => { const p = by[o.by || '?'] = by[o.by || '?'] || { n: 0, q: 0 }; p.n++; (o.lines || []).forEach(l => { p.q += +l.q || 0; }); });
    const miss = ST.missed(), today = miss.filter(w => w.at >= since), lost = {};
    miss.filter(w => w.at >= m30).forEach(w => { const k = w.k; lost[k] = lost[k] || { item: w.item, size: w.size, q: 0 }; lost[k].q += w.q; });
    const out = [], idx = keyIndex(); idx.forEach((m, key) => { if (stkState(ST.info(key)).s === 'out') out.push({ key, m }); });
    const ck = Object.keys(ST.places().check).length, loadN = ST.orders().filter(o => o.st !== 'loaded' && o.st !== 'deleted').length;
    const nm = (item, size) => tn(item || '') + (size ? ' ' + size : '');
    const order = Object.keys(lost).map(k => ({ k, ...lost[k] })).sort((a, b) => b.q - a.q).slice(0, 10);
    const L = [];
    L.push(t('Today') + ' · ' + new Date().toLocaleDateString('en-GB'));
    L.push(t('Orders: {n}', { n: ords.length }) + (Object.keys(by).length ? ' (' + Object.keys(by).map(n => n + ' ' + by[n].n).join(', ') + ')' : ''));
    if (today.length) L.push(t('Lost sales today: {n}', { n: today.length }) + ' · ' + today.slice(0, 5).map(w => nm(w.item, w.size) + ' ×' + w.q).join(', '));
    L.push(out.length === 1 ? t('Out of stock: 1 size') : t('Out of stock: {n} sizes', { n: out.length }));
    if (ck) L.push(t('Count again: {n}', { n: ck }));
    if (loadN) L.push(t('Orders still to load: {n}', { n: loadN }));
    if (order.length) { L.push(''); L.push(t('Order now (customers asked, last 30 days):')); order.forEach(x => L.push('• ' + nm(x.item, x.size) + ' ×' + x.q)); }
    return { text: L.join('\n'), ords, by, today, out, ck, loadN, order };
  }
  function viewWhDay() {
    const el = h('<section class="wk">' + bar(t('Today')) + '<div class="view__pad"><div data-list></div>' +
      '<button class="btn btn--wa btn--full" data-dwa>' + I.wa + esc(t('Send on WhatsApp')) + '</button>' +
      '<button class="btn btn--ghost btn--full" data-dcp>' + I.copy + esc(t('Copy')) + '</button>' +
      '<p class="foot">' + esc(t('Nothing is sent by itself. You choose who gets it.')) + '</p></div></section>');
    function draw() { const d = dayText(); $('[data-list]', el).innerHTML = '<pre class="wk-day">' + esc(d.text) + '</pre>'; }
    el.addEventListener('click', e => {
      if (e.target.closest('[data-dwa]')) { buzz(); open(waLink('', dayText().text)); }
      else if (e.target.closest('[data-dcp]')) { buzz(); copy(dayText().text, t('Copied')); }
    });
    draw();
    return { el, live: draw, onShow: draw };
  }

  /* ---- Low and out of stock, in this section ---- */
  function viewWhLow(start) {
    const el = h('<section class="wk">' + bar(t('Low and out of stock')) + '<div class="view__pad"><div class="segs" data-f><button class="seg is-on" data-lf="out">' + esc(t('Out of stock')) + '</button><button class="seg" data-lf="low">' + esc(t('Few left')) + '</button><button class="seg" data-lf="na">' + esc(t('Not counted')) + '</button><button class="seg" data-lf="ck">' + esc(t('Count again')) + '</button></div><div data-list></div></div></section>');
    const list = $('[data-list]', el);
    let f = /^(out|low|na|ck)$/.test(start || '') ? start : 'out';
    $$('[data-lf]', el).forEach(x => x.classList.toggle('is-on', x.dataset.lf === f));
    function draw() {
      const out = [];
      const ck = ST.places().check;   // Count again: not found on the rack when picking, or sold more than the count said
      keyIndex().forEach((m, key) => { if (f === 'ck' ? ck[key] : stkState(ST.info(key)).s === f) out.push({ key, m, why: ck[key] }); });
      const shown = out.slice(0, 150);
      list.innerHTML = '<p class="hint">' + esc(cnt(out.length, 'size')) + '</p>' + (shown.length ? '<div class="wk-lows">' + shown.map(x => '<button class="wk-low" data-lowk="' + esc(x.key) + '">' + photo(x.m.o.img, x.m.o.n) + '<span><b dir="auto">' + esc(pName(x.m.o)) + '</b>' + (x.m.size ? '<span class="wk-size">' + bd(ts(x.m.size)) + '</span>' : '') + placeChip(x.key) + (x.why ? '<em class="wk-part">' + esc(x.why === 'miss' ? t('Not found on the rack') : t('Sold more than the count')) + '</em>' : '') + '</span>' + stkTag(x.key) + '</button>').join('') + '</div>' : '<div class="empty">' + I.check + '<b>' + esc(t('Nothing here')) + '</b></div>');
      wirePhotos(list);
    }
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-lf]'); if (b) { f = b.dataset.lf; $$('[data-lf]', el).forEach(x => x.classList.toggle('is-on', x === b)); buzz(); draw(); return; }
      const k = e.target.closest('[data-lowk]');
      if (k) { e.stopPropagation(); const m = keyIndex().get(k.dataset.lowk); if (m) { buzz(); if (CAN_COUNT) countSheet(m.o, m.j, m.size, k.dataset.lowk, { done: draw }); else sayStock(pName(m.o), m.size, k.dataset.lowk); } }
    });
    draw();
    return { el, live: draw, onShow: draw };
  }

  /* ---- Racks: what sits on each rack, counted rack by rack (a stock take walks the racks in order) ---- */
  function rackIndex() {
    const PL = window.BAM_PLACES, by = {};
    if (!PL || !PL.items || brandId !== 'bam') return by;
    const put = (key, m, sp, extra) => { if (rackClosed(sp.floor, sp.rack)) return; const r = sp.floor + '-' + sp.rack; (by[r] = by[r] || { id: r, floor: sp.floor, rack: sp.rack, items: [] }).items.push({ key, m, sp, extra }); };
    keyIndex().forEach((m, key) => {
      const pl = placeOf(key); if (!pl || !pl.spot) return;
      put(key, m, pl.spot, false);
      extrasOf(key).forEach(x => put(key, m, x.spot, true));
    });
    const POS = { L: 0, M: 1, R: 2 };
    Object.keys(by).forEach(r => by[r].items.sort((a, b) => a.sp.level - b.sp.level || (POS[a.sp.pos] || 0) - (POS[b.sp.pos] || 0) || pName(a.m.o).localeCompare(pName(b.m.o))));
    return by;
  }
  function viewWhRack(id) {
    const el = h('<section class="wk">' + bar(id ? rackName(id.split('-')[0], id.split('-').slice(1).join('-')) : t('Racks')) + '<div class="view__pad" data-list></div></section>');
    const list = $('[data-list]', el);
    function draw() {
      const by = rackIndex(), keys = Object.keys(by);
      if (!keys.length) { list.innerHTML = '<div class="empty">' + I.pin + '<b>' + esc(t('No rack places here')) + '</b><p>' + esc(t('Rack places are planned for Bait Al Maqdis items.')) + '</p></div>'; return; }
      if (!id) {
        const FL = ['G', 'U', 'T'];
        list.innerHTML = '<p class="hint">' + esc(t('Count the warehouse rack by rack. Green means every item on it is counted.')) + '</p>' + FL.filter(f => keys.some(k => by[k].floor === f)).map(f =>
          '<h3 class="slab">' + esc(t(FLOOR[f])) + '</h3><div class="wk-racks">' + keys.filter(k => by[k].floor === f).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(k => {
            const r = by[k], its = r.items.filter(x => !x.extra), n = its.length, c = its.filter(x => ST.info(x.key).counted).length, out = its.filter(x => { const q = ST.info(x.key).qty; return q != null && q <= 0; }).length;
            return '<button class="wk-rack' + (n && c === n ? ' is-done' : '') + '" data-go="whrack/' + encodeURIComponent(k) + '"><span class="wk-rack__ph">' + r.items.filter((x, i, A) => !x.extra && x.m.o.img && A.findIndex(y => y.m.o === x.m.o) === i).slice(0, 3).map(x => photo(x.m.o.img, '')).join('') + '</span><b>' + esc(rackShort(r.floor, r.rack)) + '</b><small>' + esc(n ? t('{a} of {b} counted', { a: nfmt(c), b: nfmt(n) }) : t('Extra places only')) + '</small><div class="wk-bar"><i style="width:' + Math.round(100 * c / (n || 1)) + '%"></i></div>' + (out ? '<em>' + esc(t('{n} out', { n: nfmt(out) })) + '</em>' : '') + '</button>';
          }).join('') + '</div>').join('');
        wirePhotos(list);
        return;
      }
      const r = by[id];
      if (!r) { list.innerHTML = '<div class="empty"><b>' + esc(t('Nothing here')) + '</b></div>'; return; }
      const left = r.items.filter(x => !x.extra && !ST.info(x.key).counted).length;
      list.innerHTML = '<div class="wk-rackh"><span>' + I.pin + esc(t(FLOOR[r.floor])) + ' · ' + esc(cnt(r.items.length, 'size')) + '</span>' +
        (has3D() ? '<button class="btn btn--ghost" data-rmap>' + I.cube + esc(t('Show on map')) + '</button>' : '') + '</div>' +
        (CAN_COUNT ? '<button class="btn btn--main btn--full wk-seq" data-seq>' + I.count + '<span>' + esc(left ? t('Count them one by one ({n} left)', { n: nfmt(left) }) : t('Count them again, one by one')) + '</span></button>' : '') +
        r.items.map((x, i) => (i === 0 || x.sp.level !== r.items[i - 1].sp.level ? '<h3 class="slab">' + esc(t('Shelf {n}', { n: x.sp.level })) + '</h3>' : '') +
          '<button class="wk-low" data-rk="' + i + '">' + photo(x.m.o.img, x.m.o.n) + '<span><b dir="auto">' + esc(pName(x.m.o)) + '</b>' + (x.m.size ? '<span class="wk-size">' + bd(ts(x.m.size)) + '</span>' : '') + (x.extra ? '<span class="wk-xtag">' + esc(t('Extra place')) + '</span>' : '') + '</span>' + stkTag(x.key) + '</button>').join('');
      wirePhotos(list);
    }
    // one item after another: the pad opens for the next one as soon as one is saved
    // with "3 of 18", Skip (come back later) and Back to the last one (fix a wrong number)
    function seq(i, all, hist, exact) {
      const r = rackIndex()[id]; if (!r) return;
      hist = hist || [];
      let k = i;
      if (!exact) while (k < r.items.length && (r.items[k].extra || (!all && ST.info(r.items[k].key).counted))) k++;
      if (k >= r.items.length) { toast(t('Rack done')); speak(() => t('Rack done')); draw(); return; }
      const x = r.items[k], mine = r.items.map((y, n) => n).filter(n => !r.items[n].extra);
      speak(() => pName(x.m.o) + (x.m.size ? ', ' + sizeSay(x.m.size) : '') + '. ' + t('Shelf {n}', { n: x.sp.level }));
      countSheet(x.m.o, x.m.j, x.m.size, x.key, {
        step: t('{a} of {b}', { a: mine.indexOf(k) + 1, b: mine.length }),
        done: () => { draw(); setTimeout(() => seq(k + 1, all, hist.concat(k)), 450); },
        skip: () => seq(k + 1, all, hist.concat(k)),
        back: hist.length ? () => seq(hist[hist.length - 1], all, hist.slice(0, -1), true) : null
      });
    }
    el.addEventListener('click', e => {
      if (e.target.closest('[data-seq]')) { buzz(); const r = rackIndex()[id]; seq(0, r && r.items.every(x => ST.info(x.key).counted)); return; }
      if (e.target.closest('[data-rmap]')) { const r = rackIndex()[id]; if (r && r.items[0]) { buzz(); open3D({ key: r.items[0].key }); } return; }
      const b = e.target.closest('[data-rk]');
      if (b) { e.stopPropagation(); const r = rackIndex()[id], x = r && r.items[+b.dataset.rk]; if (!x) return; buzz(); if (CAN_COUNT) countSheet(x.m.o, x.m.j, x.m.size, x.key, { done: draw }); else sayStock(pName(x.m.o), x.m.size, x.key); }
    });
    draw();
    return { el, live: draw, onShow: draw };
  }

  /* ---- what this phone changed last ---- */
  function viewWhLog() {
    const el = h('<section class="wk">' + bar(t('My last changes')) + '<div class="view__pad"><div class="wk-net" data-net></div><div data-list></div></div></section>');
    const list = $('[data-list]', el);
    const WHY = { count: 'Counted', found: 'Found more', damaged: 'Taken off', sale: 'Sold', unsale: 'Order deleted', receive: 'Goods arrived' };
    function draw() {
      const r = ST.recent();
      list.innerHTML = r.length ? '<div class="wk-log">' + r.map(x => {
        const what = x.kind === 'count' ? '= ' + nfmt(x.value) : x.kind === 'receive' ? '+' + nfmt(x.got) : (x.d > 0 ? '+' : '') + nfmt(x.d);
        return '<div class="wk-logr" data-k="' + (x.kind === 'count' ? 'count' : (x.kind === 'receive' || x.d > 0) ? 'up' : 'down') + '"><b>' + esc(what) + '</b><span><span dir="auto">' + esc(tn(x.item)) + '</span>' + (x.size ? ' <span class="wk-size">' + bd(ts(x.size)) + '</span>' : '') + '<small>' + esc(t(WHY[x.kind === 'change' ? x.why : x.kind] || 'Changed')) + (x.ref ? ' · ' + esc(x.ref) : '') + ' · ' + esc(when2(x.t)) + '</small></span></div>';
      }).join('') + '</div>' : '<div class="empty">' + I.clock + '<b>' + esc(t('Nothing yet')) + '</b></div>';
    }
    draw();
    return { el, live: draw, onShow() { draw(); paintNet(); } };
  }

  /* ---- the owner: who can open the app ---- */
  const ROLE_NAME = { owner: 'Owner', salesman: 'Salesman', warehouse: 'Warehouse' };
  function viewWhPeople() {
    const el = h('<section class="wk">' + bar(t('People and PINs')) + '<div class="view__pad"><div class="wk-net" data-net></div><div data-list><div class="spin"></div></div>' +
      '<h3 class="slab">' + esc(t('Add a person')) + '</h3><div class="wk-form">' +
        '<label class="fld"><span>' + esc(t('Name')) + '</span><input data-n maxlength="40" dir="auto"></label>' +
        '<div class="segs" data-roles>' + ['salesman', 'warehouse', 'owner'].map((r, i) => '<button class="seg' + (i === 0 ? ' is-on' : '') + '" data-role="' + r + '">' + esc(t(ROLE_NAME[r])) + '</button>').join('') + '</div>' +
        '<label class="fld"><span>' + esc(t('PIN (6 numbers)')) + '</span><input data-p inputmode="numeric" maxlength="8" pattern="[0-9]*"></label><button class="btn btn--ghost" data-mk>' + esc(t('Make a PIN for me')) + '</button>' +
        '<button class="btn btn--main btn--full" data-addp>' + I.plus + esc(t('Add')) + '</button></div>' +
      '<p class="foot">' + esc(t('Give each person their PIN yourself. A removed person is shut out of the app on the next sync.')) + '</p></div></section>');
    const list = $('[data-list]', el);
    let role = 'salesman';
    function show(r) {
      if (!r || !r.ok) { list.innerHTML = '<p class="hint">' + esc(r && r.error ? r.error : t('Connect to the stock list first')) + '</p>'; return; }
      list.innerHTML = '<div class="wk-ppl">' + r.people.map(p => '<div class="wk-p' + (p.active ? '' : ' is-off') + '"><b>' + esc(p.name) + '</b><span class="wk-role">' + esc(t(ROLE_NAME[p.role] || p.role)) + '</span>' + (p.active && p.name !== ME.name ? '<button class="ib" data-off="' + esc(p.name) + '" aria-label="' + esc(t('Remove')) + '">' + I.trash + '</button>' : (p.active ? '' : '<small>' + esc(t('Removed')) + '</small>')) + '</div>').join('') + '</div>';
    }
    const load = () => ST.people({}).then(show, er => show({ ok: false, error: er.message }));
    el.addEventListener('click', e => {
      const r = e.target.closest('[data-role]'); if (r) { role = r.dataset.role; $$('[data-role]', el).forEach(x => x.classList.toggle('is-on', x === r)); buzz(); return; }
      if (e.target.closest('[data-mk]')) { const a = new Uint32Array(1); crypto.getRandomValues(a); $('[data-p]', el).value = String(100000 + a[0] % 900000); buzz(); return; }
      if (e.target.closest('[data-addp]')) {
        const name = $('[data-n]', el).value.trim(), pin = digits($('[data-p]', el).value).trim();
        if (!name) { toast(t('Type the name')); return; }
        if (!/^\d{4,8}$/.test(pin)) { toast(t('The PIN must be 4 to 8 numbers')); return; }
        ST.people({ add: { name, role, pin } }).then(res => { if (res.ok) { $('[data-n]', el).value = ''; $('[data-p]', el).value = ''; toast(t('Added {n}', { n: name })); } else toast(res.error === 'pin taken' ? t('Someone already has that PIN') : res.error); show(res.ok ? res : null); if (!res.ok) load(); }, er => toast(er.message));
        return;
      }
      const off = e.target.closest('[data-off]');
      if (off) confirmSheet(t('Remove {n}?', { n: off.dataset.off }), t('Their PIN stops working.'), t('Remove'), () => { ST.people({ off: off.dataset.off }).then(show, er => toast(er.message)); });
    });
    load();
    return { el, onShow: paintNet };
  }
  /* ---- the owner: the office Google Sheet's link ---- */
  function viewWhLink() {
    const el = h('<section class="wk">' + bar(t('Stock list link')) + '<div class="view__pad"><div class="wk-net" data-net></div>' +
      '<p class="hint">' + esc(t('Paste the web app link of the office Google Sheet (it starts with https://script.google.com/).')) + '</p>' +
      '<label class="fld"><span>' + esc(t('Link')) + '</span><input data-u type="url" dir="ltr" placeholder="https://script.google.com/macros/s/…/exec"></label>' +
      '<button class="btn btn--main btn--full" data-test>' + I.sync + esc(t('Test and save')) + '</button><p class="hint" data-res></p></div></section>');
    $('[data-u]', el).value = ST.url();
    el.addEventListener('click', e => {
      if (!e.target.closest('[data-test]')) return;
      const u = $('[data-u]', el).value.trim(), res = $('[data-res]', el);
      if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(u)) { res.textContent = t('That is not a Google Sheet web app link.'); return; }
      res.textContent = t('Testing…');
      ST.test(u).then(() => { res.textContent = t('Connected. This phone now uses the shared stock.'); buzz(); ST.sync().then(paintStock); }, er => { res.textContent = t('Could not reach it: {e}', { e: er.message }); });
    });
    return { el, onShow: paintNet };
  }

  /* ---- the 3D warehouse (fakhri/app/warehouse-3d/app-pack: wh/index.html), in a frame over the app ----
     messages carry wh:1 and t. App to page: init{lang,stock}, stock{stock}, show{key}, pick{id,lines:[{key,qty}]}, back.
     Page to app: ready, picked{id,key,qty}, missing{id,key}, done{id}, speak{text,lang}, exit, lang{lang}, orders (choose an order to pick).
     2.28: init and stock also carry can, moves, extra, full; app to page put{id,lines} (a delivery line to put away).
     Page to app: extra{key,s,on}, full{s,on}, moved{key,s}, count{key,qty}, arrivals (send put for every open line), placed{id,key,qty}.
     A picked line only ticks the order as loaded; placed takes in at most what is still to come. Keys are the Bait Al Maqdis keys without "bam:". */
  function open3D(what) {
    if (!has3D() || $('#wh3d')) return;
    what = what || {};
    const f = h('<div id="wh3d" class="wh3d"><iframe src="wh/index.html" title="' + esc(t('Warehouse map')) + '"></iframe><button class="ib wh3d__x" data-x aria-label="' + esc(t('Close')) + '">' + I.x + '</button></div>');
    document.body.appendChild(f);
    const fr = $('iframe', f), post = m => { try { m.wh = 1; fr.contentWindow.postMessage(m, '*'); } catch (e) {} };
    const stock = () => { const o = {}; keyIndex().forEach((m, k) => { if (k.indexOf('bam:') === 0) { const q = ST.info(k).qty; if (q != null) o[k.slice(4)] = q; } }); return o; };
    const nob = k => String(k || '').replace(/^bam:/, ''), wb = k => 'bam:' + nob(k);
    // the places the warehouse changed on the map (shared through the sheet), in the page's own words: keys without "bam:"
    // the map's whole picture, in its own words (keys without "bam:"): every shelf a product is on, and each rack's number of shelves
    const placesMsg = () => { const p = ST.places(), pl = {};
      const addP = (k, sp) => { if (!sp) return; const a = pl[nob(k)] = pl[nob(k)] || []; if (a.indexOf(sp) < 0) a.push(sp); };
      Object.keys(p.moves).forEach(k => addP(k, p.moves[k])); Object.keys(p.extra).forEach(k => (p.extra[k] || []).forEach(sp => addP(k, sp)));
      return { places: pl, counts: [], levels: store.get('wh-levels', {}) }; };
    const addPlace = (k, sp) => { const SP = (window.BAM_PLACES || {}).spots || {}; if (!SP[sp]) return; const p = ST.places(); if (!p.moves[k]) ST.place('move', k, sp, true); else if (p.moves[k] !== sp && (p.extra[k] || []).indexOf(sp) < 0) ST.place('extra', k, sp, true); };
    const canHear = !!((N && N.voiceStart) || window.SpeechRecognition || window.webkitSpeechRecognition);
    const can = (CAN_COUNT ? ['put', 'count', 'move'] : []).concat(canHear ? ['listen'] : []);
    // goods still to put away: open delivery lines of Bait Al Maqdis items, what is still to come
    const toPut = () => ST.incoming().filter(l => l.st !== 'arrived' && l.k && String(l.k).indexOf('bam:') === 0 && keyIndex().get(l.k)).map(l => ({ l, left: Math.max(0, (l.exp || 0) - (l.got || 0) - (l.pend || 0)) })).filter(x => x.left > 0);
    const pickLines = o => (o.lines || []).map((x, i) => ({ key: String(x.k || '').replace(/^bam:/, ''), qty: x.q, i, done: o.loaded && o.loaded[i] != null })).filter(x => x.key && !x.done && keyIndex().get('bam:' + x.key));
    function pick(o) { const ls = pickLines(o); if (!ls.length) { toast(t('This order has nothing to pick')); return false; } post({ t: 'pick', id: o.id, lines: ls.map(x => ({ key: x.key, qty: x.qty })) }); return true; }
    function chooseOrder() {
      const list = whOrders().filter(o => o.st !== 'loaded' && o.st !== 'deleted' && pickLines(o).length);
      if (!list.length) { toast(t('No orders to load')); return; }
      const body = h('<div class="wk-pick"><h3>' + esc(t('Which order?')) + '</h3>' + list.map(o => '<button class="wk-low" data-po="' + esc(o.id) + '"><span class="wk-in__ic">' + I.load + '</span><span><b>' + esc(o.cust || o.no) + '</b><small>' + bd(o.no) + ' · ' + esc(cnt(pickLines(o).length, 'item')) + '</small></span></button>').join('') + '</div>');
      body.addEventListener('click', e => { const b = e.target.closest('[data-po]'); if (!b) return; const o = ST.orders().find(x => x.id === b.dataset.po); closeSheet(); if (o) pick(o); });
      openSheet(body);
    }
    function onMsg(e) {
      const m = e.data; if (!m || m.wh !== 1 || e.source !== fr.contentWindow) return;
      if (m.t === 'ready') { const x = $('.wh3d__x', f); if (x) x.hidden = true;   // the map has its own back button (back on its home closes it)
        post(Object.assign({ t: 'init', mode: 'main', lang: LANG, stock: stock(), can }, placesMsg())); if (what.key && what.add) { post(what.add.pk ? { t: 'add', key: nob(what.key), qty: what.add.qty, pack: what.add.pk } : { t: 'add', key: nob(what.key), qty: what.add.qty }); speak(() => t('Choose the rack and blocks for {n}', { n: pcs(what.add.qty) })); } else if (what.key) post({ t: 'show', key: what.key.replace(/^bam:/, '') }); if (what.order) pick(what.order); if (what.put && CAN_COUNT) toPut().forEach(x => post({ t: 'put', id: x.l.id, lines: [{ key: nob(x.l.k), qty: x.left }] })); }
      else if (m.t === 'speak') speak(m.hi ? (() => (SAYL === 'hi' ? m.hi : m.text)) : m.text);
      else if (m.t === 'picked') { const o = ST.orders().find(x => x.id === m.id); if (o) { const i = (o.lines || []).findIndex((x, j) => String(x.k || '').replace(/^bam:/, '') === m.key && !(o.loaded && o.loaded[j] != null)); if (i > -1) {
        const want = +o.lines[i].q || 0, got = m.qty == null ? want : Math.max(0, +m.qty || 0);
        if (got >= want) ST.load(o.id, i, true);
        else { ST.load(o.id, i, false, { got: got }); toast(t('Picked {n} of {m}', { n: got, m: want }) + ': ' + tn(o.lines[i].n)); }   // found fewer: the line stays open, the rest is not picked
      } } }
      else if (m.t === 'missing') { const o = ST.orders().find(x => x.id === m.id), i = o ? (o.lines || []).findIndex((x, j) => String(x.k || '').replace(/^bam:/, '') === m.key && !(o.loaded && o.loaded[j] != null)) : -1;
        if (i > -1) { ST.load(o.id, i, false, { got: 0, miss: true }); ST.place('check', 'bam:' + m.key, 'miss', true); }   // the line stays open and says so; the item goes on Count again
        toast(t('Not found on the rack: tell the owner'), '', null, 4000); }
      else if (m.t === 'done' && m.add) close();   // a count from a product page is saved: back to the list
      else if (m.t === 'done') toast(t('Order picked'));
      else if (m.t === 'orders') chooseOrder();
      else if (m.t === 'exit') { close(); if (what.add && !what.saved) { toast(t('Not saved: choose the rack to save the count'), '', null, 4500); speak(() => t('Not saved: choose the rack to save the count')); if (what.back) setTimeout(what.back, 350); } }
      else if (m.t === 'packsize' && m.key && PKW[m.u] && +m.per >= 2 && +m.per <= 9999) { const k = wb(m.key), mm = keyIndex().get(k); if (mm && mm.j >= 0) teachPack(mm.o, mm.j, m.u, Math.round(+m.per)); }
      else if (m.t === 'listen') whListen(m.lang, text => { if ($('#wh3d')) post({ t: 'heard', text: text || '' }); });
      else if (m.t === 'lang' && ['en', 'ar', 'hi', 'ur'].indexOf(m.lang) > -1 && m.lang !== LANG) { close(); setLang(m.lang); }
      else if (m.t === 'open' && m.key) { const k = wb(m.key), mm = keyIndex().get(k); if (!mm) return; close(); if (CAN_COUNT) countSheet(mm.o, mm.j, mm.size, k); else sayStock(pName(mm.o), mm.size, k); }
      else if (!CAN_COUNT) return;   // below: only the warehouse and the owner change stock or places
      else if (m.t === 'levels' && /^[GU]-[\w]+$/.test(String(m.r || '')) && +m.n >= 1 && +m.n <= 6) { const lv = store.get('wh-levels', {}); lv[m.r] = Math.round(+m.n); store.set('wh-levels', lv); unsub(); }
      else if (m.t === 'moved' && m.key && m.s) {
        const k = wb(m.key), p = ST.places(), from = String(m.from || ''), to = String(m.s);
        if (from && p.moves[k] === from) ST.place('move', k, to, true);
        else { if (from) ST.place('extra', k, from, false); addPlace(k, to); }
        paintStock(); unsub(); toast(t('New place saved'));
      }
      else if (m.t === 'counted' && m.key && m.qty != null && isFinite(+m.qty) && +m.qty >= 0) {
        // final: a product is counted once; after that the owner fixes it in the dashboard
        const k = wb(m.key), mm = keyIndex().get(k); if (!mm) return;
        (Array.isArray(m.ss) && m.ss.length ? m.ss : m.s ? [m.s] : []).forEach(x => addPlace(k, String(x)));   // every block of the group
        if (ST.info(k).counted) { toast(t('Counted. It is locked.')); unsub(); return; }
        // the person may change the number or unit on the map (No at "Is this right?"): what the map sends is saved, but only a whole number 1 to 99,999
        if (!(Math.round(+m.qty) >= 1 && Math.round(+m.qty) <= 99999)) { unsub(); close(); const msg = () => t('Not saved: {n} is not a number from 1 to 99,999. Count again.', { n: String(m.qty) }); toast(msg(), '', null, 7000); speak(msg); if (what.back) setTimeout(what.back, 350); return; }
        const ce = ST.count(k, Math.round(+m.qty), aboutOf(mm.o, mm.size)); checked(k); if (CLOUD && CLOUD.signedIn() && ce) CLOUD.count({ id: ce.id, key: k, qty: Math.round(+m.qty), s: m.s || (m.ss && m.ss[0]) || '', ss: m.ss, pack: m.pack || (what.add && what.add.pk && Math.round(+m.qty) === what.add.qty && { u: what.add.pk.u, n: what.add.pk.n, per: what.add.pk.per }) }); paintStock(); unsub(); toast(t('Saved: {n} on the racks', { n: nfmt(ST.info(k).qty) }));
        if (what.add && what.key === k) { what.saved = 1; speak(() => t('Saved') + '. ' + t('{n} pieces', { n: ST.info(k).qty })); if (what.done) what.done(ST.info(k).qty); }
      }
      else if (m.t === 'arrivals') { const ls = toPut(); if (!ls.length) { toast(t('Nothing on the way')); return; } ls.forEach(x => post({ t: 'put', id: x.l.id, lines: [{ key: nob(x.l.k), qty: x.left }] })); }
      else if (m.t === 'placed' && m.id) {
        // put away on the shelf: pieces still to come count as arrived (never more than that, so nothing is taken in twice)
        if (m.key && m.s && keyIndex().get(wb(m.key))) { addPlace(wb(m.key), String(m.s)); unsub(); }   // the shelf the worker chose
        const x = toPut().filter(y => y.l.id === m.id)[0], n = Math.max(0, Math.round(+m.qty || 0)); if (!x || !n) return;
        const got = Math.min(n, x.left), mm = keyIndex().get(x.l.k);
        ST.receive(x.l.id, got, '', aboutOf(mm.o, mm.size)); paintStock(); toast(t('Added {n} to the stock', { n: nfmt(got) }));
      }
    }
    const unsub = () => { if (!$('#wh3d')) return; post(Object.assign({ t: 'stock', stock: stock() }, placesMsg())); };
    function close() { window.removeEventListener('message', onMsg); f.remove(); WH3D_BACK = null; WH3D_STOCK = null; if (WHL) WHL.end(''); }
    window.addEventListener('message', onMsg);
    $('[data-x]', f).addEventListener('click', close);
    WH3D_BACK = () => { if (!$('#sheet').hidden) return false; post({ t: 'back' }); return true; };
    WH3D_STOCK = unsub;
  }
  let WH3D_STOCK = null;
  let WH3D_BACK = null;
  // the map's microphone (Find): one short listen with the phone's own speech engine, the words go back to the map
  let WHL = null;
  function whListen(lang, done) {
    if (WHL) WHL.end('');
    const code = ({ hi: 'hi-IN', ur: 'ur-PK', ar: 'ar-AE', en: 'en-IN' })[lang] || ({ hi: 'hi-IN', ur: 'ur-PK', ar: 'ar-AE' })[LANG] || 'en-IN';
    let web = null, tm = null, fin = false;
    const L = WHL = {
      end(text) { if (fin) return; fin = true; clearTimeout(tm); if (WHL === L) WHL = null; try { if (web) web.abort(); else if (!text && N && N.voiceCancel) N.voiceCancel(); } catch (e) {} done(text); },
      ev(type, data) { if (type === 'final') L.end(((data || []).filter(Boolean)[0]) || ''); else if (type === 'error') L.end(''); }
    };
    tm = setTimeout(() => L.end(''), 15000);
    if (N && N.voiceStart) { try { N.voiceStart(code, t('Search products or sizes')); } catch (e) { L.end(''); } return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { L.end(''); return; }
    try {
      web = new SR(); web.lang = code; web.interimResults = false; web.maxAlternatives = 1;
      web.onresult = e => { const r = e.results[e.results.length - 1]; L.end(r && r[0] ? r[0].transcript : ''); };
      web.onerror = () => L.end(''); web.onend = () => L.end('');
      web.start();
    } catch (e) { L.end(''); }
  }

  if (ME) {
    ST.onChange(what => { if (what === 'stock' || what === 'net') paintStock(); if (what === 'me') { const s = ST.session(); if (!s) location.reload(); else if (s.role !== ROLE) location.reload(); } });
    ST.start();
  }

  /* ================= sheet ================= */
  let sheetBack = null;   // what the phone's back button does in a sheet with steps (payments)
  function openSheet(body) {
    vOnClose();
    sheetBack = null;
    const s = $('#sheet');
    $('#toast').classList.remove('is-on');
    $('#sheetBody').innerHTML = ''; $('#sheetBody').appendChild(body); wirePhotos(body);
    s.hidden = false; $('.sheet__panel', s).scrollTop = 0;
    requestAnimationFrame(() => requestAnimationFrame(() => s.classList.add('is-open')));
    vFab();
  }
  function closeSheet() {
    const s = $('#sheet'); sheetBack = null; if (s.hidden) return;
    vOnClose();
    s.classList.remove('is-open');
    if (document.activeElement && s.contains(document.activeElement)) document.activeElement.blur();
    setTimeout(() => { if (!s.classList.contains('is-open')) { s.hidden = true; vFab(); } }, 420);
  }
  $('#sheet').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
  // drag the sheet down to close it
  (() => {
    const p = $('.sheet__panel'); let y0 = null, dy = 0;
    p.addEventListener('touchstart', e => { if (p.scrollTop <= 0) { y0 = e.touches[0].clientY; dy = 0; } }, { passive: true });
    p.addEventListener('touchmove', e => { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); if (dy > 0) { p.style.transition = 'none'; p.style.transform = 'translateY(' + dy + 'px)'; } }, { passive: true });
    p.addEventListener('touchend', () => { if (y0 === null) return; p.style.transition = ''; p.style.transform = ''; if (dy > 110) closeSheet(); y0 = null; });
  })();
  function confirmSheet(title, text, act, fn) {
    const b = h('<div><h3>' + esc(title) + '</h3><p class="sub">' + esc(text) + '</p><div class="prow2"><button class="btn btn--ghost" data-close>' + esc(t('Cancel')) + '</button><button class="btn btn--main" data-ok>' + esc(act) + '</button></div></div>');
    $('[data-ok]', b).onclick = () => { closeSheet(); fn(); };
    openSheet(b);
  }

  /* ================= VOICE ORDERING =================
     Tap the mic, say the customer and the products ("Al Waha. Two Kapusi pipe wrench 18 inch and five SGS 1010"),
     check the list (sizes, quantities, the right product), then Make order form. The phone's own speech-to-text does
     the listening (no API, nothing paid); voice.js cuts the sentence into items; here each item is matched to the
     shop's products, sizes and part numbers, and the customer to the shop's customer list. */
  const VT = window.FT_VOICE_TEXT || null;
  if (VT) (() => {
  const phoneLanguage=(navigator.language||'').split('-')[0];
  let vLang=({hi:'hi-IN',ur:'ur-PK',ar:'ar-AE'})[phoneLanguage] || (lang==='ar'?'ar-AE':'en-IN');
  const vFold = w => /[؀-ۿ]/.test(w) ? VT.arFold(w) : w;

  /* ---- what the shop's products are called, word by word (made once, when the mic is first used) ---- */
  let VIDX = null, VOCAB = null;
  const sizeParts = s => {   // "18\" (450MM)" -> [{v:18,u:'in'},{v:450,u:'mm'}]; "1-1/2\"" -> 1.5 in; "2.0MM SCREWED" -> 2 mm
    const F = { '½': .5, '¼': .25, '¾': .75, '⅜': .375, '⅛': .125 };
    const x = ' ' + digits(String(s || '')).toLowerCase().replace(/''/g, '"').replace(/inch(es)?|\bin\b/g, '"')
      .replace(/(\d+)[ -](\d+)\/(\d+)/g, (m, a, b, c) => String(+a + b / c)).replace(/(\d+)\/(\d+)/g, (m, a, b) => String(a / b))
      .replace(/(\d*)\s?([½¼¾⅜⅛])/g, (m, a, b) => ' ' + String((+a || 0) + F[b])) + ' ';
    const U = { '"': 'in', mtr: 'm', mtrs: 'm', kgs: 'kg', ltr: 'l', ltrs: 'l', watt: 'w', watts: 'w', tons: 'ton', gms: 'gm', gram: 'gm', grams: 'gm', g: 'gm', amp: 'a', amps: 'a', volt: 'v', volts: 'v', yard: 'yd', yards: 'yd', yds: 'yd', c: 'core' };
    const out = [], rx = /(\d+(?:\.\d+)?)\s*("|sqmm|mm|cm|mtrs?|m\b|ft|kgs?|ltrs?|l\b|oz|watts?|w\b|tons?|cc|gms?|grams?|g\b|amps?|a\b|volts?|v\b|yards?|yds?|core|c\b|way|pin)?/g;
    let m;
    while ((m = rx.exec(x))) out.push({ v: Math.round(+m[1] * 1000) / 1000, u: m[2] ? (U[m[2]] || m[2]) : '' });
    return out;
  };
  const sameSize = (a, b) => Math.abs(a.v - b.v) < 0.001 && (a.u === b.u || !a.u || !b.u || a.u === '?' || b.u === '?');
  function vIndex() {
    if (VIDX) return VIDX;
    VIDX = new Map(); VOCAB = new Set();
    const words = s => norm(s).split(' ').map(vFold).filter(w => w && !/^\d*[½¼¾⅜⅛]?"$/.test(w));
    P.forEach(o => {
      const arName = isB(o) ? (tn(o.n) !== o.n ? tn(o.n) : (BAR_[o.n] || BLOW[o.n.toLowerCase()] || '')) : '';
      const ABR = n => String(n).replace(/\bf\/t\b/gi, 'F/T flange').replace(/\bt\/t\b/gi, 'T/T thread').replace(/\bh\/d\b/gi, 'H/D heavy duty').replace(/\/brk\b/gi, '/BRK brake').replace(/\bs\/e\b/gi, 'S/E screwed');
      const enW = words(ABR(o.n)), arW = arName ? words(arName) : [];
      const name = enW.concat(arW);
      const rest = isB(o) ? words([o.sec, o.c.name, BAR_[o.sec] || '', BAR_[o.c.name] || ''].join(' ')) : words([o.mat, o.specs.join(' '), o.c.name, o.group].join(' '));
      const sp = isB(o) ? null : sizeSpec(o);
      const rows = isB(o) ? o.r.map(r => ({ parts: sizeParts(r[1]).concat(BR.kind === 'rows' && !/\d/.test(r[1] || '') ? [] : []), words: words(r[1] || ''), code: codeN(r[0] || ''), flat: digits(String(r[1] || '') + ' ' + String(r[0] || '')).toLowerCase().replace(/[*×]/g, 'x').replace(/\s+/g, '') })) : [];
      const opts = sp ? (sp.t === 'sel' ? sp.opts : sp.t === 'pair' ? sp.L.concat(sp.S) : sp.t === 'one' ? [sp.v] : []) : [];
      const own = sizeParts(o.n);   // a size in the name ("CUTTER 42MM")
      const x = { name, rest, skN: name.map(VT.skel), skR: rest.map(VT.skel), rows, opts: opts.map(v => ({ v, parts: sizeParts(v) })), own,
        content: enW.filter(w => w.length > 1 && !/^\d/.test(w)), contentAr: arW.filter(w => w.length > 1 && !/^\d/.test(w)), nums: [...new Set(enW.filter(w => /^\d+$/.test(w)).map(Number))] };
      name.forEach(w => { if (w.length > 2 && !/^\d/.test(w)) VOCAB.add(w); });
      VIDX.set(o.id, x);
    });
    return VIDX;
  }
  // how well one heard spelling fits one catalogue word (0 = not at all, 3 = the same word)
  const WF = new Map();
  function wfit(f, w, sf, sw) {
    const key = f + '\u0001' + w + (sf ? '\u0001' + sf + '\u0001' + sw : '');
    let r = WF.get(key);
    if (r === undefined) { if (WF.size > 300000) WF.clear(); r = wfit0(f, w, sf, sw); WF.set(key, r); }
    return r;
  }
  function wfit0(f, w, sf, sw) {
    if (f === w) return 3;
    if (f.length >= 3 && w.indexOf(f) === 0) return w.length - f.length <= 2 ? 2.6 : 2.2;
    if (w.length >= 4 && f.indexOf(w) === 0 && f.length - w.length <= 3) return 2.2;
    if (f.length >= 4 && w.length >= 3 && Math.abs(f.length - w.length) <= 2 && !/\d/.test(f + w)) { const d = near(f, w); if (d <= (f.length >= 7 ? 2 : 1)) return 2; }
    if (sf && sf.length >= 2 && sf === sw && f.length >= 4 && w.length >= 4) return 1.6;
    if (w.length >= 3 && f.length >= 4 && !/[aeiou\d]/.test(w) && sf === w) return 1.8;   // short forms in the list: "brk" = brake
    return 0;
  }
  function tokFit(tok, x) {
    let best = 0, inName = false, bw = '';
    tok.f.forEach(f0 => {
      const f = vFold(String(f0).toLowerCase()), sf = VT.skel(f);
      f.split(' ').forEach(ff => {
        const sff = ff === f ? sf : VT.skel(ff);
        x.name.forEach((w, i) => { const s = wfit(ff, w, sff, x.skN[i]); if (s > best || (s === best && s && !inName)) { best = s; inName = true; bw = w; } });
        x.rest.forEach((w, i) => { const s = wfit(ff, w, sff, x.skR[i]) * 0.75; if (s > best) { best = s; inName = false; bw = 'r:' + w; } });
      });
    });
    return { s: best, inName, w: bw };
  }
  // the rows (Bait Al Maqdis) or size choices (Fakhri Tools) that fit what was said
  function rowFit(o, x, seg, extraSizes) {
    const sizes = seg.sizes.filter(z => !z.dim).concat(extraSizes || []);
    const segWords = seg.words.map(w => vFold(w.w));
    if (isB(o)) {
      const sc = x.rows.map(r => {
        let s = 0;
        if (seg.codes.some(c => c === r.code)) s += 20;
        else if (seg.codes.some(c => /^\d{4,}$/.test(c) && r.code.length > c.length && r.code.slice(-c.length) === c && /^[a-z]+$/.test(r.code.slice(0, -c.length)))) s += 12;
        sizes.forEach(z => { if (r.parts.some(p => sameSize(z, p))) s += 5; });
        seg.sizes.filter(z => z.dim).forEach(z => { if (r.flat.indexOf(z.dim.replace('×', 'x').replace('~', '-')) > -1) s += 5; });
        segWords.forEach(w => { if (w.length > 2 && r.words.some(rw => rw === w || (w.length > 3 && rw.indexOf(w) === 0))) s += 1; });
        return s;
      });
      const top = Math.max(0, ...sc);
      return { sc, top, best: top > 0 ? sc.map((s, j) => s === top ? j : -1).filter(j => j > -1) : [] };
    }
    const sp = sizeSpec(o), hit = x.opts.filter(op => sizes.some(z => op.parts.some(p => sameSize(z, p))));
    return { sp, hit: hit.map(h0 => h0.v), top: hit.length ? 5 : 0 };
  }
  // one item heard -> the products it could be, best first
  const VGEN = new Set('heavy duty hd h/d big small mini new quality super professional pro industrial standard normal type with for and the of'.split(' '));
  function vMatch(seg) {
    const X = vIndex(), out = [];
    const known = seg.words.length;
    P.forEach(o => {
      const x = X.get(o.id); let s = 0, hits = 0, nameHits = 0;
      const covered = new Set();
      const usedW = new Set();
      seg.words.forEach(tok => { const r = tokFit(tok, x); if (r.s >= 1.6) { const ck = /[؀-ۿऀ-ॿ]/.test(tok.w) && tok.f[1] ? 'c:' + tok.f[1] : ''; if ((r.w && usedW.has(r.w)) || (ck && usedW.has(ck))) { s += 0.3; return; } usedW.add(r.w); if (ck) usedW.add(ck); s += r.s; hits++; if (r.inName) nameHits++; } else if (r.s > 0) s += r.s * 0.3; });
      if (!hits && !seg.codes.length) return;
      if (hits) { const saidNums = seg.bare.filter(b => !b.lead).map(b => b.v); let nb = 0; x.nums.forEach(n => { if (saidNums.indexOf(n) > -1) { if (!nb++) { s += 2; hits++; nameHits++; } } else if (seg.bare.some(b => !b.lead && Number.isInteger(b.v) && b.v >= 10 && seg.qty != null)) s -= 0.6; }); }
      // how much of the product's own name was said: "pipe wrench" fits "Pipe Wrench" better than "Heavy Duty Pipe Wrench Set"
      const saidW = w => seg.words.some(tok => tok.f.some(f => wfit(vFold(String(f).toLowerCase()), w, '', '') >= 2));
      x.content.forEach(w => { if (saidW(w)) covered.add(w); });
      const miss = list => list.reduce((t, w) => t + (saidW(w) ? 0 : VGEN.has(w) ? 0.1 : 0.32), 0);
      s -= Math.min(2.4, x.contentAr.length ? Math.min(miss(x.content), miss(x.contentAr)) : miss(x.content));
      let pc = x.content.length ? covered.size / x.content.length : 1;
      if (x.contentAr.length) pc = Math.max(pc, x.contentAr.filter(saidW).length / x.contentAr.length);
      const rf = rowFit(o, x, seg);
      const codeHit = isB(o) && rf.top >= 12;
      if (codeHit) s += rf.top;
      else if (!hits) return;
      if (seg.sizes.length) { if (rf.top >= 5 || x.own.some(p => seg.sizes.some(z => !z.dim && sameSize(z, p)))) s += 1.5; else if ((isB(o) && o.r.length > 1) || x.opts.length) s -= 0.8; }
      else if (seg.bare.some(b => !b.lead && (isB(o) ? x.rows.some(r => r.parts.some(p => Math.abs(p.v - b.v) < 0.001)) : x.opts.some(op => op.parts.some(p => Math.abs(p.v - b.v) < 0.001))))) s += 0.6;
      out.push({ o, s, hits, nameHits, codeHit, cover: known ? Math.min(1, hits / known) : 0, pcover: pc });
    });
    out.sort((a, b) => b.s - a.s || a.o.n.length - b.o.n.length);
    return out;
  }
  // numbers that were not marked by a unit: the product decides which is the size and which the quantity
  function vResolve(seg, o, x) {
    const sizes = seg.sizes.slice(); let qty = seg.qty;
    const codeDigits = seg.codes.join(' ');
    const hitCodes = isB(o) ? x.rows.filter(r => r.code && seg.codes.some(c => c === r.code || (c.length >= 4 && r.code.slice(-c.length) === c))).map(r => r.code) : [];
    let bare = seg.bare.filter(b => !(Number.isInteger(b.v) && !b.word && !b.lead && hitCodes.some(c => c.indexOf(String(b.v)) > -1)));
    bare = bare.filter(b => !x.name.some(w => w === String(b.v)));   // "elbow 90": the 90 is the product's name
    const fits = v => isB(o) ? x.rows.some(r => r.parts.some(p => Math.abs(p.v - v) < 0.001)) : x.opts.some(op => op.parts.some(p => Math.abs(p.v - v) < 0.001));
    if (!sizes.some(z => !z.dim)) {
      const cand = bare.filter(b => !b.lead && fits(b.v)).concat(bare.filter(b => b.lead && fits(b.v) && (qty != null || bare.length > 1)));
      if (cand.length) { sizes.push({ v: cand[0].v, u: '?' }); bare = bare.filter(b => b !== cand[0]); }
    }
    if (qty == null && bare.length) { const lead = bare.find(b => b.lead) || bare[0]; qty = lead.v; }
    qty = Math.max(1, Math.min(99999, Math.round(qty == null ? 1 : qty)));
    return { sizes: sizes.filter(z => !z.dim), qty };
  }
  // the item as a line on the voice list
  function vLine(seg, cands, utt) {
    const X = vIndex();
    const c0 = cands[0];
    const good = c0 && (c0.codeHit || ((c0.pcover >= 0.5 || c0.nameHits >= 2) && ((c0.s >= 2 && c0.cover >= 0.5 && c0.nameHits > 0) || (c0.s >= 2.6 && c0.cover >= 0.34))));
    if (!good) return { id: ++vSeq, utt, heard: seg.text, seg, miss: true, alts: cands.slice(0, 3).filter(c => c.s >= 2).map(c => c.o) };
    // close calls: keep the others as "or did you mean"
    const alts = cands.slice(1, 6).filter(c => c.s >= c0.s - 1.6 && c.s > 1.5 && c.o.n !== c0.o.n).map(c => c.o);
    const same = cands.slice(1).filter(c => c.o.n === c0.o.n && c.s >= c0.s - 0.01).map(c => c.o);   // the same name twice (different photo or sizes)
    const sure = c0.codeHit || !cands[1] || c0.s - cands[1].s >= 0.9 || cands[1].o.n === c0.o.n;
    const ln = { id: ++vSeq, utt, heard: seg.text, seg, sure, alts: same.concat(alts).slice(0, 5) };
    vSetProduct(ln, c0.o);
    return ln;
  }
  let vSeq = 0;
  function vSetProduct(ln, o) {
    const x = vIndex().get(o.id), seg = ln.seg;
    const r = vResolve(seg, o, x);
    ln.o = o; ln.qty = ln.qtySet ? ln.qty : r.qty;
    if (isB(o)) {
      const f = rowFit(o, x, seg, r.sizes);
      ln.row = o.r.length === 1 ? 0 : f.best.length === 1 ? f.best[0] : -1;
      ln.rowsFit = f.best.length > 1 ? f.best : [];
    } else {
      const sp = sizeSpec(o), specs = specOpts(o), m = matOpts(o);
      const f = rowFit(o, x, seg, r.sizes);
      let s = '';
      if (sp.t === 'one') s = sp.v;
      else if (sp.t === 'sel') s = f.hit.length === 1 ? f.hit[0] : (o.size ? '?' : '');
      else if (sp.t === 'pair') {
        const ins = r.sizes.map(z => VT.inchText(z.v));
        const a = ins.find(v => sp.L.indexOf(v) > -1), b = ins.find((v, i) => sp.S.indexOf(v) > -1 && ins.indexOf(a) !== i);
        s = a || b ? (sp.L.length === 1 ? sp.L[0] : a || '?') + ' × ' + (b || '?') : '?';
      } else s = r.sizes.length ? r.sizes.map(z => z.u === 'in' || z.u === '?' ? VT.inchText(z.v) : z.v + z.u).join(' × ') : (o.size ? '?' : '');
      const said = seg.words.map(w => w.w).join(' ') + ' ' + seg.codes.join(' ');
      const mat = materialOf(said) || materialOf(seg.words.map(w => w.f.join(' ')).join(' '));
      let mt = '';
      if (m.opts.length > 1) mt = (mat && m.opts.find(v => materialOf(v) === mat || v.toLowerCase().indexOf(mat.toLowerCase()) > -1)) || '?';
      const sn = said.toLowerCase().replace(/[^a-z0-9]/g, ''), sps = specs.filter(v => { const k = v.toLowerCase().replace(/[^a-z0-9]/g, ''); return k.length >= 3 && sn.indexOf(k) > -1; });
      ln.pick = { s, sp: specs.length === 1 ? specs : sps.length ? sps : specs.length ? ['?'] : [], mt };
      ln.sp = sp;
    }
  }

  /* ---- customers: the shop's list, the ones saved on this phone, and the ones with a balance ---- */
  let VCUST = null;
  const CGEN = new Set('customer cash al el the and & llc l.l.c co company trading trd tr building bldg build materials material mat mats general gen contracting cont est establishment opc o.p.c spc fze fzc fzco llc. sole proprietorship group international intl services service industries industry dubai sharjah ajman uae branch br'.split(' '));
  function vCustomers() {
    if (VCUST) return VCUST;
    const seen = new Map();
    const add = (name, phone, region) => { name = String(name || '').trim(); if (!name) return; const k = name.toLowerCase(); if (!seen.has(k)) seen.set(k, { name, phone: phone || '' }); else if (phone && !seen.get(k).phone) seen.get(k).phone = phone; if(region) seen.get(k).region=region; };
    store.get(K.saved, []).forEach(c => add(c.name, c.phone));
    const CL = BR.clients && window[BR.clients] ? window[BR.clients] : null;
    if (CL) CL.l.forEach(c => add(c[0], '', (CL.r||[])[c[1]]));
    BAL.forEach(b => add(b.n));
    VCUST = [...seen.values()].map((c,index) => {
      const all = c.name.toLowerCase().replace(/[^a-z0-9؀-ۿ ]+/g, ' ').split(/\s+/).filter(Boolean);
      const key = all.filter(w => !CGEN.has(w) && w.length > 1);
      const identity=vIdentity(VT.tokens(c.name)); return Object.assign(c, { identity, index, plain:identity.join(''), heads:identity.map((w,i)=>vSounds(identity.slice(0,i+1))), sound:vSounds(identity), key: key.length ? key : all, sk: (key.length ? key : all).map(VT.skel) });
    });
    return VCUST;
  }
  // Compare across scripts. Legal suffixes and spoken introductions are not identity.
  function vKeyWord(w) {
    let x = /[ऀ-ॿ]/.test(w) ? VT.devLatin(w) : /[؀-ۿ]/.test(w) ? VT.arLatin(w.replace(/ۃ/g, 'ه')) : w;
    return x.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^al(?=.{2})/, '').replace(/aa+/g,'a').replace(/ee|iy|ei/g,'i').replace(/oo/g,'u');
  }
  function vIdentity(ws) {
    return ws.map(vKeyWord).filter(k => k && !CGEN.has(k) && !/^(?:bld|bldng|matl|matls|trdg|trad|hdwe|hardware|ll|l|c|al|ul|ka|ki|naam|nam|name|hai|he|is|the|customer|kastamar|company|party|client|mera|ye|yeh|shop|dukan|please|shrk|llh)$/.test(k));
  }
  function vSounds(words) {
    return words.map(k => k.replace(/^jaj(?=i?r)/,'jaz').replace(/^(j[azie]*z[iea]*r)(?:a|ah|at|ath|h)?$/, '$1').replace(/ah?$/,'').replace(/[^a-z0-9]/g,'').replace(/[aeiouhw]/g,'').replace(/(.)\1+/g,'$1')).join('');
  }
  // Use the same shortlist for live speech, final alternatives, and keyboard edits.
  // Narrow by spelling first. A sound-alike alone must not break a tie.
  function vRank(input, typing) {
    const q=vIdentity(VT.tokens(input)), text=q.join(''), sound=vSounds(q);
    if(!text || (!typing && text.length<3))return [];
    const a=[];
    for(const c of vCustomers()) {
      const id=c.identity;
      if(!id.length)continue;
      let rank=0;
      if(c.plain===text) rank=100;
      else if(sound.length>=4 && c.sound===sound) rank=95;
      else if(id.length>=q.length && q.every((w,i)=>w===id[i]))rank=85;
      else if(sound.length>=3 && c.heads.indexOf(sound)!==-1)rank=80;
      else if(typing && (c.plain.includes(text)||c.name.toLowerCase().includes(input.toLowerCase())||(sound.length>=3&&c.sound.includes(sound))))rank=65;
      else if(text.length>=4 && c.plain.startsWith(text))rank=60;
      else if(q.length>1 && sound.length>=5 && c.heads[0]===vSounds([q[0]]) && Math.abs(sound.length-c.sound.length)<=1 && near(sound,c.sound)===1)rank=55;
      if(rank)a.push({c,rank});
    }
    return a.sort((x,y)=>y.rank-x.rank || x.c.name.localeCompare(y.c.name));
  }
  function vCheckedName(input,trig) {
    const words=vIdentity(VT.tokens(input));
    if(!words.length || (!trig && words.every(w=>VOCAB.has(w)||TRW.has(w))))return null;
    const ranked=vRank(input,false);
    if(!ranked.length)return null;
    const top=ranked[0], same=ranked.filter(m=>m.rank>=Math.min(80,top.rank));
    const definite=top.rank>=95 || (top.rank>=80 && (words.length>=2 || (trig && same.length===1)));
    const complete=top.rank>=95 && !ranked.some((m,i)=>i&&m.rank>=95);
    const pick=definite && (same.length===1 || (complete && words.length>=2 && !same.some(x=>x.c!==top.c && x.c.plain===top.c.plain)))?top.c:null;
    const options=ranked.map(m=>m.c).filter(c=>c!==pick);
    return {said:input, pick, alts:options, trig, checked:true, rank:top.rank};
  }
  function vNameMatch(text) {
    const raw=VT.tokens(text);
    let start=0;
    while(start<raw.length && (raw[start]==='|' || CTRIG.has(raw[start]) || /^(?:change|switch|to|no|actually|select|customer|naam|ka|ki|hai|name|is|company|shop|mera|ye|yeh|कस्टमर|ग्राहक|नाम|का|की|है|ये|मेरा|दुकान|कंपनी|کسٹمر|نام|کا|ہے|اسم|الزبون|عميل|العميل|please|for)$/.test(raw[start])))start++;
    const words=raw.slice(start,start+10);
    let end=words.findIndex(w=>w==='|'||/^\d/.test(w));
    if(end<0)end=words.length;
    for(;end>0;end--) {
      const rest=raw.slice(start+end);
      const cust=vCheckedName(words.slice(0,end).join(' '),start>0);
      if(!cust)continue;
      if(rest.length && cust.rank<80) continue;
      // without "customer"/"for" in front, an unsure name that is also a product word ("green garden hose") is the product
      if(!start && !cust.pick && words.slice(0,end).some(w=>VOCAB&&(VOCAB.has(String(w).toLowerCase())||VOCAB.has(vFold(String(w).toLowerCase()))))) continue;
      while(rest.length&&/^(?:hai|है|ہے|is|\||and|aur|और|then|phir)$/.test(rest[0]))rest.shift();
      if(rest.length && !cust.pick && !start && !vCategory(rest.join(' ')) && !vWheelQuery(rest.join(' ')) && !/^\d/.test(rest[0]) && !VOCAB.has(rest[0])) continue;
      return {cust,rest:rest.join(' ')};
    }
    return null;
  }

  // Match shop categories before the item scorer. The same spoken category
  // can have a different title and different products in each shop.
  function vCategoryKey(q) {
    return String(q).toLowerCase()
      .replace(/जी\s*आई|जी\s*आइ|جی\s*آئی|جي\s*آي|\b(?:gee|ji|g)[ .-]*(?:eye|ai|i)\b/g,' gi ')
      .replace(/फिटिंग्स?|फिटिंग|فٹنگز|فيتنج/g,' fitting ')
      .replace(/\b(?:can you|please|show me|show|the|open|go to|take me to|catalogue|catalog|category|mujhe|dikhao|dikha do|kholo|khol do|ka|ki|ke|all)\b|मुझे|दिखाओ|खोलो|खोल दो|दिखा दो|का|की|के|افتح|اعرض/g,' ')
      .replace(/[.,?!&()\-\/|]+/g,' ').replace(/\b(?:and|aur)\b/g,' ').replace(/\s+/g,' ').trim()
      .replace(/\b(fitting|wheel|valve|hammer|rope|hose|item|tool|mesh|tester|cable|wire|gland|socket|plug|switch|box|brush|roller|shovel|pipe)s\b/g,'$1')
      .replace(/^gi (?:pipe )?fitting$/,'gi fitting');
  }
  const vCategories=new Map();
  CATS.forEach(c=>{[c.name,catLabel(c)].forEach(n=>{const key=vCategoryKey(n);if(key)vCategories.set(key,c);});});
  function vCategory(text) {
    const key=vCategoryKey(text);
    if(!key || /^(?:caster|castor) wheel$/.test(key))return null;
    return vCategories.get(key)||null;
  }
  function vGroupLine(group,utt) {
    const seg=VT.prep('catalogue item')[0] || {sizes:[],words:[],qty:null,bare:[],codes:[]};
    return {id:++vSeq,utt,seg,heard:catLabel(group),group,miss:true,alts:[],
      choices:group.items.map(o=>({o,rows:isB(o)?o.r.map((r,j)=>j):[]}))};
  }
  function vChoicesHTML(people,attr) {
    return people.map((c,i)=>'<button class="vp-match" '+attr+'="'+(attr==='data-person'?c.index:i)+'"><i>'+(i+1)+'</i><span><b dir="auto">'+esc(c.name)+'</b><small>'+esc([c.region,c.phone].filter(Boolean).join(' · '))+'</small></span>'+I.chev+'</button>').join('');
  }
  function vPreview(value) {
    if(!V.open||!V.inline||V.phase!=='listen'||!value)return;
    const area=$('[data-suggestions]',V.el);
    if(!area)return;
    const group=vCategory(value);
    const cmd=vMotion(value);
    if(group || vWheelQuery(value) || cmd){
      area.innerHTML='';
      if(!cmd)area.innerHTML='<div class="vp-pending">'+esc(group?catLabel(group):t('Castor wheels'))+' · '+(group?group.items.length:vWheelItems().length)+'</div>';
      return;
    }
    const hits=vRank(value,true);
    area.innerHTML=hits.length ? '<div class="vp-choices">'+vChoicesHTML(hits.map(h=>h.c),'data-person')+'</div>':'';
  }
  function vMotion(text) {
    const s=text.toLowerCase().trim().replace(/[.,!?।|]/g,' ').replace(/\b(?:please|karo|kar do|more|a little)\b|करो|कर दो/g,' ').replace(/\s+/g,' ').trim();
    if(/^(?:(?:scroll|move|page|go)(?: a bit)? down|next page|neeche|niche|neeche jao|नीचे|नीचे जाओ|स्क्रॉल डाउन|नीचे स्क्रॉल|انزل|نیچے)$/.test(s))return 'down';
    if(/^(?:(?:scroll|move|page|go) up|previous page|upar|upar jao|ऊपर|ऊपर जाओ|स्क्रॉल अप|ऊपर स्क्रॉल|اصعد|اوپر)$/.test(s))return 'up';
    if(/^(?:(?:go |scroll )?(?:back )?(?:to )?(?:the )?top|back to order|show order|सबसे ऊपर)$/.test(s))return 'top';
    if(/^(?:(?:go |scroll )?(?:to )?(?:the )?bottom|सबसे नीचे)$/.test(s))return 'bottom';
    return '';
  }
  function vMove(direction) {
    const home=V.home;if(!home||!V.inline)return;
    const step=Math.max(180,home.clientHeight*.66);
    const grid=$('.vp-options',V.el);
    const limit=grid?grid.getBoundingClientRect().bottom-home.getBoundingClientRect().top+home.scrollTop-home.clientHeight+105:home.scrollHeight;
    const dest=direction==='top'?0:direction==='bottom'?limit:home.scrollTop+(direction==='down'?step:-step);
    home.scrollTo({top:Math.max(0,Math.min(limit,dest)),behavior:reduce?'auto':'smooth'});
  }
  /* Spoken commands while browsing: "flip tile leveling spacer", "add the 8 dirham one", "second one", "5 of the third one",
     "number 2", "close", "scroll down". Ordinals and prices in English, Hinglish, Hindi, Urdu and Arabic. */
  const VORD = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5, sixth: 6, '6th': 6, seventh: 7, '7th': 7, eighth: 8, '8th': 8, ninth: 9, '9th': 9, tenth: 10, '10th': 10, last: -1,
    pehla: 1, pahla: 1, pehli: 1, pahli: 1, dusra: 2, doosra: 2, dusri: 2, doosri: 2, teesra: 3, tisra: 3, teesri: 3, tisri: 3, chautha: 4, chotha: 4, chauthi: 4, panchva: 5, panchwa: 5, panchvi: 5,
    'पहला': 1, 'पहली': 1, 'दूसरा': 2, 'दूसरी': 2, 'तीसरा': 3, 'तीसरी': 3, 'चौथा': 4, 'चौथी': 4, 'पांचवा': 5, 'पाँचवाँ': 5, 'पांचवी': 5, 'आखिरी': -1,
    'پہلا': 1, 'پہلی': 1, 'دوسرا': 2, 'دوسری': 2, 'تیسرا': 3, 'تیسری': 3, 'چوتھا': 4, 'پانچواں': 5,
    'الاول': 1, 'الأول': 1, 'الاولى': 1, 'الأولى': 1, 'الثاني': 2, 'الثانية': 2, 'الثالث': 3, 'الثالثة': 3, 'الرابع': 4, 'الرابعة': 4, 'الخامس': 5, 'الخامسة': 5, 'الاخير': -1, 'الأخير': -1 };
  const VADDW = /^(?:add|select|choose|pick|take|give|put|want|need|order|de|do|dedo|dena|daalo|dalo|daal|dal|lo|lelo|chahiye|chaiye|डालो|डाल|दो|दे|लो|चाहिए|ڈالو|ڈال|دو|لو|چاہیے|اضف|أضف|ضيف|اختار|اختر|ابغى|ابي|أبي|عطني|اعطني)$/;
  const VOPENW = /^(?:flip|open|show|see|turn|kholo|khol|kholna|dikhao|dikha|palto|palat|palta|ulto|खोलो|खोल|दिखाओ|पलटो|पलट|کھولو|دکھاؤ|پلٹو|افتح|اقلب|وريني|ورني)$/;
  const VCLOSEW = /^(?:close|back|band|bandh|wapas|hatao|बंद|वापस|بند|واپس|اغلق|أغلق|سكر|رجوع)$/;
  const VSKIP = /^(?:the|a|an|this|that|one|ones|wala|wali|wale|vala|vali|waala|waali|walla|ka|ki|ke|of|please|plz|me|mujhe|ye|yeh|wo|woh|to|for|it|bhi|aur|and|and|वाला|वाली|वाले|का|की|के|ये|यह|वो|मुझे|भी|والا|والی|کا|کی|کے|یہ|وہ|ال|هذا|هذه|يا|و)$/;
  const VPCS = /^(?:pieces?|pcs?|nos?|numbers?|units?|qty|quantity|piece|pis|peace|पीस|عدد|حبة|حبه|قطعة|قطعه|نگ|पीसेस)$/;
  const VCUR = /^(?:dirhams?|dhs?|aed|dirham|derham|dirhm|darham|दिरहम|दिरहाम|درہم|درهم|دراهم)$/;
  function vNumOf(w) { const v = VT.val(w); if (!isNaN(v)) return v; const g = VT.prep(w)[0]; return g && !g.words.length && g.bare.length === 1 ? g.bare[0].v : g && !g.words.length && g.qty ? g.qty : NaN; }
  function vParseCmd(text) {
    const T = VT.digits(String(text)).toLowerCase().replace(/[.,?!।؟،]+/g, ' ').replace(/#\s*(\d)/g, 'number $1').split(/\s+/).filter(Boolean);
    const c = { add: false, open: false, close: false, ord: null, price: null, qty: null, words: [] };
    for (let i = 0; i < T.length; i++) {
      const w = T[i], nx = T[i + 1];
      if (VADDW.test(w) && nx && VPCS.test(nx)) { const g = VT.prep(w + ' ' + nx)[0]; if (g && g.qty > 0) { c.qty = g.qty; i++; continue; } }   // "do piece" is two pieces
      if (VADDW.test(w)) { c.add = true; continue; }
      if (VOPENW.test(w)) { c.open = true; continue; }
      if (VCLOSEW.test(w)) { c.close = true; continue; }
      if (VORD[w] != null) { c.ord = VORD[w]; continue; }
      if (/^(?:one|ones)$/.test(w) && (c.ord != null || c.price != null || (i === T.length - 1 && i > 0 && (VORD[T[i - 1]] != null || /^(?:this|that|the)$/.test(T[i - 1]))))) continue;
      if (/^(?:number|no|option|item|product|num|nambar|नंबर|نمبر|رقم)$/.test(w) && nx && !isNaN(vNumOf(nx))) { c.ord = vNumOf(nx); i++; continue; }
      if (VCUR.test(w) && nx && !isNaN(vNumOf(nx)) && c.price == null) { c.price = vNumOf(nx); i++; continue; }
      const n = vNumOf(w);
      if (!isNaN(n)) {
        if (nx && VCUR.test(nx)) { c.price = n; i++; continue; }
        if (nx && /^(?:number|nambar|नंबर|نمبر)$/.test(nx)) { c.ord = n; i++; continue; }   // "2 number wala"
        if (nx && VPCS.test(nx)) { c.qty = n; i++; continue; }
        if (c.qty == null) { c.qty = n; continue; }
        c.words.push(w); continue;
      }
      if (VPCS.test(w) || VSKIP.test(w)) continue;
      c.words.push(w);
    }
    return c;
  }
  const vChoiceLine = () => V.lines.find(l => l.id === V.focusLine && l.miss && l.choices && l.choices.length) || V.lines.slice().reverse().find(l => l.miss && l.choices && l.choices.length);
  const vRowsOf = p => isB(p.o) ? (p.rows.length ? p.rows : p.o.r.map((r, j) => j)) : [-1];
  // which option a few spoken words point at: every word in its name (or the best clear overlap)
  function vPickByName(l, words) {
    const ws = words.map(w => VT.forms(w).map(f => vFold(String(f).toLowerCase()))).filter(f => f.length);
    if (!ws.length) return -1;
    let best = -1, bs = 0, tie = false;
    l.choices.forEach((p, k) => {
      const name = vNormal([pName(p.o), p.o.n, p.o.sec || ''].join(' ')).replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(Boolean);
      const hit = ws.filter(fs => fs.some(f => name.some(n => n === f || (f.length >= 4 && (n.startsWith(f) || f.startsWith(n) && n.length >= 4)) || (f.length >= 5 && near(f, n) <= 1)))).length / ws.length;
      if (hit > bs + 0.001) { bs = hit; best = k; tie = false; } else if (Math.abs(hit - bs) < 0.001 && hit > 0) tie = true;
    });
    return bs >= 0.6 && !tie ? best : -1;
  }
  function vCmdDone(text) { V.phase = 'review'; V.last = text; V.live = ''; const area = $('[data-suggestions]', V.el); if (area) area.innerHTML = ''; vPaintStatus(); vResume(); return true; }
  function vCommand(text) {
    const dir = vMotion(text);
    const s = text.toLowerCase().trim().replace(/[.,?!।]+$/, '').trim();
    if (dir) { vMove(dir); return vCmdDone(text); }
    if (/^(?:stop listening|pause listening|mic off|turn off (?:the )?mic|band karo|mic band karo|माइक बंद करो|बंद करो)$/.test(s)) { V.continue = false; vPause(); return true; }
    const c = vParseCmd(text), l = vChoiceLine();
    // choosing a customer from the list shown ("customer 2", "the second one" while only the customer is open)
    if (V.cust && !V.cust.pick && (V.cust.alts || []).length && c.ord && !c.price && (/\b(?:customer|party|client)\b|ग्राहक|کسٹمر|عميل/.test(s) || !l) && !c.words.filter(w => !/^(?:customer|party|client)$/.test(w)).length) {
      const k = c.ord === -1 ? V.cust.alts.length - 1 : c.ord - 1, a = V.cust.alts[k];
      if (a) { V.cust.pick = a; V.cust.alts = []; V.cust.said = a.name; buzz(); vDraw(); }
      return vCmdDone(text);
    }
    if (!l) return false;
    const open = l.open != null ? l.choices[l.open] : null;
    if (c.close && !c.words.length && !c.add && c.ord == null && c.price == null) { if (open) { l.open = null; vDraw(); } else return false; return vCmdDone(text); }
    // "flip tile leveling spacer": open that product in the list shown (if it is not here, the normal search runs)
    if (c.open && c.words.length) {
      const k = vPickByName(l, c.words);
      if (k < 0) return false;
      if (l.open !== k) vOpenChoice(l, k);
      return vCmdDone(text);
    }
    const target = c.price != null || c.ord != null || ((c.add || c.qty != null) && !c.words.length && open);
    if (!target || c.words.length > 1) return false;
    if (c.words.length === 1 && !/^(?:size|aed|rate|price|wala|this)$/.test(c.words[0])) return false;
    const pick = (k, j, why) => { const p = l.choices[k]; if (!p) return false; vAddFrom(l, k, j, c.qty); vDraw(); return true; };
    if (open) {
      const rows = vRowsOf(open), k = l.open;
      if (c.price != null) {
        const hit = rows.filter(j => j > -1 && open.o.r[j][2] != null && Math.abs(open.o.r[j][2] - c.price) < 0.005);
        if (hit.length === 1) { pick(k, hit[0]); return vCmdDone(text); }
        vFlash(hit.length ? t('{n} sizes cost {a}. Say which one.', { n: hit.length, a: money(c.price) }) : t('No size costs {a} here', { a: money(c.price) }));
        return vCmdDone(text);
      }
      if (c.ord != null && rows.length > 1) { const j = rows[c.ord === -1 ? rows.length - 1 : c.ord - 1]; if (j != null) pick(k, j); else vFlash(t('There are only {n}', { n: rows.length })); return vCmdDone(text); }
      if (c.ord == null && rows.length === 1) { pick(k, rows[0]); return vCmdDone(text); }
      if (c.ord == null) { vFlash(t('Say which size: first, second… or the price')); return vCmdDone(text); }
    }
    // nothing open: a price finds the one size with that price; a number opens that product (or adds it when it has one size)
    if (c.price != null) {
      const hits = [];
      l.choices.forEach((p, k) => vRowsOf(p).forEach(j => { if (j > -1 && p.o.r[j][2] != null && Math.abs(p.o.r[j][2] - c.price) < 0.005) hits.push([k, j]); }));
      if (hits.length === 1) pick(hits[0][0], hits[0][1]);
      else if (hits.length && hits.every(h => h[0] === hits[0][0])) vOpenChoice(l, hits[0][0]);
      else vFlash(hits.length ? t('{n} products cost {a}. Say which one.', { n: hits.length, a: money(c.price) }) : t('Nothing here costs {a}', { a: money(c.price) }));
      return vCmdDone(text);
    }
    if (c.ord != null) {
      const k = c.ord === -1 ? l.choices.length - 1 : c.ord - 1, p = l.choices[k];
      if (!p) { vFlash(t('There are only {n}', { n: l.choices.length })); return vCmdDone(text); }
      const rows = vRowsOf(p);
      if (rows.length === 1 && !c.open) pick(k, rows[0]); else vOpenChoice(l, k);   // one size: "the second one" adds it
      return vCmdDone(text);
    }
    return false;
  }
  function vNormal(text) {
    return String(text).toLowerCase()
      .replace(/(?:कास्टर|कैस्टर|कासटोर|کاسٹر|كاستر|کاسٹرز|كاستور|\b(?:casters?|castors?|custer|kaster|kastor|castar|castr|castorwheel|casterwheel)\b)/gi,' castor ')
      .replace(/(?:व्हील्स|व्हील|वील|وہیل|ويل|عجلات|عجلة|\b(?:wheels?|weels?|wills?|vheel|wheelz)\b)/gi,' wheel ')
      .replace(/(?:लाल|रेड|ریڈ|لال|أحمر|احمر|حمراء|\b(?:laal|lal|red|read)\b)/gi,' red ')
      .replace(/(?:नीला|ब्लू|نیلا|أزرق|ازرق|\bneela\b)/gi,' blue ')
      .replace(/(?:काला|ब्लैक|کالا|أسود|اسود|\bkala\b)/gi,' black ')
      .replace(/(?:सफेद|वाइट|सफ़ेद|سفید|أبيض|ابيض|\bsafed\b)/gi,' white ')
      .replace(/(?:फिक्स्ड|फिक्स|فکس|ثابت|\bfix(?:ed)?\b)/gi,' fixed ')
      .replace(/(?:ग्रे|گریے|رمادي|\bgray\b)/gi,' grey ')
      .replace(/(?:\b(?:without|no|bina)\s+(?:brakes?|breaks?)\b|बिना\s*ब्रेक|ब्रेक\s*के\s*बिना|بدون فرامل)/gi,' nobrake ')
      .replace(/(?:ब्रेक|بریک|فرامل|\bbrakes?\b)/gi,' brake ')
      .replace(/(?:स्विवेल|स्विवल|متحرك)/gi,' swivel ')
      .replace(/(?:\b(?:dikhao|dikhana|show me|catalogue|catalog|colour|color|wali|wala|waala|waali|chahiye|mujhe)\b|दिखाओ|मुझे|वाला|वाली|चाहिए|कलर|कैटलॉग)/g,' ')
      .replace(/\s+/g,' ').trim();
  }
  const vIsWheel = o => /\bcastor\b/.test(vNormal([o.c.id,o.c.name,o.sec,o.n].join(' '))) || /\b(?:caster|castor)wheel/i.test(o.c.id);
  let wheelCache=null;
  function vWheelItems(){return wheelCache || (wheelCache=P.filter(vIsWheel));}
  const vWheelQuery = text => /\bcastor\b/.test(vNormal(text));
  const vFilterWords = /^(?:red|blue|black|white|orange|green|yellow|grey|fixed|swivel|brake|nobrake|rubber|nylon|pp|pu|tpr|pvc|heavy|duty|light|medium|plate|pin|steel|single|double|rigid|with|without|and|size|only|inch|mm|ka|ki|ke|के|की|का)$/;
  function vWheelOptions(seg) {
    const words = seg.words.map(w=>w.w).filter(w=>vFilterWords.test(w)&&!/^(?:with|without|and|size|only|ka|ki|ke|के|की|का)$/.test(w));
    const result = [];
    vWheelItems().forEach(o=>{
      const base = vNormal(o.n+' '+(o.sec||'')+' '+o.c.name).replace(/\bbrk\b/g,'brake');
      const fits = row => {
        const s = base+' '+vNormal(row||'');
        return words.every(w=>w==='nobrake' ? !/\bbrake\b/.test(s) : new RegExp('(?:^|[^a-z])'+w+'(?:$|[^a-z])').test(s));
      };
      if (!isB(o)) { if(fits('')) result.push({o,rows:[]}); return; }
      const rows=[];
      o.r.forEach((r,j)=>{
        if(!fits(r[1])) return;
        const parts=sizeParts(r[1]).concat(sizeParts(o.n));
        if(seg.sizes.some(z=>!z.dim && !parts.some(p=>sameSize(z,p)))) return;
        rows.push(j);
      });
      if(rows.length) result.push({o,rows});
    });
    return result;
  }
  function vWheelLine(seg,utt) {
    const picks=vWheelOptions(seg);
    const ln={id:++vSeq,utt,heard:seg.text,seg,miss:true,choices:picks,wheel:true,alts:[]};
    return ln;
  }
  function vChoose(l, o, j) {
    const next={id:l.id,utt:l.utt,seg:l.seg,heard:l.heard,alts:[],sure:true,wheel:l.wheel,choices:l.choices};
    vSetProduct(next,o);
    if(j!=null && j>=0) next.row=j;
    if(l.qtySet) {next.qty=l.qty;next.qtySet=true;}
    V.lines[V.lines.indexOf(l)]=next;
    return next;
  }

  window.FTVoiceSearch = (q, normal) => {
    const text=vNormal(q);
    if(vWheelQuery(text)) {
      const seg=VT.prep(text)[0];
      if(seg) return vWheelOptions(seg).map(x=>x.o);
    }
    if(normal.length) return normal;
    const seg=VT.prep(text)[0];
    if(!seg || !seg.words.length) return normal;
    return vMatch(seg).filter(c=>c.cover===1 && c.nameHits>0 && c.s>=2).map(c=>c.o);
  };
  // the words said for a customer -> the customers they fit, best first. strict: every word said must be in the name
  function cfit(f, k, sk) {
    if (/^al.{3}/.test(f) && /^al.{3}/.test(k)) { f = f.slice(2); k = k.slice(2); sk = VT.skel(k); }   // "almidan" vs "almadina": compare the names, not the "al"
    const r = wfit(f, k, VT.skel(f), sk);
    if (r === 2 && f.length >= 4 && w2(f) && VT.skel(f) !== sk) return 1;   // "midan" is not "midas"
    if (r === 1.6 && Math.abs(f.length - k.length) > 3) return 1;           // "meydan" is not "hamadaniah"
    return r;
  }
  const w2 = f => !/^\d/.test(f);
  function vCustMatch(words, strict, minFit) {
    minFit = minFit || 1.6;
    const W = words.map(w => VT.forms(w).map(f => vFold(String(f).toLowerCase()))).filter(fs => !fs.some(f => CGEN.has(f)));
    if (!W.length) return [];
    const out = [];
    vCustomers().forEach(c => {
      let hit = 0, rare = 0, strong = 0;
      for (const fs of W) {
        const fs2 = fs.concat(fs.filter(f => /^al.{3,}/.test(f)).map(f => f.slice(2)));   // Arabic "الواحة" -> "alwaha" -> "waha"
        let ok = false;
        c.key.forEach((k, i) => { const bf = Math.max.apply(null, fs2.map(f => cfit(f, k, c.sk[i]))); if (bf >= 2) strong++; if (bf >= minFit) { ok = true; if (k.length >= 4 && !VOCAB.has(k)) rare++; } });
        if (ok) hit++; else if (strict) return;
      }
      if (!hit) return;
      const cover = c.key.filter((k, i) => W.some(fs => fs.some(f => cfit(f, k, c.sk[i]) >= 1.6 || cfit(f.replace(/^al(?=.{2})/, ''), k, c.sk[i]) >= 2))).length / c.key.length;
      out.push({ c, s: hit * 2 + cover * 2 + rare + strong * 0.5, cover, rare, hit, strong });
    });
    out.sort((a, b) => b.s - a.s || a.c.name.length - b.c.name.length);
    return out;
  }
  // a customer at the start ("Al Waha, two pipe wrench...") or after "customer" / "for" / "ग्राहक" / "عميل"
  const CTRIG = new Set(['customer', 'party', 'client', 'for', 'ग्राहक', 'कस्टमर', 'पार्टी', 'گاہک', 'کسٹمر', 'پارٹی', 'زبون', 'عميل', 'العميل', 'للعميل', 'شركه', 'الشركه', 'لشركه', 'حساب', 'باسم'].map(w => vFold(w)));
  const TRW = new Set('pipe pipes wrench spanner cutter hammer valve elbow tee socket union nipple bush flange rope tape drill bit screw nail bolt nut brush paint cable wire switch light'.split(' '));
  function vFindCustomer(text) {
    vIndex();
    const matched=vNameMatch(text); if(matched) return matched;
    const T = VT.tokens(text);
    const isWord = w => w !== '|' && !/^[\d½¼¾⅜⅛.\/×]+$/.test(w);
    const tryAt = (from, trig) => {
      let best = null;
      for (let k = Math.min(6, T.length - from); k >= 1; k--) {
        const ws = T.slice(from, from + k);
        if (!ws.every(isWord)) continue;
        const prodW = w => VT.forms(w).some(f => VOCAB.has(vFold(String(f).toLowerCase())) || TRW.has(String(f).toLowerCase()));
        if (trig === true ? (VT.isFill(ws[0]) || ws.every(prodW)) : (ws.some(VT.isFill) || ws.some(w => CTRIG.has(w)) || (trig ? ws.some(prodW) : ws.every(prodW)))) continue;
        // with no "customer" before it, the name must be followed by a pause, a number or the end ("Kinstone, two pipe wrench"), not by more product words ("standard pipe wrench")
        if (!trig) { const nx = T[from + k]; if (nx !== undefined && nx !== '|' && isWord(nx) && !VT.isFill(nx)) continue; }
        const m = vCustMatch(ws, true, trig === true ? 1.6 : 2);
        if (!m.length) continue;
        const top = m[0];
        // without "customer" / "for", only take it when the name has a word no product has ("meydan", not "pipe")
        if (!trig && (!top.rare || (top.cover < 0.5 && top.hit < 2))) continue;
        if (top.cover < 0.34) continue;
        if (trig === 'weak' && (!top.rare || top.cover < 0.5 || top.hit < ws.length)) continue;
        best = { trig: !!trig, from, to: from + k, list: m.filter(x => x.s >= top.s - 0.01).slice(0, 4), alts: m.slice(0, 5).map(x => x.c), said: ws.join(' ') };
        break;
      }
      return best;
    };
    let hit = null;
    for (let i = 0; i < T.length && !hit; i++) if (CTRIG.has(T[i]) && i + 1 < T.length) { hit = tryAt(i + 1, T[i] === 'for' ? 'weak' : true); if (hit) hit.from = i; }
    if (!hit) { let i = 0; while (i < T.length && (T[i] === '|' || !isWord(T[i]))) i++; for (let k = 0; k < 3 && !hit && i + k < T.length; k++) if (isWord(T[i + k])) hit = tryAt(i + k, false); }
    if (!hit) {
      // "customer Ahmed Trading" that is not on the list: keep what was said
      for (let i = 0; i < T.length; i++) if (CTRIG.has(T[i]) && T[i] !== 'for' && T[i + 1] && isWord(T[i + 1])) {
        const stop = w => !isWord(w) || w === '|' || VT.isFill(w) || VT.forms(w).some(f => VOCAB.has(vFold(String(f).toLowerCase())) || TRW.has(String(f).toLowerCase()));
        let j = i + 1; while (j < T.length && j < i + 5 && !stop(T[j])) j++;
        if (j === i + 1) continue;
        const said = T.slice(i + 1, j).join(' ');
        return { rest: T.slice(0, i).concat(T.slice(j)).join(' '), cust: { trig: true, pick: null, alts: [], said } };
      }
      return { rest: text, cust: null };
    }
    const rest = T.slice(0, hit.from).concat(T.slice(hit.to)).join(' ');
    const sure = hit.list.length === 1 && hit.list[0].strong > 0;
    return { rest, cust: { trig: hit.trig, pick: sure ? hit.list[0].c : null, alts: sure ? hit.alts.slice(1, 4) : hit.list.length > 1 ? hit.list.map(x => x.c) : hit.alts.slice(0, 4), said: hit.said } };
  }

  /* ---- a whole sentence -> customer + lines; of the phone's few guesses, the one that makes the most sense wins ---- */
  function vInterpret(text, utt) {
    const group=vCategory(text);
    if(group)return {text,lines:[vGroupLine(group,utt)],cust:null,score:7};
    if(vMotion(text))return {text,lines:[],cust:null,score:0};
    const fc = vFindCustomer(text);
    const afterName=fc.cust && vCategory(fc.rest);
    if(afterName)return {text,lines:[vGroupLine(afterName,utt)],cust:fc.cust,score:12};
    const segs = [];
    VT.prep(vNormal(fc.rest)).forEach(sg=>{
      const last=segs[segs.length-1];
      if(last && vWheelQuery(last.text) && sg.words.every(w=>vFilterWords.test(w.w)) && (sg.words.length||sg.sizes.length||sg.qty!=null)) {
        last.words=last.words.concat(sg.words);last.sizes=last.sizes.concat(sg.sizes);last.text+=' '+sg.text;
        if(sg.qty!=null)last.qty=sg.qty;
      } else segs.push(sg);
    });
    const lines = segs.map(sg => {
      if (vWheelQuery(sg.text) && vWheelItems().length) {
        const ln=vWheelLine(sg,utt);
        if(ln.choices.length===1 && ln.choices[0].rows.length===1 && sg.sizes.length) {
          const selected=ln.choices[0];vSetProduct(ln,selected.o);ln.row=selected.rows[0];ln.sure=true;ln.miss=false;
        }
        return ln;
      }
      const cands=vMatch(sg),line=vLine(sg,cands,utt);
      const exactGroup = CATS.find(c=>norm(c.name).replace(/s$/,'')===norm(sg.words.map(w=>w.w).join(' ')).replace(/s$/,''));
      const options=exactGroup ? exactGroup.items : cands.filter(c=>c.cover>=0.9 && c.nameHits>0 && c.s>1).map(c=>c.o);
      // ask "which one?" only when it is really unclear: a size that was said and found settles it
      const settled = !line.miss && sg.sizes.length && (isB(line.o) ? line.row > -1 : line.pick && line.pick.s && line.pick.s !== '?');
      // the whole name of one product was said ("torx allen key"): that one, no question
      const whole = !exactGroup && cands.length && cands[0].pcover >= 1 && cands[0].cover >= 0.9 && cands.filter(c => c.pcover >= 1 && c.cover >= 0.9).length === 1;
      if(ROWS && !whole && !cands.some(c=>c.codeHit) && options.length>1 && !settled && (exactGroup || !line.sure || (sg.words.length===1 && !sg.sizes.length))) {
        // the number said first ("2 metal enclosure box") is how many, unless it was a size
        const q0=line.miss?null:line.qty, lead=sg.bare.find(b=>b.lead&&Number.isInteger(b.v)&&b.v>0&&b.v<=99999);
        const q=sg.qty>0?sg.qty:lead&&(q0==null||q0===lead.v)?lead.v:0;
        line.miss=true;line.choices=options.map(o=>{
          if(!isB(o)) return {o,rows:[]};
          const fit=sg.sizes.length?o.r.map((r,j)=>j).filter(j=>sg.sizes.every(z=>sizeParts(o.r[j][1]||'').concat(sizeParts(o.n)).some(p=>sameSize(p,z)))):[];
          return {o,rows:fit.length?fit:o.r.map((r,j)=>j)};
        });
        if(q>0){line.qty=q;line.qtySet=true;}
      }
      return line;
    });
    const found = lines.filter(l => !l.miss);
    const score = found.length * 3 + lines.filter(l=>l.choices&&l.choices.length).length*4 - lines.filter(l => l.miss&&!l.choices).length * 2 + found.filter(l => l.sure).length + (fc.cust ? (fc.cust.pick?6:2) : 0) + found.reduce((s, l) => s + (l.row === -1 ? -0.5 : 0), 0);
    return { text, cust: fc.cust, lines, score };
  }
  function vBest(texts, utt) {
    // Never let more guessed products outvote a clearly recognised name.
    const results=Array.from(new Set(texts)).slice(0,5).map((tx,i)=>{
      const r=vInterpret(tx,utt);r.score-=i*.6;return r;
    });
    const first=results[0];
    const named=results.filter(r=>r.cust && r.cust.checked && r.cust.rank>=80);
    const exact=named.filter(r=>r.cust.pick);
    if(named.length && (first.cust || !first.lines.length || first.lines.every(l=>l.miss&&!l.choices))) {
      const best=exact[0]||named[0], names=[];
      named.forEach(r=>[r.cust.pick].concat(r.cust.alts).forEach(c=>{if(c && names.indexOf(c)<0)names.push(c);}));
      const conflict=exact.some(r=>r.cust.pick!==best.cust.pick);
      const blocked=first.cust && first.cust.checked && !first.cust.pick && first.cust.alts.length>1;
      if(conflict||blocked)best.cust.pick=null;
      best.cust.alts=names.filter(c=>c!==best.cust.pick);
      if(first!==best && first.cust && first.lines.length && !best.lines.length)best.lines=first.lines;
      return best;
    }
    if(first.lines.some(l=>l.group || l.wheel && l.choices.length))return first;
    return results.sort((a,b)=>b.score-a.score)[0];
  }
  window.FT_VOICE_CUST = ws => { vIndex(); return vCustMatch(ws, true, 1.6).slice(0, 4).map(x => [x.c.name, x.s, x.cover, x.rare, x.c.key.join(' ')]); };
  window.FT_VOICE_DBG = (text) => VT.prep(vFindCustomer(text).rest).map(sg => ({ seg: sg.text, sizes: sg.sizes, bare: sg.bare, qty: sg.qty, top: vMatch(sg).slice(0, 5).map(c => [c.o.n, +c.s.toFixed(2), c.hits, c.nameHits, +c.cover.toFixed(2), c.codeHit, isB(c.o) ? rowFit(c.o, vIndex().get(c.o.id), sg, vResolve(sg, c.o, vIndex().get(c.o.id)).sizes).sc.join(',') : vIndex().get(c.o.id).opts.map(x => JSON.stringify(x.parts)).join(' ')]) }));
  window.FT_VOICE_TEST = (text) => { const r = vInterpret(text, 0); return { cust: r.cust && (r.cust.pick ? r.cust.pick.name : r.cust.said + (r.cust.alts.length ? ' ?' + r.cust.alts.map(c => c.name).join('|') : '')), lines: r.lines.map(l => l.miss ? { miss: l.heard, options:(l.choices||[]).map(p=>p.o.n) } : { name: l.o.n, size: isB(l.o) ? (l.row > -1 ? l.o.r[l.row][1] : null) : l.pick.s, code: isB(l.o) && l.row > -1 ? l.o.r[l.row][0] : null, qty: l.qty, sure: l.sure, alts: l.alts.map(o => o.n) }) }; };

  /* ---- the listening: the phone (FTNative.voiceStart), Chrome's own (for the browser preview), or typing ---- */
  const V = { lines: [], cust: null, utts: [], phase: 'idle', mode: '', live: '', level: 0, el: null, timer: null, web: null, editing: null };
  const hasNativeVoice = () => !!(N && N.voiceStart);
  const WebSR = window.SpeechRecognition || window.webkitSpeechRecognition;
  window.FT_VOICE_EV = (type, data) => { if (WHL) { WHL.ev(type, data); return; } try { vEvent(type, data); } catch (e) { /* the sheet may be closed */ } };
  function vListen() {
    clearTimeout(V.timer);clearTimeout(V.next);clearTimeout(V.silence);
    V.heard=false;V.partialText='';
    clearTimeout(V.previewTimer);
    V.phase = 'listen'; V.live = ''; V.err = ''; V.mode = '';
    V.lstart=Date.now();if(V.inline && V.el && V.el.firstChild)vPaintStatus();else vDraw();
    V.silence=setTimeout(()=>{if(V.phase==='listen'){vCancel();vEvent('error',6);}},30000);
    if (hasNativeVoice()) { N.voiceStart(vLang, t(V.forSearch?'Search products':'Say the customer and the products')); V.timer = setTimeout(() => { if (V.phase === 'listen' && !V.mode) vEvent('error', -2); }, 9000); return; }
    if (WebSR) {
      try {
        const r = V.web = new WebSR(); r.lang = vLang; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false;
        r.onstart = () => { if (V.web === r) vEvent('start', 'live'); };
        r.onresult = e => { if (V.web !== r) return; const res = e.results[e.results.length - 1], all = []; for (let i = 0; i < res.length; i++) all.push(res[i].transcript); const txt = [...e.results].map(x => x[0].transcript).join(' '); if (res.isFinal) vEvent('final', [txt].concat(all.slice(1))); else vEvent('partial', [txt]); };
        r.onerror = e => { if (V.web !== r || e.error === 'aborted') return; vEvent('error', e.error === 'not-allowed' ? -3 : e.error === 'network' ? 2 : e.error === 'no-speech' ? 6 : 7); };
        r.onend = () => { if (V.web === r && V.phase === 'listen') vEvent('error', 7); };
        r.start(); V.timer = setTimeout(() => { if (V.phase === 'listen' && !V.mode) { vCancel(); vEvent('error', -2); } }, 9000); return;
      } catch (e) { /* fall through to typing */ }
    }
    if(V.forSearch){const input=V.forSearch; vBackStep();input.focus();return;}vType();
  }
  function vStop() { if (hasNativeVoice() && N.voiceStop) N.voiceStop(); else if (V.web) try { V.web.stop(); } catch (e) {} }
  function vCancel() { clearTimeout(V.previewTimer);clearTimeout(V.timer);clearTimeout(V.silence);clearTimeout(V.next); if (hasNativeVoice() && N.voiceCancel) N.voiceCancel(); else if (V.web) try { V.web.abort(); } catch (e) {} V.web = null; }
  function vEvent(type, data) {
    // Late provider callbacks belong to the preceding utterance. Cancelling
    // here would also cancel the timer that opens the next listening window.
    if (!V.el || !V.open || (!V.inline && !$('#sheetBody').contains(V.el)) || V.phase !== 'listen') return;
    if (type === 'start') { V.wait='';V.noStart=0; clearTimeout(V.silence);V.silence=setTimeout(()=>{if(V.phase==='listen'){vCancel();vEvent('error',6);}},30000);V.mode = data; clearTimeout(V.timer); if(V.inline)vPaintStatus();else vDraw(); return; }
    if (type === 'perm') { clearTimeout(V.silence);V.mode = 'perm'; clearTimeout(V.timer); if(V.inline)vPaintStatus();else vDraw(); return; }
    if (type === 'ready' || type === 'speech') { V.heard = V.heard || type === 'speech'; if(!V.inline)vDraw(); return; }
    if (type === 'level') { const lv = Math.max(0, Math.min(1, (+data + 2) / 12)); if (V.inline) { vbar.style.setProperty('--lv', lv.toFixed(2)); return; } const ring = $('.vorb__ring', V.el); if (ring) ring.style.transform = 'scale(' + (1 + lv * 0.5).toFixed(3) + ')'; return; }
    if (type === 'hush') { if (V.inline) { vbar.style.setProperty('--lv', '0'); return; } const s = $('.vo__state', V.el); if (s) s.textContent = t('Got it, one moment…'); return; }
    if (type === 'partial') { V.live = (data && data[0]) || V.live;
      if(V.inline && V.live && V.partialText!==V.live){
        V.partialText=V.live;
        clearTimeout(V.previewTimer);
        V.previewTimer=setTimeout(()=>{if(V.inline && V.phase==='listen')vPreview(V.live);},60);
      } if (V.inline) { vPaintStatus(); return; } const lt = $('.vo__live', V.el); if (lt) { lt.textContent = V.live; lt.classList.toggle('is-on', !!V.live); } return; }
    if (type === 'final') { clearTimeout(V.timer);clearTimeout(V.silence); V.web = null; const texts = (data || []).filter(Boolean); if (!texts.length) { vEvent('error', 7); return; }
      if (V.forSearch) { const inp = V.forSearch; V.forSearch = null; V.phase = V.lines.length || V.cust ? 'review' : 'idle'; closeSheet(); if (inp.isConnected) { inp.value = texts[0]; inp.dispatchEvent(new Event('input')); } return; }
      clearTimeout(V.previewTimer);
      // Recover a complete name dropped by the final transcript, without
      // treating a half-spoken fragment as a confirmed account.
      if(V.inline && V.live && !texts.includes(V.live) && !vMotion(texts[0])) {
        const prev=vRank(V.live,false);
        if(prev.length && prev[0].rank>=95 && !vCategory(texts[0]) && !vWheelQuery(texts[0])) texts.push(V.live);
      }
      V.retries=0;vHeard(texts); return; }
    if (type === 'error') {
      clearTimeout(V.silence);clearTimeout(V.next);clearTimeout(V.previewTimer);
      const code=+data;
      // the mic stays on until it is tapped off: silence, a cut-off, a busy recogniser or a lost connection just listens again
      if(V.inline&&V.continue&&V.mode!=='dialog'&&!document.hidden&&code!==-1&&code!==-3&&code!==9) {
        // a quiet room ends a listen after some seconds (fine, listen again); a mic that fails at once backs off and stops after a while
        const fast=Date.now()-(V.lstart||0)<1500;
        V.retries=fast?(V.retries||0)+1:0;
        const net=code===1||code===2||code===4;
        if((code===-2&&(V.noStart=(V.noStart||0)+1)>4)||V.retries>14){V.continue=false;V.retries=0;}
        else {
          V.phase='review';V.live='';V.web=null;
          V.wait=net?t('No internet. Trying again…'):code===3||code===8||code===-2||V.retries>2?t('Getting ready…'):'';
          const back=V.retries>1?Math.min(5000,250*Math.pow(2,V.retries-1)):0;
          vPaintStatus();vResume(Math.max(back,net?2500:code===3||code===8?900:code===-2?700:250));return;
        }
      }
      V.wait='';
      V.continue=false;
      if(V.inline && (code===0||code===6||code===7) && (V.lines.length||V.cust)){V.phase='review';V.live='';V.web=null;vDraw();return;}
      clearTimeout(V.timer); V.web = null;
      const c = +data;
      if (c === 0 && V.forSearch) { vBackStep(); return; }
      if (c === 0) { V.phase = V.lines.length || V.cust ? 'review' : 'idle'; vDraw(); return; }   // closed the phone's window
      V.err = c === 6 || c === 7 ? t("Didn't catch that. Tap the mic and speak again, a little closer.") :
        c === 1 || c === 2 || c === 4 ? t('Voice typing needs the internet. Check the connection and try again.') :
        c === 3 ? t('The microphone is busy. Close any call or recording and try again.') :
        c === -1 ? t("This phone has no voice typing. Turn on Google voice typing, or type the order instead.") :
        c === -2 ? t("Voice typing didn't start. Try again, or type the order instead.") :
        c === -3 ? t('Allow the microphone to order by voice.') : t("Voice typing stopped. Tap the mic and try again.");
      V.phase = 'error'; vDraw(); return;
    }
  }
  function vHeard(texts, replaceUtt) {
    if (V.inline && replaceUtt == null) { vdHeard(texts); return; }
    const utt = replaceUtt != null ? replaceUtt : V.utts.length;
    V.live='';
    if(V.inline && V.mode==='dialog') V.continue=false;
    if(replaceUtt==null && V.inline && vCommand(texts[0]))return;
    const trailing=V.inline && texts[0].match(/^(.+?)(?:[,; ]+)(?:(?:and|then|aur) +)?(scroll (?:up|down)|next page|previous page)[.?!]*$/i);
    if(trailing)texts=[trailing[1]];
    if(replaceUtt==null && V.inline && vRefine(texts[0])) {
      V.last=texts[0];V.phase='review';vDraw();vResume();return;
    }
    // A brief pause after a shared first name often splits one company into two results.
    if(replaceUtt==null && V.cust && !V.cust.pick && V.cust.alts.length) {
      texts=texts.map(tx=>{
        const combined=V.cust.said+' '+tx, ranked=vRank(combined,false);
        return ranked.length && ranked[0].rank>=95 && V.cust.alts.includes(ranked[0].c)?combined:tx;
      });
    }
    // "flip / open / show X": find X and open it big, ready to add sizes from
    let flip=false;
    if(replaceUtt==null && V.inline){const T0=VT.digits(texts[0]).toLowerCase().split(/\s+/);if(T0.length>1&&VOPENW.test(T0[0])){flip=true;texts=texts.map(tx=>{const w=tx.trim().split(/\s+/);while(w.length>1&&(VOPENW.test(w[0].toLowerCase())||/^(?:the|me|mujhe)$/i.test(w[0])))w.shift();return w.join(' ');});}}
    const r = vBest(texts, utt);
    if(flip){
      // every product that fits the words, the best first; one opens straight away
      const sg=VT.prep(vNormal(texts[0]))[0];
      const cs=sg&&sg.words.length?vMatch(sg).filter(c=>c.cover>=0.9&&c.nameHits>0&&c.s>=2):[];
      const top=cs.length?cs[0].s:0, keep=cs.filter(c=>c.s>=top-0.8).slice(0,8);
      if(keep.length){r.lines=[{id:++vSeq,utt,seg:sg,heard:texts[0],miss:true,alts:[],flip:true,open:keep.length===1?0:null,choices:keep.map(c=>({o:c.o,rows:isB(c.o)?c.o.r.map((x,j)=>j):[]}))}];}
      else r.lines=r.lines.map(l=>l.miss?l:{id:l.id,utt:l.utt,seg:l.seg,heard:l.heard,miss:true,alts:[],flip:true,open:0,choices:[{o:l.o,rows:isB(l.o)?l.o.r.map((x,j)=>j):[]}]});
    }
    const pending=V.lines.find(l=>l.id===V.focusLine && l.miss && l.choices && (vBrowse(l)||flip));
    if(pending && replaceUtt==null && r.lines.length===1) {
      const next=r.lines[0];
      if(next.group || next.wheel || next.flip) {
        V.lines.splice(V.lines.indexOf(pending),1);
        if(!V.lines.some(l=>l.utt===pending.utt) && !(V.cust && V.cust.utt===pending.utt))V.utts[pending.utt]='';
      }
    }
    V.last=r.text;
    // nothing usable heard: say nothing, keep listening
    r.lines=r.lines.filter(l=>!l.miss||(l.choices&&l.choices.length));
    if(!r.lines.length && !r.cust){V.phase='review';V.live='';vPaintStatus();vResume();return;}
    if(replaceUtt!=null && V.cust && V.cust.utt===utt)V.cust=null;
    if(r.cust) r.cust.utt=utt;
    if(r.lines.length) V.focusLine=r.lines[r.lines.length-1].id;
    if (replaceUtt != null) { V.lines = V.lines.filter(l => l.utt !== utt); V.utts[utt] = r.text; }
    else V.utts.push(r.text);
    if(r.cust && (!V.cust || !V.cust.pick || r.cust.trig || r.cust.checked && !r.lines.length)){
      if(V.cust && V.cust.utt!=null && V.cust.utt!==utt && !V.lines.some(l=>l.utt===V.cust.utt))V.utts[V.cust.utt]='';
      V.cust=r.cust;
      if(V.home && !r.lines.length)V.home.scrollTop=0;
    }   // a name heard by chance later does not replace the customer already chosen
    const pos = replaceUtt != null ? V.lines.findIndex(l => l.utt > utt) : -1;
    if (pos > -1) V.lines.splice(pos, 0, ...r.lines); else V.lines.push(...r.lines);
    V.phase = 'review'; V.fresh = new Set(r.lines.map(l => l.id));
    buzz(); vDraw();
    if(V.inline && r.lines.length){
      const active=$('[data-vl="'+V.focusLine+'"]',V.el);
      if(active && active.getBoundingClientRect().top>V.home.clientHeight*.68)active.scrollIntoView({block:'start'});
    }
    if(trailing)vMove(vMotion(trailing[2]));
    vResume();
  }
  function vType(prefill, utt) {
    V.continue=false;vCancel();V.editingName=false;V.phase = 'type'; V.editing = utt == null ? null : utt; V.typed = prefill || '';
    vDraw();
    const ta = $('[data-vtext]', V.el); if (ta) { ta.focus(); try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {} }
  }

  /* ---- the sheet ---- */
  const MIC = I.mic;
  // One order session lives in Home. The search mic never writes to this session.
  function vEndSession() {
    V.continue=false; clearTimeout(V.next); clearTimeout(V.silence); vCancel();
    if(V.inline) {
      V.inline.remove(); V.inline=null;
      clearInterval(VD.timer); VD.drawer=false; VD.custStep=false; VD.cap=''; VD.res='';
      document.body.classList.remove('has-vdrawer'); $$('.vnum').forEach(x=>{if(x.parentNode)x.parentNode.classList.remove('has-vnum');x.remove();});
      const cur=$('#vcur'); if(cur) cur.classList.remove('is-on');
      V.open=false; V.el=null; V.phase='review'; V.live=''; V.away=false; vFab(); vPaintStatus();
    }
  }
  function vPause() {
    V.continue=false; clearTimeout(V.next); clearTimeout(V.silence); vCancel();
    V.phase='review'; V.live=''; V.open=true; vDraw();
  }
  function vResume(delay) {
    clearTimeout(V.next);
    if(!V.continue || !V.inline || document.hidden) return;
    V.next=setTimeout(()=>{
      if(V.continue && V.inline && V.open && V.phase==='review' && !document.hidden) vListen();
    },delay||165);
  }
  function vInlineStart() {
    vdStart(); return;
    if(busy) return;
    if(V.inline) { vToggle(); return; }
    if(tab!=='home') switchTab('home');
    resetTab('home');
    const home=top().el;
    show(top(),true);saveRoutes();
    const cover=$('.bhero,.hero',home);
    if(!cover) return;
    VCUST=null;V.retries=0;
    V.home=home;V.cover=cover;cover.hidden=true;home.classList.add('voice-active');
    V.el=V.inline=h('<div class="vo vo-inline" role="region" aria-label="'+esc(t('Order form'))+'"></div>');
    cover.after(V.el); home.scrollTop=0;
    V.open=true;V.forSearch=null;V.editingName=false;V.continue=true;
    V.el.addEventListener('click',vClick);
    V.el.addEventListener('input',e=>{
      const tg=e.target;
      if(tg.matches('[data-vtext]')) V.typed=tg.value;
      if(tg.matches('[data-name-search]')) { V.nameText=tg.value; vRenderNames(); }
      if(tg.matches('input') && tg.closest('[data-vq]')) {
        const l=V.lines.find(x=>x.id===+tg.closest('[data-vq]').dataset.vq),d=qtyIn(tg.value);
        if(l&&d!=null){l.qty=Math.max(1,Math.min(99999,d));l.qtySet=true;}
      }
    });
    V.el.addEventListener('keydown',e=>{
      if(e.key!=='Enter')return;
      const q=e.target.closest('.vp-qty');if(q){e.preventDefault();const b=$('[data-vadd]',q.closest('.vp-row'));if(b)b.click();return;}
      if(e.target.matches('[data-name-search]')){e.preventDefault();const b=$('[data-name-list] [data-person]',V.el)||$('[data-person]',V.el)||$('[data-vtyped]',V.el);if(b)b.click();}
    });
    V.el.addEventListener('change',e=>{
      const q=e.target.closest('[data-vq]');
      if(q && e.target.tagName==='INPUT'){const l=V.lines.find(x=>x.id===+q.dataset.vq);if(l)e.target.value=l.qty;}
    });
    vFab(); vListen();
    setTimeout(()=>{if(V.inline){vIndex();vCustomers();vWheelItems();}},40);
  }
  function vRenderNames() {
    const area=$('[data-name-list]',V.el); if(!area) return;
    const query=(V.nameText||'').toLowerCase().trim();
    const people=vCustomers(), matches=query?vRank(query,true).map(x=>x.c):people;
    if(query)people.forEach(c=>{if((c.name.toLowerCase().includes(query)||(c.phone&&c.phone.includes(query)))&&!matches.includes(c))matches.push(c);});
    const typed=(V.nameText||'').trim();
    area.innerHTML=(typed?'<button class="vp-typed" data-vtyped>'+I.plus+'<span>'+esc(t('Use “{n}”',{n:typed}))+'</span></button>':'')+vChoicesHTML(matches.slice(0,60),'data-person');
  }
  // the bar at the bottom (like a voice keyboard): moving orange waves while it listens. Tap it to stop or start.
  const vbar = h('<div class="vbar" hidden><div class="vbar__cap" aria-live="polite"></div><div class="vbar__row"><button class="vbar__pill" data-vbar aria-pressed="false"><span class="vbar__wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="vbar__mic" aria-hidden="true"></span></button><button class="vbar__x" data-vend aria-label="' + esc(t('Stop voice ordering')) + '" hidden>' + I.x + '</button></div></div>');
  document.body.appendChild(vbar);
  vbar.addEventListener('click', e => { if (e.target.closest('[data-vbar]')) { buzz(); vToggle(); return; } if (e.target.closest('[data-vend]')) { buzz(); vEndSession(); } });
  let vFlashT = null, vFlashMsg = '';
  function vFlash(msg) { vFlashMsg = msg; clearTimeout(vFlashT); vFlashT = setTimeout(() => { vFlashMsg = ''; vPaintStatus(); }, 2600); vPaintStatus(); }
  function vPaintStatus() {
    const show = !!V.inline;
    vbar.hidden = !show; document.body.classList.toggle('has-vbar', show);
    if (!show) return;
    const on = !!V.continue, hear = V.phase === 'listen' && V.mode === 'live';
    vbar.classList.toggle('is-on', on); vbar.classList.toggle('is-hear', on && hear); vbar.classList.toggle('is-err', V.phase === 'error' && !on);
    const pill = $('.vbar__pill', vbar); pill.setAttribute('aria-pressed', String(on)); pill.setAttribute('aria-label', t(on ? 'Stop listening' : 'Start listening'));
    $('.vbar__mic', vbar).innerHTML = on ? '<span class="vm-stop"></span>' : MIC;
    $('.vbar__x', vbar).hidden = on;
    // the words being heard, then what was done with them; otherwise a short state
    const words = V.live || VD.cap || '', res = V.live ? '' : (VD.res || vFlashMsg || '');
    const state = V.phase === 'error' && !on ? V.err : V.mode === 'perm' && on ? t('Allow the microphone, then speak') : on ? (V.wait ? V.wait : hear ? t('Listening…') : t('Getting ready…')) : t('Mic off · tap to talk');
    const cap = $('.vbar__cap', vbar);
    cap.innerHTML = (words ? '<b dir="auto">' + esc(words) + '</b>' : '') + '<small dir="auto"' + (res ? ' class="is-res"' : '') + '>' + esc(res || state) + '</small>';
    cap.classList.toggle('has-words', !!words);
  }
  // the one switch: on stays on (it listens again after every sentence) until it is tapped off
  function vToggle() {
    if (!V.inline) { openVoice(); return; }
    if (V.continue) { V.continue = false; V.wait = ''; clearTimeout(V.next); clearTimeout(V.silence); if (V.phase === 'listen') { if (V.live) { vStop(); setTimeout(() => { if (!V.continue && V.phase === 'listen') vPause(); }, 1800); } else vPause(); } else vPaintStatus(); return; }
    V.retries = 0; V.continue = true; V.phase = 'review'; vListen();
  }
  /* The order form stays pinned at the top while products are browsed below it.
     Unclear speech is simply ignored: no "not found" cards, no history. The mic lives in the bottom bar. */
  const vOk = () => V.lines.filter(l => !l.miss);
  const vBrowse = l => !!(l.group || l.wheel || l.flip || (l.miss && l.choices && l.choices.length > 2));   // a range ("tile leveling") stays open to add several
  function vPanel() {
    const ok = vOk(), count = ok.length, choosing = V.lines.filter(l => l.miss && l.choices);
    const head = '<div class="vp-head"><div><small>' + esc(BR.name) + '</small><b>' + esc(t('Order form')) + ' <span>' + nfmt(count) + '</span></b></div>' +
      (V.cust || V.lines.length ? '<button class="chip" data-v="clear">' + I.trash + '<span>' + esc(t('Start over')) + '</span></button>' : '') +
      '<button class="ib" data-v="dismiss" aria-label="' + esc(t('Close')) + '">' + I.x + '</button></div>';
    const names = V.editingName ? '<div class="vp-names"><div class="vp-names__in">' + I.search + '<input type="search" data-name-search class="field" dir="auto" autocomplete="off" placeholder="' + esc(t('Customer name')) + '" value="' + esc(V.nameText || '') + '"><button class="ib" data-v="namesclose" aria-label="' + esc(t('Close')) + '">' + I.x + '</button></div><section data-name-list></section></div>' : vCustHTML();
    const list = count ? '<div class="vp-lines" data-vlines>' + ok.map(vRowHTML).join('') + '</div>' : '<p class="vp-hint">' + esc(t('Say the customer and the products, or tap a product below.')) + '</p>';
    const finish = count ? '<div class="vp-finish"><button class="btn btn--main vp-go" data-v="order"' + (V.cust && !V.cust.pick ? ' disabled' : '') + '>' + I.doc + '<span>' + esc(t('Make order form')) + '</span><i class="vp-n">' + nfmt(count) + '</i></button><button class="vp-cartbtn" data-v="cart">' + esc(t('Cart only')) + '</button></div>' : '';
    const focus = choosing.find(l => l.id === V.focusLine), rest = choosing.filter(l => l !== focus);
    return '<div class="vo__review"><div class="vp-order">' + head + names + list + finish + '</div>' +
      '<div data-suggestions aria-live="polite"></div>' +
      (focus ? vChoiceHTML(focus) : '') + rest.reverse().map(vChoiceHTML).join('') + '</div>';
  }
  // one product on the order form: small and tidy; tap it to change size or material
  function vRowHTML(l) {
    const o = l.o, B = isB(o);
    const need = B ? (o.r.length > 1 && l.row < 0) : (l.pick && (l.pick.s === '?' || l.pick.mt === '?'));
    if (need || l.expand) return vLineHTML(l);
    const sub = B ? rowLabel(o.r[l.row > -1 ? l.row : 0]) + (o.r[l.row > -1 ? l.row : 0][2] != null ? ' · ' + money(o.r[l.row > -1 ? l.row : 0][2]) : '') : [l.pick && l.pick.s, l.pick && l.pick.mt].filter(x => x && x !== '?').join(' · ');
    return '<div class="vrow' + (V.fresh && V.fresh.has(l.id) ? ' is-new' : '') + '" data-vl="' + l.id + '"><button class="vrow__main" data-vexp="' + l.id + '">' + photo(o.img, o.n) +
      '<span class="vrow__t"><b dir="auto">' + esc(pName(o)) + '</b>' + (sub ? '<small dir="ltr">' + esc(sub) + '</small>' : '') + '</span></button>' +
      stepper(l.qty, ' data-vq="' + l.id + '"', true) + '<button class="ib vrow__x" data-vx="' + l.id + '" aria-label="' + esc(t('Remove')) + '">' + I.x + '</button></div>';
  }
  const vFrom = o => { const ps = isB(o) ? o.r.map(r => r[2]).filter(p => p != null) : []; return ps.length ? (ps.length > 1 ? t('from') + ' ' : '') + money(Math.min.apply(null, ps)) : ''; };
  const vAdded = (o, j) => vOk().filter(l => l.o === o && (j == null || l.row === j)).reduce((s, l) => s + l.qty, 0);
  // the products to choose from. A tapped (or named) product opens big across the grid with every size, price and a quantity box
  function vChoiceHTML(l) {
    const opts = l.choices || [];
    const title = l.wheel ? t('Castor wheels') : l.group ? catLabel(l.group) : l.heard;
    return '<section class="vp-options' + (l.id === V.focusLine ? ' is-focus' : '') + '" data-vl="' + l.id + '"><header><div><small>' + esc(t(vBrowse(l) ? 'Tap or say a product' : 'Which one?')) + ' · ' + nfmt(opts.length) + '</small><b dir="auto">' + esc(title) + '</b></div><button class="ib" data-vx="' + l.id + '" aria-label="' + esc(t('Close')) + '">' + I.x + '</button></header>' +
      (l.wheel ? '<div class="vp-filters"><button data-reset-wheel="' + l.id + '">' + esc(t('All')) + '</button><span dir="auto">' + esc(l.heard) + '</span></div>' : '') +
      '<div class="vp-grid">' + opts.map((p, k) => {
        const o = p.o, id = l.id + '|' + k, open = l.open === k, n = vAdded(o);
        if (!open) return '<button class="vp-option" data-vopen="' + id + '"><i class="vp-no">' + (k + 1) + '</i>' + (n ? '<i class="vp-in">' + I.check + nfmt(n) + '</i>' : '') + photo(o.img, o.n) +
          '<small dir="auto">' + esc(o.sec ? tn(o.sec) : catLabel(o.c)) + '</small><b dir="auto">' + esc(pName(o)) + '</b>' + (vFrom(o) ? '<span class="vp-from">' + esc(vFrom(o)) + '</span>' : '') + '</button>';
        const rows = isB(o) ? (p.rows.length ? p.rows : o.r.map((r, j) => j)) : [-1];
        return '<div class="vp-option is-open" data-vopen="' + id + '"><div class="vp-big__h">' + photo(o.img, o.n) + '<div><i class="vp-no">' + (k + 1) + '</i><small dir="auto">' + esc(o.sec ? tn(o.sec) : catLabel(o.c)) + '</small><b dir="auto">' + esc(pName(o)) + '</b><span class="vp-close">' + esc(t('Tap here to close')) + '</span></div></div>' +
          '<div class="vp-rows">' + rows.map((j, i) => {
            const r = j > -1 ? o.r[j] : null, inn = j > -1 ? vAdded(o, j) : vAdded(o);
            return '<div class="vp-row' + (inn ? ' is-in' : '') + '" data-vrowk="' + id + '|' + j + '"><span class="vp-row__n">' + (rows.length > 1 ? (i + 1) : '') + '</span><span class="vp-row__l"><b dir="ltr">' + esc(r ? rowLabel(r) || pName(o) : (o.size ? o.size.split(' · ')[0] : pName(o))) + '</b>' +
              (r && r[2] != null ? '<em>' + esc(money(r[2])) + '</em>' : '') + (inn ? '<small>' + I.check + esc(t('{n} on the order', { n: nfmt(inn) })) + '</small>' : '') + '</span>' +
              '<input class="vp-qty" inputmode="numeric" pattern="[0-9]*" placeholder="' + esc(t('Qty')) + '" aria-label="' + esc(t('Quantity')) + '"><button class="vp-add" data-vadd="' + id + '|' + j + '">' + I.plus + '<span>' + esc(t('Add')) + '</span></button></div>';
          }).join('') + '</div></div>';
      }).join('') + '</div>' + (!opts.length ? '<p class="vp-empty">' + esc(t('No match. Try a different size or colour.')) + '</p>' : '') + '</section>';
  }
  // add one size of a product from the choices to the order. Browsing a range keeps it open for more.
  function vAddFrom(l, k, j, qty) {
    const p = l.choices && l.choices[k]; if (!p) return null;
    const o = p.o;
    const nl = { id: ++vSeq, utt: l.utt, seg: l.seg || { words: [], codes: [], sizes: [], bare: [], qty: null, text: l.heard }, heard: l.heard, alts: [], sure: true };
    vSetProduct(nl, o);
    if (isB(o) && j != null && j > -1) { nl.row = j; nl.rowsFit = []; }
    nl.qty = Math.max(1, Math.min(99999, Math.round(qty || (l.qtySet ? l.qty : (l.seg && l.seg.qty > 0 ? l.seg.qty : 1)))));
    nl.qtySet = true;
    const same = isB(o) && nl.row > -1 && vOk().find(x => x.o === o && x.row === nl.row);
    if (same) { same.qty = Math.min(99999, same.qty + nl.qty); V.fresh = new Set([same.id]); if (!vBrowse(l)) { V.lines.splice(V.lines.indexOf(l), 1); if (V.focusLine === l.id) V.focusLine = null; } }
    else {
      if (vBrowse(l)) V.lines.splice(V.lines.indexOf(l), 0, nl);   // the range stays open under the order
      else { V.lines[V.lines.indexOf(l)] = nl; if (V.focusLine === l.id) V.focusLine = null; }
      V.fresh = new Set([nl.id]);
    }
    buzz(); vFlash(t('Added') + ': ' + pName(o) + (isB(o) && nl.row > -1 ? ' ' + rowLabel(o.r[nl.row]) : '') + ' × ' + nfmt(same ? nl.qty : nl.qty));
    return same || nl;
  }
  // open one choice big (or close it), and bring it into view under the pinned order form
  function vOpenChoice(l, k) {
    l.open = l.open === k ? null : k; V.focusLine = l.id; vDraw();
    if (l.open != null) setTimeout(() => { const c = $('[data-vopen="' + l.id + '|' + k + '"]', V.el); if (c) vReveal(c); }, 30);
  }
  function vReveal(el) {
    const home = V.home; if (!home || !el) return;
    const pin = $('.vp-order', V.el), top = pin ? pin.getBoundingClientRect().height + 8 : 8;
    const y = el.getBoundingClientRect().top - home.getBoundingClientRect().top + home.scrollTop - top;
    home.scrollTo({ top: Math.max(0, y), behavior: reduce ? 'auto' : 'smooth' });
  }
  // Follow-up speech refines the current line. Never commit an unresolved suggestion.
  function vRefine(text) {
    const l=V.lines.find(a=>a.id===V.focusLine);
    if(!l || (l.miss && !l.choices)) return false;
    const tx=vNormal(text), segs=VT.prep(tx);if(segs.length!==1) return false;
    const sg=segs[0], ws=sg.words.map(w=>w.w);
    if(l.miss && l.group && ws.length && !vCategory(tx)) {
      // Prefer the named part in the open category, including numeric angles.
      const terms=ws.filter(w=>!/^(?:gi|show|select|please|the|degree|degrees)$/.test(w));
      if(terms.length && !terms.some(w=>vFilterWords.test(w))) {
        const matches=l.choices.filter(p=>{
          const name=norm(p.o.n).replace(/[^a-z0-9]+/g,' ').split(' ');
          return terms.every(w=>name.includes(w)) && sg.bare.every(n=>name.includes(String(n.v)));
        });
        if(matches.length){
          const best=matches.filter(p=>norm(p.o.n).replace(/[^a-z0-9]+/g,' ').split(' ').filter(w=>w&&w!=='gi').length===terms.length+sg.bare.length);
          const list=best.length?best:matches;
          l.seg=sg;l.heard=tx;l.choices=list;l.open=list.length===1?0:null;
          if(sg.qty>0){l.qty=sg.qty;l.qtySet=true;}
          return true;
        }
      }
    }
    if(ws.some(w=>!vFilterWords.test(w)) || (!ws.length&&!sg.sizes.length&&sg.qty==null&&!sg.bare.length)) return false;
    let quantity=sg.qty;
    const sz=sg.sizes.slice();
    if(sg.bare.length && quantity==null) {
      const n=sg.bare[0].v;
      if((l.miss||l.row===-1)&&!sz.length && (l.choices||[{o:l.o}]).some(p=>p.o&&isB(p.o)&&p.o.r.some(r=>sizeParts(r[1]).some(z=>z.v===n)))) sz.push({v:n,u:'?'});
      else quantity=n;
    }
    if(l.miss && !l.wheel && l.choices && (sz.length||ws.length)){
      const matches=l.choices.map(p=>({o:p.o,rows:isB(p.o)?p.rows.filter(j=>{
        const label=vNormal([p.o.n,p.o.sec,p.o.r[j][1]].join(' '));
        return ws.every(w=>label.includes(w)) && sz.every(z=>sizeParts(label).some(k=>sameSize(k,z)));
      }):[]})).filter(p=>p.rows.length);
      if(!matches.length){toast(t('No match. Try a different size or colour.'));return true;}
      l.choices=matches;l.heard+=' '+tx;l.open=matches.length===1?0:null;
      if(quantity>0){l.qty=quantity;l.qtySet=true;}
      if(matches.length===1&&matches[0].rows.length===1){if(vBrowse(l))vAddFrom(l,0,matches[0].rows[0]);else vChoose(l,matches[0].o,matches[0].rows[0]);}
      return true;
    }
    if(quantity!=null && quantity>0){l.qty=Math.max(1,Math.min(99999,Math.round(quantity)));l.qtySet=true;}
    if(!ws.length && !sz.length) return true;
    if(l.wheel) {
      const traitsByKind=[/^(?:red|green|blue|orange|yellow|black|white|grey)$/, /^(?:fixed|swivel)$/, /^(?:brake|nobrake)$/, /^(?:pp|pu|tpr|pvc|rubber|nylon)$/];
      const traits=l.seg.words.filter(a=>!traitsByKind.some(kind=>kind.test(a.w)&&ws.some(w=>kind.test(w))));
      const seg=Object.assign({},l.seg,{words:traits.concat(sg.words),sizes:sz.length?sz:l.seg.sizes,qty:l.qtySet?l.qty:l.seg.qty});
      const picks=vWheelOptions(seg);
      if(!l.miss && !ws.length) {
        const hit=picks.find(p=>p.o===l.o);
        if(!hit){toast(t('No match. Try a different size or colour.'));return true;}
        if(hit.rows.length===1){l.row=hit.rows[0];l.all=false;}
        else {l.row=-1;l.rowsFit=hit.rows;l.all=true;}
        l.seg=seg;l.heard=seg.words.map(x=>x.w).join(' ')+' '+tx;return true;
      }
      l.seg=seg;l.heard=seg.words.map(x=>x.w).join(' ')+' '+seg.sizes.map(z=>z.v+(z.u==='in'?'"':z.u==='?'?'':z.u)).join(' ');l.choices=picks;l.miss=true;l.open=picks.length===1?0:null;
      if(picks.length===1&&picks[0].rows.length===1 && sz.length) vAddFrom(l,0,picks[0].rows[0]);
      return true;
    }
    if(!l.miss && sz.length && !ws.length) {
      const seg=Object.assign({},l.seg,{sizes:sz,qty:l.qty});
      if(isB(l.o)) {
        const hits=l.o.r.map((r,i)=>sz.every(z=>sizeParts(r[1]).some(p=>sameSize(p,z)))?i:-1).filter(i=>i>=0);
        l.row=hits.length===1?hits[0]:-1;l.rowsFit=hits;l.all=hits.length!==1;
        if(!hits.length)toast(t('Choose a size'));return true;
      }
      l.seg=seg;vSetProduct(l,l.o);return true;
    }
    return false;
  }

  vDismiss=()=>false;   // the voice session stays on across screens
  // leaving the app stops the mic; coming back turns it on again if it was on
  document.addEventListener('visibilitychange',()=>{
    if(!V.inline)return;
    if(document.hidden){if(V.continue){V.away=true;vPause();}}
    else if(V.away){V.away=false;V.retries=0;V.continue=true;V.phase='review';vListen();}
  });
  function openVoice(forSearch) {
    if(selecting) endSelect();
    if(V.inline) vEndSession();
    if(!forSearch) {vInlineStart();return;}
    V.el=h('<div class="vo"></div>');V.ex='';openSheet(V.el);V.open=true;V.forSearch=forSearch;
    $('#sheet').classList.add('sheet--voice');V.el.addEventListener('click',vClick);vListen();
  }
  function vBackStep() {
    if (V.forSearch) { V.forSearch = null; vCancel(); V.phase = V.lines.length || V.cust ? 'review' : 'idle'; closeSheet(); return; }
    if (V.phase === 'listen' || V.phase === 'type' || V.phase === 'error') { vCancel(); if (V.lines.length || V.cust) { V.phase = 'review'; vDraw(); sheetBack = vBackStep; return; } }
    vCancel(); closeSheet();
  }
  const ORB = (on) => '<button class="vorb' + (on ? ' is-on' : '') + '" data-v="' + (on ? 'stop' : 'listen') + '" aria-label="' + esc(t(on ? 'Done speaking' : 'Speak')) + '"><span class="vorb__ring"></span><span class="vorb__core">' + MIC + '</span></button>';
  function vDraw() {
    if (!V.el) return;
    if(V.inline) {
      vdRender(); return;
      // keep a box being typed in (a quantity, a customer name) while speech redraws the panel
      const ae=document.activeElement, keep=ae&&V.el.contains(ae)&&ae.tagName==='INPUT'?{sel:ae.matches('[data-name-search]')?'[data-name-search]':ae.closest('[data-vrowk]')?'[data-vrowk="'+ae.closest('[data-vrowk]').dataset.vrowk+'"] input':ae.closest('[data-vq]')?'[data-vq="'+ae.closest('[data-vq]').dataset.vq+'"] input':'',v:ae.value,a:ae.selectionStart,b:ae.selectionEnd}:null;
      const y=V.home?V.home.scrollTop:0;
      const typed={};$$('[data-vrowk] .vp-qty',V.el).forEach(n=>{if(n.value)typed[n.closest('[data-vrowk]').dataset.vrowk]=n.value;});
      V.el.innerHTML=vPanel();wirePhotos(V.el);vPaintStatus();if(V.editingName)vRenderNames();V.fresh=null;
      Object.keys(typed).forEach(k=>{const n=$('[data-vrowk="'+k+'"] .vp-qty',V.el);if(n&&!n.value)n.value=typed[k];});
      if(V.home&&V.home.scrollTop!==y)V.home.scrollTop=y;
      if(keep&&keep.sel){const n=$(keep.sel,V.el);if(n){if(!n.closest('[data-vq]'))n.value=keep.v;try{n.focus({preventScroll:true});n.setSelectionRange(keep.a,keep.b);}catch(e){}}}
      return;
    }
    sheetBack = vBackStep;
    const ph = V.phase;
    let x = '';
    if (ph === 'listen' || ph === 'idle' || ph === 'error') {
      const on = ph === 'listen';
      const state = ph === 'error' ? V.err : !on ? t('Tap the mic and say the order') : V.mode === 'perm' ? t('Allow the microphone, then speak') : V.mode === 'dialog' ? t('Speak in the window that opened') : V.mode === 'live' ? t('Listening… speak now') : t('Starting the microphone…');
      x = '<div class="vo__listen' + (on ? ' is-on' : '') + (ph === 'error' ? ' is-err' : '') + '">' +
        '<div class="vo__top"><b>' + esc(t(V.forSearch ? 'Search by voice' : 'Order by voice')) + '</b>' + (V.lines.length && !V.forSearch ? '<button class="chip" data-v="review">' + esc(t('{n} on the list', { n: V.lines.filter(l => !l.miss).length })) + I.chev + '</button>' : '') + '</div>' +
        ORB(on) +
        '<p class="vo__state">' + esc(state) + '</p><p class="vo__live' + (V.live ? ' is-on' : '') + '" dir="auto">' + esc(V.live) + '</p>' +
        (V.forSearch ? '' : '<div class="vo__tips"><p>' + esc(t('Say the customer first, then each product with its size and quantity.')) + '</p><p class="vo__ex" dir="auto">' + esc(V.ex) + '</p></div>') +
        '<div class="vo__foot">' + (on ? '<button class="btn btn--main btn--full btn--big" data-v="stop">' + I.check + esc(t('Done speaking')) + '</button>' : '<button class="btn btn--main btn--full btn--big" data-v="listen">' + MIC + esc(t(ph === 'error' ? 'Try again' : 'Speak')) + '</button>') +
        (V.forSearch ? '' : '<button class="bstate__txt" data-v="type">' + esc(t('Type it instead')) + '</button>') + '</div></div>';
    } else if (ph === 'type') {
      x = '<div class="vo__type"><div class="vo__top"><b>' + esc(t(V.editing != null ? 'Fix what was heard' : 'Type the order')) + '</b></div>' +
        '<textarea class="field vo__ta" data-vtext rows="4" dir="auto" placeholder="' + esc(t('e.g. Al Waha, 2 pipe wrench 18 inch and 5 SGS1010')) + '">' + esc(V.typed || '') + '</textarea>' +
        '<p class="vo__hint">' + esc(t('Separate products with "and" or a comma.')) + '</p>' +
        '<div class="prow2"><button class="btn btn--ghost" data-v="' + (V.lines.length ? 'review' : 'listen') + '">' + esc(t(V.lines.length ? 'Cancel' : 'Speak instead')) + '</button><button class="btn btn--main" data-v="go">' + esc(t('Find products')) + '</button></div></div>';
    } else {
      x = vReviewHTML();
    }
    V.el.innerHTML = x;
    wirePhotos(V.el);
    if (ph === 'review' && V.fresh) { V.fresh.forEach(id => { const c = $('[data-vl="' + id + '"]', V.el); if (c) c.classList.add('is-new'); }); V.fresh = null; }
  }
  const rowLabel = r => (r[1] ? r[1] : '') + (r[0] && r[0] !== r[1] && r[0].length < 16 ? (r[1] ? ' · ' : '') + r[0] : '');
  function vLineHTML(l) {
    if(l.miss && l.choices) return vChoiceHTML(l);
    if (l.miss) return '<div class="vl vl--miss" data-vl="' + l.id + '"><div class="vl__h"><span class="vl__q">?</span><div class="vl__t"><b>' + esc(t('Not found')) + '</b><small dir="auto">“' + esc(l.heard) + '”</small></div><button class="ib" data-vx="' + l.id + '" aria-label="' + esc(t('Remove')) + '">' + I.x + '</button></div>' +
      (l.alts.length ? '<p class="vl__or">' + esc(t('Did you mean')) + '</p><div class="vl__alts">' + l.alts.map(o => '<button class="chip" data-valt="' + l.id + '|' + o.id + '" dir="auto">' + esc(pName(o)) + '</button>').join('') + '</div>' : '') +
      '<button class="vl__find" data-vfind="' + l.id + '">' + I.search + esc(t('Search for it')) + '</button></div>';
    const o = l.o, B = isB(o);
    let opts = '', need = '';
    if (B) {
      if (o.r.length > 1 && l.row > -1 && !l.all) opts = '<button class="vl__more" data-vall="' + l.id + '">' + esc(t('Change size')) + I.chev + '</button>';
      else if (o.r.length > 1) {
        const show = o.r.map((r, j) => j);
        need = l.row < 0 ? (l.rowsFit.length ? t('Which one?') : t('Choose a size')) : '';
        opts = '<div class="vl__sizes">' + show.map(j => '<button class="sz' + (j === l.row ? ' is-on' : '') + (l.row < 0 && l.rowsFit.indexOf(j) > -1 ? ' is-hint' : '') + '" data-vrow="' + l.id + '|' + j + '"><span>' + bd(rowLabel(o.r[j])) + '</span>' + (o.r[j][2] != null ? '<small>' + bd(money(o.r[j][2])) + '</small>' : '') + '</button>').join('') + '</div>';
      }
    } else {
      const sp = l.sp, m = matOpts(o), pk = l.pick;
      if (sp.t === 'sel' && pk.s && pk.s !== '?' && !l.all) opts += '<p class="vl__sz">' + esc(t('Size')) + ': <b>' + bd(pk.s) + '</b> <button class="vl__more" data-vall="' + l.id + '">' + esc(t('Change size')) + I.chev + '</button></p>';
      else if (sp.t === 'sel') { if (pk.s === '?') need = t('Size to confirm'); opts += '<div class="vl__sizes">' + sp.opts.map(v => '<button class="sz' + (pk.s === v ? ' is-on' : '') + '" data-vsz="' + l.id + '|' + esc(v) + '">' + bd(v) + '</button>').join('') + '<button class="sz sz--ask' + (pk.s === '?' ? ' is-on' : '') + '" data-vsz="' + l.id + '|?">' + esc(t('Not sure')) + '</button></div>'; }
      else if (pk.s && pk.s !== '?') opts += '<p class="vl__sz">' + esc(t('Size')) + ': <b>' + bd(pk.s) + '</b></p>';
      else if (o.size) need = t('Size to confirm');
      if (m.opts.length > 1) opts += '<div class="vl__sizes vl__mats">' + m.opts.map(v => '<button class="sz' + (pk.mt === v ? ' is-on' : '') + '" data-vmt="' + l.id + '|' + esc(v) + '">' + esc(v) + '</button>').join('') + '<button class="sz sz--ask' + (pk.mt === '?' ? ' is-on' : '') + '" data-vmt="' + l.id + '|?">' + esc(t('Not sure')) + '</button></div>';
      if (sp.t === 'pair' || sp.t === 'text' || sp.len || specOpts(o).length > 1) opts += '<button class="vl__more" data-vmore="' + l.id + '">' + esc(t('More choices')) + I.chev + '</button>';
    }
    return '<div class="vl' + (need ? ' vl--need' : '') + (!l.sure ? ' vl--unsure' : '') + '" data-vl="' + l.id + '">' +
      '<div class="vl__h">' + photo(o.img, o.n) + '<div class="vl__t"><small>' + esc(catLabel(o.c)) + '</small><b dir="auto">' + esc(pName(o)) + '</b>' +
        (B && l.row > -1 ? '<span class="vl__pick" dir="ltr">' + esc(rowLabel(o.r[l.row])) + (o.r[l.row][2] != null ? ' · ' + esc(money(o.r[l.row][2])) : '') + '</span>' : '') + '</div>' +
        '<button class="ib" data-vx="' + l.id + '" aria-label="' + esc(t('Remove')) + '">' + I.x + '</button></div>' +
      (need ? '<p class="vl__need">' + esc(need) + '</p>' : '') + opts +
      '<div class="vl__f"><small class="vl__heard" dir="auto">' + esc(t('Heard')) + ': “' + esc(l.heard) + '”</small>' + stepper(l.qty, ' data-vq="' + l.id + '"', true) + '</div>' +
      (l.choices ? '<button class="vl__more" data-repick="'+l.id+'">'+esc(t('Choose another'))+'</button>' : '') +
      (l.alts.length ? '<div class="vl__alts"><span>' + esc(t(l.sure ? 'Or' : 'Is it one of these?')) + '</span>' + l.alts.map(a => '<button class="chip" data-valt="' + l.id + '|' + a.id + '" dir="auto">' + esc(pName(a).slice(0, 48)) + '</button>').join('') + '</div>' : '') +
      '</div>';
  }
  // the customer: one tidy line. Say the name, tap to choose from the list, or type any name
  function vCustHTML() {
    const c = V.cust;
    if (!c) return '<button class="vcust vcust--add" data-v="names">' + I.user + '<span>' + esc(t('Customer')) + '</span><em>' + esc(t('Say it, choose or type')) + '</em>' + I.chev + '</button>';
    const name = c.pick ? c.pick.name : '';
    if (name) {
      const b = balOf(name), info = [c.pick.region, c.pick.phone].filter(Boolean).join(' · ');
      return '<div class="vcust vcust--on"><button class="vcust__main" data-v="names">' + I.user + '<span class="vcust__t"><b dir="auto">' + esc(name) + '</b>' +
        (info || b ? '<small dir="auto">' + esc(info) + (b ? (info ? ' · ' : '') + '<i class="vcust__owe' + (b.od > 0 ? ' is-od' : '') + '">' + bd(balShort(b)) + '</i>' : '') + '</small>' : '') + '</span><em>' + esc(t('Change')) + '</em></button>' +
        '<button class="ib" data-vcx aria-label="' + esc(t('Remove')) + '">' + I.x + '</button></div>';
    }
    return '<div class="vcust vcust--ask">' + '<div class="vcust__q">' + I.user + '<span><b>' + esc(t('Which customer?')) + '</b><small dir="auto">“' + esc(c.said) + '”</small></span><button class="ib" data-vcx aria-label="' + esc(t('Remove')) + '">' + I.x + '</button></div>' +
      ((c.alts || []).length ? '<div class="vp-choices">' + vChoicesHTML(c.alts.slice(0, 5), 'data-vcust') + '</div>' : '') +
      '<div class="vcust__acts">' + (c.said ? '<button class="chip" data-vcust="said">' + esc(t('Use “{n}”', { n: c.said })) + '</button>' : '') + '<button class="chip" data-v="names">' + I.search + esc(t('Choose from list')) + '</button></div></div>';
  }
  function vReviewHTML() {
    const ok = V.lines.filter(l => !l.miss), need = ok.filter(l => isB(l.o) && l.o.r.length > 1 && l.row < 0).length;
    return '<div class="vo__review"><div class="vo__top"><b>' + esc(t('Check the order')) + '</b><button class="chip" data-v="clear">' + I.trash + esc(t('Start over')) + '</button></div>' +
      '<div class="vo__heard">' + V.utts.map((u, i) => u ? '<button class="vo__utt" data-vedit="' + i + '" dir="auto"><span>“' + esc(u) + '”</span>' + '<i>' + esc(t('Edit')) + '</i></button>' : '').join('') + '</div>' +
      vCustHTML() +
      (V.lines.length ? V.lines.map(vLineHTML).join('') : '<p class="vo__none">' + esc(t('No products yet. Tap Speak more and say them.')) + '</p>') +
      '<div class="vo__bar"><button class="vbar__mic" data-v="listen" aria-label="' + esc(t('Speak more')) + '">' + MIC + '<span>' + esc(t('Speak more')) + '</span></button>' +
      '<button class="btn btn--main vbar__go" data-v="order"' + (ok.length ? '' : ' disabled') + '>' + I.doc + '<span>' + esc(ok.length ? t('Make order form ({n})', { n: ok.length }) : t('Make order form')) + '</span></button></div>' +
      (ok.length ? '<button class="bstate__txt" data-v="cart">' + esc(t('Only add to the cart')) + '</button>' : '') +
      (need ? '<p class="vo__left">' + esc(t('{n} still need a size', { n: need })) + '</p>' : '') + '</div>';
  }
  function vRedrawLine(l) { const c = $('[data-vl="' + l.id + '"]', V.el); if (c) { const n = h(vLineHTML(l)); c.replaceWith(n); wirePhotos(n); } const bar = $('.vo__review', V.el); if (bar) { if(V.inline){vDraw();return;} const y = $('.sheet__panel').scrollTop; vDraw(); $('.sheet__panel').scrollTop = y; } }
  function vClick(e) {
    const tg = e.target, L = id => V.lines.find(x => x.id === +id);
    const add=tg.closest('[data-vadd]');
    if(add){
      const [lid,k,j]=add.dataset.vadd.split('|'),l=L(lid);if(!l)return;
      const q=$('.vp-qty',add.closest('.vp-row')),n=q?qtyIn(q.value):null;if(q)q.value='';
      vAddFrom(l,+k,+j,n&&n>0?n:null);vDraw();return;
    }
    if(tg.closest('.vp-qty'))return;
    const opn=tg.closest('[data-vopen]');
    if(opn){const [lid,k]=opn.dataset.vopen.split('|'),l=L(lid);if(l){buzz();vOpenChoice(l,+k);}return;}
    const exp=tg.closest('[data-vexp]');
    if(exp){const l=L(exp.dataset.vexp);if(l){l.expand=!l.expand;vDraw();}return;}
    if(tg.closest('[data-vtyped]')){const n=(V.nameText||'').trim();if(n){V.cust={pick:{name:n.replace(/\s+/g,' '),phone:''},alts:[],said:n};V.editingName=false;buzz();vDraw();}return;}
    const cp=tg.closest('[data-choice]'), nameBtn=tg.closest('[data-person]'), all=tg.closest('[data-reset-wheel]'), again=tg.closest('[data-repick]');
    if(cp){
      const bits=cp.dataset.choice.split('|'),l=L(bits[0]),p=l&&l.choices[+bits[1]];if(!p)return;
      const row=bits.length===3?+bits[2]:p.rows.length===1?p.rows[0]:-1;
      const next=vChoose(l,p.o,row);V.focusLine=l.id;
      if(isB(p.o)&&row<0){next.row=-1;next.rowsFit=p.rows;}
      buzz();vDraw();const card=$('[data-vl="'+l.id+'"]',V.el);if(card)card.scrollIntoView({block:'nearest'});return;
    }
    if(all){const l=L(all.dataset.resetWheel);if(l){l.seg=VT.prep('castor wheel')[0];l.heard='Castor wheels';l.choices=vWheelOptions(l.seg);V.focusLine=l.id;vDraw();}return;}
    if(again){const l=L(again.dataset.repick);if(l){l.miss=true;V.focusLine=l.id;vDraw();}return;}
    if(nameBtn){
      const c=vCustomers()[+nameBtn.dataset.person];if(!c)return;
      const resume=V.continue;
      if(V.phase==='listen')vCancel();
      V.cust={pick:c,alts:[],said:c.name};V.editingName=false;V.phase='review';V.live='';V.continue=resume;
      vDraw();vResume();return;
    }
    const st = tg.closest('[data-vq] [data-st]');
    if (st) { const l = L(st.closest('[data-vq]').dataset.vq); if (l) { l.qty = Math.max(1, Math.min(99999, l.qty + +st.dataset.st)); l.qtySet = true; buzz(); const inp = $('input', st.closest('[data-vq]')); inp.value = l.qty; $('[data-st="-1"]', st.closest('[data-vq]')).disabled = l.qty <= 1; } return; }
    let m;
    if ((m = tg.closest('[data-vrow]'))) { const [id, j] = m.dataset.vrow.split('|'), l = L(id); if (l) { V.focusLine=l.id; l.row = l.row === +j && l.o.r.length > 1 ? -1 : +j; l.all = l.row < 0; buzz(); vRedrawLine(l); } return; }
    if ((m = tg.closest('[data-vsz]'))) { const i = m.dataset.vsz.indexOf('|'), l = L(m.dataset.vsz.slice(0, i)), v = m.dataset.vsz.slice(i + 1); if (l) { l.pick.s = l.pick.s === v ? '?' : v; l.all = l.pick.s === '?'; buzz(); vRedrawLine(l); } return; }
    if ((m = tg.closest('[data-vmt]'))) { const i = m.dataset.vmt.indexOf('|'), l = L(m.dataset.vmt.slice(0, i)), v = m.dataset.vmt.slice(i + 1); if (l) { l.pick.mt = l.pick.mt === v ? '?' : v; buzz(); vRedrawLine(l); } return; }
    if ((m = tg.closest('[data-valt]'))) {
      const [id, oid] = [m.dataset.valt.split('|')[0], m.dataset.valt.split('|').slice(1).join('|')], l = L(id), o = byId.get(oid); if (!l || !o) return;
      if (l.miss) { const nl = { id: l.id, utt: l.utt, heard: l.heard, seg: l.seg || VT.prep(l.heard)[0] || { words: [], codes: [], sizes: [], bare: [], qty: null, text: l.heard }, sure: true, alts: [] }; vSetProduct(nl, o); V.lines[V.lines.indexOf(l)] = nl; }
      else { const old = l.o; l.alts = l.alts.filter(a => a !== o).concat(old ? [old] : []); vSetProduct(l, o); l.sure = true; }
      buzz(); vDraw(); return;
    }
    if ((m = tg.closest('[data-vx]'))) { const l = L(m.dataset.vx); if (l) { V.lines.splice(V.lines.indexOf(l), 1); if(!V.lines.some(x=>x.utt===l.utt))V.utts[l.utt]=''; if(l.id===V.focusLine)V.focusLine=V.lines.length?V.lines[V.lines.length-1].id:null; buzz(); vDraw(); } return; }
    if ((m = tg.closest('[data-vfind]'))) { const l = L(m.dataset.vfind); if (l) { vSearchFor = l.heard; if(V.inline)vEndSession();else closeSheet(); if (tab !== 'home') switchTab('home'); setTimeout(() => go('search'), 60); } return; }
    if ((m = tg.closest('[data-vall]'))) { const l = L(m.dataset.vall); if (l) { l.all = true; buzz(); vRedrawLine(l); } return; }
    if ((m = tg.closest('[data-vmore]'))) { const l = L(m.dataset.vmore); if (l) vMore(l); return; }
    if ((m = tg.closest('[data-vedit]'))) { vType(V.utts[+m.dataset.vedit], +m.dataset.vedit); return; }
    if ((m = tg.closest('[data-vcust]'))) { const c = V.cust; if (!c) return; if (m.dataset.vcust === 'said') c.pick = { name: c.said.replace(/\b\w/g, s => s.toUpperCase()), phone: '' }; else { const a = c.alts[+m.dataset.vcust]; if (a) { c.pick=a;c.alts=[];c.said=a.name; } } buzz(); vDraw(); return; }
    if (tg.closest('[data-vcx]')) { if(V.cust&&!V.lines.some(x=>x.utt===V.cust.utt))V.utts[V.cust.utt]=''; V.cust = null; buzz(); vDraw(); return; }
    const b = tg.closest('[data-v]'); if (!b) return;
    const w = b.dataset.v;
    if(w==='dismiss'){vEndSession();return;}
    if(w==='toggle'){
      if(V.phase==='listen'){V.continue=false;clearTimeout(V.next);if(V.live||V.heard){vStop();clearTimeout(V.silence);V.silence=setTimeout(()=>{if(V.phase==='listen')vPause();},2200);const state=$('.vo__state',V.el);if(state)state.textContent=t('Got it, one moment…');}else vPause();}
      else if(V.continue)vPause();
      else {V.retries=0;V.editingName=false;V.continue=true;V.phase='review';vDraw();vListen();}return;
    }
    if(w==='names'){V.nameText=V.cust && !V.cust.pick?V.cust.said:'';V.editingName=true;vDraw();const ni=$('[data-name-search]',V.el);if(ni)ni.focus();return;}
    if(w==='namesclose'){V.editingName=false;vDraw();return;}
    if (w === 'listen' || w === 'custadd') { vListen(); return; }
    if (w === 'stop') { vStop(); const s = $('.vo__state', V.el); if (s) s.textContent = t('Got it, one moment…'); return; }
    if (w === 'type') { vCancel(); vType(''); return; }
    if (w === 'review') { vCancel(); V.phase = 'review'; vDraw(); return; }
    if (w === 'go') { const tx = (V.typed || '').trim(); if (!tx) { toast(t('Type the order first')); return; } vHeard([tx], V.editing); V.editing = null; return; }
    if (w === 'clear') { confirmStartOver(); return; }
    if (w === 'order' || w === 'cart') { vFinish(w === 'order'); return; }
  }
  function confirmStartOver() {
    const n = V.lines.filter(l => !l.miss).length;
    if (!V.lines.length && !V.cust) { V.utts=[];V.last='';vDraw();return; }
    const b = $('[data-v=clear]', V.el);
    if (b && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.lastChild.textContent = t('Tap again to clear'); b.classList.add('is-warn'); setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.lastChild.textContent = t('Start over'); b.classList.remove('is-warn'); } }, 2500); return; }
    const was=V.continue;vPause();V.lines = []; V.utts = []; V.cust = null; V.last='';V.editingName=false;V.focusLine=null;buzz();V.el.innerHTML='';if(was){V.continue=true;vListen();}else vDraw();
  }
  // the picker the product page uses, for the rare Fakhri Tools choices the voice list does not show (pair sizes, length, specs)
  function vMore(l) {
    const box = $('[data-vl="' + l.id + '"]', V.el); if (!box) return;
    let pk = $('.vl__pk', box);
    if (pk) { pk.remove(); return; }
    const p = picker(l.o, { s: l.pick.s, sp: l.pick.sp, mt: l.pick.mt });
    pk = h('<div class="vl__pk"></div>'); pk.appendChild(p.el);
    const done = h('<button class="btn btn--ghost btn--full">' + esc(t('Done')) + '</button>');
    done.onclick = () => { if (!p.check()) return; const r = p.read(); l.pick = { s: r.s || '?', sp: r.sp, mt: r.mt }; vRedrawLine(l); };
    pk.appendChild(done);
    $('.vl__f', box).before(pk);
  }
  function vFinish(order) {
    if(V.cust&&!V.cust.pick){toast(t('Choose the customer first'));return;}
    const wait=V.lines.find(l=>l.miss&&!vBrowse(l)&&l.choices&&l.choices.length);
    if(wait){V.focusLine=wait.id;vDraw();const c=$('[data-vl="'+wait.id+'"]',V.el);if(c)vReveal(c);toast(t('Choose which “{n}”, or close it',{n:wait.heard}));return;}
    if(!vOk().length)return;
    if(lines.length && V.cust && V.cust.pick && cust.name && cust.name!==V.cust.pick.name && !window.confirm(t('Add these items to the current cart and change its customer?')))return;
    const ok = V.lines.filter(l => !l.miss);
    const miss = ok.find(l => isB(l.o) && l.o.r.length > 1 && l.row < 0);
    if (miss) {
      const c = $('[data-vl="' + miss.id + '"]', V.el);
      if (c) { c.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); c.classList.remove('is-shake'); void c.offsetWidth; c.classList.add('is-shake'); }
      buzz(); toast(t('Choose a size for {p}', { p: pName(miss.o) })); return;
    }
    if(V.inline)vPause();
    ok.forEach(l => {
      if (isB(l.o)) { const j = l.o.r.length === 1 ? 0 : l.row; setRowQty(l.o, j, qtyOf(l.o, j) + l.qty); }
      else addFk(l.o, { s: l.pick.s === '?' && !l.o.size ? '' : l.pick.s, sp: l.pick.sp, mt: l.pick.mt }, l.qty);
    });
    if (V.cust && V.cust.pick) { if (cust.name !== V.cust.pick.name) {cust.phone = ''; cust.note='';cust.site='';} cust.name = V.cust.pick.name; if (V.cust.pick.phone) cust.phone = V.cust.pick.phone; custFill(cust); store.set(K.cust, cust); }
    const n = ok.length;
    V.lines = []; V.utts = []; V.cust = null; V.phase = 'idle';
    VCUST = null;
    V.last='';V.focusLine=null;if(V.inline)vEndSession();else closeSheet(); updateBadge(true);
    if (order) { setTimeout(() => { resetTab('cart'); switchTab('cart', 'checkout'); }, 260); toast(t('{n} added. Check the order form, then send it.', { n: cnt(n, 'item') })); }
    else toast(t('{n} added to the cart', { n: cnt(n, 'item') }), t('Open cart'), () => switchTab('cart'));
  }

  /* ================= VOICE DRIVER (2.22): talk, and the app moves =================
     Say the customer once, then just talk, like to a person: "open SGS", "scroll down", "more", "click 3", "flip this",
     "show me the sizes of tile leveling spacer", "second one, 10 pieces", "search hose clamp", "back", "show the order",
     "make the order form". An orange cursor flies to what it taps. What is added goes straight into the cart, which
     builds up on the right side. The words heard show above the mic, so the salesman sees what the phone understood. */
  const VD = { drawer: false, custStep: false, nums: [], last: null, cap: '', res: '', capT: null, focus: null, pend: null, results: null, resTitle: '', target: null, timer: null, cx: 0, cy: 0 };
  const vdOn = () => !!V.inline;
  function vdSay(res, heard) {
    if (heard != null) VD.cap = heard;
    VD.res = res || '';
    clearTimeout(VD.capT); VD.capT = setTimeout(() => { VD.cap = ''; VD.res = ''; vPaintStatus(); }, 4200);
    vPaintStatus();
  }
  // the words: digits in any script, lower case, no punctuation, no "okay / please / can you" around the request
  const VD_LEAD = /^(?:(?:ok(?:ay)?|hey|hi|please|plz|pls|now|so|and|then|achha|acha|accha|ab|chalo|ji|haan|han|yes|ya|yeah|yep|alright|right|well|um+|uh+|hmm+|bhai|bhaiya|yaar|jaldi|can you|could you|would you|will you|you can|i want to|i want you to|i wanna|i need to|i need you to|let'?s|lets|let me|kindly|just|also|now)\s+)+/;
  const VD_TAIL = /(?:\s+(?:please|plz|pls|karo|kar do|kardo|kar dijiye|kijiye|for me|na|jaldi|now|okay|ok|bhai|yaar))+$/;
  function vdClean(text) {
    return VT.digits(String(text || '')).toLowerCase().replace(/[.,!?।؟،"“”‘’;:]+/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(VD_LEAD, '').replace(VD_TAIL, '').replace(/\s+/g, ' ').trim();
  }
  const vdHas = (ws, re) => ws.some(w => re.test(w));
  const vdOnly = (ws, re) => ws.length > 0 && ws.every(w => re.test(w));

  /* ---- scrolling: "scroll down", "down", "more", "a little more", "even more", "go to the top", "neeche", "upar", "انزل" ---- */
  const SC_DOWN = /^(?:down|downward|downwards|lower|neeche|niche|nichay|neechay|nichey|neche|नीचे|निचे|نیچے|نيچے|تحت|انزل|نزول|لتحت|اسفل|أسفل)$/;
  const SC_UP = /^(?:up|upward|upwards|upar|uppar|oopar|upper|ऊपर|उपर|اوپر|فوق|اصعد|اطلع|لفوق)$/;
  const SC_MORE = /^(?:more|further|again|aur|or|zyada|jyada|ziyada|lot|lots|much|bahut|bohot|bohat|phir|fir|se|repeat|continue|keep|going|same|और|ज्यादा|फिर|से|زیادہ|اور|پھر|اكثر|أكثر|كمان|ايضا|أيضا|كمان)$/;
  const SC_BIT = /^(?:bit|little|tiny|slightly|slight|thoda|thodi|thora|zara|jara|sa|si|थोड़ा|थोडा|ज़रा|ज़रा|تھوڑا|ذرا|شوي|شوية|قليلا|قليل)$/;
  const SC_FILL = /^(?:scroll|scrolling|swipe|go|move|page|screen|list|jao|jaao|chalo|karo|kar|kardo|do|the|a|an|it|bit|even|some|more|little|please|it|ye|yeh|isko|mein|me|thoda|स्क्रॉल|जाओ|करो|اسکرول|کرو|جاؤ|مرر|اسحب|الشاشة|شوي|يا|to|on|way|all|sabse|सबसे|سب|سے|all|the|show|of|bro|man|dude|buddy|back|one|time|times|bhai|yaar|ji|tak|till|until|upto|हटाओ|تک|حتى|for|me|you|can|could)$/;
  const SC_TOP = /^(?:top|start|beginning|begin|shuru|starting|first|सबसे ऊपर|شروع|البداية|اول|الأعلى|الاعلى)$/;
  const SC_END = /^(?:bottom|end|last|aakhir|akhir|ant|आखिर|अंत|آخر|النهاية|الأسفل|الاسفل)$/;
  function vdScrollCmd(ws, raw) {
    if (/^(?:next|next page|aage|agla page|agla|अगला|التالي)$/.test(raw)) return { dir: 1, amt: 0.9 };
    if (/^(?:previous page|prev page|pichla page|पिछला)$/.test(raw)) return { dir: -1, amt: 0.9 };
    const known = w => SC_DOWN.test(w) || SC_UP.test(w) || SC_MORE.test(w) || SC_BIT.test(w) || SC_FILL.test(w) || SC_TOP.test(w) || SC_END.test(w);
    if (!ws.length || !ws.every(known)) return null;
    const down = vdHas(ws, SC_DOWN), up = vdHas(ws, SC_UP);
    const weak = w => /^(?:first|last|اول|آخر)$/.test(w);   // "first", "last" alone are the first / last card, not the page
    const tw = ws.filter(w => SC_TOP.test(w)), ew = ws.filter(w => SC_END.test(w));
    const sure = vdHas(ws, /^(?:page|scroll|screen|list|sabse|सबसे|سب|tak|till|until)$/) || /back to top|to the top|go to top|to the bottom|to the end/.test(raw);
    const top = tw.length && (tw.some(w => !weak(w)) ? (up || sure || vdHas(ws, /^(?:go|to|the|back)$/) || ws.length === 1) : sure);
    const end = ew.length && (ew.some(w => !weak(w)) ? (down || sure || vdHas(ws, /^(?:go|to|the)$/) || ws.length === 1) : sure);
    const more = vdHas(ws, SC_MORE), bit = vdHas(ws, SC_BIT), lot = vdHas(ws, /^(?:lot|lots|much|bahut|bohot|bohat|zyada|jyada)$/);
    const till = vdHas(ws, /^(?:tak|till|until|upto|تک|حتى)$/);
    if (till && up && !down) return { to: 'top' };
    if (till && down && !up) return { to: 'end' };
    if (top && !down) return { to: 'top' };
    if (end && !up) return { to: 'end' };
    if (!down && !up) {
      if (!more && !bit) return vdHas(ws, /^(?:scroll|scrolling|swipe|स्क्रॉल|اسکرول|مرر|اسحب)$/) ? { dir: 1, amt: 0.75 } : null;
      const L = VD.last && Date.now() - VD.last.at < 60000 ? VD.last : { dir: 1, amt: 0.75 };   // "more", "a little more": the last scroll again (or half)
      return { dir: L.dir, amt: bit ? Math.max(0.25, L.amt / 2) : L.amt };
    }
    return { dir: down ? 1 : -1, amt: bit ? 0.35 : lot ? 1.25 : 0.75 };
  }
  function vdScroller() {
    const f = $('.pfx__sc'); if (f) return f;
    if (VD.drawer) return $('.vd-drawer__list', V.el);
    return top() && top().el;
  }
  function vdScroll(cmd) {
    const sc = vdScroller(); if (!sc) return '';
    const H = sc.clientHeight;
    let dest;
    if (cmd.to === 'top') dest = 0;
    else if (cmd.to === 'end') dest = sc.scrollHeight;
    else { dest = sc.scrollTop + cmd.dir * Math.max(160, H * cmd.amt); VD.last = { dir: cmd.dir, amt: cmd.amt, at: Date.now() }; }
    sc.scrollTo({ top: Math.max(0, dest), behavior: reduce ? 'auto' : 'smooth' });
    setTimeout(vdNumber, 520);
    return cmd.to === 'top' ? t('At the top') : cmd.to === 'end' ? t('At the end') : cmd.dir > 0 ? t('Scrolled down') : t('Scrolled up');
  }

  /* ---- numbers on what can be tapped right now ("click 3", "the second one") ---- */
  const VD_SEL = '.flip,.pcard,.prow,.btile,.fcard,.ctile';
  function vdNumber() {
    $$('.vnum').forEach(x => { if (x.parentNode) x.parentNode.classList.remove('has-vnum'); x.remove(); });
    VD.nums = [];
    if (!vdOn() || VD.custStep || VD.drawer || $('.pfx') || !$('#sheet').hidden) return;
    const v = top(); if (!v) return;
    const H = innerHeight, vr = v.el.getBoundingClientRect();
    let cover = vr.top; $$('.bar,.chips,.sbar', v.el).forEach(x => { const cs = getComputedStyle(x); if (cs.position === 'sticky' || cs.position === 'fixed') cover = Math.max(cover, x.getBoundingClientRect().bottom); });
    let k = 0;
    $$(VD_SEL, v.el).forEach(e => {
      if (k >= 40 || !e.offsetParent) return;
      const r = e.getBoundingClientRect();
      if (r.width < 24 || r.bottom < cover + 30 || r.top > H - 120) return;
      e.classList.add('has-vnum'); e.appendChild(h('<i class="vnum" aria-hidden="true">' + (++k) + '</i>')); VD.nums.push(e);
    });
  }
  let vdNumQ = null;
  const vdNumberSoon = () => { clearTimeout(vdNumQ); vdNumQ = setTimeout(vdNumber, 160); };
  document.addEventListener('scroll', () => { if (vdOn()) vdNumberSoon(); }, true);

  /* ---- the orange cursor: flies from the mic to what it is about to tap, then taps ---- */
  function vdPoint(el, fn0) {
    const fn = fn0 ? () => { VD.pointing = 0; VD.pointEnd = Date.now(); fn0(); } : null;
    if (!el || !el.getBoundingClientRect || !el.isConnected) { if (fn) fn(); return; }
    if (fn) VD.pointing = Date.now();
    let c = $('#vcur');
    if (!c) { c = h('<div id="vcur" aria-hidden="true"><i></i></div>'); document.body.appendChild(c); }
    if (!c.classList.contains('is-on')) { const p = $('.vbar__pill', vbar); const pr = p && !vbar.hidden ? p.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight - 120, width: 0 }; VD.cx = pr.left + pr.width / 2; VD.cy = pr.top; }
    const r = el.getBoundingClientRect();
    const x = Math.max(14, Math.min(innerWidth - 14, r.left + Math.min(r.width / 2, 90))), y = Math.max(14, Math.min(innerHeight - 14, r.top + Math.min(r.height / 2, 70)));
    c.classList.add('is-on'); c.classList.remove('is-click');
    const done = () => {
      VD.cx = x; VD.cy = y; c.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      void c.offsetWidth; c.classList.add('is-click');
      el.classList.add('vd-hit'); setTimeout(() => el.classList.remove('vd-hit'), 700);
      setTimeout(() => { if (fn) fn(); }, 140);
      clearTimeout(VD.curT); VD.curT = setTimeout(() => c.classList.remove('is-on'), 2600);
    };
    if (reduce || !c.animate) { done(); return; }
    const an = c.animate([{ transform: 'translate(' + VD.cx + 'px,' + VD.cy + 'px)' }, { transform: 'translate(' + x + 'px,' + y + 'px)' }], { duration: 430, easing: 'cubic-bezier(.2,.85,.25,1)', fill: 'forwards' });
    an.onfinish = () => { an.cancel(); done(); };
  }

  /* ---- what a name points at: a group chip on screen, a range, a group of a range, or products ---- */
  const vdKey = s => vCategoryKey(norm(s)).replace(/\s+/g, ' ').trim();
  const vdTight = s => vdKey(s).replace(/[^a-z0-9\u0600-\u06ff\u0900-\u097f]/g, '');
  function vdSimilar(a, b) {   // spoken letters: "szs" / "sds" = SGS, "capuchi" ~ "kapusi", "cast reels" ~ "castor wheels"
    if (!a || !b) return false;
    if (a === b) return true;
    const m = Math.max(a.length, b.length);
    if (m <= 4) return a.length === b.length && near(a, b) <= 1;
    return near(a, b) <= (m >= 11 ? 3 : m >= 9 ? 2 : 1) || (a.length >= 5 && b.indexOf(a) === 0 && a.length >= b.length - 2);
  }
  const VD_SOUND = [[/ph/g, 'f'], [/ck|q/g, 'k'], [/c(?=[^eiy])/g, 'k'], [/z/g, 's'], [/w/g, 'v'], [/ee|ea|ie/g, 'i'], [/oo|ou/g, 'u'], [/([a-z])\1+/g, '$1'], [/h(?![aeiou])/g, '']];
  const vdSound = s => VD_SOUND.reduce((x, r) => x.replace(r[0], r[1]), s);
  function vdCatFind(q) {
    const c0 = vCategory(q); if (c0) return c0;
    const tq = vdTight(q), sq = vdSound(tq); if (!tq) return null;
    let best = null;
    CATS.forEach(c => [c.name, catLabel(c)].forEach(n => {
      const tc = vdTight(n); if (!tc) return;
      if (tc === tq) { best = best || c; return; }
      if (!best && (vdSimilar(tq, tc) || vdSimilar(sq, vdSound(tc)) || vdWordsLike(q, n))) best = c;
    }));
    return best;
  }
  function vdWordsLike(q, n) {   // same number of words, each one close: "cast reels" ~ "castor wheels"
    const a = vdKey(q).split(' ').filter(Boolean), b = vdKey(n).split(' ').filter(Boolean);
    if (a.length < 2 || a.length !== b.length) return false;
    return a.every((w, i) => { const x = b[i]; return w === x || vdStem(w) === vdStem(x) || near(vdStem(w), vdStem(x)) <= 2 || (w.length >= 4 && x.indexOf(w) === 0) || (w.length >= 4 && x.length >= 4 && near(w, x) <= 2); });
  }
  let VD_SECS = null;
  function vdSecs() {
    if (VD_SECS) return VD_SECS;
    VD_SECS = [];
    CATS.forEach(c => { const gs = c.src === 'bam' ? c.secs : [...new Set(c.items.map(o => o.group).filter(Boolean))]; gs.forEach(g => { if (g) VD_SECS.push({ c, g, k: vdKey(c.src === 'bam' ? tn(g) : g), k2: vdKey(g) }); }); });
    return VD_SECS;
  }
  function vdSecFind(q, loose) {
    const k = vdKey(q), tq = vdTight(q); if (!k) return null;
    const cur = top() && top().route || '';
    const all = vdSecs(), here = all.filter(s => cur === 'c/' + s.c.id);
    const pickF = f => here.find(f) || all.find(f);
    return pickF(s => s.k === k || s.k2 === k) || pickF(s => vdSimilar(tq, s.k.replace(/\s/g, '')) || vdSimilar(tq, s.k2.replace(/\s/g, ''))) ||
      (loose ? pickF(s => { const w = k.split(' '); return w.length && w.every(x => x.length > 1 && (' ' + s.k + ' ').indexOf(' ' + x) > -1); }) : null);
  }
  function vdChipFind(q) {
    const v = top(); if (!v) return null;
    const k = vdKey(q), tq = vdTight(q); if (!k) return null;
    return $$('.chip[data-g]', v.el).find(ch => { const g = ch.dataset.g; if (!g) return false; const kk = vdKey(ch.firstChild ? ch.firstChild.textContent : g); return kk === k || vdKey(g) === k || vdSimilar(tq, kk.replace(/\s/g, '')); }) || null;
  }
  // every word said is in this name ("tapes" fits "Tapes & Adhesive Tapes", "tarpal" fits "Tarpaulin")
  const vdStem = w => w.length > 4 ? w.replace(/ies$/, 'y').replace(/(?:es|s)$/, '') : w.replace(/s$/, '');
  const VD_SKIPW = /^(?:any|all|type|types|kind|kinds|of|the|and|item|items|range|ranges|section|sections|category|categories|group|groups|wala|wale|wali|ke|ka|ki|some)$/;
  function vdWordsFit(q, name) {
    const qs = vdKey(q).split(' ').filter(w => w.length > 1 && !VD_SKIPW.test(w)).map(vdStem); if (!qs.length) return false;
    const ns = vdKey(name).split(' ').filter(Boolean).map(vdStem);
    return qs.every(x => ns.some(n => n === x || (x.length >= 4 && n.indexOf(x) === 0) || (x.length >= 5 && near(x, n.slice(0, x.length + 1)) <= 1)));
  }
  function vdGroupFind(q) {   // a range, or a group (the open range's own groups first)
    const c = CATS.find(x => vdWordsFit(q, x.name) || vdWordsFit(q, catLabel(x))); if (c) return { c };
    const cur = top() && top().route || '', all = vdSecs().filter(x => vdWordsFit(q, x.k) || vdWordsFit(q, x.k2));
    const sx = all.find(x => cur === 'c/' + x.c.id) || all[0];
    return sx ? { s: sx } : null;
  }
  // the one product whose whole name is what was said ("t type allen key", "cotton rope")
  function vdExact(q) {
    const k = vdKey(q); if (!k || k.split(' ').length < 2) return null;
    const hits = [...byId.values()].filter(o => vdKey(o.n) === k || vdKey(pName(o)) === k);
    return hits.length === 1 ? hits[0] : null;
  }
  // products a few spoken words fit, best first (every word in the name, or the clear best)
  function vdProducts(q) {
    const sg = VT.prep(vNormal(q))[0]; if (!sg || !sg.words.length) return [];
    const cs = vMatch(sg).filter(c => c.cover >= 0.9 && c.nameHits > 0 && c.s >= 2);
    if (!cs.length) return [];
    const whole = cs.filter(c => c.pcover >= 1);
    if (whole.length === 1 && whole[0] === cs[0]) return [cs[0].o];
    const topS = cs[0].s; return cs.filter(c => c.s >= topS - 0.8).slice(0, 30).map(c => c.o);
  }
  // a product card on screen whose name has every word said
  function vdCardFind(q) {
    const v = top(); if (!v) return null;
    const ws = vdKey(q).split(' ').filter(w => w.length > 1); if (!ws.length) return null;
    const cards = $$('.flip,.pcard', v.el).filter(e => e.offsetParent);
    const hits = cards.filter(e => { const o = byId.get(e.dataset.item); if (!o) return false; const k = ' ' + vdKey(pName(o) + ' ' + o.n) + ' '; return ws.every(w => k.indexOf(' ' + w) > -1); });
    return hits.length === 1 ? hits[0] : null;
  }

  /* ---- doing it ---- */
  function vdGo(route) {
    const v = top();
    if (v && v.route === route) return true;
    if (busy) { setTimeout(() => vdGo(route), 460); return true; }
    if (VD.drawer) vdDrawer(false);
    if (vdFocusClose(true)) { /* the open product closes first */ }
    if (!$('#sheet').hidden) closeSheet();
    if (tab !== 'home' && (/^c\/|^p\/|^vr|^search/.test(route))) { switchTab('home'); setTimeout(() => go(route), 380); }
    else go(route);
    setTimeout(vdNumber, 650);
    return true;
  }
  function vdOpenCat(c) {
    const tile = $$('[data-go="c/' + c.id + '"]', top() && top().el).find(e => e.offsetParent);
    vdPoint(tile, () => vdGo('c/' + c.id));
    return t('Opened {n}', { n: catLabel(c) });
  }
  function vdOpenSec(s) {
    const pick = () => { const v = top(); if (!v) return; const ch = $$('.chip[data-g]', v.el).find(x => x.dataset.g === s.g); if (ch) vdPoint(ch, () => { ch.click(); setTimeout(vdNumber, 400); }); };
    if ((top() && top().route) === 'c/' + s.c.id) pick();
    else { vdGo('c/' + s.c.id); setTimeout(pick, 700); }
    return t('Opened {n}', { n: s.c.src === 'bam' ? tn(s.g) : s.g });
  }
  function vdOpenProduct(o, pend) {
    VD.target = o;
    const card = $$('[data-item="' + o.id + '"]', top() && top().el).find(e => e.offsetParent && /flip|pcard/.test(e.className));
    vdPoint(card, () => { if (isB(o)) vdFocus(o, pend); else { if (card && card.matches('[data-go]')) fromImg = $('.ph img.is-in', card) || null; vdGo('p/' + o.id); } });
    return t('Opened {n}', { n: pName(o) });
  }
  function vdShowResults(list, title) {
    if (list.length === 1) return vdOpenProduct(list[0]);
    VD.results = list.slice(0, 60); VD.resTitle = title;
    const v = top();
    if (v && v.route === 'vr') { const nv = build('vr'); v.el.replaceWith(nv.el); stacks[tab][stacks[tab].length - 1] = nv; show(nv, true); setTimeout(vdNumber, 300); }
    else vdGo('vr');
    return t('{n} found. Say a number to open one', { n: cnt(VD.results.length, 'product') });
  }
  function vdSearch(q) {
    vdFocusClose(true);
    vSearchFor = q;
    const v = top();
    if (v && v.route === 'search') { const inp = $('.sfield input', v.el); if (inp) { inp.value = q; inp.dispatchEvent(new Event('input')); inp.blur(); } vSearchFor = ''; }
    else vdGo('search');
    setTimeout(() => { const inp = $('.sfield input', top() && top().el); if (inp) inp.blur(); vdNumber(); }, 700);
    return t('Searching “{q}”', { q });
  }
  // a numbered thing on screen: product cards open, range tiles and rows are tapped
  function vdOnScreen(id) {   // is this product's card on the screen now?
    const v = top(); if (!v) return false;
    const H = window.innerHeight;
    return $$('[data-item="' + id + '"]', v.el).some(e => { const r = e.getBoundingClientRect(); return r.height && r.bottom > 60 && r.top < H - 60; });
  }
  function vdTapNum(n, opts) {
    vdNumber();
    const el = n === -1 ? VD.nums[VD.nums.length - 1] : VD.nums[n - 1];
    if (!el) return VD.nums.length ? t('There are only {n} on screen', { n: VD.nums.length }) : t('Nothing to choose on this screen');
    const o = el.dataset.item && byId.get(el.dataset.item);
    if (o && isB(o) && el.classList.contains('flip')) {
      if (opts && (opts.qty || opts.add) && o.r.length === 1) { vdPoint(el, () => vdAddRow(o, 0, opts.qty || 1)); return t('Adding {n}', { n: pName(o) }); }
      return vdOpenProduct(o, opts && opts.qty);
    }
    if (o && !isB(o) && opts && opts.add && el.querySelector('[data-add]')) { vdPoint(el.querySelector('[data-add]'), () => el.querySelector('[data-add]').click()); return t('Adding {n}', { n: pName(o) }); }
    vdPoint(el, () => { if (o) VD.target = o; el.click(); });
    const b = el.querySelector('b'); return t('Opened {n}', { n: b ? b.textContent : String(n) });
  }

  /* ---- one product on its own: its photo stays at the top while its sizes scroll; big quantity boxes ---- */
  function vdFocus(o, pend) {
    if (!isB(o)) { vdGo('p/' + o.id); return; }
    vdFocusClose(true);
    VD.focus = o; VD.pend = pend > 0 ? pend : null; VD.target = o;
    const el = h('<div class="pfx" role="dialog" aria-label="' + esc(pName(o)) + '"><div class="pfx__sc">' +
      '<div class="pfx__ph">' + photo(o.img, o.n) + '<button class="ib pfx__x" data-pfx-x aria-label="' + esc(t('Close')) + '">' + I.x + '</button>' +
        '<button class="ib pfx__sh" data-share1="' + o.id + '" aria-label="' + esc(t('Share')) + '">' + I.share + '</button></div>' +
      '<div class="pfx__b" data-item="' + o.id + '"><small dir="auto">' + esc(tn(o.c.name)) + ' · ' + esc(tn(o.sec)) + '</small><b class="pfx__n" dir="auto">' + esc(pName(o)) + '</b>' + qtyTag(o) +
        '<p class="pfx__hint">' + esc(o.r.length > 1 ? t('Type a quantity and tap Add, or say “second one, 10 pieces” or the price') : t('Type a quantity and tap Add, or say “10 pieces”')) + '</p>' +
        '<div class="rows rows--focus">' + o.r.map((r, j) => rowHTML(o, j)).join('') + '</div>' +
        (o.spec.length ? '<button class="specbtn" data-spec="' + o.id + '">' + I.zoom + esc(t('Spec sheet')) + '</button>' : '') +
        '<button class="pfx__done btn btn--ghost btn--full" data-pfx-x>' + esc(t('Done')) + '</button>' +
      '</div></div></div>');
    document.body.appendChild(el); wirePhotos(el); vdPend();
    document.body.classList.add('has-pfx'); vFab();
    el.addEventListener('click', e => {
      if (e.target.closest('[data-pfx-x]')) { buzz(); vdFocusClose(); return; }
    });
    if (!reduce) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });   // a plain fade: nothing grows or zooms
    vdNumber();
  }
  function vdPend() { const el = $('.pfx'); if (el && VD.pend) $$('.rqty', el).forEach(i => { if (!i.value) i.value = VD.pend; }); }
  function vdFocusClose(instant) {
    const el = $('.pfx'); VD.focus = null; VD.pend = null;
    if (!el) return false;
    document.body.classList.remove('has-pfx');
    if (instant || reduce || !el.animate) el.remove();
    else { el.style.pointerEvents = 'none'; el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in' }).onfinish = () => el.remove(); }
    setTimeout(() => { vdNumber(); vFab(); }, 260);
    return true;
  }
  function vdAddRow(o, j, q) {
    q = Math.max(1, Math.min(99999, Math.round(q || 1)));
    setRowQty(o, j, qtyOf(o, j) + q);
    flyToCart($('.pfx .ph img.is-in') || null);
    vdPeek(o, rowLabel(o.r[j]), q);
    return t('Added: {n} × {q}', { n: pName(o) + (o.r.length > 1 ? ' ' + rowLabel(o.r[j]) : ''), q: nfmt(q) });
  }
  function vdAddFk(o, pick, q) {
    addFk(o, { s: pick.s === '?' && !o.size ? '' : pick.s, sp: pick.sp, mt: pick.mt }, q);
    vdPeek(o, [pick.s && pick.s !== '?' ? pick.s : '', pick.mt && pick.mt !== '?' ? pick.mt : ''].filter(Boolean).join(' · '), q);
    return t('Added: {n} × {q}', { n: pName(o), q: nfmt(q) });
  }
  // inside the open product: "second one", "10 pieces", "the 8 dirham one", "2 inch 5 pieces", "add"
  function vdFocusCmd(text, c) {
    const o = VD.focus; if (!o) return '';
    const R = o.r.map((r, j) => j);
    let j = null;
    if (c.ord != null) { j = c.ord === -1 ? R.length - 1 : c.ord - 1; if (!o.r[j]) return o.r.length === 1 ? t('This one has only one size') : t('There are only {n}', { n: o.r.length }); }
    else if (c.price != null) {
      const hits = R.filter(k => o.r[k][2] != null && Math.abs(o.r[k][2] - c.price) < 0.005);
      if (hits.length === 1) j = hits[0]; else return hits.length ? t('{n} sizes cost {a}. Say which one.', { n: hits.length, a: money(c.price) }) : t('Nothing here costs {a}', { a: money(c.price) });
    } else {
      const sg = VT.prep(vNormal(text))[0];
      if (sg && sg.sizes.length) {
        const fit = R.filter(k => sg.sizes.every(z => sizeParts(o.r[k][1] || '').some(p => sameSize(p, z))));
        if (fit.length === 1) { j = fit[0]; if (c.qty == null && sg.qty) c.qty = sg.qty; }
        else if (fit.length > 1) return t('{n} sizes fit. Say first, second… or the price', { n: fit.length });
      }
      if (j == null && sg && sg.codes && sg.codes.length) { const k = R.find(x => sg.codes.some(cd => codeN(o.r[x][0] || '') === codeN(cd))); if (k != null) j = k; }
    }
    if (j == null) {
      if (c.qty != null && R.length === 1) j = 0;
      else if (c.qty != null) { VD.pend = c.qty; vdPend(); return t('{q} of which size? Say first, second… or the price', { q: nfmt(c.qty) }); }
      else if (c.add && R.length === 1) j = 0;
      else return '';
    }
    const row = $$('.pfx .row')[j]; const q = c.qty != null ? c.qty : (VD.pend || 1);
    vdPoint(row, () => {});
    return vdAddRow(o, j, q);
  }

  /* ---- the order on the right side ---- */
  function vdPeek(o, sub, q) {
    let pk = $('.vd-peek');
    if (!pk) { pk = h('<div class="vd-peek" aria-live="polite"></div>'); document.body.appendChild(pk); pk.addEventListener('click', () => { vdDrawer(true); pk.classList.remove('is-on'); }); }
    pk.innerHTML = photo(o.img, o.n) + '<span><small>' + I.check + esc(t('Added')) + ' · × ' + esc(nfmt(q)) + '</small><b dir="auto">' + esc(pName(o)) + '</b>' + (sub ? '<em dir="auto">' + esc(sub) + '</em>' : '') + '</span>';
    wirePhotos(pk); pk.classList.remove('is-on'); void pk.offsetWidth; pk.classList.add('is-on');
    clearTimeout(VD.peekT); VD.peekT = setTimeout(() => pk.classList.remove('is-on'), 2800);
    const tb = V.el && $('.vd-tab', V.el); if (tb) { tb.classList.remove('is-bump'); void tb.offsetWidth; tb.classList.add('is-bump'); }
    buzz();
  }
  function vdDrawer(on) { VD.drawer = on; if (on) vdFocusClose(true); vdRender(); vdNumber(); }
  function vdDrawerHTML() {
    const pcs = lines.reduce((s, l) => s + l.q, 0);
    return '<div class="vd-scrim" data-v="orderclose"></div><aside class="vd-drawer" role="dialog" aria-label="' + esc(t('Order form')) + '">' +
      '<div class="vd-drawer__h"><div><small>' + esc(BR.name) + '</small><b>' + esc(t('Order form')) + ' <span>' + nfmt(lines.length) + '</span></b></div><button class="ib" data-v="orderclose" aria-label="' + esc(t('Close')) + '">' + I.x + '</button></div>' +
      '<button class="vd-who" data-v="custchange">' + I.user + '<span><small>' + esc(t('Customer')) + '</small><b dir="auto">' + esc(cust.name || t('Choose the customer')) + '</b></span><em>' + esc(t('Change')) + '</em></button>' +
      '<div class="vd-drawer__list">' + (lines.length ? lines.map((l, i) => {
        const o = lineProduct(l);
        return '<div class="vd-line" data-dq="' + i + '">' + photo(lineImg(l, o), l.n) + '<div class="vd-line__t"><b dir="auto">' + esc(lineName(l)) + '</b><small>' + lineSub(l, o, true) + '</small></div>' +
          '<div class="vd-line__bot"><div class="vd-q"><button data-dst="-1" aria-label="' + esc(t('Less')) + '">−</button><input inputmode="numeric" pattern="[0-9]*" value="' + l.q + '" aria-label="' + esc(t('Quantity')) + '"><button data-dst="1" aria-label="' + esc(t('More')) + '">+</button></div>' +
          '<button class="vd-line__x" data-ddel="' + i + '">' + I.trash + '<span>' + esc(t('Remove')) + '</span></button></div></div>';
      }).join('') : '<p class="vd-empty">' + esc(t('Nothing yet. Say a product, or open a range and tap Add.')) + '</p>') + '</div>' +
      '<div class="vd-drawer__f">' + (lines.length ? '<p class="vd-sum">' + esc(cnt(lines.length, 'item')) + ' · ' + esc(t('{n} pieces', { n: nfmt(pcs) })) + '</p>' : '') +
        '<button class="btn btn--main btn--full" data-v="finish"' + (lines.length ? '' : ' disabled') + '>' + I.doc + esc(t('Make order form')) + '</button>' +
        '<button class="vd-end" data-v="end">' + esc(t('Stop voice ordering')) + '</button></div></aside>';
  }
  function vdCustHTML() {
    return '<div class="vd-cust" role="dialog" aria-label="' + esc(t('Customer')) + '"><div class="vd-cust__h">' + I.user + '<span><b>' + esc(t('Who is the order for?')) + '</b><small>' + esc(t('Say the name, choose or type')) + '</small></span>' +
      '<button class="vd-cust__later" data-v="custskip">' + esc(t('Later')) + '</button></div>' +
      '<div class="vp-names__in">' + I.search + '<input type="search" data-name-search class="field" dir="auto" autocomplete="off" placeholder="' + esc(t('Customer name')) + '" value="' + esc(V.nameText || '') + '"></div>' +
      '<div class="vd-cust__list" data-name-list></div></div>';
  }
  function vdRender() {
    if (!V.el || !V.inline) return;
    const ae = document.activeElement;
    let keep = null;
    if (ae && V.el.contains(ae) && ae.tagName === 'INPUT') keep = { sel: ae.matches('[data-name-search]') ? '[data-name-search]' : ae.closest('[data-dq]') ? '[data-dq="' + ae.closest('[data-dq]').dataset.dq + '"] input' : '', v: ae.value, a: ae.selectionStart, b: ae.selectionEnd };
    const ls = $('.vd-drawer__list', V.el), y = ls ? ls.scrollTop : 0, cl = $('[data-name-list]', V.el), cy = cl ? cl.scrollTop : 0;
    V.el.innerHTML = (VD.custStep ? vdCustHTML() : '') +
      '<button class="vd-tab' + (VD.drawer ? ' is-open' : '') + (lines.length ? '' : ' is-empty') + '" data-v="order" aria-label="' + esc(t('Order form')) + '">' + I.doc + '<b>' + nfmt(lines.length) + '</b><small>' + esc(t('Order')) + '</small></button>' +
      (VD.drawer ? vdDrawerHTML() : '');
    wirePhotos(V.el);
    if (VD.custStep) vRenderNames();
    const ls2 = $('.vd-drawer__list', V.el); if (ls2) ls2.scrollTop = y;
    const cl2 = $('[data-name-list]', V.el); if (cl2) cl2.scrollTop = cy;
    if (keep && keep.sel) { const n = $(keep.sel, V.el); if (n) { n.value = keep.v; try { n.focus({ preventScroll: true }); n.setSelectionRange(keep.a, keep.b); } catch (e) {} } }
    document.body.classList.toggle('has-vdrawer', VD.drawer);
    vPaintStatus();
  }
  // the cart changed (by voice or a tap): the count on the side and the open order follow
  function vdSync() {
    if (!vdOn()) return;
    const ae = document.activeElement;
    if (VD.drawer && ae && V.el.contains(ae) && ae.closest('[data-dq]')) { const b = $('.vd-tab b', V.el); if (b) b.textContent = nfmt(lines.length); return; }
    vdRender(); vdPend();
  }
  function vdSetCust(c) {
    if (cust.name !== c.name) { cust.phone = ''; cust.note = ''; cust.site = ''; }
    cust.name = c.name; if (c.phone) cust.phone = c.phone; custFill(cust); store.set(K.cust, cust); markDirty();
    V.cust = { pick: c, said: c.name, alts: [] }; V.nameText = ''; VD.custStep = false;
    vdRender(); setTimeout(vdNumber, 200); buzz();
    return t('Customer: {n}', { n: c.name });
  }
  function vdFinish() {
    if (!lines.length) { vdDrawer(true); return t('The order is empty'); }
    if (!cust.name) { VD.custStep = true; VD.drawer = false; vdRender(); return t('Who is the order for?'); }
    const n = lines.length;
    vEndSession(); vdFocusClose(true);
    setTimeout(() => { resetTab('cart'); switchTab('cart', 'checkout'); }, 200);
    toast(t('{n} on the order form. Check it, then send it.', { n: cnt(n, 'item') }));
    return '';
  }
  function vdClick(e) {
    const tg = e.target;
    const v = tg.closest('[data-v]');
    if (v) {
      const w = v.dataset.v; buzz();
      if (w === 'order') { vdDrawer(!VD.drawer); return; }
      if (w === 'orderclose') { vdDrawer(false); return; }
      if (w === 'custchange') { VD.custStep = true; VD.drawer = false; V.nameText = ''; vdRender(); const i = $('[data-name-search]', V.el); if (i) i.focus(); return; }
      if (w === 'custskip') { VD.custStep = false; vdRender(); vdNumber(); return; }
      if (w === 'finish') { const m = vdFinish(); if (m) vdSay(m); return; }
      if (w === 'end') { vEndSession(); return; }
    }
    const p = tg.closest('[data-person]');
    if (p) { const c = vCustomers()[+p.dataset.person]; if (c) vdSay(vdSetCust(c), ''); return; }
    if (tg.closest('[data-vtyped]')) { const nm = (V.nameText || '').trim(); if (nm) vdSay(vdSetCust({ name: nm }), ''); return; }
    const st = tg.closest('[data-dst]');
    if (st) { const l = lines[+st.closest('[data-dq]').dataset.dq]; if (!l) return vdRender(); l.q = Math.max(1, Math.min(99999, l.q + +st.dataset.dst)); buzz(); saveLines(); afterChange(l); markDirty(); return; }
    const d = tg.closest('[data-ddel]');
    if (d) {
      const i = +d.dataset.ddel, gone = lines[i]; if (!gone) return vdRender();
      lines.splice(i, 1); saveLines(); afterChange(gone); markDirty();
      toast(t('Removed'), t('Undo'), () => { if (lines.indexOf(gone) > -1) return; lines.splice(Math.min(i, lines.length), 0, gone); saveLines(); afterChange(gone); markDirty(); });
    }
  }
  function vdStart() {
    if (busy) return;
    if (V.inline) { vToggle(); return; }
    if (selecting) endSelect();
    VCUST = null; V.retries = 0; V.lines = []; V.utts = [];
    V.el = V.inline = h('<div class="vd"></div>');
    document.body.appendChild(V.el);
    V.open = true; V.forSearch = null; V.continue = true; V.editingName = false; V.nameText = '';
    V.cust = cust.name ? { pick: { name: cust.name, phone: cust.phone }, said: cust.name, alts: [] } : null;
    VD.custStep = !(cust.name && lines.length); VD.drawer = false; VD.cap = ''; VD.res = '';
    V.el.addEventListener('click', vdClick);
    V.el.addEventListener('input', e => {
      const tg = e.target;
      if (tg.matches('[data-name-search]')) { V.nameText = tg.value; vRenderNames(); }
    });
    V.el.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      if (e.target.matches('[data-name-search]')) { e.preventDefault(); const b = $('[data-name-list] [data-person]', V.el) || $('[data-vtyped]', V.el); if (b) b.click(); }
      else if (e.target.closest('[data-dq]')) { e.preventDefault(); e.target.blur(); }
    });
    V.el.addEventListener('change', e => {
      const box = e.target.closest('[data-dq]'); if (!box || e.target.tagName !== 'INPUT') return;
      const l = lines[+box.dataset.dq], d = qtyIn(e.target.value); if (!l) return vdRender();
      l.q = Math.max(1, Math.min(99999, d != null && d > 0 ? d : l.q)); saveLines(); afterChange(l); markDirty(); vdRender();
    });
    vdRender(); vFab(); vListen();
    clearInterval(VD.timer); VD.timer = setInterval(() => { if (vdOn() && !document.hidden) vdNumber(); }, 1500);
    setTimeout(() => { if (V.inline) { vIndex(); vCustomers(); vWheelItems(); vdSecs(); vdNumber(); } }, 40);
  }

  /* ---- one sentence heard: the customer, a command, or products ---- */
  const VD_STOP = /^(?:stop|stop listening|stop the mic|pause|pause listening|mic off|microphone off|turn off(?: the)? mic(?:rophone)?|switch off(?: the)? mic|band karo|mic band karo|mic band|bas karo|ruko|रुको|माइक बंद करो|बंद करो|مائیک بند کرو|اوقف|أوقف|اسكت|توقف)$/;
  const VD_BACK = /^(?:back|go back|go back one|back one|one back|get back|come back|take me back|previous|previous screen|return|wapas|wapis|vapas|wapas jao|peeche|piche|pichhe|peeche jao|close|close it|close this|close that|close the product|close product|cancel|exit|hide|band|band karo|hatao|hata do|chhodo|chodo|never mind|nevermind|leave it|no|nahi|वापस|पीछे|बंद|बंद करो|हटाओ|واپس|پیچھے|بند|بند کرو|رجوع|ارجع|إرجع|اغلق|أغلق|سكر|الغاء|إلغاء|خلاص)$/;
  const VD_HOME = /^(?:home|go home|go to home|home page|homepage|home screen|main page|main screen|start page|go to the start|ghar|होम|ہوم|الرئيسية|الصفحة الرئيسية|البداية)$/;
  const VD_ORDER = /^(?:(?:show|open|see|view|check|display|let me see|show me|dikhao|dikha do|kholo)\s+)?(?:me\s+)?(?:the\s+|my\s+)?(?:order|order form|order list|orders list|cart|basket|list|items|what i ordered|what's in the order|whats in the order|what is in the order|what is in my order|order so far|the order so far|what have i ordered|total)(?:\s+(?:dikhao|dikha do|kholo|please|form))?$/;
  const VD_ORDERX = /^(?:close|hide|band karo|hatao)\s+(?:the\s+)?(?:order|order form|cart|list)$/;
  const VD_FINISH = /^(?:(?:make|create|prepare|generate|finish|complete|place|send|confirm|submit|save)\s+(?:the\s+|my\s+|this\s+)?(?:order(?:\s+form)?|bill|invoice)(?:\s+now)?|order\s+(?:form\s+)?(?:bana do|banao|bana|banado|complete|confirm|kar do|done|finish|ready)|checkout|check out|go to checkout|done|i'?m done|that'?s all|thats all|that'?s it|thats it|finish|finished|complete|bas|bas itna|itna hi|ho gaya|hogaya|khatam|order karo|order kar do|ऑर्डर बना दो|ऑर्डर बनाओ|बस|हो गया|بس|ہو گیا|آرڈر بنا دو|خلصت|خلاص الطلب|اعمل الطلب)$/;
  const VD_CUST = /^(?:change|switch|new|different|other|another|choose|select|pick)\s+(?:the\s+)?(?:customer|party|client)$|^(?:customer|party|client)\s+(?:change|badlo|badal do|switch)$|^(?:who is the customer)$/;
  const VD_SEARCHW = /^(?:search|search for|search me|find|find me|look for|look up|lookup|dhundo|dhoondo|dhund|dhundho|khojo|talash|talaash|talash karo|ढूंढो|खोजो|सर्च|تلاش|ڈھونڈو|ابحث عن|ابحث|دور على|دور)$/;
  const VD_OPENW = /^(?:open|opens|click|click on|tap|tap on|press|hit|select|choose|pick|go to|goto|go into|enter|take me to|bring|bring me|show|show me|display|see|view|let me see|give me|check|flip|turn|turn over|kholo|khol|khol do|kholna|dikhao|dikha|dikha do|dekho|dekhna|chalo|jao|palto|palat|palat do|ulto|ulat|dabao|daba|daba do|click karo|tap karo|खोलो|खोल|दिखाओ|दिखा|पलटो|दबाओ|کھولو|دکھاؤ|دبائیں|افتح|اعرض|ورني|اقلب|اضغط|روح)$/;
  const VD_FLIPW = /\b(?:flip|turn|turn over|palto|palat|ulto|ulat|sizes?|prices?|rates?|daam|dam|quantities|quantity|qty|variants?|options?|पलटो|साइज|قیمت|سائز|اقلب|المقاسات|الاسعار|الأسعار)\b/;
  const VD_THIS = /^(?:this|it|that|this one|that one|the one|this product|that product|this item|isko|isse|ise|is|ye|yeh|iska|uska|usko|wo|woh|ye wala|yeh wala|ye product|इसको|इसे|यह|ये|اسے|یہ|اس|هذا|هذه|هاد)$/;
  function vdHeard(texts) {
    const raw = texts[0] || '';
    V.phase = 'review'; V.live = ''; VD.cap = raw; VD.res = '';
    const say = (m) => { vdSay(m, raw); vResume(); return true; };
    // the customer first: a spoken name, "for <name>", or a choice from the list
    if (VD.custStep) {
      const cw = vdClean(raw);
      if (/^(?:later|skip|not now|baad mein|bad me|no customer|بعدين|بعد میں)$/.test(cw)) { VD.custStep = false; vdRender(); return say(t('OK. Say the customer any time')); }
      const ordN = VORD[cw.replace(/^(?:the|number|no)\s+/, '').replace(/\s+(?:one|wala|wali)$/, '')], num = /^(?:number\s+)?(\d{1,2})$/.exec(cw);
      const shown = $$('[data-name-list] [data-person]', V.el);
      if ((ordN || num) && shown.length) { const b = shown[(ordN || +num[1]) === -1 ? shown.length - 1 : (ordN || +num[1]) - 1]; if (b) { const c = vCustomers()[+b.dataset.person]; if (c) return say(vdSetCust(c)); } }
      if (VD_STOP.test(cw)) { vToggle(); return say(t('Mic off')); }
      if (vdIsCmd(cw)) { const rk = vRank(cw, false); if (!(rk.length && rk[0].rank >= 95)) { VD.custStep = false; vdRender(); return say(vdCommand(raw, texts) || t('Done')); } }   // "open castor wheels" first: do it, the customer can come later
      const r = vBest(texts, 0);
      if (!r.cust && r.lines.some(l => l.group || l.o || (l.miss && l.choices && l.choices.length))) { VD.custStep = false; vdRender(); return vdOrderLines(r, raw, ''); }
      if (r.cust && r.cust.pick) { const m = vdSetCust(r.cust.pick); if (r.lines.length) return vdOrderLines(r, raw, m); return say(m); }
      const ranked = vRank(r.cust ? r.cust.said : cw, false);
      if (ranked.length && ranked[0].rank >= 95 && (ranked.length === 1 || ranked[1].rank < 95)) return say(vdSetCust(ranked[0].c));
      V.nameText = r.cust ? r.cust.said : raw; vdRender();
      return say(ranked.length ? t('Which one? Say the number or tap the name') : t('Not in the list. Tap “Use” to keep this name'));
    }
    const m = vdCommand(raw, texts);
    if (m != null) return say(m);
    return vdOrder(texts, raw);
  }
  // commands that move around the app. Returns what was done (shown under the words), or null when it is not a command.
  function vdCommand(raw, texts) {
    const all = vdClean(String(raw || '').replace(/\s*[,،]\s*/g, ' then '));
    if (!all) return '';
    // several in a row: "scroll down and click 3", "open SGS then flip the first one"
    const parts = all.split(/\s*(?:,|\band then\b|\bthen\b|\bafter that\b|\bphir\b|\s(?:फिर|پھر|وبعدين|ثم)\s)\s*/).map(s => s.replace(/^and\s+/, '').trim()).filter(Boolean);
    if (parts.length > 1) {
      const plan = parts.map(p => ({ p, ok: vdIsCmd(p) }));
      if (plan.every(x => x.ok)) return vdPlan(plan.map(x => x.p), raw);
    }
    // "scroll down and click 3", "open SGS and flip the first one"
    if (/ and | aur | और | اور | و /.test(' ' + all + ' ')) {
      const ps = all.split(/\s+(?:and|aur|और|اور|و)\s+/).filter(Boolean);
      if (ps.length > 1 && ps.every(vdIsCmd)) return vdPlan(ps, raw);
    }
    // "X and scroll down": the products, then the scroll
    const tail = all.match(/^(.+?)\s+(?:and\s+)?(scroll (?:up|down)|go (?:up|down)|next page)$/);
    if (tail && !vdIsCmd(tail[1])) return null;
    return vdIsCmd(all) ? vdOne(all) : null;
  }
  function vdPlan(ps, raw) {
    const r0 = vdOne(ps[0]);
    let i = 1;
    const next = () => {
      if (i >= ps.length || !V.inline) return;
      if (busy || (VD.pointing && Date.now() - VD.pointing < 2000) || Date.now() - (VD.pointEnd || 0) < 650) { setTimeout(next, 150); return; }
      vdSay(vdOne(ps[i++]), raw); setTimeout(next, 700);
    };
    setTimeout(next, 700);
    return r0;
  }
  function vdIsCmd(s) { return vdOne(s, true) != null; }
  window.FT_VD_ISCMD = s => vdIsCmd(vdClean(s));   // for the tests
  // one command. dry = only say whether it is one
  function vdOne(s, dry) {
    const ws = s.split(' ').filter(Boolean);
    if (VD_STOP.test(s)) { if (dry) return 1; vToggle(); return t('Mic off. Tap the mic to talk'); }
    const sc = vdScrollCmd(ws, s);
    if (sc) { if (dry) return 1; return vdScroll(sc); }
    if (VD_ORDERX.test(s)) { if (dry) return 1; vdDrawer(false); return t('Closed the order'); }
    if (VD_BACK.test(s)) {
      if (dry) return 1;
      if (VD.drawer) { vdDrawer(false); return t('Closed the order'); }
      if (VD.custStep) { VD.custStep = false; vdRender(); return t('OK. Say the customer any time'); }
      if (!$('#zoom').hidden) { closeZoom(); return t('Closed'); }
      if (vdFocusClose()) return t('Closed');
      if (!$('#sheet').hidden) { closeSheet(); return t('Closed'); }
      const v = top(); if (v && stacks[tab].length > 1) { const b = $('[data-back]', v.el); vdPoint(b, () => { back(); setTimeout(vdNumber, 500); }); return t('Back'); }
      if (tab !== 'home') { switchTab('home'); setTimeout(vdNumber, 500); return t('Home'); }
      return t('Already on the first screen');
    }
    if (VD_HOME.test(s)) { if (dry) return 1; vdFocusClose(true); if (!$('#sheet').hidden) closeSheet(); VD.target = null; if (tab !== 'home' || stacks.home.length > 1) switchTab('home'); else top().el.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(vdNumber, 600); return t('Home'); }
    if (VD_FINISH.test(s)) { if (dry) return 1; return vdFinish(); }
    if (VD_ORDER.test(s)) { if (dry) return 1; vdDrawer(true); return t('The order so far'); }
    if (VD_CUST.test(s)) { if (dry) return 1; VD.custStep = true; VD.drawer = false; V.nameText = ''; vdRender(); return t('Who is the order for?'); }
    // search: "search hose clamp", "find red castor", "hose clamp search karo"
    let m = null;
    for (let k = 3; k >= 1 && !m; k--) { const head = ws.slice(0, k).join(' '); if (ws.length > k && VD_SEARCHW.test(head)) m = ws.slice(k).join(' '); }
    if (!m) { const r = s.match(/^(.+?)\s+(?:search karo|search kar do|search|dhundo|dhoondo|khojo|ढूंढो|खोजो|سرچ کرو|ڈھونڈو)$/); if (r) m = r[1]; }
    if (m) { m = m.replace(/^(?:for|me|the|a|an)\s+/, ''); if (dry) return 1; return vdSearch(m); }
    // inside an open product: sizes by number, price, size or quantity
    const c = vParseCmd(s);
    if (VD.focus && (c.ord != null || c.price != null || (c.qty != null && !c.words.length) || (c.add && !c.words.length))) { if (dry) return 1; return vdFocusCmd(s, c) || t('Say first, second… or the price'); }
    if (VD.focus && !VD_OPENW.test(ws[0] || '') && !VD_OPENW.test(ws.slice(0, 2).join(' '))) {
      const pm = s.match(/\b(?:costs?|costing|priced?|price|rate|for|wala|wali)\s+(\d+(?:\.\d+)?)\b/) || s.match(/\b(\d+(?:\.\d+)?)\s+(?:wala|wali|waala)\b/);
      if (pm && c.price == null && !/\b(?:piece|pieces|pcs|pc|nos)\b/.test(s)) { if (dry) return 1; c.price = +pm[1]; c.qty = null; return vdFocusCmd(s, c) || t('Say first, second… or the price'); }
      const sg1 = VT.prep(vNormal(s))[0];
      if (sg1 && ((sg1.sizes && sg1.sizes.length) || (sg1.codes && sg1.codes.length))) { if (dry) return 1; const c1 = Object.assign({}, c, { qty: sg1.qty != null ? sg1.qty : sg1.bare && sg1.bare.length === 1 ? sg1.bare[0].v : null, ord: null, price: null }); const r1 = vdFocusCmd(s, c1); if (r1) return r1; }
    }
    if (VD.focus && !c.words.length) { const sg = VT.prep(vNormal(s))[0]; if (sg && sg.sizes.length && !sg.words.length) { if (dry) return 1; return vdFocusCmd(s, c) || t('No size like that here'); } }
    // the verb: "open / click / flip / show (me) ..." at the start, or "... kholo / dikhao / open karo / pe click karo" at the end
    let verb = '', rest = ws.slice();
    for (let k = 3; k >= 1; k--) { const head = rest.slice(0, k).join(' '); if (rest.length >= k && VD_OPENW.test(head)) { verb = head; rest = rest.slice(k); break; } }
    if (!verb) { const tl = rest.join(' ').match(/^(.+?)\s+((?:pe|par|per|on)\s+)?(?:click karo|click kar do|click|tap karo|tap|open karo|open kar do|open|kholo|khol do|khol|dikhao|dikha do|flip karo|flip kar do|flip|palto|palat do|dabao|daba do|खोलो|दिखाओ|पलटो|کھولو|دکھاؤ|افتح)$/); if (tl) { verb = 'open'; rest = tl[1].split(' '); } }
    let tq = rest.join(' ').replace(/^(?:on|onto|to|into|in|me|mujhe|the|a|an|at)\s+/, '').replace(/^(?:the\s+)?(?:sizes?|prices?|rates?|quantities|options|variants|details)\s+(?:of|for)\s+(?:the\s+)?/, '').replace(/^(?:(?:any|all|every)\s+(?:type|types|kind|kinds|sort)\s+of|all(?:\s+the)?|every)\s+/, '').replace(/\s+(?:sizes?|prices?|rates?|ke size|ki price|ka rate|wala|wali|wale|product|item|page|range|category|section|card|ko|ka|ki|ke|पर|को|کو|پر)$/, '').trim();
    const flip = VD_FLIPW.test(s);
    // a number on screen: "3", "number 3", "the third one", "last one", "second one 5 pieces"
    const ordOnly = c.ord != null && !c.words.filter(w => !/^(?:click|tap|open|show|flip|select|choose|pick|press|number|item|card|product|option|one|ones)$/.test(w) && !VD_OPENW.test(w)).length;
    if (!VD.focus && !VD.custStep && /^(?:number |no |#)?\d{1,2}$/.test(s)) { if (dry) return 1; return vdTapNum(+s.replace(/\D/g, ''), {}); }
    if (ordOnly && !VD.focus) { if (dry) return 1; return vdTapNum(c.ord, { qty: c.qty, add: c.add }); }
    if (verb && /^(?:(?:number|no|card|item|product|option|box)\s+|#\s*)?\d{1,2}$/.test(tq)) { if (dry) return 1; return vdTapNum(+tq.replace(/\D/g, ''), {}); }
    if (verb && VD_THIS.test(tq || 'this')) {
      if (dry) return 1;
      if (VD.focus) return t('It is open');
      const o = VD.target && byId.get(VD.target.id);
      if (o && vdOnScreen(o.id)) return vdOpenProduct(o);
      vdNumber(); const first = VD.nums.find(e => e.classList.contains('flip') || e.classList.contains('pcard'));
      if (first) return vdTapNum(VD.nums.indexOf(first) + 1, {});
      return t('Say which one: a number or the name');
    }
    if (!tq) return null;
    if (!verb) {
      // no verb: a range or a group said on its own ("Kapusi", "castor wheels") opens; anything else is an order
      const sgN = VT.prep(vNormal(s))[0]; if (sgN && (sgN.qty != null || (sgN.bare && sgN.bare.length))) return null;   // "do GI chain" is an order
      const tq0 = tq.replace(/\s+(?:tools|range|items|products|section|category|wala|wale|wali)$/, '');
      const cat0 = vCategory(tq) || (vdTight(tq).length >= 3 && CATS.find(x => vdTight(x.name) === vdTight(tq) || vdTight(catLabel(x)) === vdTight(tq))) || (!/\d/.test(tq) && c.qty == null && tq0.split(' ').length <= 3 && vdTight(tq0).length >= 4 && vdCatFind(tq0));
      if (cat0) { if (dry) return 1; return vdOpenCat(cat0); }
      const ch0 = vdChipFind(tq); if (ch0) { if (dry) return 1; vdPoint(ch0, () => { ch0.click(); setTimeout(vdNumber, 400); }); return t('Opened {n}', { n: ch0.firstChild ? ch0.firstChild.textContent.trim() : tq }); }
      const s0 = vdSecFind(tq, false); if (s0 && vdKey(tq).split(' ').length >= 1 && (s0.k === vdKey(tq) || s0.k2 === vdKey(tq))) { if (dry) return 1; return vdOpenSec(s0); }
      return null;
    }
    if (dry) return 1;
    // the verb's object: a chip, a card on screen, a range, a group, products; else search for the words
    const ch = vdChipFind(tq); if (ch) { vdPoint(ch, () => { ch.click(); setTimeout(vdNumber, 400); }); return t('Opened {n}', { n: ch.firstChild ? ch.firstChild.textContent.trim() : tq }); }
    const catX = !flip && vdTight(tq).length >= 3 && CATS.find(x => vdTight(x.name) === vdTight(tq) || vdTight(catLabel(x)) === vdTight(tq)); if (catX) return vdOpenCat(catX);
    const card = vdCardFind(tq); if (card) { const o = byId.get(card.dataset.item); if (o) return vdOpenProduct(o); }
    const ex = vdExact(tq); if (ex) return vdOpenProduct(ex);
    const cat = vdCatFind(tq); if (cat && !flip) return vdOpenCat(cat);
    const sec = vdSecFind(tq, false); if (sec && !flip) return vdOpenSec(sec);
    const gr = !flip && vdGroupFind(tq);
    const ps = vdProducts(tq);
    if (gr && (!ps.length || tq.split(' ').some(w => w.length > 3 && /s$/.test(w) && !/ss$/.test(w)))) return gr.c ? vdOpenCat(gr.c) : vdOpenSec(gr.s);
    if (ps.length) return vdShowResults(ps, '“' + tq + '”');
    if (cat) return vdOpenCat(cat);
    const sec2 = vdSecFind(tq, true); if (sec2) return vdOpenSec(sec2);
    return vdSearch(tq);
  }
  // products said: added straight to the order when clear; otherwise the product opens to choose its size, or the matches show
  function vdOrder(texts, raw) {
    const r = vBest(texts, V.utts.length);
    V.utts.push(r.text);
    if (r.cust && (r.cust.pick || r.cust.alts.length) && (r.cust.trig || !cust.name)) {
      if (r.cust.pick) { const m = vdSetCust(r.cust.pick); if (!r.lines.length) { vdSay(m, raw); vResume(); return true; } }
      else { VD.custStep = true; V.nameText = r.cust.said; vdRender(); vdSay(t('Which customer?'), raw); vResume(); return true; }
    }
    return vdOrderLines(r, raw, '');
  }
  function vdOrderLines(r, raw, pre) {
    const msgs = pre ? [pre] : [];
    let opened = false;
    r.lines.forEach(l => {
      if (l.group) { if (!opened) { opened = true; msgs.push(vdOpenCat(l.group)); } return; }
      if (l.miss) {
        const ch = (l.choices || []).map(p => p.o);
        if (!ch.length || opened) return;
        opened = true;
        if (ch.length === 1) { msgs.push(vdOpenProduct(ch[0], l.qtySet ? l.qty : null)); return; }
        msgs.push(vdShowResults(ch, '“' + l.heard + '”'));
        return;
      }
      const o = l.o, q = l.qty || 1;
      if (isB(o)) {
        if (l.row > -1 || o.r.length === 1) { msgs.push(vdAddRow(o, l.row > -1 ? l.row : 0, q)); VD.target = o; }
        else if (!opened) { opened = true; vdOpenProduct(o, q); msgs.push(t('{q} × {n}: which size?', { q: nfmt(q), n: pName(o) })); }
      } else {
        const need = (l.pick.s === '?' && o.size) || l.pick.mt === '?';
        if (!need) { msgs.push(vdAddFk(o, l.pick, q)); VD.target = o; }
        else if (!opened) { opened = true; vdOpenProduct(o); msgs.push(t('{q} × {n}: choose the size on the page', { q: nfmt(q), n: pName(o) })); }
      }
    });
    if (!msgs.length) { vdSay(t('Didn’t catch a product. Say it again, or say “open” and a range'), raw); vResume(); return true; }
    vdSay(msgs.filter(Boolean).join(' · '), raw); vResume(); return true;
  }
  // a results list from what was said (a range of products, the castor wheels, "flip spacer")
  function viewResults() {
    const list = (VD.results || []).filter(o => byId.get(o.id));
    if (!list.length) return null;
    const el = h('<section class="catv vres">' + bar(VD.resTitle || t('Products'), '<button class="ib" data-go="search" aria-label="' + esc(t('Search')) + '">' + I.search + '</button>') +
      '<div class="view__pad"><p class="hint">' + esc(cnt(list.length, 'product')) + ' · ' + esc(t('Say a number to open one')) + '</p><div class="pgrid">' + list.map((o, i) => isB(o) ? flipCard(o, Math.min(i, 8) * 40) : fkCard(o, Math.min(i, 8) * 40)).join('') + '</div></div></section>');
    el.addEventListener('click', e => {
      const card = e.target.closest('.flip');
      if (card && !e.target.closest('button,input,a,.st,[data-spec],[data-share1]')) { const o = byId.get(card.dataset.item); if (o) { buzz(); vdFocus(o); } }
    });
    const v = { el };
    v.refresh = () => { list.forEach(paintItemQuiet); v.dirty = false; };
    return v;
  }
  // Android back: the open order, the customer card, then the open product close first
  function vdBack() {
    if (VD.drawer) { vdDrawer(false); return true; }
    if (VD.custStep && vdOn()) { VD.custStep = false; vdRender(); return true; }
    return vdFocusClose();
  }
  VDH.sync = vdSync; VDH.back = vdBack; VDH.results = viewResults; VDH.focus = vdFocus; VDH.num = () => { if (vdOn()) setTimeout(vdNumber, 520); };

  /* ---- the mic button: bottom corner, above the tabs, where the thumb is ---- */
  const vfab = h('<button id="vfab" class="vfab" aria-label="' + esc(t('Order by voice')) + '">' + MIC + '<span class="vfab__l">' + esc(t('Order by voice')) + '</span></button>');
  document.body.appendChild(vfab);
  vfab.addEventListener('click', () => { buzz(); openVoice(); });
  if (store.get('voice-seen', 0) < 3) { vfab.classList.add('is-wide'); setTimeout(() => vfab.classList.remove('is-wide'), 4200); store.set('voice-seen', store.get('voice-seen', 0) + 1); }
  vFab = function () {
    const v = top(), r = v && v.route || '';
    const on = (tab === 'home' && !/^search|^settings/.test(r)) || (tab === 'cart' && r === 'cart');
    document.body.classList.toggle('has-vfab', on && !V.inline && !selecting && !SEL.size && $('#sheet').hidden && !$('.pfx'));
  };
  // the mic inside a search box
  document.addEventListener('click',e=>{
    const m=e.target.closest('[data-voice]');if(!m)return;
    e.preventDefault();e.stopPropagation();if(busy)return;buzz();
    if(V.inline)vEndSession();
    if(!m.closest('.sfield'))go('search',{instant:true});
    const inp=$('.sfield input',top().el);if(inp){inp.blur();openVoice(inp);}
  },true);
  vFab();
  // the sheet closes (tap outside, drag down, Back) or another sheet takes its place: stop listening
  vOnClose = function () { if(V.inline)return; V.open = false; $('#sheet').classList.remove('sheet--voice'); V.forSearch = null; if (V.phase === 'listen' || V.phase === 'error' || V.phase === 'type') { vCancel(); V.phase = V.lines.length || V.cust ? 'review' : 'idle'; } };
  })();

  /* ================= zoom (pinch, drag, double-tap) ================= */
  let zs = 1, zx = 0, zy = 0;
  const zimg = $('#zoom .zoom__img img');
  $('.zoom__hint').textContent = t('Pinch or double-tap to zoom');
  function zoom(src) {
    const z = $('#zoom'); zimg.src = src; zs = 1; zx = 0; zy = 0; apply();
    const wm = $('.wm', z); if (BR.wm) wm.src = BR.wm;
    wm.hidden = !BR.wm || src.indexOf(IMG) !== 0;   // the Fakhri Tools mark only on Fakhri Tools photos in the Fakhri Tools branch
    z.hidden = false; $('.zoom__hint', z).style.opacity = 1;
    setTimeout(() => { $('.zoom__hint', z).style.opacity = 0; }, 2200);
    if (!reduce) z.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  function closeZoom() { const z = $('#zoom'); if (reduce) { z.hidden = true; return; } z.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).onfinish = () => { z.hidden = true; }; }
  function apply() { zimg.style.transformOrigin = 'center'; zimg.style.transform = 'translate(' + zx + 'px,' + zy + 'px) scale(' + zs + ')'; }
  (() => {
    const z = $('#zoom'); const pts = new Map(); let d0 = 0, s0 = 1, last = 0, px = 0, py = 0;
    z.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeZoom(); });
    z.addEventListener('pointerdown', e => { if (e.target.closest('[data-close]')) return; z.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); s0 = zs; }
      if (pts.size === 1) { const now = Date.now(); if (now - last < 300) { zs = zs > 1.2 ? 1 : 2.6; if (zs === 1) { zx = 0; zy = 0; } zimg.style.transition = 'transform .35s cubic-bezier(.16,1,.3,1)'; apply(); setTimeout(() => { zimg.style.transition = ''; }, 360); } last = now; px = e.clientX; py = e.clientY; }
    });
    z.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; zs = Math.max(1, Math.min(5, s0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / d0)); apply(); }
      else if (pts.size === 1 && zs > 1) { zx += e.clientX - px; zy += e.clientY - py; px = e.clientX; py = e.clientY; apply(); }
    });
    const up = e => { pts.delete(e.pointerId); if (zs <= 1.02) { zs = 1; zx = 0; zy = 0; apply(); } };
    z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up);
  })();

  /* ================= online / updates (Fakhri Tools list) ================= */
  function reloadKeepingPlace() { saveRoutes(); try { sessionStorage.setItem('ft-reload', '1'); } catch (e) {} location.reload(); }
  let asked = false;
  window.FT = {
    back,
    brand: brandId,
    pdfData: id => { const x = getOrders().find(z => z.id === id); return x ? pdfData(x) : null; },   // used by the automated test
    orderText: id => { const x = getOrders().find(z => z.id === id); return x ? orderText(x) : null; },
    top: () => { const v = top(); return v ? v.el : null; },
    onSync(r) {
      const cb = $('#catBox'); if (cb) cb.innerHTML = catalogueBox();
      if (ROWS) return;   // the website's list is not used in this branch
      if (r === 'updated' || r === 'updated-partial') toast(t('New products from the shop are ready'), t('Refresh'), reloadKeepingPlace, 12000);
      else if (r === 'same' && asked) toast(t('You already have the newest list'));
      else if (r === 'offline') toast(t('No internet. The saved catalogue still works.'));
      else if (r === 'failed' && asked) toast(t('Could not reach the website. Try again later.'));
      asked = false;
    }
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('#syncBtn'); if (!b) return;
    b.innerHTML = '<span class="spin"></span>' + esc(t('Checking…'));
    if (!N || !N.syncNow) { reloadKeepingPlace(); return; }
    asked = true; N.syncNow();
  });
  // keyboard up (the page gets much shorter): hide the tab bar so the form has room
  let tallest = innerHeight, wide = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth !== wide) { wide = innerWidth; tallest = innerHeight; }
    tallest = Math.max(tallest, innerHeight);
    document.body.classList.toggle('is-typing', innerHeight < tallest * .78);
  });

  /* ================= start ================= */
  updateBadge();
  let restore = null;
  try { if (sessionStorage.getItem('ft-reload')) { restore = JSON.parse(sessionStorage.getItem('ft-routes') || 'null'); sessionStorage.removeItem('ft-reload'); } } catch (e) {}
  if (restore && restore.st && restore.brand === brandId) {
    TABS.forEach(tb => (restore.st[tb] || []).forEach(r => { tab = tb; try { const v = build(r); stage.appendChild(v.el); stacks[tb].push(v); show(v, false); } catch (e) {} }));
    tab = restore.tab && stacks[restore.tab] && stacks[restore.tab].length ? restore.tab : 'home';
    if (!stacks.home.length) { const v = build('home'); stage.appendChild(v.el); stacks.home.push(v); show(v, false); }
    const t0 = tab; tab = ''; switchTab(t0);
    const s = $('#splash'); if (s) s.remove(); document.body.classList.remove('is-booting');
  } else {
    const hv = build('home'); stage.appendChild(hv.el); stacks.home.push(hv); show(hv, true);
    $('#tabInk').style.transform = 'translateX(0)';
    let wantTab = ''; try { wantTab = sessionStorage.getItem('ft-tab') || ''; sessionStorage.removeItem('ft-tab'); } catch (e) {}
    if (!wantTab && ROLE === 'warehouse') wantTab = 'wh';   // warehouse staff start on their big Stock buttons, not the catalogue
    if (wantTab && wantTab !== 'home' && TABS.indexOf(wantTab) > -1) switchTab(wantTab);
    splash();
  }

  // opening: the branch's logo on its own colour, then the app rises into place
  function splash() {
    const s = $('#splash');
    if (!s) return;
    $('.sp__logo', s).src = brandId === 'fakhri' ? fkLogo() : BR.logo;
    if (reduce) { s.remove(); document.body.classList.remove('is-booting'); return; }
    const ease = 'cubic-bezier(.16,1,.3,1)';
    $('.sp__logo', s).animate([{ opacity: 0, transform: 'scale(.86)' }, { opacity: 1, transform: 'none' }], { duration: 700, easing: ease, fill: 'forwards' });
    $('.sp__bar i', s).animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 900, delay: 150, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' });
    setTimeout(() => {
      document.body.classList.remove('is-booting');
      s.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease-in', fill: 'forwards' }).onfinish = () => s.remove();
    }, 1150);
  }
})();
