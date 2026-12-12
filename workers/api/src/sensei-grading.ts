export interface Question {
  id: string;
  question_text: string;
  question_type: 'mcq' | 'true_false' | 'poll' | 'fill_blank' | 'word_cloud' | 'open_ended' | 'ranking' | 'scale';
  explanation: string | null;
  points: number;
  sort_order: number;
  time_limit_sec: number | null;
  word_bank_tiles: boolean;
  media_path: string | null;
  question_options: { id: string; option_text: string; sort_order: number }[];
  question_answer_keys: { correct_option_id: string | null; answer_text: string | null; accepted_alternatives: string[] } | null;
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

export function grade(question: Question, response: string | null) {
  const key = question.question_answer_keys;
  if (response === null || !key) return false;
  if (question.question_type !== 'fill_blank') return response === key.correct_option_id;
  return [key.answer_text || '', ...key.accepted_alternatives].some(answer => matchesFill(response, answer));
}

export function answerLabel(question: Question) {
  const key = question.question_answer_keys;
  const option = question.question_options.find(item => item.id === key?.correct_option_id);
  return { text: key?.answer_text ?? option?.option_text ?? '', position: question.question_type === 'true_false' ? option?.sort_order ?? null : null };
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
