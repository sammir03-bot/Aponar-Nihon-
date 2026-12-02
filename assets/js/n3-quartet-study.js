(() => {
  'use strict';
  function dynT(k,v){if(window.AponarDyn)return window.AponarDyn(k,v);var s=dynT._b[k]||k;if(v)for(var x in v)s=s.split("{"+x+"}").join(v[x]);return s;}dynT._b={"qs.noSpeech": "এই ব্রাউজারে কণ্ঠ চালু নেই। transcript খুলে পড়তে পারেন।", "qs.noJapaneseVoice": "এই ব্রাউজারে জাপানি কণ্ঠ পাওয়া যায়নি। transcript খুলে অনুশীলন করুন।", "qs.listenDone": "শোনা শেষ। প্রশ্নের উত্তর দিয়ে transcript মিলিয়ে নিন।", "qs.speechFail": "কণ্ঠ চালানো যায়নি। transcript খুলে পড়তে পারেন।", "qs.playing": "জাপানি স্ক্রিপ্ট চলছে…", "qs.stopped": "শোনা থামানো হয়েছে।"};function dynLang(){return window.AponarDynLang?window.AponarDynLang():'bn';}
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
