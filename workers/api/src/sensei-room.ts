import { DurableObject } from 'cloudflare:workers';
import { answerLabel, grade, shuffle, UNGRADED, type Question } from './sensei-grading';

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

type Phase = 'lobby' | 'question' | 'reveal' | 'intermission' | 'finished';
type Command = { action: string; pin: string; token: string; nickname?: string; answer?: string | null;
  index?: number; player?: string; quiz?: string; mode?: string; timed?: boolean; deadline?: string | null;
  text?: string; qa?: string; teams?: number; auto?: boolean; speed?: boolean; hideAnswer?: boolean;
  projector?: boolean; assignment?: string;
  // Server-set only (stripped from client input in handleSensei): the verified
  // signed-in student id and their already-recorded assignment attempts.
  studentId?: string; priorAttempts?: number };

interface Player {
  id: string;
  nickname: string;
  started: number;
  index: number;
  ends: number | null;
  finished: number | null;
  answers: (string | null)[];
  times: (number | null)[];
  team: number | null;
  seed: number;
  studentId: string | null;
  priorAttempts: number;
}
interface Attempt {
  id: string;
  nickname: string;
  score: number;
  possible: number;
  elapsed_ms: number;
  completed_at: string;
  student_id: string | null;
  questions: { id: string; prompt: string; type: string; correct: boolean | null; response: string | null }[];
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
  qa: { id: string; nickname: string; text: string; shown: boolean; at: number }[];
  teams: number;
  auto: boolean;
  speed: boolean;
  hideAnswer: boolean;
  paused: boolean;
  remaining: number | null;
  questionStarted: (number | null)[];
  questionEnds: (number | null)[];
  projector: boolean;
  assignment: { id: string; title: string; maxAttempts: number | null; showAfter: boolean } | null;
}

const validMedia = (value: unknown): string | null =>
  typeof value === 'string' && value.length <= 2048 && /^https:\/\/[^\s]+$/.test(value) ? value : null;

// Speed bonus (opt-in, live only): a correct answer earns
// points * (0.5 + 0.3 * timeFractionLeft + 0.2 / (correctOrder + 1)), rounded.
// First correct answer with the full timer left = 100%; any correct answer >= 50%.
function pointsFor(room: Room, player: Player, index: number): number {
  const q = room.questions[index];
  if (UNGRADED.has(q.question_type) || !grade(q, player.answers[index] ?? null)) return 0;
  if (!room.speed || room.mode !== 'live') return q.points;
  const time = player.times?.[index];
  const end = room.questionEnds?.[index];
  if (time == null || end == null) return q.points;
  const duration = (q.time_limit_sec ?? 30) * 1000;
  const timeFraction = Math.min(1, Math.max(0, (end - time) / duration));
  const order = Object.values(room.players)
    .filter(p => grade(q, p.answers[index] ?? null) && p.times?.[index] != null)
    .sort((a, b) => (a.times[index]! - b.times[index]!) || a.id.localeCompare(b.id))
    .findIndex(p => p.id === player.id);
  const factor = 0.5 + 0.3 * timeFraction + 0.2 / (Math.max(0, order) + 1);
  return Math.round(q.points * factor);
}

function summarize(room: Room, player: Player, finished: number): Attempt {
  const questions = room.questions.map((q, i) => ({
    id: q.id, prompt: q.question_text, type: q.question_type,
    correct: UNGRADED.has(q.question_type) ? null : grade(q, player.answers[i] ?? null),
    response: player.answers[i] ?? null
  }));
  return {
    id: player.id, nickname: player.nickname,
    score: room.questions.reduce((sum, q, i) => sum + pointsFor(room, player, i), 0),
    possible: room.questions.reduce((sum, q) => sum + q.points, 0),
    elapsed_ms: finished - (room.started ?? player.started),
    completed_at: new Date(finished).toISOString(), student_id: player.studentId ?? null, questions
  };
}

function publicQuestion(q: Question, i: number, player?: Player, tilesOnly = false) {
  const seed = player ? player.seed ^ Math.imul(i + 1, 0x9e3779b9) : 0;
  // Projector mode: student phones get bare answer tiles in the same order
  // the big screen shows (no per-player shuffle, no prompt/option text).
  const options = player && !tilesOnly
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

function aggregate(room: Room, q: Question, index: number) {
  const answers = Object.values(room.players)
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
  if (['poll', 'mcq', 'true_false'].includes(q.question_type)) {
    return { kind: q.question_type, total, items: q.question_options.map(option => ({
      text: option.option_text, count: answers.filter(({ value }) => value === option.id).length,
      ...(q.question_type === 'true_false' ? { position: option.sort_order } : {}) })) };
  }
  return undefined;
}

function validAnswer(q: Question, answer: string | null): string | null | undefined {
  if (answer === null) return null;
  if (typeof answer !== 'string') return undefined;
  const text = answer.trim().replace(/\s+/gu, ' ');
  if (q.question_type === 'word_cloud') return text && [...text].length <= 40 ? text : undefined;
  if (q.question_type === 'open_ended') return text && [...text].length <= 300 ? text : undefined;
  if (q.question_type === 'scale') return /^([1-9]|10)$/.test(text) ? text : undefined;
  if (q.question_type === 'ranking') {
    const ids = text.split(',');
    const optionIds = q.question_options.map(option => option.id);
    return ids.length === optionIds.length && new Set(ids).size === ids.length &&
      ids.every(id => optionIds.includes(id)) ? ids.join(',') : undefined;
  }
  if (q.question_type === 'fill_blank') return answer.length <= 500 ? answer : undefined;
  return q.question_options.some(option => option.id === answer) ? answer : undefined;
}

function revealed(room: Room, q: Question, index: number, answer: string | null, hidden = false) {
  const hide = hidden && !UNGRADED.has(q.question_type);
  return {
    prompt: q.question_text, type: q.question_type, media: validMedia(q.media_path),
    answer: hide ? { text: '', position: null } : answerLabel(q),
    explanation: hide ? null : q.explanation,
    correct: hide || UNGRADED.has(q.question_type) ? null : grade(q, answer),
    response: answer, aggregate: aggregate(room, q, index), hidden: hide
  };
}

function teamRanks(room: Room, now: number) {
  if (!room.teams) return [];
  const groups = new Map<number, { team: number; members: number; total: number }>();
  for (const p of Object.values(room.players)) {
    if (p.team == null) continue;
    const entry = groups.get(p.team) || { team: p.team, members: 0, total: 0 };
    entry.members++;
    entry.total += summarize(room, p, p.finished ?? now).score;
    groups.set(p.team, entry);
  }
  // Average per member keeps uneven team sizes fair.
  return [...groups.values()]
    .map(entry => ({ team: entry.team, members: entry.members, score: Math.round(entry.total / entry.members) }))
    .sort((a, b) => b.score - a.score || a.team - b.team)
    .map((entry, i) => ({ ...entry, rank: i + 1 }));
}

function snapshot(room: Room, now: number, player?: Player, host = false) {
  const index = room.mode === 'self' && player ? player.index : room.index;
  const ends = room.mode === 'self' && player ? player.ends : room.ends;
  const phase = room.mode === 'self' && player ? player.finished ? 'finished' : 'question' : room.phase;
  const question = room.questions[index];
  const ranks = (host || player) && room.mode === 'live' && ['reveal', 'intermission', 'finished'].includes(phase)
    ? Object.values(room.players).map(p => summarize(room, p, p.finished ?? now))
      .sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname) || a.id.localeCompare(b.id))
      .map(({ id, nickname, score }, i) => ({ id, nickname, score, rank: i + 1 }))
    : [];
  const ownRank = ranks.find(rank => rank.id === player?.id)?.rank;
  const tilesOnly = Boolean(room.projector && player && !host &&
    ['mcq', 'true_false', 'poll'].includes(question.question_type));
  const answersHidden = Boolean(room.assignment?.showAfter && room.deadline && now < room.deadline);
  // Host-only live progress: counts and scores, never answers or keys.
  const progress = host && room.mode === 'live' ? Object.values(room.players).map(p => ({
    id: p.id, nickname: p.nickname, team: p.team,
    answered: Math.min(p.answers.length, room.questions.length),
    currentIndex: phase === 'finished' ? room.questions.length - 1 : room.index,
    score: summarize(room, p, p.finished ?? now).score,
    finished: Boolean(p.finished)
  })) : undefined;
  return {
    title: room.title, mode: room.mode, phase, index, ends, now, count: room.questions.length,
    locked: room.locked, closed: Boolean(room.deadline && now >= room.deadline),
    joined: Boolean(player), answered: player ? player.answers.length > index : false,
    players: host ? Object.values(room.players).map(({ id, nickname, team }) => ({ id, nickname, team })) : undefined,
    progress,
    answeredCount: host && room.mode === 'live'
      ? Object.values(room.players).filter(p => p.answers.length > room.index).length : undefined,
    teams: room.teams || 0, auto: Boolean(room.auto), speed: Boolean(room.speed),
    hideAnswer: Boolean(room.hideAnswer), paused: Boolean(room.paused),
    projector: Boolean(room.projector),
    assignment: room.assignment ? {
      title: room.assignment.title, deadline: room.deadline,
      maxAttempts: room.assignment.maxAttempts, showAfter: room.assignment.showAfter,
      answersHidden,
      attemptsUsed: player ? (player.priorAttempts ?? 0) + (player.finished ? 1 : 0) : undefined
    } : undefined,
    remaining: room.paused ? room.remaining : null,
    ownTeam: player?.team ?? null,
    question: phase === 'question' && (player || host)
      ? publicQuestion(question, index, player, tilesOnly) : undefined,
    reveal: phase === 'reveal' && (player || host)
      ? revealed(room, question, index, player?.answers[index] ?? null, room.hideAnswer) : undefined,
    ranks: ranks.slice(0, phase === 'finished' ? 3 : 5).map(({ nickname, rank, score }) => ({ nickname, rank, score })),
    teamRanks: ranks.length ? teamRanks(room, now) : [],
    ownRank,
    result: player?.finished ? summarize(room, player, player.finished) : undefined,
    review: phase === 'finished' && player
      ? room.questions.map((q, i) => {
          const item = {
            ...revealed(room, q, i, player.answers[i] ?? null),
            options: publicQuestion(q, i, player).options,
            correctId: q.question_answer_keys?.correct_option_id ?? null
          };
          // Assignment with show-answers-after-deadline: before the deadline
          // the report card keeps correct/wrong but hides the answer itself,
          // the explanation and the correct option id.
          if (answersHidden && !UNGRADED.has(q.question_type)) {
            item.answer = { text: '', position: null };
            item.explanation = null;
            item.correctId = null;
            item.hidden = true;
          }
          return item;
        }) : undefined,
    qa: room.mode === 'live' && (host || player)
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

  private beginQuestion(room: Room, now: number) {
    room.phase = 'question';
    room.ends = now + (room.questions[room.index].time_limit_sec ?? 30) * 1000;
    room.questionStarted[room.index] = now;
    room.questionEnds[room.index] = room.ends;
    room.paused = false;
    room.remaining = null;
  }

  private toReveal(room: Room, now: number) {
    for (const p of Object.values(room.players)) {
      if (p.answers.length <= room.index) { p.answers.push(null); p.times.push(null); }
    }
    room.phase = 'reveal';
    room.ends = room.auto ? now + 5000 : null;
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
    if (room.phase === 'question') { this.toReveal(room, now); return true; }
    if (room.auto && room.phase === 'reveal') {
      if (room.index + 1 === room.questions.length) this.finishRoom(room, now);
      else { room.phase = 'intermission'; room.ends = now + 5000; }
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

  private nextSelf(room: Room, player: Player, answer: string | null, now: number) {
    player.answers.push(answer);
    player.times.push(now);
    player.index++;
    player.ends = null;
    if (player.index >= room.questions.length) this.finish(room, player, now);
    else if (room.timed) player.ends = now + (room.questions[player.index].time_limit_sec ?? 30) * 1000;
  }

  async run(input: Command): Promise<Response> {
    // Assignment joins need the recorded attempt count before the room
    // transaction; the RPC returns only a count for this identity.
    const peek = await this.ctx.storage.get<Room>('room');
    if (input.action === 'join' && peek?.assignment?.maxAttempts && !peek.players[input.token]) {
      const counted = await database('rpc/sensei_assignment_attempt_count', undefined, {
        target_assignment: peek.assignment.id,
        target_student: input.studentId ?? null,
        target_nickname: typeof input.nickname === 'string' ? input.nickname.trim() : ''
      }).catch(() => null);
      if (!counted?.ok) return fail('unavailable', 503);
      input = { ...input, priorAttempts: await counted.json<number>() };
    }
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
    // Report card class average (aggregate only), fetched when a finished
    // assignment result is being returned.
    if (peek?.assignment && outcome.result.ok) {
      const data = await outcome.result.clone().json<{ result?: unknown }>().catch(() => null);
      if (data?.result) {
        const average = await database('rpc/sensei_assignment_average', undefined, {
          target_assignment: peek.assignment.id
        }).catch(() => null);
        if (average?.ok) {
          return response({ ...data, classAverage: await average.json() });
        }
      }
    }
    return outcome.result;
  }

  private update(room: Room, input: Command, now: number): Response {
    room.qa ??= [];
    room.teams ??= 0; room.auto ??= false; room.speed ??= false; room.hideAnswer ??= false;
    room.paused ??= false; room.remaining ??= null;
    room.questionStarted ??= []; room.questionEnds ??= [];
    room.projector ??= false; room.assignment ??= null;
    for (const p of Object.values(room.players)) {
      p.times ??= []; p.team ??= null; p.studentId ??= null; p.priorAttempts ??= 0;
    }
    let player = room.players[input.token];
    const host = input.token === room.host;
    if (room.removed.includes(input.token)) return fail('removed', 403);
    if (['lock', 'remove', 'start', 'next', 'qaToggle', 'skip', 'pause', 'rematch'].includes(input.action) && !host) return fail('missing', 404);
    if (input.action === 'join' && !player && !host) {
      const name = typeof input.nickname === 'string' ? input.nickname.trim() : '';
      if (!name || [...name].length > 40) return fail('invalid');
      if (room.locked || (room.mode === 'live' && room.phase !== 'lobby') || (room.deadline && now >= room.deadline)) {
        return fail('closed', 409);
      }
      if (Object.keys(room.players).length >= (room.mode === 'live' ? 100 : 250)) return fail('closed', 409);
      if (room.assignment?.maxAttempts) {
        // Recorded attempts (priorAttempts, from the database) plus finished
        // attempts in this room that have not been flushed yet. Identity is
        // the verified student id when signed in, else the nickname.
        const pending = new Set(room.pending.map(attempt => attempt.id));
        const inRoom = Object.values(room.players).filter(p => p.finished && pending.has(p.id) &&
          (input.studentId ? p.studentId === input.studentId
            : !p.studentId && p.nickname.toLowerCase() === name.toLowerCase())).length;
        if ((input.priorAttempts ?? 0) + inRoom >= room.assignment.maxAttempts) {
          return fail('attempts', 409);
        }
      }
      player = room.players[input.token] = {
        id: crypto.randomUUID(), nickname: name, started: now, index: 0, finished: null, answers: [], times: [],
        studentId: input.studentId ?? null, priorAttempts: input.priorAttempts ?? 0,
        team: room.mode === 'live' && room.teams
          ? Object.keys(room.players).length % room.teams : null,
        ends: room.mode === 'self' && room.timed ? now + (room.questions[0].time_limit_sec ?? 30) * 1000 : null,
        seed: crypto.getRandomValues(new Uint32Array(1))[0]
      };
    }
    if (room.mode === 'self' && player && !player.finished && room.deadline && now >= room.deadline) {
      player.index = room.questions.length;
      player.ends = null;
      this.finish(room, player, now);
      const result = response(snapshot(room, now, player, host));
      result.headers.set('x-sensei-updated', '1');
      return result;
    }
    if (input.action === 'answer') {
      if (!player) return fail('missing', 404);
      const index = room.mode === 'live' ? room.index : player.index;
      if (input.index === index && !player.finished &&
          (room.mode === 'self' || (room.phase === 'question' && player.answers.length <= index))) {
        const q = room.questions[index];
        const answer = validAnswer(q, input.answer ?? null);
        if (answer === undefined) return fail('invalid');
        if (room.mode === 'self') this.nextSelf(room, player, player.ends && now >= player.ends ? null : answer, now);
        else {
          player.answers.push(answer);
          player.times.push(now);
          // Early reveal: everyone in has answered, no dead waiting.
          if (Object.values(room.players).every(p => p.answers.length > index)) this.toReveal(room, now);
        }
      }
    }
    if (input.action === 'ask') {
      if (!player || room.mode !== 'live' || room.phase === 'finished') return fail('missing', 404);
      const text = typeof input.text === 'string' ? input.text.trim().replace(/\s+/gu, ' ') : '';
      if (!text || [...text].length > 300) return fail('invalid');
      if (room.qa.length >= 100 || room.qa.filter(item => item.nickname === player.nickname).length >= 10) {
        return fail('closed', 409);
      }
      room.qa.push({ id: crypto.randomUUID(), nickname: player.nickname, text, shown: false, at: now });
    }
    if (host && input.action === 'qaToggle') {
      const item = room.qa.find(entry => entry.id === input.qa);
      if (item) item.shown = !item.shown;
    }
    if (host && room.mode === 'live') {
      if (room.phase === 'lobby') {
        if (input.action === 'lock') room.locked = !room.locked;
        if (input.action === 'remove') {
          const target = Object.entries(room.players).find(([, p]) => p.id === input.player);
          if (target) {
            room.removed.push(target[0]);
            delete room.players[target[0]];
          }
        }
        if (input.action === 'start' && Object.keys(room.players).length) {
          room.started = now;
          this.beginQuestion(room, now);
        }
      } else if (room.phase === 'question' && input.action === 'skip') {
        this.toReveal(room, now);
      } else if (['reveal', 'intermission'].includes(room.phase) &&
          ['next', 'skip'].includes(input.action) && input.index === room.index) {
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
        room.questionStarted = [];
        room.questionEnds = [];
        for (const p of Object.values(room.players)) {
          p.id = crypto.randomUUID();
          p.answers = [];
          p.times = [];
          p.index = 0;
          p.finished = null;
          p.ends = null;
          p.started = now;
        }
      }
      if (input.action === 'pause' && ['question', 'reveal', 'intermission'].includes(room.phase)) {
        if (room.paused) {
          room.ends = room.remaining === null ? null : now + room.remaining;
          if (room.phase === 'question' && room.ends !== null) room.questionEnds[room.index] = room.ends;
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
    if (expired && player) this.nextSelf(room, player, null, now);
    if (!host && !player && input.action !== 'state') return fail('missing', 404);
    const result = response(snapshot(room, now, player, host));
    if (expired) result.headers.set('x-sensei-updated', '1');
    return result;
  }
}

export async function handleSensei(request: Request, env: Env, rooms?: DurableObjectNamespace<SenseiRoom>) {
  if (request.method !== 'POST') return fail('invalid', 405);
  if (!rooms) return fail('unavailable', 503);
  const raw = await request.text();
  if (raw.length > 4096) return fail('invalid');
  let input: Command;
  try { input = JSON.parse(raw); } catch { return fail('invalid'); }
  if (!input || typeof input.token !== 'string' || !uuid.test(input.token)) return fail('invalid');
  // Identity and attempt counts are server-derived, never client-supplied.
  delete input.studentId;
  delete input.priorAttempts;
  const roomFor = (pin: string) => rooms.getByName(pin);
  if (!['create', 'state', 'join', 'answer', 'lock', 'remove', 'start', 'next', 'ask', 'qaToggle', 'skip', 'pause', 'rematch'].includes(input.action)) return fail('invalid');
  if (input.action !== 'create') {
    if (typeof input.pin !== 'string' || !/^\d{6}$/.test(input.pin)) return fail('invalid');
    if (input.action === 'join' && env.SENSEI_JOIN_LIMITER &&
        !(await env.SENSEI_JOIN_LIMITER.limit({ key: 'sensei:' + (request.headers.get('cf-connecting-ip') || 'local') })).success) {
      return fail('rate', 429);
    }
    if (input.action === 'join') {
      // A signed-in student sends their Supabase access token; verify it
      // against Auth so max-attempt enforcement keys on a real account.
      // An absent/expired token simply joins as a guest nickname.
      const auth = request.headers.get('authorization');
      if (auth) {
        const verified = await fetch(SUPABASE + '/auth/v1/user', {
          headers: { apikey: KEY, authorization: auth }
        }).catch(() => null);
        if (verified?.ok) {
          const user = await verified.json<{ id?: string }>().catch(() => null);
          if (user?.id && uuid.test(user.id)) input.studentId = user.id;
        }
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
  const secret = crypto.randomUUID();
  for (let i = 0; i < 8; i++) {
    const pin = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
    const created = await database('rpc/sensei_create_room', auth, {
      target: input.quiz, room_pin: pin, room_mode: input.mode, secret,
      room_deadline: deadline === null ? null : new Date(deadline).toISOString(), use_timer: input.mode === 'live' || input.timed === true,
      // Only sent for assignment rooms, so non-assignment creation also
      // works against a database that has not run the PR 3 migration yet.
      ...(assignment ? { assignment: assignment.id } : {})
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
      questionStarted: [], questionEnds: [],
      projector: live && input.projector === true, assignment
    });
    return response({ pin });
  }
  return fail('unavailable', 503);
}
