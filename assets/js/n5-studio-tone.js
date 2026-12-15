(() => {
  'use strict';
  const body = document.body;
  const button = document.querySelector('[data-n5-tone]');
  if (!button || body.dataset.page !== 'n5') return;
  const key = 'an-landscape-tone';
  const meta = document.querySelector('meta[name="theme-color"]');
  const apply = tone => {
    const night = tone === 'night';
    body.dataset.tone = night ? 'night' : 'day';
    if (meta) meta.content = night ? '#080e1c' : '#f4f2ed';
    button.setAttribute('aria-pressed', String(night));
    // Stable accessible name; aria-pressed communicates state.
    button.querySelector('i').className = 'fa-solid ' + (night ? 'fa-sun' : 'fa-moon');
  };
  apply(body.dataset.tone);
  button.hidden = false;
  button.addEventListener('click', () => {
    const next = body.dataset.tone === 'night' ? 'day' : 'night';
    apply(next);
    try { localStorage.setItem(key, next); } catch (_) { /* optional preference */ }
  });
})();
