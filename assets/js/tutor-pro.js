(function () {
  "use strict";

  var API_ENDPOINT = "/api/tutor";
  var STATE_KEY = "nihon_tutor_state_v3";
  var PREVIOUS_STATE_KEY = "nihon_tutor_state_v2";
  var LEGACY_CHAT_KEY = "nihon_tutor_chat_v1";
  var CLIENT_ID_KEY = "nihon_tutor_client_v1";
  var USAGE_KEY = "nihon_tutor_usage_v1";
  var DAILY_LIMIT = 20;
  var VALID_LEVELS = ["N5", "N4", "N3"];
  var VALID_DEPTHS = ["quick", "standard", "deep"];

  /* Run 31: UI strings resolve through the tutor i18n loader
     (assets/i18n/data/tutor-i18n.js) by exact Bengali source match.
     On bn pages the loader is a no-op and T returns every source
     unchanged, so Bengali behaviour is byte-identical. */
  function T(source) {
    return window.AponarTutorT ? window.AponarTutorT(source) : source;
  }
  var TUTOR_LOCALES = {en: "en-US-u-nu-latn", ja: "ja-JP", vi: "vi-VN-u-nu-latn", ne: "ne-NP", hi: "hi-IN-u-nu-latn", ur: "ur-PK-u-nu-latn", my: "my-MM-u-nu-latn", zh: "zh-CN-u-nu-latn", si: "si-LK-u-nu-latn", fil: "fil-PH-u-nu-latn"};
  function tutorLocale() {
    var lang = window.AponarDynLang ? window.AponarDynLang() : "bn";
    return lang === "bn" ? "bn-BD" : (TUTOR_LOCALES[lang] || "en-US-u-nu-latn");
  }

  var MODES = {
    learn: {
      label: "বুঝিয়ে শেখান",
      icon: "fa-book-open",
      title: "আজ কী শিখতে চান?",
      text: "জাপানি ব্যাকরণ, শব্দ, কানজি বা যেকোনো বাক্য বাংলায় সহজ করে বুঝিয়ে নিন।",
      placeholder: "জাপানি শেখার প্রশ্ন লিখুন…",
      starters: [
        ["fa-scale-balanced", "Grammar পার্থক্য", "は আর が কখন ব্যবহার করব?", "は এবং が-এর পার্থক্য উদাহরণসহ বুঝিয়ে দিন"],
        ["fa-puzzle-piece", "বাক্য ভেঙে শিখুন", "Particle ও conjugation বুঝুন", "日本へ行きたいです বাক্যটির grammar breakdown করুন"],
        ["fa-font", "আজকের ৫টি শব্দ", "অর্থ, reading ও উদাহরণ", "আজ আমাকে ৫টি দরকারি vocabulary শেখান"],
        ["fa-store", "বাস্তব জাপানি", "Convenience store-এর ভাষা", "জাপানের convenience store-এ কাজে লাগে এমন কথোপকথন শেখান"]
      ],
      chips: [
        ["সহজ করে বলুন", "আরও সহজ করে বুঝিয়ে দিন"],
        ["আরও example", "আরও ৩টি natural example দিন"],
        ["ছোট quiz দিন", "এই বিষয়ের উপর আমাকে একটি ছোট quiz দিন"]
      ]
    },
    correct: {
      label: "বাক্য ঠিক করুন",
      icon: "fa-pen-to-square",
      title: "আপনার জাপানি বাক্য দিন",
      text: "ভুল থাকলে ঠিক করে দেব, কেন ভুল হয়েছে বলব এবং আরও natural Japanese দেখাব।",
      placeholder: "যে জাপানি বাক্যটি ঠিক করতে চান…",
      starters: [
        ["fa-pen", "বাক্য সংশোধন", "昨日学校を行きました", "এই বাক্যটি ঠিক করুন: 昨日学校を行きました"],
        ["fa-message", "Natural Japanese", "আরও স্বাভাবিকভাবে বলুন", "আরও natural Japanese করে দিন: 私は日本語を勉強することが好きです"],
        ["fa-briefcase", "কাজের ভাষা", "ভদ্র Japanese যাচাই", "এই workplace Japanese ঠিক ও ভদ্র করুন: 明日休みたいです"],
        ["fa-envelope", "মেসেজ ঠিক করুন", "Teacher-কে পাঠানোর আগে", "先生に送るメッセージとして直してください：今日、学校に行けません"]
      ],
      chips: [
        ["কেন ভুল?", "ভুলগুলোর কারণ আরও সহজ করে বলুন"],
        ["আরও natural", "একই কথা আরও naturalভাবে বলার ২টি উপায় দিন"],
        ["ভদ্র রূপ", "এটির polite এবং formal version দিন"]
      ]
    },
    conversation: {
      label: "কথোপকথন",
      icon: "fa-comments",
      title: "Japanese-এ কথা বলা শুরু করুন",
      text: "একবারে একটি প্রশ্ন—আপনি উত্তর দেবেন, টিউটর ছোট করে ভুল ঠিক করে পরের কথা বলবে।",
      placeholder: "Japanese-এ উত্তর লিখুন…",
      starters: [
        ["fa-store", "Convenience store", "দোকানে কেনাকাটার role-play", "Convenience store-এর conversation role-play শুরু করুন। আপনি staff হবেন।"],
        ["fa-user-tie", "Job interview", "নিজের পরিচয় ও কাজ", "Japanese job interview role-play শুরু করুন। প্রথম প্রশ্নটি করুন।"],
        ["fa-train-subway", "Train station", "পথ ও টিকিট জিজ্ঞাসা", "Train station-এ পথ জিজ্ঞাসার conversation শুরু করুন।"],
        ["fa-utensils", "Restaurant", "অর্ডার দেওয়ার অনুশীলন", "Japanese restaurant-এ খাবার order করার role-play শুরু করুন।"]
      ],
      chips: [
        ["বাংলা hint", "এই প্রশ্নের জন্য শুধু একটি ছোট বাংলা hint দিন"],
        ["আবার বলুন", "আরও সহজ Japanese-এ প্রশ্নটি আবার করুন"],
        ["আমার ভুল", "আমার শেষ উত্তরের ভুলগুলো সংক্ষেপে ঠিক করুন"]
      ]
    },
    interview: {
      label: "ইন্টারভিউ কোচ",
      icon: "fa-user-tie",
      title: "Real interview practice শুরু করুন",
      text: "একবারে একটি বাস্তব প্রশ্ন, আপনার উত্তরের ছোট correction, তারপর পরের প্রশ্ন—Job, School, Embassy বা SSW track-এ।",
      placeholder: "Japanese-এ interview answer লিখুন…",
      starters: [
        ["fa-store", "Part-time Job", "অরুবাইতো interview", "Part-time job interview শুরু করুন। আপনি interviewer হবেন, একবারে একটি Japanese প্রশ্ন করবেন এবং আমার উত্তর ঠিক করবেন।"],
        ["fa-video", "School Interview", "Language school / University", "Japanese language school interview শুরু করুন। একবারে একটি প্রশ্ন করুন এবং আমার উত্তরের natural Japanese ঠিক করুন।"],
        ["fa-building-columns", "Embassy Interview", "Visa purpose ও study plan", "Japan embassy interview practice শুরু করুন। একবারে একটি প্রশ্ন করুন; উত্তর সংক্ষিপ্ত ও সৎ রাখতে সাহায্য করুন।"],
        ["fa-helmet-safety", "SSW Interview", "কাজ, skill ও motivation", "SSW job interview শুরু করুন। প্রথমে sector জিজ্ঞেস করুন, তারপর একবারে একটি Japanese প্রশ্ন করুন।"]
      ],
      chips: [
        ["বাংলা hint", "এই interview প্রশ্নের উত্তরের জন্য শুধু একটি ছোট বাংলা hint দিন"],
        ["উত্তর ঠিক করুন", "আমার শেষ উত্তরটি সংক্ষিপ্ত ও natural Japanese করে দিন"],
        ["পরের প্রশ্ন", "পরের interview প্রশ্নটি করুন"]
      ]
    },
    quiz: {
      label: "কুইজ প্র্যাকটিস",
      icon: "fa-circle-question",
      title: "একটি ছোট কুইজ দিয়ে শুরু করুন",
      text: "আপনার JLPT লেভেল অনুযায়ী একবারে একটি প্রশ্ন পাবেন—উত্তর দিলে ব্যাখ্যা ও পরের প্রশ্ন।",
      placeholder: "আপনার উত্তর লিখুন…",
      starters: [
        ["fa-spell-check", "Vocabulary quiz", "অর্থ ও ব্যবহার যাচাই", "আমার লেভেল অনুযায়ী vocabulary quiz শুরু করুন। একবারে একটি প্রশ্ন দিন।"],
        ["fa-book", "Grammar quiz", "সঠিক pattern বাছুন", "আমার লেভেল অনুযায়ী grammar quiz শুরু করুন। একবারে একটি প্রশ্ন দিন।"],
        ["fa-language", "Kanji quiz", "Reading ও meaning", "আমার লেভেল অনুযায়ী kanji reading quiz শুরু করুন। একবারে একটি প্রশ্ন দিন।"],
        ["fa-align-left", "Reading quiz", "ছোট passage বুঝুন", "আমার লেভেল অনুযায়ী ছোট reading quiz শুরু করুন। একবারে একটি প্রশ্ন দিন।"]
      ],
      chips: [
        ["একটি hint", "উত্তর না বলে একটি ছোট hint দিন"],
        ["ব্যাখ্যা করুন", "সঠিক উত্তরটি কেন সঠিক ব্যাখ্যা করুন"],
        ["পরের প্রশ্ন", "পরের quiz প্রশ্ন দিন"]
      ]
    },
    translate: {
      label: "অনুবাদ ও বিশ্লেষণ",
      icon: "fa-language",
      title: "যে বাক্যটি বুঝতে চান, লিখুন",
      text: "Natural বাংলা/Japanese অনুবাদের সঙ্গে literal breakdown, particle ও conjugation বুঝুন।",
      placeholder: "বাংলা বা Japanese বাক্য লিখুন…",
      starters: [
        ["fa-arrow-right-arrow-left", "Japanese → বাংলা", "অর্থ ও breakdown", "বাংলায় অনুবাদ ও breakdown করুন: 日本に来てから、毎日が楽しいです。"],
        ["fa-language", "বাংলা → Japanese", "Natural Japanese তৈরি", "Natural Japanese-এ অনুবাদ করুন: আমি আগামী বছর জাপানে পড়তে যেতে চাই।"],
        ["fa-magnifying-glass", "Particle বিশ্লেষণ", "は・が・に・で বুঝুন", "এই বাক্যের প্রতিটি particle বুঝিয়ে দিন: 駅で友達に会いました。"],
        ["fa-briefcase", "কাজের Japanese", "ভদ্রভাবে অনুবাদ", "কর্মক্ষেত্রের polite Japanese-এ অনুবাদ করুন: আজ শরীর খারাপ, তাই একটু আগে বাড়ি যেতে চাই।"]
      ],
      chips: [
        ["Literal breakdown", "শব্দে শব্দে literal breakdown দিন"],
        ["আরও natural", "আরও naturalভাবে বলার ২টি উপায় দিন"],
        ["Polite version", "এটির polite এবং casual দুই রূপ দিন"]
      ]
    }
  };

  var state = {
    level: "N5",
    mode: "learn",
    depth: "standard",
    messages: [],
    busy: false,
    controller: null
  };

  var els = {};
  var toastTimer = 0;

  function $(selector) { return document.querySelector(selector); }
  function $$(selector) { return Array.from(document.querySelectorAll(selector)); }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function inlineMarkdown(value) {
    var text = escapeHtml(value);
    text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    return text;
  }

  function tableCells(line) {
    return line.trim().replace(/^\||\|$/g, "").split("|").map(function (cell) { return cell.trim(); });
  }

  function isTableDivider(line) {
    var cells = tableCells(line);
    return cells.length > 1 && cells.every(function (cell) { return /^:?-{3,}:?$/.test(cell); });
  }

  function renderMarkdown(source) {
    var lines = String(source || "").replace(/\r\n?/g, "\n").split("\n");
    var html = [];
    var list = "";
    var inCode = false;
    var code = [];

    function closeList() {
      if (list) html.push("</" + list + ">");
      list = "";
    }

    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      if (/^```/.test(line.trim())) {
        closeList();
        if (inCode) {
          html.push("<pre><code>" + escapeHtml(code.join("\n")) + "</code></pre>");
          code = [];
          inCode = false;
        } else {
          inCode = true;
        }
        continue;
      }
      if (inCode) {
        code.push(line);
        continue;
      }
      if (!line.trim()) {
        closeList();
        continue;
      }
      if (line.includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
        closeList();
        var headers = tableCells(line);
        var rows = [];
        i += 2;
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
          rows.push(tableCells(lines[i]));
          i += 1;
        }
        i -= 1;
        html.push('<div class="tutor-table-wrap' + (headers.length > 3 ? " tutor-table-wide" : "") + '"><table><thead><tr>' + headers.map(function (cell) {
          return "<th>" + inlineMarkdown(cell) + "</th>";
        }).join("") + "</tr></thead><tbody>" + rows.map(function (row) {
          return "<tr>" + headers.map(function (_header, index) {
            return "<td>" + inlineMarkdown(row[index] || "") + "</td>";
          }).join("") + "</tr>";
        }).join("") + "</tbody></table></div>");
        continue;
      }
      var heading = line.match(/^(#{1,4})\s+(.+)$/);
      if (heading) {
        closeList();
        var level = heading[1].length;
        var tag = "h" + Math.max(2, level);
        html.push("<" + tag + ">" + inlineMarkdown(heading[2]) + "</" + tag + ">");
        continue;
      }
      var unordered = line.match(/^\s*[-*•]\s+(.+)$/);
      var ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
      if (unordered || ordered) {
        var nextList = unordered ? "ul" : "ol";
        if (list !== nextList) {
          closeList();
          list = nextList;
          html.push("<" + list + ">");
        }
        html.push("<li>" + inlineMarkdown((unordered || ordered)[1]) + "</li>");
        continue;
      }
      closeList();
      if (/^>\s?/.test(line)) html.push("<blockquote>" + inlineMarkdown(line.replace(/^>\s?/, "")) + "</blockquote>");
      else if (/^(-{3,}|_{3,})$/.test(line.trim())) html.push("<hr>");
      else html.push("<p>" + inlineMarkdown(line) + "</p>");
    }
    closeList();
    if (inCode) html.push("<pre><code>" + escapeHtml(code.join("\n")) + "</code></pre>");
    return html.join("");
  }

  function localDayKey() {
    var now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  }

  function getUsage() {
    var today = localDayKey();
    try {
      var saved = JSON.parse(localStorage.getItem(USAGE_KEY) || "null");
      if (saved && saved.date === today && Number.isFinite(saved.count)) {
        return { date: today, count: Math.max(0, Math.floor(saved.count)) };
      }
    } catch (_error) { /* Storage is optional. */ }
    return { date: today, count: 0 };
  }

  function incrementUsage() {
    var usage = getUsage();
    usage.count += 1;
    try { localStorage.setItem(USAGE_KEY, JSON.stringify(usage)); } catch (_error) { /* no-op */ }
    updateUsage();
  }

  function updateUsage() {
    if (els.dailyUsage) els.dailyUsage.textContent = getUsage().count.toLocaleString(tutorLocale());
  }

  function createClientId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    var bytes = new Uint8Array(18);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, function (byte) { return byte.toString(16).padStart(2, "0"); }).join("");
  }

  function getClientId() {
    try {
      var existing = localStorage.getItem(CLIENT_ID_KEY) || "";
      if (/^[A-Za-z0-9_-]{20,100}$/.test(existing)) return existing;
      var created = createClientId();
      localStorage.setItem(CLIENT_ID_KEY, created);
      return created;
    } catch (_error) {
      return createClientId();
    }
  }

  function normalizeMessage(item) {
    if (!item || typeof item.text !== "string") return null;
    var role = item.role || item.sender;
    if (role !== "user" && role !== "bot") return null;
    // WORM GPT was removed: drop its saved answers so no dead labels remain.
    if (role === "bot" && item.provider === "worm") return null;
    var text = item.text.trim().slice(0, 12000);
    if (!text) return null;
    return {
      role: role,
      text: text,
      time: typeof item.time === "string" ? item.time : "",
      error: Boolean(item.error || item.isError || item.pending),
      provider: item.role === "bot" && item.provider === "legacy" ? item.provider : "",
      sources: Array.isArray(item.sources) ? item.sources.filter(function (source) {
        return source && typeof source.title === "string" && typeof source.url === "string"
          && /^\/[A-Za-z0-9._/-]+$/.test(source.url);
      }).slice(0, 3) : [],
      pending: false
    };
  }

  function loadState() {
    try {
      var saved = JSON.parse(localStorage.getItem(STATE_KEY) || "null");
      if (saved && typeof saved === "object") {
        if (VALID_LEVELS.includes(saved.level)) state.level = saved.level;
        if (Object.prototype.hasOwnProperty.call(MODES, saved.mode)) state.mode = saved.mode;
        if (VALID_DEPTHS.includes(saved.depth)) state.depth = saved.depth;
        if (Array.isArray(saved.messages)) state.messages = saved.messages.map(normalizeMessage).filter(Boolean).slice(-30);
        return;
      }
      var previous = JSON.parse(localStorage.getItem(PREVIOUS_STATE_KEY) || "null");
      if (previous && typeof previous === "object") {
        if (VALID_LEVELS.includes(previous.level)) state.level = previous.level;
        if (Object.prototype.hasOwnProperty.call(MODES, previous.mode)) state.mode = previous.mode;
        if (VALID_DEPTHS.includes(previous.depth)) state.depth = previous.depth;
      }
      localStorage.removeItem(LEGACY_CHAT_KEY);
    } catch (_error) { /* Start with safe defaults. */ }
  }

  function applyUrlPreferences() {
    var params = new URLSearchParams(window.location.search);
    var level = (params.get("level") || "").toUpperCase();
    var mode = (params.get("mode") || "").toLowerCase();
    var depth = (params.get("depth") || "").toLowerCase();
    if (VALID_LEVELS.includes(level)) state.level = level;
    if (Object.prototype.hasOwnProperty.call(MODES, mode)) state.mode = mode;
    if (VALID_DEPTHS.includes(depth)) state.depth = depth;
    if (params.get("fresh") === "1") state.messages = [];

    var prompt = (params.get("prompt") || "").trim().slice(0, 6000);
    if (prompt) {
      els.input.value = prompt;
      window.requestAnimationFrame(function () {
        resizeInput();
        els.input.focus({ preventScroll: true });
      });
    }
    saveState();
  }

  function saveState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({
        level: state.level,
        mode: state.mode,
        depth: state.depth,
        messages: state.messages.slice(-30)
      }));
    } catch (_error) { /* The tutor still works without persistence. */ }
  }

  function timeNow() {
    return new Date().toLocaleTimeString(tutorLocale(), { hour: "2-digit", minute: "2-digit" });
  }

  function showToast(message, isError) {
    if (!els.toast) return;
    window.clearTimeout(toastTimer);
    els.toast.classList.toggle("error", Boolean(isError));
    els.toast.querySelector("i").className = isError ? "fa-solid fa-circle-exclamation" : "fa-solid fa-circle-check";
    els.toast.querySelector("span").textContent = message;
    els.toast.classList.add("show");
    toastTimer = window.setTimeout(function () { els.toast.classList.remove("show"); }, 3200);
  }

  function starterMarkup() {
    return MODES[state.mode].starters.map(function (starter) {
      return '<button class="tutor-starter" type="button" data-prompt="' + escapeHtml(T(starter[3])) + '">' +
        '<i class="fa-solid ' + starter[0] + '" aria-hidden="true"></i><span><strong>' + escapeHtml(T(starter[1])) +
        "</strong><small>" + escapeHtml(T(starter[2])) + "</small></span></button>";
    }).join("");
  }

  function welcomeMarkup() {
    var mode = MODES[state.mode];
    return '<section class="tutor-welcome" id="tutorWelcome">' +
      '<span class="tutor-welcome-mark"><i class="fa-solid fa-robot" aria-hidden="true"></i></span>' +
      '<h2 id="welcomeTitle">' + escapeHtml(T(mode.title)) + "</h2>" +
      '<p id="welcomeText">' + escapeHtml(T(mode.text)) + "</p>" +
      T('<div class="tutor-capabilities" aria-label="AI Tutor সুবিধা"><span>বাংলায় ব্যাখ্যা</span><span>সঠিক ふりがな</span><span>Natural Japanese</span><span>JLPT ') + state.level + "</span></div>" +
      '<div class="tutor-starters" id="tutorStarters">' + starterMarkup() + "</div></section>";
  }

  /* Tutor UI: the pending slot keeps its stored text, but presents as an
     animated three-dot typing indicator instead of plain text. */
  function typingDotsMarkup() {
    return '<span class="tutor-typing" aria-hidden="true"><i></i><i></i><i></i></span>';
  }

  function sourcesMarkup(message) {
    if (!message || message.role !== "bot" || message.error || message.pending) return "";
    var sources = Array.isArray(message.sources) ? message.sources : [];
    var chips = sources.filter(function (source) {
      return source && typeof source.title === "string" && typeof source.url === "string"
        && /^\/[A-Za-z0-9._/-]+$/.test(source.url);
    }).slice(0, 3).map(function (source) {
      var level = typeof source.level === "string" ? source.level : "";
      return '<a class="tutor-source-chip" href="' + escapeHtml(source.url) + '">'
        + (level ? '<span class="tutor-source-level">' + escapeHtml(level) + "</span>" : "")
        + "<span>" + escapeHtml(source.title) + "</span></a>";
    }).join("");
    if (!chips) return "";
    return '<div class="tutor-sources"><span class="tutor-sources-label">'
      + escapeHtml(T("সূত্র:")) + "</span>" + chips + "</div>";
  }

  function messageElement(message, index) {
    var isUser = message.role === "user";
    var article = document.createElement("article");
    article.className = "tutor-message " + (isUser ? "user" : "assistant") + (message.error ? " error" : "") + (message.pending ? " pending" : "");
    if (message.provider === "legacy") article.classList.add("provider-legacy");
    article.dataset.messageIndex = String(index);

    var avatar = document.createElement("span");
    avatar.className = "tutor-avatar";
    avatar.innerHTML = '<i class="fa-solid ' + (isUser ? "fa-user" : "fa-robot") + '" aria-hidden="true"></i>';

    var content = document.createElement("div");
    content.className = "tutor-message-content";
    var bubble = document.createElement("div");
    bubble.className = "tutor-bubble";
    if (isUser) bubble.textContent = message.text;
    else if (message.pending) bubble.innerHTML = typingDotsMarkup();
    else bubble.innerHTML = renderMarkdown(message.text);

    var meta = document.createElement("div");
    meta.className = "tutor-message-meta";
    var label = document.createElement("span");
    var sourceLabel = isUser ? T("আপনি") : message.provider === "legacy" ? T("আগের AI Tutor") : "AI Tutor";
    label.textContent = sourceLabel + (message.time ? " · " + message.time : "");
    meta.appendChild(label);

    if (!isUser && !message.error && !message.pending) {
      var actions = document.createElement("span");
      actions.className = "tutor-message-actions";
      actions.innerHTML = T('<button class="tutor-msg-action" type="button" data-action="copy" aria-label="উত্তর কপি করুন" title="কপি"><i class="fa-regular fa-copy" aria-hidden="true"></i></button>') +
        T('<button class="tutor-msg-action" type="button" data-action="speak" aria-label="উত্তর শুনুন" title="শুনুন"><i class="fa-solid fa-volume-high" aria-hidden="true"></i></button>');
      meta.appendChild(actions);
    }
    content.appendChild(bubble);
    var sources = sourcesMarkup(message);
    if (sources) {
      var sourcesWrap = document.createElement("div");
      sourcesWrap.innerHTML = sources;
      content.appendChild(sourcesWrap.firstChild);
    }
    content.appendChild(meta);
    article.appendChild(avatar);
    article.appendChild(content);
    return article;
  }

  function renderConversation(scroll) {
    if (!state.messages.length) {
      els.messages.innerHTML = welcomeMarkup();
    } else {
      els.messages.innerHTML = "";
      state.messages.forEach(function (message, index) { els.messages.appendChild(messageElement(message, index)); });
    }
    if (scroll) scrollBottom();
    if (streamState) applyStream();
  }

  /* Tutor UI: progressive reveal ("streaming") for a freshly computed
     answer. Purely presentational: the stored message never changes,
     history renders never stream, and completion restores the exact
     HTML renderMarkdown produced. Structural blocks (tables, code,
     ruby) reveal whole so markup is never split mid-tag. */
  var streamState = null;

  function streamAtomicNode(node) {
    return node.nodeType === 1 && (node.tagName === "PRE" || node.tagName === "CODE" ||
      node.tagName === "RUBY" || node.tagName === "TABLE" || node.tagName === "IMG" ||
      node.classList.contains("tutor-table-wrap"));
  }

  function streamTokens(bubble) {
    var tokens = [];
    (function walk(node) {
      Array.from(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) {
          var fragment = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { fragment.appendChild(document.createTextNode(part)); return; }
            var span = document.createElement("span");
            span.className = "tsw tsw-off";
            span.textContent = part;
            fragment.appendChild(span);
            tokens.push(span);
          });
          node.replaceChild(fragment, child);
        } else if (streamAtomicNode(child)) {
          child.classList.add("tsw", "tsw-off");
          tokens.push(child);
        } else if (child.nodeType === 1) {
          walk(child);
        }
      });
    })(bubble);
    return tokens;
  }

  function streamBubbleEl() {
    if (!streamState || !els.messages) return null;
    var article = els.messages.querySelector('[data-message-index="' + streamState.index + '"]');
    return article ? article.querySelector(".tutor-bubble") : null;
  }

  function applyStream() {
    var bubble = streamBubbleEl();
    if (!bubble) {
      if (streamState) { window.clearInterval(streamState.timer); streamState = null; }
      return;
    }
    if (!bubble.hasAttribute("data-streaming")) {
      bubble.setAttribute("data-streaming", "1");
      streamState.tokens = streamTokens(bubble);
      streamState.total = streamState.tokens.length;
    }
    var tokens = streamState.tokens || [];
    for (var i = 0; i < tokens.length; i += 1) {
      tokens[i].classList.toggle("tsw-off", i >= streamState.shown);
    }
    if (els.chat && els.chat.scrollHeight - els.chat.scrollTop - els.chat.clientHeight < 160) scrollBottom();
  }

  function finishStream() {
    if (!streamState) return;
    var index = streamState.index;
    window.clearInterval(streamState.timer);
    streamState = null;
    if (!els.messages) return;
    var article = els.messages.querySelector('[data-message-index="' + index + '"]');
    var bubble = article ? article.querySelector(".tutor-bubble") : null;
    var message = state.messages[index];
    if (bubble && bubble.hasAttribute("data-streaming")) {
      bubble.removeAttribute("data-streaming");
      if (message && message.role === "bot") bubble.innerHTML = renderMarkdown(message.text);
    }
  }

  function startStream(index) {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var message = state.messages[index];
    if (!message || message.role !== "bot" || message.error || message.pending) return;
    finishStream();
    streamState = { index: index, shown: 0, total: 0, tokens: null, timer: 0 };
    applyStream();
    if (!streamState || !streamState.total) { finishStream(); return; }
    var total = streamState.total;
    var steps = Math.max(6, Math.min(90, Math.round(total / 2.2)));
    var perTick = Math.max(1, Math.ceil(total / steps));
    streamState.timer = window.setInterval(function () {
      if (!streamState) return;
      streamState.shown = Math.min(total, streamState.shown + perTick);
      if (streamState.shown >= total) { finishStream(); return; }
      applyStream();
    }, 34);
  }

  function renderPromptRail() {
    els.promptRail.innerHTML = MODES[state.mode].chips.map(function (chip) {
      return '<button class="tutor-prompt-chip" type="button" data-prompt="' + escapeHtml(T(chip[1])) + '">' + escapeHtml(T(chip[0])) + "</button>";
    }).join("");
  }

  function scrollBottom() {
    window.requestAnimationFrame(function () {
      els.chat.scrollTo({ top: els.chat.scrollHeight, behavior: "smooth" });
    });
  }

  function updateInterface() {
    var mode = MODES[state.mode];
    $$("[data-level]").forEach(function (button) {
      var active = button.dataset.level === state.level;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    $$("[data-mode]").forEach(function (button) {
      var active = button.dataset.mode === state.mode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    els.activeLevel.textContent = "JLPT " + state.level;
    els.activeMode.textContent = T(mode.label);
    els.activeModeIcon.className = "fa-solid " + mode.icon;
    els.input.placeholder = T(mode.placeholder);
    els.depthLabel.textContent = state.depth === "quick" ? T("সংক্ষিপ্ত উত্তর") : state.depth === "deep" ? T("বিস্তারিত উত্তর") : T("Standard উত্তর");
    renderPromptRail();
    if (!state.messages.length) renderConversation(false);
    updateUsage();
  }

  function selectLevel(level) {
    if (!VALID_LEVELS.includes(level)) return;
    state.level = level;
    saveState();
    updateInterface();
  }

  function selectMode(mode) {
    if (!Object.prototype.hasOwnProperty.call(MODES, mode)) return;
    state.mode = mode;
    saveState();
    updateInterface();
    showToast(T(MODES[mode].label) + T(" মোড চালু হয়েছে"));
  }

  function addTyping() {
    var typing = document.createElement("article");
    typing.id = "tutorTyping";
    typing.className = "tutor-message assistant";
    typing.innerHTML = T('<span class="tutor-avatar"><i class="fa-solid fa-robot" aria-hidden="true"></i></span><div class="tutor-message-content"><div class="tutor-bubble tutor-typing" aria-label="AI উত্তর লিখছে"><i></i><i></i><i></i></div><div class="tutor-message-meta">ভাবছি ও যাচাই করছি…</div></div>');
    els.messages.appendChild(typing);
    scrollBottom();
  }

  function removeTyping() {
    var typing = $("#tutorTyping");
    if (typing) typing.remove();
  }

  function setBusy(busy) {
    state.busy = busy;
    els.chat.setAttribute("aria-busy", String(busy));
    els.input.disabled = busy;
    els.send.classList.toggle("stop", busy);
    els.send.disabled = false;
    els.send.setAttribute("aria-label", busy ? T("উত্তর থামান") : T("প্রশ্ন পাঠান"));
    els.send.innerHTML = busy ? '<i class="fa-solid fa-stop" aria-hidden="true"></i>' : '<i class="fa-solid fa-arrow-up" aria-hidden="true"></i>';
  }

  function followupMarkup() {
    return '<div class="tutor-followups" id="tutorFollowups">' + MODES[state.mode].chips.map(function (chip) {
      return '<button class="tutor-followup" type="button" data-prompt="' + escapeHtml(T(chip[1])) + '">' + escapeHtml(T(chip[0])) + "</button>";
    }).join("") + "</div>";
  }

  async function requestLegacyTutor(message, history, signal) {
    var clientId = getClientId();
    var response = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "X-Client-Id": clientId
      },
      body: JSON.stringify({
        message: message,
        history: history,
        client_id: clientId,
        level: state.level,
        mode: state.mode,
        depth: state.depth,
        language: window.AponarI18n ? window.AponarI18n.getLanguage() : "bn"
      }),
      signal: signal
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(data.message || T("বিকল্প AI সেবা পাওয়া যাচ্ছে না।"));
    var answer = typeof data.response === "string" ? data.response.trim() : "";
    if (!answer) throw new Error(T("বিকল্প AI খালি উত্তর দিয়েছে।"));
    return {
      text: answer,
      sources: Array.isArray(data.sources) ? data.sources.slice(0, 3) : []
    };
  }

  async function sendMessage(rawMessage) {
    if (state.busy) {
      if (state.controller) state.controller.abort();
      return;
    }
    var message = String(rawMessage || "").trim();
    if (!message) {
      els.input.focus();
      return;
    }
    var history = state.messages.filter(function (item) {
      return !item.error && !item.pending;
    }).slice(-8).map(function (item) {
      return { role: item.role, text: item.text };
    });
    finishStream();
    state.messages.push({ role: "user", text: message, time: timeNow(), error: false });
    var legacySlot = { role: "bot", provider: "legacy", text: T("আগের AI উত্তর তৈরি করছে…"), time: timeNow(), pending: true, error: false };
    state.messages.push(legacySlot);
    state.messages = state.messages.slice(-30);
    saveState();
    renderConversation(true);
    els.input.value = "";
    resizeInput();
    setBusy(true);

    var controller = new AbortController();
    var timedOut = false;
    var timeout = window.setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, 110000);
    state.controller = controller;

    function updateSlot(slot, text, isError, pending) {
      if (!state.messages.includes(slot)) return;
      slot.text = String(text || "");
      slot.error = Boolean(isError);
      slot.pending = Boolean(pending);
      if (pending) {
        var index = state.messages.indexOf(slot);
        var bubble = els.messages.querySelector('[data-message-index="' + index + '"] .tutor-bubble');
        if (bubble) bubble.innerHTML = typingDotsMarkup();
      } else {
        saveState();
        renderConversation(true);
        if (!isError) startStream(state.messages.indexOf(slot));
      }
    }

    async function runOriginal() {
      if (getUsage().count >= DAILY_LIMIT) {
        updateSlot(legacySlot, T("আজকের আগের AI Tutor-এর ২০টি প্রশ্ন শেষ। আগামীকাল আবার চেষ্টা করুন।"), true, false);
        return;
      }
      try {
        var reply = await requestLegacyTutor(message, history, controller.signal);
        if (controller.signal.aborted) return;
        legacySlot.sources = reply.sources;
        updateSlot(legacySlot, reply.text, false, false);
        incrementUsage();
      } catch (error) {
        var reason = controller.signal.aborted ?
          (timedOut ? T("আগের AI Tutor-এর উত্তর পেতে বেশি সময় লেগেছে।") : T("উত্তর থামানো হয়েছে।")) :
          (error && error.message ? error.message : T("আগের AI Tutor এই মুহূর্তে উত্তর দিতে পারেনি।"));
        updateSlot(legacySlot, "⚠️ " + reason, true, false);
      }
    }

    try {
      await runOriginal();
      // A stopped response is not silently represented as complete.
      if (controller.signal.aborted) {
        if (legacySlot.pending) updateSlot(legacySlot, T("উত্তর থামানো হয়েছে।"), true, false);
      }
      saveState();
      renderConversation(true);
      els.messages.insertAdjacentHTML("beforeend", followupMarkup());
      scrollBottom();
    } finally {
      window.clearTimeout(timeout);
      state.controller = null;
      setBusy(false);
      els.input.focus();
    }
  }

  function resizeInput() {
    els.input.style.height = "auto";
    els.input.style.height = Math.min(els.input.scrollHeight, 126) + "px";
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(T("উত্তর কপি হয়েছে"));
    } catch (_error) {
      var temporary = document.createElement("textarea");
      temporary.value = text;
      temporary.setAttribute("readonly", "");
      temporary.style.position = "fixed";
      temporary.style.opacity = "0";
      document.body.appendChild(temporary);
      temporary.select();
      document.execCommand("copy");
      temporary.remove();
      showToast(T("উত্তর কপি হয়েছে"));
    }
  }

  function speakText(text) {
    if (!("speechSynthesis" in window)) {
      showToast(T("এই browser-এ শোনার সুবিধা নেই"), true);
      return;
    }
    window.speechSynthesis.cancel();
    var utterance = new SpeechSynthesisUtterance(text.replace(/[*#_|`]/g, " "));
    utterance.lang = /[ぁ-んァ-ン一-龯]/.test(text) ? "ja-JP" : "bn-BD";
    utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
  }

  function setupVoice() {
    var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      els.voice.disabled = true;
      els.voice.title = T("এই browser-এ voice input নেই");
      return;
    }
    var recognition = new Recognition();
    recognition.lang = "ja-JP";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = function () {
      els.voice.classList.add("recording");
      els.voice.innerHTML = '<i class="fa-solid fa-wave-square" aria-hidden="true"></i>';
      showToast(T("বলুন—আমি শুনছি"));
    };
    recognition.onend = function () {
      els.voice.classList.remove("recording");
      els.voice.innerHTML = '<i class="fa-solid fa-microphone" aria-hidden="true"></i>';
    };
    recognition.onerror = function () { showToast(T("কণ্ঠ ঠিকভাবে শোনা যায়নি"), true); };
    recognition.onresult = function (event) {
      els.input.value = event.results[0][0].transcript;
      resizeInput();
      els.input.focus();
    };
    els.voice.addEventListener("click", function () {
      if (els.voice.classList.contains("recording")) recognition.stop();
      else recognition.start();
    });
  }

  function setStatus(online) {
    els.statusDot.classList.toggle("offline", !online);
    els.statusText.textContent = online ? T("AI Tutor অনলাইন") : T("সংযোগ পাওয়া যাচ্ছে না");
  }

  async function checkStatus() {
    if (!navigator.onLine) {
      setStatus(false);
      return;
    }
    try {
      var response = await fetch(API_ENDPOINT, { method: "HEAD", cache: "no-store" });
      setStatus(response.ok);
    } catch (_error) {
      setStatus(false);
    }
  }

  function openSettings() {
    var levelInput = $('input[name="settingsLevel"][value="' + state.level + '"]');
    var depthInput = $('input[name="settingsDepth"][value="' + state.depth + '"]');
    if (levelInput) levelInput.checked = true;
    if (depthInput) depthInput.checked = true;
    if (typeof els.settingsDialog.showModal === "function") els.settingsDialog.showModal();
    else els.settingsDialog.setAttribute("open", "");
  }

  function closeSettings() {
    if (typeof els.settingsDialog.close === "function") els.settingsDialog.close();
    else els.settingsDialog.removeAttribute("open");
  }

  function clearConversation(notify) {
    finishStream();
    if (state.controller) state.controller.abort();
    state.messages = [];
    saveState();
    renderConversation(false);
    if (notify) showToast(T("চ্যাটের ইতিহাস মুছে দেওয়া হয়েছে"));
  }

  function bindEvents() {
    document.addEventListener("click", function (event) {
      var target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (streamState) {
        var activeBubble = streamBubbleEl();
        if (activeBubble && activeBubble.contains(target)) { finishStream(); return; }
      }
      var modeButton = target.closest("[data-mode]");
      if (modeButton) {
        selectMode(modeButton.dataset.mode);
        return;
      }
      var levelButton = target.closest("[data-level]");
      if (levelButton) {
        selectLevel(levelButton.dataset.level);
        return;
      }
      var promptButton = target.closest("[data-prompt]");
      if (promptButton) {
        sendMessage(promptButton.dataset.prompt);
        return;
      }
      var action = target.closest("[data-action]");
      if (action) {
        var article = action.closest("[data-message-index]");
        var message = article ? state.messages[Number(article.dataset.messageIndex)] : null;
        if (!message) return;
        if (action.dataset.action === "copy") copyText(message.text);
        if (action.dataset.action === "speak") speakText(message.text);
      }
    });

    els.form.addEventListener("submit", function (event) {
      event.preventDefault();
      sendMessage(els.input.value);
    });
    els.input.addEventListener("input", resizeInput);
    els.input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        els.form.requestSubmit();
      }
    });
    $("#newChatButton").addEventListener("click", async function () {
      if (!state.messages.length || await window.AponarI18nContent.confirm(T("বর্তমান চ্যাট বন্ধ করে নতুন চ্যাট শুরু করবেন?"))) clearConversation(false);
    });
    $("#settingsButton").addEventListener("click", openSettings);
    $("#saveSettingsButton").addEventListener("click", function () {
      var selectedLevel = $('input[name="settingsLevel"]:checked');
      var selectedDepth = $('input[name="settingsDepth"]:checked');
      if (selectedLevel) state.level = selectedLevel.value;
      if (selectedDepth) state.depth = selectedDepth.value;
      saveState();
      updateInterface();
      closeSettings();
      showToast(T("Tutor সেটিংস সংরক্ষণ হয়েছে"));
    });
    $("#clearHistoryButton").addEventListener("click", async function () {
      if (!state.messages.length || await window.AponarI18nContent.confirm(T("এই browser থেকে AI Tutor-এর সম্পূর্ণ চ্যাট মুছবেন?"))) {
        clearConversation(true);
        closeSettings();
      }
    });
    window.addEventListener("online", checkStatus);
    window.addEventListener("offline", function () { setStatus(false); });
  }

  function setupViewport() {
    if (!window.visualViewport) return;
    var updateViewport = function () {
      var viewportHeight = Math.round(window.visualViewport.height);
      document.documentElement.style.setProperty("--tutor-viewport-height", viewportHeight + "px");
      document.body.classList.toggle("tutor-keyboard-open", window.innerHeight - viewportHeight > 140);
    };
    window.visualViewport.addEventListener("resize", updateViewport);
    window.visualViewport.addEventListener("scroll", updateViewport);
    updateViewport();
  }

  function initialize() {
    els.messages = $("#tutorMessages");
    els.chat = $("#tutorChat");
    els.form = $("#tutorForm");
    els.input = $("#tutorInput");
    els.send = $("#sendButton");
    els.voice = $("#voiceButton");
    els.promptRail = $("#promptRail");
    els.activeLevel = $("#activeLevelLabel");
    els.activeMode = $("#activeModeLabel");
    els.activeModeIcon = $("#activeModeIcon");
    els.dailyUsage = $("#dailyUsage");
    els.depthLabel = $("#depthLabel");
    els.settingsDialog = $("#settingsDialog");
    els.toast = $("#tutorToast");
    els.statusDot = $("#tutorStatusDot");
    els.statusText = $("#tutorStatusText");

    loadState();
    applyUrlPreferences();
    renderConversation(false);
    updateInterface();
    bindEvents();
    setupVoice();
    checkStatus();
    resizeInput();
    setupViewport();
  }

  /* Run 31: on localized pages, wait for the tutor sidecar before the
     first render so the welcome screen never flashes Bengali; a 1.5 s
     safety timeout (and a guarded repaint if the sidecar lands after
     it) keeps the tutor usable on slow or failed loads. On bn pages
     AponarTutorReady is already resolved and nothing changes. */
  var tutorBooted = false;
  function bootTutor() {
    if (tutorBooted) return;
    tutorBooted = true;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
    else initialize();
  }
  if (window.AponarTutorReady) {
    window.AponarTutorReady.then(function (installed) {
      if (!tutorBooted) bootTutor();
      else if (installed && !state.busy) {
        try { updateInterface(); renderConversation(false); } catch (_error) { /* repaint is best-effort */ }
      }
    });
    window.setTimeout(bootTutor, 1500);
  } else bootTutor();
})();
