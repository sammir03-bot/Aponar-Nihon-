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
        projector: mode === 'live' && projector.checked
      }, 'Bearer ' + data.session.access_token);
      if (mode === 'live') {
        const { mountGame } = await import('./sensei-game.js?v=10');
        mountGame(root, { pin, token, host: true, back, i18n, shareDetails });
      } else {
        root.replaceChildren(panel(t('share'), el('h3', row.title), shareDetails(pin), cancel));
        cancel.disabled = false;
      }
    } catch {
      status.textContent = sensei('error');
      self.disabled = live.disabled = cancel.disabled = false;
    }
  }
  const selfCard = group('quiz-entry session-mode session-self', el('span', '', { class: 'session-mark', 'aria-hidden': 'true' }),
    field(t('deadline'), deadline), field(t('timer'), on), self);
  const liveCard = group('quiz-entry session-mode session-live', el('span', '', { class: 'session-mark', 'aria-hidden': 'true' }),
    field(t('teamMode'), teamMode), field(t('teamCount'), teamCount),
    field(t('autoAdvance'), autoAdvance), field(t('speedBonus'), speedBonus),
    field(t('hideAnswer'), hideAnswer), field(t('projectorMode'), projector), live);
  live.classList.add('primary');
  const setup = panel(t('share'), el('h3', row.title), group('session-choices', liveCard, selfCard), status, cancel);
  setup.classList.add('session-setup');
  root.replaceChildren(setup);
}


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
      const { results } = await import('./sensei-results.js');
      await results(root, row, back, i18n);
    } catch {
      root.replaceChildren(panel(sensei('results'), el('p', sensei('error')), button(t('back'), back)));
    }
  }
};
