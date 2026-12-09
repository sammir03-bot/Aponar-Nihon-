import { DurableObject } from 'cloudflare:workers';
import { answerLabel, grade, shuffle, type Question } from './sensei-grading';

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

type Phase = 'lobby' | 'question' | 'reveal' | 'finished';
type Command = { action: string; pin: string; token: string; nickname?: string; answer?: string | null;
  index?: number; player?: string; quiz?: string; mode?: string; timed?: boolean; deadline?: string | null };

interface Player {
  id: string;
  nickname: string;
  started: number;
  index: number;
  ends: number | null;
  finished: number | null;
  answers: (string | null)[];
  seed: number;
}
interface Attempt {
  id: string;
  nickname: string;
  score: number;
  possible: number;
  elapsed_ms: number;
  completed_at: string;
  questions: { id: string; prompt: string; correct: boolean | null }[];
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
}

function summarize(room: Room, player: Player, finished: number): Attempt {
  const questions = room.questions.map((q, i) => ({
    id: q.id, prompt: q.question_text,
    correct: q.question_type === 'poll' ? null : grade(q, player.answers[i] ?? null)
  }));
  return {
    id: player.id, nickname: player.nickname,
    score: room.questions.reduce((sum, q, i) => sum + (questions[i].correct ? q.points : 0), 0),
    possible: room.questions.reduce((sum, q) => sum + q.points, 0),
    elapsed_ms: finished - (room.started ?? player.started),
    completed_at: new Date(finished).toISOString(), questions
  };
}

function publicQuestion(q: Question, i: number, player?: Player) {
  const seed = player ? player.seed ^ Math.imul(i + 1, 0x9e3779b9) : 0;
  const options = player
    ? shuffle(q.question_options, seed)
    : [...q.question_options].sort((a, b) => a.sort_order - b.sort_order);
  return {
    type: q.question_type, prompt: q.question_text,
    options: options.map(option => ({
      id: option.id, text: option.option_text,
      ...(q.question_type === 'true_false' ? { position: option.sort_order } : {})
    })),
    tiles: q.word_bank_tiles && player
      ? shuffle([...(q.question_answer_keys?.answer_text || '')].filter(tile => !/\s/u.test(tile)).concat('か', 'る'), seed)
      : [],
    seconds: q.time_limit_sec ?? 30
  };
}

function revealed(q: Question, answer: string | null) {
  return {
    prompt: q.question_text, type: q.question_type, answer: answerLabel(q),
    explanation: q.explanation, correct: q.question_type === 'poll' ? null : grade(q, answer)
  };
}

function snapshot(room: Room, now: number, player?: Player, host = false) {
  const index = room.mode === 'self' && player ? player.index : room.index;
  const ends = room.mode === 'self' && player ? player.ends : room.ends;
  const phase = room.mode === 'self' && player ? player.finished ? 'finished' : 'question' : room.phase;
  const question = room.questions[index];
  const ranks = (host || player) && room.mode === 'live' && (phase === 'reveal' || phase === 'finished')
    ? Object.values(room.players).map(p => summarize(room, p, p.finished ?? now))
      .sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname) || a.id.localeCompare(b.id))
      .map(({ id, nickname, score }, i) => ({ id, nickname, score, rank: i + 1 }))
    : [];
  const ownRank = ranks.find(rank => rank.id === player?.id)?.rank;
  return {
    title: room.title, mode: room.mode, phase, index, ends, now, count: room.questions.length,
    locked: room.locked, closed: Boolean(room.deadline && now >= room.deadline),
    joined: Boolean(player), answered: player ? player.answers.length > index : false,
    players: host ? Object.values(room.players).map(({ id, nickname }) => ({ id, nickname })) : undefined,
    question: phase === 'question' && (player || host) ? publicQuestion(question, index, player) : undefined,
    reveal: phase === 'reveal' && (player || host) ? revealed(question, player?.answers[index] ?? null) : undefined,
    ranks: ranks.slice(0, phase === 'finished' ? 3 : 5).map(({ nickname, rank, score }) => ({ nickname, rank, score })),
    ownRank,
    result: player?.finished ? summarize(room, player, player.finished) : undefined,
    review: phase === 'finished' && player ? room.questions.map((q, i) => revealed(q, player.answers[i] ?? null)) : undefined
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

  private advance(room: Room, now: number) {
    if (room.mode === 'live' && room.phase === 'question' && now >= room.ends!) {
      room.phase = 'reveal';
      room.ends = null;
      return true;
    }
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
    let player = room.players[input.token];
    const host = input.token === room.host;
    if (room.removed.includes(input.token)) return fail('removed', 403);
    if (['lock', 'remove', 'start', 'next'].includes(input.action) && !host) return fail('missing', 404);
    if (input.action === 'join' && !player && !host) {
      const name = typeof input.nickname === 'string' ? input.nickname.trim() : '';
      if (!name || [...name].length > 40) return fail('invalid');
      if (room.locked || (room.mode === 'live' && room.phase !== 'lobby') || (room.deadline && now >= room.deadline)) {
        return fail('closed', 409);
      }
      if (Object.keys(room.players).length >= (room.mode === 'live' ? 100 : 250)) return fail('closed', 409);
      player = room.players[input.token] = {
        id: crypto.randomUUID(), nickname: name, started: now, index: 0, finished: null, answers: [],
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
        const answer = input.answer ?? null;
        if (answer !== null && (typeof answer !== 'string' || answer.length > 500 ||
            (q.question_type !== 'fill_blank' && !q.question_options.some(o => o.id === answer)))) return fail('invalid');
        if (room.mode === 'self') this.nextSelf(room, player, player.ends && now >= player.ends ? null : answer, now);
        else {
          player.answers.push(answer);
          if (Object.values(room.players).every(p => p.answers.length > index)) {
            room.phase = 'reveal';
            room.ends = null;
          }
        }
      }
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
          room.phase = 'question';
          room.ends = now + (room.questions[0].time_limit_sec ?? 30) * 1000;
        }
      } else if (room.phase === 'reveal' && input.action === 'next' && input.index === room.index) {
        for (const p of Object.values(room.players)) if (p.answers.length <= room.index) p.answers.push(null);
        if (room.index + 1 === room.questions.length) {
          room.phase = 'finished';
          room.finishPending = true;
          for (const p of Object.values(room.players)) this.finish(room, p, now);
        } else {
          room.index++;
          room.phase = 'question';
          room.ends = now + (room.questions[room.index].time_limit_sec ?? 30) * 1000;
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
  const roomFor = (pin: string) => rooms.getByName(pin);
  if (!['create', 'state', 'join', 'answer', 'lock', 'remove', 'start', 'next'].includes(input.action)) return fail('invalid');
  if (input.action !== 'create') {
    if (typeof input.pin !== 'string' || !/^\d{6}$/.test(input.pin)) return fail('invalid');
    if (input.action === 'join' && env.SENSEI_JOIN_LIMITER &&
        !(await env.SENSEI_JOIN_LIMITER.limit({ key: 'sensei:' + (request.headers.get('cf-connecting-ip') || 'local') })).success) {
      return fail('rate', 429);
    }
    return roomFor(input.pin).run(input);
  }
  const auth = request.headers.get('authorization');
  if (!auth || typeof input.quiz !== 'string' || !uuid.test(input.quiz) ||
      (input.mode !== 'self' && input.mode !== 'live')) return fail('invalid');
  const deadline = input.mode === 'self' && input.deadline ? Date.parse(input.deadline) : null;
  if (deadline !== null && (!Number.isFinite(deadline) || deadline <= Date.now())) return fail('invalid');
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
      room_deadline: deadline === null ? null : new Date(deadline).toISOString(), use_timer: input.mode === 'live' || input.timed === true
    });
    if (created.status === 409) continue;
    if (!created.ok) return fail('unavailable', 503);
    await roomFor(pin).initialize({
      id: await created.json<string>(), secret, host: input.token,
      title: quiz.title, questions: quiz.quiz_questions.sort((a, b) => a.sort_order - b.sort_order),
      mode: input.mode, deadline, timed: input.mode === 'live' || input.timed === true, phase: 'lobby', started: null,
      index: 0, ends: null, locked: false, players: {}, removed: [], pending: [], finishPending: false
    });
    return response({ pin });
  }
  return fail('unavailable', 503);
}
