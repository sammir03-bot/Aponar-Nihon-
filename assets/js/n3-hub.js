// Only the display settings are local to this view. learning-hub-pro.js owns lesson progress.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const all = selector => [...document.querySelectorAll(selector)];
  const cards = all('#grid [data-scene]');
  const buttons = all('[data-library-filter]');
  const search = $('library-search');
  const popup = $('pop');
  const number = n => n.toLocaleString(document.documentElement.lang || 'bn');
  const read = key => {
    try { return JSON.parse(localStorage.getItem('aponarNihon:n3:' + key)); }
    catch { return null; }
  };
  function save(key, value) {
    try { localStorage.setItem('aponarNihon:n3:' + key, JSON.stringify(value)); }
    catch { /* Still usable when the browser disallows persistence. */ }
  }
  const ids = read('bookmarks');
  const saved = new Set(Array.isArray(ids) ? ids.filter(id => cards.some(c => c.dataset.scene === id)) : []);
  let category = location.hash === '#quartet' ? 'quartet' : 'all';
  let bookmarksOnly = false;

  // The page packs supply the original course descriptions and navigation.
  // Keep the new landscape controls, captions and flashcard answers in the same locale.
  const language = document.documentElement.lang;
  const labels = language !== 'bn' && {
    en: {
      title: "Study", subtitle: "From words to sentences", view: "View courses", courses: "Courses",
      plan: "Plan", all: "All", search: "Search", bookmarks: "Bookmarks",
      preview: "Preview", bookmark: "Bookmark", day: "Day", night: "Night",
      replay: "Replay motion", show: "Show meaning", hide: "Hide meaning", next: "Next",
      close: "Close",
      cards: {
        "vocabulary": "42 items", "kanji": "293 kanji", "grammar": "113 rules", "passage": "21 texts", "matome": "Review",
        "quartet-grammar": "55 grammar points", "quartet-study": "Four skills", "reading": "Reading practice", "mock": "10 full tests"
      },
      examples: [
        ["Speaking of…", "Speaking of spring, I think of cherry blossoms."],
        ["If it’s…", "I can play the piano, but I can’t play the guitar."],
        ["Just as…", "Enter your name as shown on the screen."]
      ]
    },
    ja: {
      title: "がくしゅう", subtitle: "ことばから ぶんへ", view: "コースをみる", courses: "コース",
      plan: "けいかく", all: "すべて", search: "けんさく", bookmarks: "ブックマーク",
      preview: "プレビュー", bookmark: "ブックマーク", day: "ひる", night: "よる",
      replay: "もういちど", show: "いみをみる", hide: "いみをかくす", next: "つぎへ",
      close: "とじる",
      cards: {
        "vocabulary": "ごい · 42テーマ", "kanji": "かんじ · 293じ", "grammar": "ぶんぽう · 113", "passage": "21のぶんしょう", "matome": "ふくしゅう",
        "quartet-grammar": "ぶんぽう · 55", "quartet-study": "4つのスキル", "reading": "どっかい", "mock": "もぎテスト · 10"
      },
      examples: [
        ["〜のはなしをすると", "はるといえば、さくらをおもいだします。"],
        ["〜のことだったら", "ピアノならひけますが、ギターはひけません。"],
        ["〜とおなじように", "がめんのとおりに、なまえをいれてください。"]
      ]
    },
    vi: {
      title: "Học tập", subtitle: "Từ từ vựng đến câu", view: "Xem khóa học", courses: "Khóa học",
      plan: "Kế hoạch", all: "Tất cả", search: "Tìm kiếm", bookmarks: "Đã lưu",
      preview: "Xem trước", bookmark: "Lưu", day: "Ngày", night: "Đêm",
      replay: "Phát lại", show: "Xem nghĩa", hide: "Ẩn nghĩa", next: "Tiếp",
      close: "Đóng",
      cards: {
        "vocabulary": "42 mục", "kanji": "293 chữ Hán", "grammar": "113 quy tắc", "passage": "21 bài đọc", "matome": "Ôn tập",
        "quartet-grammar": "55 mẫu câu", "quartet-study": "Bốn kỹ năng", "reading": "Luyện đọc", "mock": "10 đề thi"
      },
      examples: [
        ["Nói đến…", "Nói đến mùa xuân, tôi nhớ đến hoa anh đào."],
        ["Nếu là…", "Tôi chơi được piano nhưng không chơi được guitar."],
        ["Đúng như…", "Hãy nhập tên như trên màn hình."]
      ]
    },
    hi: {
      title: "अध्ययन", subtitle: "शब्दों से वाक्यों तक", view: "कोर्स देखें", courses: "कोर्स",
      plan: "योजना", all: "सभी", search: "खोजें", bookmarks: "बुकमार्क",
      preview: "झलक", bookmark: "बुकमार्क करें", day: "दिन", night: "रात",
      replay: "फिर चलाएँ", show: "अर्थ देखें", hide: "अर्थ छिपाएँ", next: "अगला",
      close: "बंद करें",
      cards: {
        "vocabulary": "42 इकाइयाँ", "kanji": "293 कांजी", "grammar": "113 नियम", "passage": "21 पाठ", "matome": "दोहराएँ",
        "quartet-grammar": "55 व्याकरण बिंदु", "quartet-study": "चार कौशल", "reading": "पठन अभ्यास", "mock": "10 परीक्षाएँ"
      },
      examples: [
        ["…की बात करें तो", "वसंत की बात आते ही मुझे चेरी के फूल याद आते हैं।"],
        ["अगर…", "मैं पियानो बजा सकता हूँ, पर गिटार नहीं।"],
        ["ठीक जैसे…", "स्क्रीन पर दिखाए अनुसार अपना नाम दर्ज करें।"]
      ]
    },
    ne: {
      title: "अध्ययन", subtitle: "शब्ददेखि वाक्यसम्म", view: "कोर्स हेर्नुहोस्", courses: "कोर्स",
      plan: "योजना", all: "सबै", search: "खोज्नुहोस्", bookmarks: "बुकमार्क",
      preview: "झलक", bookmark: "बुकमार्क गर्नुहोस्", day: "दिन", night: "रात",
      replay: "फेरि चलाउनुहोस्", show: "अर्थ हेर्नुहोस्", hide: "अर्थ लुकाउनुहोस्", next: "अर्को",
      close: "बन्द गर्नुहोस्",
      cards: {
        "vocabulary": "४२ एकाइ", "kanji": "२९३ कान्जी", "grammar": "११३ नियम", "passage": "२१ पाठ", "matome": "पुनरावृत्ति",
        "quartet-grammar": "५५ व्याकरण बुँदा", "quartet-study": "चार सीप", "reading": "पठन अभ्यास", "mock": "१० परीक्षा"
      },
      examples: [
        ["…को कुरा गर्दा", "वसन्तको कुरा गर्दा मलाई साकुराका फूल याद आउँछन्।"],
        ["यदि…भने", "पियानो त बजाउन सक्छु तर गितार बजाउन सक्दिनँ।"],
        ["ठ्याक्कै …अनुसार", "स्क्रिनमा देखाएअनुसार आफ्नो नाम लेख्नुहोस्।"]
      ]
    },
    zh: {
      title: "学习", subtitle: "从词到句", view: "查看课程", courses: "课程",
      plan: "计划", all: "全部", search: "搜索", bookmarks: "收藏夹",
      preview: "预览", bookmark: "收藏", day: "日间", night: "夜间",
      replay: "重播动画", show: "查看含义", hide: "隐藏含义", next: "下一个",
      close: "关闭",
      cards: {
        "vocabulary": "42 项词汇主题", "kanji": "293 个汉字", "grammar": "113 条语法", "passage": "21 篇文章", "matome": "复习",
        "quartet-grammar": "55 个语法点", "quartet-study": "四项技能", "reading": "阅读练习", "mock": "10 套模拟题"
      },
      examples: [
        ["说到…", "说到春天，我就想起樱花。"],
        ["如果是…", "钢琴我会弹，但吉他我不会。"],
        ["按照…", "请按照屏幕上的说明输入姓名。"]
      ]
    },
    ar: {
      title: "دراسة", subtitle: "من الكلمات إلى الجمل", view: "عرض الدروس", courses: "الدروس",
      plan: "الخطة", all: "الكل", search: "بحث", bookmarks: "المحفوظات",
      preview: "معاينة", bookmark: "حفظ", day: "نهار", night: "ليل",
      replay: "إعادة الحركة", show: "عرض المعنى", hide: "إخفاء المعنى", next: "التالي",
      close: "إغلاق",
      cards: {
        "vocabulary": "٤٢ موضوعًا", "kanji": "٢٩٣ كانجي", "grammar": "١١٣ قاعدة", "passage": "٢١ نصًا", "matome": "مراجعة",
        "quartet-grammar": "٥٥ قاعدة", "quartet-study": "أربع مهارات", "reading": "تدريب القراءة", "mock": "١٠ اختبارات"
      },
      examples: [
        ["عند الحديث عن…", "حين يذكر الربيع أتذكر أزهار الكرز."],
        ["إذا كان…", "أستطيع عزف البيانو لكن لا أستطيع عزف الغيتار."],
        ["كما…", "أدخل اسمك كما هو موضح على الشاشة."]
      ]
    },
    ur: {
      title: "مطالعہ", subtitle: "الفاظ سے جملوں تک", view: "کورس دیکھیں", courses: "کورس",
      plan: "منصوبہ", all: "سب", search: "تلاش", bookmarks: "بک مارکس",
      preview: "جھلک", bookmark: "بک مارک کریں", day: "دن", night: "رات",
      replay: "دوبارہ چلائیں", show: "معنی دیکھیں", hide: "معنی چھپائیں", next: "اگلا",
      close: "بند کریں",
      cards: {
        "vocabulary": "۴۲ موضوعات", "kanji": "۲۹۳ کانجی", "grammar": "۱۱۳ اصول", "passage": "۲۱ عبارتیں", "matome": "دہرائی",
        "quartet-grammar": "۵۵ قواعد", "quartet-study": "چار مہارتیں", "reading": "پڑھنے کی مشق", "mock": "۱۰ امتحانات"
      },
      examples: [
        ["…کی بات ہو تو", "بہار کی بات ہوتی ہے تو مجھے چیری کے پھول یاد آتے ہیں۔"],
        ["اگر…", "میں پیانو بجا سکتا ہوں مگر گٹار نہیں۔"],
        ["بالکل جیسے…", "اسکرین پر دکھائے گئے طریقے سے اپنا نام درج کریں۔"]
      ]
    },
    id: {
      title: "Belajar", subtitle: "Dari kata ke kalimat", view: "Lihat kursus", courses: "Kursus",
      plan: "Rencana", all: "Semua", search: "Cari", bookmarks: "Tersimpan",
      preview: "Pratinjau", bookmark: "Simpan", day: "Siang", night: "Malam",
      replay: "Putar ulang", show: "Lihat arti", hide: "Sembunyikan arti", next: "Berikutnya",
      close: "Tutup",
      cards: {
        "vocabulary": "42 topik", "kanji": "293 kanji", "grammar": "113 pola", "passage": "21 teks", "matome": "Ulasan",
        "quartet-grammar": "55 pola kalimat", "quartet-study": "Empat keterampilan", "reading": "Latihan membaca", "mock": "10 ujian"
      },
      examples: [
        ["Bicara soal…", "Bicara soal musim semi, saya teringat bunga sakura."],
        ["Kalau…", "Saya bisa bermain piano, tetapi tidak bisa bermain gitar."],
        ["Sesuai dengan…", "Masukkan nama sesuai petunjuk di layar."]
      ]
    },
    fil: {
      title: "Aral", subtitle: "Mula salita tungong pangungusap", view: "Mga kurso", courses: "Kurso",
      plan: "Plano", all: "Lahat", search: "Hanapin", bookmarks: "Naka-save",
      preview: "Silipin", bookmark: "I-save", day: "Araw", night: "Gabi",
      replay: "Ulitin", show: "Ipakita ang kahulugan", hide: "Itago ang kahulugan", next: "Susunod",
      close: "Isara",
      cards: {
        "vocabulary": "42 paksa", "kanji": "293 kanji", "grammar": "113 tuntunin", "passage": "21 teksto", "matome": "Balik-aral",
        "quartet-grammar": "55 tuntunin", "quartet-study": "Apat na kasanayan", "reading": "Pagbasa", "mock": "10 pagsusulit"
      },
      examples: [
        ["Kapag pinag-uusapan ang…", "Kapag tagsibol ang pinag-uusapan, naaalala ko ang mga bulaklak ng sakura."],
        ["Kung…", "Marunong akong tumugtog ng piano pero hindi ng gitara."],
        ["Gaya ng…", "Ilagay ang pangalan mo gaya ng nakasaad sa screen."]
      ]
    },
    ml: {
      title: "പഠനം", subtitle: "വാക്കുകളിൽ നിന്ന് വാക്യങ്ങളിലേക്ക്", view: "കോഴ്സുകൾ", courses: "കോഴ്സ്",
      plan: "പദ്ധതി", all: "എല്ലാം", search: "തിരയുക", bookmarks: "ബുക്ക്മാർക്കുകൾ",
      preview: "പ്രിവ്യൂ", bookmark: "സൂക്ഷിക്കുക", day: "പകൽ", night: "രാത്രി",
      replay: "വീണ്ടും കാണുക", show: "അർഥം കാണുക", hide: "അർഥം മറയ്ക്കുക", next: "അടുത്തത്",
      close: "അടയ്ക്കുക",
      cards: {
        "vocabulary": "42 വിഷയങ്ങൾ", "kanji": "293 കാഞ്ചി", "grammar": "113 നിയമങ്ങൾ", "passage": "21 പാഠങ്ങൾ", "matome": "ആവർത്തനം",
        "quartet-grammar": "55 വ്യാകരണ പാഠങ്ങൾ", "quartet-study": "നാല് കഴിവുകൾ", "reading": "വായനാപരിശീലനം", "mock": "10 പരീക്ഷകൾ"
      },
      examples: [
        ["…എന്നു പറഞ്ഞാൽ", "വസന്തം എന്നു പറഞ്ഞാൽ എനിക്ക് ചെറി പൂക്കൾ ഓർമ വരും."],
        ["…ആണെങ്കിൽ", "എനിക്ക് പിയാനോ വായിക്കാം, പക്ഷേ ഗിറ്റാർ വായിക്കാനാവില്ല."],
        ["…അതുപോലെ", "സ്ക്രീനിൽ കാണുന്നതുപോലെ പേര് നൽകുക."]
      ]
    },
    my: {
      title: "သင်ယူရန်", subtitle: "စကားလုံးမှ ဝါကျသို့", view: "သင်ခန်းစာများ", courses: "သင်ခန်းစာ",
      plan: "အစီအစဉ်", all: "အားလုံး", search: "ရှာရန်", bookmarks: "မှတ်ထားသည်",
      preview: "ကြိုကြည့်ရန်", bookmark: "မှတ်ရန်", day: "နေ့", night: "ည",
      replay: "ပြန်ဖွင့်ရန်", show: "အဓိပ္ပာယ်ပြရန်", hide: "အဓိပ္ပာယ်ဖျောက်ရန်", next: "နောက်တစ်ခု",
      close: "ပိတ်ရန်",
      cards: {
        "vocabulary": "ခေါင်းစဉ် ၄၂ ခု", "kanji": "ခန်းဂျိ ၂၉၃ လုံး", "grammar": "စည်းမျဉ်း ၁၁၃ ခု", "passage": "စာပိုဒ် ၂၁ ပုဒ်", "matome": "ပြန်လေ့လာရန်",
        "quartet-grammar": "သဒ္ဒါ ၅၅ ခု", "quartet-study": "စွမ်းရည် ၄ မျိုး", "reading": "စာဖတ်လေ့ကျင့်ရန်", "mock": "စာမေးပွဲ ၁၀ ခု"
      },
      examples: [
        ["…အကြောင်းပြောရင်", "နွေဦးအကြောင်းပြောရင် ဆာကူရာပန်းတွေကို သတိရတယ်။"],
        ["…ဆိုရင်", "ပီယာနိုတော့ တီးတတ်ပေမဲ့ ဂီတာ မတီးတတ်ပါဘူး။"],
        ["…အတိုင်း", "မျက်နှာပြင်မှာ ပြထားတဲ့အတိုင်း နာမည်ကို ထည့်ပါ။"]
      ]
    },
    si: {
      title: "අධ්‍යයනය", subtitle: "වචනවලින් වාක්‍ය වෙත", view: "පාඨමාලා බලන්න", courses: "පාඨමාලා",
      plan: "සැලැස්ම", all: "සියල්ල", search: "සොයන්න", bookmarks: "සුරැකි දෑ",
      preview: "පෙරදසුන", bookmark: "සුරකින්න", day: "දහවල්", night: "රාත්‍රී",
      replay: "නැවත පෙන්වන්න", show: "අර්ථය බලන්න", hide: "අර්ථය සඟවන්න", next: "ඊළඟ",
      close: "වසන්න",
      cards: {
        "vocabulary": "මාතෘකා 42", "kanji": "කන්ජි 293", "grammar": "නීති 113", "passage": "ඡේද 21", "matome": "පුනරීක්ෂණය",
        "quartet-grammar": "ව්‍යාකරණ 55", "quartet-study": "කුසලතා හතර", "reading": "කියවීම", "mock": "විභාග 10"
      },
      examples: [
        ["…ගැන කියන විට", "වසන්තය ගැන කියන විට මට සකුරා මල් මතක් වෙනවා."],
        ["…නම්", "මට පියානෝව වාදනය කළ හැකියි, නමුත් ගිටාරය බැහැ."],
        ["…අනුව", "තිරයේ පෙන්වා ඇති පරිදි නම ඇතුළත් කරන්න."]
      ]
    }
  }[language];
  if (labels) {
    const one = selector => document.querySelector(selector);
    const name = (el, text) => {
      el.setAttribute('aria-label', text);
      if (el.title) el.title = text;
    };
    one('#hero h1 em').textContent = labels.title;
    $('sub').textContent = labels.subtitle;
    $('heroCta').firstChild.textContent = labels.view + ' ';
    $('empty').querySelector('button').textContent = labels.view;
    one('#course > .row h2').firstChild.textContent = labels.courses + ' ';
    one('[data-library-filter="all"] [aria-hidden]').textContent = labels.all;
    all('.topnav a, .bottom-nav a').forEach(link => {
      const text = {'#course': labels.courses, '#planner': labels.plan}[link.hash];
      if (text) (link.querySelector('span') || link).textContent = text;
    });
    name($('searchBtn'), labels.search);
    name(search, labels.search);
    search.placeholder = labels.search + '…';
    name($('saved'), labels.bookmarks);
    name($('replay'), labels.replay);
    name(one('.weekly'), labels.plan);
    name(one('.switch'), labels.day + ' / ' + labels.night);
    name(one('.switch button:first-child'), labels.day);
    name(one('.switch button:last-child'), labels.night);
    name(one('#flash .icon'), labels.next);
    name(one('#pop button'), labels.close);
    cards.forEach(card => {
      const caption = labels.cards[card.dataset.scene];
      if (!caption) return;
      card.querySelector('.words > span').textContent = caption;
      const title = card.querySelector('.words strong').textContent + ' · ' + caption;
      name(card.querySelector('.peek'), labels.preview + ' · ' + title);
      name(card.querySelector('.pin'), labels.bookmark + ' · ' + title);
    });
  }

  function replay() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const svg = $('hero').querySelector('.zen');
    svg.replaceWith(svg.cloneNode(true));
    for (const card of cards) {
      const bounds = card.getBoundingClientRect();
      if (bounds.top < innerHeight && bounds.bottom > 0) {
        card.classList.remove('moving');
        void card.offsetWidth;
        card.classList.add('moving');
      }
    }
  }
  function theme(value) {
    document.body.dataset.tone = value;
    document.querySelector('meta[name="theme-color"]').content = value === 'night' ? '#080e1c' : '#f7f5ee';
    all('.switch button').forEach((button, i) => {
      const mode = i ? 'night' : 'day';
      button.setAttribute('aria-pressed', String(mode === value));
      button.onclick = () => { theme(mode); save('theme', mode); replay(); };
    });
  }
  theme(read('theme') === 'day' ? 'day' : 'night');
  $('replay').onclick = replay;

  function fitGrid() {
    const visible = cards.filter(card => !card.hidden);
    $('grid').classList.toggle('pair', visible.length === 2);
    const twoColumns = getComputedStyle($('grid')).gridTemplateColumns.split(' ').length === 2;
    const wide = visible.length === 1 || (twoColumns && visible.length % 2 === 1);
    cards.forEach(card => card.classList.toggle('wide', wide && card === visible.at(-1)));
  }
  const normalize = text => text.toLowerCase().replace(/\s+/g,' ').trim();
  function filter() {
    const query = normalize(search.value);
    let count = 0;
    for (const card of cards) {
      const link = card.querySelector('[data-track]');
      const marked = saved.has(link.dataset.track);
      card.querySelector('.pin').setAttribute('aria-pressed', String(marked));
      card.hidden = (category !== 'all' && category !== link.dataset.libraryCategory)
        || (bookmarksOnly && !marked)
        || !normalize(link.textContent + ' ' + (link.dataset.search || '')).includes(query);
      if (!card.hidden) count++;
    }
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.libraryFilter === category)));
    $('saved').setAttribute('aria-pressed', String(bookmarksOnly));
    $('number').textContent = number(saved.size);
    $('result').textContent = number(count);
    $('empty').hidden = count !== 0;
    fitGrid();
  }
  function reset(next = 'all') {
    bookmarksOnly = false;
    category = next;
    search.value = '';
    filter();
  }
  function searchBox(open) {
    search.parentElement.classList.toggle('open', open);
    $('searchBtn').setAttribute('aria-expanded', String(open));
    $('searchBtn').querySelector('use').setAttribute('href', open ? '#close' : '#search');
    if (open) search.focus();
    else { search.value = ''; filter(); $('searchBtn').focus(); }
  }
  $('searchBtn').onclick = () => searchBox(!search.parentElement.classList.contains('open'));
  search.onkeydown = event => {
    if (event.key === 'Escape' && $('searchBtn').offsetWidth) searchBox(false);
  };
  search.oninput = filter;
  buttons.forEach(b => b.onclick = () => { category = b.dataset.libraryFilter; filter(); });
  $('saved').onclick = () => { bookmarksOnly = !bookmarksOnly; filter(); };
  $('empty').querySelector('button').onclick = () => reset();
  $('heroCta').onclick = () => reset();
  addEventListener('resize', fitGrid);
  addEventListener('hashchange', () => { if (location.hash === '#quartet') reset('quartet'); });

  function openDialog(title, content) {
    $('hint').replaceChildren(title);
    $('inside').replaceChildren(content);
    popup.showModal();
    popup.scrollTop = 0;
  }
  popup.querySelector('button').onclick = () => popup.close();
  popup.addEventListener('close', () => $('inside').replaceChildren());
  popup.onclick = event => {
    if (event.target !== popup) return;
    const r = popup.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) popup.close();
  };
  function preview(card) {
    const link = card.querySelector('[data-track]');
    const copy = link.querySelector('.description').cloneNode(true);
    const art = document.createElement('div');
    art.className = 'moving';
    if (window.N3Landscape) art.innerHTML = window.N3Landscape(card.dataset.scene, 'preview');
    copy.prepend(art);
    const go = copy.querySelector('.lh-card-action');
    const action = document.createElement('button');
    action.className = 'primary';
    action.append(go);
    action.onclick = () => { popup.close(); link.click(); };
    copy.append(action);
    openDialog(copy.querySelector('.lh-card-kicker'), copy);
  }
  const observer = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('moving');
      observer.unobserve(entry.target);
    }
  }, {threshold: .15});
  cards.forEach((card, i) => {
    const id = card.dataset.scene;
    if (window.N3Landscape) card.querySelector('.panorama').innerHTML = window.N3Landscape(id, 'scene' + i);
    if (observer) observer.observe(card);
    const pin = card.querySelector('.pin');
    const book = card.querySelector('.peek');
    pin.hidden = book.hidden = false;
    book.onclick = () => preview(card);
    pin.onclick = () => {
      if (saved.has(id)) saved.delete(id); else saved.add(id);
      save('bookmarks', [...saved]);
      filter();
    };
  });
  document.querySelector('[data-library-controls]').hidden = false;
  document.querySelector('.popwrap').hidden = false;
  if (location.hash === '#course') search.parentElement.classList.add('open');
  $('searchBtn').setAttribute('aria-expanded', String(search.parentElement.classList.contains('open')));
  filter();

  // The dialog uses proxy checkboxes so the shared tracker counts each task only once.
  const checks = all('[data-plan-check]');
  function weeklyCount() {
    $('counter').textContent = number(checks.filter(c => c.checked).length) + '/' + number(checks.length);
  }
  checks.forEach(check => check.addEventListener('change', weeklyCount));
  document.querySelector('.weekly').onclick = () => {
    const copy = document.querySelector('#planner .tasks').cloneNode(true);
    copy.querySelectorAll('input').forEach((input, i) => {
      input.removeAttribute('data-plan-check');
      input.checked = checks[i].checked;
      input.onchange = () => checks[i].click();
    });
    openDialog(document.querySelector('#planner h3').textContent, copy);
  };
  weeklyCount();
  addEventListener('pageshow', weeklyCount);

  const samples = [
    [
        "N といえば",
        "…এর কথা বললে / …বলতেই মনে পড়ে",
        "<ruby>春<rt>はる</rt></ruby>といえば、<ruby>桜<rt>さくら</rt></ruby>を<ruby>思<rt>おも</rt></ruby>い<ruby>出<rt>だ</rt></ruby>します。",
        "বসন্তের কথা বললেই সাকুরা ফুল মনে পড়ে।",
        "quartet1-ch1-01/lesson"
    ],
    [
        "～なら",
        "যদি সেই পরিস্থিতি হয় / …হলে",
        "ピアノなら<ruby>弾<rt>ひ</rt></ruby>けますが、ギターなら<ruby>弾<rt>ひ</rt></ruby>けません。",
        "পিয়ানো হলে বাজাতে পারি, তবে গিটার হলে বাজাতে পারি না।",
        "quartet1-ch1-02/lesson"
    ],
    [
        "～とおり（に）／～どおり（に）",
        "ঠিক …অনুযায়ী / যেমন বলা হয়েছে তেমন",
        "<ruby>画面<rt>がめん</rt></ruby>に<ruby>書<rt>か</rt></ruby>いてあるとおりに、<ruby>名前<rt>なまえ</rt></ruby>を<ruby>入<rt>い</rt></ruby>れてください。",
        "স্ক্রিনে যেমন লেখা আছে, সেভাবে নাম লিখুন।",
        "quartet1-ch1-03/lesson"
    ]
];
  let index = 0;
  const reveal = $('flash').querySelector('.textbtn');
  const showText = labels ? labels.show : 'অর্থ দেখুন';
  const hideText = labels ? labels.hide : 'অর্থ লুকান';
  function showSample() {
    const [form, fallbackMeaning, sentence, fallbackTranslation, url] = samples[index];
    const [meaning, translation] = labels ? labels.examples[index] : [fallbackMeaning, fallbackTranslation];
    $('pg').textContent = number(index + 1) + '/' + number(samples.length);
    $('example').innerHTML = '<a lang="ja">' + form + ' ↗</a><div lang="ja">' + sentence + '</div><p hidden>' + meaning + '<br>' + translation + '</p>';
    const lesson = new URL(document.querySelector('[data-track="quartet-grammar"]').href);
    lesson.hash = url;
    $('example').querySelector('a').href = lesson.href;
    reveal.textContent = showText;
  }
  reveal.onclick = () => {
    const answer = $('example').querySelector('p');
    answer.hidden = !answer.hidden;
    reveal.textContent = answer.hidden ? showText : hideText;
  };
  $('flash').querySelector('.icon').onclick = () => { index = (index + 1) % samples.length; showSample(); };
  showSample();
})();
