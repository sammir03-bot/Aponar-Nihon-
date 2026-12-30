import { el, group, button, richButton, rich, field, prompt, panel, api, displayOption, tileShapes } from './sensei-play-shared.js';

export function mountGame(root, initial) {
  const { pin, token, i18n } = initial;
  const t = key => i18n.t('play.' + key);
  const quiz = key => i18n.t('quiz.' + key);
  const sensei = key => i18n.t('sensei.' + key);
  const number = value => new Intl.NumberFormat(i18n.getLanguage()).format(value);
  let state = initial.state;
  let signature = '';
  let timeout;
  let stopped = false;
  let inFlight;
  let busy = false;
  let countdown;
  let draft = '';
  let qaDraft = '';
  let ranked = [];
  let multiPicked = [];
  let practicePicked = [];
  let draftIndex;
  const usedTiles = new Set();
  let practice = null;
  const host = Boolean(initial.host);
  const notice = el('p', '', { role: 'status', class: 'play-notice' });
  // PR B stage + sound: lazy chunks, loaded after join (guest payload safe).
  let stage = null;
  let sound = null;
  let lastPhase = state?.phase;
  let lastPlayers = state?.players?.length ?? 0;
  let lastTickSecond = -1;
  let renderedBeat = '';
  // PR1 time-up beat: hold the reveal ~0.8s behind a locked "Time is up"
  // screen when the answer timer expires naturally (not early reveal/skip).
  let timeUpUntil = 0;
  let heldState = null;
  // PR2: Q&A/progress and finished-review stay behind toggles so the
  // answer stage fits one screen; open state survives poll re-renders.
  let extrasOpen = false;
  let reviewOpen = false;
  if (state?.mode === 'live' || state?.mode === 'self' || host) {
    import('./sensei-stage.js').then(module => {
      stage = module;
      if (['intermission', 'finished'].includes(state?.phase)) render();
    }).catch(() => {});
    import('./sensei-sound.js').then(module => {
      sound = module;
      bedForPhase(state?.phase);
      render();
    }).catch(() => {});
  }
  const cue = name => sound?.cue(name);
  // First tap anywhere unlocks WebAudio (browser gesture rule).
  root.addEventListener('pointerdown', () => sound?.unlockSound(), { once: false });

  // PR2 sound bed follows the phase: lobby loop, answer pulse, else off.
  function bedForPhase(phase) {
    if (!sound || state?.mode !== 'live') return;
    if (phase === 'lobby') sound.startBed('lobby');
    else if (phase === 'question') sound.startBed('answer');
    else sound.stopBed();
  }

  function phaseCues(previous, next) {
    if (!next || previous === next) return;
    bedForPhase(next);
    if (next === 'getready') cue('tick');
    else if (next === 'reading') cue('reading');
    else if (next === 'question') cue('whoosh');
    else if (next === 'reveal') {
      if (host) cue('hostReveal');
      else {
        const fb = state.reveal?.feedback;
        if (fb) cue(state.reveal.correct || state.reveal.partial ? 'correct' : 'wrong');
      }
    } else if (next === 'intermission') cue('sting');
  }

  function errorText(error) {
    return ['missing', 'closed', 'removed', 'rate', 'attempts', 'nameTaken'].includes(error.message) ? t(error.message) : sensei('error');
  }

  function applyState(action) {
    if (stopped) return;
    if (action !== 'state') notice.textContent = '';
    if (action === 'ask') {
      qaDraft = '';
      const input = root.querySelector('.play-qa-form input');
      if (input) input.value = '';
    }
    if (state.phase !== 'finished') practice = null;
    if (state.phase === 'lobby') draftIndex = undefined;
    if (state.phase === 'lobby' && (state.players?.length ?? 0) > lastPlayers && host) cue('pop');
    lastPlayers = state.players?.length ?? lastPlayers;
    phaseCues(lastPhase, state.phase);
    lastPhase = state.phase;
    const { now, ...visible } = state;
    const nextSignature = JSON.stringify(visible);
    if (signature !== nextSignature) {
      signature = nextSignature;
      render();
    }
    if (countdown) countdown(state.paused ? state.remaining ?? 0 : state.ends ? state.ends - now : 0);
    initial.onState?.(state);
  }

  function renderTimeUp() {
    const body = panel(t('timeUp'), el('p', quiz('question') + ' ' + number(state.index + 1) +
      ' / ' + number(state.count), { class: 'poll-hint' }));
    body.classList.add('play-timeup');
    body.dataset.senseiPhase = 'timeup';
    root.replaceChildren(body);
  }

  async function send(action, values = {}) {
    if (stopped) return;
    inFlight = api({ action, pin, token, ...values });
    try {
      const incoming = await inFlight;
      if (heldState || (state?.phase === 'question' && incoming.phase === 'reveal' &&
          incoming.mode === 'live' && state.ends && incoming.now >= state.ends - 250 &&
          !state.paused)) {
        heldState = incoming;
        if (!timeUpUntil) {
          timeUpUntil = Date.now() + 800;
          cue('wrong');
          renderTimeUp();
          setTimeout(() => {
            timeUpUntil = 0;
            if (heldState && !stopped) { state = heldState; heldState = null; applyState(action); }
          }, 800);
        }
        return;
      }
      state = incoming;
      applyState(action);
    } catch (error) {
      if (stopped) return;
      notice.textContent = errorText(error);
      if (error.message === 'removed') {
        stopped = true;
        root.replaceChildren(panel(t('removed')));
      }
    } finally {
      inFlight = null;
      clearTimeout(timeout);
      if (!stopped && state?.phase === 'finished' && state.assignment?.answersHidden) {
        // Re-read server state at the release time, including for a long-open tab.
        const delay = Math.max(1000, state.assignment.deadline - state.now);
        timeout = setTimeout(() => send('state'), Math.min(delay, 2147483647));
      } else if (!stopped && (host || state?.joined) &&
          (state?.phase !== 'finished' || state?.mode === 'live')) {
        timeout = setTimeout(() => send('state'),
          state?.phase === 'finished' ? 3000 : state?.mode === 'live' ? 500 : state?.ends ? 500 : 15000);
      }
    }
  }

  async function command(action, values = {}) {
    if (busy) return;
    busy = true;
    clearTimeout(timeout);
    try {
      if (inFlight) await inFlight.catch(() => {});
      await send(action, values);
    } finally {
      busy = false;
    }
  }

  function question() {
    const q = state.question;
    const index = state.index;
    // Projector mode: choice questions live on the big screen; the phone
    // shows only coloured shape tiles (server strips prompt/option text).
    const tiles = Boolean(state.projector && !host && ['mcq', 'multi_select', 'true_false', 'poll'].includes(q.type));
    const body = group('quiz-card play-screen', el('p', quiz('question') + ' ' + number(index + 1) + ' / ' + number(state.count)),
      ...(tiles ? [el('p', t('lookAtScreen'), { class: 'poll-hint' })] : [prompt(q.prompt)]));
    if (state.assignment && !host) {
      body.append(el('p', t('assignment') + ': ' + state.assignment.title +
        (state.assignment.deadline ? ' · ' + t('dueBy') + ': ' +
          new Intl.DateTimeFormat(i18n.getLanguage(), { dateStyle: 'medium', timeStyle: 'short' })
            .format(new Date(state.assignment.deadline)) : ''), { class: 'poll-hint' }));
    }
    if (q.media && !tiles) body.append(el('img', '', { src: q.media, alt: t('questionImage'), class: 'play-question-image', loading: 'lazy', referrerpolicy: 'no-referrer' }));
    if (state.ends) {
      const timer = el('div', '', { class: 'play-timer', 'aria-hidden': 'true' });
      const bar = el('span');
      const seconds = el('span', '', { 'aria-label': t('timer') });
      timer.append(bar);
      body.append(group('quiz-entry', seconds, timer));
      countdown = remaining => {
        const time = Math.max(0, remaining);
        const secs = Math.ceil(time / 1000);
        seconds.textContent = number(secs) + ' s';
        // R7 urgency: last 5 seconds pulse + audible tick each second.
        timer.classList.toggle('urgent', secs <= 5 && secs > 0);
        if (secs <= 5 && secs > 0 && secs !== lastTickSecond) {
          lastTickSecond = secs;
          cue('tick');
        }
        if (bar.getAnimations().length) return;
        const scale = Math.min(1, time / (q.seconds * 1000));
        bar.style.transform = 'scaleX(' + scale + ')';
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches && time) {
          bar.animate([{ transform: 'scaleX(' + scale + ')' }, { transform: 'scaleX(0)' }],
            { duration: time, fill: 'forwards' });
        }
      };
    }
    if (host || state.answered || state.paused) {
      if (!host && state.answered && !state.paused) {
        // R8 locked-in: tiles stay on screen, own tile lit, others dimmed
        // (choice questions incl. projector-tile mode), count below.
        if (['mcq', 'multi_select', 'true_false', 'poll'].includes(q.type) && q.options?.length) {
          const ownIds = new Set(state.ownChoiceIds ||
            (state.ownChoiceId ? [state.ownChoiceId] : []));
          const lockedTiles = tiles
            ? group('play-tiles play-locked', ...q.options.map((option, i) => {
                const tile = button(tileShapes[i % tileShapes.length], () => {});
                tile.classList.add('play-tile', 'tile-' + (i % tileShapes.length),
                  ownIds.has(option.id) ? 'lit' : 'dim');
                tile.disabled = true;
                tile.setAttribute('aria-label', t('choice') + ' ' + number(i + 1));
                tile.setAttribute('aria-pressed', String(ownIds.has(option.id)));
                return tile;
              }))
            : group('play-options play-locked', ...q.options.map(option => {
                const control = richButton(displayOption(option, quiz), () => {});
                control.classList.add(ownIds.has(option.id) ? 'lit' : 'dim');
                control.disabled = true;
                control.setAttribute('aria-pressed', String(ownIds.has(option.id)));
                return control;
              }));
          body.append(lockedTiles);
        }
        const locked = el('p', '✓ ' + t('answerLocked') + (state.ownAnswer ? ' · ' : ''),
          { class: 'play-score' });
        if (state.ownAnswer) locked.append(rich(state.ownAnswer));
        body.append(locked);
        if (state.answeredCount != null && state.playerCount) {
          body.append(el('p', t('answered') + ' · ' + number(state.answeredCount) +
            ' / ' + number(state.playerCount), { class: 'poll-hint' }));
        }
      } else {
        body.append(el('p', state.paused ? t('paused') : t('waiting')));
      }
      if (host) body.append(hostControls());
      return body;
    }
    if (index !== draftIndex) {
      draftIndex = index;
      draft = '';
      ranked = [];
      multiPicked = [];
      usedTiles.clear();
    }
    const submit = answer => { cue('lock'); command('answer', { index, answer }); };
    if (q.type === 'scale') {
      body.append(el('p', t('scaleHint'), { class: 'poll-hint' }),
        group('play-scale', ...Array.from({ length: 10 }, (_, i) =>
          button(String(i + 1), () => submit(String(i + 1))))));
      return body;
    }
    if (q.type === 'ranking') {
      const picked = ranked.filter(id => q.options.some(option => option.id === id));
      const list = group('play-options play-ranking');
      for (const option of q.options) {
        const rank = picked.indexOf(option.id);
        const control = richButton((rank >= 0 ? number(rank + 1) + '. ' : '') + displayOption(option, quiz), () => {
          if (!ranked.includes(option.id)) ranked.push(option.id);
          render();
        });
        control.disabled = rank >= 0;
        control.setAttribute('aria-pressed', String(rank >= 0));
        list.append(control);
      }
      const sendRank = button(t('submit'), () => submit(picked.join(',')), true);
      sendRank.disabled = picked.length !== q.options.length;
      body.append(el('p', t('tapInOrder'), { class: 'poll-hint' }), list,
        group('quiz-actions', button(t('clear'), () => { ranked = []; render(); }), sendRank));
      return body;
    }
    if (q.type === 'multi_select') {
      // Toggle any number of options, then submit once. Selection lives
      // outside render() so the 500ms state poll never clears it; the
      // timer keeps running on the server exactly as for other types.
      const picked = multiPicked.filter(id => q.options.some(option => option.id === id));
      const toggle = option => {
        multiPicked = picked.includes(option.id)
          ? picked.filter(id => id !== option.id) : [...picked, option.id];
        render();
      };
      const sendMulti = button(t('submit'), () => submit(picked.join(',')), true);
      sendMulti.disabled = !picked.length;
      sendMulti.classList.add('play-multi-submit');
      if (tiles) {
        body.append(el('p', t('multiHint'), { class: 'poll-hint' }),
          group('play-tiles play-multi', ...q.options.map((option, i) => {
            const tile = button(tileShapes[i % tileShapes.length], () => toggle(option));
            tile.classList.add('play-tile', 'tile-' + (i % tileShapes.length));
            tile.setAttribute('aria-label', t('choice') + ' ' + number(i + 1));
            tile.setAttribute('aria-pressed', String(picked.includes(option.id)));
            return tile;
          })),
          group('quiz-actions', button(t('clear'), () => { multiPicked = []; render(); }), sendMulti));
      } else {
        body.append(el('p', t('multiHint'), { class: 'poll-hint' }),
          group('play-options play-multi', ...q.options.map(option => {
            const control = richButton(
              (picked.includes(option.id) ? '✓ ' : '') + displayOption(option, quiz),
              () => toggle(option));
            control.setAttribute('aria-pressed', String(picked.includes(option.id)));
            return control;
          })),
          group('quiz-actions', button(t('clear'), () => { multiPicked = []; render(); }), sendMulti));
      }
      return body;
    }
    if (!['fill_blank', 'word_cloud', 'open_ended'].includes(q.type)) {
      if (tiles) {
        body.append(group('play-tiles', ...q.options.map((option, i) => {
          const tile = button(tileShapes[i % tileShapes.length], () => submit(option.id));
          tile.classList.add('play-tile', 'tile-' + (i % tileShapes.length));
          tile.setAttribute('aria-label', t('choice') + ' ' + number(i + 1));
          return tile;
        })));
      } else {
        body.append(group('play-options', ...q.options.map(option => richButton(displayOption(option, quiz), () => submit(option.id)))));
      }
      return body;
    }
    const form = el('form', '', { class: 'play-options' });
    const input = q.type === 'open_ended'
      ? el('textarea', '', { maxlength: 300, required: '', rows: 3 })
      : el('input', '', { maxlength: q.type === 'word_cloud' ? 40 : 500, autocomplete: 'off', required: '' });
    input.value = draft;
    input.addEventListener('input', () => { draft = input.value; });
    const submitButton = el('button', t('submit'), { class: 'quiz-button primary', type: 'submit' });
    const label = field(t(q.type === 'word_cloud' ? 'oneWord' : q.type === 'open_ended' ? 'yourSentence' : 'answer'), input);
    form.append(label);
    if (q.tiles.length) {
      input.readOnly = true;
      const tiles = q.tiles.map((tile, i) => {
        const control = button(tile, () => {
          usedTiles.add(i);
          draft = input.value += tile;
          control.disabled = true;
          submitButton.disabled = false;
        });
        control.disabled = usedTiles.has(i);
        return control;
      });
      submitButton.disabled = !draft;
      form.append(group('quiz-actions', ...tiles), button(t('clear'), () => {
        draft = input.value = '';
        usedTiles.clear();
        tiles.forEach(tile => { tile.disabled = false; });
        submitButton.disabled = true;
      }));
    }
    form.append(submitButton);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (input.value.trim()) submit(input.value);
    });
    body.append(form);
    return body;
  }

  // One primary button per phase: Start (lobby) / Skip (question) / Next (reveal, intermission).
  function hostControls() {
    const controls = group('quiz-actions play-host-controls');
    if (['getready', 'reading', 'question'].includes(state.phase)) {
      controls.append(button(t('skipQuestion'), () => command('skip', { index: state.index }), true));
    } else if (state.phase === 'reveal' || state.phase === 'intermission') {
      const last = state.phase === 'intermission' && state.index + 1 === state.count;
      controls.append(button(t(last ? 'finish' : 'next'),
        () => command('next', { index: state.index }), true));
    }
    if (state.auto && ['getready', 'reading', 'question', 'reveal', 'intermission'].includes(state.phase)) {
      controls.append(button(t(state.paused ? 'resume' : 'pause'), () => command('pause', { index: state.index })));
    }
    return controls;
  }

  function teamRankings(podium) {
    if (!state.teams || !state.teamRanks?.length) return null;
    const list = el('ol', '', { class: podium ? 'play-podium play-team-podium' : 'play-ranks play-team-ranks' });
    for (const entry of state.teamRanks) {
      const item = el('li');
      item.append(el('span', number(entry.rank)),
        el('strong', t('team') + ' ' + number(entry.team + 1)), el('span', number(entry.score)));
      list.append(item);
    }
    const area = group('quiz-entry', el('h3', t('teamLeaderboard')), list);
    if (state.ownTeam !== null && state.ownTeam !== undefined) {
      area.append(el('p', t('yourTeam') + ' · ' + t('team') + ' ' + number(state.ownTeam + 1)));
    }
    return area;
  }

  function startPractice() {
    const items = state.review.map((item, i) =>
      item.correct === false && item.retryCorrect === undefined ? i : -1).filter(i => i >= 0);
    if (!items.length) return;
    practice = { items, index: 0 };
    practicePicked = [];
    render();
  }

  function renderPractice() {
    const { items, index } = practice;
    if (index === items.length) {
      const correct = items.filter(i => state.review[i].retryCorrect).length;
      root.replaceChildren(panel(t('practiceDone'),
        el('p', t('score') + ' · ' + number(correct) + ' / ' + number(items.length), { class: 'play-score' }),
        button(t('backToResults'), () => { practice = null; render(); }, true)));
      return;
    }
    const item = state.review[items[index]];
    const body = group('quiz-card play-screen',
      el('p', t('practice') + ' · ' + number(index + 1) + ' / ' + number(items.length)),
      prompt(item.prompt));
    if (item.media) body.append(el('img', '', { src: item.media, alt: t('questionImage'), class: 'play-question-image', referrerpolicy: 'no-referrer' }));
    const submit = answer => command('retry', { index: items[index], answer });
    if (item.retryCorrect !== undefined) {
      body.append(el('p', item.retryCorrect ? t('correct') : t('incorrect')),
        button(t(index + 1 === items.length ? 'finish' : 'next'), () => {
          practice.index++;
          practicePicked = [];
          render();
        }, true));
    } else if (item.type === 'multi_select' && item.options.length) {
      const picked = practicePicked.filter(id => item.options.some(option => option.id === id));
      const sendRetry = button(t('submit'), () => submit(picked.join(',')), true);
      sendRetry.disabled = !picked.length;
      body.append(el('p', t('multiHint'), { class: 'poll-hint' }),
        group('play-options play-multi', ...item.options.map(option => {
          const control = richButton(
            (picked.includes(option.id) ? '✓ ' : '') + displayOption(option, quiz), () => {
              practicePicked = picked.includes(option.id)
                ? picked.filter(id => id !== option.id) : [...picked, option.id];
              render();
            });
          control.setAttribute('aria-pressed', String(picked.includes(option.id)));
          return control;
        })),
        group('quiz-actions', button(t('clear'), () => { practicePicked = []; render(); }), sendRetry));
    } else if (item.options.length) {
      body.append(group('play-options', ...item.options.map(option =>
        richButton(displayOption(option, quiz), () => submit(option.id)))));
    } else {
      const form = el('form', '', { class: 'play-options' });
      const input = el('input', '', { maxlength: 500, autocomplete: 'off', required: '' });
      form.append(field(t('answer'), input),
        el('button', t('submit'), { class: 'quiz-button primary', type: 'submit' }));
      form.addEventListener('submit', event => {
        event.preventDefault();
        if (input.value.trim()) submit(input.value);
      });
      body.append(form);
    }
    body.append(notice);
    root.replaceChildren(body);
  }

  function rankings(podium) {
    if (stage && state.ranks.length) {
      // PR2: same-beat poll refresh must not replay entrance/count-up.
      const animate = renderedBeat !== state.phase + ':' + state.index;
      const area = podium
        ? stage.podium({ ranks: state.ranks, ownRank: state.ownRank, host, t, number,
            onStep: place => cue(place === 1 ? 'fanfare' : 'drum') })
        : stage.leaderboard({ ranks: state.ranks, ownEntry: state.ownEntry, t, number, animate });
      if (state.ownRank) area.append(el('p', t('yourRank') + ' #' + number(state.ownRank)));
      return area;
    }
    const list = el('ol', '', { class: podium ? 'play-podium' : 'play-ranks' });
    for (const rank of state.ranks) {
      const entry = el('li');
      entry.append(el('span', number(rank.rank)), el('strong', rank.nickname), el('span', number(rank.score)));
      list.append(entry);
    }
    const area = group('quiz-entry', el('h3', t(podium ? 'podium' : 'leaderboard')), list);
    if (state.ownRank) area.append(el('p', t('yourRank') + ' #' + number(state.ownRank)));
    if (podium) import('./sensei-celebration.js').then(({ celebrate }) => celebrate(area)).catch(() => {});
    return area;
  }

  function soundToggle() {
    if (!sound) return null;
    const muted = sound.soundMuted();
    const toggle = button((muted ? '🔇 ' : '🔊 ') + t(muted ? 'soundOff' : 'soundOn'), () => {
      sound.unlockSound();
      sound.setSoundMuted(!sound.soundMuted());
      if (!sound.soundMuted()) { cue('pop'); bedForPhase(state.phase); }
      render();
    });
    toggle.classList.add('stage-sound-toggle');
    toggle.setAttribute('aria-pressed', String(!muted));
    return toggle;
  }

  function review(items, sequenced = false) {
    const container = group('play-review');
    import('./sensei-review.js').then(({ revealCard }) => {
      container.append(...items.map(item => revealCard(item, t, quiz, { sequenced })));
    }).catch(() => container.append(el('p', sensei('error'))));
    return container;
  }

  function qaPanel() {
    if (state.mode !== 'live' || state.phase === 'finished') return null;
    const area = group('quiz-entry play-qa', el('h3', t('classQuestions')));
    const items = state.qa || [];
    if (!items.length) area.append(el('p', t('noQuestionsYet'), { class: 'poll-hint' }));
    for (const item of items) {
      const row = group('play-qa-row', el('p', item.text), el('small', item.nickname));
      if (host) row.append(button(t(item.shown ? 'hideQuestion' : 'showQuestion'),
        () => command('qaToggle', { qa: item.id })));
      area.append(row);
    }
    if (!host && state.joined) {
      const form = el('form', '', { class: 'play-qa-form' });
      const input = el('input', '', { maxlength: 300, autocomplete: 'off', required: '' });
      input.value = qaDraft;
      input.addEventListener('input', () => { qaDraft = input.value; });
      form.append(field(t('askQuestion'), input),
        el('button', t('sendQuestion'), { class: 'quiz-button primary', type: 'submit' }));
      form.addEventListener('submit', event => {
        event.preventDefault();
        if (!input.value.trim()) return;
        command('ask', { text: input.value.trim() });
      });
      area.append(form);
    }
    return area;
  }

  // Host-only live progress: who has answered how much, and current scores.
  function progressPanel() {
    if (!host || state.mode !== 'live' || !state.progress?.length) return null;
    const area = group('quiz-entry play-progress', el('h3', t('progress')),
      el('p', t('answered') + ' · ' + number(state.answeredCount ?? 0) + ' / ' +
        number(state.progress.length), { class: 'poll-hint' }));
    for (const entry of state.progress) {
      const bar = el('span', '', { class: 'poll-bar-fill' });
      bar.style.width = Math.round(entry.answered / Math.max(1, state.count) * 100) + '%';
      area.append(group('poll-bar-row play-progress-row', el('span', entry.nickname),
        group('poll-bar-track', bar),
        el('strong', number(entry.answered) + ' / ' + number(state.count) + (entry.score == null ? '' : ' · ' + number(entry.score)))));
    }
    return area;
  }

  function reportCard() {
    const assignment = state.assignment;
    const result = state.result;
    if (!assignment || !result) return null;
    const percent = new Intl.NumberFormat(i18n.getLanguage(),
      { style: 'percent', maximumFractionDigits: 1 });
    const area = group('quiz-entry play-report', el('h3', t('reportCard')),
      el('p', t('assignment') + ': ' + assignment.title),
      el('p', t('score') + ' · ' + number(result.score) + ' / ' + number(result.possible) +
        (result.possible ? ' · ' + percent.format(result.score / result.possible) : ''),
        { class: 'play-score' }));
    if (state.classAverage?.percent != null) {
      area.append(el('p', t('classAverage') + ' · ' + percent.format(state.classAverage.percent) +
        ' (' + number(state.classAverage.count) + ')'));
    }
    area.append(el('p', t('attemptsUsed') + ' · ' + number(assignment.attemptsUsed ?? 1) +
      (assignment.maxAttempts ? ' / ' + number(assignment.maxAttempts) : '')));
    if (assignment.deadline) {
      area.append(el('p', t('dueBy') + ': ' +
        new Intl.DateTimeFormat(i18n.getLanguage(), { dateStyle: 'medium', timeStyle: 'short' })
          .format(new Date(assignment.deadline))));
    }
    if (assignment.answersHidden) area.append(el('p', t('answersHiddenUntil'), { class: 'poll-hint' }));
    if (!state.closed && initial.retake && (!assignment.maxAttempts || assignment.attemptsUsed < assignment.maxAttempts)) {
      area.append(button(t('rematch'), initial.retake));
    }
    return area;
  }

  function render() {
    countdown = null;
    if (practice) { renderPractice(); return; }
    if (!state) { root.replaceChildren(panel(sensei('loading'), notice)); return; }
    let body;
    if (state.phase === 'lobby') {
      const lobby = [el('h3', t('lobby'))];
      if (host) {
        lobby.push(initial.shareDetails(pin, true), el('strong', sensei('students') + ' · ' + number(state.players.length)));
        const players = el('ul', '', { class: 'play-roster' });
        for (const player of state.players) {
          const item = el('li');
          const remove = button(t('remove'), () => command('remove', { player: player.id }));
          remove.setAttribute('aria-label', t('remove') + ' ' + player.nickname);
          item.append(el('span', player.nickname +
            (state.teams && player.team !== null ? ' · ' + t('team') + ' ' + number(player.team + 1) : '')), remove);
          players.append(item);
        }
        const start = button(t('start'), () => command('start'), true);
        start.disabled = !state.players.length;
        lobby.push(players, group('quiz-actions', button(t(state.locked ? 'unlock' : 'lock'), () => command('lock')), start));
      } else {
        // R1 lively lobby: own name big, class filling up around you.
        if (state.ownNickname) {
          lobby.push(el('p', t('youreIn'), { class: 'stage-youre-in' }),
            el('p', state.ownNickname, { class: 'stage-own-name' }));
        }
        lobby.push(el('p', t('waiting')),
          el('strong', sensei('students') + ' · ' + number(state.players?.length ?? 0)));
        const names = el('ul', '', { class: 'play-roster stage-lobby-names' });
        for (const player of state.players || []) {
          const item = el('li', '', player.you ? { class: 'you' } : {});
          item.append(el('span', player.nickname +
            (state.teams && player.team !== null ? ' · ' + t('team') + ' ' + number(player.team + 1) : '')));
          names.append(item);
        }
        if (names.children.length) lobby.push(names);
        if (state.teams && state.ownTeam !== null && state.ownTeam !== undefined) {
          lobby.push(el('strong', t('yourTeam') + ' · ' + t('team') + ' ' + number(state.ownTeam + 1)));
        }
      }
      body = panel(state.title, ...lobby);
    } else if (state.phase === 'getready') {
      // PR1: warm the first question image during the countdown.
      if (state.nextMedia) { const preload = new Image(); preload.src = state.nextMedia; }
      const count = el('p', '', { class: 'stage-countdown', 'aria-hidden': 'true' });
      body = panel(t('getReady'), count, el('p', quiz('question') + ' ' + number(state.index + 1) +
        ' / ' + number(state.count), { class: 'poll-hint' }));
      countdown = remaining => {
        const secs = Math.max(1, Math.ceil(remaining / 1000));
        if (count.textContent !== number(secs)) {
          count.textContent = number(secs);
          count.classList.remove('pulse');
          void count.offsetWidth;
          count.classList.add('pulse');
          cue(secs <= 1 ? 'go' : 'tick');
        }
      };
      if (state.ends) countdown(state.ends - state.now);
      if (host) body.append(hostControls());
    } else if (state.phase === 'reading') {
      // R5 reading beat: question only, options arrive with the timer.
      const q = state.question;
      body = group('quiz-card play-screen',
        el('p', quiz('question') + ' ' + number(state.index + 1) + ' / ' + number(state.count)),
        prompt(q.prompt));
      if (q.media) body.append(el('img', '', { src: q.media, alt: t('questionImage'),
        class: 'play-question-image', loading: 'lazy', referrerpolicy: 'no-referrer' }));
      // PR1 reading progress bar: honest beat length from the server.
      if (state.ends && state.beatMs) {
        const bar = el('span');
        const track = el('div', '', { class: 'play-timer play-reading-bar', 'aria-hidden': 'true' });
        track.append(bar);
        body.append(track);
        const remaining = Math.max(0, state.ends - state.now);
        const scale = Math.min(1, remaining / state.beatMs);
        bar.style.transform = 'scaleX(' + scale + ')';
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches && remaining) {
          bar.animate([{ transform: 'scaleX(' + scale + ')' }, { transform: 'scaleX(0)' }],
            { duration: remaining, fill: 'forwards' });
        }
      }
      if (host) body.append(hostControls());
    } else if (state.phase === 'question') body = question();
    else if (state.phase === 'reveal') {
      const title = state.reveal.hidden ? t('classAnswers') : state.reveal.aggregate ? t('pollResults')
        : t('correctAnswer');
      body = panel(title,
        el('p', quiz('question') + ' ' + number(state.index + 1) + ' / ' + number(state.count),
          { class: 'poll-hint' }),
        review([state.reveal], state.mode === 'live'));
      const fb = state.reveal.feedback;
      if (fb && !host) {
        const move = fb.rank && fb.prevRank > fb.rank ? ' ▲' + number(fb.prevRank - fb.rank)
          : fb.rank && fb.prevRank < fb.rank ? ' ▼' + number(fb.rank - fb.prevRank) : '';
        body.append(group('quiz-entry play-feedback',
          // PR2 big outcome word, slides in after the chart sequence.
          ...(state.reveal.correct === null ? [] : [
            el('p', state.reveal.correct ? t('correct')
              : state.reveal.partial ? t('partial') : t('incorrect'),
              { class: 'play-outcome' })]),
          el('p', t('pointsEarned') + ' +' + number(fb.pointsEarned), { class: 'play-score' }),
          ...(fb.streak >= 2 ? [el('p', '🔥 ' + t('streak') + ' ×' + number(fb.streak))] : []),
          ...(fb.rank ? [el('p', t('yourRank') + ' #' + number(fb.rank) + move)] : []),
          ...(fb.rank ? [el('p', fb.pointsBehind
            ? number(fb.pointsBehind) + ' ' + t('pointsBehind') : t('youLead'),
            { class: 'poll-hint' })] : [])));
      }
      if (!host && state.reveal.correct === null && !state.reveal.hidden) {
        body.append(el('p', t('thanksAnswer'), { class: 'poll-hint' }));
      }
      if (host) body.append(hostControls());
      // R20: self-paced feedback waits for the student's own Next tap.
      if (!host && state.mode === 'self') {
        body.append(group('quiz-actions', button(
          t(state.index + 1 === state.count ? 'seeResults' : 'next'),
          () => command('continue', { index: state.index }), true)));
      }
    } else if (state.phase === 'intermission') {
      body = state.ranks.length
        ? group('quiz-card play-screen stage-screen',
            el('p', quiz('question') + ' ' + number(state.index + 1) + ' / ' + number(state.count),
              { class: 'poll-hint' }),
            rankings(false))
        : panel(t('waiting'));
      const teams = teamRankings(false);
      if (teams) body.append(teams);
      if (host) body.append(hostControls());
    } else {
      body = panel(t('finished'));
      const report = reportCard();
      if (report) body.append(report);
      else if (state.result) body.append(el('p', t('score') + ' · ' + number(state.result.score) + ' / ' + number(state.result.possible), { class: 'play-score' }));
      if (state.mode === 'live') {
        const teams = teamRankings(true);
        if (teams) body.append(teams);
        body.append(rankings(true));
      }
      if (!host && !state.assignment?.answersHidden && state.review?.some(item => item.correct === false && item.retryCorrect === undefined)) {
        body.append(button(t('retryWrong'), startPractice, true));
      }
      if (host && state.mode === 'live') {
        body.append(button(t('rematch'), () => command('rematch'), true));
      }
      // PR2/R17: podium gets its moment; review waits behind a tap.
      if (state.review?.length) {
        const toggle = button(t('seeReview'), () => { reviewOpen = !reviewOpen; render(); });
        toggle.classList.add('play-see-review');
        toggle.setAttribute('aria-expanded', String(reviewOpen));
        body.append(toggle);
        if (reviewOpen) body.append(review(state.review));
      }
    }
    if (state.hostAway && !host) {
      body.insertBefore(el('p', t('teacherReconnecting'),
        { class: 'play-host-away', role: 'status' }), body.children[1] || null);
    }
    const progress = progressPanel();
    const qa = qaPanel();
    if (['question', 'reveal'].includes(state.phase) && (progress || qa)) {
      // PR2 no-scroll stage: progress + Q&A behind one toggle while the
      // answer/reveal beat owns the screen.
      const extras = el('details', '', { class: 'play-extras' });
      if (extrasOpen) extras.open = true;
      extras.append(el('summary', t(qa ? 'classQuestions' : 'progress')));
      if (progress && state.phase !== 'lobby') extras.append(progress);
      if (qa) extras.append(qa);
      extras.addEventListener('toggle', () => { extrasOpen = extras.open; });
      body.append(extras);
    } else {
      if (progress && state.phase !== 'lobby') body.append(progress);
      if (qa) body.append(qa);
    }
    if (state.mode === 'live' || state.mode === 'self') {
      const toggle = soundToggle();
      if (toggle) body.append(toggle);
    }
    body.append(notice);
    if (host && state.mode === 'live') {
      body.append(button(t('openProjector'), () => {
        // Transfer the host capability only to this same-origin popup, in memory.
        const popup = window.open('/sensei-projector.html?pin=' + pin, '_blank');
        if (!popup) { notice.textContent = sensei('error'); return; }
        const ready = event => {
          if (event.source !== popup || event.origin !== location.origin ||
              event.data !== 'projector-ready' || stopped) return;
          window.removeEventListener('message', ready);
          popup.postMessage({ pin, token }, location.origin);
        };
        window.addEventListener('message', ready);
        setTimeout(() => window.removeEventListener('message', ready), 30000);
      }));
    }
    if (host) body.append(button(t('back'), () => {
      stopped = true;
      sound?.stopBed();
      clearTimeout(timeout);
      initial.back();
    }));
    const firstQuestion = !root.querySelector('.play-prompt') &&
      (state.phase === 'question' || state.phase === 'reveal');
    body.dataset.senseiPhase = state.phase;
    body.dataset.senseiRole = host ? 'host' : 'player';
    body.dataset.senseiMode = state.mode;
    const beat = state.phase + ':' + state.index;
    const sameBeat = renderedBeat === beat;
    renderedBeat = beat;
    // A server refresh is not a new question. Don't replay the entrance
    // animation on every roster or answered-count update.
    if (sameBeat) body.classList.add('stage-refresh');
    if (['reading', 'question', 'reveal', 'intermission'].includes(state.phase) &&
        Number.isInteger(state.index) && state.count > 0) {
      const track = el('progress', '', { class: 'stage-course-progress', max: state.count,
        value: Math.min(state.count, state.index + 1), 'aria-label': quiz('question') });
      body.insertBefore(track, body.children[1] || null);
    }
    if (state.phase === 'reveal' && !host && !state.reveal.hidden) {
      if (state.reveal.correct === true) body.dataset.senseiOutcome = 'correct';
      if (state.reveal.correct === false) {
        body.dataset.senseiOutcome = state.reveal.partial ? 'partial' : 'incorrect';
      }
      const feedback = body.querySelector('.play-feedback');
      const reviewArea = body.querySelector('.play-review');
      if (feedback && reviewArea) body.insertBefore(feedback, reviewArea);
    }
    // Preserve the student's caret while other students answer or send Q&A.
    // Never carry focus or selection into a different question/phase.
    const active = document.activeElement;
    const selector = sameBeat && root.contains(active) && active.matches('input:not([readonly]), textarea')
      ? (active.closest('.play-qa-form') ? '.play-qa-form input' : active.closest('form.play-options') ? 'form.play-options input:not([readonly]), form.play-options textarea' : null)
      : null;
    const selection = selector ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null;
    root.replaceChildren(body);
    if (selector) {
      const replacement = body.querySelector(selector);
      if (replacement) {
        replacement.focus({ preventScroll: true });
        if (selection[0] !== null && selection[1] !== null) replacement.setSelectionRange(...selection);
      }
    }
    if (firstQuestion && !selector) {
      const heading = body.querySelector('h2, .poll-hint');
      if (heading) {
        heading.tabIndex = -1;
        heading.focus();
      }
    }
  }

  render();
  if (state?.phase !== 'finished' || state.mode === 'live' || state.assignment?.answersHidden) send('state');
}
