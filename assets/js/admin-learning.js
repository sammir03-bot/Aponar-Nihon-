(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const meaningful = ['lesson_complete', 'quiz_attempt', 'mock_exam_submit', 'signup'];
  const learning = meaningful.slice(0, 3);
  const activeEvents = learning.slice(0, 2);
  const levels = ['N5', 'N4', 'N3', 'N2', 'N1'];
  const statuses = ['Active', 'Cooling down', 'At risk', 'Dormant', 'Never started', 'New', 'Insufficient history'];
  const labels = {lesson_complete: 'Lesson completed', quiz_attempt: 'Quiz attempted', mock_exam_submit: 'Mock exam submitted', signup: 'Signed up'};
  const dayMs = 86400000;
  const missing = '—';
  const pageSize = 500;
  const trackingReleaseDate = '2026-12-08T00:00:00Z';
  const dateFormat = new Intl.DateTimeFormat('en', {month: 'short', day: 'numeric', year: 'numeric'});
  const timeFormat = new Intl.DateTimeFormat('en', {dateStyle: 'medium', timeStyle: 'short'});
  const dayLabel = new Intl.DateTimeFormat('en', {weekday: 'short'});
  const languageNames = new Intl.DisplayNames(['en'], {type: 'language', fallback: 'code'});
  const formatDate = value => value ? dateFormat.format(new Date(value)) : missing;
  const formatTime = value => value ? timeFormat.format(new Date(value)) : missing;
  const displayLanguage = value => {
    try { return value ? languageNames.of(value) : 'Unspecified'; }
    catch { return value; }
  };
  const timestamp = value => Date.parse(value) || 0;
  const name = student => student.full_name || 'Unnamed student';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const labelSubject = value => value.charAt(0).toUpperCase() + value.slice(1);
  const percent = value => Number.isFinite(value) ? `${Math.round(value)}%` : missing;
  const score = event => {
    const {score, max_score: max} = event.metadata || {};
    return Number.isFinite(score) && Number.isFinite(max) && max > 0 && score >= 0 && score <= max
      ? score / max * 100 : null;
  };
  const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  let students = [];

  function dayOffset(from, offset) {
    return new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
  }

  function engagement(lastStudy, joined, trackingStart, now) {
    if (lastStudy) {
      const days = Math.max(0, Math.floor((now - timestamp(lastStudy)) / dayMs));
      if (days < 14) return 'Active';
      if (days < 21) return 'Cooling down';
      if (days < 45) return 'At risk';
      return 'Dormant';
    }
    if (!trackingStart || timestamp(joined) < timestamp(trackingStart)) return 'Insufficient history';
    return now - timestamp(joined) >= 14 * dayMs ? 'Never started' : 'New';
  }

  // Request another page even after a short page, since the API can impose a lower limit.
  async function allRows(table, select, filter = query => query) {
    const rows = [];
    let cursor;
    while (true) {
      let query = filter(AN.sb.from(table).select(select)).order('id').limit(pageSize);
      if (cursor !== undefined) query = query.gt('id', cursor);
      const {data, error} = await query;
      if (error) throw error;
      if (!data.length) return rows;
      rows.push(...data);
      cursor = data.at(-1).id;
    }
  }

  function groupByUser(rows) {
    const grouped = new Map();
    for (const row of rows) {
      if (!grouped.has(row.user_id)) grouped.set(row.user_id, []);
      grouped.get(row.user_id).push(row);
    }
    return grouped;
  }

  function latest(values) {
    return values.filter(Boolean).reduce((last, value) => timestamp(value) > timestamp(last) ? value : last, null);
  }

  function collectStudents(profiles, events, progress, trackingStart, now) {
    const byUser = groupByUser(events);
    const progressByUser = groupByUser(progress);
    return profiles.map(profile => {
      const history = byUser.get(profile.id) || [];
      const records = progressByUser.get(profile.id) || [];
      const completed = new Map();
      for (const row of records) {
        if (row.module === 'lesson' && Number(row.progress) === 100) completed.set(row.item_key, row.metadata?.subject);
      }
      for (const event of history) {
        if (event.event_type === 'lesson_complete' && event.metadata?.item_key) {
          completed.set(event.metadata.item_key, event.metadata.subject);
        }
      }
      const quizzes = history.filter(event => event.event_type === 'quiz_attempt');
      const scores = quizzes.map(score).filter(Number.isFinite);
      const lastStudy = latest([
        history.find(event => learning.includes(event.event_type))?.created_at,
        ...records.filter(row => ['lesson', 'quiz', 'mock'].includes(row.module)).map(row => row.updated_at)
      ]);
      return {
        ...profile, history, records, completed, quizzes, scores, lastStudy,
        mocks: history.filter(event => event.event_type === 'mock_exam_submit'),
        lastActive: latest([profile.last_active_at, history[0]?.created_at, lastStudy]),
        status: engagement(lastStudy, profile.created_at, trackingStart, now),
        average: average(scores)
      };
    });
  }

  function metrics(pairs) {
    return pairs.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('');
  }

  function status(student) {
    return `<span class="status" data-status="${esc(student.status)}">${esc(student.status)}</span>`;
  }

  function studentLink(student) {
    return `<button type="button" class="student-link" data-student="${esc(student.id)}">${esc(name(student))}</button>`;
  }

  function eventText(event) {
    const meta = event.metadata || {};
    const points = score(event) !== null ? `${meta.score}/${meta.max_score}` : '';
    return [labels[event.event_type], meta.level, meta.subject && labelSubject(String(meta.subject)),
      meta.quiz_id || meta.mock_id || meta.item_key, points].filter(Boolean).join(' · ');
  }

  function feed(events, byId) {
    if (!events.length) return '<li class="muted">No meaningful activity recorded.</li>';
    return events.map(event => {
      const student = byId?.get(event.user_id);
      return `<li>${student ? studentLink(student) : ''}<div>${esc(eventText(event))}</div><time datetime="${esc(event.created_at)}">${esc(formatTime(event.created_at))}</time></li>`;
    }).join('');
  }

  function renderOverview(events, progress, trackingStart, now) {
    const week = Array.from({length: 8}, (_, index) => dayOffset(now, index - 6));
    const eligible = events.filter(event => activeEvents.includes(event.event_type) && timestamp(event.created_at) <= now);
    const unique = events => new Set(events.map(event => event.user_id)).size;
    const counts = week.slice(0, 7).map((day, index) => unique(eligible.filter(event => {
      const occurred = timestamp(event.created_at);
      return occurred >= day && occurred < week[index + 1];
    })));
    const peak = Math.max(1, ...counts);
    const attention = students.filter(student => ['Cooling down', 'At risk', 'Dormant', 'Never started'].includes(student.status))
      .sort((a, b) => Number(Boolean(b.lastStudy)) - Number(Boolean(a.lastStudy)) ||
        timestamp(a.lastStudy || a.created_at) - timestamp(b.lastStudy || b.created_at));
    const newStudents = students.filter(student => timestamp(student.created_at) >= week[0] && timestamp(student.created_at) <= now).length;
    $('dateRange').textContent = `${formatDate(week[0])} – ${formatDate(now)} · Local time`;
    $('activeToday').textContent = trackingStart ? counts[6] : missing;
    $('activeWeek').textContent = trackingStart ? unique(eligible.filter(event => timestamp(event.created_at) >= week[0])) : missing;
    $('totalStudents').textContent = students.length;
    $('newStudents').textContent = `+${newStudents} new signups this week`;
    $('attentionCount').textContent = trackingStart ? attention.length : missing;
    $('chart').innerHTML = week.slice(0, 7).map((day, index) => {
      const observed = trackingStart && timestamp(trackingStart) < week[index + 1];
      return `<li><strong>${observed ? counts[index] : missing}</strong><span class="track" aria-hidden="true"><span class="bar" style="height:${observed ? counts[index] / peak * 100 : 0}%"></span></span><time datetime="${esc(day.toISOString())}">${dayLabel.format(day)}</time></li>`;
    }).join('');
    $('attention').innerHTML = attention.slice(0, 5).map(student => `<li>${studentLink(student)} <small>${status(student)} · ${student.lastStudy ? 'Last studied ' + esc(formatDate(student.lastStudy)) : 'Joined ' + esc(formatDate(student.created_at))}</small></li>`).join('') ||
      '<li class="muted">No students identified from recorded learning.</li>';

    const lessonPairs = new Map();
    for (const student of students) {
      for (const subject of student.completed.values()) {
        const label = labelSubject(String(subject || 'Other'));
        lessonPairs.set(label, (lessonPairs.get(label) || 0) + 1);
      }
    }
    const summary = metrics([
      ['Unique lesson completions', trackingStart ? students.reduce((sum, student) => sum + student.completed.size, 0) : missing],
      ['Quiz attempts', trackingStart ? events.filter(event => event.event_type === 'quiz_attempt').length : missing],
      ['Average quiz score', percent(average(students.flatMap(student => student.scores)))],
      ['Mock submissions', trackingStart ? events.filter(event => event.event_type === 'mock_exam_submit').length : missing]
    ]);
    $('summary').innerHTML = $('learningSummary').innerHTML = summary;
    const distribution = metrics([...levels, 'Unspecified'].map(level => [level,
      students.filter(student => (levels.includes(student.jlpt_target) ? student.jlpt_target : 'Unspecified') === level).length]));
    $('levels').innerHTML = $('learningLevels').innerHTML = distribution;
    $('subjects').innerHTML = lessonPairs.size ? metrics([...lessonPairs].sort(([a], [b]) => a.localeCompare(b))) : '<div><dt>No completed lessons recorded.</dt><dd>—</dd></div>';
    const byId = new Map(students.map(student => [student.id, student]));
    $('recent').innerHTML = feed(events.slice(0, 8), byId);
    $('activityFeed').innerHTML = feed(events.slice(0, 50), byId);
    const lessonEvent = events.some(event => event.event_type === 'lesson_complete' && event.metadata?.tracking_version === 1);
    const lessonProgress = progress.some(row => row.module === 'lesson' && row.metadata?.tracking_version === 1);
    $('health').innerHTML = `<strong>Data health</strong> Lesson tracking wired · ${lessonEvent && lessonProgress ? 'events and progress observed' : 'awaiting lesson event and progress confirmation'} · ${trackingStart ? 'Coverage observed since ' + esc(formatDate(trackingStart)) + '. Earlier learning may be missing.' : 'Learning coverage pending.'} · Signup events ${events.some(event => event.event_type === 'signup') ? 'observed' : 'pending observation'}.`;
  }

  function selectOptions(id, values, describe = value => value) {
    const select = $(id);
    const previous = select.value;
    select.length = 1;
    for (const value of values) select.add(new Option(describe(value), value));
    if (values.includes(previous)) select.value = previous;
  }

  function filteredStudents() {
    const query = $('search').value.trim().toLowerCase();
    const level = $('levelFilter').value;
    const language = $('languageFilter').value;
    const status = $('statusFilter').value;
    const direction = $('sort').value === 'recent' ? -1 : 1;
    return students.filter(student =>
      `${student.full_name || ''} ${student.email || ''}`.toLowerCase().includes(query) &&
      (!level || (levels.includes(student.jlpt_target) ? student.jlpt_target : 'Unspecified') === level) &&
      (!language || (student.preferred_language || 'Unspecified') === language) &&
      (!status || student.status === status))
      .sort((a, b) => Number(Boolean(b.lastActive)) - Number(Boolean(a.lastActive)) ||
        direction * (timestamp(a.lastActive) - timestamp(b.lastActive)) || name(a).localeCompare(name(b)));
  }

  function renderStudents() {
    const matches = filteredStudents();
    $('matches').textContent = matches.length ? `${matches.length} of ${students.length} students` : 'No students match these filters.';
    $('export').disabled = !matches.length;
    $('studentRows').innerHTML = matches.map(student =>
      `<tr><td>${studentLink(student)}<small>${esc(student.email || missing)}</small></td><td>${esc(student.jlpt_target || missing)}</td><td>${esc(displayLanguage(student.preferred_language))}</td><td>${esc(formatDate(student.created_at))}</td><td>${esc(formatDate(student.lastStudy))}</td><td>${student.completed.size}</td><td>${percent(student.average)}</td><td>${status(student)}</td></tr>`).join('');
    $('studentCards').innerHTML = matches.map(student =>
      `<li>${studentLink(student)}<small>${esc(student.email || missing)}</small>${status(student)}<dl>${metrics([
        ['JLPT target', student.jlpt_target || missing], ['UI language', displayLanguage(student.preferred_language)],
        ['Joined', formatDate(student.created_at)], ['Last studied', formatDate(student.lastStudy)],
        ['Lessons completed', student.completed.size], ['Average quiz score', percent(student.average)]
      ])}</dl></li>`).join('');
  }

  function detailSection(title, content) {
    return `<section class="card"><h3>${title}</h3>${content}</section>`;
  }

  function openStudent(student) {
    $('studentTitle').textContent = name(student);
    const subjects = new Map();
    for (const subject of student.completed.values()) {
      const label = String(subject || 'other');
      subjects.set(label, (subjects.get(label) || 0) + 1);
    }
    const progress = [...subjects].sort(([a], [b]) => a.localeCompare(b)).map(([subject, count]) => [labelSubject(subject), count]);
    $('studentDetail').innerHTML =
      detailSection('Identity', `<dl class="metrics">${metrics([['Email', student.email || missing], ['Joined', formatDate(student.created_at)]])}</dl>`) +
      detailSection('Preferences', `<dl class="metrics">${metrics([
        ['JLPT target', student.jlpt_target || missing], ['UI language', displayLanguage(student.preferred_language)], ['Study Goal', student.study_goal || 'No study goal recorded']
      ])}</dl>`) +
      detailSection('Engagement', `${status(student)}<dl class="metrics">${metrics([
        ['Last studied', formatTime(student.lastStudy)], ['Last activity', formatTime(student.lastActive)]
      ])}</dl>`) +
      detailSection('Progress by subject', progress.length ? `<dl class="metrics">${metrics(progress)}</dl>` : '<p class="muted">No completed lessons recorded.</p>') +
      detailSection('Quiz performance', `<dl class="metrics">${metrics([
        ['Attempts', student.quizzes.length], ['Average', percent(student.average)],
        ['Latest', percent(student.quizzes.length ? score(student.quizzes[0]) : null)],
        ['Best', percent(student.scores.reduce((best, value) => Math.max(best, value), -Infinity))]
      ])}</dl>`) +
      detailSection('Mock history', `<ul class="rows">${student.mocks.length ? feed(student.mocks) : '<li class="muted">No mock submissions recorded.</li>'}</ul>`) +
      detailSection('Meaningful activity', `<ul class="rows">${feed(student.history.slice(0, 25))}</ul>`) +
      detailSection('Actions', `<button id="copyEmail" type="button" ${student.email ? '' : 'disabled'}>Copy email</button> <button id="exportStudent" type="button">Export student record</button><p id="drawerStatus" role="status"></p>`);
    $('copyEmail').onclick = async () => {
      try {
        await navigator.clipboard.writeText(student.email);
        $('drawerStatus').textContent = 'Email copied.';
      } catch {
        $('drawerStatus').textContent = 'Clipboard unavailable. Select the email in the Identity section to copy it.';
      }
    };
    $('exportStudent').onclick = () => exportCsv([student], 'aponar-student.csv');
    $('drawer').showModal();
  }

  function exportCsv(selection, filename) {
    const rows = [['Name', 'Email', 'JLPT level', 'UI language', 'Last activity'],
      ...selection.map(student => [student.full_name, student.email, student.jlpt_target, student.preferred_language, student.lastActive])];
    const cell = value => {
      const text = String(value ?? '');
      const safe = /^\s*[=+\-@]|^[\t\r\n]/.test(text) ? "'" + text : text;
      return '"' + safe.replaceAll('"', '""') + '"';
    };
    const url = URL.createObjectURL(new Blob(['\uFEFF', rows.map(row => row.map(cell).join(',')).join('\r\n')], {type: 'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function route(moveFocus = false) {
    const views = [...document.querySelectorAll('[data-view]')];
    const id = location.hash.slice(1);
    const section = views.find(view => view.id === id) || views[0];
    views.forEach(view => { view.hidden = view !== section; });
    document.querySelectorAll('nav a[href^="#"]').forEach(link => {
      if (link.hash === '#' + section.id) {
        link.setAttribute('aria-current', 'page');
        $('title').textContent = link.textContent;
      } else link.removeAttribute('aria-current');
    });
    $('dateRange').hidden = section.id !== 'overview';
    if (moveFocus) {
      $('title').focus({preventScroll:true});
      window.scrollTo(0, 0);
    }
  }

  async function refresh() {
    $('refresh').disabled = true;
    const status = $('health');
    status.dataset.state = '';
    status.textContent = 'Data health · Loading and checking coverage…';
    try {
      const [profiles, history, progress] = await Promise.all([
        allRows('profiles', 'id,email,full_name,jlpt_target,study_goal,created_at,last_active_at,preferred_language', query => query.neq('role', 'admin')),
        allRows('activity_events', 'id,user_id,event_type,metadata,created_at', query => query.in('event_type', meaningful)),
        allRows('student_progress', 'id,user_id,module,item_key,progress,score,metadata,updated_at')
      ]);
      const ids = new Set(profiles.map(profile => profile.id));
      const events = history.filter(event => ids.has(event.user_id))
        .sort((a, b) => timestamp(b.created_at) - timestamp(a.created_at) || b.id - a.id);
      const trackingStart = events.findLast(event => learning.includes(event.event_type) &&
        event.metadata?.tracking_version === 1 && timestamp(event.created_at) >= timestamp(trackingReleaseDate))?.created_at;
      students = collectStudents(profiles, events, progress, trackingStart, Date.now());
      selectOptions('levelFilter', [...levels, 'Unspecified']);
      selectOptions('statusFilter', statuses);
      selectOptions('languageFilter', [...new Set(students.map(student => student.preferred_language || 'Unspecified'))].sort(), displayLanguage);
      renderOverview(events, progress, trackingStart, new Date());
      renderStudents();
    } catch (error) {
      console.error(error);
      status.dataset.state = 'error';
      status.textContent = 'Data health · Refresh failed. Figures shown are from the last successful load.';
    } finally {
      $('refresh').disabled = false;
    }
  }

  async function start() {
    try {
      if (!window.AN) throw new Error('Account service unavailable');
      const session = await AN.session();
      if (!session) { location.replace('/auth.html'); return; }
      const admin = await AN.profile();
      if (admin?.role !== 'admin') { location.replace('/profile.html'); return; }
      const meta = session.user.user_metadata || {};
      const displayName = admin.full_name || meta.full_name || meta.name || 'Administrator';
      $('adminRole').textContent = 'Administrator';
      $('adminName').textContent = displayName;
      $('adminEmail').textContent = admin.email || session.user.email || '';
      $('adminInitials').textContent = displayName.trim().split(/\s+/).slice(0, 2)
        .map(part => Array.from(part)[0]).join('').toUpperCase();
      const photo = admin.avatar_url || meta.avatar_url || meta.picture;
      if (photo) {
        $('adminPhoto').onload = () => { $('adminPhoto').hidden = false; };
        $('adminPhoto').src = photo;
      }
      $('loadStatus').hidden = true;
      $('dashboard').hidden = false;
      $('logout').onclick = () => AN.logout().catch(() => {
        $('announcement').textContent = 'Sign-out failed. Try again.';
      });
      $('export').disabled = true;
      $('export').onclick = () => exportCsv(filteredStudents(), 'aponar-students.csv');
      $('refresh').onclick = refresh;
      $('resetStudentFilters').textContent = 'Reset filters';
      $('studentFilters').onsubmit = event => event.preventDefault();
      $('studentFilters').onreset = () => {
        // The native reset applies the form defaults after dispatching this event.
        requestAnimationFrame(() => { renderStudents(); $('search').focus(); });
      };
      $('search').addEventListener('input', renderStudents);
      for (const id of ['levelFilter', 'languageFilter', 'statusFilter', 'sort']) $(id).addEventListener('change', renderStudents);
      $('dashboard').addEventListener('click', event => {
        const id = event.target.closest('[data-student]')?.dataset.student;
        const student = id && students.find(student => student.id === id);
        if (student) openStudent(student);
      });
      window.addEventListener('hashchange', () => route(true));
      route();
      await refresh();
    } catch (error) {
      console.error(error);
      $('loadStatus').textContent = 'Could not verify administrator access. Refresh to try again.';
    }
  }

  start();
})();
