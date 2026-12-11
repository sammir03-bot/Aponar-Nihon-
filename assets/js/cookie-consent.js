(() => {
  const storageKey = 'aponarNihonCookieConsent';
  const hasChoice = () => {
    try {
      const choice = localStorage.getItem(storageKey);
      return choice === 'accepted' || choice === 'essential';
    } catch {
      return false;
    }
  };

  if (hasChoice()) return;

  // Description, privacy link, Accept, Only essential, accessible region name.
  const messages = {
    bn: ['লগইন, পছন্দের সেটিংস ও শেখার অগ্রগতি সংরক্ষণে আমরা ব্রাউজারের প্রয়োজনীয় স্টোরেজ ব্যবহার করি।', 'গোপনীয়তা নীতি', 'গ্রহণ করুন', 'শুধু প্রয়োজনীয়', 'কুকি সেটিংস'],
    en: ['We use essential browser storage for sign-in, preferences and learning progress.', 'Privacy policy', 'Accept', 'Only essential', 'Cookie preferences'],
    ja: ['ログイン、設定、学習の進捗の保存に、ブラウザーの必須ストレージを使用します。', 'プライバシーポリシー', '同意する', '必須のみ', 'Cookie の設定'],
    vi: ['Chúng tôi dùng bộ nhớ thiết yếu của trình duyệt để đăng nhập, lưu tùy chọn và tiến độ học tập.', 'Chính sách quyền riêng tư', 'Chấp nhận', 'Chỉ mục thiết yếu', 'Tùy chọn cookie'],
    ne: ['साइन इन गर्न, रोजाइ र सिकाइको प्रगति सुरक्षित राख्न हामी ब्राउजरको आवश्यक भण्डारण प्रयोग गर्छौँ।', 'गोपनीयता नीति', 'स्वीकार गर्नुहोस्', 'आवश्यक मात्र', 'कुकी सेटिङहरू'],
    hi: ['साइन इन करने, प्राथमिकताएँ और सीखने की प्रगति सहेजने के लिए हम ब्राउज़र के ज़रूरी स्टोरेज का उपयोग करते हैं।', 'गोपनीयता नीति', 'स्वीकार करें', 'सिर्फ़ ज़रूरी', 'कुकी सेटिंग्स'],
    ur: ['ہم سائن اِن، ترجیحات اور سیکھنے کی پیش رفت محفوظ رکھنے کے لیے براؤزر کی ضروری اسٹوریج استعمال کرتے ہیں۔', 'رازداری کی پالیسی', 'قبول کریں', 'صرف ضروری', 'کوکی کی ترتیبات'],
    my: ['အကောင့်ဝင်ရန်၊ စိတ်ကြိုက်ဆက်တင်နှင့် သင်ယူမှုတိုးတက်မှုကို သိမ်းရန် ဘရောက်ဇာ၏ မရှိမဖြစ် သိုလှောင်မှုကို သုံးပါသည်။', 'ကိုယ်ရေးအချက်အလက် မူဝါဒ', 'လက်ခံမည်', 'မရှိမဖြစ်သာ', 'ကွတ်ကီး ဆက်တင်များ'],
    zh: ['我们使用必要的浏览器存储来支持登录，并保存您的偏好和学习进度。', '隐私政策', '接受', '仅限必要项', 'Cookie 设置'],
    si: ['පිවිසීම, මනාප සහ ඉගෙනුම් ප්‍රගතිය සුරැකීමට අපි බ්‍රවුසරයේ අත්‍යවශ්‍ය ගබඩාව භාවිත කරමු.', 'පෞද්ගලිකත්ව ප්‍රතිපත්තිය', 'පිළිගන්න', 'අත්‍යවශ්‍ය දේ පමණයි', 'කුකී සැකසුම්'],
    fil: ['Gumagamit kami ng mahalagang storage ng browser para sa pag-sign in, mga kagustuhan at progreso sa pag-aaral.', 'Patakaran sa privacy', 'Tanggapin', 'Kailangan lang', 'Mga setting ng cookie'],
    id: ['Kami menggunakan penyimpanan penting di browser untuk masuk, menyimpan preferensi, dan menyimpan kemajuan belajar.', 'Kebijakan privasi', 'Terima', 'Hanya yang penting', 'Pengaturan cookie'],
    ar: ['نستخدم مساحة التخزين الضرورية في المتصفح لتسجيل الدخول وحفظ تفضيلاتك وتقدّمك في التعلّم.', 'سياسة الخصوصية', 'قبول', 'الضروري فقط', 'إعدادات ملفات تعريف الارتباط'],
    ml: ['സൈൻ ഇൻ ചെയ്യാനും മുൻഗണനകളും പഠന പുരോഗതിയും സൂക്ഷിക്കാനും ബ്രൗസറിലെ ആവശ്യമായ സംഭരണം ഞങ്ങൾ ഉപയോഗിക്കുന്നു.', 'സ്വകാര്യതാ നയം', 'സ്വീകരിക്കുക', 'ആവശ്യമുള്ളവ മാത്രം', 'കുക്കി ക്രമീകരണങ്ങൾ']
  };

  const banner = document.createElement('section');
  banner.className = 'an-cookie-consent';
  banner.setAttribute('data-i18n-preserve', '');
  banner.innerHTML = `
    <p class="an-cookie-consent-copy"><span></span> <a class="an-cookie-consent-policy" href="/privacy-policy"></a></p>
    <div class="an-cookie-consent-actions">
      <button class="an-cookie-consent-choice" type="button"></button>
      <button class="an-cookie-consent-choice an-cookie-consent-accept" type="button"></button>
    </div>`;
  const [description, policy, essential, accept] = banner.querySelectorAll('span, a, button');

  function renderLanguage() {
    const language = document.documentElement.lang;
    const locale = Object.hasOwn(messages, language) ? language : 'bn';
    const [copy, privacy, acceptLabel, essentialLabel, regionLabel] = messages[locale];
    banner.lang = locale;
    banner.dir = locale === 'ar' || locale === 'ur' ? 'rtl' : 'ltr';
    banner.setAttribute('aria-label', regionLabel);
    description.textContent = copy;
    policy.textContent = privacy;
    essential.textContent = essentialLabel;
    accept.textContent = acceptLabel;
  }

  // Both the shared locale picker and the Sensei guest picker set the root language.
  const observer = new MutationObserver(renderLanguage);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  const listeners = new AbortController();

  function dismiss() {
    observer.disconnect();
    listeners.abort();
    banner.remove();
  }

  function choose(choice) {
    // Essential storage belongs to the site. This preference only dismisses the banner.
    try { localStorage.setItem(storageKey, choice); } catch { /* Dismiss for this page. */ }
    dismiss();
  }

  essential.addEventListener('click', () => choose('essential'));
  accept.addEventListener('click', () => choose('accepted'));
  const syncChoice = () => { if (hasChoice()) dismiss(); };
  window.addEventListener('pageshow', syncChoice, { signal: listeners.signal });
  window.addEventListener('storage', syncChoice, { signal: listeners.signal });

  renderLanguage();
  if (document.body.classList.contains('an-has-bottom-nav')) {
    document.body.append(banner);
  } else {
    // Keep the card in the page flow on screens with no dock.
    document.body.prepend(banner);
  }
})();
