(function () {
  "use strict";

  var HASH_ROUTES = {
    "#n5": "/n5.html",
    "#n4": "/n4.html",
    "#n3": "/n3.html",
    "#quiz": "/quiz.html",
    "#ai-tutor": "/tutor-section.html",
    "#kana": "/Hiragana-Katagana.html",
    "#japan-start": "/japan-life.html",
    "#interviews": "/interview.html",
    "#essential-phrases": "/essential-phrases.html",
    "#halal-scan": "/halal-scanner.html",
    "#guide": "/study-guide.html",
    "#about": "/about.html",
    "#contact": "/contact.html"
  };

  var GREETINGS = {
    bn: ["শুভ সকাল", "শুভ বিকেল", "শুভ সন্ধ্যা"],
    ja: ["おはようございます", "こんにちは", "こんばんは"],
    en: ["Good morning", "Good afternoon", "Good evening"],
    vi: ["Chào buổi sáng", "Chào buổi chiều", "Chào buổi tối"],
    ne: ["शुभ प्रभात", "शुभ दिउँसो", "शुभ साँझ"],
    hi: ["सुप्रभात", "नमस्कार", "शुभ संध्या"],
    ur: ["صبح بخیر", "دوپہر بخیر", "شام بخیر"],
    my: ["မင်္ဂလာနံနက်ခင်းပါ", "မင်္ဂလာနေ့လယ်ခင်းပါ", "မင်္ဂလာညနေခင်းပါ"],
    zh: ["早上好", "下午好", "晚上好"],
    si: ["සුබ උදෑසනක්", "සුබ දහවලක්", "සුබ සන්ධ්‍යාවක්"],
    fil: ["Magandang umaga", "Magandang hapon", "Magandang gabi"]
  };

  var HALAL_COPY = {
    bn: { nav: "হালাল স্ক্যান", title: "হালাল ফুড স্ক্যানার", note: "বারকোড ও উপাদান যাচাই" },
    ja: { nav: "ハラール", title: "ハラール食品スキャナー", note: "バーコード · 原材料チェック" },
    en: { nav: "Halal Scan", title: "Halal Food Scanner", note: "Barcode · ingredient check" },
    vi: { nav: "Quét Halal", title: "Máy quét thực phẩm Halal", note: "Mã vạch · kiểm tra thành phần" },
    ne: { nav: "हलाल स्क्यान", title: "हलाल फुड स्क्यानर", note: "बारकोड · सामग्री जाँच" },
    hi: { nav: "हलाल स्कैन", title: "हलाल फ़ूड स्कैनर", note: "बारकोड · सामग्री जाँच" },
    ur: { nav: "حلال اسکین", title: "حلال فوڈ اسکینر", note: "بارکوڈ · اجزاء کی جانچ" },
    my: { nav: "ဟလာလ် စကင်", title: "Halal Food Scanner", note: "ဘားကုဒ် · ပါဝင်ပစ္စည်း စစ်ဆေး" },
    zh: { nav: "清真扫描", title: "清真食品扫描器", note: "条码 · 配料检查" },
    si: { nav: "හලාල් ස්කෑන්", title: "Halal Food Scanner", note: "Barcode · අමුද්‍රව්‍ය පරීක්ෂාව" },
    fil: { nav: "Halal Scan", title: "Halal Food Scanner", note: "Barcode · ingredient check" }
  };

  function tr(key, fallback) {
    return window.AponarI18n ? window.AponarI18n.t(key, fallback) : fallback;
  }

  function halalCopy() {
    var language = window.AponarI18n ? window.AponarI18n.getLanguage() : "bn";
    return HALAL_COPY[language] || HALAL_COPY.en;
  }

  function redirectLegacyHash() {
    if (document.body.dataset.page !== "home") return;
    var route = HASH_ROUTES[window.location.hash.toLowerCase()];
    if (route) window.location.replace(route);
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").catch(function () {
        // The website remains fully usable when service-worker registration is unavailable.
      });
    });
  }

  function ensureHalalAssets() {
    if (document.body.hasAttribute("data-home-directory")) return;
    if (document.querySelector('link[data-halal-nav-style]')) return;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/assets/css/halal-nav.css?v=20260908";
    link.dataset.halalNavStyle = "true";
    document.head.appendChild(link);
  }

  function upgradeHalalNavigation() {
    if (document.body.hasAttribute("data-home-directory")) return;
    var dock = document.querySelector(".app-dock");
    if (!dock) return;

    var halal = dock.querySelector('[data-nav="halal"]');
    var mock = dock.querySelector('[data-nav="mock"]');

    // Halal Scanner stays available from the main sections, but is not part of the bottom dock.
    if (halal && !mock) {
      mock = halal;
      mock.dataset.nav = "mock";
      mock.href = "/mock-test.html";
      mock.classList.remove("app-dock-link--halal");
      mock.innerHTML = '<i class="fa-solid fa-clipboard-check" aria-hidden="true"></i><span>Mock Test</span>';
    } else if (halal) {
      halal.remove();
    }

    if (!mock) {
      mock = document.createElement("a");
      mock.className = "app-dock-link";
      mock.dataset.nav = "mock";
      mock.href = "/mock-test.html";
      mock.innerHTML = '<i class="fa-solid fa-clipboard-check" aria-hidden="true"></i><span>Mock Test</span>';
    }

    var tutor = dock.querySelector('[data-nav="tutor"]');
    if (!tutor) {
      tutor = document.createElement("a");
      tutor.className = "app-dock-link";
      tutor.dataset.nav = "tutor";
      tutor.href = "/tutor-section.html";
      tutor.innerHTML = '<i class="fa-solid fa-robot" aria-hidden="true"></i><span>AI Tutor</span>';
    }

    var home = dock.querySelector('[data-nav="home"]');
    var cv = dock.querySelector('[data-nav="cv"]');
    var profile = dock.querySelector('[data-nav="profile"]');

    [home, cv, tutor, mock, profile].forEach(function (item) {
      if (item) dock.appendChild(item);
    });
  }

  function ensureHalalScannerEntry() {
    if (document.body.hasAttribute("data-home-directory")) return;
    if (document.body.dataset.page !== "home") return;
    var grid = document.querySelector(".app-tools-grid");
    if (!grid) return;

    var card = grid.querySelector('.app-tool[href="/halal-scanner.html"]');
    if (!card) {
      card = document.createElement("a");
      card.className = "app-tool app-tool-halal";
      card.href = "/halal-scanner.html";
      card.dataset.label = "Halal Food Scanner";
      card.dataset.search = "halal food scanner barcode ingredient japan muslim হালাল খাবার স্ক্যান বারকোড 原材料 ハラール";
      card.dataset.searchIcon = "fa-barcode";
      card.innerHTML = '<span class="app-tool-icon"><i class="fa-solid fa-barcode" aria-hidden="true"></i></span><b></b><small></small><em class="app-tool-halal-badge">NEW</em>';
    }
    card.dataset.studentHome = "";
    card.hidden = document.body.dataset.activeMode === "teacher";
    grid.appendChild(card);

    var copy = halalCopy();
    var title = card.querySelector("b");
    var note = card.querySelector("small");
    if (title) title.textContent = copy.title;
    if (note) note.textContent = copy.note;
  }

  function applyHalalLanguage() {
    upgradeHalalNavigation();
    ensureHalalScannerEntry();
  }

  function setActiveDock() {
    var page = document.body.dataset.hub || document.body.dataset.page || "";
    document.querySelectorAll(".app-dock-link").forEach(function (link) {
      var key = link.dataset.nav || "";
      link.classList.toggle("active", key === page);
      if (key === page) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function setText(selector, key, fallback) {
    var element = document.querySelector(selector);
    if (element) element.textContent = tr(key, fallback || element.textContent);
  }

  function setCard(href, labelKey, noteKey) {
    var card = document.querySelector('.app-tool[href="' + href + '"]');
    if (!card) return;
    var label = card.querySelector("b");
    var note = card.querySelector("small");
    if (label && labelKey) label.textContent = tr(labelKey, label.textContent);
    if (note && noteKey) note.textContent = tr(noteKey, note.textContent);
  }

  function setQuick(href, key) {
    var link = document.querySelector('.app-quick-item[href="' + href + '"] span');
    if (link) link.textContent = key.indexOf("JLPT ") === 0 ? key : tr(key, link.textContent);
  }

  function applyHomeLanguage() {
    if (document.body.dataset.page !== "home") return;
    setText(".app-eyebrow", "home.eyebrow", "এক জায়গায় সবকিছু");
    setText("#all-sections-title", "home.title", "সব গুরুত্বপূর্ণ সেকশন");

    var input = document.getElementById("appSearchInput");
    if (input) {
      input.placeholder = tr("home.search", input.placeholder);
      input.lang = window.AponarI18n ? window.AponarI18n.getLanguage() : "bn";
    }

    if (document.body.hasAttribute("data-home-directory")) { setupGreeting(); return; }
    setCard("/n5.html", null, "home.n5.note");
    setCard("/n4.html", null, "home.n4.note");
    setCard("/n3.html", null, "home.n3.note");
    setCard("/quiz.html", "home.quiz", "home.quiz.note");
    setCard("/tutor-section.html", "home.tutor", "home.tutor.note");
    setCard("/mock-test.html", null, "home.mock.note");
    setCard("/interview.html", "home.interview", "home.interview.note");
    setCard("/ssw.html", null, "home.ssw.note");
    setCard("/essential-phrases.html", "home.phrases", "home.phrases.note");
    setCard("/japan-life.html", "home.japanlife", "home.japanlife.note");
    setCard("/Hiragana-Katagana.html", "home.kana", "home.kana.note");

    setQuick("/n5.html", "JLPT N5");
    setQuick("/n4.html", "JLPT N4");
    setQuick("/n3.html", "JLPT N3");
    setQuick("/essential-phrases.html", "home.phrases");
    ensureHalalScannerEntry();
    setupGreeting();
  }

  function setupLanguageSwitch() {
    var input = document.getElementById("appSearchInput");
    var buttons = document.querySelectorAll("[data-search-language]");
    var oldSwitcher = document.querySelector(".app-language-switch");
    if (window.AponarI18n && oldSwitcher) {
      oldSwitcher.hidden = true;
      return;
    }
    if (!input || !buttons.length) return;

    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        buttons.forEach(function (item) { item.classList.remove("active"); });
        button.classList.add("active");
        var japanese = button.dataset.searchLanguage === "ja";
        input.placeholder = japanese
          ? "漢字、語彙、文法を検索…"
          : "কানজি, ভোকাবুলারি, গ্রামার খুঁজুন…";
        input.lang = japanese ? "ja" : "bn";
        input.focus();
      });
    });
  }

  function setupDashboardSearch() {
    var form = document.getElementById("appSearchForm");
    var input = document.getElementById("appSearchInput");
    var results = document.getElementById("appSearchResults");
    if (!form || !input || !results) return;

    function searchableEntries() {
      return Array.from(document.querySelectorAll("[data-search]:not([hidden])"))
        .map(function (element) {
          return {
            label: (element.dataset.label || element.textContent || "").replace(/\s+/g, " ").trim(),
            keywords: (element.dataset.search || "").toLowerCase(),
            href: element.getAttribute("href") || "#",
            icon: element.dataset.searchIcon || "fa-arrow-right"
          };
        })
        .filter(function (entry) { return entry.label && entry.href !== "#"; });
    }

    function closeResults() {
      results.hidden = true;
      results.innerHTML = "";
    }

    function render(query) {
      var normalized = (query || "").trim().toLowerCase();
      if (!normalized) {
        closeResults();
        return [];
      }

      var matches = searchableEntries().filter(function (entry) {
        return (entry.label + " " + entry.keywords).toLowerCase().includes(normalized);
      }).slice(0, 7);

      if (!matches.length) {
        results.innerHTML = '<div class="app-search-result"><span>' + tr("home.noResults", "কিছু পাওয়া যায়নি—N5, N4, N3, AI বা কুইজ লিখে দেখুন") + '</span></div>';
      } else {
        results.innerHTML = matches.map(function (entry) {
          return '<a class="app-search-result" href="' + entry.href + '">' +
            '<span><i class="fa-solid ' + entry.icon + '" aria-hidden="true"></i>&nbsp;&nbsp;' + entry.label + '</span>' +
            '<i class="fa-solid fa-chevron-right" aria-hidden="true"></i></a>';
        }).join("");
      }
      results.hidden = false;
      return matches;
    }

    window.addEventListener("an-home-mode", closeResults);
    input.addEventListener("input", function () { render(input.value); });
    input.addEventListener("focus", function () {
      if (input.value.trim()) render(input.value);
    });
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var matches = render(input.value);
      if (matches.length) window.location.href = matches[0].href;
    });
    document.addEventListener("click", function (event) {
      if (!event.target.closest(".app-search-card")) closeResults();
    });
  }

  function setupGreeting() {
    var greeting = document.querySelector("[data-greeting]");
    if (!greeting) return;
    var language = window.AponarI18n ? window.AponarI18n.getLanguage() : "bn";
    var list = GREETINGS[language] || GREETINGS.bn;
    var hour = new Date().getHours();
    greeting.textContent = hour < 12 ? list[0] : hour < 17 ? list[1] : list[2];
  }

  function setupDailyNewsFeature() {
    if (document.body.dataset.page !== "home") return;

    if (!document.querySelector('link[data-daily-news-style]')) {
      var link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "/assets/css/daily-news.css?v=20260904.1";
      link.dataset.dailyNewsStyle = "true";
      document.head.appendChild(link);
    }

    function mount() {
      if (window.AponarDailyNews && typeof window.AponarDailyNews.mountHome === "function") {
        window.AponarDailyNews.mountHome();
      }
    }

    if (window.AponarDailyNews) {
      mount();
      return;
    }

    if (document.querySelector('script[data-daily-news-script]')) return;
    var script = document.createElement("script");
    script.src = "/assets/js/daily-news.js?v=20261007.news2";
    script.async = true;
    script.dataset.dailyNewsScript = "true";
    script.addEventListener("load", mount, { once: true });
    document.head.appendChild(script);
  }

  function setupPwaInstall() {
    var card = document.getElementById("pwaInstallCard");
    var install = document.getElementById("pwaInstallButton");
    var close = document.getElementById("pwaInstallClose");
    if (!card || !install || !close) return;

    var deferredPrompt = null;
    var standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (standalone) return;

    window.addEventListener("beforeinstallprompt", function (event) {
      event.preventDefault();
      deferredPrompt = event;
      if (!sessionStorage.getItem("aponarNihonInstallClosed")) {
        window.setTimeout(function () { card.classList.add("show"); }, 900);
      }
    });

    install.addEventListener("click", async function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (_error) { /* no-op */ }
      deferredPrompt = null;
      card.classList.remove("show");
    });

    close.addEventListener("click", function () {
      sessionStorage.setItem("aponarNihonInstallClosed", "yes");
      card.classList.remove("show");
    });

    window.addEventListener("appinstalled", function () {
      deferredPrompt = null;
      card.classList.remove("show");
    });
  }

  function syncGameSectionLink() {
    var tile = document.getElementById("game-section-tile");
    if (!tile) return;
    var language = window.AponarI18n ? window.AponarI18n.getLanguage() : "bn";
    tile.href = "https://sammir03-bot.github.io/aponar-nihon-games/?lang=" + encodeURIComponent(language || "bn");
  }
  redirectLegacyHash();
  registerServiceWorker();
  document.addEventListener("DOMContentLoaded", function () {
    ensureHalalAssets();
    upgradeHalalNavigation();
    ensureHalalScannerEntry();
    setActiveDock();
    setupLanguageSwitch();
    setupDashboardSearch();
    setupGreeting();
    setupPwaInstall();
    setupDailyNewsFeature();
    applyHomeLanguage();
    syncGameSectionLink();
  });
  window.addEventListener("aponar:languagechange", function () {
    applyHomeLanguage();
    applyHalalLanguage();
    setActiveDock();
    syncGameSectionLink();
  });
})();
