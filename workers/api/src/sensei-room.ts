import { DurableObject } from 'cloudflare:workers';
import { answerLabel, correctOptionIds, earnedPoints, grade, gradeFraction, shuffle, UNGRADED, type Question } from './sensei-grading';

const SUPABASE = 'https://xgudgxnkolpqfovfmijl.supabase.co';
const KEY = 'sb_publishable_b9WQvx81-1YVhMFiI7T5XA_KE1mAbhd';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const response = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
});
const fail = (error: string, status = 400) => response({ error }, status);

function database(path: string, auth?: string, body?: unknown) {
  return fetch(SUPABASE + '/rest/v1/' + path, {
    headers: { apikey: KEY, ...(auth ? { authorization: auth } : {}), 'content-type': 'application/json' },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {})
  });
}

type Phase = 'lobby' | 'getready' | 'reading' | 'question' | 'reveal' | 'intermission' | 'finished';
type Command = { action: string; pin: string; token: string; nickname?: string; answer?: string | null;
  index?: number; player?: string; quiz?: string; mode?: string; timed?: boolean; deadline?: string | null;
  text?: string; qa?: string; teams?: number; auto?: boolean; speed?: boolean; hideAnswer?: boolean;
  projector?: boolean; randomize?: boolean; assignment?: string;
  // Only populated after Auth verification.
  studentId?: string };

interface Player {
  id: string;
  nickname: string;
  started: number;
  index: number;
  ends: number | null;
  finished: number | null;
  answers: (string | null)[];
  bonuses: number[];
  retries: Record<number, boolean>;
  team: number | null;
  seed: number;
  studentId: string | null;
  priorAttempts: number;
  lastSeen: number;
  // R20: self-paced question index awaiting its feedback Next tap.
  feedback: number | null;
}
interface Attempt {
  id: string;
  nickname: string;
  score: number;
  possible: number;
  elapsed_ms: number;
  completed_at: string;
  student_id: string | null;
  questions: { id: string; prompt: string; type: string; correct: boolean | null; partial?: boolean; response?: string; labels?: string[] }[];
}
interface Room {
  id: string;
  secret: string;
  host: string;
  title: string;
  questions: Question[];
  mode: 'self' | 'live';
  timed: boolean;
  deadline: number | null;
  phase: Phase;
  started: number | null;
  index: number;
  ends: number | null;
  locked: boolean;
  players: Record<string, Player>;
  removed: string[];
  pending: Attempt[];
  finishPending: boolean;
  qa: { id: string; playerId: string; nickname: string; text: string; shown: boolean; at: number }[];
  teams: number;
  auto: boolean;
  speed: boolean;
  hideAnswer: boolean;
  paused: boolean;
  remaining: number | null;
  projector: boolean;
  // Opt-in live answer shuffle (default off); optional for older rooms.
  randomize?: boolean;
  answerStarted: number | null;
  // PR1: host heartbeat for teacher-reconnecting state; reading beat length
  // so clients can draw an honest progress bar.
  hostSeen?: number;
  readingMs?: number;
  assignment: { id: string; title: string; maxAttempts: number | null; showAfter: boolean } | null;
}

const validMedia = (value: unknown): string | null =>
  typeof value === 'string' && value.length <= 2048 && /^https:\/\/[^\s]+$/.test(value) ? value : null;

// Freeze speed points at submission so a later pause cannot change the score.
function speedPoints(room: Room, index: number, answer: string, now: number) {
  const q = room.questions[index];
  // Multi-select partial credit scales with speed exactly like a full
  // answer: fraction first, then the same instant-full / buzzer-half curve.
  const fraction = gradeFraction(q, answer);
  if (UNGRADED.has(q.question_type) || !fraction) return 0;
  const duration = (q.time_limit_sec ?? 30) * 1000;
  // R19: elapsed from options appearing (end of reading), so reading
  // time never costs points. Instant ~= full, buzzer ~= half.
  const elapsed = Math.min(duration, Math.max(0, now - (room.answerStarted ?? (room.ends! - duration))));
  // Kahoot-logic floor: answering within half a second earns full points.
  if (elapsed < 500) return Math.round(q.points * fraction);
  return Math.round(q.points * fraction * (1 - 0.5 * elapsed / duration));
}

// Points this player actually earned on one question: the frozen speed
// value when speed mode ran, otherwise the (possibly partial) base value.
function earnedFor(room: Room, player: Player, index: number) {
  const q = room.questions[index];
  if (!q || UNGRADED.has(q.question_type)) return 0;
  return player.bonuses?.[index] ?? earnedPoints(q, player.answers[index] ?? null);
}

function score(room: Room, player: Player) {
  return room.questions.reduce((sum, q, i) => {
    if (UNGRADED.has(q.question_type)) return sum;
    return sum + earnedFor(room, player, i);
  }, 0);
}

function summarize(room: Room, player: Player, finished: number): Attempt {
  const questions = room.questions.map((q, i) => ({
    id: q.id, prompt: q.question_text, type: q.question_type,
    correct: UNGRADED.has(q.question_type) ? null : grade(q, player.answers[i] ?? null),
    ...(q.question_type === 'multi_select' && !grade(q, player.answers[i] ?? null) &&
        gradeFraction(q, player.answers[i] ?? null) > 0 ? { partial: true } : {}),
    // Only polls need a stored response. Snapshot labels so later quiz edits
    // cannot change the meaning of previous rankings or votes.
    ...(UNGRADED.has(q.question_type) && player.answers[i] ? {
      response: player.answers[i]!,
      labels: selectedLabels(q, player.answers[i]!)
    } : {})
  }));
  return {
    id: player.id, nickname: player.nickname,
    score: score(room, player),
    possible: room.questions.reduce((sum, q) => sum + q.points, 0),
    elapsed_ms: finished - (room.started ?? player.started),
    completed_at: new Date(finished).toISOString(), student_id: player.studentId ?? null, questions
  };
}

function publicQuestion(q: Question, i: number, player?: Player, tilesOnly = false, shuffleOptions = false) {
  const seed = player ? player.seed ^ Math.imul(i + 1, 0x9e3779b9) : 0;
  // Projector mode: student phones get bare answer tiles in the same order
  // the big screen shows (no per-player shuffle, no prompt/option text).
  // Live class: every phone shows options in the same order, so the colour/
  // shape a sensei names ("the red one") matches on all screens. Self-paced
  // keeps the per-student shuffle.
  const options = player && !tilesOnly && shuffleOptions
    ? shuffle(q.question_options, seed)
    : [...q.question_options].sort((a, b) => a.sort_order - b.sort_order);
  return {
    type: q.question_type, prompt: tilesOnly ? '' : q.question_text,
    media: tilesOnly ? null : validMedia(q.media_path),
    options: options.map(option => tilesOnly ? { id: option.id } : ({
      id: option.id, text: option.option_text,
      ...(q.question_type === 'true_false' ? { position: option.sort_order } : {})
    })),
    tiles: q.word_bank_tiles && player
      ? shuffle([...(q.question_answer_keys?.answer_text || '')].filter(tile => !/\s/u.test(tile)).concat('か', 'る'), seed)
      : [],
    seconds: q.time_limit_sec ?? 30
  };
}

function selectedLabels(q: Question, value: string) {
  if (!['ranking', 'poll', 'multi_select'].includes(q.question_type)) return undefined;
  return value.split(',').map(id => q.question_options.find(option => option.id === id)?.option_text ?? '');
}

function aggregate(room: Room, q: Question, index: number, viewer?: Player, markCorrect = false) {
  // Only the host may see classmates' free text. Self-paced reviews are individual.
  const personal = room.mode === 'self' || q.question_type === 'open_ended' || q.question_type === 'word_cloud';
  const participants = viewer && personal ? [viewer] : Object.values(room.players);
  const answers = participants
    .map(p => ({ nickname: p.nickname, value: p.answers[index] ?? null }))
    .filter((a): a is { nickname: string; value: string } => a.value !== null && a.value !== '');
  const total = answers.length;
  if (q.question_type === 'word_cloud') {
    const counts = new Map<string, { text: string; count: number }>();
    for (const { value } of answers) {
      const key = value.toLowerCase();
      const entry = counts.get(key) || { text: value, count: 0 };
      entry.count++;
      counts.set(key, entry);
    }
    return { kind: q.question_type, total,
      words: [...counts.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text)).slice(0, 60) };
  }
  if (q.question_type === 'open_ended') {
    return { kind: q.question_type, total,
      answers: answers.slice(0, 100).map(({ nickname, value }) => ({ nickname, text: value })) };
  }
  if (q.question_type === 'ranking') {
    const items = q.question_options.map(option => {
      const ranks = answers.map(({ value }) => value.split(',').indexOf(option.id) + 1).filter(rank => rank > 0);
      return { text: option.option_text, count: ranks.length,
        average: ranks.length ? ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length : null };
    }).sort((a, b) => (a.average ?? 99) - (b.average ?? 99));
    return { kind: q.question_type, total, items };
  }
  if (q.question_type === 'scale') {
    const values = answers.map(({ value }) => Number(value)).filter(value => value >= 1 && value <= 10);
    const distribution = Array.from({ length: 10 }, (_, i) => values.filter(value => value === i + 1).length);
    return { kind: q.question_type, total: values.length, distribution,
      average: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null };
  }
  if (['poll', 'mcq', 'multi_select', 'true_false'].includes(q.question_type)) {
    const correct = new Set(correctOptionIds(q));
    return { kind: q.question_type, total, items: q.question_options.map(option => ({
      text: option.option_text,
      // Multi-select: count every student who picked this option.
      count: answers.filter(({ value }) => value.split(',').includes(option.id)).length,
      // Correct flag only ever set on the reveal payload (never hidden mode).
      ...(markCorrect && q.question_type !== 'poll' &&
        correct.has(option.id) ? { correct: true } : {}),
      ...(q.question_type === 'true_false' ? { position: option.sort_order } : {}) })) };
  }
  return undefined;
}

function plainText(value: unknown, limit: number): string | undefined {
  // Check before normalization. PostgreSQL jsonb cannot store NUL or unpaired surrogates.
  if (typeof value !== 'string' || [...value].length > limit ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Cs}\u202a-\u202e\u2066-\u2069]|<\s*[!/?a-z][^>]*>/iu.test(value)) return;
  const text = value.trim().replace(/\s+/gu, ' ');
  return /[^\s\p{Cf}\p{M}]/u.test(text) ? text : undefined;
}

function validAnswer(q: Question, answer: unknown): string | undefined {
  if (typeof answer !== 'string') return;
  if (q.question_type === 'word_cloud') return plainText(answer, 40);
  if (q.question_type === 'open_ended') return plainText(answer, 300);
  if (q.question_type === 'scale') return /^(?:[1-9]|10)$/.test(answer) ? answer : undefined;
  if (q.question_type === 'ranking') {
    const ids = answer.split(',');
    const options = q.question_options;
    return options.length >= 2 && options.length <= 6 && ids.length === options.length &&
      new Set(ids).size === ids.length && ids.every(id => options.some(o => o.id === id)) ? answer : undefined;
  }
  if (q.question_type === 'multi_select') {
    // Comma-joined option ids, at least one pick, no duplicates, every id
    // a real option of this question. Picking everything is allowed but
    // the wrong picks cancel the right ones in grading.
    const ids = answer.split(',');
    return ids.length >= 1 && ids.length <= q.question_options.length &&
      new Set(ids).size === ids.length &&
      ids.every(id => q.question_options.some(o => o.id === id)) ? answer : undefined;
  }
  if (q.question_type === 'fill_blank') return answer.length <= 500 && answer.trim() ? answer : undefined;
  return q.question_options.some(option => option.id === answer) ? answer : undefined;
}

function revealed(room: Room, q: Question, index: number, viewer?: Player, showAnswer = false) {
  const answer = viewer?.answers[index] ?? null;
  const poll = UNGRADED.has(q.question_type);
  const hidden = !poll && room.hideAnswer && room.phase !== 'finished';
  const ownLabel = answer ? (selectedLabels(q, answer)?.join(q.question_type === 'multi_select' ? ' + ' : ' → ') ??
    q.question_options.find(option => option.id === answer)?.option_text ?? answer) : undefined;
  return {
    prompt: q.question_text, type: q.question_type, media: validMedia(q.media_path), hidden,
    // R11: at reveal the student learns which answer was correct.
    // Finished review keeps its previous no-label guarantee.
    ...(!poll && !hidden && (room.phase === 'reveal' || showAnswer || !viewer)
      ? { answer: answerLabel(q), explanation: q.explanation } : {}),
    correct: poll || !viewer || hidden ? null : grade(q, answer),
    // Partial multi-select credit is named, never shown as plain wrong.
    partial: !poll && !hidden && viewer && q.question_type === 'multi_select' &&
      !grade(q, answer) && gradeFraction(q, answer) > 0 ? true : undefined,
    response: answer ? ownLabel : undefined,
    aggregate: poll || hidden ||
        (room.phase === 'reveal' && ['mcq', 'multi_select', 'true_false'].includes(q.question_type))
      ? aggregate(room, q, index, viewer, !hidden && !poll && room.phase === 'reveal') : undefined
  };
}

function teamRanks(room: Room) {
  if (!room.teams) return [];
  const groups = new Map<number, { team: number; members: number; total: number }>();
  for (const p of Object.values(room.players)) {
    if (p.team == null) continue;
    const entry = groups.get(p.team) || { team: p.team, members: 0, total: 0 };
    entry.members++;
    entry.total += score(room, p);
    groups.set(p.team, entry);
  }
  // Average per member keeps uneven team sizes fair.
  return [...groups.values()]
    .map(entry => ({ team: entry.team, members: entry.members, score: Math.round(entry.total / entry.members) }))
    .sort((a, b) => b.score - a.score || a.team - b.team)
    .map((entry, i) => ({ ...entry, rank: i + 1 }));
}

function snapshot(room: Room, now: number, player?: Player, host = false) {
  // R20: a self-paced player who just answered sits in a feedback beat
  // (phase 'reveal', timer stopped) until they tap Next.
  const selfFeedback = room.mode === 'self' && player && !player.finished && player.feedback != null
    ? player.feedback : null;
  const index = room.mode === 'self' && player ? selfFeedback ?? player.index : room.index;
  const ends = room.mode === 'self' && player ? selfFeedback !== null ? null : player.ends : room.ends;
  const phase = room.mode === 'self' && player
    ? player.finished ? 'finished' : selfFeedback !== null ? 'reveal' : 'question' : room.phase;
  const question = room.questions[index];
  // A running leaderboard would disclose correctness even in counts-only mode.
  const ranks = (host || player) && (!room.hideAnswer || phase === 'finished') && room.mode === 'live' && ['reveal', 'intermission', 'finished'].includes(phase)
    ? Object.values(room.players).map(p => ({ id: p.id, nickname: p.nickname, score: score(room, p), player: p }))
      .sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname) || a.id.localeCompare(b.id))
      .map((entry, i) => ({ ...entry, rank: i + 1 }))
    : [];
  const ownRank = ranks.find(rank => rank.id === player?.id)?.rank;
  // Premium leaderboard (PR B): previous rank (before the current/last
  // question's points) and current streak per player, so the client can
  // animate movement. Reveal/intermission/finished only — ranks is empty
  // before reveal, so nothing leaks early; hide-answer suppresses ranks.
  const streakOf = (p: Player) => {
    let streak = 0;
    for (let i = Math.min(index, room.questions.length - 1); i >= 0; i--) {
      if (UNGRADED.has(room.questions[i].question_type)) continue;
      if (!grade(room.questions[i], p.answers[i] ?? null)) break;
      streak++;
    }
    return streak;
  };
  const prevOrder = ranks.length ? Object.values(room.players)
    .map(p => ({ id: p.id, nickname: p.nickname,
      total: score(room, p) - earnedFor(room, p, index) }))
    .sort((a, b) => b.total - a.total || a.nickname.localeCompare(b.nickname) || a.id.localeCompare(b.id))
    .map((entry, i) => [entry.id, i + 1] as const) : [];
  const prevRankOf = new Map(prevOrder);
  const prevScoreOf = new Map(ranks.length ? Object.values(room.players)
    .map(p => [p.id, score(room, p) - earnedFor(room, p, index)] as const) : []);
  const stageEntry = (rank: typeof ranks[number]) => ({
    nickname: rank.nickname, rank: rank.rank, score: rank.score,
    // PR2 leaderboard count-up starts from the pre-question score.
    prevScore: prevScoreOf.get(rank.id) ?? rank.score,
    prevRank: prevRankOf.get(rank.id) ?? rank.rank,
    streak: streakOf(rank.player),
    you: rank.id === player?.id
  });
  const ownEntry = ranks.find(rank => rank.id === player?.id);
  // R12 personal feedback, reveal only, suppressed in hide-answer mode.
  let feedback: { pointsEarned: number; streak: number; rank?: number; prevRank?: number; pointsBehind?: number } | undefined;
  if (selfFeedback !== null && player && !UNGRADED.has(question.question_type)) {
    let streak = 0;
    for (let i = index; i >= 0; i--) {
      if (UNGRADED.has(room.questions[i].question_type)) continue;
      if (!grade(room.questions[i], player.answers[i] ?? null)) break;
      streak++;
    }
    feedback = { pointsEarned: earnedPoints(question, player.answers[index] ?? null), streak };
  }
  if (phase === 'reveal' && player && room.mode === 'live' && !room.hideAnswer &&
      !UNGRADED.has(question.question_type)) {
    const earned = earnedFor(room, player, index);
    let streak = 0;
    for (let i = index; i >= 0; i--) {
      if (UNGRADED.has(room.questions[i].question_type)) continue;
      if (!grade(room.questions[i], player.answers[i] ?? null)) break;
      streak++;
    }
    const order = (adjust: boolean) => Object.values(room.players)
      .map(p => ({ id: p.id, nickname: p.nickname,
        total: score(room, p) - (adjust && p.id === player.id ? earned : 0) -
          (adjust && p.id !== player.id ? earnedFor(room, p, index) : 0) }))
      .sort((a, b) => b.total - a.total || a.nickname.localeCompare(b.nickname) || a.id.localeCompare(b.id));
    const totals = order(false);
    const rank = totals.findIndex(entry => entry.id === player.id) + 1;
    feedback = { pointsEarned: earned, streak, rank,
      prevRank: order(true).findIndex(entry => entry.id === player.id) + 1,
      pointsBehind: rank > 1 ? totals[rank - 2].total - totals[rank - 1].total : 0 };
  }
  const tilesOnly = Boolean(room.projector && player && !host &&
    ['mcq', 'multi_select', 'true_false', 'poll'].includes(question.question_type));
  const answersHidden = Boolean(room.assignment?.showAfter && room.deadline && now < room.deadline);
  const possible = room.questions.reduce((sum, q) => sum + q.points, 0);
  const completed = room.assignment && player?.finished && possible
    ? Object.values(room.players).filter(p => p.finished) : [];
  // Host-only live progress: counts and scores, never answers or keys.
  const progress = host && room.mode === 'live' ? Object.values(room.players).map(p => ({
    id: p.id, nickname: p.nickname, team: p.team,
    answered: p.answers.filter(value => value !== null).length,
    currentIndex: phase === 'finished' ? room.questions.length - 1 : room.index,
    score: room.hideAnswer && phase !== 'finished' ? null : score(room, p),
    finished: Boolean(p.finished)
  })) : undefined;
  return {
    title: room.title, mode: room.mode, phase, index, ends, now, count: room.questions.length,
    locked: room.locked, closed: Boolean(room.deadline && now >= room.deadline),
    joined: Boolean(player), answered: player ? player.answers.length > index : false,
    // Lobby roster is public inside the room (R1 lively lobby); player ids
    // stay host-only (needed for remove).
    players: phase === 'lobby' && (host || player)
      ? Object.values(room.players).map(p => host
        ? { id: p.id, nickname: p.nickname, team: p.team, you: p.id === player?.id }
        : { nickname: p.nickname, team: p.team, you: p.id === player?.id })
      : undefined,
    ownNickname: player?.nickname,
    progress,
    classAverage: completed.length ? {
      count: completed.length,
      percent: completed.reduce((sum, p) => sum + score(room, p), 0) / (completed.length * possible)
    } : undefined,
    answeredCount: (host || player) && room.mode === 'live'
      ? Object.values(room.players).filter(p => p.answers[room.index] != null).length : undefined,
    playerCount: room.mode === 'live' ? Object.keys(room.players).length : undefined,
    // PR1 R24: manual mode waits on the teacher; if their phone vanished
    // (refresh/closed tab) say so instead of freezing silently. Auto mode
    // advances by itself, so no warning there. Boolean only — no token data.
    hostAway: room.mode === 'live' && !room.auto && !host && Boolean(player) &&
      phase !== 'finished' && now - (room.hostSeen ?? now) > 15000 ? true : undefined,
    // PR1: total length of the current timed beat (progress bars/time-up).
    beatMs: phase === 'getready' ? 3000
      : phase === 'reading' ? room.readingMs
      : phase === 'question' && room.mode === 'live' ? (question.time_limit_sec ?? 30) * 1000
      : undefined,
    // PR1: preload the first question image during get-ready (URL only,
    // no prompt/options leak early).
    nextMedia: phase === 'getready' && (host || player) ? validMedia(question.media_path) ?? undefined : undefined,
    // PR1 R8: the student's own chosen option id so locked tiles stay lit
    // (also in projector-tile mode). Own choice only — never the key.
    ownChoiceId: player && room.mode === 'live' && phase === 'question' &&
        player.answers[index] != null &&
        question.question_options.some(option => option.id === player.answers[index])
      ? player.answers[index]! : undefined,
    // Multi-select locked view: the student's own picked ids only.
    ownChoiceIds: player && room.mode === 'live' && phase === 'question' &&
        question.question_type === 'multi_select' && player.answers[index] != null
      ? player.answers[index]!.split(',').filter(id =>
          question.question_options.some(option => option.id === id)) : undefined,
    // R8: the student's own locked choice label (never in projector tile mode).
    ownAnswer: player && room.mode === 'live' && phase === 'question' && !tilesOnly &&
        player.answers[index] != null
      ? selectedLabels(question, player.answers[index]!)
            ?.join(question.question_type === 'multi_select' ? ' + ' : ' → ') ??
        question.question_options.find(option => option.id === player.answers[index])?.option_text ??
        player.answers[index]! : undefined,
    teams: room.teams || 0, auto: Boolean(room.auto), speed: Boolean(room.speed),
    hideAnswer: Boolean(room.hideAnswer), paused: Boolean(room.paused),
    projector: Boolean(room.projector), randomize: Boolean(room.randomize),
    assignment: room.assignment ? {
      title: room.assignment.title, deadline: room.deadline,
      maxAttempts: room.assignment.maxAttempts, showAfter: room.assignment.showAfter,
      answersHidden,
      attemptsUsed: player ? (player.priorAttempts ?? 0) + (player.finished ? 1 : 0) : undefined
    } : undefined,
    remaining: room.paused ? room.remaining : null,
    ownTeam: player?.team ?? null,
    question: (phase === 'question' || phase === 'reading') && (player || host)
      ? phase === 'reading'
        ? { ...publicQuestion(question, index, player, false, false), options: [], tiles: [] }
        // Randomize (opt-in, live mcq only): per-student shuffle reusing the
        // self-paced seed. true_false/poll/ranking keep canonical order, and
        // tilesOnly (projector) never shuffles, so tile position still means
        // the same option on the big screen. Reveal chart counts by option
        // id and labels by option text, so it stays correct either way.
        : publicQuestion(question, index, player, tilesOnly,
            room.mode === 'self' ||
            (room.randomize === true && ['mcq', 'multi_select'].includes(question.question_type))) : undefined,
    reveal: phase === 'reveal' && (player || host) && !answersHidden
      ? { ...revealed(room, question, index, player, selfFeedback !== null),
          ...(feedback ? { feedback } : {}) } : undefined,
    ranks: ranks.slice(0, phase === 'finished' ? 3 : 5).map(stageEntry),
    // Own row pinned under the board when outside the shown slice.
    ownEntry: ownEntry && ownEntry.rank > (phase === 'finished' ? 3 : 5)
      ? stageEntry(ownEntry) : undefined,
    teamRanks: ranks.length ? teamRanks(room) : [],
    ownRank,
    result: player?.finished ? {
      score: score(room, player), possible
    } : undefined,
    review: phase === 'finished' && player
      ? room.questions.map((q, i) => {
          const item = revealed(room, q, i, player);
          // Only an explicit homework release after its deadline authorizes
          // showing a label. Never return key IDs or accepted alternatives.
          if (room.assignment?.showAfter && room.deadline && now >= room.deadline && !UNGRADED.has(q.question_type)) {
            item.answer = answerLabel(q);
            item.explanation = q.explanation;
          }
          if (answersHidden || item.correct !== false) return item;
          return { ...item, options: publicQuestion(q, i, player, false, true).options, retryCorrect: player.retries[i] };
        }) : undefined,
    qa: room.mode === 'live' && phase !== 'finished' && (host || player)
      ? (room.qa || []).filter(item => host || item.shown).map(({ id, nickname, text, shown }) => ({ id, nickname, text, shown }))
      : undefined
  };
}

export class SenseiRoom extends DurableObject<Env> {
  async initialize(room: Room): Promise<void> {
    await this.ctx.storage.put('room', room);
  }

  async alarm(): Promise<void> {
    const room = await this.ctx.storage.transaction(async txn => {
      const current = await txn.get<Room>('room');
      if (current) {
        this.advance(current, Date.now());
        await this.commit(txn, current);
      }
      return current;
    });
    if (room) await this.flush(room);
  }

  // R5: reading beat first — question only, answer timer not running.
  private beginQuestion(room: Room, now: number) {
    room.phase = 'reading';
    // Reading beat scales a little with prompt length (tags stripped).
    // PR1 floor: 5s graded (N5 readers need it), 3s true/false; cap 8s/5s.
    const q = room.questions[room.index];
    const chars = [...q.question_text.replace(/<[^>]*>/g, '')].length;
    room.readingMs = q.question_type === 'true_false'
      ? Math.min(5000, Math.max(3000, 2500 + chars * 40))
      : Math.min(8000, Math.max(5000, 4000 + chars * 60));
    room.ends = now + room.readingMs;
    room.answerStarted = null;
    room.paused = false;
    room.remaining = null;
  }

  private beginAnswer(room: Room, now: number) {
    room.phase = 'question';
    room.answerStarted = now;
    room.ends = now + (room.questions[room.index].time_limit_sec ?? 30) * 1000;
    room.paused = false;
    room.remaining = null;
  }

  private toReveal(room: Room, now: number) {
    for (const p of Object.values(room.players)) {
      if (p.answers.length <= room.index) { p.answers.push(null); }
    }
    room.phase = 'reveal';
    // Auto pacing (R14): reveal ~4s, then leaderboard ~5s (advance()).
    room.ends = room.auto ? now + 4000 : null;
    room.paused = false;
    room.remaining = null;
  }

  private finishRoom(room: Room, now: number) {
    room.phase = 'finished';
    room.ends = null;
    room.paused = false;
    room.remaining = null;
    room.finishPending = true;
    for (const p of Object.values(room.players)) if (!p.finished) this.finish(room, p, now);
  }

  // Move past reveal/intermission: next question, or finish on the last one.
  private pastReveal(room: Room, now: number) {
    if (room.index + 1 === room.questions.length) { this.finishRoom(room, now); return; }
    room.index++;
    this.beginQuestion(room, now);
  }

  private advance(room: Room, now: number) {
    if (room.mode !== 'live' || room.paused || room.ends === null || now < room.ends) return false;
    if (room.phase === 'getready' || room.phase === 'reading') {
      if (room.phase === 'getready') this.beginQuestion(room, now);
      else this.beginAnswer(room, now);
      return true;
    }
    if (room.phase === 'question') { this.toReveal(room, now); return true; }
    if (room.auto && room.phase === 'reveal') {
      room.phase = 'intermission'; room.ends = now + 5000;
      return true;
    }
    if (room.auto && room.phase === 'intermission') { this.pastReveal(room, now); return true; }
    return false;
  }

  private async commit(txn: DurableObjectTransaction, room: Room) {
    const alarms = [room.ends, room.pending.length || room.finishPending ? Date.now() + 1000 : null]
      .filter((time): time is number => time !== null);
    await txn.put('room', room);
    if (alarms.length) await txn.setAlarm(Math.min(...alarms));
    else await txn.deleteAlarm();
  }

  private async flush(room: Room) {
    if (!room.pending.length && !room.finishPending) return;
    const sent = [...room.pending];
    const finished = room.finishPending;
    // Flush after the durable write. The alarm retries a failed write, and the RPC is idempotent.
    const saved = await database('rpc/sensei_record_attempts', undefined, {
      room_id: room.id, secret: room.secret, attempts: sent, finished
    }).catch(() => null);
    if (!saved?.ok) return;
    await this.ctx.storage.transaction(async txn => {
      const current = (await txn.get<Room>('room'))!;
      current.pending = current.pending.filter(attempt => !sent.some(item => item.id === attempt.id));
      if (finished) current.finishPending = false;
      await txn.put('room', current);
      if (!current.pending.length && !current.finishPending) {
        if (current.ends) await txn.setAlarm(current.ends);
        else await txn.deleteAlarm();
      }
    });
  }

  private finish(room: Room, player: Player, now: number) {
    player.finished = now;
    room.pending.push(summarize(room, player, now));
  }

  // R20: answering self-paced opens the feedback beat; Next advances.
  // Assignment answers hidden until the deadline skip the beat entirely
  // (existing guarantee: no correct/wrong signal before release).
  private answerSelf(room: Room, player: Player, answer: string | null, now: number) {
    player.answers.push(answer);
    player.ends = null;
    if (room.assignment?.showAfter && room.deadline && now < room.deadline) {
      this.advanceSelf(room, player, now);
    } else {
      player.feedback = player.index;
    }
  }

  private advanceSelf(room: Room, player: Player, now: number) {
    player.feedback = null;
    player.index++;
    player.ends = null;
    if (player.index >= room.questions.length) this.finish(room, player, now);
    else if (room.timed) player.ends = now + (room.questions[player.index].time_limit_sec ?? 30) * 1000;
  }

  async run(input: Command): Promise<Response> {
    const outcome = await this.ctx.storage.transaction(async txn => {
      const room = await txn.get<Room>('room');
      if (!room) return { result: fail('missing', 404) };
      const now = Date.now();
      const expired = this.advance(room, now);
      const result = this.update(room, input, now);
      const changed = expired || (result.ok && (
        input.action !== 'state' || result.headers.has('x-sensei-updated')
      ));
      if (changed) await this.commit(txn, room);
      return { result, room: changed ? room : undefined };
    });
    if (outcome.room) this.ctx.waitUntil(this.flush(outcome.room));
    outcome.result.headers.delete('x-sensei-updated');
    return outcome.result;
  }

  private update(room: Room, input: Command, now: number): Response {
    room.qa ??= [];
    room.teams ??= 0; room.auto ??= false; room.speed ??= false; room.hideAnswer ??= false;
    room.paused ??= false; room.remaining ??= null;
    room.projector ??= false; room.randomize ??= false; room.assignment ??= null; room.answerStarted ??= null;
    room.hostSeen ??= now; room.readingMs ??= 5000;
    for (const p of Object.values(room.players)) {
      p.bonuses ??= []; p.retries ??= {}; p.team ??= null; p.studentId ??= null; p.priorAttempts ??= 0; p.lastSeen ??= now; p.feedback ??= null;
    }
    let player = room.players[input.token];
    const host = input.token === room.host;
    // PR1 R24 host heartbeat: any host poll/command proves presence.
    let hostBeat = false;
    if (host && now - (room.hostSeen ?? 0) > 2000) { room.hostSeen = now; hostBeat = true; }
    // R10 heartbeat: any player command/poll proves presence.
    let heartbeat = false;
    if (player && now - (player.lastSeen ?? 0) > 2000) { player.lastSeen = now; heartbeat = true; }
    if (room.removed.includes(input.token)) return fail('removed', 403);
    if (['lock', 'remove', 'start', 'next', 'qaToggle', 'skip', 'pause', 'rematch'].includes(input.action) && !host) return fail('missing', 404);
    if (input.action === 'join' && !player && !host) {
      const name = plainText(input.nickname, 40);
      if (!name) return fail('invalid');
      // R3 late join: live rooms accept joiners until finished (unless locked).
      if (room.locked || (room.mode === 'live' && room.phase === 'finished') || (room.deadline && now >= room.deadline)) {
        return fail('closed', 409);
      }
      // R2 duplicate nickname block (live only; assignment attempts reuse names).
      if (room.mode === 'live' && Object.values(room.players)
          .some(p => p.nickname.toLowerCase() === name.toLowerCase())) {
        return fail('nameTaken', 409);
      }
      if (Object.keys(room.players).length >= (room.mode === 'live' ? 100 : 250)) return fail('closed', 409);
      // One assignment has one PIN (unique in Postgres). Reserve the slot in
      // the same durable transaction as joining, including simultaneous joins.
      const priorAttempts = room.assignment ? Object.values(room.players).filter(p =>
        input.studentId ? p.studentId === input.studentId
          : !p.studentId && p.nickname.toLowerCase() === name.toLowerCase()).length : 0;
      if (room.assignment?.maxAttempts && priorAttempts >= room.assignment.maxAttempts) {
        return fail('attempts', 409);
      }
      // Late joiners pad missed questions with nulls (score 0, shown missed).
      const missed = room.mode === 'live'
        ? ['reveal', 'intermission'].includes(room.phase) ? room.index + 1 : room.index : 0;
      player = room.players[input.token] = {
        id: crypto.randomUUID(), nickname: name, started: now, index: 0, finished: null,
        answers: Array(missed).fill(null), bonuses: [], retries: {}, lastSeen: now, feedback: null,
        studentId: room.assignment ? input.studentId ?? null : null, priorAttempts,
        team: room.mode === 'live' && room.teams
          ? Object.keys(room.players).length % room.teams : null,
        ends: room.mode === 'self' && room.timed ? now + (room.questions[0].time_limit_sec ?? 30) * 1000 : null,
        seed: crypto.getRandomValues(new Uint32Array(1))[0]
      };
    }
    if (room.mode === 'self' && player && !player.finished && room.deadline && now >= room.deadline) {
      player.index = room.questions.length;
      player.feedback = null;
      player.ends = null;
      this.finish(room, player, now);
      const result = response(snapshot(room, now, player, host));
      result.headers.set('x-sensei-updated', '1');
      return result;
    }
    if (input.action === 'retry') {
      if (!player) return fail('missing', 404);
      const index = input.index;
      if (typeof index !== 'number' || !Number.isInteger(index) || !room.questions[index]) return fail('invalid');
      const q = room.questions[index];
      if (room.assignment?.showAfter && room.deadline && now < room.deadline) return fail('closed', 409);
      // Only one practice check per missed question, after this player's attempt is final.
      if (!player.finished || UNGRADED.has(q.question_type) || grade(q, player.answers[index] ?? null)
          || player.retries[index] !== undefined) return fail('closed', 409);
      const answer = validAnswer(q, input.answer);
      if (answer === undefined) return fail('invalid');
      player.retries[index] = grade(q, answer);
    }
    if (input.action === 'answer') {
      if (!player) return fail('missing', 404);
      const index = room.mode === 'live' ? room.index : player.index;
      if (!Number.isInteger(input.index) || input.index !== index) return fail('invalid');
      if (player.finished || player.feedback != null || (room.mode === 'live' && (room.phase !== 'question' || room.paused || player.answers.length > index))) {
        return fail('closed', 409);
      }
      const answer = validAnswer(room.questions[index], input.answer);
      if (answer === undefined) return fail('invalid');
      if (room.mode === 'self') this.answerSelf(room, player, player.ends && now >= player.ends ? null : answer, now);
      else {
        if (room.speed) player.bonuses[index] = speedPoints(room, index, answer, now);
        player.answers.push(answer);
        player.lastSeen = now;
        const present = Object.values(room.players).filter(p => now - (p.lastSeen ?? now) <= 10000);
        if (present.every(p => p.answers.length > index)) this.toReveal(room, now);
      }
    }
    if (input.action === 'continue') {
      // R20 Next tap after self-paced feedback.
      if (!player || room.mode !== 'self' || player.feedback == null ||
          input.index !== player.feedback) return fail('closed', 409);
      this.advanceSelf(room, player, now);
    }
    if (input.action === 'ask') {
      if (!player || room.mode !== 'live' || room.phase === 'finished') return fail('missing', 404);
      const text = plainText(input.text, 300);
      if (!text) return fail('invalid');
      if (room.qa.length >= 100 || room.qa.filter(item => item.playerId === player.id).length >= 10) {
        return fail('closed', 409);
      }
      room.qa.push({ id: crypto.randomUUID(), playerId: player.id, nickname: player.nickname, text, shown: false, at: now });
    }
    if (host && input.action === 'qaToggle') {
      if (room.mode !== 'live' || room.phase === 'finished' || typeof input.qa !== 'string' || !uuid.test(input.qa)) {
        return fail('invalid');
      }
      const item = room.qa.find(entry => entry.id === input.qa);
      if (!item) return fail('missing', 404);
      item.shown = !item.shown;
    }
    if (host && room.mode === 'live') {
      if (room.phase === 'lobby') {
        if (input.action === 'lock') room.locked = !room.locked;
        if (input.action === 'remove') {
          const target = Object.entries(room.players).find(([, p]) => p.id === input.player);
          if (target) {
            room.removed.push(target[0]);
            room.qa = room.qa.filter(item => item.playerId !== target[1].id);
            delete room.players[target[0]];
          }
        }
        if (input.action === 'start' && Object.keys(room.players).length) {
          room.started = now;
          // R4 get-ready countdown, first question only.
          room.phase = 'getready';
          room.ends = now + 3000;
          room.paused = false;
          room.remaining = null;
        }
      } else if (room.phase === 'getready' && input.action === 'skip' &&
          input.index === room.index) {
        // PR1: skipping the countdown lands in reading, never straight
        // into the answer timer.
        this.beginQuestion(room, now);
      } else if (room.phase === 'reading' && input.action === 'skip' &&
          input.index === room.index) {
        this.beginAnswer(room, now);
      } else if (room.phase === 'question' && input.action === 'skip' && input.index === room.index) {
        this.toReveal(room, now);
      } else if (room.phase === 'reveal' && input.action === 'next' && input.index === room.index) {
        // R13 leaderboard is its own moment, even after the last question.
        room.phase = 'intermission';
        room.ends = room.auto ? now + 5000 : null;
        room.paused = false;
        room.remaining = null;
      } else if (room.phase === 'intermission' &&
          input.action === 'next' && input.index === room.index) {
        this.pastReveal(room, now);
      } else if (room.phase === 'finished' && input.action === 'rematch') {
        // Same players and quiz, fresh attempt ids so persistence stays idempotent.
        room.phase = 'lobby';
        room.index = 0;
        room.started = null;
        room.ends = null;
        room.locked = false;
        room.paused = false;
        room.remaining = null;
        room.qa = [];
        room.answerStarted = null;
        for (const p of Object.values(room.players)) {
          p.lastSeen = now;
          p.id = crypto.randomUUID();
          p.answers = [];
          p.bonuses = [];
          p.retries = {};
          p.index = 0;
          p.feedback = null;
          p.finished = null;
          p.ends = null;
          p.started = now;
        }
      }
      if (input.action === 'pause' && room.auto && input.index === room.index && ['getready', 'reading', 'question', 'reveal', 'intermission'].includes(room.phase)) {
        if (room.paused) {
          room.ends = room.remaining === null ? null : now + room.remaining;
          room.paused = false;
          room.remaining = null;
        } else if (room.ends !== null) {
          room.remaining = Math.max(0, room.ends - now);
          room.ends = null;
          room.paused = true;
        }
      }
    }
    const expired = Boolean(room.mode === 'self' && player && player.ends && now >= player.ends);
    if (expired && player) this.answerSelf(room, player, null, now);
    if (!host && !player && input.action !== 'state') return fail('missing', 404);
    // R10: if everyone present has answered, absent phones don't block.
    let earlyReveal = false;
    if (room.mode === 'live' && room.phase === 'question' && !room.paused) {
      const present = Object.values(room.players).filter(p => now - (p.lastSeen ?? now) <= 10000);
      if (present.length && present.every(p => p.answers.length > room.index)) {
        this.toReveal(room, now);
        earlyReveal = true;
      }
    }
    const result = response(snapshot(room, now, player, host));
    if (expired || heartbeat || hostBeat || earlyReveal) result.headers.set('x-sensei-updated', '1');
    return result;
  }
}

export async function handleSensei(request: Request, env: Env, rooms?: DurableObjectNamespace<SenseiRoom>) {
  if (request.method !== 'POST') return fail('invalid', 405);
  if (!rooms) return fail('unavailable', 503);
  const reader = request.body?.getReader();
  if (!reader) return fail('invalid');
  let input: Command;
  try {
    const bytes = new Uint8Array(4096);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > bytes.length) {
        await reader.cancel();
        return fail('invalid', 413);
      }
      bytes.set(value, size);
      size += value.length;
    }
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
  } catch { return fail('invalid'); }
  if (!input || typeof input.token !== 'string' || !uuid.test(input.token)) return fail('invalid');
  // Identity is server-derived, never client-supplied.
  delete input.studentId;
  const roomFor = (pin: string) => rooms.getByName(pin);
  if (!['create', 'state', 'join', 'answer', 'continue', 'retry', 'lock', 'remove', 'start', 'next', 'ask', 'qaToggle', 'skip', 'pause', 'rematch'].includes(input.action)) return fail('invalid');
  if (input.action !== 'create') {
    if (typeof input.pin !== 'string' || !/^\d{6}$/.test(input.pin)) return fail('invalid');
    if (input.action === 'join' && env.SENSEI_JOIN_LIMITER &&
        !(await env.SENSEI_JOIN_LIMITER.limit({ key: 'sensei:' + (request.headers.get('cf-connecting-ip') || 'local') })).success) {
      return fail('rate', 429);
    }
    if (input.action === 'join') {
      // A signed-in student sends their Supabase access token; verify it
      // against Auth so max-attempt enforcement keys on a real account.
      // A failed verification must not silently switch an account to a nickname.
      const auth = request.headers.get('authorization');
      if (auth) {
        const verified = await fetch(SUPABASE + '/auth/v1/user', {
          headers: { apikey: KEY, authorization: auth }
        }).catch(() => null);
        if (!verified?.ok) return fail('unavailable', verified?.status === 401 ? 401 : 503);
        const user = await verified.json<{ id?: string; is_anonymous?: boolean }>().catch(() => null);
        if (!user?.id || !uuid.test(user.id)) return fail('invalid');
        if (!user.is_anonymous) input.studentId = user.id;
      }
    }
    return roomFor(input.pin).run(input);
  }
  const auth = request.headers.get('authorization');
  if (!auth || typeof input.quiz !== 'string' || !uuid.test(input.quiz) ||
      (input.mode !== 'self' && input.mode !== 'live')) return fail('invalid');
  const live = input.mode === 'live';
  const teams = live && [2, 3, 4].includes(input.teams as number) ? input.teams as number : 0;
  if (input.teams !== undefined && ![0, 2, 3, 4].includes(input.teams as number)) return fail('invalid');
  let deadline = input.mode === 'self' && input.deadline ? Date.parse(input.deadline) : null;
  if (deadline !== null && (!Number.isFinite(deadline) || deadline <= Date.now())) return fail('invalid');
  if (input.projector !== undefined && typeof input.projector !== 'boolean') return fail('invalid');
  if (input.randomize !== undefined && typeof input.randomize !== 'boolean') return fail('invalid');
  // Assignment rooms are self-paced; the assignment row (read with the
  // teacher's own credentials, so RLS proves ownership) supplies the
  // deadline, attempt limit and answer timing. The create RPC re-checks.
  let assignment: Room['assignment'] = null;
  if (input.assignment !== undefined) {
    if (typeof input.assignment !== 'string' || !uuid.test(input.assignment) || input.mode !== 'self') {
      return fail('invalid');
    }
    const query = new URLSearchParams({
      id: 'eq.' + input.assignment,
      select: 'id,quiz_id,title,deadline,max_attempts,show_answers_after'
    });
    const loadedAssignment = await database('sensei_assignments?' + query, auth);
    if (!loadedAssignment.ok) return fail('unavailable', 503);
    const [row] = await loadedAssignment.json<{ id: string; quiz_id: string; title: string;
      deadline: string; max_attempts: number | null; show_answers_after: boolean }[]>();
    if (!row || row.quiz_id !== input.quiz) return fail('missing', 404);
    deadline = Date.parse(row.deadline);
    if (!Number.isFinite(deadline) || deadline <= Date.now()) return fail('closed', 409);
    assignment = { id: row.id, title: row.title, maxAttempts: row.max_attempts,
      showAfter: row.show_answers_after === true };
  }
  const query = new URLSearchParams({
    id: 'eq.' + input.quiz, status: 'eq.published',
    select: 'title,quiz_questions(*,question_options(*),question_answer_keys(*))'
  });
  const loaded = await database('quizzes?' + query, auth);
  if (!loaded.ok) return fail('unavailable', 503);
  const [quiz] = await loaded.json<{title: string; quiz_questions: Question[]}[]>();
  if (!quiz?.quiz_questions.length) return fail('missing', 404);
  // Owners also have direct table grants. Validate poll shape even if the save RPC was bypassed.
  for (const q of quiz.quiz_questions) {
    if (!UNGRADED.has(q.question_type)) continue;
    const options = q.question_options;
    const choice = q.question_type === 'ranking' || q.question_type === 'poll';
    if (q.points !== 0 || q.word_bank_tiles || !q.question_text.trim() ||
        (choice ? options.length < 2 || options.length > 6 || options.some(o => !o.option_text.trim()) : options.length > 0)) {
      return fail('invalid');
    }
    q.question_answer_keys = null;
  }
  // Multi-select shape is re-checked here too: 3-6 options, at least two
  // correct and at least one wrong, every correct id a real option. A quiz
  // saved by bypassing the builder RPC still cannot start a broken room.
  for (const q of quiz.quiz_questions) {
    if (q.question_type !== 'multi_select') continue;
    const correct = correctOptionIds(q);
    if (q.question_options.length < 3 || q.question_options.length > 6 ||
        q.question_options.some(o => !o.option_text.trim()) ||
        correct.length < 2 || correct.length >= q.question_options.length ||
        q.word_bank_tiles || !q.question_text.trim()) {
      return fail('invalid');
    }
    if (q.question_answer_keys) {
      q.question_answer_keys.correct_option_ids = correct;
      q.question_answer_keys.correct_option_id = correct[0];
    }
  }
  const secret = crypto.randomUUID();
  for (let i = 0; i < 8; i++) {
    const pin = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
    const common = { target: input.quiz, room_pin: pin, secret, use_timer: live || input.timed === true };
    const created = assignment
      ? await database('rpc/sensei_create_assignment_room', auth, { ...common, assignment: assignment.id })
      : await database('rpc/sensei_create_room', auth, {
          ...common, room_mode: input.mode, room_deadline: deadline === null ? null : new Date(deadline).toISOString()
        });
    if (created.status === 409) continue;
    if (!created.ok) return fail('unavailable', 503);
    await roomFor(pin).initialize({
      id: await created.json<string>(), secret, host: input.token,
      title: quiz.title, questions: quiz.quiz_questions.sort((a, b) => a.sort_order - b.sort_order),
      mode: input.mode, deadline, timed: input.mode === 'live' || input.timed === true, phase: 'lobby', started: null,
      index: 0, ends: null, locked: false, players: {}, removed: [], pending: [], finishPending: false, qa: [],
      teams, auto: live && input.auto === true, speed: live && input.speed === true,
      hideAnswer: live && input.hideAnswer === true, paused: false, remaining: null,
      projector: live && input.projector === true,
      randomize: live && input.randomize === true, answerStarted: null, assignment,
      hostSeen: Date.now(), readingMs: 5000
    });
    return response({ pin });
  }
  return fail('unavailable', 503);
}
