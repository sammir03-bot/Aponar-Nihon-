export interface Question {
  id: string;
  question_text: string;
  question_type: 'mcq' | 'multi_select' | 'true_false' | 'poll' | 'fill_blank' | 'word_cloud' | 'open_ended' | 'ranking' | 'scale';
  explanation: string | null;
  points: number;
  sort_order: number;
  time_limit_sec: number | null;
  word_bank_tiles: boolean;
  media_path: string | null;
  question_options: { id: string; option_text: string; sort_order: number }[];
  question_answer_keys: {
    correct_option_id: string | null;
    // Multi-select answer key. Older rows only carry correct_option_id;
    // correctOptionIds() below treats that as a one-element set, so
    // pre-migration quizzes keep grading exactly as before.
    correct_option_ids?: string[] | null;
    answer_text: string | null;
    accepted_alternatives: string[];
  } | null;
}

function kana(value: string) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, '')
    .replace(/[ァ-ヶ]/gu, character => String.fromCharCode(character.charCodeAt(0) - 0x60));
}

export function matchesFill(response: string, expected: string) {
  const actual = kana(response);
  const answer = kana(expected);
  if (!actual || !answer) return false;
  if (actual === answer) return true;
  // Allow a trailing okurigana suffix to be omitted or shortened when the kanji stem matches.
  const split = (text: string) => text.match(/^(.*\p{Script=Han})([ぁ-ゖ]*)$/u);
  const a = split(actual);
  const b = split(answer);
  return Boolean(a && b && a[1] === b[1] && (a[2].startsWith(b[2]) || b[2].startsWith(a[2])));
}

export const UNGRADED = new Set(['poll', 'word_cloud', 'open_ended', 'ranking', 'scale']);

// The correct option set for choice questions, in option order. Only ids
// that still exist as options count, so a stale key can never make a
// question unanswerable.
export function correctOptionIds(question: Question): string[] {
  const key = question.question_answer_keys;
  if (!key) return [];
  const wanted = new Set(
    Array.isArray(key.correct_option_ids) && key.correct_option_ids.length
      ? key.correct_option_ids
      : key.correct_option_id ? [key.correct_option_id] : []);
  return [...question.question_options]
    .sort((a, b) => a.sort_order - b.sort_order)
    .filter(option => wanted.has(option.id))
    .map(option => option.id);
}

// Fraction of the question's points earned, 0..1. Single-answer types are
// all-or-nothing as before. Multi-select earns partial credit:
//   max(0, (correct picks - wrong picks) / total correct)
// so picking everything can never earn full points (wrong picks cancel
// right ones), extra guesses are penalised, and only the exact correct
// set earns 1. The speed bonus scales this fraction (sensei-room.ts).
export function gradeFraction(question: Question, response: string | null): number {
  const key = question.question_answer_keys;
  if (response === null || !key || UNGRADED.has(question.question_type)) return 0;
  if (question.question_type === 'fill_blank') {
    return [key.answer_text || '', ...key.accepted_alternatives]
      .some(answer => matchesFill(response, answer)) ? 1 : 0;
  }
  const correct = correctOptionIds(question);
  if (!correct.length) return 0;
  if (question.question_type !== 'multi_select') {
    return response === correct[0] ? 1 : 0;
  }
  const picked = new Set(response.split(',').filter(Boolean));
  if (!picked.size) return 0;
  let hits = 0;
  let wrong = 0;
  for (const id of picked) {
    if (correct.includes(id)) hits++;
    else wrong++;
  }
  return Math.max(0, (hits - wrong) / correct.length);
}

// "Correct" (streaks, correct-rate reports, practice retry) means the exact
// answer: for multi-select, the full correct set with no wrong picks.
export function grade(question: Question, response: string | null) {
  return gradeFraction(question, response) === 1;
}

export function earnedPoints(question: Question, response: string | null) {
  return Math.round(question.points * gradeFraction(question, response));
}

export function answerLabel(question: Question) {
  const key = question.question_answer_keys;
  if (key?.answer_text) return { text: key.answer_text, position: null };
  const correct = new Set(correctOptionIds(question));
  const options = [...question.question_options]
    .sort((a, b) => a.sort_order - b.sort_order)
    .filter(option => correct.has(option.id));
  return {
    text: options.map(option => option.option_text).join(' + '),
    position: question.question_type === 'true_false' ? options[0]?.sort_order ?? null : null
  };
}

export function shuffle<T>(items: T[], seed: number) {
  const shuffled = [...items];
  seed ||= 1;
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const swap = (seed >>> 0) % (i + 1);
    [shuffled[i], shuffled[swap]] = [shuffled[swap], shuffled[i]];
  }
  return shuffled;
}
