import { api, readToken } from './sensei-play-shared.js';

// Values-only locale arrays, one small file per language fetched on demand
// (see tools/build_sensei_locales.mjs joinKeys for the order).
const keys = 'pin join nickname language error missing closed removed rate attempts assignment dueBy maxAttempts nameTaken spin'.split(' ');
const languages = 'bn ja en vi ne hi ur my zh si fil id ar ml'.split(' ');
const $ = id => document.getElementById(id);
const root = $('senseiPlay');
const form = root.querySelector('form');
const code = $('joinPin');
const nickname = $('joinName');
const details = $('joinDetails');
const selector = $('joinLanguage');
const status = $('joinStatus');
const submit = $('joinSubmit');
const spin = $('joinSpin');
const info = $('joinInfo');
const url = new URL(location.href);
const routePin = url.pathname.match(/^\/sensei\/(?:live|play)\/(\d{6})\/?$/)?.[1] || url.searchParams.get('pin');
let language = 'bn';
let assignment;
let strings = {};

try {
  const preferred = localStorage.getItem('senseiGuestLanguage') || localStorage.getItem('aponarNihonLanguage');
  if (languages.includes(preferred)) language = preferred;
} catch { /* The form can run with storage disabled. */ }

async function loadStrings() {
  const wanted = language;
  try {
    const values = await (await fetch('/assets/js/sensei-locales/join-' + wanted + '.json')).json();
    if (wanted !== language) return;
    strings = Object.fromEntries(keys.map((key, i) => [key, values[i]]));
    label();
  } catch { /* Static Bengali labels stay if the locale file fails. */ }
}

for (const locale of languages) {
  const option = document.createElement('option');
  option.value = locale;
  option.textContent = new Intl.DisplayNames([locale], { type: 'language' }).of(locale);
  selector.append(option);
}
selector.value = language;

function label() {
  const text = strings;
  if (!text.pin) return;
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' || language === 'ur' ? 'rtl' : 'ltr';
  $('joinPinLabel').textContent = text.pin;
  $('joinNameLabel').textContent = text.nickname;
  $('joinLanguageLabel').textContent = text.language;
  submit.textContent = text.join;
  if (spin && text.spin) spin.textContent = text.spin;
  info.textContent = assignment ? [
    text.assignment + ': ' + assignment.title,
    assignment.deadline ? text.dueBy + ': ' +
      new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' })
        .format(new Date(assignment.deadline)) : '',
    assignment.maxAttempts ? text.maxAttempts.split(' (')[0] + ': ' +
      new Intl.NumberFormat(language).format(assignment.maxAttempts) : ''
  ].filter(Boolean).join(' · ') : '';
}
selector.addEventListener('change', () => {
  language = selector.value;
  try { localStorage.setItem('senseiGuestLanguage', language); } catch { /* Keep the current selection. */ }
  loadStrings();
  status.textContent = '';
});
loadStrings();

function showDetails() {
  details.hidden = false;
  nickname.required = true;
}

function report(error) {
  status.textContent = strings[error.message] || strings.error ||
    'কাজটি সম্পন্ন হয়নি। আবার চেষ্টা করুন।';
}

// Signed-in students are identified by their Supabase access token so the
// server can enforce assignment attempt limits per account.
function session() {
  try {
    const session = JSON.parse(localStorage.getItem('sb-xgudgxnkolpqfovfmijl-auth-token'));
    return session?.access_token ? session : null;
  } catch { return undefined; }
}

function playerKey(pin) {
  const account = session();
  return 'sensei-player:' + pin + (account ? ':' + (account.user?.id || 'signed-in') : '');
}

let admitted;
async function openGame(pin, token, state) {
  admitted = { pin, token, state };
  const response = fetch('/assets/js/sensei-locales/' + language + '.json').then(result => {
    if (!result.ok) throw new Error('locale_unavailable');
    return result.json();
  });
  const css = new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/assets/css/sensei-quiz.css?v=16';
    link.onload = resolve;
    link.onerror = () => { link.remove(); reject(new Error('style_unavailable')); };
    document.head.append(link);
  });
  const [{ mountGame }, text] = await Promise.all([import('./sensei-game.js?v=12'), response, css]);
  const mode = state.mode === 'live' ? 'live' : 'play';
  history.replaceState(null, '', '/sensei/' + mode + '/' + pin);
  document.body.classList.remove('sensei-join');
  mountGame(root, { pin, token, state, retake() {
    try { localStorage.removeItem(playerKey(pin)); } catch { /* Storage may be disabled. */ }
    location.reload();
  }, i18n: { t: key => text[key], getLanguage: () => language } });
}


// Nickname generator (Spin): invented friendly two-word names, language-
// neutral; fills the field only, typing over it still works.
const spinWords = [
  'Happy Sunny Brave Calm Clever Cozy Gentle Golden Jolly Kind Lucky Merry Quick Shiny Smart Swift'.split(' '),
  'Bamboo Comet Dolphin Falcon Garden Harbor Island Kite Lantern Lotus Mango Meadow Ocean Panda Rainbow Sakura'.split(' ')
];
spin?.addEventListener('click', () => {
  let name = nickname.value;
  for (let tries = 0; tries < 12 && name === nickname.value; tries++) {
    name = spinWords.map(words => words[Math.floor(Math.random() * words.length)]).join(' ');
  }
  nickname.value = name;
  nickname.dispatchEvent(new Event('input', { bubbles: true }));
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (details.hidden) {
    showDetails();
    nickname.focus();
    if (/^\d{6}$/.test(code.value)) peek(code.value);
    return;
  }
  const pin = code.value;
  const token = admitted?.pin === pin ? admitted.token : readToken(playerKey(pin));
  submit.disabled = true;
  status.textContent = '';
  try {
    const account = assignment && session();
    const state = admitted?.pin === pin ? admitted.state
      : await api({ action: 'join', pin, token, nickname: nickname.value }, account ? 'Bearer ' + account.access_token : undefined);
    await openGame(pin, token, state);
  } catch (error) {
    report(error);
  } finally {
    submit.disabled = false;
  }
});

// Show assignment title/deadline before joining; rejoin automatically when
// this device already has a player token for the PIN.
function peek(pin) {
  let previous;
  try { previous = localStorage.getItem(playerKey(pin)); } catch { /* Rejoin manually. */ }
  submit.disabled = true;
  assignment = null;
  api({ action: 'state', pin, token: previous || crypto.randomUUID() }).then(state => {
    if (pin !== code.value) return;
    if (state.joined && previous) return openGame(pin, previous, state);
    assignment = state.assignment;
    label();
  }).catch(error => { if (previous) report(error); })
    .finally(() => { submit.disabled = false; });
}

code.addEventListener('input', () => {
  assignment = null;
  label();
  if (!details.hidden && /^\d{6}$/.test(code.value)) peek(code.value);
});

if (/^\d{6}$/.test(routePin ?? '')) {
  code.value = routePin;
  showDetails();
  peek(routePin);
}
