import { el, group, prompt, displayOption } from './sensei-play-shared.js';

export function revealCard(item, t, quiz) {
  const answer = displayOption(item.answer, quiz);
  return group('quiz-entry play-reveal', prompt(item.prompt, 'h3'),
    ...(answer ? [el('strong', t('correctAnswer') + ' ' + answer)] : []),
    ...(item.correct === null ? [] : [el('p', item.correct ? t('correct') : t('incorrect'))]),
    ...(item.explanation ? [el('p', item.explanation)] : []));
}
