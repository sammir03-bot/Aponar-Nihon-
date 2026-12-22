(() => {
  'use strict';
  function dynT(k,v){if(window.AponarDyn)return window.AponarDyn(k,v);var s=dynT._b[k]||k;if(v)for(var x in v)s=s.split("{"+x+"}").join(v[x]);return s;}dynT._b={"qs.noSpeech": "এই ব্রাউজারে কণ্ঠ চালু নেই। transcript খুলে পড়তে পারেন।", "qs.noJapaneseVoice": "এই ব্রাউজারে জাপানি কণ্ঠ পাওয়া যায়নি। transcript খুলে অনুশীলন করুন।", "qs.listenDone": "শোনা শেষ। প্রশ্নের উত্তর দিয়ে transcript মিলিয়ে নিন।", "qs.speechFail": "কণ্ঠ চালানো যায়নি। transcript খুলে পড়তে পারেন।", "qs.playing": "জাপানি স্ক্রিপ্ট চলছে…", "qs.stopped": "শোনা থামানো হয়েছে।", "qs.pagePick": "পৃষ্ঠা বেছে নিন…"};function dynLang(){return window.AponarDynLang?window.AponarDynLang():'bn';}
  const chapters = [...document.querySelectorAll('[data-study-chapter]')];
  const select = document.getElementById('study-chapter-select');
  const toolbar = document.getElementById('study-toolbar');
  const status = document.getElementById('study-status');
  if (!chapters.length || !select || !toolbar || !status) return;
  const storageKey = document.body.dataset.quartetVolume === '2' ? 'quartet2StudyLastV1' : 'quartetStudyLastV1';
  const resolve = hash => {
    const match = /^#guide-([0-7])(?:-part-\d+(?:-sentence-\d+)?)?$/.exec(hash);
    const target = match && document.getElementById(hash.slice(1));
    return target ? { target, chapter: chapters[Number(match[1])] } : null;
  };
  let saved = '';
  try { saved = localStorage.getItem(storageKey) || ''; } catch (_) { /* Reading works without storage. */ }
  let current = null;
  const show = (hash, scroll = false) => {
    const destination = resolve(hash) || resolve('#guide-0');
    chapters.forEach(chapter => { chapter.hidden = chapter !== destination.chapter; });
    select.value = destination.chapter.dataset.studyChapter;
    status.textContent = select.selectedOptions[0].textContent;
    current = destination;
    try { localStorage.setItem(storageKey, '#' + destination.target.id); } catch (_) { /* Optional preference. */ }
    if (scroll) {
      destination.target.scrollIntoView({ block: 'start' });
      const heading = destination.target.matches('h3') ? destination.target : destination.chapter.querySelector('h2');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    }
  };
  const initial = resolve(location.hash) ? location.hash : (!location.hash && resolve(saved) ? saved : '#guide-0');
  show(initial, Boolean(resolve(location.hash)));
  toolbar.hidden = false;
  // --- Page select (Lesson 2 fix) -------------------------------------------
  // A second dropdown next to the chapter select: it lists the book pages of
  // the currently shown chapter, taken from the page markers printed in the
  // chapter's own headings (e.g. "読む前に (p.032)", "やってみよう (p.058)",
  // "聴解1 (p.064)"), and scrolls to the heading where that page starts.
  // Mirrors the chapter-select machinery above: options are rebuilt whenever
  // the shown chapter changes (chapter select change / hashchange -> show()).
  // Requires one extra dynT key: add  "qs.pagePick": "পৃষ্ঠা বেছে নিন…"
  // to the dynT._b fallback bundle on the dynT line at the top of this file
  // (the runtime AponarDyn layer resolves the other languages from the pack
  // values in page_select_labels.json).
  const pageSelect = document.getElementById('study-page-select');
  const pageSelectLabel = document.querySelector('label[for="study-page-select"]');
  let pageTargets = [];
  const pageMarkerPattern = /p{1,2}\.(\d{3})(?:\s*[–-]\s*(\d{3}))?/g;
  const headingText = heading => {
    const clone = heading.cloneNode(true);
    clone.querySelectorAll('rt, rp').forEach(node => node.remove());
    return clone.textContent.replace(/\s+/g, ' ').trim();
  };
  // Clean label: drop every parenthetical that carries a page marker or a
  // source note ("(textbook pp.034–035)", "(বই pp.050–051, হুবহু)"), plus any
  // leftover fragment, so no option ends in "(textbook" or "(বই".
  const cleanTitle = text => text
    .replace(/[（(][^)）]*p{1,2}\.\d{3}[^)）]*[)）]/g, ' ')
    .replace(/[（(][^)）]*(?:textbook|বই|vertical|হুবহু|スクリプト)[^)）]*[)）]/gi, ' ')
    .replace(/\s*p{1,2}\.\d{3}(?:\s*[–-]\s*\d{3})?/g, ' ')
    .replace(/[（(][^)）]*$/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s·,;:：-]+$/g, '')
    .trim();
  const buildPageSelect = chapter => {
    if (!pageSelect) return;
    pageTargets = [];
    pageSelect.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = dynT('qs.pagePick');
    pageSelect.append(placeholder);
    if (chapter) {
      // Collect every heading that names a book page, with its page range.
      const entries = [];
      chapter.querySelectorAll('h3, h4, h5').forEach((heading, order) => {
        const text = headingText(heading);
        const ranges = [...text.matchAll(pageMarkerPattern)]
          .map(m => [Number(m[1]), Number(m[2] || m[1])]);
        if (!ranges.length) return;
        // Script appendix pages (p.24x) named inside a main heading do not
        // move the heading's own start page.
        const main = ranges.filter(([a]) => a < 240);
        const use = main.length ? main : ranges;
        entries.push({
          heading, order,
          start: Math.min(...use.map(r => r[0])),
          end: Math.max(...use.map(r => r[1])),
          title: cleanTitle(text),
        });
      });
      // Book order, not DOM order: 読む前に (p.032) comes before the passage
      // heading (pp.034–035) even though the passage is printed first.
      entries.sort((a, b) => a.start - b.start || a.order - b.order);
      // One option for EVERY book page in the chapter (owner request), not
      // only pages where a heading starts. Pages with no heading of their
      // own point at the section whose range covers them, else the nearest
      // section before them. The appendix script pages form their own
      // cluster so the gap after the chapter is never filled with pages
      // that do not exist.
      const pages = [];
      let clusterStart = null, clusterEnd = null;
      const flush = () => {
        if (clusterStart === null) return;
        for (let p = clusterStart; p <= clusterEnd; p++) pages.push(p);
        clusterStart = clusterEnd = null;
      };
      for (const e of entries) {
        if (clusterStart === null) { clusterStart = e.start; clusterEnd = e.end; }
        else if (e.start - clusterEnd > 12) { flush(); clusterStart = e.start; clusterEnd = e.end; }
        else clusterEnd = Math.max(clusterEnd, e.end);
      }
      flush();
      const targetFor = page =>
        entries.find(e => page >= e.start && page <= e.end) ||
        [...entries].reverse().find(e => e.start <= page) ||
        entries[0];
      for (const page of pages) {
        const entry = targetFor(page);
        if (!entry) continue;
        const option = document.createElement('option');
        option.value = String(pageTargets.length);
        option.textContent = 'p.' + String(page).padStart(3, '0') +
          (entry.title ? ' · ' + entry.title : '');
        pageSelect.append(option);
        pageTargets.push(entry.heading);
      }
    }
    const hasPages = pageTargets.length > 0;
    pageSelect.hidden = !hasPages;
    if (pageSelectLabel) pageSelectLabel.hidden = !hasPages;
    pageSelect.value = '';
  };
  if (pageSelect) {
    buildPageSelect(current && current.chapter);
    select.addEventListener('change', () => { buildPageSelect(chapters[Number(select.value)]); });
    window.addEventListener('hashchange', () => { if (current) buildPageSelect(current.chapter); });
    pageSelect.addEventListener('change', () => {
      const target = pageTargets[Number(pageSelect.value)];
      if (!target) return;
      target.scrollIntoView({ block: 'start' });
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      pageSelect.value = '';
    });
  }
  select.addEventListener('change', () => { location.hash = '#guide-' + select.value; });
  window.addEventListener('hashchange', () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    resetSpeech();
    if (location.hash === '#study-content') {
      document.getElementById('study-content').scrollIntoView();
      current.chapter.querySelector('h2')?.focus({ preventScroll: true });
      return;
    }
    show(location.hash, true);
  });

  let speakingButton = null;
  const resetSpeech = () => {
    if (speakingButton) speakingButton.setAttribute('aria-pressed', 'false');
    speakingButton = null;
  };
  document.querySelectorAll('[data-listen-text]').forEach(button => {
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      const message = button.closest('.study-chapter').querySelector('.listen-status');
      if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
        message.textContent = dynT('qs.noSpeech');
        return;
      }
      window.speechSynthesis.cancel();
      resetSpeech();
      const voice = window.speechSynthesis.getVoices().find(item => item.lang.toLowerCase().startsWith('ja'));
      if (!voice) {
        message.textContent = dynT('qs.noJapaneseVoice');
        return;
      }
      const utterance = new SpeechSynthesisUtterance(button.dataset.listenText);
      utterance.lang = 'ja-JP';
      utterance.voice = voice;
      utterance.rate = 0.85;
      speakingButton = button;
      button.setAttribute('aria-pressed', 'true');
      utterance.onend = () => { message.textContent = dynT('qs.listenDone'); resetSpeech(); };
      utterance.onerror = () => { message.textContent = dynT('qs.speechFail'); resetSpeech(); };
      message.textContent = dynT('qs.playing');
      window.speechSynthesis.speak(utterance);
    });
  });
  document.querySelectorAll('[data-listen-stop]').forEach(button => {
    button.addEventListener('click', () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      resetSpeech();
      button.closest('.study-chapter').querySelector('.listen-status').textContent = dynT('qs.stopped');
    });
  });
  window.addEventListener('pagehide', () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  });
})();
