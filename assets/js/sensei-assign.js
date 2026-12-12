import { el, group, button, field, prompt, panel, api } from './sensei-play-shared.js';

// Teacher assignment (homework) screens, lazy-loaded from the dashboard:
// create an assignment for a published quiz, share its link/QR, then watch
// who finished with per-question rates and a CSV export.
export async function assignments(root, row, back, i18n, shareDetails) {
  const t = key => i18n.t('play.' + key);
  const sensei = key => i18n.t('sensei.' + key);
  const number = value => new Intl.NumberFormat(i18n.getLanguage()).format(value);
  const percent = new Intl.NumberFormat(i18n.getLanguage(),
    { style: 'percent', maximumFractionDigits: 1 });
  const date = value => new Intl.DateTimeFormat(i18n.getLanguage(),
    { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  const done = button(t('back'), back);

  root.replaceChildren(panel(t('assignments'), el('p', sensei('loading'))));
  let rows;
  try {
    const { data, error } = await window.AN.sb.from('sensei_assignments')
      .select('id,title,deadline,max_attempts,show_answers_after,created_at,' +
        'sensei_attempts(id,nickname,student_id,score,possible,completed_at,elapsed_ms,questions),' +
        'sensei_sessions(pin,mode,deadline,created_at)')
      .eq('quiz_id', row.id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    rows = data || [];
  } catch {
    root.replaceChildren(panel(t('assignments'), el('p', sensei('error')),
      button(sensei('retry'), () => assignments(root, row, back, i18n, shareDetails)), done));
    return;
  }

  function identity(attempt) {
    return attempt.student_id || 'name:' + attempt.nickname.toLowerCase();
  }

  function students(assignment) {
    const byStudent = new Map();
    const attempts = [...(assignment.sensei_attempts || [])]
      .sort((a, b) => a.completed_at.localeCompare(b.completed_at));
    for (const attempt of attempts) {
      const key = identity(attempt);
      const entry = byStudent.get(key) || { nickname: attempt.nickname, attempts: [] };
      entry.nickname = attempt.nickname;
      entry.attempts.push(attempt);
      byStudent.set(key, entry);
    }
    return [...byStudent.values()].map(entry => ({
      ...entry,
      best: Math.max(...entry.attempts.map(a => (a.possible ? a.score / a.possible : 0))),
      last: entry.attempts.at(-1)
    })).sort((a, b) => b.best - a.best || a.nickname.localeCompare(b.nickname));
  }

  function exportCsv(assignment) {
    const escape = value => {
      const text = String(value ?? '');
      // Spreadsheet applications interpret formulas even in quoted CSV cells.
      return '"' + (/^[\s\p{Cf}]*[=+@-]/u.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
    };
    const counts = new Map();
    const lines = [['student', 'score', 'possible', 'percent', 'attempt', 'completed_at']
      .map(escape).join(',')];
    const attempts = [...(assignment.sensei_attempts || [])]
      .sort((a, b) => a.completed_at.localeCompare(b.completed_at));
    for (const attempt of attempts) {
      const key = identity(attempt);
      const nth = (counts.get(key) || 0) + 1;
      counts.set(key, nth);
      lines.push([attempt.nickname, attempt.score, attempt.possible,
        attempt.possible ? (attempt.score / attempt.possible * 100).toFixed(1) : '',
        nth, attempt.completed_at].map(escape).join(','));
    }
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')],
      { type: 'text/csv;charset=utf-8' }));
    const link = el('a', '', { href: url,
      download: assignment.title.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60) + '.csv' });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function progress(assignment) {
    const area = panel(t('assignments'), el('h3', assignment.title),
      el('p', t('dueBy') + ': ' + date(assignment.deadline) +
        (assignment.max_attempts ? ' · ' + t('maxAttempts').split(' (')[0] + ': ' +
          number(assignment.max_attempts) : '')));
    const list = students(assignment);
    area.append(el('p', t('finishedStudents') + ' · ' + number(list.length) +
      ' · ' + t('responses') + ' · ' + number(assignment.sensei_attempts?.length || 0)));
    if (!list.length) area.append(el('p', t('empty')));
    for (const student of list) {
      const card = group('quiz-entry', el('h3', student.nickname),
        el('p', t('bestScore') + ' · ' + percent.format(student.best) +
          ' · ' + t('attemptsUsed') + ' · ' + number(student.attempts.length) +
          (assignment.max_attempts ? ' / ' + number(assignment.max_attempts) : '') +
          ' · ' + date(student.last.completed_at)));
      for (const [index, attempt] of student.attempts.entries()) {
        const detail = el('details', '', { class: 'play-attempt-detail' });
        detail.append(el('summary', t('score') + ' · ' + number(attempt.score) + ' / ' +
          number(attempt.possible) + ' · ' + number(index + 1) + ' · ' + date(attempt.completed_at)));
        for (const question of attempt.questions || []) {
          detail.append(group('play-attempt-question', prompt(question.prompt, 'p'),
            el('p', question.correct === null ? t('yourResponse') + ' · ' + (question.labels?.join(' → ') || question.response || '—')
              : question.correct ? t('correct') : t('incorrect'))));
        }
        card.append(detail);
      }
      area.append(card);
    }
    const rates = new Map();
    for (const attempt of assignment.sensei_attempts || []) {
      for (const question of attempt.questions || []) {
        if (question.correct === null) continue;
        const key = JSON.stringify([question.id, question.prompt]);
        const rate = rates.get(key) || { prompt: question.prompt, correct: 0, total: 0 };
        rate.correct += Number(question.correct);
        rate.total++;
        rates.set(key, rate);
      }
    }
    if (rates.size) {
      area.append(el('h3', t('rates')),
        ...[...rates.values()].map(rate => group('quiz-entry', prompt(rate.prompt, 'p'),
          el('strong', percent.format(rate.correct / rate.total) + ' · ' +
            number(rate.correct) + ' / ' + number(rate.total)),
          el('meter', '', { class: 'play-rate-meter', min: '0', max: rate.total,
            value: rate.correct, 'aria-hidden': 'true' }))));
    }
    area.append(group('quiz-actions',
      button(t('exportCsv'), () => exportCsv(assignment)),
      button(t('back'), () => assignments(root, row, back, i18n, shareDetails))));
    root.replaceChildren(area);
    window.scrollTo(0, 0);
  }

  function createForm() {
    const title = el('input', '', { maxlength: 160, required: '', value: row.title || '' });
    const due = el('input', '', { type: 'datetime-local', required: '' });
    const max = el('input', '', { type: 'number', min: 1, max: 100, step: 1, inputmode: 'numeric' });
    const showAfter = el('input', '', { type: 'checkbox' });
    const status = el('p', '', { role: 'status' });
    const form = el('form', '', { class: 'quiz-entry' });
    const submit = el('button', t('createAssignment'), { class: 'quiz-button primary', type: 'submit' });
    form.append(field(t('assignmentTitle'), title), field(t('dueBy'), due),
      field(t('maxAttempts'), max), field(t('showAnswersAfter'), showAfter), submit, status);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const deadline = new Date(due.value);
      const limit = max.value === '' ? null : Number(max.value);
      if (!title.value.trim() || !(deadline.getTime() > Date.now()) ||
          (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 100))) {
        status.textContent = t('deadlineError');
        return;
      }
      submit.disabled = true;
      status.textContent = sensei('loading');
      try {
        const { data } = await window.AN.sb.auth.getSession();
        if (!data.session) throw new Error('unavailable');
        const id = crypto.randomUUID();
        const { error } = await window.AN.sb.from('sensei_assignments').insert({
          id, teacher_id: data.session.user.id, quiz_id: row.id,
          title: title.value.trim(), deadline: deadline.toISOString(),
          max_attempts: limit, show_answers_after: showAfter.checked
        }).select('id').single();
        if (error) throw error;
        const { pin } = await api({ action: 'create', token: crypto.randomUUID(),
          quiz: row.id, mode: 'self', timed: false, assignment: id },
          'Bearer ' + data.session.access_token);
        root.replaceChildren(panel(t('assignment'), el('h3', title.value.trim()),
          el('p', t('dueBy') + ': ' + date(deadline)),
          shareDetails(pin),
          group('quiz-actions',
            button(t('assignments'), () => assignments(root, row, back, i18n, shareDetails), true),
            done)));
      } catch {
        status.textContent = sensei('error');
        submit.disabled = false;
      }
    });
    return form;
  }

  const area = panel(t('assignments'), el('h3', row.title), createForm());
  if (!rows.length) area.append(el('p', t('noAssignments')));
  for (const assignment of rows) {
    const list = students(assignment);
    const sessions = [...(assignment.sensei_sessions || [])]
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    const card = group('quiz-entry', el('h3', assignment.title),
      el('p', t('dueBy') + ': ' + date(assignment.deadline) +
        (assignment.max_attempts ? ' · ' + t('maxAttempts').split(' (')[0] + ': ' +
          number(assignment.max_attempts) : '') +
        ' · ' + t('finishedStudents') + ' · ' + number(list.length)));
    const shareSlot = group('play-assignment-share');
    card.append(group('quiz-actions',
      button(sensei('results'), () => progress(assignment), true),
      button(t('share'), async () => {
        if (sessions.length) {
          shareSlot.replaceChildren(shareDetails(sessions[0].pin));
          return;
        }
        // Assignment saved but its room was never created: create it now.
        shareSlot.replaceChildren(el('p', sensei('loading')));
        try {
          const { data } = await window.AN.sb.auth.getSession();
          if (!data.session) throw new Error('unavailable');
          const { pin } = await api({ action: 'create', token: crypto.randomUUID(),
            quiz: row.id, mode: 'self', timed: false, assignment: assignment.id },
            'Bearer ' + data.session.access_token);
          sessions.unshift({ pin });
          shareSlot.replaceChildren(shareDetails(pin));
        } catch {
          shareSlot.replaceChildren(el('p', sensei('error')));
        }
      })), shareSlot);
    area.append(card);
  }
  area.append(done);
  root.replaceChildren(area);
}
