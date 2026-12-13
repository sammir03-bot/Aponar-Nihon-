import { el, group, button, prompt, panel, api, displayOption, tileShapes } from './sensei-play-shared.js';
import { revealCard } from './sensei-review.js';

// Host-only big-screen view for a live session. Opened with the host token
// (handed over by the host window), it polls the same
// room state and renders large type: question + tiles, live answer count,
// reveal distribution and leaderboard. Student phones never load this file.
export function mountProjector(root, { pin, token, i18n }) {
  const t = key => i18n.t('play.' + key);
  const quiz = key => i18n.t('quiz.' + key);
  const sensei = key => i18n.t('sensei.' + key);
  const number = value => new Intl.NumberFormat(i18n.getLanguage()).format(value);
  let state;
  let signature = '';
  let stopped = false;
  let timeout;

  async function send(action, values = {}) {
    if (stopped) return;
    try {
      state = await api({ action, pin, token, ...values });
      const { now, ...visible } = state;
      const next = JSON.stringify(visible);
      if (signature !== next) {
        signature = next;
        render();
      }
      const timer = root.querySelector('.projector-timer');
      if (timer && state.ends) {
        timer.textContent = number(Math.max(0, Math.ceil((state.ends - now) / 1000))) + ' s';
      }
    } catch {
      if (!state) root.replaceChildren(panel(t('missing')));
    } finally {
      clearTimeout(timeout);
      if (!stopped) timeout = setTimeout(() => send('state'), 1000);
    }
  }

  function controls() {
    const area = group('quiz-actions projector-controls');
    if (state.phase === 'lobby') {
      area.append(button(t(state.locked ? 'unlock' : 'lock'), () => send('lock')));
      const start = button(t('start'), () => send('start'), true);
      start.disabled = !state.players?.length;
      area.append(start);
    } else if (['getready', 'reading', 'question'].includes(state.phase)) {
      area.append(button(t('skipQuestion'), () => send('skip', { index: state.index }), true));
    } else if (state.phase === 'reveal' || state.phase === 'intermission') {
      const last = state.phase === 'intermission' && state.index + 1 === state.count;
      area.append(button(t(last ? 'finish' : 'next'),
        () => send('next', { index: state.index }), true));
    } else if (state.phase === 'finished') {
      area.append(button(t('rematch'), () => send('rematch'), true));
    }
    if (state.auto && ['getready', 'reading', 'question', 'reveal', 'intermission'].includes(state.phase)) {
      area.append(button(t(state.paused ? 'resume' : 'pause'), () => send('pause', { index: state.index })));
    }
    return area;
  }

  function ranks(podium) {
    if (!state.ranks?.length && !state.teamRanks?.length) return null;
    const area = group('quiz-entry projector-ranks', el('h3', t(podium ? 'podium' : 'leaderboard')));
    const list = el('ol', '', { class: podium ? 'play-podium' : 'play-ranks' });
    for (const rank of state.ranks || []) {
      const item = el('li');
      item.append(el('span', number(rank.rank)), el('strong', rank.nickname),
        el('span', number(rank.score)));
      list.append(item);
    }
    area.append(list);
    if (state.teamRanks?.length) {
      const teams = el('ol', '', { class: 'play-ranks play-team-ranks' });
      for (const entry of state.teamRanks) {
        const item = el('li');
        item.append(el('span', number(entry.rank)),
          el('strong', t('team') + ' ' + number(entry.team + 1)), el('span', number(entry.score)));
        teams.append(item);
      }
      area.append(el('h3', t('teamLeaderboard')), teams);
    }
    return area;
  }

  function answeredLine() {
    const total = state.progress?.length ?? state.players?.length ?? 0;
    return el('p', t('answered') + ' · ' + number(state.answeredCount ?? 0) + ' / ' + number(total),
      { class: 'projector-answered', role: 'status' });
  }

  function render() {
    if (!state) {
      root.replaceChildren(panel(sensei('loading')));
      return;
    }
    let body;
    if (state.phase === 'lobby') {
      body = panel(state.title, el('h3', t('lobby')),
        group('play-pin projector-pin', el('span', t('pin')), el('strong', pin)),
        el('p', sensei('students') + ' · ' + number(state.players?.length ?? 0),
          { class: 'projector-answered' }),
        group('projector-names', ...(state.players || []).map(player =>
          el('span', player.nickname, { class: 'poll-word' }))));
    } else if (state.phase === 'getready') {
      body = panel(t('getReady'), el('p', quiz('question') + ' ' + number(state.index + 1) +
        ' / ' + number(state.count), { class: 'projector-answered' }));
    } else if (state.phase === 'reading' || state.phase === 'question') {
      const q = state.question;
      body = group('quiz-card play-screen projector-screen',
        el('p', quiz('question') + ' ' + number(state.index + 1) + ' / ' + number(state.count)),
        prompt(q.prompt));
      if (q.media) {
        body.append(el('img', '', { src: q.media, alt: t('questionImage'),
          class: 'play-question-image projector-image', loading: 'lazy', referrerpolicy: 'no-referrer' }));
      }
      if (state.ends && state.phase === 'question') body.append(el('p', '', { class: 'projector-timer' }));
      if (state.phase === 'question' && ['mcq', 'true_false', 'poll', 'ranking'].includes(q.type)) {
        body.append(group('projector-options', ...q.options.map((option, i) => {
          const tile = group('projector-option tile-' + (i % tileShapes.length),
            el('span', tileShapes[i % tileShapes.length], { class: 'projector-shape', 'aria-hidden': 'true' }),
            el('strong', displayOption(option, quiz)));
          return tile;
        })));
      }
      body.append(answeredLine());
      const done = (state.progress || []).filter(entry => entry.answered > state.index);
      if (done.length) {
        body.append(group('projector-names', ...done.map(entry =>
          el('span', entry.nickname, { class: 'poll-word' }))));
      }
    } else if (state.phase === 'reveal') {
      // The host can read free text privately. Never project unmoderated replies.
      const item = state.reveal;
      const personal = ['word_cloud', 'open_ended'].includes(item.type);
      body = panel(t(item.hidden ? 'classAnswers' : item.aggregate ? 'pollResults' : 'correctAnswer'),
        revealCard(personal ? { ...item, aggregate: undefined } : item, t, quiz));
    } else if (state.phase === 'intermission') {
      body = panel(t('leaderboard'));
      const board = ranks(false);
      if (board) body.append(board);
    } else {
      body = panel(t('finished'));
      const board = ranks(true);
      if (board) body.append(board);
    }
    body.append(controls());
    root.replaceChildren(body);
  }

  render();
  send('state');
  return () => { stopped = true; clearTimeout(timeout); };
}
