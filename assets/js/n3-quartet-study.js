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
    // The first-paint selector must not keep hiding chapters after navigation.
    document.documentElement.removeAttribute("data-an-chapter");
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
  const pageMarkerPattern = /p{1,2}\.(\d{3})(?:\s*[–-]\s*\d{3})?/;
  const pageMarkerStrip = /\s*[（(]?\s*p{1,2}\.\d{3}(?:\s*[–-]\s*\d{3})?\s*[)）]?/g;
  const headingText = heading => {
    const clone = heading.cloneNode(true);
    clone.querySelectorAll('rt, rp').forEach(node => node.remove());
    return clone.textContent.replace(/\s+/g, ' ').trim();
  };
  const buildPageSelect = chapter => {
    if (!pageSelect) return;
    pageTargets = [];
    pageSelect.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = dynT('qs.pagePick');
    pageSelect.append(placeholder);
    if (chapter) {
      chapter.querySelectorAll('h3, h4, h5').forEach(heading => {
        const text = headingText(heading);
        const match = pageMarkerPattern.exec(text);
        if (!match) return;
        const title = text.replace(pageMarkerStrip, '').replace(/\s+/g, ' ').trim();
        const option = document.createElement('option');
        option.value = String(pageTargets.length);
        option.textContent = 'p.' + match[1] + ' · ' + title;
        pageSelect.append(option);
        pageTargets.push(heading);
      });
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
