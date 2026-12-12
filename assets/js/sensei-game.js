import { el, group, button, field, prompt, panel, api, displayOption } from './sensei-play-shared.js';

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
  let draftIndex;
  const usedTiles = new Set();
  const host = Boolean(initial.host);
  const notice = el('p', '', { role: 'status', class: 'play-notice' });

  function errorText(error) {
    return ['missing', 'closed', 'removed', 'rate'].includes(error.message) ? t(error.message) : sensei('error');
  }

  async function send(action, values = {}) {
    if (stopped) return;
    inFlight = api({ action, pin, token, ...values });
    try {
      state = await inFlight;
      if (stopped) return;
      if (action !== 'state') notice.textContent = '';
      if (action === 'ask') {
        qaDraft = '';
        const input = root.querySelector('.play-qa-form input');
        if (input) input.value = '';
      }
      const { now, ...visible } = state;
      const nextSignature = JSON.stringify(visible);
      if (signature !== nextSignature) {
        signature = nextSignature;
        render();
      }
      if (countdown) countdown(state.ends ? state.ends - now : 0);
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
      if (!stopped && (host || state?.joined) && state?.phase !== 'finished') {
        timeout = setTimeout(() => send('state'), state?.mode === 'live' ? 1500 : state?.ends ? 500 : 15000);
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
    const body = group('quiz-card play-screen', el('p', quiz('question') + ' ' + number(index + 1) + ' / ' + number(state.count)), prompt(q.prompt));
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
      body.append(el('p', t('waiting')));
      return body;
    }
    if (index !== draftIndex) {
      draftIndex = index;
      draft = '';
      ranked = [];
      usedTiles.clear();
    }
    const submit = answer => command('answer', { index, answer });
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
      body.append(group('play-options', ...q.options.map(option => button(displayOption(option, quiz), () => submit(option.id)))));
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

  function render() {
    countdown = null;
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
          item.append(el('span', player.nickname), remove);
          players.append(item);
        }
        const start = button(t('start'), () => command('start'), true);
        start.disabled = !state.players.length;
        lobby.push(players, group('quiz-actions', button(t(state.locked ? 'unlock' : 'lock'), () => command('lock')), start));
      } else lobby.push(el('p', t('waiting')));
      body = panel(state.title, ...lobby);
    } else if (state.phase === 'question') body = question();
    else if (state.phase === 'reveal') {
      const title = state.reveal.aggregate ? t('pollResults') : host ? t('correctAnswer') : quiz('question');
      body = panel(title, review([state.reveal]), rankings(false));
      if (host) body.append(button(t(state.index + 1 === state.count ? 'finish' : 'next'), () => command('next', { index: state.index }), true));
    } else {
      body = panel(t('finished'));
      if (state.result) body.append(el('p', t('score') + ' · ' + number(state.result.score) + ' / ' + number(state.result.possible), { class: 'play-score' }));
      if (state.mode === 'live') body.append(rankings(true));
      if (state.review) body.append(review(state.review));
    }
    const qa = qaPanel();
    if (qa) body.append(qa);
    body.append(notice);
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
