import { registerHooks } from 'node:module';

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'cloudflare:workers') {
      return { url: 'data:text/javascript,export class DurableObject { constructor(ctx) { this.ctx = ctx; } }', shortCircuit: true };
    }
    if (specifier === './sensei-grading') return nextResolve(specifier + '.ts', context);
    return nextResolve(specifier, context);
  }
});
const { SenseiRoom, handleSensei } = await import('../../workers/api/src/sensei-room.ts');
hooks.deregister();

function roomObject() {
  const values = new Map();
  let alarm;
  let pending = Promise.resolve();
  const storage = {
    async get(key) { return structuredClone(values.get(key)); },
    async put(key, value) { values.set(key, structuredClone(value)); },
    async setAlarm(time) {
      clearTimeout(alarm);
      alarm = setTimeout(() => room.alarm(), Math.max(0, time - Date.now()));
      alarm.unref();
    },
    async deleteAlarm() { clearTimeout(alarm); },
    transaction(callback) {
      const result = pending.then(() => callback(storage));
      pending = result.catch(() => {});
      return result;
    }
  };
  const room = new SenseiRoom({ storage, waitUntil: promise => promise.catch(() => {}) });
  return { room, stop: () => clearTimeout(alarm) };
}

export function senseiBackend(quizzes, assignments = new Map()) {
  const rooms = new Map();
  const sessions = new Map();
  const originalFetch = globalThis.fetch;
  const payloads = [];
  globalThis.fetch = async (resource, options) => {
    if (String(resource) === 'https://xgudgxnkolpqfovfmijl.supabase.co/auth/v1/user') {
      return options.headers.authorization === 'Bearer student-token'
        ? Response.json({ id: '11111111-1111-4111-8111-111111111111' })
        : new Response('', { status: 401 });
    }
    if (!String(resource).startsWith('https://xgudgxnkolpqfovfmijl.supabase.co/rest/v1/')) {
      return originalFetch(resource, options);
    }
    const url = new URL(resource);
    const auth = options.headers.authorization;
    if (url.pathname.endsWith('/quizzes')) {
      const id = url.searchParams.get('id').slice(3);
      const quiz = quizzes.get(id);
      return Response.json(auth === 'Bearer test' && quiz?.status === 'published' ? [{
        title: quiz.title,
        quiz_questions: quiz.questions.map(({ options, key, ...question }, i) => ({
          ...question, sort_order: i, question_options: options.map((option, j) => ({ ...option, sort_order: j })),
          question_answer_keys: key
        }))
      }] : []);
    }
    if (url.pathname.endsWith('/sensei_assignments')) {
      const id = url.searchParams.get('id').slice(3);
      const assignment = assignments.get(id);
      return Response.json(assignment ? [assignment] : []);
    }
    const input = JSON.parse(options.body);
    if (url.pathname.endsWith('/sensei_assignment_attempt_count')) {
      const attempts = [...sessions.values()].flatMap(session => session.sensei_attempts)
        .filter(attempt => attempt.assignment_id === input.target_assignment &&
          (input.target_student ? attempt.student_id === input.target_student
            : !attempt.student_id &&
              attempt.nickname.toLowerCase() === String(input.target_nickname).toLowerCase()));
      return Response.json(attempts.length);
    }
    if (url.pathname.endsWith('/sensei_assignment_average')) {
      const attempts = [...sessions.values()].flatMap(session => session.sensei_attempts)
        .filter(attempt => attempt.assignment_id === input.target_assignment && attempt.possible > 0);
      return Response.json({ count: attempts.length,
        percent: attempts.length
          ? attempts.reduce((sum, a) => sum + a.score / a.possible, 0) / attempts.length : null });
    }
    if (url.pathname.endsWith('/sensei_create_room')) {
      if (auth !== 'Bearer test') return new Response('', { status: 403 });
      if ([...sessions.values()].some(session => session.pin === input.room_pin)) return new Response('', { status: 409 });
      const id = crypto.randomUUID();
      sessions.set(id, { pin: input.room_pin, mode: input.room_mode, secret: input.secret,
        assignment_id: input.assignment || null, deadline: input.room_deadline,
        created_at: new Date().toISOString(), sensei_attempts: [] });
      return Response.json(id);
    }
    const session = sessions.get(input.room_id);
    if (!session || session.secret !== input.secret) return new Response('', { status: 403 });
    for (const attempt of input.attempts) {
      if (session.sensei_attempts.some(item => item.id === attempt.id)) continue;
      const limit = assignments.get(session.assignment_id)?.max_attempts;
      if (limit) {
        const used = [...sessions.values()].flatMap(item => item.sensei_attempts)
          .filter(item => item.assignment_id === session.assignment_id &&
            (attempt.student_id ? item.student_id === attempt.student_id
              : !item.student_id && item.nickname.toLowerCase() === attempt.nickname.toLowerCase()))
          .length;
        if (used >= limit) continue;
      }
      session.sensei_attempts.push({ ...attempt, assignment_id: session.assignment_id });
    }
    session.finished = Boolean(input.finished);
    return new Response(null, { status: 204 });
  };
  const namespace = {
    getByName(pin) {
      if (!rooms.has(pin)) rooms.set(pin, roomObject());
      return rooms.get(pin).room;
    }
  };
  return {
    sessions, payloads,
    async route(route) {
      const request = route.request();
      const result = await handleSensei(new Request(request.url(), {
        method: request.method(), headers: request.headers(), body: request.postData()
      }), {}, namespace);
      const body = await result.json();
      payloads.push({ input: request.postDataJSON(), body });
      await route.fulfill({ status: result.status, json: body });
    },
    close() {
      globalThis.fetch = originalFetch;
      for (const room of rooms.values()) room.stop();
    }
  };
}
