import { el, group, button, field, prompt, panel, api, displayOption, tileShapes } from './sensei-play-shared.js';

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
  let practice = null;
  const host = Boolean(initial.host);
  const notice = el('p', '', { role: 'status', class: 'play-notice' });

  function errorText(error) {
    return ['missing', 'closed', 'removed', 'rate', 'attempts'].includes(error.message) ? t(error.message) : sensei('error');
  }

  async function send(action, values = {}) {
    if (stopped) return;
    inFlight = api({ action, pin, token, ...values });
    try {
      state = await inFlight;
      if (stopped) return;
      if (action !== 'state') notice.textContent = '';
      const { now, ...visible } = state;
      const nextSignature = JSON.stringify(visible);
      if (signature !== nextSignature) {
        signature = nextSignature;
        render();
      }
      if (countdown) countdown(state.paused ? state.remaining ?? 0 : state.ends ? state.ends - now : 0);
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
      if (!stopped && (host || state?.joined) &&
          (state?.phase !== 'finished' || state?.mode === 'live')) {
        timeout = setTimeout(() => send('state'),
          state?.phase === 'finished' ? 3000 : state?.mode === 'live' ? 1500 : state?.ends ? 500 : 15000);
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
    const tiles = Boolean(state.projector && !host && ['mcq', 'true_false', 'poll'].includes(q.type));
    const body = group('quiz-card play-screen', el('p', quiz('question') + ' ' + number(index + 1) + ' / ' + number(state.count)),
      ...(tiles ? [el('p', t('lookAtScreen'), { class: 'poll-hint' })] : [prompt(q.prompt)]));
    if (state.assignment && !host) {
      body.append(el('p', t('assignment') + ': ' + state.assignment.title +
        (state.assignment.deadline ? ' · ' + t('dueBy') + ': ' +
          new Intl.DateTimeFormat(i18n.getLanguage(), { dateStyle: 'medium', timeStyle: 'short' })
            .format(new Date(state.assignment.deadline)) : ''), { class: 'poll-hint' }));
    }
    if (q.media && !tiles) body.append(el('img', '', { src: q.media, alt: t('questionImage'), class: 'play-question-image', loading: 'lazy' }));
    if (state.ends) {
      const timer = el('div', '', { class: 'play-timer', 'aria-hidden': 'true' });
      const bar = el('span');
      const seconds = el('span', '', { 'aria-label': t('timer') });
      timer.append(bar);
      body.append(group('quiz-entry', seconds, timer));
      countdown = remaining => {
        const time = Math.max(0, remaining);
        seconds.textContent = number(Math.ceil(time / 1000)) + ' s';
        if (bar.getAnimations().length) return;
        const scale = Math.min(1, time / (q.seconds * 1000));
        bar.style.transform = 'scaleX(' + scale + ')';
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches && time) {
          bar.animate([{ transform: 'scaleX(' + scale + ')' }, { transform: 'scaleX(0)' }],
            { duration: time, fill: 'forwards' });
        }
      };
    }
    if (host || state.answered) {
      body.append(el('p', state.paused ? t('paused') : t('waiting')));
      if (host) body.append(hostControls());
      return body;
    }
    const submit = answer => { draft = ''; ranked = []; command('answer', { index, answer }); };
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
        const control = button((rank >= 0 ? number(rank + 1) + '. ' : '') + displayOption(option, quiz), () => {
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
    if (!['fill_blank', 'word_cloud', 'open_ended'].includes(q.type)) {
      if (tiles) {
        body.append(group('play-tiles', ...q.options.map((option, i) => {
          const tile = button(tileShapes[i % tileShapes.length], () => submit(option.id));
          tile.classList.add('play-tile', 'tile-' + (i % tileShapes.length));
          tile.setAttribute('aria-label', t('choice') + ' ' + number(i + 1));
          return tile;
        })));
      } else {
        body.append(group('play-options', ...q.options.map(option => button(displayOption(option, quiz), () => submit(option.id)))));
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
      const tiles = q.tiles.map(tile => button(tile, event => {
        input.value += tile;
        event.currentTarget.disabled = true;
        submitButton.disabled = false;
      }));
      submitButton.disabled = true;
      form.append(group('quiz-actions', ...tiles), button(t('clear'), () => {
        input.value = '';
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
    if (state.phase === 'question') {
      controls.append(button(t('skipQuestion'), () => command('skip'), true));
    } else if (state.phase === 'reveal' || state.phase === 'intermission') {
      controls.append(button(t(state.index + 1 === state.count ? 'finish' : 'next'),
        () => command('next', { index: state.index }), true));
    }
    if (state.auto && ['question', 'reveal', 'intermission'].includes(state.phase)) {
      controls.append(button(t(state.paused ? 'resume' : 'pause'), () => command('pause')));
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
    const wrong = (state.review || []).filter(item => item.correct === false);
    if (!wrong.length) return;
    practice = { items: wrong, index: 0, picked: null, correct: 0 };
    render();
  }

  function renderPractice() {
    const item = practice.items[practice.index];
    if (!item) {
      const done = panel(t('practiceDone'),
        el('p', t('score') + ' · ' + number(practice.correct) + ' / ' + number(practice.items.length),
          { class: 'play-score' }),
        button(t('backToResults'), () => { practice = null; render(); }, true));
      root.replaceChildren(done);
      return;
    }
    const body = group('quiz-card play-screen',
      el('p', t('practice') + ' · ' + number(practice.index + 1) + ' / ' + number(practice.items.length)),
      prompt(item.prompt));
    if (item.media) body.append(el('img', '', { src: item.media, alt: t('questionImage'), class: 'play-question-image', loading: 'lazy' }));
    const feedback = practice.picked === null ? null : practice.picked === true;
    if (item.options?.length) {
      body.append(group('play-options', ...item.options.map(option => {
        const control = button(displayOption(option, quiz), () => {
          if (practice.picked !== null) return;
          practice.picked = option.id === item.correctId;
          if (practice.picked) practice.correct++;
          render();
        });
        if (practice.picked !== null) {
          control.disabled = true;
          if (option.id === item.correctId) control.classList.add('primary');
        }
        return control;
      })));
    } else {
      const form = el('form', '', { class: 'play-options' });
      const input = el('input', '', { maxlength: 500, autocomplete: 'off', required: '' });
      form.append(field(t('answer'), input), button(t('submit'), () => {}, true));
      form.querySelector('button').type = 'submit';
      form.addEventListener('submit', event => {
        event.preventDefault();
        if (practice.picked !== null) return;
        const normalize = value => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, '');
        practice.picked = normalize(input.value) === normalize(item.answer?.text || '');
        if (practice.picked) practice.correct++;
        render();
      });
      body.append(form);
    }
    if (feedback !== null) {
      body.append(el('p', feedback ? t('correct') : t('incorrect') + ' · ' + t('correctAnswer') + ' ' + (item.answer?.text || '')));
      if (item.explanation) body.append(el('p', item.explanation));
      body.append(button(t(practice.index + 1 === practice.items.length ? 'finish' : 'next'), () => {
        practice.index++;
        practice.picked = null;
        render();
      }, true));
    }
    root.replaceChildren(body);
  }

  function rankings(podium) {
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

  function review(items) {
    const container = group('play-review');
    import('./sensei-review.js').then(({ revealCard }) => {
      container.append(...items.map(item => revealCard(item, t, quiz)));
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
      form.append(field(t('askQuestion'), input), button(t('sendQuestion'), () => {}, true));
      form.querySelector('button').type = 'submit';
      form.addEventListener('submit', event => {
        event.preventDefault();
        if (!input.value.trim()) return;
        const text = input.value.trim();
        qaDraft = '';
        command('ask', { text });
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
        el('strong', number(entry.answered) + ' / ' + number(state.count) + ' · ' + number(entry.score))));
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
        lobby.push(el('p', t('waiting')));
        if (state.teams && state.ownTeam !== null && state.ownTeam !== undefined) {
          lobby.push(el('strong', t('yourTeam') + ' · ' + t('team') + ' ' + number(state.ownTeam + 1)));
        }
      }
      body = panel(state.title, ...lobby);
    } else if (state.phase === 'question') body = question();
    else if (state.phase === 'reveal') {
      body = panel(t(state.reveal?.hidden ? 'classAnswers' : 'correctAnswer'),
        review([state.reveal]), rankings(false));
      const teams = teamRankings(false);
      if (teams) body.append(teams);
      if (host) body.append(hostControls());
    } else if (state.phase === 'intermission') {
      body = panel(t('leaderboard'), rankings(false));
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
      if (!host && !state.assignment?.answersHidden &&
          state.review?.some(item => item.correct === false)) {
        body.append(button(t('retryWrong'), startPractice, true));
      }
      if (host && state.mode === 'live') {
        body.append(button(t('rematch'), () => command('rematch'), true));
      }
      if (state.review) body.append(review(state.review));
    }
    const progress = progressPanel();
    if (progress && state.phase !== 'lobby') body.append(progress);
    const qa = qaPanel();
    if (qa) body.append(qa);
    body.append(notice);
    if (host && state.mode === 'live') {
      body.append(button(t('openProjector'), () => {
        try { localStorage.setItem('sensei-host:' + pin, token); } catch { /* Same-tab fallback below. */ }
        window.open('/sensei-projector.html?pin=' + pin, '_blank');
      }));
    }
    if (host) body.append(button(t('back'), () => {
      stopped = true;
      clearTimeout(timeout);
      initial.back();
    }));
    const firstQuestion = !root.querySelector('.play-prompt') &&
      (state.phase === 'question' || state.phase === 'reveal');
    root.replaceChildren(body);
    if (firstQuestion) {
      const heading = body.querySelector('h2');
      heading.tabIndex = -1;
      heading.focus();
    }
  }

  render();
  if (state?.phase !== 'finished') send('state');
}
