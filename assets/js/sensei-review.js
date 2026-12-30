import { el, group, prompt, rich, displayOption } from './sensei-play-shared.js';

function aggregateView(item, t, number, quiz) {
  const data = item.aggregate;
  if (!data || !data.total) return null;
  const area = group('poll-aggregate', el('p', t('responses') + ' · ' + number(data.total), { class: 'poll-hint' }));
  if (data.kind === 'word_cloud') {
    const cloud = group('poll-cloud');
    const max = Math.max(...data.words.map(word => word.count));
    for (const word of data.words) {
      const chip = el('span', word.text, { class: 'poll-word' });
      chip.style.fontSize = (0.95 + 1.5 * (word.count / max)).toFixed(2) + 'rem';
      chip.title = number(word.count);
      cloud.append(chip);
    }
    area.append(cloud);
  } else if (data.kind === 'open_ended') {
    area.append(group('poll-answers', ...data.answers.map(answer =>
      group('poll-answer-card', el('p', answer.text), el('small', answer.nickname)))));
  } else if (data.kind === 'ranking') {
    area.append(group('poll-bars', ...data.items.map((entry, i) =>
      group('poll-bar-row', el('span', number(i + 1) + '. ' + entry.text),
        el('strong', entry.average === null ? '—' : t('averageRank') + ' ' +
          new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(entry.average))))));
  } else if (data.kind === 'scale') {
    const max = Math.max(1, ...data.distribution);
    area.append(el('strong', t('average') + ' · ' +
      new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(data.average ?? 0) + ' / 10'),
      group('poll-bars', ...data.distribution.map((count, i) => {
        const bar = el('span', '', { class: 'poll-bar-fill' });
        bar.style.width = Math.round(count / max * 100) + '%';
        return group('poll-bar-row', el('span', String(i + 1)),
          group('poll-bar-track', bar), el('strong', number(count)));
      })));
  } else if (['poll', 'mcq', 'multi_select', 'true_false'].includes(data.kind)) {
    const max = Math.max(1, ...data.items.map(entry => entry.count));
    area.append(group('poll-bars', ...data.items.map(entry => {
      const bar = el('span', '', { class: 'poll-bar-fill' });
      bar.style.width = Math.round(entry.count / max * 100) + '%';
      const label = el('span', entry.correct ? '✓ ' : '');
      label.append(rich(displayOption(entry, quiz)));
      const row = group('poll-bar-row' + (entry.correct ? ' poll-bar-correct' : ''),
        label,
        group('poll-bar-track', bar), el('strong', number(entry.count)));
      return row;
    })));
  }
  return area;
}

// PR2 sequenced reveal (live): chart first (~0.9s), then the correct
// highlight + answer line, then explanation. The feedback card with the
// big Correct/Wrong word slides in from sensei-game.js. Non-sequenced
// (finished review, projector, self-paced) keeps the plain document.
export function revealCard(item, t, quiz, { sequenced = false } = {}) {
  const answer = item.answer && displayOption(item.answer, quiz);
  const number = value => new Intl.NumberFormat().format(value);
  const aggregate = aggregateView(item, t, number, quiz);
  if (aggregate && sequenced) aggregate.classList.add('reveal-seq-1');
  const answerLine = answer ? (() => {
    const line = el('strong', t('correctAnswer') + ' ',
      sequenced ? { class: 'reveal-seq-2' } : {});
    line.append(rich(answer));
    return line;
  })() : null;
  const explanation = item.explanation ? prompt(item.explanation, 'p') : null;
  if (explanation && sequenced) explanation.classList.add('reveal-seq-3');
  return group('quiz-entry play-reveal' + (sequenced ? ' reveal-sequenced' : ''),
    prompt(item.prompt, 'h3'),
    ...(item.media ? [el('img', '', { src: item.media, alt: t('questionImage'), class: 'play-question-image', loading: 'lazy', referrerpolicy: 'no-referrer' })] : []),
    ...(sequenced
      ? [...(aggregate ? [aggregate] : []), ...(answerLine ? [answerLine] : [])]
      : [...(answerLine ? [answerLine] : []), ...(aggregate ? [aggregate] : [])]),
    ...(item.response && item.type !== 'open_ended'
      ? [el('p', t('yourResponse') + ' · ' + item.response +
          (item.correct === true ? ' ✓' : item.correct === false ? ' ✗' : ''),
          sequenced ? { class: 'reveal-seq-2' } : {})] : []),
    ...(sequenced || item.correct === null ? [] : [el('p', item.correct ? t('correct')
      : item.partial ? t('partial') : t('incorrect'))]),
    ...(explanation ? [explanation] : []));
}
