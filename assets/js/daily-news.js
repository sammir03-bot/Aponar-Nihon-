(function () {
  "use strict";

  function dynT(k,v){if(window.AponarDyn)return window.AponarDyn(k,v);var s=dynT._b[k]||k;if(v)for(var x in v)s=s.split("{"+x+"}").join(v[x]);return s;}dynT._b={"dn.furiganaOn": "ফুরিগানা ON", "dn.furiganaOff": "ফুরিগানা OFF", "dn.updatedToday": "আজকের নিউজ আপডেট হয়েছে", "dn.lastUpdate": "সর্বশেষ আপডেট: ", "dn.savedFallback": "সরাসরি আপডেট পাওয়া যায়নি; সংরক্ষিত খবর দেখানো হচ্ছে।", "dn.sourceProblem": "সংবাদ উৎসে এখন সমস্যা হচ্ছে; সর্বশেষ সংরক্ষিত খবর দেখানো হচ্ছে।", "dn.autoUpdate": "স্বয়ংক্রিয় আপডেট · প্রতি ৩ ঘণ্টায় উৎস যাচাই", "dn.lastCheck": " · সর্বশেষ যাচাই: ", "dn.checking": "আপডেট দেখছি…", "dn.empty": "এখনো কোনো নিউজ যোগ হয়নি।", "dn.waiting": "নিউজ আপডেটের অপেক্ষায়", "dn.noUpdate": "আপডেট পাওয়া যায়নি", "dn.emptyFilter": "এই ফিল্টারে কোনো নিউজ নেই।", "dn.refresh": "↻ আপডেট দেখুন", "dn.count": "{n}টি নিউজ", "dn.countOf": "{a} / {b}টি নিউজ", "dn.archiveFail": "নিউজ আর্কাইভ লোড করা যায়নি।", "dn.source": "মূল উৎস দেখুন", "dn.notFound": "নিউজটি পাওয়া যায়নি।", "dn.backToArchive": "নিউজ আর্কাইভে ফিরুন", "dn.backToArchiveShort": "আর্কাইভে ফিরুন", "dn.notFoundTitle": "নিউজ পাওয়া যায়নি | আপনার নিহোন", "dn.readerLoadFail": "নিউজটি লোড করা যায়নি। একটু পরে আবার চেষ্টা করুন।", "dn.heroTitle": "খবর পড়তে পড়তে জাপানি শিখুন", "dn.heroText": "প্রতিদিন নতুন জাপানি headline, ভিতরে সহজ Japanese reading, ফুরিগানা ON/OFF, বাংলা বিস্তারিত ব্যাখ্যা এবং দরকারি vocabulary।", "dn.archiveKicker": "নিউজ আর্কাইভ", "dn.archiveTitle": "আজ ও আগের দিনের নিউজ"};function dynLang(){return window.AponarDynLang?window.AponarDynLang():'bn';}
Object.assign(dynT._b,{"dn.homeLoadFail": "নিউজ লোড করা যায়নি। একটু পরে আবার চেষ্টা করুন।", "dn.filterLabel": "নিউজ তারিখ ফিল্টার", "dn.groupCount": "{n}টি", "dn.adjacentLabel": "পরের ও আগের নিউজ", "dn.navLabel": "নিউজ নেভিগেশন", "dn.explanationTitle": "বাংলা বিস্তারিত ব্যাখ্যা", "dn.imageSource": "ছবির উৎস", "dn.today": "আজ", "dn.badgeLatest": "সর্বশেষ", "dn.prevDay": "আগের দিন", "dn.badgeLead": "আজকের প্রধান", "dn.illustrative": "প্রতীকী চিত্র", "dn.readMore": "বিস্তারিত পড়ুন", "dn.kicker": "প্রতিদিনের জাপানি নিউজ", "dn.homeTitle": "কানজি দিয়ে খবর পড়ুন, বুঝুন বাংলায়", "dn.allNews": "সব নিউজ", "dn.loadingToday": "আজকের খবর লোড হচ্ছে…", "dn.noDate": "তারিখ নেই", "dn.latestDay": "সর্বশেষ দিন", "dn.newerNews": "নতুন নিউজ", "dn.olderNews": "আগের নিউজ", "dn.vocabTitle": "গুরুত্বপূর্ণ শব্দ", "dn.sourceLabel": "উৎস:", "dn.sourceFallback": "সংবাদ উৎস", "dn.allArchive": "আগের সব নিউজ", "dn.backHome": "হোমে ফিরুন"});

  var DATA_URL = "/assets/data/daily-news.json";
  var LIVE_URL = "/api/public/news";
  var NEWS_CACHE_KEY = "aponarDailyNewsLiveV1";
  var FURIGANA_KEY = "aponarNihonFurigana";
  var dataPromise = null;
  var loadedAt = 0;

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function loadData() {
    if (!dataPromise) {
      loadedAt = Date.now();
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, 42000);
      var archiveRequest = fetch(DATA_URL, {cache: "no-store"}).then(function (response) {
        if (!response.ok) throw new Error("archive");
        return response.json();
      }).catch(function () { return {articles: []}; });
      var liveRequest = fetch(LIVE_URL, {cache: "no-store", signal: controller.signal}).then(function (response) {
        if (!response.ok) throw new Error("live");
        return response.json();
      }).then(function (data) {
        if (!data || !data.ok || !Array.isArray(data.articles)) throw new Error("live");
        try { localStorage.setItem(NEWS_CACHE_KEY, JSON.stringify(data)); } catch (_error) { /* Caching is optional. */ }
        return data;
      }).catch(function () {
        var cached = {};
        try { cached = JSON.parse(localStorage.getItem(NEWS_CACHE_KEY) || "{}"); } catch (_error) { /* Use the bundled archive. */ }
        return Object.assign({}, cached, {update_status: "saved"});
      }).finally(function () { clearTimeout(timer); });
      dataPromise = Promise.all([archiveRequest, liveRequest]).then(function (responses) {
          var archive = responses[0] || {}, live = responses[1] || {};
          var safeData = Object.assign({}, archive, {update_status: live.update_status || "saved", checked_at: live.checked_at, refresh_interval_hours: live.refresh_interval_hours});
          var byId = new Map();
          (Array.isArray(archive.articles) ? archive.articles : []).forEach(function (a) { if (a && a.id) byId.set(a.id, a); });
          (Array.isArray(live.articles) ? live.articles : []).forEach(function (a) { if (a && a.id) byId.set(a.id, Object.assign({}, a, {editorial_note_bn: live.editorial_note_bn})); });
          var articles = Array.from(byId.values());
          articles.sort(function (a, b) {
            return String(b.date || "").localeCompare(String(a.date || "")) ||
              String(b.source && b.source.published_at || "").localeCompare(String(a.source && a.source.published_at || "")) ||
              String(b.id || "").localeCompare(String(a.id || ""));
          });
          safeData.articles = articles;
          if (!articles.length) throw new Error("No news available");
          return applyNewsI18n(safeData);
        }).catch(function (error) { dataPromise = null; throw error; });
    }
    return dataPromise;
  }


  /* ==== Run 30: news content i18n ====
     The archive JSON and the worker's live feed carry Bengali fields for
     every visitor. On localized pages only, per-language sidecars
     (assets/i18n/data/daily-news.<lang>.json for the curated archive,
     news-lessons.<lang>.json for the live feed's reviewed lessons and
     the worker's fixed templates) are fetched and swapped in after the
     merge. bn returns the merged data untouched; any sidecar failure or
     missing entry keeps the Bengali original (graceful fallback for
     newly reviewed lessons until a top-up run refreshes the sidecars). */
  var DATE_LOCALES = {en: "en-US-u-nu-latn", ja: "ja-JP", vi: "vi-VN-u-nu-latn", ne: "ne-NP", hi: "hi-IN-u-nu-latn", ur: "ur-PK-u-nu-latn", my: "my-MM-u-nu-latn", zh: "zh-CN-u-nu-latn", si: "si-LK-u-nu-latn", fil: "fil-PH-u-nu-latn", id: "id-ID-u-nu-latn", ar: "ar-EG-u-nu-latn", ml: "ml-IN-u-nu-latn"};
  function dateLocale() {
    var lang = dynLang();
    return lang === "bn" ? "bn-BD" : (DATE_LOCALES[lang] || "en-US-u-nu-latn");
  }
  function applyNewsI18n(safeData) {
    var lang = dynLang();
    if (!lang || lang === "bn") return safeData;
    function getJson(name) {
      return fetch("/assets/i18n/data/" + name + "." + lang + ".json", {cache: "no-store"}).then(function (r) {
        if (!r.ok) throw new Error(name);
        return r.json();
      }).catch(function () { return null; });
    }
    return Promise.all([getJson("daily-news"), getJson("news-lessons")]).then(function (res) {
      try { swapNewsStrings(safeData, res[0], res[1]); } catch (_error) { /* keep Bengali originals */ }
      return safeData;
    });
  }
  function swapNewsStrings(safeData, arch, lessons) {
    var templates = (lessons && lessons.templates) || {};
    if (arch && arch.editorial_note) safeData.editorial_note_bn = arch.editorial_note;
    (safeData.articles || []).forEach(function (a) {
      if (!a) return;
      if (a.editorial_note_bn && templates[a.editorial_note_bn]) a.editorial_note_bn = templates[a.editorial_note_bn];
      var row = arch && arch.articles ? arch.articles[a.id] : null;
      if (row) {
        if (row.category) a.category_bn = row.category;
        if (row.teaser) a.teaser_bn = row.teaser;
        if (Array.isArray(row.explanation)) a.explanation_bn = row.explanation;
        if (a.image) {
          if (row.image_alt) a.image.alt_bn = row.image_alt;
          if (row.image_caption) a.image.caption_bn = row.image_caption;
        }
        (a.vocabulary || []).forEach(function (v) {
          if (row.vocab && row.vocab[v.word]) v.meaning_bn = row.vocab[v.word];
          else if (lessons && lessons.terms && lessons.terms[v.word]) v.meaning_bn = lessons.terms[v.word];
        });
        return;
      }
      if (!lessons) return;
      if (a.category_bn && templates[a.category_bn]) a.category_bn = templates[a.category_bn];
      if (a.teaser_bn && templates[a.teaser_bn]) a.teaser_bn = templates[a.teaser_bn];
      else if (a.headline && lessons.headlines && lessons.headlines[a.headline]) a.teaser_bn = lessons.headlines[a.headline];
      if (Array.isArray(a.explanation_bn)) {
        a.explanation_bn = a.explanation_bn.map(function (p) {
          if (templates[p]) return templates[p];
          if (lessons.summaries && lessons.summaries[p]) return lessons.summaries[p];
          return p;
        });
      }
      (a.vocabulary || []).forEach(function (v) {
        if (lessons.terms && lessons.terms[v.word]) v.meaning_bn = lessons.terms[v.word];
      });
    });
  }

  function formatDate(dateString) {
    try {
      return new Intl.DateTimeFormat(dateLocale(), {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "Asia/Tokyo"
      }).format(new Date(dateString + "T00:00:00+09:00"));
    } catch (_error) {
      return dateString;
    }
  }

  function tokyoToday() {
    try {
      var parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Tokyo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(new Date());
      var map = {};
      parts.forEach(function (part) { if (part.type !== "literal") map[part.type] = part.value; });
      return [map.year, map.month, map.day].join("-");
    } catch (_error) {
      return "";
    }
  }

  function renderTokens(tokens) {
    if (!Array.isArray(tokens)) return "";
    return tokens.map(function (token) {
      if (token == null) return "";
      if (typeof token === "string" || typeof token === "number") return escapeHtml(token);
      var text = escapeHtml(token.t || "");
      var reading = escapeHtml(token.r || "");
      if (!reading) return text;
      return "<ruby>" + text + "<rt>" + reading + "</rt></ruby>";
    }).join("");
  }

  function getFuriganaPreference() {
    try {
      return localStorage.getItem(FURIGANA_KEY) === "off" ? "off" : "on";
    } catch (_error) {
      return "on";
    }
  }

  function applyFuriganaPreference(value) {
    var state = value === "off" ? "off" : "on";
    document.documentElement.dataset.furigana = state;
    try { localStorage.setItem(FURIGANA_KEY, state); } catch (_error) { /* no-op */ }
    document.querySelectorAll("[data-furigana-toggle]").forEach(function (button) {
      var on = state === "on";
      button.setAttribute("aria-pressed", String(on));
      var label = button.querySelector("[data-furigana-label]");
      if (label) label.textContent = on ? dynT('dn.furiganaOn') : dynT('dn.furiganaOff');
    });
  }

  function setupFuriganaToggle() {
    applyFuriganaPreference(getFuriganaPreference());
    document.querySelectorAll("[data-furigana-toggle]").forEach(function (button) {
      if (button.dataset.bound === "1") return;
      button.dataset.bound = "1";
      button.addEventListener("click", function () {
        var current = document.documentElement.dataset.furigana === "off" ? "off" : "on";
        applyFuriganaPreference(current === "on" ? "off" : "on");
      });
    });
  }

  function ensureEnhancementStyles() {
    if (document.getElementById("daily-news-enhancement-styles")) return;
    var style = document.createElement("style");
    style.id = "daily-news-enhancement-styles";
    style.textContent = [
      ".daily-news-freshness{display:inline-flex;align-items:center;gap:6px;margin-top:7px;color:#6f8094;font-size:.72rem;font-weight:800}",
      ".daily-news-freshness i{color:#22a06b}",
      ".news-archive-toolbar{display:flex;flex-wrap:wrap;gap:8px;margin:-3px 0 17px}",
      ".news-filter-chip{min-height:38px;padding:8px 13px;border:1px solid #dfe8f2;border-radius:999px;background:#fff;color:#52667f;cursor:pointer;font:800 .76rem/1 'Noto Sans Bengali',sans-serif;transition:160ms ease}",
      ".news-filter-chip:hover{border-color:#b7d7f8;color:#126bc8}",
      ".news-filter-chip[aria-pressed='true']{border-color:#1677e8;background:#edf6ff;color:#0969cc;box-shadow:0 5px 14px rgba(22,119,232,.10)}",
      ".news-date-group{display:grid;gap:10px}",
      ".news-date-group+.news-date-group{margin-top:8px;padding-top:16px;border-top:1px solid #edf1f6}",
      ".news-date-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 2px;color:#52667f;font-size:.75rem;font-weight:900}",
      ".news-date-heading strong{color:#1f3855;font-size:.86rem}",
      ".news-reader-adjacent{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:13px}",
      ".news-adjacent-link{display:grid;gap:5px;padding:13px 14px;border:1px solid #dfe8f2;border-radius:15px;background:#fbfdff;color:#37516f;text-decoration:none}",
      ".news-adjacent-link small{color:#718095;font-size:.68rem;font-weight:900}",
      ".news-adjacent-link strong{display:-webkit-box;overflow:hidden;color:#203a58;font-family:'Noto Sans JP',sans-serif;font-size:.82rem;line-height:1.45;-webkit-box-orient:vertical;-webkit-line-clamp:2}",
      ".news-adjacent-link.is-newer{text-align:right}",
      "@media(max-width:560px){.news-archive-toolbar{overflow-x:auto;flex-wrap:nowrap;padding-bottom:2px;scrollbar-width:none}.news-archive-toolbar::-webkit-scrollbar{display:none}.news-filter-chip{flex:0 0 auto}.news-reader-adjacent{grid-template-columns:1fr}.news-adjacent-link.is-newer{text-align:left}}"
    ].join("");
    document.head.appendChild(style);
  }

  function freshnessText(dateString) {
    if (!dateString) return "";
    return dateString === tokyoToday() ? dynT('dn.updatedToday') : dynT('dn.lastUpdate') + formatDate(dateString);
  }

  function syncText(data) {
    if (data.update_status === "saved") return dynT('dn.savedFallback');
    if (data.update_status === "source_unavailable") return dynT('dn.sourceProblem');
    var checked = "";
    try { if (data.checked_at) checked = new Intl.DateTimeFormat(dateLocale(), {timeZone: "Asia/Tokyo", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"}).format(new Date(data.checked_at)); } catch (_error) { /* No date label. */ }
    return dynT('dn.autoUpdate') + (checked ? dynT('dn.lastCheck') + checked + " JST" : "");
  }

  function newsImage(article) {
    var image = article.image || {};
    if (!image.src || !/^\/assets\/img\/news\/[a-z0-9._-]+$/i.test(image.src)) return '';
    return '<img class="news-photo" src="' + escapeHtml(image.src) + '" alt="' + escapeHtml(image.alt_bn || '') + '" width="960" height="638" loading="lazy" decoding="async">';
  }

  function newsFallbackArt() {
    return '<span class="news-fallback-art" aria-hidden="true"><svg viewBox="0 0 320 118" preserveAspectRatio="xMidYMid slice" focusable="false">' +
      '<defs><linearGradient id="dnSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dbeafe"/><stop offset=".62" stop-color="#fde7f1"/><stop offset="1" stop-color="#fff4e0"/></linearGradient></defs>' +
      '<rect width="320" height="118" fill="url(#dnSky)"/><circle cx="252" cy="34" r="17" fill="#ffd98a"/>' +
      '<path d="M52 118 L138 34 L162 52 L186 34 L272 118 Z" fill="#7c8fc9"/>' +
      '<path d="M138 34 L162 52 L186 34 L176 62 L162 52 L148 62 Z" fill="#ffffff"/>' +
      '<path d="M0 118 L70 82 L128 118 Z" fill="#5b6fb4"/><path d="M196 118 L258 84 L320 118 Z" fill="#4c5fa8"/>' +
      '<g fill="#f4a9c4"><circle cx="34" cy="26" r="6"/><circle cx="52" cy="18" r="4.5"/><circle cx="292" cy="66" r="5"/><circle cx="276" cy="52" r="3.6"/><circle cx="96" cy="20" r="3.4"/></g>' +
      '</svg></span>';
  }

  function homeCard(article, index, latestDate) {
    var isFirst = index === 0;
    var badge = isFirst ? (latestDate === tokyoToday() ? dynT('dn.badgeLead') : dynT('dn.badgeLatest')) : "";
    var photo = newsImage(article);
    return '<a class="daily-news-card' + (photo ? ' has-news-photo' : '') + '" href="/daily-news-reader.html?id=' + encodeURIComponent(article.id) + '">' +
      (photo || newsFallbackArt()) +
      '<span class="news-art-label">' + escapeHtml(article.image ? (article.image.caption_bn || dynT('dn.illustrative')) : dynT('dn.illustrative')) + '</span>' +
      '<div>' +
        '<div class="daily-news-meta">' +
          (badge ? '<span class="daily-news-badge">' + badge + '</span>' : '') +
          '<span>' + escapeHtml(formatDate(article.date)) + '</span>' +
          '<span>•</span><span>' + escapeHtml(article.level || "") + '</span>' +
          '<span>•</span><span>' + escapeHtml(article.category_bn || "") + '</span>' +
        '</div>' +
        '<h3 lang="ja">' + escapeHtml(article.headline || "") + '</h3>' +
        '<p>' + escapeHtml(article.teaser_bn || "") + '</p>' +
      '</div>' +
      '<span class="daily-news-open">' + dynT('dn.readMore') + ' <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span>' +
    '</a>';
  }

  function mountHome() {
    if (!document.body || document.body.dataset.page !== "home") return;
    ensureEnhancementStyles();
    var existing = document.getElementById("dailyNewsHome");
    if (existing) {
      // The section ships in the static HTML (with a skeleton grid) so the
      // layout is reserved before this script runs; re-localize its head
      // strings for the active language, then fill the grid.
      var kicker = existing.querySelector(".daily-news-kicker");
      if (kicker) {
        for (var i = 0; i < kicker.childNodes.length; i++) {
          if (kicker.childNodes[i].nodeType === 3 && kicker.childNodes[i].nodeValue.trim()) {
            kicker.childNodes[i].nodeValue = " " + dynT('dn.kicker');
          }
        }
      }
      var homeTitle = existing.querySelector("#daily-news-home-title");
      if (homeTitle) homeTitle.textContent = dynT('dn.homeTitle');
      var allLabel = existing.querySelector(".daily-news-all span");
      if (allLabel) allLabel.textContent = dynT('dn.allNews');
      var fresh = existing.querySelector("[data-daily-news-freshness]");
      if (fresh) fresh.innerHTML = '<i class="fa-solid fa-circle" aria-hidden="true"></i> ' + dynT('dn.checking');
      renderHome();
      return;
    }

    var anchor = document.querySelector(".app-home-duo");
    if (!anchor) return;

    var section = document.createElement("section");
    section.className = "daily-news-home";
    section.id = "dailyNewsHome";
    section.setAttribute("aria-labelledby", "daily-news-home-title");
    section.setAttribute("data-i18n-no-content", "");
    section.innerHTML =
      '<div class="daily-news-head">' +
        '<div><span class="daily-news-kicker"><i class="fa-solid fa-newspaper" aria-hidden="true"></i> ' + dynT('dn.kicker') + '</span>' +
        '<h2 id="daily-news-home-title">' + dynT('dn.homeTitle') + '</h2>' +
        '<span class="daily-news-freshness" data-daily-news-freshness><i class="fa-solid fa-circle" aria-hidden="true"></i> ' + dynT('dn.checking') + '</span></div>' +
        '<a class="daily-news-all" href="/daily-news.html"><span>' + dynT('dn.allNews') + '</span><i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>' +
      '</div>' +
      '<div class="daily-news-grid" data-daily-news-home-list aria-live="polite"><div class="daily-news-state">' + dynT('dn.loadingToday') + '</div></div>';
    anchor.insertAdjacentElement("afterend", section);
    renderHome();
  }

  function renderHome() {
    var list = document.querySelector("[data-daily-news-home-list]");
    var freshness = document.querySelector("[data-daily-news-freshness]");
    if (!list) return;
    loadData().then(function (data) {
      var all = data.articles || [];
      if (!all.length) {
        list.innerHTML = '<div class="daily-news-state">' + dynT('dn.empty') + '</div>';
        if (freshness) freshness.textContent = dynT('dn.waiting');
        return;
      }
      var latestDate = all[0].date || "";
      var latest = all.filter(function (article) { return article.date === latestDate; }).slice(0, 3);
      if (!latest.length) latest = all.slice(0, 3);
      list.innerHTML = latest.map(function (article, index) { return homeCard(article, index, latestDate); }).join("");
      list.querySelectorAll("img.news-photo").forEach(function (img) {
        img.addEventListener("error", function () {
          var holder = document.createElement("span");
          holder.innerHTML = newsFallbackArt();
          img.replaceWith(holder.firstChild);
        }, { once: true });
      });
      if (freshness) freshness.innerHTML = '<i class="fa-solid fa-circle" aria-hidden="true"></i> ' + escapeHtml(freshnessText(latestDate)) + ' · ' + escapeHtml(syncText(data));
    }).catch(function () {
      list.innerHTML = '<div class="daily-news-state">' + dynT('dn.homeLoadFail') + '</div>';
      if (freshness) freshness.textContent = dynT('dn.noUpdate');
    });
  }

  function archiveItem(article) {
    return '<a class="news-list-item' + (newsImage(article) ? ' has-news-photo' : '') + '" href="/daily-news-reader.html?id=' + encodeURIComponent(article.id) + '">' +
      newsImage(article) +
      '<span class="news-list-date">' + escapeHtml(formatDate(article.date)) + '<br><span class="news-level">' + escapeHtml(article.level || "") + '</span></span>' +
      '<span class="news-list-copy"><h2 lang="ja">' + escapeHtml(article.headline || "") + '</h2><p>' + escapeHtml(article.teaser_bn || "") + '</p></span>' +
      '<i class="fa-solid fa-chevron-right news-list-arrow" aria-hidden="true"></i>' +
    '</a>';
  }

  function uniqueDates(articles) {
    var seen = {};
    return articles.map(function (article) { return article.date || ""; }).filter(function (date) {
      if (!date || seen[date]) return false;
      seen[date] = true;
      return true;
    });
  }

  function dateLabel(date, dates) {
    if (date === tokyoToday()) return dynT('dn.today');
    if (date === dates[0]) return dynT('dn.badgeLatest');
    if (date === dates[1]) return dynT('dn.prevDay');
    return formatDate(date);
  }

  function archiveGroups(articles, dates) {
    if (!articles.length) return '<div class="daily-news-state">' + dynT('dn.emptyFilter') + '</div>';
    var grouped = {};
    articles.forEach(function (article) {
      var date = article.date || dynT('dn.noDate');
      if (!grouped[date]) grouped[date] = [];
      grouped[date].push(article);
    });
    return Object.keys(grouped).sort().reverse().map(function (date) {
      var items = grouped[date];
      return '<section class="news-date-group" aria-label="' + escapeHtml(formatDate(date)) + '">' +
        '<div class="news-date-heading"><strong>' + escapeHtml(dateLabel(date, dates)) + '</strong><span>' + escapeHtml(formatDate(date)) + ' · ' + dynT('dn.groupCount', {n: items.length}) + '</span></div>' +
        items.map(archiveItem).join("") +
      '</section>';
    }).join("");
  }

  function ensureArchiveToolbar(list) {
    var existing = document.querySelector("[data-news-archive-toolbar]");
    if (existing) return existing;
    var toolbar = document.createElement("div");
    toolbar.className = "news-archive-toolbar";
    toolbar.setAttribute("data-news-archive-toolbar", "");
    toolbar.setAttribute("aria-label", dynT('dn.filterLabel'));
    toolbar.innerHTML =
      '<button class="news-filter-chip" type="button" data-news-filter="all" aria-pressed="true">' + dynT('dn.allNews') + '</button>' +
      '<button class="news-filter-chip" type="button" data-news-filter="latest" aria-pressed="false">' + dynT('dn.latestDay') + '</button>' +
      '<button class="news-filter-chip" type="button" data-news-filter="previous" aria-pressed="false">' + dynT('dn.prevDay') + '</button>' +
      '<button class="news-filter-chip" type="button" data-news-refresh>' + dynT('dn.refresh') + '</button>';
    list.parentNode.insertBefore(toolbar, list);
    return toolbar;
  }

  function applyArchiveChrome() {
    if (dynLang() === "bn") return;
    var title = document.querySelector("#news-page-title");
    if (title) title.textContent = dynT('dn.heroTitle');
    var heroText = document.querySelector(".news-hero p");
    if (heroText) heroText.textContent = dynT('dn.heroText');
    var kicker = document.querySelector(".news-shell-card .daily-news-kicker");
    if (kicker) {
      for (var i = 0; i < kicker.childNodes.length; i++) {
        if (kicker.childNodes[i].nodeType === 3 && kicker.childNodes[i].nodeValue.trim()) {
          kicker.childNodes[i].nodeValue = " " + dynT('dn.archiveKicker');
        }
      }
    }
    var archiveTitle = document.querySelector("#archive-title");
    if (archiveTitle) archiveTitle.textContent = dynT('dn.archiveTitle');
  }

  function renderArchive() {
    var list = document.querySelector("[data-news-archive-list]");
    var count = document.querySelector("[data-news-count]");
    if (!list) return;
    applyArchiveChrome();
    ensureEnhancementStyles();

    loadData().then(function (data) {
      var articles = data.articles || [];
      var dates = uniqueDates(articles);
      var toolbar = ensureArchiveToolbar(list);
      var sync = document.querySelector("[data-news-sync]");
      if (!sync) {
        sync = document.createElement("p"); sync.className = "daily-news-freshness";
        sync.setAttribute("data-news-sync", "");
        toolbar.parentNode.insertBefore(sync, toolbar);
      }
      sync.textContent = syncText(data);
      var refresh = toolbar.querySelector("[data-news-refresh]");
      refresh.disabled = false;
      refresh.onclick = function () { refresh.disabled = true; refreshNews(); };

      function applyFilter(filter) {
        var visible = articles;
        if (filter === "latest") visible = dates[0] ? articles.filter(function (item) { return item.date === dates[0]; }) : [];
        if (filter === "previous") visible = dates[1] ? articles.filter(function (item) { return item.date === dates[1]; }) : [];
        list.innerHTML = archiveGroups(visible, dates);
        if (count) count.textContent = visible.length === articles.length ? dynT('dn.count', {n: articles.length}) : dynT('dn.countOf', {a: visible.length, b: articles.length});
        toolbar.querySelectorAll("[data-news-filter]").forEach(function (button) {
          button.setAttribute("aria-pressed", String(button.dataset.newsFilter === filter));
        });
      }

      if (!articles.length) {
        if (count) count.textContent = dynT('dn.count', {n: dynLang() === 'bn' ? '০' : 0});
        toolbar.hidden = true;
        list.innerHTML = '<div class="daily-news-state">' + dynT('dn.empty') + '</div>';
        return;
      }

      toolbar.hidden = false;
      toolbar.querySelectorAll("[data-news-filter]").forEach(function (button) {
        button.onclick = function () { applyFilter(button.dataset.newsFilter || "all"); };
      });
      applyFilter("all");
    }).catch(function () {
      list.innerHTML = '<div class="daily-news-state">' + dynT('dn.archiveFail') + '</div>';
    });
  }

  function safeSourceUrl(value) {
    if (!value) return "";
    try {
      var url = new URL(value, window.location.origin);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch (_error) {
      return "";
    }
  }

  function adjacentLink(article, direction) {
    if (!article) return "";
    var label = direction === "newer" ? dynT('dn.newerNews') : dynT('dn.olderNews');
    var icon = direction === "newer" ? "fa-arrow-right" : "fa-arrow-left";
    return '<a class="news-adjacent-link is-' + direction + '" href="/daily-news-reader.html?id=' + encodeURIComponent(article.id) + '">' +
      '<small>' + (direction === "older" ? '<i class="fa-solid ' + icon + '" aria-hidden="true"></i> ' : '') + label + (direction === "newer" ? ' <i class="fa-solid ' + icon + '" aria-hidden="true"></i>' : '') + '</small>' +
      '<strong lang="ja">' + escapeHtml(article.headline || "") + '</strong>' +
    '</a>';
  }

  function readerArticle(article, editorialNote, navigation) {
    var japanese = (article.japanese || []).map(function (paragraph) {
      return "<p>" + renderTokens(paragraph) + "</p>";
    }).join("");

    var explanations = (article.explanation_bn || []).map(function (paragraph) {
      return "<p>" + escapeHtml(paragraph) + "</p>";
    }).join("");

    var vocab = (article.vocabulary || []).map(function (item) {
      return '<div class="news-vocab-item"><strong lang="ja">' + escapeHtml(item.word) +
        ' <span style="font-weight:600;color:#748196">（' + escapeHtml(item.reading) + '）</span></strong>' +
        '<small>' + escapeHtml(item.meaning_bn) + '</small></div>';
    }).join("");

    var source = article.source || {};
    var sourceUrl = safeSourceUrl(source.url);
    var sourceHtml = sourceUrl
      ? '<a href="' + escapeHtml(sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + dynT('dn.source') + ' <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a>'
      : "";
    var adjacent = adjacentLink(navigation.older, "older") + adjacentLink(navigation.newer, "newer");

    return '<article class="news-reader-card" data-i18n-no-content>' +
      '<div class="news-reader-topline">' +
        '<div class="news-reader-meta"><span class="news-level">' + escapeHtml(article.level || "") + '</span><span>' + escapeHtml(article.category_bn || "") + '</span><span>•</span><time datetime="' + escapeHtml(article.date) + '">' + escapeHtml(formatDate(article.date)) + '</time></div>' +
        '<button class="furigana-toggle" type="button" data-furigana-toggle aria-pressed="true"><span data-furigana-label>' + dynT('dn.furiganaOn') + '</span><span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span></button>' +
      '</div>' +
      '<h1 class="news-reader-title news-japanese" lang="ja" style="display:block">' + renderTokens(article.headline_tokens || []) + '</h1>' +
      (article.image ? '<figure class="news-reader-figure">' + newsImage(article) + '<figcaption>' + escapeHtml(article.image.caption_bn || '') + ' · ' + escapeHtml(article.image.credit || '') + ' <a href="' + escapeHtml(safeSourceUrl(article.image.source_url)) + '" target="_blank" rel="noopener noreferrer">' + dynT('dn.imageSource') + '</a></figcaption></figure>' : '') +
      '<p class="news-reader-lead">' + escapeHtml(article.teaser_bn || "") + '</p>' +
      '<div class="news-divider"></div>' +
      '<section aria-labelledby="japanese-news-title"><h2 class="news-section-title" id="japanese-news-title"><i class="fa-solid fa-language" aria-hidden="true"></i> Japanese News</h2><div class="news-japanese" lang="ja">' + japanese + '</div></section>' +
      '<div class="news-divider"></div>' +
      '<details class="news-explanation"><summary><span><i class="fa-solid fa-bangla-sign" aria-hidden="true"></i> ' + dynT('dn.explanationTitle') + '</span></summary><div class="news-explanation-body">' + explanations + '</div></details>' +
      '<div class="news-divider"></div>' +
      '<section aria-labelledby="vocabulary-title"><h2 class="news-section-title" id="vocabulary-title"><i class="fa-solid fa-book-open" aria-hidden="true"></i> ' + dynT('dn.vocabTitle') + '</h2><div class="news-vocab-grid">' + vocab + '</div></section>' +
      '<div class="news-divider"></div>' +
      '<div class="news-source"><span><strong>' + dynT('dn.sourceLabel') + '</strong> ' + escapeHtml(source.name || dynT('dn.sourceFallback')) + '<br>' + escapeHtml(editorialNote || "") + '</span>' + sourceHtml + '</div>' +
      (adjacent ? '<div class="news-reader-adjacent" aria-label="' + dynT('dn.adjacentLabel') + '">' + adjacent + '</div>' : '') +
      '<div class="news-divider"></div>' +
      '<nav class="news-reader-nav" aria-label="' + dynT('dn.navLabel') + '"><a href="/daily-news.html"><i class="fa-solid fa-box-archive" aria-hidden="true"></i> ' + dynT('dn.allArchive') + '</a><a href="/"><i class="fa-solid fa-house" aria-hidden="true"></i> ' + dynT('dn.backHome') + '</a></nav>' +
    '</article>';
  }

  function renderReader() {
    var root = document.querySelector("[data-news-reader]");
    if (!root) return;
    ensureEnhancementStyles();
    var id = new URLSearchParams(window.location.search).get("id") || "";

    loadData().then(function (data) {
      var articles = data.articles || [];
      var index = id ? articles.findIndex(function (item) { return item.id === id; }) : 0;
      if (id && index < 0) {
        root.innerHTML = '<div class="news-reader-card"><div class="daily-news-state">' + dynT('dn.notFound') + ' <a href="/daily-news.html">' + dynT('dn.backToArchive') + '</a></div></div>';
        document.title = dynT('dn.notFoundTitle');
        return;
      }
      if (index < 0 || !articles[index]) {
        root.innerHTML = '<div class="news-reader-card"><div class="daily-news-state">' + dynT('dn.empty') + ' <a href="/daily-news.html">' + dynT('dn.backToArchiveShort') + '</a></div></div>';
        return;
      }
      var article = articles[index];
      var navigation = {
        newer: index > 0 ? articles[index - 1] : null,
        older: index < articles.length - 1 ? articles[index + 1] : null
      };
      root.innerHTML = readerArticle(article, article.editorial_note_bn || data.editorial_note_bn, navigation);
      document.title = article.headline + " | আপনার নিহোন";
      var description = document.querySelector('meta[name="description"]');
      if (description && article.teaser_bn) description.setAttribute("content", article.teaser_bn);
      setupFuriganaToggle();
    }).catch(function () {
      root.innerHTML = '<div class="news-reader-card"><div class="daily-news-state">' + dynT('dn.readerLoadFail') + '</div></div>';
    });
  }

  function initPage() {
    var page = document.body ? document.body.dataset.page : "";
    if (page === "home") mountHome();
    if (page === "daily-news") renderArchive();
    if (page === "daily-news-reader") renderReader();
  }

  function refreshNews() {
    dataPromise = null;
    initPage();
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && Date.now() - loadedAt > 15 * 60000) refreshNews();
  });
  setInterval(function () {
    if (!document.hidden && Date.now() - loadedAt > 15 * 60000) refreshNews();
  }, 15 * 60000);

  window.AponarDailyNews = {
    mountHome: mountHome,
    renderHome: renderHome,
    renderArchive: renderArchive,
    renderReader: renderReader,
    initPage: initPage,
    refresh: refreshNews,
    applyFuriganaPreference: applyFuriganaPreference
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPage);
  } else {
    initPage();
  }
})();
