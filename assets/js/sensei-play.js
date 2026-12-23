import { el, group, button, field, panel, api } from './sensei-play-shared.js';

const i18n = window.AponarI18n;
const t = key => i18n.t('play.' + key);
const sensei = key => i18n.t('sensei.' + key);

function shareDetails(pin, large = false) {
  const url = new URL('/sensei/' + (large ? 'live/' : 'play/') + pin, location.origin);
  const qr = el('canvas', '', { role: 'img', 'aria-label': t('qr') });
  window.QrCreator.render({ text: url.href, size: 300, radius: 0, fill: '#080f22', background: '#fff', ecLevel: 'M' }, qr);
  const link = el('a', url.href, { href: url.href, class: 'play-link' });
  const status = el('p', '', { role: 'status' });
  const copy = button(t('copyLink'), async () => {
    try {
      await navigator.clipboard.writeText(url.href);
      status.textContent = t('copied');
    } catch {
      status.textContent = sensei('error');
    }
  });
  return group('play-share' + (large ? ' play-share-large' : ''), qr,
    group('play-invite', group('play-pin', el('span', t('pin')), el('strong', pin)), link, copy, status));
}

function share(root, row, back) {
  const on = el('input', '', { type: 'checkbox' });
  const teamMode = el('input', '', { type: 'checkbox' });
  const teamCount = el('select');
  for (const count of [2, 3, 4]) teamCount.add(new Option(String(count), String(count)));
  teamCount.disabled = true;
  teamMode.addEventListener('change', () => { teamCount.disabled = !teamMode.checked; });
  const autoAdvance = el('input', '', { type: 'checkbox' });
  const speedBonus = el('input', '', { type: 'checkbox', checked: '' }); // R19 speed points default ON
  const hideAnswer = el('input', '', { type: 'checkbox' });
  const projector = el('input', '', { type: 'checkbox' });
  const randomize = el('input', '', { type: 'checkbox' }); // opt-in, default OFF
  const deadline = el('input', '', { type: 'datetime-local' });
  const status = el('p', '', { role: 'status' });
  const token = crypto.randomUUID();
  const self = button(t('self'), () => start('self'), true);
  const live = button(t('live'), () => start('live'));
  const cancel = button(t('back'), back);
  async function start(mode) {
    const date = deadline.value ? new Date(deadline.value) : null;
    if (mode === 'self' && date && date.getTime() <= Date.now()) {
      status.textContent = t('deadlineError');
      return;
    }
    self.disabled = live.disabled = cancel.disabled = true;
    status.textContent = sensei('loading');
    try {
      const { data } = await window.AN.sb.auth.getSession();
      if (!data.session) throw new Error('unavailable');
      const { pin } = await api({
        action: 'create', token, quiz: row.id, mode, timed: mode === 'live' || on.checked,
        deadline: mode === 'self' && date ? date.toISOString() : null,
        teams: mode === 'live' && teamMode.checked ? Number(teamCount.value) : 0,
        auto: mode === 'live' && autoAdvance.checked,
        speed: mode === 'live' && speedBonus.checked,
        hideAnswer: mode === 'live' && hideAnswer.checked,
        projector: mode === 'live' && projector.checked,
        randomize: mode === 'live' && randomize.checked
      }, 'Bearer ' + data.session.access_token);
      if (mode === 'live') {
        saveHost(row.id, pin, token, row.title);
        const { mountGame } = await import('./sensei-game.js?v=12');
        mountGame(root, { pin, token, host: true, back, i18n, shareDetails,
          onState: next => {
            if (next.phase === 'finished') clearHost(row.id);
            else saveHost(row.id, pin, token, next.title);
          } });
      } else {
        root.replaceChildren(panel(t('share'), el('h3', row.title), shareDetails(pin), cancel));
        cancel.disabled = false;
      }
    } catch {
      status.textContent = sensei('error');
      self.disabled = live.disabled = cancel.disabled = false;
    }
  }
  // PR3 launch slimming: Start-live primary with speed+auto visible;
  // teams/hide/projector under Advanced; self-paced secondary below.
  const advanced = el('details', '', { class: 'session-advanced' });
  advanced.append(el('summary', t('advanced')),
    field(t('teamMode'), teamMode), field(t('teamCount'), teamCount),
    field(t('hideAnswer'), hideAnswer), field(t('projectorMode'), projector),
    field(t('randomizeAnswers'), randomize));
  // Accuracy mode naming: speed bonus off = accuracy mode, said out loud.
  const accuracy = el('p', '', { class: 'poll-hint', 'aria-live': 'polite' });
  const showAccuracy = () => { accuracy.textContent = speedBonus.checked ? '' : t('accuracyMode'); };
  speedBonus.addEventListener('change', showAccuracy);
  showAccuracy();
  const liveCard = group('quiz-entry session-mode session-live', el('h3', t('live')),
    field(t('speedBonus'), speedBonus), accuracy, field(t('autoAdvance'), autoAdvance),
    advanced, live);
  live.classList.add('primary');
  const selfCard = group('quiz-entry session-mode session-self session-self-link',
    el('h3', t('self')), field(t('deadline'), deadline), field(t('timer'), on), self);
  const setup = panel(i18n.t('quiz.launch'),
    group('quiz-toolbar', el('h3', row.title), cancel), group('session-choices', liveCard, selfCard), status);
  setup.classList.add('session-setup');
  root.replaceChildren(setup);
}


// PR1 R24 teacher refresh recovery: the host token+PIN live in this
// device's localStorage only (never in a URL, never sent to students).
// Cleared when the game finishes; rematch re-saves via onState.
const hostKey = quizId => 'senseiHost:' + quizId;
function saveHost(quizId, pin, token, title) {
  try {
    localStorage.setItem(hostKey(quizId),
      JSON.stringify({ pin, token, title, at: Date.now() }));
  } catch { /* private mode: refresh recovery simply unavailable */ }
}
function clearHost(quizId) {
  try { localStorage.removeItem(hostKey(quizId)); } catch { /* ignore */ }
}
function storedHosts() {
  const found = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith('senseiHost:')) continue;
      const value = JSON.parse(localStorage.getItem(key));
      if (value?.pin && value?.token) {
        found.push({ quizId: key.slice('senseiHost:'.length), ...value });
      }
    }
  } catch { /* ignore */ }
  return found.sort((a, b) => (b.at || 0) - (a.at || 0));
}

// On Sensei Hub load, offer to resume an unfinished live game this device
// was hosting (e.g. after a refresh mid-question).
async function offerResume() {
  const content = document.getElementById('senseiContent');
  if (!content) return;
  for (const saved of storedHosts()) {
    let state;
    try {
      state = await api({ action: 'state', pin: saved.pin, token: saved.token });
    } catch {
      clearHost(saved.quizId); // room gone
      continue;
    }
    if (state.mode !== 'live' || state.phase === 'finished') {
      clearHost(saved.quizId);
      continue;
    }
    const banner = group('quiz-card play-resume-banner',
      el('strong', state.title || saved.title || ''),
      el('span', t('pin') + ' ' + saved.pin));
    const resume = button(t('resumeGame'), async () => {
      banner.remove();
      content.hidden = false;
      const { mountGame } = await import('./sensei-game.js?v=12');
      mountGame(content, {
        pin: saved.pin, token: saved.token, host: true, i18n, shareDetails,
        back: () => location.reload(),
        onState: next => {
          if (next.phase === 'finished') clearHost(saved.quizId);
          else saveHost(saved.quizId, saved.pin, saved.token, next.title);
        }
      });
    }, true);
    const dismiss = button(t('back'), () => { clearHost(saved.quizId); banner.remove(); });
    banner.append(group('quiz-actions', resume, dismiss));
    content.before(banner);
    return; // one banner, most recent game
  }
}
offerResume().catch(() => {});

window.ANSenseiPlay = {
  share,
  async assign(root, row, back) {
    root.replaceChildren(panel(t('assignments'), el('p', sensei('loading'))));
    try {
      const { assignments } = await import('./sensei-assign.js');
      await assignments(root, row, back, i18n, shareDetails);
    } catch {
      root.replaceChildren(panel(t('assignments'), el('p', sensei('error')), button(t('back'), back)));
    }
  },
  async results(root, row, back) {
    root.replaceChildren(panel(sensei('results'), el('p', sensei('loading'))));
    try {
      const { results } = await import('./sensei-results.js?v=3');
      await results(root, row, back, i18n);
    } catch {
      root.replaceChildren(panel(sensei('results'), el('p', sensei('error')), button(t('back'), back)));
    }
  }
};
