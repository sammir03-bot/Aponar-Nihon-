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
  function showSample() {
    const [form, meaning, sentence, translation, url] = samples[index];
    $('pg').textContent = number(index + 1) + '/' + number(samples.length);
    $('example').innerHTML = '<a lang="ja">' + form + ' ↗</a><div lang="ja">' + sentence + '</div><p hidden>' + meaning + '<br>' + translation + '</p>';
    const lesson = new URL(document.querySelector('[data-track="quartet-grammar"]').href);
    lesson.hash = url;
    $('example').querySelector('a').href = lesson.href;
    reveal.textContent = 'অর্থ দেখুন';
  }
  reveal.onclick = () => {
    const answer = $('example').querySelector('p');
    answer.hidden = !answer.hidden;
    reveal.textContent = answer.hidden ? 'অর্থ দেখুন' : 'অর্থ লুকান';
  };
  $('flash').querySelector('.icon').onclick = () => { index = (index + 1) % samples.length; showSample(); };
  showSample();
})();
