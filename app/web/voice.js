/* Voice ordering, part 1: turning what the phone heard into items.
   The phone's speech-to-text gives a sentence such as
     "do kapusi pipe wrench 18 inch aur paanch SGS 1010"      (English voice typing, Hinglish)
     "दो कपूसी पाइप रिंच 18 इंच और पांच कटर"                     (Hindi voice typing)
     "دو کپوسی پائپ رنچ 18 انچ اور پانچ کٹر"                    (Urdu voice typing)
     "ابي ثلاث مفتاح بايب كابوسي 18 انش و خمسة قطاعة"            (Arabic voice typing)
   FT_VOICE_TEXT.prep(sentence) splits it into one piece per item and, for each, gives the words to look up
   (each with its other spellings: the English trade word, a Latin spelling of a Hindi/Urdu/Arabic word),
   the quantity, the sizes said, the bare numbers (quantity or size: the product decides) and part-number guesses.
   No network, no API: everything here is word lists and rules. The app (app.js) matches the words to its products. */
(function () {
  'use strict';

  /* ---- digits in any script -> 0-9 ---- */
  const DIG = { '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9, '۰': 0, '۱': 1, '۲': 2, '۳': 3, '۴': 4, '۵': 5, '۶': 6, '۷': 7, '۸': 8, '۹': 9, '०': 0, '१': 1, '२': 2, '३': 3, '४': 4, '५': 5, '६': 6, '७': 7, '८': 8, '९': 9 };
  const digits = s => String(s).replace(/[٠-٩۰-۹०-९]/g, d => DIG[d]).replace(/٫/g, '.').replace(/٬/g, ',');

  /* ---- Arabic-script spelling differences that do not matter for matching ---- */
  const arFold = s => s.replace(/[ً-ٰٟـ]/g, '')   // short vowels, tatweel
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[ىیےې]/g, 'ي').replace(/[کڪ]/g, 'ك').replace(/[ہۀەھ]/g, 'ه').replace(/ۓ/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');

  /* ---- numbers said as words ---- */
  const NUM = {};
  const put = (n, ws) => ws.split(' ').forEach(w => { if (w) NUM[w] = n; });
  // English
  put(1, 'one a an single'); put(2, 'two'); put(3, 'three'); put(4, 'four'); put(5, 'five'); put(6, 'six'); put(7, 'seven'); put(8, 'eight'); put(9, 'nine'); put(10, 'ten');
  put(11, 'eleven'); put(12, 'twelve'); put(13, 'thirteen'); put(14, 'fourteen'); put(15, 'fifteen'); put(16, 'sixteen'); put(17, 'seventeen'); put(18, 'eighteen'); put(19, 'nineteen');
  put(20, 'twenty'); put(30, 'thirty'); put(40, 'forty fourty'); put(50, 'fifty'); put(60, 'sixty'); put(70, 'seventy'); put(80, 'eighty'); put(90, 'ninety'); put(100, 'hundred');
  // Hindi / Urdu, the way English voice typing writes them
  put(1, 'ek aik'); put(2, 'do doh'); put(3, 'teen'); put(4, 'char chaar chār'); put(5, 'panch paanch paach panc'); put(6, 'chhe chhah che chhey chheh chhai'); put(7, 'saat sat'); put(8, 'aath aat aatth'); put(9, 'nau no9'); put(10, 'das dus');
  put(11, 'gyarah gyara giyara'); put(12, 'barah baara'); put(13, 'terah tera'); put(14, 'chaudah chauda'); put(15, 'pandrah pandra'); put(16, 'solah sola'); put(17, 'satrah satra'); put(18, 'atharah athara attharah'); put(19, 'unnis unees'); put(20, 'bees bis');
  put(25, 'pachis pachees pachchis'); put(30, 'tis'); put(40, 'chalis chaalis'); put(50, 'pachas pachaas'); put(100, 'sau so100');
  // Hindi (Devanagari)
  put(1, 'एक'); put(2, 'दो'); put(3, 'तीन'); put(4, 'चार'); put(5, 'पांच पाँच पंच'); put(6, 'छह छः छे छै'); put(7, 'सात'); put(8, 'आठ'); put(9, 'नौ'); put(10, 'दस');
  put(11, 'ग्यारह'); put(12, 'बारह'); put(13, 'तेरह'); put(14, 'चौदह'); put(15, 'पंद्रह पन्द्रह'); put(16, 'सोलह'); put(17, 'सत्रह'); put(18, 'अठारह'); put(19, 'उन्नीस'); put(20, 'बीस');
  put(25, 'पच्चीस'); put(30, 'तीस'); put(40, 'चालीस'); put(50, 'पचास'); put(100, 'सौ');
  // Urdu (folded spelling: ی ے -> ي, ک -> ك, ہ ھ -> ه)
  ['ایک 1', 'دو 2', 'تین 3', 'چار 4', 'پانچ 5', 'چھ 6', 'چھے 6', 'سات 7', 'آٹھ 8', 'نو 9', 'دس 10', 'گیارہ 11', 'بارہ 12', 'تیرہ 13', 'چودہ 14', 'پندرہ 15', 'سولہ 16', 'سترہ 17', 'اٹھارہ 18', 'انیس 19', 'بیس 20', 'پچیس 25', 'تیس 30', 'چالیس 40', 'پچاس 50', 'سو 100']
    .forEach(x => { const [w, n] = x.split(' '); NUM[arFold(w)] = +n; });
  // Arabic (Gulf / Levant voice typing), folded
  ['واحد 1', 'واحده 1', 'وحده 1', 'حبه 1', 'اثنين 2', 'اثنان 2', 'اتنين 2', 'ثنين 2', 'زوج 2', 'ثلاث 3', 'ثلاثه 3', 'تلاته 3', 'تلات 3', 'اربع 4', 'اربعه 4', 'خمس 5', 'خمسه 5', 'ست 6', 'سته 6', 'سبع 7', 'سبعه 7', 'ثمان 8', 'ثماني 8', 'ثمانيه 8', 'تمن 8', 'تمانيه 8', 'تسع 9', 'تسعه 9', 'عشر 10', 'عشره 10',
    'احدعش 11', 'احدعشر 11', 'اطنعش 12', 'اثنعش 12', 'اثناعشر 12', 'ثلطعش 13', 'ثلاثطعش 13', 'اربعطعش 14', 'خمسطعش 15', 'ستطعش 16', 'سبعطعش 17', 'ثمنطعش 18', 'تسعطعش 19',
    'عشرين 20', 'عشرون 20', 'ثلاثين 30', 'تلاتين 30', 'اربعين 40', 'خمسين 50', 'ستين 60', 'سبعين 70', 'ثمانين 80', 'تسعين 90', 'ميه 100', 'مية 100', 'مايه 100', 'مائه 100', 'ميت 100']
    .forEach(x => { const [w, n] = x.split(' '); NUM[arFold(w)] = +n; });
  put(24, 'chaubis chobis चौबीस'); NUM[arFold('چوبیس')] = 24; NUM[arFold('اربعه وعشرين')] = 24;
  const DUAL = new Set(['حبتين', 'قطعتين', 'كرتونين', 'علبتين', 'باكتين', 'رولين', 'كيسين', 'طقمين', 'لفتين'].map(arFold));
  const TENS = new Set([20, 30, 40, 50, 60, 70, 80, 90]);

  /* ---- fractions of an inch said as words ---- */
  const FRW = {}; const fr = (v, ws) => ws.split(' ').forEach(w => { if (w) FRW[arFold(w)] = v; });
  fr('½', 'half haf aadha adha aadhaa adhaa आधा आधे آدھا ادھا نص نصف'); fr('¼', 'quarter pav paav pao پاؤ पाव ربع'); fr('¾', 'three-quarter pauna paun pona पौन पौना پون پونا');
  fr('1½', 'dedh derh dedha डेढ़ डेढ ڈیڑھ ڈیڑھ'); fr('2½', 'dhai dhaai adhai ढाई ڈھائی');
  // "sava 2" = 2¼, "sade 2" = 2½, "paune 2" = 1¾
  const SAVA = new Set(['sava', 'sawa', 'savva', 'सवा', arFold('سوا')]), SADE = new Set(['sade', 'saade', 'sadhe', 'saadhe', 'साढ़े', 'साढे', arFold('ساڑھے'), arFold('ساڑھے')]), PAUNE = new Set(['paune', 'pone', 'पौने', arFold('پونے')]);

  /* ---- letters said by name ("G I" -> gi, "type D", "टाइप डी", "تايب دي") ---- */
  const LET = {};
  const le = (ws) => ws.split(' ').forEach((w, i) => { if (w && w !== '-') LET[arFold(w)] = 'abcdefghijklmnopqrstuvwxyz'[i]; });
  le('ए बी सी डी ई एफ जी एच आई जे के एल एम एन ओ पी क्यू आर एस टी यू वी डब्ल्यू एक्स वाई ज़ेड');
  le('اے بی سی ڈی ای ایف جی ایچ آئی جے کے ایل ایم این او پی کیو آر ایس ٹی یو وی ڈبلیو ایکس وائی زیڈ');
  le('- بي - دي - اف - اتش - - كي ال ام ان - - كيو ار اس - يو في دبليو اكس واي زد');
  LET[arFold('جی')] = 'g'; LET[arFold('ای')] = 'i'; LET[arFold('آئی')] = 'i'; LET['اي'] = 'i';
  const TYPEW = new Set(['type', 'टाइप', 'टाईप', 'ٹائپ', 'ٹایپ', 'تايب', 'تيب', 'نوع', 'taip'].map(arFold));
  const letterOf = w => /^[a-z]$/.test(w) ? w : LET[w] || (w === 'جي' ? 'g' : w === 'سي' ? 'c' : w === 'اي' || w === 'ايي' ? 'i' : '');

  /* ---- units ---- */
  const UNIT = {};
  const un = (u, ws) => ws.split(' ').forEach(w => { if (w) UNIT[arFold(w)] = u; });
  un('in', 'inch inches inche in. "  \'\' इंच इन्च انچ انچز انش انشات إنش انج بوصه بوصات soot sooter');
  un('mm', 'mm millimeter millimetre millimeters millimetres mili milli एमएम मिमी मिलीमीटर ملی ملیمیٹر ملم مم ملي ملمتر مليمتر');
  un('cm', 'cm centimeter centimetre centimeters सेंटीमीटर सेन्टीमीटर सेंटिमीटर सेमी سینٹیمیٹر سنٹی میٹر سینٹی سم سنتي سنتيمتر');
  un('m', 'meter metre meters metres mtr mtrs मीटर میٹر متر امتار');
  un('ft', 'feet foot ft फुट फीट فٹ فوٹ قدم');
  un('kg', 'kg kgs kilo kilos kilogram kilograms किलो کلو كيلو كيلوغرام');
  un('l', 'liter litre liters litres ltr लीटर لیٹر لتر');
  un('gm', 'gm gms gram grams gramme ग्राम گرام غرام جرام');
  un('oz', 'oz ounce ounces औंस اونس');
  un('ton', 'ton tons tonne टन ٹن طن');
  un('cc', 'cc सीसी');
  un('w', 'watt watts वाट واٹ واط');
  un('a', 'amp amps ampere amperes एम्प एम्पियर ایمپ امبير امبير');
  un('v', 'volt volts वोल्ट وولٹ فولت');
  un('yd', 'yard yards yd yds गज गज़ گز ياردة يارده');
  un('core', 'core cores कोर کور');
  un('way', 'way वे وے');
  un('pin', 'pin pins पिन پن');
  // "a dozen", "2 dozen": a quantity of 12 each
  const DOZ = new Set(['dozen', 'dozens', 'darjan', 'darzan', 'दर्जन', 'درجن', 'دزينه', 'درزن', 'درزينه'].map(arFold));
  // pack words: they mark the number next to them as a quantity
  const QTYW = new Set(['pcs', 'pc', 'piece', 'pieces', 'peace', 'pieces.', 'nos', 'no.', 'number', 'numbers', 'qty', 'quantity', 'unit', 'units', 'box', 'boxes', 'carton', 'cartons', 'ctn', 'packet', 'packets', 'pack', 'packs', 'pkt', 'roll', 'rolls', 'bag', 'bags', 'set', 'sets', 'pair', 'pairs', 'coil', 'coils', 'drum', 'drums', 'jodi', 'jod', 'bundle', 'bundles', 'dabba', 'dabbe', 'dibba', 'peti', 'thaila', 'times',
    'पीस', 'नग', 'डिब्बा', 'डिब्बे', 'पैकेट', 'सेट', 'रोल', 'बॉक्स', 'नंबर', 'عدد', 'نگ', 'ڈبہ', 'ڈبے', 'پیس', 'پیکٹ', 'سیٹ', 'رول', 'باکس', 'حبه', 'حبات', 'حبتين', 'قطعه', 'قطع', 'كرتون', 'كراتين', 'باكت', 'باكيت', 'علبه', 'علب', 'صندوق', 'طقم', 'رول', 'لفه', 'كيس', 'اكياس', 'شده'].map(arFold));

  /* ---- words that only join items ("and", "then") ---- */
  const JOIN = new Set(['and', 'aur', 'or', 'ur', 'plus', 'also', 'then', 'next', 'phir', 'fir', 'uske', 'baad', 'और', 'फिर', 'तथा', 'एवं', 'اور', 'پھر', 'نیز', 'و', 'ثم', 'وبعدين', 'بعدين', 'كمان', 'وكمان', 'ايضا', 'كذلك'].map(arFold));

  /* ---- words that carry nothing for finding a product ---- */
  const DEGW = new Set(['degree', 'degrees', 'deg', 'डिग्री', 'ڈگری', 'درجه', 'درجات'].map(arFold));
  const DROP = new Set(('name naam for i me my we us our you please pls plz kindly send give want need needed required require order add put get bring take book make the of some size sizes item items product products ' +
    'can could would will shall should may is are am be have has having do-not okay ok hello hi hey thanks thank yes no also just only more same type types kind ' +
    'mujhe mujhko humko hume hamein hame chahiye chahie chaiye chahiyen chahiye. dena de dedo dijiye dijie bhejo bhej bhejna bhejiye lagao laga likho likh lo le lena karo kar kardo hai hain tha the ka ki ke ko se me mein par wala wali wale waala waali waale vala vali vale yeh ye woh wo bhi aur-bhi ji sir bhai bhaiya please. order. ' +
    'मुझे हमें चाहिए चाहिये दे दो दीजिए दीजिये भेजो भेज भेजिए लगाओ लिखो लो करो कर है हैं था का की के को से में पर वाला वाली वाले यह ये वो भी जी भाई साइज़ साइज ' +
    'مجھے ہمیں چاہیے چاہئے دے دیں دیجیے بھیجو بھیج بھیجیں لگاؤ لکھو لو کرو کر ہے ہیں تھا کا کی کے کو سے میں پر والا والی والے یہ وہ بھی جی بھائی سائز ' +
    'ابي ابغي ابغى ابا ابى اريد بدي بدنا عطني اعطني عطيني اعطيني ارسل ارسلي ابعث ابعتلي جيب جيبلي هات هاتلي لو سمحت فضلك من فضلك رجاء ياريت يا ريت شكرا اخوي حبيبي مقاس قياس نوع عندك عندكم موجود في من على ال اللي هذا هذي ذا').split(' ').map(arFold));
  // "de do" / "दे दो" / "دے دو" is "give", not the number two
  const DOV = new Set(['bhej', 'bhejo', 'likh', 'likho', 'kar', 'karo', 'laga', 'lagao', 'rakh', 'rakho', 'dal', 'daal', 'dalo', 'wala', 'wali', 'wale', 'vala', 'vali', 'vale', 'de', 'order', 'bana', 'banao', 'pack', 'bhijwa', 'भेज', 'लिख', 'कर', 'लगा', 'रख', 'डाल', 'वाला', 'वाली', 'वाले', 'दे', 'बना', 'بھیج', 'لکھ', 'کر', 'لگا', 'رکھ', 'ڈال', 'والا', 'والی', 'والے', 'دے', 'بنا'].map(arFold));
  const GIVE2 = [['do', 'you'], ['do', 'u'], ['de', 'do'], ['de', 'doh'], ['दे', 'दो'], [arFold('دے'), arFold('دو')], ['dedo', null]];

  /* ---- trade words in Hindi / Urdu / Arabic -> the English word the catalogue uses ---- */
  const TR = {};
  const tr = (en, ws) => ws.split(',').map(w => w.trim()).forEach(w => { if (!w) return; const k = arFold(w.toLowerCase()); (TR[k] = TR[k] || []).push(...en.split('|')); });
  tr('pipe', 'पाइप, पाईप, پائپ, پایپ, بايب, بیب, ماسوره, ماسورة, مواسير, انبوب, أنبوب, انابيب, paip, paaip');
  tr('wrench|spanner', 'रिंच, रेंच, रैंच, پانا, पाना, رنچ, رینچ, رینج, مفتاح, مفتاح ربط, رنج, rinch, rench, ranch, renj, paana, pana, spaner, spanar');
  tr('spanner|wrench', 'स्पैनर, स्पेनर, سپینر, اسپینر, سبانر');
  tr('cutter|cutting', 'कटर, کٹر, کتر, كتر, قطاعه, قطاعة, قاطع, قصاص, قطاعة, katar, kattar, cuter');
  tr('tile|tiles', 'टाइल, टाइल्स, ٹائل, ٹائلز, تايل, بلاط, سيراميك, بلاطه');
  tr('level|levelling|leveling', 'लेवल, لیول, ليفل, ميزان, تسويه, تسوية, ليفلنج');
  tr('spacer|spacers', 'स्पेसर, سپیسر, سبيسر, فواصل, فاصل');
  tr('clip|clips', 'क्लिप, کلپ, كليب, مشبك, مشابك');
  tr('wedge', 'वेज, ویج, ويدج, اسفين, أسفين');
  tr('valve', 'वाल्व, वॉल्व, वाल, والو, والوو, وال, محبس, صمام, بلف, فالف, فالفات, فلف, valv, walv, vaal, wal');
  tr('hammer', 'हथौड़ा, हथोड़ा, हैमर, ہتھوڑا, ہیمر, مطرقه, شاكوش, شاكوج, hathoda, hathora, hammar');
  tr('drill', 'ड्रिल, ڈرل, ڈرِل, دريل, مثقاب, شنيور, dril');
  tr('bit|bits', 'बिट, بٹ, بت, لقمه, ريشه, ريش, بنطه');
  tr('screw|screws', 'स्क्रू, سکرو, سكرو, برغي, براغي, مسمار قلاووظ, اسكرو, skru, iskru');
  tr('screwdriver|screw driver', 'पेचकस, پیچکس, مفك, مفكات, دركسيون, peshkas, pechkas');
  tr('nail|nails', 'कील, कीलें, نیل, کیل, كيل, مسمار, مسامير, keel, kil');
  tr('wire', 'वायर, तार, وائر, وایر, تار, سلك, اسلاك, waayar, waiyar, taar');
  tr('mesh|net', 'जाली, नेट, جالی, شبك, شبكه, شبكة, jaali, jali');
  tr('cable|cables', 'केबल, کیبل, كيبل, كابل, كابلات, kebal');
  tr('tape', 'टेप, ٹیپ, تيب, شريط, لاصق, teep');
  tr('brush|brushes', 'ब्रश, برش, فرشاه, فرشاة, براش');
  tr('glove|gloves', 'दस्ताना, दस्ताने, ग्लव्स, گلوز, دستانے, دستانہ, قفاز, قفازات, جوانتي, dastane, dastana');
  tr('helmet', 'हेलमेट, ہیلمٹ, خوذه, خوذة, هلمت');
  tr('trowel', 'करनी, ट्रॉवेल, کرنی, مسطرين, مالج, karni');
  tr('ladder', 'सीढ़ी, सीढी, سیڑھی, سلم, سلالم, seedhi, sidhi');
  tr('wheel|wheels|castor|caster', 'पहिया, पहिये, व्हील, پہیہ, پہیے, وہیل, عجله, عجلة, عجل, عجلات, كاستر, pahiya, pahiye, weel');
  tr('nut|nuts', 'नट, نٹ, صامولة, صامولة, صواميل, نت');
  tr('bolt|bolts', 'बोल्ट, بولٹ, بولت, برغي, مسمار, براغي');
  tr('elbow', 'एल्बो, ایلبو, البو, كوع, اكواع, elbo');
  tr('tee', 'टी, ٹی, تي, تيه, تي شير');
  tr('socket|sockets', 'सॉकेट, ساکٹ, سوكت, لقمه, بوكس, soket');
  tr('flange|flanges', 'फ्लेंज, فلینج, فلنجه, فلنجة, شفه, flenj');
  tr('ball', 'बॉल, بال, كره, كرة, بول');
  tr('gate', 'गेट, گیٹ, جيت, بوابه');
  tr('check|non return', 'चेक, چیک, تشيك, عدم رجوع');
  tr('plier|pliers', 'प्लायर, पलास, پلاس, پلائر, زراديه, زرادية, بنسه, بنسة, plaas, palas');
  tr('saw', 'आरी, آری, منشار, ari');
  tr('blade|blades', 'ब्लेड, بلیڈ, شفره, شفرة, بليد');
  tr('grinder|grinding', 'ग्राइंडर, گرائنڈر, صاروخ, جلاخه, جلاخة, جرايندر');
  tr('disc|disk', 'डिस्क, ڈسک, ديسك, قرص, اقراص');
  tr('formwork|shuttering', 'फॉर्मवर्क, फार्मवर्क, शटरिंग, فارم ورک, شٹرنگ, قوالب, شدة, فورم ورك, farmwork');
  tr('plastic', 'प्लास्टिक, پلاسٹک, بلاستيك, بلاستك, palastik');
  tr('steel|ss|stainless', 'स्टील, سٹیل, ستيل, ستانلس, ستيل');
  tr('iron', 'लोहा, لوہا, حديد');
  tr('brass', 'पीतल, پیتل, نحاس اصفر, براص');
  tr('copper', 'तांबा, تانبا, نحاس');
  tr('rubber', 'रबर, ربڑ, مطاط, كاوتش, ربر');
  tr('hose', 'होज़, होज, پائپ ربڑ, ہوز, خرطوم, هوز');
  tr('paint', 'पेंट, پینٹ, صبغ, دهان, بوية, بويه');
  tr('roller', 'रोलर, رولر, رول دهان');
  tr('gun', 'गन, گن, مسدس, جن');
  tr('box', 'बॉक्स, باکس, صندوق, بوكس');
  tr('set|kit', 'सेट, किट, سیٹ, کٹ, طقم, عده');
  tr('chain', 'चेन, چین, جنزير, سلسله, سلسلة');
  tr('heavy|heavy duty', 'भारी, ہیوی, ثقيل');
  tr('manual', 'मैनुअल, مینول, يدوي, يدويه');
  tr('automatic|auto', 'ऑटोमैटिक, آٹومیٹک, اوتوماتيك, اتوماتيك');
  tr('extension', 'एक्सटेंशन, ایکسٹینشن, وصله, تمديد');
  tr('handle', 'हैंडल, ہینڈل, يد, مقبض');
  tr('cement', 'सीमेंट, سیمنٹ, اسمنت, سمنت');
  tr('sand', 'रेत, ریت, رمل');
  tr('bucket', 'बाल्टी, بالٹی, سطل, جردل');
  tr('measuring|tape measure|measure', 'मीटर टेप, فیتہ, متر قياس, شريط قياس');
  tr('knife|cutter', 'चाकू, چاقو, سكين, كتر');
  tr('mixer', 'मिक्सर, مکسر, خلاط');
  tr('jack', 'जैक, جیک, جك, رافعه');
  tr('lock', 'ताला, تالا, قفل');
  tr('hinge', 'कब्जा, قبضہ, مفصله, مفصلة');
  tr('silicone|silicon', 'सिलिकॉन, سلیکون, سيليكون, سليكون');
  tr('foam', 'फोम, فوم, فوم, اسفنج');
  tr('safety', 'सेफ्टी, سیفٹی, سلامه, امان');
  tr('shoe|shoes|boot|boots', 'जूते, جوتے, حذاء, بوت, سيفتي شوز');
  tr('mask', 'मास्क, ماسک, كمامه, قناع');
  tr('goggle|goggles|glasses', 'चश्मा, چشمہ, نظاره, نظارات');
  tr('vest|jacket', 'जैकेट, جیکٹ, سديري, جاكيت');
  tr('cone|cones', 'कोन, کون, قمع, كون');
  tr('grout', 'ग्राउट, گراؤٹ, جراوت, روبه');
  tr('adhesive|glue', 'गोंद, گوند, غراء, لاصق');
  tr('cutting|cut', 'काटने, کاٹنے, قص, قطع');
  tr('sheet', 'शीट, شیٹ, لوح, شيت');
  tr('bend', 'बेंड, بینڈ, كوع, بند, بنڈ');
  tr('rope', 'रस्सी, रसी, rassi, rasi, رسی, رسّی, حبل, حبال');
  tr('bearing', 'बेयरिंग, बियरिंग, بیئرنگ, بیرنگ, بيرنج, بيرينج, رولمان, رمان بلي');
  tr('puller', 'पुलर, پلر, پُلر, بولر, ساحب, ساحبه');
  tr('camlock', 'कैमलॉक, कैम लॉक, कॅमलॉक, کیملاک, كيملاك, كاملوك, كام لوك, کیم, camlok, kamlock');
  tr('extension', 'اكستنشن, اكستنشن, اكستينشن, ایکسٹینشن');
  tr('reel', 'रील, ریل, ريل, بكره');
  tr('bending', 'बेंडिंग, بینڈنگ, بنڈنگ, بندنج, ثني');
  tr('spring', 'स्प्रिंग, اسپرنگ, سپرنگ, سبرنج, سبرينج, زنبرك');
  tr('wafer', 'वेफर, वेफ़र, ویفر, ويفر, وافر');
  tr('lug', 'लग, لگ, لج');
  tr('gear', 'गियर, گیئر, جير');
  tr('operated', 'ऑपरेटेड, آپریٹڈ');
  tr('swing', 'स्विंग, سوئنگ, سوينج');
  tr('coupling|couplings', 'कपलिंग, کپلنگ, وصله, كبلنج');
  tr('union', 'यूनियन, یونین, يونيون');
  tr('nipple', 'निप्पल, نپل, نبل');
  tr('reducer|reducing', 'रिड्यूसर, ریڈیوسر, مسلوب, رديوسر');
  tr('strainer', 'स्ट्रेनर, سٹرینر, فلتر, مصفاه');
  tr('gasket', 'गैस्केट, گیسکٹ, جوان, حشوه');
  tr('thread|threaded', 'थ्रेड, تھریڈ, سن, مسنن');
  tr('galvanised|gi', 'जीआई, जी आई, جی آئی, مجلفن');
  tr('carbon|cs', 'सीएस, سی ایس');
  tr('stainless|ss', 'एसएस, एस एस, ایس ایس, ستانلس');
  tr('pvc', 'पीवीसी, پی وی سی, بي في سي');
  tr('flexible', 'फ्लेक्सिबल, فلیکسیبل, مرن');
  tr('conduit', 'कंड्यूट, کنڈیوٹ, كوندويت');
  tr('switch', 'स्विच, سوئچ, مفتاح كهربا, سويتش');
  tr('lug|lugs', 'लग, لگ, لج');
  tr('gland|glands', 'ग्लैंड, گلینڈ, جلاند');

  /* ---- Latin spelling of Hindi and of Arabic-script words, for brand names and anything not in the lists above ---- */
  const DV_C = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'ड़': 'r', 'ढ़': 'rh', 'क़': 'k', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'फ़': 'f', 'ॉ': 'o' };
  const DV_V = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऋ': 'ri' };
  const DV_M = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ृ': 'ri', 'ं': 'n', 'ँ': 'n', 'ः': 'h' };
  function devLatin(w) {
    w = w.normalize ? w.normalize('NFC') : w;
    let out = '';
    const ch = Array.from(w);
    for (let i = 0; i < ch.length; i++) {
      let c = ch[i];
      if (ch[i + 1] === '़') { c += '़'; i++; }
      if (DV_C[c] != null) {
        out += DV_C[c];
        const n = ch[i + 1];
        if (n === '्') { i++; continue; }        // no vowel
        if (n && DV_M[n] != null && !/[ंँः]/.test(n)) continue;   // the sign gives the vowel
        if (i + 1 < ch.length) out += 'a';       // the built-in "a", not at the end of a word
      } else if (DV_V[c] != null) out += DV_V[c];
      else if (DV_M[c] != null) out += DV_M[c];
      else if (c !== '्' && c !== '़') out += c;
    }
    return out;
  }
  const AR_L = { 'ا': 'a', 'ب': 'b', 'پ': 'p', 'ت': 't', 'ٹ': 't', 'ث': 's', 'ج': 'j', 'چ': 'ch', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ڈ': 'd', 'ذ': 'z', 'ر': 'r', 'ڑ': 'r', 'ز': 'z', 'ژ': 'zh', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'z', 'ط': 't', 'ظ': 'z', 'ع': '', 'غ': 'gh', 'ف': 'f', 'ڤ': 'v', 'ق': 'k', 'ك': 'k', 'گ': 'g', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ں': 'n', 'و': 'o', 'ه': 'h', 'ي': 'i', 'ء': '' };
  function arLatin(w) {
    let out = '';
    Array.from(arFold(w)).forEach((c, i, a) => {
      if (c === 'ه' && i === a.length - 1 && i > 0) { out += 'a'; return; }   // a word's last ه is mostly an "a" sound
      out += AR_L[c] != null ? AR_L[c] : c;
    });
    return out;
  }
  const isDev = w => /[ऀ-ॿ]/.test(w), isAr = w => /[؀-ۿ]/.test(w);
  // the consonants of a word: "kapusi", "capoosi", "kpusi" all give "kps"
  const skel = w => w.toLowerCase().replace(/ph/g, 'f').replace(/v/g, 'w').replace(/[ck]h?|q/g, 'k').replace(/[^a-z]/g, '').replace(/[aeiouyhw]/g, '').replace(/(.)\1+/g, '$1');

  /* ---- one word heard -> the spellings to try against the catalogue ---- */
  function forms(w) {
    const f = new Set([w]);
    (TR[w] || []).forEach(x => f.add(x));
    if (isDev(w)) f.add(devLatin(w));
    else if (isAr(w)) f.add(arLatin(w));
    // plural / spelling slips the catalogue does not have
    if (/^[a-z]{4,}s$/.test(w)) f.add(w.slice(0, -1));
    if (/^[a-z]{4,}es$/.test(w)) f.add(w.slice(0, -2));
    return [...f].filter(Boolean);
  }

  /* ---- a sentence -> tokens ---- */
  function tokens(text) {
    let s = ' ' + digits(String(text || '')).toLowerCase() + ' ';
    s = s.replace(/[“”„‟"]/g, ' " ').replace(/[’‘`´]/g, "'").replace(/''/g, ' " ');
    s = s.replace(/\b([a-z]{1,4})[-.](?=\d)/g, '$1');                     // k-0026, sgs-1010 -> k0026
    s = s.replace(/(\d)\s*\/\s*(\d)/g, '$1/$2');                       // 1 / 2 -> 1/2
    s = s.replace(/(\d),(\d{3})\b/g, '$1$2');                             // 1,000 -> 1000
    s = s.replace(/(\d)([a-zऀ-ॿ؀-ۿ])/g, '$1 $2').replace(/([a-z؀-ۿऀ-ॿ])(\d)/g, (m, a, b) => /[a-z]/.test(a) ? m : a + ' ' + b); // 18inch -> 18 inch; keep k0026, sgs1010 together
    s = s.replace(/\b(\d+(?:\.\d+)?)(mm|cm|kg|ltr|mtr|ft|in)\b/g, '$1 $2');
    s = s.replace(/[,،;؛!?¿¡]+/g, ' | ').replace(/\.(?!\d)/g, ' | ').replace(/[()\[\]{}*_=+<>]/g, ' ').replace(/[-–—](?!\d)/g, ' ');
    s = s.replace(/(\d+(?:\.\d+)?)\s*(?:x|×|into|by|बाई|في|ضرب)\s*(\d+(?:\.\d+)?)/g, '$1×$2');
    s = s.replace(/\b(\d+(?:\.\d+)?)\s+(?:to|se|से|سے|الى|إلى|لين|-)\s+(\d+(?:\.\d+)?)(?=\s*(?:mm|cm|m|inch|in|"|एमएम|ملي|مم|ملی)(?:\s|$))/g, '$1~$2');
    return s.split(/\s+/).filter(Boolean).map(w => isAr(w) ? arFold(w) : w);
  }

  // a number (digits, "1/2", "1.5", "1½") -> its value
  function val(x) {
    x = String(x);
    let m;
    if ((m = x.match(/^(\d+)?([½¼¾⅜⅛])$/))) return (+m[1] || 0) + { '½': .5, '¼': .25, '¾': .75, '⅜': .375, '⅛': .125 }[m[2]];
    if ((m = x.match(/^(\d+)[ -](\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
    if ((m = x.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
    if (/^\d+(\.\d+)?$/.test(x)) return +x;
    return NaN;
  }
  const FR_CH = { 0.125: '⅛', 0.25: '¼', 0.375: '⅜', 0.5: '½', 0.75: '¾' };
  // 1.5 -> 1½ (inch sizes are written that way)
  function inchText(v) { const w = Math.floor(v), f = Math.round((v - w) * 1000) / 1000; return (w || !FR_CH[f] ? (w ? String(w) : '') : '') + (FR_CH[f] || (f ? String(f).slice(1) : '')) + '"'; }

  /* ---- the words of one item -> { words, qty, sizes, bare, codes } ---- */
  function prep(text) {
    const T0 = tokens(text);
    // Arabic: "وخمسة" = "and five", "والمفتاح" = "and the wrench"; "المفتاح" = "the wrench"
    const T = [];
    T0.forEach(w => {
      if (isAr(w) && w.length > 2 && w[0] === 'و' && !NUM[w] && !TR[w] && (NUM[w.slice(1)] || TR[w.slice(1)] || UNIT[w.slice(1)] || QTYW.has(w.slice(1)) || FRW[w.slice(1)] != null || /^ال/.test(w.slice(1)))) { T.push('و'); w = w.slice(1); }
      if (isAr(w) && /^ال/.test(w) && w.length > 4 && !TR[w]) w = w.slice(2);
      T.push(w);
    });
    // words voice typing splits in two ("کیم لاک" -> camlock), and letters said one by one ("जी आई" -> gi)
    for (let i = 0; i < T.length - 1; i++) { const j2 = T[i] + T[i + 1]; if (TR[j2] && !TR[T[i]]) { T.splice(i, 2, j2); } }
    for (let i = 0; i < T.length; i++) {
      const L0 = letterOf(T[i]);
      if (!L0) continue;
      let j = i, run = '';
      while (j < T.length && letterOf(T[j]) && run.length < 4 && (j === i || !TR[T[j]])) { run += letterOf(T[j]); j++; }
      const typeNext = TYPEW.has(T[j]) || TYPEW.has(T[i - 1]);
      if (run.length >= 2 && !(run.length === 2 && /^\d/.test(T[j] || ''))) { if (run.length > 1 && (T.slice(i, j).some(w => !/^[a-z]$/.test(w)) || run.length <= 3)) { T.splice(i, j - i, run); } }
      else if (typeNext && run.length === 1) T[i] = 'ltr:' + run;
    }
    // pass 1: what each word is
    const items = [];
    for (let i = 0; i < T.length; i++) {
      const w = T[i], n = T[i + 1];
      if (w === '|') { items.push({ k: 'sep' }); continue; }
      if (DEGW.has(w)) { const p0 = items[items.length - 1]; if (p0) p0.nomerge = true; continue; }
      if (/^ltr:/.test(w)) { items.push({ k: 'word', w: w.slice(4) }); continue; }
      if ((w === 'do' || w === 'doh' || w === 'दो' || w === arFold('دو')) && (DOV.has(T[i - 1]) || n === undefined || n === '|')) continue;   // "bhej do", "likh do": give, not 2
      if (GIVE2.some(([a, b]) => w === a && (b === null || n === b))) { if (GIVE2.some(([a, b]) => w === a && b && n === b)) i++; continue; }
      if (SAVA.has(w) || SADE.has(w) || PAUNE.has(w)) { items.push({ k: 'mod', v: SAVA.has(w) ? .25 : SADE.has(w) ? .5 : -.25 }); continue; }
      if ((w === 'a' || w === 'an') && n && (FRW[n] != null || DOZ.has(n))) continue;
      if (DOZ.has(w)) { items.push({ k: 'doz' }); continue; }
      if (FRW[w] != null) { items.push({ k: 'num', v: val(FRW[w]), frac: true, word: true }); continue; }
      if (DUAL.has(w)) { items.push({ k: 'num', v: 2 }, { k: 'qw', w }); continue; }
      if (w === 'three' && (n === 'quarter' || n === 'quarters' || n === 'fourth' || n === 'fourths')) { items.push({ k: 'num', v: .75, frac: true }); i++; continue; }
      if (/^\d+(\.\d+)?[×~]\d+(\.\d+)?$/.test(w)) { items.push({ k: 'dim', v: w }); continue; }
      const nv = /^[\d½¼¾⅜⅛][\d.\/½¼¾⅜⅛]*$/.test(w) ? val(w) : NUM[w];
      if (nv != null && !isNaN(nv)) { items.push({ k: 'num', v: nv, word: !/\d/.test(w), w, frac: /[½¼¾⅜⅛\/]/.test(w) || (nv % 1 !== 0 && nv < 4) }); continue; }
      if (UNIT[w]) { items.push({ k: 'unit', u: UNIT[w] }); continue; }
      if (QTYW.has(w)) { items.push({ k: 'qw', w }); continue; }
      if (JOIN.has(w)) { items.push({ k: 'join' }); continue; }
      if (DROP.has(w)) continue;
      if (/^[a-z]?\d+[a-z]*$|^[a-z]+\d+[a-z\d]*$/.test(w) && /\d/.test(w) && /[a-z]/.test(w)) { items.push({ k: 'code', w }); continue; }
      items.push({ k: 'word', w });
    }
    // pass 2: numbers: "twenty five" = 25, "1 ½" = 1½, "sade 2" = 2½, "one and a half" = 1½, "5 و 20" = 25 (Arabic order)
    const X = [];
    for (let i = 0; i < items.length; i++) {
      const a = items[i], b = items[i + 1], c = items[i + 2];
      if (a.k === 'mod' && b && b.k === 'num') { X.push({ k: 'num', v: b.v + a.v, frac: true }); i++; continue; }
      if (a.k === 'mod' && b && b.k === 'unit' && b.u === 'in') { X.push({ k: 'num', v: 1 + a.v, frac: true }); continue; }
      if (a.k === 'mod') continue;
      if (a.k === 'unit' && a.u === 'in' && b && b.k === 'join' && c && c.k === 'num' && c.frac && c.v < 1) { const p0 = X[X.length - 1]; if (p0 && p0.k === 'num' && !p0.frac) { p0.v += c.v; p0.frac = true; X.push(a); } else { X.push({ k: 'num', v: 1 + c.v, frac: true }); X.push(a); } i += 2; continue; }
      if (a.k === 'num' && !a.frac && b && b.k === 'doz') { X.push({ k: 'qty', v: a.v * 12 }); i++; continue; }
      if (a.k === 'doz') { X.push({ k: 'qty', v: 12 }); continue; }
      if (a.k === 'num' && a.word && !a.nomerge && TENS.has(a.v) && b && b.k === 'num' && b.word && b.v > 0 && b.v < 10 && !b.frac) { X.push({ k: 'num', v: a.v + b.v }); i++; continue; }
      if (a.k === 'num' && a.v < 10 && !a.frac && b && b.k === 'join' && c && c.k === 'num' && TENS.has(c.v) && a.word && c.word) { X.push({ k: 'num', v: a.v + c.v }); i += 2; continue; }
      if (a.k === 'num' && a.v === 100 && a.word && X.length && X[X.length - 1].k === 'num' && X[X.length - 1].v < 10) { X[X.length - 1].v *= 100; continue; }
      if (a.k === 'num' && !a.frac && a.v < 10 && b && b.k === 'num' && b.frac && b.v < 1) { X.push({ k: 'num', v: a.v + b.v, frac: true }); i++; continue; }
      if (a.k === 'num' && !a.frac && b && b.k === 'join' && c && c.k === 'num' && c.frac && c.v < 1) { X.push({ k: 'num', v: a.v + c.v, frac: true }); i += 2; continue; }
      X.push(a);
    }
    // pass 3: numbers next to units are sizes, next to pack words quantities
    const Y = [];
    for (let i = 0; i < X.length; i++) {
      const a = X[i], b = X[i + 1], p = Y[Y.length - 1];
      if (a.k === 'num' && b && b.k === 'unit') { Y.push({ k: 'size', v: a.v, u: b.u }); i++; continue; }
      if (a.k === 'dim' && b && b.k === 'unit') { Y.push({ k: 'size', dim: a.v, u: b.u }); i++; continue; }
      if (a.k === 'dim') { Y.push({ k: 'size', dim: a.v, u: '' }); continue; }
      if (a.k === 'unit' && p && p.k === 'num' && p.v !== undefined) { Y[Y.length - 1] = { k: 'size', v: p.v, u: a.u }; continue; }   // (already joined above; safety)
      if (a.k === 'unit' && b && b.k === 'num' && a.u !== 'in') { Y.push({ k: 'size', v: b.v, u: a.u }); i++; continue; }   // Arabic "مم 42" is rare; keep
      if (a.k === 'unit') continue;
      if (a.k === 'num' && b && b.k === 'qw') { Y.push({ k: 'qty', v: a.v }); i++; continue; }
      if (a.k === 'qw' && b && b.k === 'num' && !(X[i + 2] && X[i + 2].k === 'unit')) { Y.push({ k: 'qty', v: b.v }); i++; continue; }
      if (a.k === 'qw') continue;
      if (a.k === 'num' && a.frac && a.v < 10) { Y.push({ k: 'size', v: a.v, u: 'in', guess: true }); continue; }   // "1½" alone is an inch size
      Y.push(a);
    }
    // pass 4: cut into items: at "and" / commas, and where a new number starts after an item that already has words and a number
    const segs = []; let cur = null;
    const fresh = () => ({ toks: [], words: [], qty: null, sizes: [], bare: [], codes: [], raw: [] });
    const has = (sg, k) => sg.toks.some(x => x.k === k);
    const flush = () => { if (cur && cur.toks.length) segs.push(cur); cur = null; };
    for (let i = 0; i < Y.length; i++) {
      const a = Y[i];
      if (a.k === 'sep' || a.k === 'join') { if (cur && cur.toks.some(x => x.k === 'word' || x.k === 'code')) flush(); continue; }
      if (!cur) cur = fresh();
      const nums = cur.toks.filter(x => x.k === 'num' || x.k === 'qty' || x.k === 'size').length, words = cur.toks.some(x => x.k === 'word' || x.k === 'code');
      const lastWord = cur.toks.length && (cur.toks[cur.toks.length - 1].k === 'word' || cur.toks[cur.toks.length - 1].k === 'code');
      // "pipe wrench 18 inch 5 cutter": a number after words and a number, followed by words, starts the next item
      if ((a.k === 'num' || a.k === 'qty') && words && nums && !lastWord) {
        const nx = Y[i + 1];
        if (nx && (nx.k === 'word' || nx.k === 'code')) { flush(); cur = fresh(); }
      }
      cur.toks.push(a);
    }
    flush();
    // an item with no words at all ("..., 18 inch, 2 pieces") belongs to the one before it
    const out = [];
    segs.forEach(sg => {
      const prev = out[out.length - 1];
      if (!sg.toks.some(x => x.k === 'word' || x.k === 'code') && prev) {
        if (sg.toks.some(x => x.k === 'size') && prev.toks.some(x => x.k === 'size')) out.push({ toks: prev.toks.filter(x => x.k === 'word' || x.k === 'code').concat(sg.toks), words: [], qty: null, sizes: [], bare: [], codes: [], raw: [] });
        else prev.toks.push(...sg.toks);
      }
      else out.push(sg);
    });
    return out.map(sg => {
      const firstWord = sg.toks.findIndex(x => x.k === 'word' || x.k === 'code');
      sg.toks.forEach((x, i) => {
        if (x.k === 'word') { sg.words.push({ w: x.w, f: forms(x.w) }); sg.raw.push(x.w); }
        else if (x.k === 'code') { sg.codes.push(x.w); sg.raw.push(x.w); }
        else if (x.k === 'qty') { if (sg.qty == null) sg.qty = x.v; else sg.qty += 0; sg.raw.push(String(x.v)); }
        else if (x.k === 'size') { sg.sizes.push(x.dim ? { dim: x.dim, u: x.u } : { v: x.v, u: x.u, guess: !!x.guess }); sg.raw.push(x.dim || (x.u === 'in' ? inchText(x.v) : x.v + x.u)); }
        else if (x.k === 'num') { sg.bare.push({ v: x.v, lead: firstWord < 0 || i < firstWord, word: !!x.word }); sg.raw.push(String(x.v)); }
      });
      // part numbers said in pieces: "k 0026", "sgs 6 3 1 1", "s g s 1010"
      const pieces = sg.toks.filter(x => x.k === 'word' || x.k === 'code' || (x.k === 'num' && Number.isInteger(x.v) && !x.word) || (x.k === 'num' && x.word && x.v < 10)).map(x => x.k === 'num' ? (x.w && /^\d+$/.test(x.w) ? x.w : String(x.v)) : x.w);
      const seen = new Set();
      for (let i = 0; i < pieces.length; i++) {
        let j = '';
        for (let k = i; k < Math.min(pieces.length, i + 8); k++) {
          j += pieces[k].replace(/[^a-z0-9]/g, '');
          if (/\d/.test(j) && /[a-z]/.test(j) && j.length >= 3) seen.add(j);
          if (/^\d+$/.test(j) && j.length >= 4) seen.add(j);
        }
      }
      sg.codes = [...new Set(sg.codes.concat([...seen]))];
      delete sg.toks;
      sg.text = sg.raw.join(' ');
      return sg;
    });
  }

  const isFill = w => { w = isAr(w) ? arFold(w) : String(w).toLowerCase(); return DROP.has(w) || NUM[w] != null || JOIN.has(w) || QTYW.has(w) || !!UNIT[w] || DOZ.has(w) || FRW[w] != null || SAVA.has(w) || SADE.has(w) || PAUNE.has(w); };
  window.FT_VOICE_TEXT = { isFill, prep, tokens, forms, skel, devLatin, arLatin, arFold, digits, inchText, val };
})();
