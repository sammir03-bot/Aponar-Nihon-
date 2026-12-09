(() => {
  const i18n = window.AponarI18n;
  const t = key => i18n.t('play.' + key);
  const quiz = key => i18n.t('quiz.' + key);
  const sensei = key => i18n.t('sensei.' + key);
  const number = value => new Intl.NumberFormat(i18n.getLanguage()).format(value);

  function el(tag, value = '', attributes = {}) {
    const node = document.createElement(tag);
    node.textContent = value;
    for (const [key, text] of Object.entries(attributes)) node.setAttribute(key, text);
    return node;
  }

  function group(className, ...children) {
    const node = el('div', '', { class: className });
    node.append(...children);
    return node;
  }

  function button(label, action, primary = false) {
    const node = el('button', label, { class: 'quiz-button' + (primary ? ' primary' : ''), type: 'button' });
    node.addEventListener('click', action);
    return node;
  }

  function field(label, control) {
    const wrapper = el('label', label, { class: 'quiz-field' });
    wrapper.append(control);
    return wrapper;
  }

  function prompt(text, tag = 'h2') {
    const node = el(tag, '', { class: 'play-prompt' });
    // Only ruby and its annotation are interpreted. All authored strings become text nodes.
    let offset = 0;
    for (const match of text.matchAll(/<ruby>([^<>]+)<rt>([^<>]+)<\/rt><\/ruby>|([^\s{}|]+)\{([^{}]+)\}/gu)) {
      node.append(document.createTextNode(text.slice(offset, match.index)));
      const ruby = el('ruby', match[1] || match[3]);
      ruby.append(el('rt', match[2] || match[4]));
      node.append(ruby);
      offset = match.index + match[0].length;
    }
    node.append(document.createTextNode(text.slice(offset)));
    return node;
  }

  function panel(title, ...children) {
    return group('quiz-card play-screen', el('h2', title), ...children);
  }

  async function api(values, authorization) {
    const response = await fetch('/api/sensei', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) },
      body: JSON.stringify(values)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  }

  function readToken(key) {
    try {
      const token = localStorage.getItem(key);
      if (token) return token;
      const value = crypto.randomUUID();
      localStorage.setItem(key, value);
      return value;
    } catch {
      return crypto.randomUUID();
    }
  }

  function displayOption(option) {
    return option.position === 0 ? quiz('true') : option.position === 1 ? quiz('false') : option.text;
  }

  function shareDetails(pin, large = false) {
    const url = new URL('/sensei-join.html', location.origin);
    url.searchParams.set('pin', pin);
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
          try { localStorage.setItem('sensei-host:' + pin, token); } catch { /* Keep the current session usable. */ }
          play(root, { pin, token, host: true, back });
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

  function revealCard(item) {
    const answer = displayOption(item.answer);
    return group('quiz-entry play-reveal', prompt(item.prompt, 'h3'),
      ...(answer ? [el('strong', t('correctAnswer') + ' ' + answer)] : []),
      ...(item.correct === null ? [] : [el('p', item.correct ? t('correct') : t('incorrect'))]),
      ...(item.explanation ? [el('p', item.explanation)] : []));
  }

  function play(root, initial = {}) {
    let pin = initial.pin || new URL(location.href).searchParams.get('pin') || '';
    let token = initial.token || readToken('sensei-player:' + pin);
    let state;
    let signature = '';
    let timeout;
    let stopped = false;
    let inFlight;
    let joinTitle;
    let busy = false;
    let countdown;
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

    function join() {
      if (joinTitle?.isConnected) {
        joinTitle.textContent = state?.title || t('join');
        return;
      }
      const form = el('form', '', { class: 'quiz-entry' });
      const code = el('input', '', { required: '', maxlength: 6, pattern: '[0-9]{6}', inputmode: 'numeric', autocomplete: 'off' });
      code.value = /^\d{6}$/.test(pin) ? pin : '';
      const nickname = el('input', '', { required: '', maxlength: 40, autocomplete: 'nickname' });
      const start = el('button', t('join'), { class: 'quiz-button primary', type: 'submit' });
      form.append(field(t('pin'), code), field(t('nickname'), nickname), start, notice);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        pin = code.value;
        token = readToken('sensei-player:' + pin);
        start.disabled = true;
        await command('join', { nickname: nickname.value });
        start.disabled = false;
        if (state?.joined) {
          const url = new URL(location.href);
          url.searchParams.set('pin', pin);
          history.replaceState(null, '', url);
        }
      });
      const screen = panel(state?.title || t('join'), form);
      joinTitle = screen.querySelector('h2');
      root.replaceChildren(screen);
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
      const submit = answer => command('answer', { index, answer });
      if (q.type !== 'fill_blank') {
        body.append(group('play-options', ...q.options.map(option => button(displayOption(option), () => submit(option.id)))));
        return body;
      }
      const form = el('form', '', { class: 'play-options' });
      const input = el('input', '', { maxlength: 500, autocomplete: 'off', required: '' });
      const submitButton = el('button', t('submit'), { class: 'quiz-button primary', type: 'submit' });
      const label = field(t('answer'), input);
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

    function rankings(podium) {
      const list = el('ol', '', { class: podium ? 'play-podium' : 'play-ranks' });
      for (const rank of state.ranks) {
        const entry = el('li');
        entry.append(el('span', number(rank.rank)), el('strong', rank.nickname), el('span', number(rank.score)));
        list.append(entry);
      }
      const area = group('quiz-entry', el('h3', t(podium ? 'podium' : 'leaderboard')), list);
      if (state.ownRank) area.append(el('p', t('yourRank') + ' #' + number(state.ownRank)));
      if (podium) {
        const confetti = el('div', '', { class: 'play-confetti', 'aria-hidden': 'true' });
        for (let i = 0; i < 12; i++) {
          const piece = el('i');
          piece.style.setProperty('--angle', (i * 30) + 'deg');
          confetti.append(piece);
        }
        area.append(confetti);
      }
      return area;
    }

    function render() {
      countdown = null;
      if (!state || (!host && !state.joined)) { join(); return; }
      let body;
      if (state.phase === 'lobby') {
        const lobby = [el('h3', t('lobby'))];
        if (host) {
          lobby.push(shareDetails(pin, true), el('strong', sensei('students') + ' · ' + number(state.players.length)));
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
        body = panel(t('correctAnswer'), revealCard(state.reveal), rankings(false));
        if (host) body.append(button(t(state.index + 1 === state.count ? 'finish' : 'next'), () => command('next', { index: state.index }), true));
      } else {
        body = panel(t('finished'));
        if (state.result) body.append(el('p', t('score') + ' · ' + number(state.result.score) + ' / ' + number(state.result.possible), { class: 'play-score' }));
        if (state.mode === 'live') body.append(rankings(true));
        if (state.review) body.append(...state.review.map(revealCard));
      }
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
    if (/^\d{6}$/.test(pin)) send('state');
    if (!host) window.addEventListener('aponar:languagechange', render);
  }

  async function results(root, row, back) {
    root.replaceChildren(panel(sensei('results'), el('p', sensei('loading'))));
    const done = button(t('back'), back);
    try {
      const { data, error } = await window.AN.sb.from('sensei_sessions')
        .select('mode,sensei_attempts(nickname,score,possible,completed_at,elapsed_ms,questions)')
        .eq('quiz_id', row.id);
      if (error) throw error;
      const attempts = (data || []).flatMap(session => (session.sensei_attempts || [])
        .map(attempt => ({ ...attempt, mode: session.mode, percent: attempt.possible ? attempt.score / attempt.possible : null })));
      const rates = new Map();
      for (const attempt of attempts) for (const question of attempt.questions) {
        if (question.correct === null) continue;
        const key = JSON.stringify([question.id, question.prompt]);
        const rate = rates.get(key) || { prompt: question.prompt, correct: 0, total: 0 };
        rate.correct += Number(question.correct);
        rate.total++;
        rates.set(key, rate);
      }
      const sort = el('select');
      const columns = ['nickname', 'score', 'percent', 'time', 'date', 'mode'];
      const fields = ['nickname', 'score', 'percent', 'elapsed_ms', 'completed_at', 'mode'];
      for (const key of columns) sort.append(el('option', t(key), { value: key }));
      sort.value = 'date';
      const percent = new Intl.NumberFormat(i18n.getLanguage(), { style: 'percent', maximumFractionDigits: 1 });
      const date = new Intl.DateTimeFormat(i18n.getLanguage(), { dateStyle: 'medium', timeStyle: 'short' });
      const cards = group('quiz-cards');
      function draw() {
        const key = fields[columns.indexOf(sort.value)];
        attempts.sort((a, b) => {
          if (key === 'completed_at') return b[key].localeCompare(a[key]);
          if (typeof a[key] === 'string') return a[key].localeCompare(b[key]);
          return (b[key] ?? -1) - (a[key] ?? -1);
        });
        cards.replaceChildren(...attempts.map(attempt => {
          const metrics = el('dl', '', { class: 'play-metrics' });
          const values = [
            number(attempt.score) + ' / ' + number(attempt.possible),
            attempt.percent === null ? '—' : percent.format(attempt.percent),
            new Intl.NumberFormat(i18n.getLanguage(), { style: 'unit', unit: 'second' }).format(Math.round(attempt.elapsed_ms / 1000)),
            date.format(new Date(attempt.completed_at)), t(attempt.mode)
          ];
          for (const [index, key] of columns.slice(1).entries()) {
            metrics.append(group('quiz-stat', el('dt', t(key)), el('dd', values[index])));
          }
          return group('quiz-entry', el('h3', attempt.nickname), metrics);
        }));
      }
      sort.addEventListener('change', draw);
      draw();
      const area = panel(sensei('results'), el('h3', row.title), field(t('sort'), sort), cards);
      if (!attempts.length) area.append(el('p', t('empty')));
      if (rates.size) area.append(el('h3', t('rates')),
        ...[...rates.values()].map(rate => group('quiz-entry', prompt(rate.prompt, 'p'),
          el('strong', percent.format(rate.correct / rate.total) + ' · ' + number(rate.correct) + ' / ' + number(rate.total)))));
      area.append(done);
      root.replaceChildren(area);
    } catch {
      root.replaceChildren(panel(sensei('results'), el('p', sensei('error')), button(sensei('retry'), () => results(root, row, back)), done));
    }
  }

  window.ANSenseiPlay = { share, results };
  const guest = document.getElementById('senseiPlay');
  if (guest) play(guest);
})();
