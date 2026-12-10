import joinCopy from './sensei-locales/join.js';
import { api, readToken } from './sensei-play-shared.js';

const root = document.getElementById('senseiPlay');
const form = root.querySelector('form');
const code = document.getElementById('joinPin');
const nickname = document.getElementById('joinName');
const details = document.getElementById('joinDetails');
const selector = document.getElementById('joinLanguage');
const status = document.getElementById('joinStatus');
const submit = document.getElementById('joinSubmit');
const url = new URL(location.href);
const routePin = url.pathname.match(/^\/sensei\/(?:live|play)\/(\d{6})\/?$/)?.[1] || url.searchParams.get('pin');
let language = 'bn';

try {
  const preferred = localStorage.getItem('senseiGuestLanguage') || localStorage.getItem('aponarNihonLanguage');
  if (Object.hasOwn(joinCopy, preferred)) language = preferred;
} catch { /* The form can run with storage disabled. */ }

const rtl = value => value === 'ar' || value === 'ur';

for (const locale of Object.keys(joinCopy)) {
  const option = document.createElement('option');
  option.value = locale;
  option.textContent = new Intl.DisplayNames([locale], { type: 'language' }).of(locale);
  selector.append(option);
}
selector.value = language;

function label() {
  const copy = joinCopy[language];
  document.documentElement.lang = language;
  document.documentElement.dir = rtl(language) ? 'rtl' : 'ltr';
  document.getElementById('joinPinLabel').textContent = copy['play.pin'];
  document.getElementById('joinNameLabel').textContent = copy['play.nickname'];
  document.getElementById('joinLanguageLabel').textContent = copy['sensei.language'];
  submit.textContent = copy['play.join'];
}
selector.addEventListener('change', () => {
  language = selector.value;
  try { localStorage.setItem('senseiGuestLanguage', language); } catch { /* Keep the current selection. */ }
  label();
  status.textContent = '';
});
label();

function showDetails() {
  details.hidden = false;
  nickname.required = true;
}

function report(error) {
  const copy = joinCopy[language];
  status.textContent = copy['play.' + error.message] || copy['sensei.error'];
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
    link.href = '/assets/css/sensei-quiz.css?v=5';
    link.onload = resolve;
    link.onerror = () => { link.remove(); reject(new Error('style_unavailable')); };
    document.head.append(link);
  });
  const [{ mountGame }, copy] = await Promise.all([import('./sensei-game.js'), response, css]);
  const mode = state.mode === 'live' ? 'live' : 'play';
  history.replaceState(null, '', '/sensei/' + mode + '/' + pin);
  document.body.classList.remove('sensei-join');
  mountGame(root, { pin, token, state, i18n: { t: key => copy[key], getLanguage: () => language } });
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (details.hidden) {
    showDetails();
    nickname.focus();
    return;
  }
  const pin = code.value;
  const token = admitted?.pin === pin ? admitted.token : readToken('sensei-player:' + pin);
  submit.disabled = true;
  status.textContent = '';
  try {
    const state = admitted?.pin === pin ? admitted.state : await api({ action: 'join', pin, token, nickname: nickname.value });
    await openGame(pin, token, state);
  } catch (error) {
    report(error);
  } finally {
    submit.disabled = false;
  }
});

if (/^\d{6}$/.test(routePin ?? '')) {
  code.value = routePin;
  showDetails();
  let previous;
  try { previous = localStorage.getItem('sensei-player:' + routePin); } catch { /* Rejoin manually. */ }
  if (previous) {
    submit.disabled = true;
    api({ action: 'state', pin: routePin, token: previous }).then(state => {
      if (state.joined) return openGame(routePin, previous, state);
    }).catch(report).finally(() => { submit.disabled = false; });
  }
}
