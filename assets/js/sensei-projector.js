import { el, group, button, prompt, rich, panel, api, displayOption, tileShapes } from './sensei-play-shared.js';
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
  let stage = null;
  let sound = null;
  let lastPhase;
  let renderedBeat = '';
  let lastPlayers = 0;
  import('./sensei-stage.js').then(module => {
    stage = module;
    if (['intermission', 'finished'].includes(state?.phase)) render();
  }).catch(() => {});
  import('./sensei-sound.js').then(module => { sound = module; render(); }).catch(() => {});
  const cue = name => sound?.cue(name);
  root.addEventListener('pointerdown', () => sound?.unlockSound());

  async function send(action, values = {}) {
    if (stopped) return;
    try {
      state = await api({ action, pin, token, ...values });
      if (state.phase === 'lobby' && (state.players?.length ?? 0) > lastPlayers) cue('pop');
      lastPlayers = state.players?.length ?? lastPlayers;
      if (lastPhase && lastPhase !== state.phase) {
        if (state.phase === 'question') cue('whoosh');
        else if (state.phase === 'intermission') cue('sting');
        else if (state.phase === 'getready') cue('tick');
      }
      lastPhase = state.phase;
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
      const ready = root.querySelector('.projector-countdown');
      if (ready && state.ends) {
        ready.textContent = number(Math.max(1, Math.ceil((state.ends - now) / 1000)));
      }
    } catch {
      if (!state) root.replaceChildren(panel(t('missing')));
    } finally {
      clearTimeout(timeout);
      // PR1 projector parity: same 500ms rhythm as student phones.
      if (!stopped) timeout = setTimeout(() => send('state'), 500);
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
    // Premium stage board, big-screen size (PR B).
    if (stage && state.ranks?.length) {
      const area = podium
        ? stage.podium({ ranks: state.ranks, host: true, t, number, big: true,
            onStep: place => cue(place === 1 ? 'fanfare' : 'drum') })
        : stage.leaderboard({ ranks: state.ranks, t, number, big: true });
      area.classList.add('projector-ranks');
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
      // PR1: lobby QR + PIN on the big screen so late students can join
      // without asking the teacher to read the code aloud.
      const qr = el('canvas', '', { role: 'img', 'aria-label': t('qr'), class: 'projector-qr' });
      if (window.QrCreator) {
        window.QrCreator.render({
          text: new URL('/sensei/live/' + pin, location.origin).href,
          size: 300, radius: 0, fill: '#080f22', background: '#fff', ecLevel: 'M'
        }, qr);
      }
      body = panel(state.title, el('h3', t('lobby')), qr,
        group('play-pin projector-pin', el('span', t('pin')), el('strong', pin)),
        el('p', sensei('students') + ' · ' + number(state.players?.length ?? 0),
          { class: 'projector-answered' }),
        group('projector-names', ...(state.players || []).map(player =>
          el('span', player.nickname, { class: 'poll-word' }))));
    } else if (state.phase === 'getready') {
      body = panel(t('getReady'),
        el('p', number(Math.max(1, Math.ceil((state.ends - state.now) / 1000))), { class: 'stage-countdown projector-countdown', 'aria-hidden': 'true' }),
        el('p', quiz('question') + ' ' + number(state.index + 1) +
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
      if (state.phase === 'question' && q.type === 'multi_select') {
        body.append(el('p', t('multiHint'), { class: 'poll-hint' }));
      }
      if (state.phase === 'question' && ['mcq', 'multi_select', 'true_false', 'poll', 'ranking'].includes(q.type)) {
        body.append(group('projector-options', ...q.options.map((option, i) => {
          const tile = group('projector-option tile-' + (i % tileShapes.length),
            el('span', tileShapes[i % tileShapes.length], { class: 'projector-shape', 'aria-hidden': 'true' }),
            (() => { const line = el('strong'); line.append(rich(displayOption(option, quiz))); return line; })());
          return tile;
        })));
      }
      // PR1: answered count only — never project who has/hasn't answered.
      body.append(answeredLine());
    } else if (state.phase === 'reveal') {
      // The host can read free text privately. Never project unmoderated replies.
      const item = state.reveal;
      const personal = ['word_cloud', 'open_ended'].includes(item.type);
      body = panel(t(item.hidden ? 'classAnswers' : item.aggregate ? 'pollResults' : 'correctAnswer'),
        revealCard(personal ? { ...item, aggregate: undefined } : item, t, quiz));
    } else if (state.phase === 'intermission') {
      const board = ranks(false);
      body = board ? group('quiz-card play-screen stage-screen projector-screen', board)
        : panel(t('leaderboard'));
    } else {
      body = panel(t('finished'));
      const board = ranks(true);
      if (board) body.append(board);
    }
    body.append(controls());
    if (sound) {
      const muted = sound.soundMuted();
      const toggle = button((muted ? '🔇 ' : '🔊 ') + t(muted ? 'soundOff' : 'soundOn'), () => {
        sound.unlockSound();
        sound.setSoundMuted(!sound.soundMuted());
        render();
      });
      toggle.classList.add('stage-sound-toggle');
      toggle.setAttribute('aria-pressed', String(!muted));
      body.append(toggle);
    }
    body.dataset.senseiPhase = state.phase;
    body.dataset.senseiRole = 'projector';
    const beat = state.phase + ':' + state.index;
    if (beat === renderedBeat) body.classList.add('stage-refresh');
    renderedBeat = beat;
    if (['reading', 'question', 'reveal', 'intermission'].includes(state.phase) &&
        Number.isInteger(state.index) && state.count > 0) {
      body.insertBefore(el('progress', '', { class: 'stage-course-progress', max: state.count,
        value: Math.min(state.count, state.index + 1), 'aria-label': quiz('question') }), body.children[1] || null);
    }
    root.replaceChildren(body);
  }

  render();
  send('state');
  return () => { stopped = true; clearTimeout(timeout); };
}
