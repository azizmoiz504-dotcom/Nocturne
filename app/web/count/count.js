/* BAM Stock Count: the storekeeper's tablet app (Bait Al Maqdis warehouse, Building Materials only).
   The storekeeper picks a product and its size, picks the rack and the shelf, and types how many are on that shelf.
   After "Are you sure?" the count is locked: it can never be changed on the tablet. One product on two shelves is two
   counts; its total is their sum. Everything is kept on the tablet (localStorage) and goes out as one file (Send). */
(function () {
  'use strict';
  const D = window.BAM_DATA || { cats: [] };
  const PL = window.BAM_PLACES || null;
  const N = window.FTNative || null;
  const HAS3D = !!(window.FT_WH3D && PL && PL.shelves);   // the v7 3D pack: empty racks and the count mode
  const APPV = '1.0';
  const $ = (q, el) => (el || document).querySelector(q);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const nf = n => Number(n || 0).toLocaleString('en-US');

  /* ---------------- saved state ---------------- */
  const KEY = 'bam-count-v1';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const S = load() || {};
  S.recs = S.recs || []; S.packs = S.packs || {}; S.seq = S.seq || 0; S.levels = S.levels || {}; S.lang = S.lang || ''; S.sent = S.sent || 0; S.sentN = S.sentN || 0;
  if (!S.dev) S.dev = (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).slice(-8);
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast(t('The tablet is full. Send the file now.'), 6000); }
  }

  /* ---------------- words ---------------- */
  // English is the key; Arabic, Hindi and Urdu for staff who read those better
  const W = {
    'Who is counting?': ['من يقوم بالعد؟', 'कौन गिनती कर रहा है?', 'کون گنتی کر رہا ہے؟'],
    'Your name': ['اسمك', 'आपका नाम', 'آپ کا نام'],
    'Start': ['ابدأ', 'शुरू करें', 'شروع کریں'],
    'Hello': ['مرحبا', 'नमस्ते', 'السلام علیکم'],
    'Storekeeper': ['أمين المخزن', 'स्टोरकीपर', 'اسٹور کیپر'],
    'Count stock': ['عد المخزون', 'स्टॉक गिनें', 'اسٹاک گنیں'],
    'Pick a product, then its shelf': ['اختر المنتج ثم الرف', 'सामान चुनें, फिर उसकी शेल्फ', 'سامان چنیں، پھر اس کا شیلف'],
    'Count in 3D': ['العد في الخريطة ثلاثية الأبعاد', '3D में गिनें', '3D میں گنیں'],
    'Tap a rack, then a shelf': ['اضغط على الرف ثم الطابق', 'रैक दबाएँ, फिर शेल्फ', 'ریک دبائیں، پھر شیلف'],
    'What I counted': ['ما قمت بعده', 'मैंने क्या गिना', 'میں نے کیا گنا'],
    'Send the file': ['أرسل الملف', 'फ़ाइल भेजें', 'فائل بھیجیں'],
    'On WhatsApp, to the office': ['على واتساب إلى المكتب', 'व्हाट्सऐप पर, ऑफ़िस को', 'واٹس ایپ پر، دفتر کو'],
    'Products': ['المنتجات', 'सामान', 'سامان'],
    'Shelves': ['الرفوف', 'शेल्फ', 'شیلف'],
    'Pieces': ['القطع', 'पीस', 'پیس'],
    '{n} new counts not sent yet': ['{n} عدّ جديد لم يُرسل بعد', '{n} नई गिनती अभी नहीं भेजी', '{n} نئی گنتی ابھی نہیں بھیجی'],
    'Everything is sent': ['تم إرسال كل شيء', 'सब भेज दिया गया', 'سب بھیج دیا گیا'],
    'Find a product': ['ابحث عن منتج', 'सामान ढूँढें', 'سامان تلاش کریں'],
    'Name, code or size': ['الاسم أو الرمز أو المقاس', 'नाम, कोड या साइज़', 'نام، کوڈ یا سائز'],
    'Groups': ['المجموعات', 'समूह', 'گروپ'],
    'Nothing found': ['لا يوجد شيء', 'कुछ नहीं मिला', 'کچھ نہیں ملا'],
    'Which size?': ['أي مقاس؟', 'कौन सा साइज़?', 'کون سا سائز؟'],
    'Not counted': ['لم يُعد', 'नहीं गिना', 'نہیں گنا'],
    'Counted {n}': ['تم العد {n}', 'गिना {n}', 'گنا {n}'],
    '{n} shelves': ['{n} رفوف', '{n} शेल्फ', '{n} شیلف'],
    'Where is it?': ['أين هو؟', 'यह कहाँ है?', 'یہ کہاں ہے؟'],
    'Same shelf as before': ['نفس الرف السابق', 'पहले वाली शेल्फ', 'پہلے والا شیلف'],
    'Ground floor': ['الطابق الأرضي', 'ग्राउंड फ़्लोर', 'گراؤنڈ فلور'],
    'Upstairs': ['الطابق العلوي', 'ऊपर', 'اوپر'],
    'Which shelf?': ['أي رف؟', 'कौन सी शेल्फ?', 'کون سا شیلف؟'],
    'Shelf {n}': ['الرف {n}', 'शेल्फ {n}', 'شیلف {n}'],
    'Left': ['يسار', 'बाएँ', 'بائیں'],
    'Middle': ['وسط', 'बीच', 'درمیان'],
    'Right': ['يمين', 'दाएँ', 'دائیں'],
    'Add a shelf': ['أضف رفاً', 'शेल्फ जोड़ें', 'شیلف شامل کریں'],
    'This rack has {n} shelves': ['هذا الحامل فيه {n} رفوف', 'इस रैक में {n} शेल्फ हैं', 'اس ریک میں {n} شیلف ہیں'],
    'Already counted here: {n}. It cannot be changed.': ['تم العد هنا: {n}. لا يمكن تغييره.', 'यहाँ पहले ही गिना: {n}। बदल नहीं सकते।', 'یہاں پہلے ہی گنا: {n}۔ بدل نہیں سکتے۔'],
    'How many are on this shelf?': ['كم العدد على هذا الرف؟', 'इस शेल्फ पर कितने हैं?', 'اس شیلف پر کتنے ہیں؟'],
    'Count them all, then type the number': ['عدّها كلها ثم اكتب الرقم', 'सब गिनें, फिर नंबर लिखें', 'سب گنیں، پھر نمبر لکھیں'],
    'Next': ['التالي', 'आगे', 'آگے'],
    'Are you sure?': ['هل أنت متأكد؟', 'क्या आप पक्का हैं?', 'کیا آپ کو یقین ہے؟'],
    'After this it cannot be changed.': ['بعد هذا لا يمكن تغييره.', 'इसके बाद बदल नहीं सकते।', 'اس کے بعد بدل نہیں سکتے۔'],
    'Yes, lock it': ['نعم، اقفله', 'हाँ, लॉक करें', 'ہاں، لاک کریں'],
    'No, go back': ['لا، ارجع', 'नहीं, वापस', 'نہیں، واپس'],
    'Saved and locked': ['تم الحفظ والقفل', 'सेव और लॉक हो गया', 'محفوظ اور لاک ہو گیا'],
    'Locked': ['مقفل', 'लॉक', 'لاک'],
    'Total': ['المجموع', 'कुल', 'کل'],
    'Nothing counted yet': ['لم يتم عد شيء بعد', 'अभी कुछ नहीं गिना', 'ابھی کچھ نہیں گنا'],
    'Search what you counted': ['ابحث فيما عددته', 'जो गिना उसमें खोजें', 'جو گنا اس میں تلاش کریں'],
    'Send': ['أرسل', 'भेजें', 'بھیجیں'],
    'The file has all your counts. Send it to the office on WhatsApp.': ['الملف فيه كل ما عددته. أرسله إلى المكتب على واتساب.', 'फ़ाइल में आपकी सारी गिनती है। इसे व्हाट्सऐप पर ऑफ़िस भेजें।', 'فائل میں آپ کی ساری گنتی ہے۔ اسے واٹس ایپ پر دفتر بھیجیں۔'],
    'Last sent': ['آخر إرسال', 'आख़िरी बार भेजा', 'آخری بار بھیجا'],
    'Change the blocks': ['غيّر الخانات', 'खाने बदलें', 'خانے بدلیں'],
    'Choose several blocks': ['اختر عدة خانات', 'कई खाने चुनें', 'کئی خانے چنیں'],
    'Tap every block this product is on': ['اضغط على كل خانة فيها هذا المنتج', 'हर वह खाना दबाएं जिसमें यह सामान है', 'ہر وہ خانہ دبائیں جس میں یہ سامان ہے'],
    'Next: {n} blocks': ['التالي: {n} خانات', 'आगे: {n} खाने', 'آگے: {n} خانے'],
    'Cancel': ['إلغاء', 'रद्द करें', 'منسوخ کریں'],
    '{n} blocks': ['{n} خانات', '{n} खाने', '{n} خانے'],
    'How many on all {n} blocks together?': ['كم العدد في كل الخانات الـ{n} معاً؟', 'सभी {n} खानों में कुल कितने?', 'تمام {n} خانوں میں کل کتنے؟'],
    'One number for all of them': ['رقم واحد لها كلها', 'सबके लिए एक ही संख्या', 'سب کے لیے ایک ہی نمبر'],
    'Remove the top shelf': ['احذف الرف العلوي', 'सबसे ऊपर का शेल्फ हटाएं', 'سب سے اوپر کا شیلف ہٹائیں'],
    'Remove shelf {n}?': ['حذف الرف {n}؟', 'शेल्फ {n} हटाएं?', 'شیلف {n} ہٹائیں؟'],
    'It is empty. Nothing counted is lost.': ['إنه فارغ. لا يضيع أي عد.', 'यह खाली है। कोई गिनती नहीं जाएगी।', 'یہ خالی ہے۔ کوئی گنتی ضائع نہیں ہوگی۔'],
    'Yes, remove it': ['نعم، احذفه', 'हाँ, हटाएं', 'ہاں، ہٹائیں'],
    'Stock count': ['جرد المخزون', 'स्टॉक गिनती', 'اسٹاک گنتی'],
    'Not saved: {n}. Count again.': ['لم يُحفظ: {n}. عُدّ مرة أخرى.', 'सेव नहीं हुआ: {n}। फिर से गिनें।', 'محفوظ نہیں ہوا: {n}۔ دوبارہ گنیں۔'],
    'Never': ['أبداً', 'कभी नहीं', 'کبھی نہیں'],
    'Change': ['تغيير', 'बदलें', 'بدلیں'],
    'Language': ['اللغة', 'भाषा', 'زبان'],
    'Back': ['رجوع', 'पीछे', 'پیچھے'],
    'Type a number': ['اكتب رقماً', 'नंबर लिखें', 'نمبر لکھیں'],
    'No rack plan in this app': ['لا توجد خريطة رفوف في هذا التطبيق', 'इस ऐप में रैक प्लान नहीं है', 'اس ایپ میں ریک پلان نہیں ہے'],
    'Send the file every evening, so nothing is lost.': ['أرسل الملف كل مساء حتى لا يضيع شيء.', 'हर शाम फ़ाइल भेजें, ताकि कुछ न खोए।', 'ہر شام فائل بھیجیں، تاکہ کچھ ضائع نہ ہو۔'],
    'The tablet is full. Send the file now.': ['الجهاز ممتلئ. أرسل الملف الآن.', 'टैबलेट भर गया। अभी फ़ाइल भेजें।', 'ٹیبلٹ بھر گیا۔ ابھی فائل بھیجیں۔'],
    'Rack {r}': ['الحامل {r}', 'रैक {r}', 'ریک {r}'],
    'pcs': ['قطعة', 'पीस', 'پیس'],
    'Dozen': ['دزينة', 'दर्जन', 'درجن'], 'Pair': ['زوج', 'जोड़ी', 'جوڑی'], 'Packet': ['باكيت', 'पैकेट', 'پیکٹ'], 'Box': ['علبة', 'डिब्बा', 'ڈبہ'],
    'Carton': ['كرتون', 'कार्टन', 'کارٹن'], 'Bag': ['كيس', 'बोरी', 'بوری'], 'Bundle': ['ربطة', 'बंडल', 'بنڈل'], 'Pieces': ['قطع', 'पीस', 'پیس'],
    'kg': ['كغ', 'किलो', 'کلو'], 'roll': ['لفة', 'रोल', 'رول'], 'box': ['علبة', 'डिब्बा', 'ڈبہ'],
    'How many {u} in one {p}?': ['كم {u} في {p} واحد؟', 'एक {p} में कितने {u}?', 'ایک {p} میں کتنے {u}؟'],
    'Open one and count it. The app remembers it for this product.': ['افتح واحداً وعدّه. التطبيق يتذكره لهذا المنتج.', 'एक खोलकर गिनें। ऐप इस सामान के लिए याद रखेगा।', 'ایک کھول کر گنیں۔ ایپ اس سامان کے لیے یاد رکھے گی۔'],
    '1 {p} = {n} {u}': ['1 {p} = {n} {u}', '1 {p} = {n} {u}', '1 {p} = {n} {u}'],
    'Count in': ['العد بـ', 'किसमें गिनें', 'کس میں گنیں'],
    'Too many: at most {n}': ['كثير جداً: الحد الأقصى {n}', 'बहुत ज़्यादा: अधिकतम {n}', 'بہت زیادہ: زیادہ سے زیادہ {n}'],
    'Type a whole number from 2 to 9999': ['اكتب رقماً صحيحاً من 2 إلى 9999', '2 से 9999 तक पूरी संख्या लिखें', '2 سے 9999 تک پورا نمبر لکھیں'],
    'Save': ['حفظ', 'सेव करें', 'محفوظ کریں'],
    'Add this shelf?': ['إضافة هذا الرف؟', 'यह शेल्फ जोड़ें?', 'یہ شیلف شامل کریں؟'],
    'Yes, add it': ['نعم، أضفه', 'हाँ, जोड़ें', 'ہاں، شامل کریں'],
    'Counted on this shelf': ['تم العد على هذا الرف', 'इस शेल्फ पर गिना', 'اس شیلف پر گنا'],
    'Same as before': ['كالسابق', 'पहले जैसा', 'پہلے جیسا'],
    'Saved': ['تم الحفظ', 'सेव हो गया', 'محفوظ ہو گیا'],
    '{n} products counted on this tablet': ['{n} منتج تم عده على هذا الجهاز', 'इस टैबलेट पर {n} सामान गिने गए', 'اس ٹیبلٹ پر {n} سامان گنے گئے'],
    'Building Materials': ['مواد البناء', 'बिल्डिंग मटीरियल', 'بلڈنگ میٹریل'],
    'Count a rack': ['عد رفاً', 'एक रैक गिनें', 'ایک ریک گنیں'],
    'Stand at the rack, count shelf by shelf': ['قف عند الحامل وعد رفاً رفاً', 'रैक के पास खड़े होकर शेल्फ-दर-शेल्फ गिनें', 'ریک کے پاس کھڑے ہو کر شیلف بہ شیلف گنیں'],
    'Which rack?': ['أي حامل؟', 'कौन सा रैक?', 'کون سا ریک؟'],
    'What is on this shelf?': ['ماذا يوجد على هذا الرف؟', 'इस शेल्फ पर क्या है?', 'اس شیلف پر کیا ہے؟'],
    'On this shelf': ['على هذا الرف', 'इस शेल्फ पर', 'اس شیلف پر'],
    'That is a lot: {n}': ['هذا عدد كبير: {n}', 'यह बहुत ज़्यादा है: {n}', 'یہ بہت زیادہ ہے: {n}'],
    'Count again to be sure. Is {n} right?': ['عدّ مرة أخرى للتأكد. هل {n} صحيح؟', 'पक्का करने के लिए फिर गिनें। क्या {n} सही है?', 'یقین کے لیے دوبارہ گنیں۔ کیا {n} صحیح ہے؟'],
    'Yes, it is right': ['نعم، صحيح', 'हाँ, सही है', 'ہاں، صحیح ہے'],
    'Leave without saving?': ['الخروج بدون حفظ؟', 'बिना सेव किए छोड़ें?', 'بغیر محفوظ کیے چھوڑیں؟'],
    'The number you typed is not saved.': ['الرقم الذي كتبته لم يُحفظ.', 'आपका लिखा नंबर सेव नहीं हुआ।', 'آپ کا لکھا نمبر محفوظ نہیں ہوا۔'],
    'Stay': ['ابقَ', 'रुकें', 'رکیں'],
    'Leave': ['اخرج', 'छोड़ें', 'چھوڑیں'],
    'Safety copy saved in Downloads': ['تم حفظ نسخة احتياطية في التنزيلات', 'सेफ़्टी कॉपी डाउनलोड में सेव हुई', 'حفاظتی کاپی ڈاؤن لوڈ میں محفوظ ہو گئی'],
    'Safety copy': ['نسخة احتياطية', 'सेफ़्टी कॉपी', 'حفاظتی کاپی']
  };
  const LANGS = [['en', 'English'], ['ar', 'العربية'], ['hi', 'हिन्दी'], ['ur', 'اردو']];
  const li = () => ({ ar: 0, hi: 1, ur: 2 })[S.lang];
  function t(k, v) {
    const i = li(); let s = i == null ? k : ((W[k] && W[k][i]) || k);
    if (v) Object.keys(v).forEach(x => { s = s.split('{' + x + '}').join(String(v[x])); });
    return s;
  }
  function setLang(l) {
    S.lang = l; save();
    document.documentElement.lang = l || 'en';
    document.documentElement.dir = (l === 'ar' || l === 'ur') ? 'rtl' : 'ltr';
  }
  const ttsLang = () => ({ ar: 'ar', hi: 'hi', ur: 'ur' })[S.lang] || 'en';
  // what to say: a string, or a function that builds it in the language asked (so Urdu can be said in Hindi when there is no Urdu voice)
  const sayIn = (x, l) => { if (typeof x !== 'function') return String(x); const was = S.lang; S.lang = l; try { return String(x()); } finally { S.lang = was; } };
  function speak(x) {
    try {
      if (N && N.speak) { N.speak(sayIn(x, S.lang), ttsLang()); return; }
      if (!window.speechSynthesis) return;
      const v = pickVoice(ttsLang()), l = v ? v.l : ttsLang(), u = new SpeechSynthesisUtterance(sayIn(x, l === 'en' ? '' : l));
      u.lang = v ? v.v.lang : l; if (v) u.voice = v.v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) { /* no voice on this tablet */ }
  }
  // the voice for a language; spoken Urdu and Hindi are close, so with no Urdu voice (most computers) Urdu is said with the Hindi one
  function pickVoice(l) {
    const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [], of = x => vs.filter(v => String(v.lang).toLowerCase().replace('_', '-').indexOf(x) === 0)[0];
    if (!vs.length) return null;
    const want = l === 'ur' ? ['ur', 'hi'] : [l];
    for (let i = 0; i < want.length; i++) { const v = of(want[i]); if (v) return { v, l: want[i] }; }
    return null;
  }
  try { if (window.speechSynthesis) speechSynthesis.getVoices(); } catch (e) { /* none */ }
  function buzz() { try { if (N && N.vibrate) N.vibrate(); else if (navigator.vibrate) navigator.vibrate(15); } catch (e) { /* none */ } }

  /* ---------------- the product list (Building Materials) ---------------- */
  // one row per size; the key is the main app's: "bam:<code>" when the code is used once, else "bam:<cat>|<name>|<size>"
  const codeN = {};
  D.cats.forEach(c => c.secs.forEach(s => s.items.forEach(it => (it.r || []).forEach(r => { if (r[0]) codeN[r[0]] = (codeN[r[0]] || 0) + 1; }))));
  const ROWS = [], PRODS = [], BYKEY = {};
  D.cats.forEach(c => c.secs.forEach(s => s.items.forEach(it => {
    const p = { cat: c.id, catName: c.name, sec: s.n, name: it.n, img: it.img || '', rows: [] };
    (it.r && it.r.length ? it.r : [[null, null]]).forEach(r => {
      const code = r[0] || '', size = r[1] || '';
      const key = code && codeN[code] === 1 ? 'bam:' + code : 'bam:' + c.id + '|' + it.n + '|' + size;
      if (BYKEY[key]) return;
      const row = { key, code, size, p };
      p.rows.push(row); ROWS.push(row); BYKEY[key] = row;
    });
    if (p.rows.length) PRODS.push(p);
  })));
  const unitOf = row => { const s = (row.size + ' ' + row.p.name).toUpperCase(); return /\bROLLS?\b/.test(s) ? 'roll' : /\bBOX(ES)?\b/.test(s) ? 'box' : /\bKGS?\b/.test(row.size.toUpperCase()) ? 'kg' : 'pcs'; };
  const img = src => src ? 'bam/' + src : '';
  // packs: counted in packets, dozens... and kept in the product's own unit (qty = n x per). Dozen and pair are fixed;
  // packet, box, carton, bag and bundle differ by product: the storekeeper counts one the first time (S.packs)
  const FIXED = { dozen: 12, pair: 2 };
  const PACKW = { dozen: 'Dozen', pair: 'Pair', packet: 'Packet', box: 'Box', carton: 'Carton', bag: 'Bag', bundle: 'Bundle' };
  const packsFor = row => { const b = unitOf(row); return (b === 'pcs' ? ['dozen', 'pair', 'packet', 'box', 'carton', 'bag', 'bundle'] : ['packet', 'box', 'carton', 'bag', 'bundle']).filter(u => u !== b); };
  // the tablet's own size first, else the size the office set (bam/packs.js), so both apps start from the same number
  const perOf = (key, u) => FIXED[u] || (S.packs[key] || {})[u] || ((window.BAM_PACKS || {})[key] || {})[u] || 0;
  const baseWord = row => t(unitOf(row));
  const packText = (pk, row) => pk ? nf(pk.n) + ' ' + t(PACKW[pk.u]) + ' (' + nf(pk.n * pk.per) + ' ' + baseWord(row) + ')' : '';

  /* ---------------- racks and shelves ---------------- */
  // from the 3D plan: racks (with closed ones left out) and every shelf place, shelf 1 the lowest
  const RACKS = [], SPOTS = {}, RACKSPOTS = {};
  if (PL) {
    Object.keys(PL.racks || {}).forEach(id => { const r = PL.racks[id]; if (!r.closed) RACKS.push({ id, short: r.short || id, name: r.name || id, floor: r.floor || 'G' }); });
    Object.keys(PL.spots || {}).forEach(id => {
      const s = PL.spots[id]; SPOTS[id] = s;
      const rid = (s.floor || 'G') + '-' + s.rack;
      (RACKSPOTS[rid] = RACKSPOTS[rid] || []).push(id);
    });
    const num = s => { const m = /^(\d+)([A-Z]*)(\d*)$/.exec(s); return m ? [+m[1], m[2], +(m[3] || 0)] : [999, s, 0]; };
    RACKS.sort((a, b) => { const x = num(a.short), y = num(b.short); return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) || x[2] - y[2]; });
  }
  const POSW = { L: 'Left', M: 'Middle', R: 'Right' };
  const rackOf = id => RACKS.filter(r => r.id === id)[0];
  // how many shelves a rack has: 4 at the start (the plan's "shelves"), more when the storekeeper adds some, up to 6;
  // saved by rack id ("G-3B"), the same key the 3D page uses
  const MAXLV = (PL && +PL.maxShelves) || 6, STARTLV = (PL && +PL.shelves) || 4;
  Object.keys(S.levels).forEach(k => { if (!/^[GU]-/.test(k)) { const r = RACKS.filter(x => x.short === k)[0]; if (r && !S.levels[r.id]) S.levels[r.id] = S.levels[k]; delete S.levels[k]; } });
  // the highest shelf of this rack that holds a count (it can never be removed)
  const usedLv = rid => S.recs.reduce((m, x) => blocksOf(x).reduce((mm, b) => rackIdOf(b) === rid ? Math.max(mm, spotParts(b).shelf) : mm, m), 0);
  function levelsOf(rid) {
    const set = S.levels[rid] != null ? +S.levels[rid] : STARTLV;
    return Math.min(MAXLV, Math.max(set || STARTLV, usedLv(rid), 1));
  }
  function posOf(rid) {
    const ps = {}; (RACKSPOTS[rid] || []).forEach(id => { ps[SPOTS[id].pos || 'L'] = 1; });
    const out = ['L', 'M', 'R'].filter(p => ps[p]); return out.length ? out : ['L'];
  }
  const spotId = (rid, lvl, pos) => rid + '-' + lvl + '-' + pos;
  function spotLabel(s) {
    const sp = SPOTS[s]; if (sp && sp.label && !li()) return sp.label;
    const m = /^([GU])-(.+)-(\d+)-([LMR])$/.exec(s); if (!m) return s;
    const r = rackOf(m[1] + '-' + m[2]);
    return t('Rack {r}', { r: r ? r.short : m[2] }) + ' · ' + t('Shelf {n}', { n: m[3] }) + ' · ' + t(POSW[m[4]]);
  }
  const spotParts = s => { const m = /^([GU])-(.+)-(\d+)-([LMR])$/.exec(s) || []; return { floor: m[1] || '', rack: m[2] || '', shelf: +m[3] || 0, pos: m[4] || '' }; };

  /* ---------------- counts ---------------- */
  const recsOf = key => S.recs.filter(r => r.key === key);
  const totalOf = key => recsOf(key).reduce((n, r) => n + r.qty, 0);
  // the blocks a count covers: ss (one rack; s is the first of them), or just s for a count saved before 1.4
  const blocksOf = r => (r.ss && r.ss.length ? r.ss : [r.s]);
  const covers = (r, s) => blocksOf(r).indexOf(s) > -1;
  const at = (key, s) => S.recs.filter(r => r.key === key && covers(r, s))[0];
  const onSpot = s => S.recs.filter(r => covers(r, s));
  const rackIdOf = s => String(s).split('-').slice(0, 2).join('-');
  function blocksLabel(ss) {
    if (!ss || ss.length < 2) return spotLabel(ss ? ss[0] : '');
    const r = rackOf(rackIdOf(ss[0]));
    return t('Rack {r}', { r: r ? r.short : rackIdOf(ss[0]).slice(2) }) + ' · ' + t('{n} blocks', { n: ss.length }) + ': ' +
      ss.map(x => { const q = spotParts(x); return t('Shelf {n}', { n: q.shelf }) + ' ' + t(POSW[q.pos]); }).join(', ');
  }
  function lock(row, s, qty, from, ss, pack) {
    ss = (ss && ss.length ? ss : [s]).map(String).filter((x, i, a) => a.indexOf(x) === i);
    s = ss[0];
    if (ss.some(x => !/^[GU]-.+-\d+-[LMR]$/.test(x) || rackIdOf(x) !== rackIdOf(s))) return null;   // real blocks, all in one rack
    if (ss.some(x => at(row.key, x))) return null;   // one count per product per block, ever
    qty = +qty; if (!(qty >= 1 && qty <= 99999 && Math.floor(qty) === qty)) return null;
    if (pack && !(PACKW[pack.u] && pack.n >= 1 && pack.per >= 1 && pack.n * pack.per === qty)) return null;   // a pack always adds up
    S.seq += 1;
    const sp = spotParts(s), now = Date.now();
    const r = { id: S.dev + '-' + S.seq, key: row.key, code: row.code, cat: row.p.cat, name: row.p.name, size: row.size, unit: unitOf(row),
      s, ss, rack: sp.rack, shelf: sp.shelf, pos: sp.pos, place: ss.length > 1 ? blocksLabel(ss) : (SPOTS[s] && SPOTS[s].label) || s, qty, at: now, by: S.name, device: S.dev, from: from || 'list' };
    if (pack) r.pack = { u: pack.u, n: pack.n, per: pack.per };
    S.recs.push(r); S.last = s; save();
    if (S.recs.length - (S.bakN || 0) >= 25) backup();
    return r;
  }

  /* ---------------- the file ---------------- */
  const iso = ms => new Date(ms).toISOString();
  function fileData() {
    const recs = S.recs.map(r => ({ id: r.id, key: r.key, code: r.code, cat: r.cat, name: r.name, size: r.size, unit: r.unit, s: r.s, ss: blocksOf(r), rack: r.rack, shelf: r.shelf, pos: r.pos, place: r.place, qty: r.qty, pack: r.pack || undefined, counted_at: iso(r.at), counted_by: r.by, device: r.device, via: r.from }));
    const items = {}, order = [];
    S.recs.forEach(r => {
      let it = items[r.key];
      if (!it) { it = items[r.key] = { key: r.key, code: r.code, cat: r.cat, name: r.name, size: r.size, unit: r.unit, qty: 0, final: true, counted_at: '', counted_by: r.by, places: [] }; order.push(r.key); }
      it.qty += r.qty; it.places.push({ rack: r.rack, shelf: r.shelf, pos: r.pos, s: r.s, ss: blocksOf(r), qty: r.qty, pack: r.pack || undefined });
      if (!it.counted_at || iso(r.at) > it.counted_at) { it.counted_at = iso(r.at); it.counted_by = r.by; }
    });
    const qty = S.recs.reduce((n, r) => n + r.qty, 0);
    return { kind: 'bam-stock-count', v: 1, app: APPV, device: S.dev, by: S.name, exported_at: iso(Date.now()), levels: S.levels, packs: S.packs,
      records: recs, items: order.map(k => items[k]), check: { records: recs.length, items: order.length, qty } };
  }
  // a safety copy in the tablet's Downloads every 25 counts and once a day: it stays if the app's data is cleared
  function fname(kind) {
    const d = new Date(), p2 = n => String(n).padStart(2, '0');
    const who = String(S.name || 'storekeeper').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'storekeeper';
    return kind + '-' + d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()) + '-' + who + '.json';
  }
  function backup() {
    if (!S.recs.length || !(N && N.saveDownload)) return false;
    let where = '';
    try { where = N.saveDownload(b64(JSON.stringify(fileData(), null, 1)), fname('bam-stock-backup')); } catch (e) { where = ''; }
    if (!where) return false;
    S.bak = Date.now(); S.bakN = S.recs.length; save();
    toast(t('Safety copy saved in Downloads'));
    return true;
  }
  function backupDaily() { if (S.recs.length > (S.bakN || 0) && (!S.bak || new Date(S.bak).toDateString() !== new Date().toDateString())) backup(); }
  function b64(str) { const u = unescape(encodeURIComponent(str)); return btoa(u); }
  function sendFile() {
    const data = fileData(), name = fname('bam-stock');
    const text = JSON.stringify(data, null, 1);
    const caption = 'BAM stock count · ' + (S.name || '') + ' · ' + data.check.items + ' products · ' + data.check.records + ' shelves · ' + nf(data.check.qty) + ' pcs';
    if (N && N.shareFile) N.shareFile(b64(text), name, 'application/json', caption, 'wa');
    else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
    S.sent = Date.now(); S.sentN = S.recs.length; save();
    window.FT_LAST_FILE = data;   // for the tests
    render();
  }

  /* ---------------- screens ---------------- */
  let view = { v: S.name ? 'home' : 'who' }, stack = [];
  function go(v) { stack.push(view); view = v; render(); window.scrollTo(0, 0); }
  function back() {
    if (!$('#sheet').hidden) { closeSheet(); return true; }
    if (wh) { closeWh(); return true; }
    if (view.v === 'qty' && view.n > 0) {
      openSheet('<h2 class="sure">' + esc(t('Leave without saving?')) + '</h2><p class="where">' + esc(t('The number you typed is not saved.')) + '</p><div class="two"><button class="btn btn--ghost" data-act="leave">' + esc(t('Leave')) + '</button><button class="btn btn--go" data-act="no">' + esc(t('Stay')) + '</button></div>');
      return true;
    }
    if (!stack.length) return false;
    view = stack.pop(); render(); return true;
  }
  function home() { stack = []; view = { v: 'home' }; render(); window.scrollTo(0, 0); backupDaily(); }

  const IC = {
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    say: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11"/></svg>',
    box: '<svg viewBox="0 0 24 24"><path d="M3 7l9-4 9 4v10l-9 4-9-4V7z"/><path d="M3 7l9 4 9-4M12 11v10"/></svg>',
    cube: '<svg viewBox="0 0 24 24"><path d="M12 2l9 5v10l-9 5-9-5V7l9-5z"/><path d="M12 22V12M21 7l-9 5-9-5"/></svg>',
    list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M21 3L3 10.5l7 2.5 2.5 7L21 3z"/><path d="M10 13l4-4"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></svg>',
    rack: '<svg viewBox="0 0 24 24"><path d="M4 3v18M20 3v18M4 8h16M4 13h16M4 18h16"/></svg>',
    del: '<svg viewBox="0 0 24 24"><path d="M9 6h11v12H9l-6-6 6-6z"/><path d="M12 10l4 4M16 10l-4 4"/></svg>'
  };
  const bar = (title, say) => '<header class="bar"><button class="ib" data-act="back" aria-label="' + esc(t('Back')) + '">' + IC.back + '</button><h1>' + esc(title) + '</h1>' +
    '<button class="ib ib--say" data-say="' + esc(say || title) + '" aria-label="🔊">' + IC.say + '</button></header>';
  const thumb = (src, cls) => '<span class="th ' + (cls || '') + '">' + (src ? '<img src="' + esc(img(src)) + '" alt="" loading="lazy">' : IC.box) + '</span>';
  const sizeText = row => row.size || row.code || '—';

  const viewOf = () => ({ who: vWho, home: vHome, find: vFind, cat: vCat, prod: vProd, rack: vRack, shelf: vShelf, qty: vQty, list: vList })[view.v] || vHome;
  // the speaker button: the screen's line, built again in the language it is said in
  const screenSay = () => { const d = document.createElement('div'); d.innerHTML = viewOf()(); const b = d.querySelector('[data-say]'); return b ? b.getAttribute('data-say') : ''; };
  function render() {
    const a = $('#app');
    a.innerHTML = viewOf()();
    a.className = 'v-' + view.v; document.body.classList.toggle('is-who', view.v === 'who');
    const inp = $('[data-focus]', a); if (inp) { inp.focus(); if (inp.value) inp.setSelectionRange(inp.value.length, inp.value.length); }
  }

  function vWho() {
    return '<main class="who"><div class="who__brand"><img class="who__logo" src="bam/logo.png" alt="Bait Al Maqdis"><small>' + esc(t('Stock count')) + '</small></div><div class="who__card"><h2 class="who__app">' + esc(t('Count stock')) + '</h2>' +
      '<div class="langs">' + LANGS.map(l => '<button class="chip' + ((S.lang || 'en') === l[0] ? ' is-on' : '') + '" data-lang="' + l[0] + '">' + esc(l[1]) + '</button>').join('') + '</div>' +
      '<label class="who__q" for="nm">' + esc(t('Who is counting?')) + '</label>' +
      '<input id="nm" class="field" data-name autocomplete="off" maxlength="30" placeholder="' + esc(t('Your name')) + '" value="' + esc(S.name || '') + '">' +
      '<button class="btn btn--go" data-act="start">' + esc(t('Start')) + '</button></div></main>';
  }

  function vHome() {
    const keys = {}; let pcs = 0; S.recs.forEach(r => { keys[r.key] = 1; pcs += r.qty; });
    const unsent = S.recs.length - Math.min(S.sentN, S.recs.length);
    const lastSent = S.sent ? new Date(S.sent).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : t('Never');
    return '<header class="top"><img class="logo" src="bam/logo-navy.png" alt="Bait Al Maqdis"><div class="top__who"><small>' + esc(t('Hello')) + '</small><b>' + esc(S.name) + '</b><span class="tag">' + esc(t('Storekeeper')) + '</span></div>' +
      '<button class="ib" data-act="settings" aria-label="' + esc(t('Language')) + '">' + IC.globe + '</button></header>' +
      '<div class="stats"><div><b>' + nf(Object.keys(keys).length) + '</b><small>' + esc(t('Products')) + '</small></div><div><b>' + nf(S.recs.length) + '</b><small>' + esc(t('Shelves')) + '</small></div><div><b>' + nf(pcs) + '</b><small>' + esc(t('Pieces')) + '</small></div></div>' +
      '<div class="tiles">' +
        '<button class="tile tile--count" data-act="byrack"><span class="tile__i">' + IC.rack + '</span><span><b>' + esc(t('Count a rack')) + '</b><small>' + esc(t('Stand at the rack, count shelf by shelf')) + '</small></span></button>' +
        '<button class="tile tile--find" data-act="find"><span class="tile__i">' + IC.box + '</span><span><b>' + esc(t('Find a product')) + '</b><small>' + esc(t('Pick a product, then its shelf')) + '</small></span></button>' +
        (HAS3D ? '<button class="tile tile--3d" data-act="wh"><span class="tile__i">' + IC.cube + '</span><span><b>' + esc(t('Count in 3D')) + '</b><small>' + esc(t('Tap a rack, then a shelf')) + '</small></span></button>' : '') +
        '<button class="tile" data-act="list"><span class="tile__i">' + IC.list + '</span><span><b>' + esc(t('What I counted')) + '</b><small>' + esc(t('{n} products counted on this tablet', { n: nf(Object.keys(keys).length) })) + '</small></span></button>' +
        '<button class="tile tile--send" data-act="send"' + (S.recs.length ? '' : ' disabled') + '><span class="tile__i">' + IC.send + '</span><span><b>' + esc(t('Send the file')) + '</b><small>' + esc(t('On WhatsApp, to the office')) + '</small></span></button>' +
      '</div>' +
      '<p class="sent' + (unsent >= 50 ? ' sent--bad' : unsent ? ' sent--warn' : '') + '">' + (unsent ? esc(t('{n} new counts not sent yet', { n: nf(unsent) })) + ' · ' + esc(t('Send the file every evening, so nothing is lost.')) : (S.recs.length ? esc(t('Everything is sent')) : '')) +
      '<br><small>' + esc(t('Last sent')) + ': <bdi dir="ltr">' + esc(lastSent) + '</bdi>' + (S.bak ? ' · ' + esc(t('Safety copy')) + ': <bdi dir="ltr">' + esc(new Date(S.bak).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) + '</bdi>' : '') + '</small></p>' +
      (PL ? '' : '<p class="sent sent--warn">' + esc(t('No rack plan in this app')) + '</p>');
  }

  function prodCard(p) {
    const n = p.rows.filter(r => view.s ? (view.ss || [view.s]).some(b => at(r.key, b)) : recsOf(r.key).length).length;
    return '<button class="pc" data-prod="' + PRODS.indexOf(p) + '">' + thumb(p.img) + '<span class="pc__t"><b>' + esc(p.name) + '</b><small>' + esc(p.rows.length > 1 ? p.rows.length + ' × ' + p.rows.slice(0, 3).map(sizeText).join(', ') + (p.rows.length > 3 ? '…' : '') : sizeText(p.rows[0])) + '</small></span>' +
      (n ? '<span class="done">' + IC.lock + ' ' + n + '/' + p.rows.length + '</span>' : '') + '</button>';
  }
  function search(q) {
    q = q.trim().toLowerCase(); if (!q) return [];
    const words = q.split(/\s+/);
    return PRODS.filter(p => { const hay = (p.name + ' ' + p.catName + ' ' + p.sec + ' ' + p.rows.map(r => r.code + ' ' + r.size).join(' ')).toLowerCase(); return words.every(w => hay.indexOf(w) > -1); }).slice(0, 60);
  }
  const FIRSTC = ['sgs', 'kapusi'];
  const CATORDER = D.cats.map((c, i) => i).sort((a, b) => { const ra = FIRSTC.indexOf(D.cats[a].id), rb = FIRSTC.indexOf(D.cats[b].id); return (ra < 0 ? 99 + a : ra) - (rb < 0 ? 99 + b : rb); });
  function vFind() {
    const q = view.q || '';
    const res = q ? search(q) : null;
    const ssv = view.ss || (view.s ? [view.s] : []), here = S.recs.filter(r => ssv.some(x => covers(r, x)));
    return bar(view.s ? t('What is on this shelf?') : t('Find a product')) +
      (view.s ? '<p class="where where--big">' + esc(blocksLabel(ssv)) + '</p>' + (ssv.length > 1 ? miniRack(ssv, 1) : '') + (here.length ? '<div class="already"><b class="already__h">' + esc(t('On this shelf')) + '</b>' + here.map(r => '<span>' + IC.lock + ' ' + esc(r.name + (r.size ? ' · ' + r.size : '')) + ': <b>' + nf(r.qty) + '</b></span>').join('') + '</div>' : '') : '') +
      '<div class="sbox">' + IC.search + '<input class="field" type="search" data-q autocomplete="off" placeholder="' + esc(t('Name, code or size')) + '" value="' + esc(q) + '"></div>' +
      '<div class="find-out">' + findOut(res) + '</div>';
  }
  function findOut(res) {
    if (res) return res.length ? '<div class="plist">' + res.map(prodCard).join('') + '</div>' : '<p class="empty">' + esc(t('Nothing found')) + '</p>';
    return '<h3 class="sub">' + esc(t('Groups')) + '</h3><div class="cats">' + CATORDER.map(i => D.cats[i]).map(c => '<button class="cat" data-cat="' + D.cats.indexOf(c) + '">' + thumb(c.cover, 'th--cat') + '<b>' + esc(c.name) + '</b></button>').join('') + '</div>';
  }
  function vCat() {
    const c = D.cats[view.cat];
    return bar(c.name) + ((view.ss || []).length > 1 ? '<p class="where">' + esc(blocksLabel(view.ss)) + '</p>' + miniRack(view.ss, 0) : '') + c.secs.map(s => { const ps = PRODS.filter(p => p.cat === c.id && p.sec === s.n); return ps.length ? '<h3 class="sub">' + esc(s.n) + '</h3><div class="plist">' + ps.map(prodCard).join('') + '</div>' : ''; }).join('');
  }
  function vProd() {
    const p = PRODS[view.p];
    return bar(p.name, t('Which size?')) + '<div class="phead">' + thumb(p.img, 'th--big') + '<div><small>' + esc(t('Building Materials') + ' · ' + p.catName) + '</small><b>' + esc(p.name) + '</b></div></div>' + ((view.ss || []).length > 1 ? miniRack(view.ss, 0) : '') +
      '<h3 class="sub">' + esc(t('Which size?')) + '</h3><div class="rows">' + p.rows.map(r => {
        const rs = view.s ? recsOf(r.key).filter(x => (view.ss || [view.s]).some(b => covers(x, b))) : recsOf(r.key), tot = rs.reduce((n, x) => n + x.qty, 0);
        return '<button class="row" data-row="' + esc(r.key) + '"><span class="row__s">' + esc(sizeText(r)) + '</span>' + (r.code && r.size ? '<small class="row__c">' + esc(r.code) + '</small>' : '') +
          '<span class="row__n' + (rs.length ? ' is-done' : '') + '">' + (rs.length ? IC.lock + ' ' + esc(t('Counted {n}', { n: nf(tot) })) + (rs.length > 1 ? ' · ' + esc(t('{n} shelves', { n: rs.length })) : '') : esc(t('Not counted'))) + '</span></button>';
      }).join('') + '</div>';
  }
  const itemHead = row => '<div class="ihead">' + thumb(row.p.img) + '<div><b>' + esc(row.p.name) + '</b><span class="pill">' + esc(sizeText(row)) + '</span></div></div>';
  function vRack() {
    // product first (a key: where is this product?) or rack first (no key: which rack are you at?)
    const row = view.key ? BYKEY[view.key] : null, fl = view.fl || (S.last ? S.last.charAt(0) : 'G');
    const floors = ['G', 'U'].filter(f => RACKS.some(r => r.floor === f));
    const mine = {}; (row ? recsOf(row.key) : S.recs).forEach(r => { const id = r.s.split('-').slice(0, 2).join('-'); mine[id] = (mine[id] || 0) + 1; });
    const lastOk = row && S.last && /^([GU])-(.+)-(\d+)-([LMR])$/.test(S.last) && !at(row.key, S.last);
    const here = row ? recsOf(row.key) : [];
    return bar(row ? t('Where is it?') : t('Which rack?')) + (row ? itemHead(row) : '') +
      (here.length ? '<div class="already">' + here.map(r => '<span>' + IC.lock + ' ' + esc(blocksLabel(blocksOf(r))) + ': <b>' + nf(r.qty) + '</b></span>').join('') + '</div>' : '') +
      (lastOk ? '<button class="btn btn--last" data-spot="' + esc(S.last) + '"><small>' + esc(t('Same shelf as before')) + '</small><b>' + esc(spotLabel(S.last)) + '</b></button>' : '') +
      (floors.length > 1 ? '<div class="seg">' + floors.map(f => '<button class="seg__b' + (f === fl ? ' is-on' : '') + '" data-fl="' + f + '">' + esc(t(f === 'G' ? 'Ground floor' : 'Upstairs')) + '</button>').join('') + '</div>' : '') +
      (RACKS.length ? '<div class="racks">' + RACKS.filter(r => r.floor === fl).map(r => '<button class="rk' + (mine[r.id] ? ' is-mine' : '') + '" data-rack="' + esc(r.id) + '"><b>' + esc(r.short) + '</b><small>' + (mine[r.id] && !row ? IC.lock + ' ' + mine[r.id] : esc(t('{n} shelves', { n: levelsOf(r.id) }))) + '</small></button>').join('') + '</div>' : '<p class="empty">' + esc(t('No rack plan in this app')) + '</p>');
  }
  function vShelf() {
    const row = view.key ? BYKEY[view.key] : null, r = rackOf(view.rack), lv = levelsOf(view.rack), ps = posOf(view.rack);
    const multi = !!view.multi, sel = view.sel || [];
    let rows = '';
    for (let l = lv; l >= 1; l--) {
      rows += '<div class="lv"><span class="lv__n">' + esc(t('Shelf {n}', { n: l })) + '</span><div class="lv__cells">' + ps.map(p => {
        const s = spotId(view.rack, l, p), had = row ? at(row.key, s) : null, others = onSpot(s).filter(x => !row || x.key !== row.key).length, on = sel.indexOf(s) > -1;
        return '<button class="cell' + (had ? ' is-done' : '') + (on ? ' is-sel' : '') + '" data-spot="' + esc(s) + '"' + (multi && had ? ' disabled' : '') + '>' + (on ? '<i class="cell__tick">' + (sel.indexOf(s) + 1) + '</i>' : '') + '<b>' + esc(t(POSW[p])) + '</b>' + (had ? '<small>' + IC.lock + ' ' + nf(had.qty) + '</small>' : others ? '<small class="cell__o">' + others + ' ' + esc(t('Products')) + '</small>' : '') + '</button>';
      }).join('') + '</div></div>';
    }
    const canRemove = lv > 1 && usedLv(view.rack) < lv;
    return bar(t('Rack {r}', { r: r.short }), t('Which shelf?')) + (row ? itemHead(row) : '') + '<h3 class="sub">' + esc(multi ? t('Tap every block this product is on') : t('Which shelf?')) + '</h3><div class="rackv' + (multi ? ' is-multi' : '') + '">' + rows + '<div class="rackv__floor"></div></div>' +
      (multi ? '<div class="two"><button class="btn btn--ghost" data-act="multioff">' + esc(t('Cancel')) + '</button><button class="btn btn--go" data-act="multinext"' + (sel.length ? '' : ' disabled') + '>' + esc(t('Next: {n} blocks', { n: sel.length })) + '</button></div>' :
        '<button class="btn btn--ghost btn--multi" data-act="multi">' + IC.plus + ' ' + esc(t('Choose several blocks')) + '</button>' +
        (lv < MAXLV ? '<button class="btn btn--ghost" data-act="addlv">' + IC.plus + ' ' + esc(t('Add a shelf')) + '</button>' : '') +
        (canRemove ? '<button class="btn btn--ghost btn--rm" data-act="rmlv">' + esc(t('Remove the top shelf')) + '</button>' : ''));
  }
  function miniRack(ss, tap) {
    if (!ss || !ss.length) return '';
    const rid = rackIdOf(ss[0]), r = rackOf(rid); if (!r) return '';
    const lv = Math.max(levelsOf(rid), Math.max.apply(null, ss.map(x => spotParts(x).shelf))), ps = posOf(rid);
    let rows = '';
    for (let l = lv; l >= 1; l--) rows += '<div class="mr__lv"><span class="mr__n">' + l + '</span>' + ps.map(p => { const s = spotId(rid, l, p), i = ss.indexOf(s); return '<span class="mr__c' + (i > -1 ? ' is-sel' : '') + '">' + (i > -1 ? i + 1 : '') + '</span>'; }).join('') + '</div>';
    return '<div class="mr"><div class="mr__rack"><b class="mr__t">' + esc(t('Rack {r}', { r: r.short })) + '</b>' + rows + '</div>' +
      (tap ? '<button class="btn btn--ghost mr__ch" data-act="chblocks">' + esc(t('Change the blocks')) + '</button>' : '') + '</div>';
  }
  function vQty() {
    const row = BYKEY[view.key];
    const ss = view.ss || [view.s], many = ss.length > 1;
    return bar(many ? t('How many on all {n} blocks together?', { n: ss.length }) : t('How many are on this shelf?')) + itemHead(row) + '<p class="where">' + esc(blocksLabel(ss)) + '</p>' + (many ? miniRack(ss, 1) : '') +
      '<p class="qhint">' + esc(many ? t('One number for all of them') : t('Count them all, then type the number')) + '</p>' +
      '<div class="units"><span class="units__h">' + esc(t('Count in')) + '</span>' + [''].concat(packsFor(row)).map(u => '<button class="chip' + ((view.u || '') === u ? ' is-on' : '') + '" data-unit="' + u + '">' + esc(u ? t(PACKW[u]) : (unitOf(row) === 'pcs' ? t('Pieces') : baseWord(row))) + '</button>').join('') + '</div>' +
      (view.u ? '<p class="per">' + esc(t('1 {p} = {n} {u}', { p: t(PACKW[view.u]), n: nf(perOf(row.key, view.u)), u: baseWord(row) })) + (FIXED[view.u] ? '' : ' · <button class="link" data-act="perset">' + esc(t('Change')) + '</button>') + '</p>' : '') +
      '<div class="qbox"><span data-qv>' + (view.n ? esc(nf(view.n)) : '<i>0</i>') + '</span><em>' + esc(view.u ? t(PACKW[view.u]) : baseWord(row)) + '</em></div>' +
      '<p class="qtot' + (qtot() > 99999 ? ' qtot--bad' : '') + '" data-qt>' + esc(qtLine()) + '</p>' +
      '<div class="pad">' + ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'del'].map(k => '<button class="key' + (k === 'C' || k === 'del' ? ' key--fn' : '') + '" data-key="' + k + '">' + (k === 'del' ? IC.del : k) + '</button>').join('') + '</div>' +
      '<button class="btn btn--go" data-act="qnext"' + (view.n ? '' : ' disabled') + '>' + esc(t('Next')) + '</button>';
  }
  function vList() {
    const q = (view.q || '').trim().toLowerCase();
    const groups = {}, order = [];
    S.recs.slice().reverse().forEach(r => { if (!groups[r.key]) { groups[r.key] = []; order.push(r.key); } groups[r.key].push(r); });
    const keys = order.filter(k => { if (!q) return true; const r = groups[k][0]; return (r.name + ' ' + r.size + ' ' + r.code).toLowerCase().indexOf(q) > -1; });
    return bar(t('What I counted')) + (S.recs.length ? '<div class="sbox">' + IC.search + '<input class="field" type="search" data-lq autocomplete="off" placeholder="' + esc(t('Search what you counted')) + '" value="' + esc(view.q || '') + '"></div>' : '') +
      '<div class="clist">' + (keys.length ? keys.map(k => {
        const rs = groups[k], r0 = rs[0], row = BYKEY[k];
        return '<div class="ci">' + thumb(row ? row.p.img : '') + '<div class="ci__b"><b>' + esc(r0.name) + '</b><small>' + esc([r0.size, r0.code].filter(Boolean).join(' · ')) + '</small>' +
          rs.map(r => '<span class="ci__p">' + IC.lock + ' ' + esc(blocksLabel(blocksOf(r))) + ' <b>' + nf(r.qty) + '</b>' + (r.pack ? '<em class="ci__pk">' + esc(nf(r.pack.n) + ' ' + t(PACKW[r.pack.u]) + ' × ' + nf(r.pack.per)) + '</em>' : '') + '<time>' + esc(new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) + ' · ' + esc(r.by) + '</time></span>').join('') +
          '</div><div class="ci__t"><small>' + esc(t('Total')) + '</small><b>' + nf(rs.reduce((n, r) => n + r.qty, 0)) + '</b></div></div>';
      }).join('') : '<p class="empty">' + esc(t('Nothing counted yet')) + '</p>') + '</div>';
  }

  /* ---------------- sheets and toasts ---------------- */
  function openSheet(html) { const s = $('#sheet'); s.innerHTML = '<div class="sheet__in">' + html + '</div>'; s.hidden = false; requestAnimationFrame(() => s.classList.add('is-open')); }
  function closeSheet() { const s = $('#sheet'); s.classList.remove('is-open'); s.hidden = true; s.innerHTML = ''; }
  let tt = 0;
  function toast(msg, ms) { const e = $('#toast'); e.textContent = msg; e.hidden = false; e.classList.add('is-on'); clearTimeout(tt); tt = setTimeout(() => { e.classList.remove('is-on'); e.hidden = true; }, ms || 2600); }

  // under the number: "= 60 pcs", or why Next is off
  function qtLine() { const n = qtot(), row = BYKEY[view.key]; return n > 99999 ? t('Too many: at most {n}', { n: nf(99999) + ' ' + (row ? baseWord(row) : '') }) : view.u && view.n ? '= ' + nf(n) + ' ' + (row ? baseWord(row) : '') : ''; }
  const qtot = () => view.u ? (view.n || 0) * perOf(view.key, view.u) : (view.n || 0);
  const qpack = () => view.u ? { u: view.u, n: view.n, per: perOf(view.key, view.u) } : null;
  function confirmLock() {
    const row = BYKEY[view.key];
    openSheet('<h2 class="sure">' + esc(t('Are you sure?')) + '</h2>' + itemHead(row) +
      ((view.ss || []).length > 1 ? miniRack(view.ss, 0) : '') + '<div class="sure__box"><span>' + esc(blocksLabel(view.ss || [view.s])) + '</span><b>' + nf(qtot()) + ' <em>' + esc(baseWord(row)) + '</em></b>' + (view.u ? '<small class="sure__pk">' + esc(packText(qpack(), row)) + '</small>' : '') + '</div>' +
      '<p class="sure__warn">' + IC.lock + ' ' + esc(t('After this it cannot be changed.')) + '</p>' +
      '<div class="two"><button class="btn btn--ghost" data-act="no">' + esc(t('No, go back')) + '</button><button class="btn btn--go" data-act="yes">' + esc(t('Yes, lock it')) + '</button></div>');
    speak(() => t('Are you sure?') + ' ' + qtot());
  }
  function settings() {
    openSheet('<h2 class="sure">' + esc(t('Language')) + '</h2><div class="langs">' + LANGS.map(l => '<button class="chip' + ((S.lang || 'en') === l[0] ? ' is-on' : '') + '" data-lang="' + l[0] + '">' + esc(l[1]) + '</button>').join('') + '</div>' +
      '<h2 class="sure">' + esc(t('Who is counting?')) + '</h2><input class="field" data-name2 maxlength="30" value="' + esc(S.name || '') + '"><button class="btn btn--go" data-act="rename">' + esc(t('Change')) + '</button>');
  }

  /* ---------------- taps ---------------- */
  document.addEventListener('click', e => {
    const say = e.target.closest('[data-say]'); if (say) { const was = say.dataset.say; speak(() => screenSay() || was); return; }
    const lg = e.target.closest('[data-lang]'); if (lg) { buzz(); setLang(lg.dataset.lang === 'en' ? '' : lg.dataset.lang); if (!$('#sheet').hidden) settings(); render(); return; }
    const b = e.target.closest('[data-act]'), act = b && b.dataset.act;
    if (b && b.disabled) return;
    if (act) buzz();
    if (act === 'back') { back(); return; }
    if (act === 'start') { const v = ($('[data-name]').value || '').trim(); if (!v) { $('[data-name]').focus(); return; } S.name = v; save(); home(); return; }
    if (act === 'settings') { settings(); return; }
    if (act === 'rename') { const v = ($('[data-name2]').value || '').trim(); if (v) { S.name = v; save(); } closeSheet(); render(); return; }
    if (act === 'find') { go({ v: 'find', q: '' }); speak(() => t('Find a product')); return; }
    if (act === 'list') { go({ v: 'list' }); return; }
    if (act === 'send') { sendFile(); return; }
    if (act === 'wh') { openWh(); return; }
    if (act === 'addlv') {
      const r = rackOf(view.rack), n = levelsOf(view.rack) + 1;
      openSheet('<h2 class="sure">' + esc(t('Add this shelf?')) + '</h2><p class="where">' + esc(t('This rack has {n} shelves', { n })) + '</p><div class="two"><button class="btn btn--ghost" data-act="no">' + esc(t('No, go back')) + '</button><button class="btn btn--go" data-act="addlv2">' + esc(t('Yes, add it')) + '</button></div>');
      return;
    }
    if (act === 'addlv2') { S.levels[view.rack] = Math.min(MAXLV, levelsOf(view.rack) + 1); save(); closeSheet(); render(); return; }
    if (act === 'rmlv') {
      const n = levelsOf(view.rack); if (n <= 1 || usedLv(view.rack) >= n) return;
      openSheet('<h2 class="sure">' + esc(t('Remove shelf {n}?', { n })) + '</h2><p class="where">' + esc(t('It is empty. Nothing counted is lost.')) + '</p><div class="two"><button class="btn btn--ghost" data-act="no">' + esc(t('No, go back')) + '</button><button class="btn btn--go" data-act="rmlv2">' + esc(t('Yes, remove it')) + '</button></div>');
      return;
    }
    if (act === 'rmlv2') { const n = levelsOf(view.rack); if (n > 1 && usedLv(view.rack) < n) { S.levels[view.rack] = n - 1; save(); } closeSheet(); render(); return; }
    if (act === 'multi') { view.multi = 1; view.sel = []; render(); speak(() => t('Tap every block this product is on')); return; }
    if (act === 'perset' && view.v === 'qty' && view.u) { askPer(view.u); return; }
    if (act === 'perok') {
      const f = $('[data-per]'), raw = String((f || {}).value || '').trim(), v = /^[0-9]+$/.test(raw) ? +raw : 0;   // whole numbers only: 2.5 is refused, not cut to 2
      if (!(v >= 2 && v <= 9999)) { const m = $('[data-perbad]'); if (m) m.hidden = false; if (f) f.focus(); speak(() => t('Type a whole number from 2 to 9999')); return; }
      (S.packs[view.key] = S.packs[view.key] || {})[view.pu] = v; save(); view.u = view.pu; closeSheet(); render(); return;
    }
    if (act === 'chblocks') {
      const ss = (view.ss || []).slice(); if (!ss.length) return;
      if (view.v === 'qty' && view.n > 0) view.n = 0;
      go({ v: 'shelf', key: view.v === 'qty' ? view.key : null, rack: rackIdOf(ss[0]), rf: view.rf, multi: 1, sel: ss }); speak(() => t('Tap every block this product is on')); return;
    }
    if (act === 'multioff') { view.multi = 0; view.sel = []; render(); return; }
    if (act === 'multinext') {
      const sel = (view.sel || []).slice(); if (!sel.length) return;
      // in walking order: shelf by shelf from the bottom, left to right
      sel.sort((a, b) => { const x = spotParts(a), y = spotParts(b); return x.shelf - y.shelf || 'LMR'.indexOf(x.pos) - 'LMR'.indexOf(y.pos); });
      view.multi = 0; view.sel = [];
      if (!view.key) { go({ v: 'find', s: sel[0], ss: sel, rf: 1, q: '' }); speak(() => t('What is on this shelf?')); return; }
      go({ v: 'qty', key: view.key, s: sel[0], ss: sel, n: 0 }); speak(() => t('How many on all {n} blocks together?', { n: sel.length })); return;
    }
    if (act === 'no') { closeSheet(); return; }
    if (act === 'leave') { closeSheet(); view.n = 0; back(); return; }
    if (act === 'byrack') { go({ v: 'rack', rf: 1 }); speak(() => t('Which rack?')); return; }
    if (act === 'bigok') { closeSheet(); view.big = 1; confirmLock(); return; }
    if (act === 'qnext') {
      if (!(view.n > 0)) return;
      // an unusual amount is asked twice: a slip of the finger can never be undone on the tablet
      const others = recsOf(view.key).map(r => r.qty), mx = others.length ? Math.max.apply(null, others) : 0, tot = qtot();
      if (tot > 99999) return;
      if (!view.big && (tot > 500 || (mx && tot > 10 * mx))) {
        openSheet('<h2 class="sure sure--bad">' + esc(t('That is a lot: {n}', { n: nf(tot) })) + '</h2>' + itemHead(BYKEY[view.key]) + '<p class="where">' + esc(t('Count again to be sure. Is {n} right?', { n: nf(tot) })) + '</p>' +
          '<div class="two"><button class="btn btn--ghost" data-act="no">' + esc(t('No, go back')) + '</button><button class="btn btn--go" data-act="bigok">' + esc(t('Yes, it is right')) + '</button></div>');
        speak(() => t('That is a lot: {n}', { n: tot }) + '. ' + t('Count again to be sure. Is {n} right?', { n: tot }));
        return;
      }
      confirmLock(); return;
    }
    if (act === 'yes') {
      const row = BYKEY[view.key], ss = view.ss || [view.s], r = lock(row, ss[0], qtot(), 'list', ss, qpack()); closeSheet();
      if (!r) { const was = ss.map(x => at(row.key, x)).filter(Boolean)[0]; const msg = was ? t('Already counted here: {n}. It cannot be changed.', { n: nf(was.qty) }) : t('Not saved: {n}. Count again.', { n: nf(qtot()) }); toast('✗ ' + msg, 5000); speak(() => msg); return; }
      toast('✓ ' + t('Saved and locked') + ': ' + nf(r.qty)); speak(() => t('Saved'));
      // back to the sizes of this product, so the next size is one tap away
      if (view.rf) { while (stack.length && !(view.v === 'find' && view.s)) view = stack.pop(); render(); return; }   // rack first: back on the same shelf for its next product
      while (stack.length && view.v !== 'prod' && view.v !== 'find' && view.v !== 'cat') view = stack.pop();
      if (view.v !== 'prod') { const pi = PRODS.indexOf(row.p); if (row.p.rows.length > 1) { stack.push(view); view = { v: 'prod', p: pi }; } }
      render(); return;
    }
    const ct = e.target.closest('[data-cat]'); if (ct) { buzz(); go({ v: 'cat', cat: +ct.dataset.cat, s: view.s, ss: view.ss, rf: view.rf }); return; }
    const pr = e.target.closest('[data-prod]'); if (pr) {
      buzz(); const p = PRODS[+pr.dataset.prod];
      if (p.rows.length === 1) { if (view.s) toQty(p.rows[0].key); else go({ v: 'rack', key: p.rows[0].key }); }
      else { go({ v: 'prod', p: +pr.dataset.prod, s: view.s, ss: view.ss, rf: view.rf }); speak(() => t('Which size?')); }
      return;
    }
    const rw = e.target.closest('[data-row]'); if (rw) { buzz(); if (view.s) toQty(rw.dataset.row); else { go({ v: 'rack', key: rw.dataset.row }); speak(() => t('Where is it?')); } return; }
    const fl = e.target.closest('[data-fl]'); if (fl) { buzz(); view.fl = fl.dataset.fl; render(); return; }
    const rk = e.target.closest('[data-rack]'); if (rk) { buzz(); go({ v: 'shelf', key: view.key, rack: rk.dataset.rack, rf: view.rf }); speak(() => t('Which shelf?')); return; }
    const sp = e.target.closest('[data-spot]'); if (sp) {
      if (view.multi) {   // choosing several blocks: a tap adds or takes away one
        if (sp.disabled) return;
        buzz(); const sel = view.sel = view.sel || [], i = sel.indexOf(sp.dataset.spot);
        if (i > -1) sel.splice(i, 1); else sel.push(sp.dataset.spot);
        const y = window.scrollY; render(); window.scrollTo(0, y); return;
      }
      if (!view.key) { buzz(); go({ v: 'find', s: sp.dataset.spot, rf: 1, q: '' }); speak(() => t('What is on this shelf?')); return; }   // rack first: now the products on it
      buzz(); const had = at(view.key, sp.dataset.spot);
      if (had) { toast(t('Already counted here: {n}. It cannot be changed.', { n: nf(had.qty) }), 4000); speak(() => t('Already counted here: {n}. It cannot be changed.', { n: had.qty })); return; }
      go({ v: 'qty', key: view.key, s: sp.dataset.spot, n: 0 }); speak(() => t('How many are on this shelf?')); return;
    }
    const un = e.target.closest('[data-unit]'); if (un && view.v === 'qty') {
      buzz(); const u = un.dataset.unit;
      if (u && !perOf(view.key, u)) { askPer(u); return; }
      view.u = u; render(); return;
    }
    const k = e.target.closest('[data-key]'); if (k && view.v === 'qty') {
      buzz(); const c = k.dataset.key; let n = view.n || 0;
      if (c === 'C') n = 0; else if (c === 'del') n = Math.floor(n / 10); else if (n < 10000) n = n * 10 + (+c);   // 5 digits at most
      view.n = n; view.big = 0; const qv = $('[data-qv]'); qv.innerHTML = n ? esc(nf(n)) : '<i>0</i>'; $('[data-act="qnext"]').disabled = !n || qtot() > 99999;
      const qt = $('[data-qt]'); if (qt) { qt.textContent = qtLine(); qt.classList.toggle('qtot--bad', qtot() > 99999); } return;
    }
  });
  document.addEventListener('input', e => {
    if (e.target.matches('[data-q]')) { view.q = e.target.value; $('.find-out').innerHTML = findOut(view.q.trim() ? search(view.q) : null); }
    if (e.target.matches('[data-lq]')) { view.q = e.target.value; const pos = e.target.selectionStart; render(); const i = $('[data-lq]'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('[data-name]')) { const b = $('[data-act="start"]'); if (b) b.click(); }
    if (e.key === 'Enter' && e.target.matches('[data-per]')) { const b = $('[data-act="perok"]'); if (b) b.click(); }
    if (view.v === 'qty' && $('#sheet').hidden && !e.target.matches('input')) {
      if (/^[0-9]$/.test(e.key)) { const b = $('[data-key="' + e.key + '"]'); if (b) b.click(); }
      else if (e.key === 'Backspace') { const b = $('[data-key="del"]'); if (b) b.click(); }
      else if (e.key === 'Enter') { const b = $('[data-act="qnext"]'); if (b && !b.disabled) b.click(); }
    }
  });

  function askPer(u) {
    const row = BYKEY[view.key]; view.pu = u;
    const q = t('How many {u} in one {p}?', { u: baseWord(row), p: t(PACKW[u]) });
    openSheet('<h2 class="sure">' + esc(q) + '</h2>' + itemHead(row) + '<p class="where">' + esc(t('Open one and count it. The app remembers it for this product.')) + '</p>' +
      '<input class="field field--big" data-per type="number" inputmode="numeric" min="2" max="9999" step="1" value="' + (perOf(view.key, u) || '') + '">' +
      '<p class="qtot qtot--bad" data-perbad hidden>' + esc(t('Type a whole number from 2 to 9999')) + '</p>' +
      '<div class="two"><button class="btn btn--ghost" data-act="no">' + esc(t('Cancel')) + '</button><button class="btn btn--go" data-act="perok">' + esc(t('Save')) + '</button></div>');
    speak(() => q); setTimeout(() => { const f = $('[data-per]'); if (f) f.focus(); }, 300);
  }
  // rack first: the shelf is known, the product was just picked
  function toQty(key) {
    const ss = view.ss || [view.s], had = ss.map(x => at(key, x)).filter(Boolean)[0];
    if (had) { toast(t('Already counted here: {n}. It cannot be changed.', { n: nf(had.qty) }), 4000); speak(() => t('Already counted here: {n}. It cannot be changed.', { n: had.qty })); return; }
    go({ v: 'qty', key, s: ss[0], ss: ss.length > 1 ? ss : null, n: 0, rf: 1 }); speak(() => ss.length > 1 ? t('How many on all {n} blocks together?', { n: ss.length }) : t('How many are on this shelf?'));
  }

  /* ---------------- the 3D map (mode 'stock') ---------------- */
  // the page does the whole count (rack, shelf, product, size, number, "Are you sure?") and sends counted{key,s,qty}: final
  let wh = null;
  const nob = k => String(k || '').replace(/^bam:/, ''), wb = k => 'bam:' + nob(k);
  function whState() {
    const places = {}, counts = [];
    S.recs.forEach(r => { const k = nob(r.key), ss = blocksOf(r); (places[k] = places[k] || []); ss.forEach(b => { if (places[k].indexOf(b) < 0) places[k].push(b); }); counts.push({ key: k, s: r.s, ss: ss, qty: r.qty }); });
    return { places, counts, levels: S.levels };
  }
  function openWh(what) {
    if (wh || !HAS3D) return;
    const f = document.createElement('div'); f.className = 'wh3d'; f.innerHTML = '<iframe src="wh/index.html" title="3D"></iframe>';
    document.body.appendChild(f);
    const fr = f.firstChild, post = m => { try { m.wh = 1; fr.contentWindow.postMessage(m, '*'); } catch (e) { /* closed */ } };
    function onMsg(e) {
      const m = e.data; if (!m || m.wh !== 1 || e.source !== fr.contentWindow) return;
      if (m.t === 'ready') { post(Object.assign({ t: 'init', lang: S.lang || 'en', mode: 'stock', can: ['count'] }, whState())); if (what && what.key) post({ t: 'add', key: nob(what.key) }); }
      else if (m.t === 'speak') speak(m.hi ? (() => (S.lang === 'hi' ? m.hi : m.text)) : m.text);
      else if (m.t === 'counted') {
        const row = BYKEY[wb(m.key)], q = Math.round(+m.qty || 0);
        if (!row) return;
        const ss = Array.isArray(m.ss) && m.ss.length ? m.ss.map(String) : (m.s ? [String(m.s)] : []);
        const r = ss.length && q >= 1 ? lock(row, ss[0], q, '3d', ss) : null;
        if (r) toast('✓ ' + t('Saved and locked') + ': ' + row.p.name + ' ' + nf(q));
        else {   // refused (already counted on one of these blocks, or not a number from 1 to 99999): say so, loud, so nobody thinks it was saved
          const was = ss.map(x => at(row.key, x)).filter(Boolean)[0];
          const msg = was ? t('Already counted here: {n}. It cannot be changed.', { n: nf(was.qty) }) : t('Not saved: {n}. Count again.', { n: nf(Math.round(+m.qty || 0)) });
          toast('✗ ' + msg, 6000); speak(() => msg);
        }
        post(Object.assign({ t: 'stock' }, whState()));   // the page's copy follows the tablet's, which is the truth
      }
      else if (m.t === 'levels') { const r = RACKS.filter(x => x.id === m.r || x.short === m.r)[0]; const n = Math.max(1, Math.min(MAXLV, +m.n || 0)); if (r && n) { S.levels[r.id] = n; save(); post(Object.assign({ t: 'stock' }, whState())); } }
      else if (m.t === 'lang' && ['en', 'ar', 'hi', 'ur'].indexOf(m.lang) > -1) { setLang(m.lang === 'en' ? '' : m.lang); }
      else if (m.t === 'exit') closeWh();
      else if (m.t === 'packsize' && m.key && /^(packet|box|carton|bag|bundle)$/.test(m.u) && +m.per >= 2 && +m.per <= 9999) { const k = 'bam:' + nob(m.key); (S.packs[k] = S.packs[k] || {})[m.u] = Math.round(+m.per); save(); }
    }
    window.addEventListener('message', onMsg);
    wh = { f, post, off: () => window.removeEventListener('message', onMsg) };
  }
  function closeWh() { if (!wh) return; wh.off(); wh.f.remove(); wh = null; render(); }

  window.FT = { back, _S: S, _lock: lock, _rows: ROWS, _file: fileData };
  setLang(S.lang);
  render();
  setTimeout(backupDaily, 1500);
})();
