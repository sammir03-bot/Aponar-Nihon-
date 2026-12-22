import { el, group, button, field, prompt, panel } from './sensei-play-shared.js';

export async function results(root, row, back, i18n) {
  const t = key => i18n.t('play.' + key);
  const sensei = key => i18n.t('sensei.' + key);
  const number = value => new Intl.NumberFormat(i18n.getLanguage()).format(value);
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
    const polls = new Map();
    for (const attempt of attempts) for (const question of attempt.questions) {
      if (question.correct === null) {
        if (question.response) {
          const key = JSON.stringify([question.id, question.prompt, question.type]);
          const poll = polls.get(key) || { prompt: question.prompt, type: question.type || 'poll', responses: [] };
          poll.responses.push({ nickname: attempt.nickname, value: question.response, labels: question.labels });
          polls.set(key, poll);
        }
        continue;
      }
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
    const cards = group('quiz-cards report-attempts');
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
        const card = group('quiz-entry', el('h3', attempt.nickname), metrics);
        // Report flag: under half the possible score = needs support.
        if (attempt.percent !== null && attempt.percent < 0.5) {
          card.append(el('span', t('needsSupport'), { class: 'report-flag' }));
        }
        if (attempt.percent !== null) {
          card.append(el('meter', '', { class: 'play-rate-meter', min: 0, max: 1,
            value: attempt.percent, 'aria-hidden': 'true' }));
        }
        return card;
      }));
    }
    sort.addEventListener('change', draw);
    draw();
    const area = panel(sensei('results'), group('quiz-toolbar', el('h3', row.title), done));
    area.classList.add('quiz-report');
    if (!attempts.length) area.append(el('p', t('empty'), { class: 'studio-start' }));
    else {
      // Count attempts, not nicknames. Ungraded attempts have no percentage.
      const scored = attempts.filter(a => a.percent !== null);
      const average = scored.reduce((sum, a) => sum + a.percent, 0) / Math.max(1, scored.length);
      const best = scored.reduce((max, a) => Math.max(max, a.percent), 0);
      const summary = el('dl', '', { class: 'report-summary' });
      for (const [label, value] of [
        [i18n.t('quiz.attemptCount'), number(attempts.length)],
        [t('average'), scored.length ? percent.format(average) : '—'],
        [t('bestScore'), scored.length ? percent.format(best) : '—']
      ]) summary.append(group('library-metric', el('dt', label), el('dd', value)));
      area.append(summary);
    }
    if (rates.size) {
      const chart = group('report-chart');
      for (const [index, rate] of [...rates.values()].entries()) {
        const line = group('report-rate', el('span', number(index + 1)), prompt(rate.prompt, 'p'),
          el('strong', percent.format(rate.correct / rate.total) + ' · ' + number(rate.correct) + ' / ' + number(rate.total)),
          el('meter', '', { class: 'play-rate-meter', min: 0, max: rate.total, value: rate.correct, 'aria-hidden': 'true' }));
        // Report flag: under half correct (2+ answers) = difficult question.
        if (rate.total >= 2 && rate.correct / rate.total < 0.5) {
          line.append(el('span', t('difficultQuestion'), { class: 'report-flag' }));
        }
        chart.append(line);
      }
      area.append(el('h3', t('rates')), chart);
    }
    if (attempts.length) area.append(field(t('sort'), sort), cards);
    if (polls.size) {
      area.append(el('h3', t('pollResults')));
      for (const poll of polls.values()) {
        const card = group('quiz-entry', prompt(poll.prompt, 'p'),
          el('p', t('responses') + ' · ' + number(poll.responses.length), { class: 'poll-hint' }));
        if (poll.type === 'word_cloud') {
          const counts = new Map();
          for (const { value } of poll.responses) {
            const entry = counts.get(value.toLowerCase()) || { text: value, count: 0 };
            entry.count++; counts.set(value.toLowerCase(), entry);
          }
          const cloud = group('poll-cloud');
          const max = Math.max(...[...counts.values()].map(word => word.count));
          for (const word of [...counts.values()].sort((x, y) => y.count - x.count)) {
            const chip = el('span', word.text, { class: 'poll-word' });
            chip.style.fontSize = (0.95 + 1.5 * (word.count / max)).toFixed(2) + 'rem';
            cloud.append(chip);
          }
          card.append(cloud);
        } else if (poll.type === 'scale') {
          const values = poll.responses.map(({ value }) => Number(value)).filter(value => value >= 1 && value <= 10);
          card.append(el('strong', t('average') + ' · ' +
            new Intl.NumberFormat(i18n.getLanguage(), { maximumFractionDigits: 1 })
              .format(values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)) + ' / 10'));
        } else if (poll.type === 'ranking') {
          card.append(el('p', t('rankingNote'), { class: 'poll-hint' }),
            ...poll.responses.map(({ nickname, value, labels }) =>
              el('p', nickname + ' · ' + (labels?.join(' → ') || value.split(',').length + ' ' + t('itemsRanked')))));
        } else {
          card.append(group('poll-answers', ...poll.responses.map(({ nickname, value, labels }) =>
            group('poll-answer-card', el('p', labels?.[0] ?? value), el('small', nickname)))));
        }
        area.append(card);
      }
    }
    area.append(group('quiz-actions',
      button(t('assignments'), () => window.ANSenseiPlay.assign(root, row, back))));
    root.replaceChildren(area);
  } catch {
    root.replaceChildren(panel(sensei('results'), el('p', sensei('error')), button(sensei('retry'), () => results(root, row, back, i18n)), done));
  }
}
