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
    group('play-pin', el('span', t('pin')), el('strong', pin)), link, copy, status);
}

function share(root, row, back) {
  const on = el('input', '', { type: 'checkbox' });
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
        deadline: mode === 'self' && date ? date.toISOString() : null
      }, 'Bearer ' + data.session.access_token);
      if (mode === 'live') {
        const { mountGame } = await import('./sensei-game.js');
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
  root.replaceChildren(panel(t('share'), el('h3', row.title),
    group('quiz-entry', field(t('deadline'), deadline), field(t('timer'), on), self),
    group('quiz-entry', live), status, cancel));
}


window.ANSenseiPlay = {
  share,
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
