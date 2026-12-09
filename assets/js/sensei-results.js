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
        el('strong', percent.format(rate.correct / rate.total) + ' · ' + number(rate.correct) + ' / ' + number(rate.total)),
        el('meter', '', { class: 'play-rate-meter', min: '0', max: rate.total, value: rate.correct, 'aria-hidden': 'true' }))));
    area.append(done);
    root.replaceChildren(area);
  } catch {
    root.replaceChildren(panel(sensei('results'), el('p', sensei('error')), button(sensei('retry'), () => results(root, row, back)), done));
  }
}
