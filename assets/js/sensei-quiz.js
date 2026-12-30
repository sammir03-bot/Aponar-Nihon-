(() => {
  const i18n = window.AponarI18n;
  const t = key => i18n.t('quiz.' + key);
  const sensei = key => i18n.t('sensei.' + key);
  const db = () => window.AN.sb;
  const play = key => i18n.t('play.' + key);
  const types = ['mcq', 'multi_select', 'true_false', 'fill_blank', 'poll', 'word_cloud', 'open_ended', 'ranking', 'scale'];
  const ungraded = type => ['poll', 'word_cloud', 'open_ended', 'ranking', 'scale'].includes(type);
  const id = () => crypto.randomUUID();
  const makeOption = (option_text = '') => ({ id: id(), option_text });
  const choiceType = type => ['mcq', 'multi_select', 'poll', 'ranking'].includes(type);
  const optionText = (q, index) => q.question_type === 'true_false'
    ? ['○ ' + t('true'), '× ' + t('false')][index]
    : q.options[index].option_text;
  const typeIcons = { mcq: '▲', multi_select: '☑', true_false: '○×', fill_blank: '✎', poll: '▦',
    word_cloud: '☁', open_ended: '✍', ranking: '⇅', scale: '1–10' };
  const summaryFields = 'id,title,description,category,jlpt_level,content_language,status,updated_at';
  const sort = rows => rows.sort((a, b) => a.sort_order - b.sort_order);

  function el(tag, text = '', attrs = {}) {
    const node = document.createElement(tag);
    node.textContent = text;
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  function group(className, ...children) {
    const node = el('div', '', { class: className });
    node.append(...children);
    return node;
  }

  function icon(name, className = 'studio-icon') {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(ns, 'use');
    const shared = ['home', 'cap', 'chart', 'quiz', 'spark', 'arrow', 'clock', 'more', 'book'];
    const file = shared.includes(name) ? 'profile-icons' : 'sensei-art';
    use.setAttribute('href', '/assets/images/' + file + '.svg#' + name);
    svg.append(use);
    return svg;
  }

  // Categories are free text, so use the level as a stable fallback for custom names.
  function cover(row) {
    const category = [row.category, row.title].join(' ').normalize('NFKC').toLowerCase();
    const art = /grammar|ব্যাকরণ|文法|ぶんぽう|bunpou/.test(category) ? 'books'
      : /vocab|word|শব্দ|গোই|語彙|単語|ごい/.test(category) ? 'cards'
      : /kanji|কানজি|কাঞ্জি|漢字|かんじ/.test(category) ? 'brush'
      : /listen|audio|লিসেনিং|শ্রবণ|শোনা|聴解/.test(category) ? 'audio'
      : /reading|পড়া|読解/.test(category) ? 'books'
      : /speaking|কথা|会話/.test(category) ? 'crane'
      : ({ N5: 'cards', N4: 'brush', N3: 'books', N2: 'audio' })[row.jlpt_level] || 'crane';
    return group('library-art art-' + art, icon(art, 'studio-illustration'));
  }

  function button(text, action, { variant = '', disabled = false, label, pressed, glyph, dataAction } = {}) {
    const node = el('button', text, { type: 'button', class: 'quiz-button ' + variant });
    if (dataAction) node.dataset.action = dataAction;
    if (glyph) {
      node.classList.add('with-icon');
      node.prepend(icon(glyph));
    }
    node.onclick = action;
    node.disabled = disabled;
    if (label) node.setAttribute('aria-label', label);
    if (pressed !== undefined) node.setAttribute('aria-pressed', pressed);
    return node;
  }

  // Furigana markup 漢字{かんじ} (or <ruby>…<rt>…</rt></ruby>) renders as ruby;
  // everything else stays a text node, so authored content cannot inject HTML.
  function richText(text) {
    const node = el('span');
    let offset = 0;
    for (const match of String(text).matchAll(/<ruby>([^<>]+)<rt>([^<>]+)<\/rt><\/ruby>|([㐀-鿿豈-﫿々]+)\{([^{}]+)\}/gu)) {
      node.append(document.createTextNode(text.slice(offset, match.index)));
      const ruby = el('ruby', match[1] || match[3]);
      ruby.append(el('rt', match[2] || match[4]));
      node.append(ruby);
      offset = match.index + match[0].length;
    }
    node.append(document.createTextNode(text.slice(offset)));
    return node;
  }

  function richEl(tag, text) {
    const node = el(tag);
    node.append(richText(text));
    return node;
  }

  function field(key, value, update, config = {}) {
    const { choices, multiline, type = 'text', ...attrs } = config;
    const input = choices ? el('select') : multiline ? el('textarea') : el('input', '', { type });
    input.name = key;
    for (const [name, setting] of Object.entries(attrs)) input.setAttribute(name, setting);
    choices?.forEach(([val, label]) => input.add(new Option(label, val)));
    input.value = value ?? '';
    input.checked = type === 'checkbox' && value;
    input.addEventListener(choices || type === 'checkbox' ? 'change' : 'input', () => {
      update(type === 'checkbox' ? input.checked : input.value);
    });
    const label = el('label', '', { class: 'quiz-field' + (type === 'checkbox' ? ' quiz-checkbox' : '') });
    label.append(el('span', t(key)), input);
    return label;
  }

  function newKey() {
    return { correct_option_id: null, correct_option_ids: [], answer_text: '', accepted_alternatives: [] };
  }

  // Older rows carry only correct_option_id; normalize to the id set the
  // builder edits, so single-answer quizzes open exactly as before.
  function normalizeKey(key) {
    const next = { ...newKey(), ...(key || {}) };
    if (!Array.isArray(next.correct_option_ids) || !next.correct_option_ids.length) {
      next.correct_option_ids = next.correct_option_id ? [next.correct_option_id] : [];
    }
    if (!Array.isArray(next.accepted_alternatives)) next.accepted_alternatives = [];
    return next;
  }

  const correctIds = q => q.key.correct_option_ids?.length
    ? q.key.correct_option_ids
    : q.key.correct_option_id ? [q.key.correct_option_id] : [];

  function newQuestion(type = 'mcq') {
    return {
      id: id(), question_type: type, question_text: '', explanation: '', hint: '', media_path: null,
      points: ungraded(type) ? 0 : 1000, time_limit_sec: 30, word_bank_tiles: false,
      options: type === 'true_false' ? [makeOption('true'), makeOption('false')]
        : type === 'multi_select' ? [makeOption(), makeOption(), makeOption(), makeOption()]
        : choiceType(type) ? [makeOption(), makeOption()] : [],
      key: newKey()
    };
  }

  function copyQuestion(q) {
    const copy = structuredClone(q);
    copy.id = id();
    copy.key = normalizeKey(copy.key);
    copy.options.forEach(option => {
      const previous = option.id;
      option.id = id();
      if (copy.key.correct_option_id === previous) copy.key.correct_option_id = option.id;
      copy.key.correct_option_ids = copy.key.correct_option_ids
        .map(correctId => correctId === previous ? option.id : correctId);
    });
    return copy;
  }

  async function result(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  }

  function mount(content, owner, preferredLanguage) {
    const hero = document.querySelector('.quiz-hero');
    const home = document.getElementById('senseiHubHome');
    const profile = document.getElementById('teacherProfile');
    hero.querySelector('h1').textContent = 'Sensei Hub';
    hero.hidden = false;
    let view = 'dashboard';
    let cards = [];
    let dashboardState = 'loading';
    let quiz;
    let index = 0;
    let dirty = false;
    let writing = false;
    let busy = false;
    let pending = Promise.resolve(true);
    let debounce;
    let previewTimer;
    let preview;
    let saveState = '';
    let errors = [];
    let statusNode;
    let dashboardError = '';
    let bank = null;
    let aiGen = null;
    let shareNotice = '';
    let importOpen = false;
    let askTitle = false;
    let libraryQuery = '';
    let libraryStatus = '';
    const number = value => new Intl.NumberFormat(i18n.getLanguage()).format(value);

    function warnUnsaved(event) {
      if (dirty || writing) {
        event.preventDefault();
        event.returnValue = '';
      }
    }
    window.addEventListener('beforeunload', warnUnsaved);

    async function dashboard() {
      bank = null;
      clearTimeout(previewTimer);
      view = 'dashboard';
      dashboardState = 'loading';
      dashboardError = '';
      render(true);
      try {
        cards = await result(db().from('quizzes').select(summaryFields
          + ',quiz_questions(points,time_limit_sec)').eq('teacher_id', owner).order('updated_at', { ascending: false })) || [];
        dashboardState = '';
      } catch {
        dashboardState = 'error';
      }
      render();
    }

    async function load(row) {
      const data = await result(db().from('quizzes').select(summaryFields
        + ',quiz_questions(*,question_options(*),question_answer_keys(*))').eq('id', row.id).single());
      const questions = sort(data.quiz_questions).map(q => {
        const key = Array.isArray(q.question_answer_keys) ? q.question_answer_keys[0] : q.question_answer_keys;
        const { question_options, question_answer_keys, ...fields } = q;
        return { ...fields, options: sort(question_options), key: normalizeKey(key) };
      });
      delete data.quiz_questions;
      return { ...data, questions };
    }


    async function persist(snapshot, status, expected = snapshot.updated_at) {
      return result(db().rpc('save_sensei_quiz', {
        quiz_data: { ...snapshot, status }, expected_updated_at: expected
      }));
    }

    function setSaveState(state) {
      saveState = state;
      if (statusNode?.isConnected) statusNode.textContent = state ? t(state) : '';
    }

    function changed() {
      dirty = true;
      errors = [];
      content.querySelector('.quiz-errors')?.remove();
      setSaveState('saving');
      refreshReadiness();
      const selected = content.querySelector('.quiz-question-list [aria-pressed=true]');
      if (selected && quiz.questions[index]) selected.textContent = questionLabel(quiz.questions[index], index);
      clearTimeout(debounce);
      debounce = setTimeout(() => flush(), 650);
    }

    // Take snapshots in queue order, so a later write uses the last committed revision.
    function flush(status) {
      clearTimeout(debounce);
      pending = pending.then(async () => {
        if (!dirty && !status) return true;
        const snapshot = structuredClone(quiz);
        dirty = false;
        writing = true;
        setSaveState('saving');
        try {
          quiz.updated_at = await persist(snapshot, status || snapshot.status);
          if (status) quiz.status = status;
          setSaveState(dirty ? 'saving' : 'saved');
          return true;
        } catch (error) {
          dirty = true;
          setSaveState(error.message === 'quiz_conflict' ? 'conflict' : 'saveError');
          return false;
        } finally {
          writing = false;
        }
      });
      return pending;
    }

    function edit(next, step = 'settings') {
      quiz = next;
      index = 0;
      dirty = false;
      errors = [];
      saveState = 'saved';
      view = step;
      render(true);
    }

    async function dashboardAction(action) {
      if (busy) return;
      busy = true;
      dashboardError = '';
      render();
      try {
        await action();
      } catch {
        dashboardError = 'error';
      } finally {
        busy = false;
        render();
      }
    }

    // PR3 title-last: Create (or AI-first create) lands on Questions;
    // the title is asked in the publish flow if still empty.
    function create(withAi = false) {
      const next = {
        id: id(), title: '', description: '', category: '', jlpt_level: null, questions: [],
        content_language: i18n.normalizeLanguage(preferredLanguage) || i18n.getLanguage(), status: 'draft', updated_at: null
      };
      askTitle = false;
      edit(next, 'questions');
      changed();
      if (withAi) openAiGen();
    }

    function validate() {
      const issues = [];
      if (!quiz.title.trim()) issues.push({ key: 'needTitle' });
      if (!quiz.questions.length) issues.push({ key: 'needQuestion' });
      quiz.questions.forEach((q, questionIndex) => {
        const add = key => issues.push({ key, index: questionIndex });
        questionIssues(q).forEach(add);
      });
      return issues;
    }

    function questionIssues(q) {
      const issues = [];
      const add = key => issues.push(key);
        if (!q.question_text.trim()) add('needText');
        if (q.question_type === 'multi_select' &&
            (q.options.length < 3 || q.options.length > 6 || q.options.some(o => !o.option_text.trim()))) add('needMultiOptions');
        else if (choiceType(q.question_type) &&
            (q.options.length < 2 || q.options.length > 6 || q.options.some(o => !o.option_text.trim()))) add('needOptions');
        if (ungraded(q.question_type) && q.question_type !== 'poll' && q.question_type !== 'ranking' && q.options.length) add('needOptions');
        if (q.question_type === 'fill_blank' && !q.key.answer_text?.trim()) add('needAnswer');
        if (q.media_path && !/^https:\/\/[^\s]+$/.test(q.media_path)) add('needImageUrl');
        if (['mcq', 'true_false'].includes(q.question_type) &&
            !q.options.some((o, i) => o.id === q.key.correct_option_id && optionText(q, i).trim())) add('needAnswer');
        // Multi-select publish rule: at least two correct, at least one
        // wrong, every correct mark on a non-empty option.
        if (q.question_type === 'multi_select') {
          const marked = correctIds(q).filter(correctId =>
            q.options.some(o => o.id === correctId && o.option_text.trim()));
          if (marked.length < 2 || marked.length >= q.options.length) add('needMultiCorrect');
        }
      return issues;
    }

    function openPlay(action, row, back = dashboard) {
      view = 'play';
      document.body.dataset.senseiView = 'play';
      window.ANSenseiPlay[action](content, row, back);
      window.scrollTo(0, 0);
    }

    async function openBank() {
      const request = bank = { items: null, query: '' };
      render();
      try {
        const rows = await result(db().from('quiz_questions')
          .select('*,question_options(*),question_answer_keys(*)').limit(200)) || [];
        if (bank !== request) return;
        bank.items = rows.filter(row => row.quiz_id !== quiz.id).map(row => {
          const key = Array.isArray(row.question_answer_keys) ? row.question_answer_keys[0] : row.question_answer_keys;
          const { question_options, question_answer_keys, quiz_id, sort_order, ...fields } = row;
          return { ...fields, options: sort(question_options || []), key: normalizeKey(key) };
        });
      } catch {
        if (bank !== request) return;
        bank.items = [];
      }
      render();
    }

    function renderDashboard() {
      const header = group('quiz-toolbar', el('h2', sensei('quizzes')),
        group('quiz-actions',
          button(t('importQuiz'), () => {
            importOpen = !importOpen;
            render();
            content.querySelector(importOpen ? 'form input' : '.library-import')?.focus();
          }, { variant: 'library-import', glyph: 'import', dataAction: 'import', disabled: busy }),
          button(t('aiCreateQuiz'), () => create(true), { variant: 'primary library-ai', dataAction: 'ai-create', disabled: busy }),
          button(t('create'), () => create(), { variant: 'primary library-create', glyph: 'plus', dataAction: 'create', disabled: busy })));
      header.querySelector('.library-import').setAttribute('aria-expanded', String(importOpen));
      const area = group('quiz-card quiz-view quiz-library', header);
      if (shareNotice) {
        area.append(group('quiz-entry', el('p', t('shareCreated')),
          el('strong', shareNotice, { class: 'quiz-share-code', dir: 'ltr', tabindex: '-1' }),
          button(t('close'), () => { shareNotice = ''; render(); })));
      }
      if (importOpen) {
        const codeInput = el('input', '', { maxlength: 32, autocomplete: 'off' });
        const form = el('form', '', { class: 'quiz-entry' });
        const label = el('label', '', { class: 'quiz-field' });
        label.append(el('span', t('importCode')), codeInput);
        form.append(label, button(t('importQuiz'), () => {}, { variant: 'primary', disabled: busy }));
        form.querySelector('button').type = 'submit';
        form.addEventListener('submit', event => {
          event.preventDefault();
          const code = codeInput.value.trim();
          if (!code) return;
          dashboardAction(async () => {
            await result(db().rpc('import_sensei_share', { share_code: code }));
            importOpen = false;
            shareNotice = '';
            dashboardError = '';
            await dashboard();
          });
        });
        area.append(form);
      }
      if (dashboardState) {
        const status = el('p', sensei(dashboardState), { role: 'status' });
        area.append(status);
        if (dashboardState === 'error') area.append(button(sensei('retry'), dashboard));
      } else if (!cards.length) {
        const guide = el('ol', '', { class: 'studio-guide' });
        for (const [step, key] of ['quizSettings', 'addQuestion', 'publish'].entries()) {
          const item = el('li', t(key));
          item.prepend(el('span', number(step + 1)));
          guide.append(item);
        }
        area.append(group('studio-start', icon('crane', 'studio-illustration'), el('h3', t('empty')), guide));
      }
      if (dashboardError) area.append(el('p', sensei(dashboardError), { role: 'alert' }));
      const list = group('quiz-cards');
      const entries = [];
      // Search/filter operate on the teacher's already-loaded quiz summaries.
      // No extra queries, no writes, and no rebuilding inputs on each keystroke.
      if (!dashboardState && cards.length) {
        const search = el('input', '', { type: 'search', placeholder: t('librarySearch'), autocomplete: 'off' });
        search.value = libraryQuery;
        const searchLabel = el('label', '', { class: 'quiz-field library-search' });
        searchLabel.append(el('span', t('librarySearch'), { class: 'studio-sr' }), icon('search'), search);
        const status = el('select', '', { 'aria-label': t('libraryStatus') });
        for (const key of ['', 'draft', 'published', 'archived']) {
          status.add(new Option(key ? t(key) : t('libraryAll'), key));
        }
        status.value = libraryStatus;
        const statusLabel = el('label', '', { class: 'quiz-field library-status' });
        statusLabel.append(el('span', t('libraryStatus'), { class: 'studio-sr' }), status);
        const count = el('p', '', { class: 'library-count', role: 'status' });
        const empty = el('p', t('libraryNoMatch'), { class: 'quiz-empty library-no-match', hidden: '' });
        const normalize = text => String(text ?? '').normalize('NFKC').toLocaleLowerCase();
        const update = () => {
          libraryQuery = search.value;
          libraryStatus = status.value;
          const terms = normalize(libraryQuery).trim().split(/\s+/u).filter(Boolean);
          let visible = 0;
          for (const { row, node, haystack } of entries) {
            const matches = (!libraryStatus || row.status === libraryStatus) &&
              terms.every(term => haystack.includes(term));
            node.hidden = !matches;
            if (matches) visible++;
          }
          count.textContent = libraryStatus || terms.length
            ? number(visible) + ' / ' + number(cards.length) + ' · ' + sensei('quizzes') : '';
          empty.hidden = visible !== 0;
        };
        const summary = el('dl', '', { class: 'library-summary' });
        for (const [glyph, label, value] of [
          ['layers', sensei('quizzes'), cards.length],
          ['question', t('questions'), cards.reduce((sum, row) => sum + (row.quiz_questions?.length || 0), 0)],
          ['check', t('libraryReady'), cards.filter(row => row.status === 'published').length]
        ]) {
          const term = el('dt', label);
          term.prepend(icon(glyph));
          summary.append(group('library-metric', term, el('dd', number(value))));
        }
        area.append(summary, group('library-tools', searchLabel, statusLabel), count, empty);
        search.addEventListener('input', update);
        status.addEventListener('change', update);
        // Initial filtering runs after all existing action buttons are mounted.
        list.addEventListener('sensei:library-ready', update, { once: true });
      }
      for (const row of dashboardState ? [] : cards) {
        const questions = row.quiz_questions || [];
        const seconds = questions.reduce((sum, q) => sum + (q.time_limit_sec ?? 30), 0);
        const stats = el('dl', '', { class: 'quiz-stats' });
        for (const [key, value] of [
          ['questions', number(questions.length)],
          ['points', number(questions.reduce((sum, q) => sum + q.points, 0))],
          ['estimate', new Intl.NumberFormat(i18n.getLanguage(), {
            style: 'unit', unit: 'second', unitDisplay: 'short'
          }).format(seconds)]
        ]) {
          const item = group('quiz-stat', el('dt', t(key)), el('dd', value));
          stats.append(item);
        }
        const lead = group('quiz-actions library-lead');
        if (row.status === 'published') lead.append(
          button(t('launch'), () => openPlay('share', row), { variant: 'primary', glyph: 'launch', dataAction: 'run', disabled: busy }));
        lead.append(button(t('edit'), () => dashboardAction(async () => edit(await load(row))),
          { variant: row.status === 'draft' ? 'primary' : '', glyph: 'pen', dataAction: 'edit', disabled: busy }));
        if (row.status !== 'draft') lead.append(
          button(sensei('results'), () => openPlay('results', row), { glyph: 'chart', dataAction: 'results', disabled: busy }));
        const actions = group('quiz-actions library-management',
          button(t('duplicate'), () => dashboardAction(async () => {
            const source = await load(row);
            const title = [...(t('copy') + ' ' + source.title)].slice(0, 160).join('');
            const copy = { ...source, id: id(), title, updated_at: null,
              questions: source.questions.map(copyQuestion) };
            await persist(copy, 'draft');
            await dashboard();
          }), { glyph: 'copy', dataAction: 'duplicate', disabled: busy }));
        const shareCode = button(t('shareQuiz'), () => dashboardAction(async () => {
          shareNotice = await result(db().rpc('create_sensei_share', { target_quiz: row.id }));
          requestAnimationFrame(() => content.querySelector('.quiz-share-code')?.focus());
        }), { glyph: 'code', dataAction: 'share-code', disabled: busy });
        if (row.status !== 'archived') actions.append(button(t('archive'), () => dashboardAction(async () => {
          const source = await load(row);
          await persist(source, 'archived');
          await dashboard();
        }), { glyph: 'archive', dataAction: 'archive', disabled: busy }));
        actions.append(button(t('delete'), () => {
          if (!window.confirm(t('confirmDelete'))) return;
          dashboardAction(async () => {
            await result(db().from('quizzes').delete().eq('id', row.id).eq('updated_at', row.updated_at).select('id').single());
            await dashboard();
          });
        }, { glyph: 'delete', dataAction: 'delete', disabled: busy, variant: 'danger' }));
        const extra = el('details', '', { class: 'library-extra' });
        const toggle = el('summary', t('more'));
        toggle.prepend(icon('more'));
        extra.append(toggle, actions);
        const footer = group('library-footer');
        if (row.status === 'published') footer.append(
          button(play('assignHomework'), () => openPlay('assign', row), { glyph: 'quiz', dataAction: 'assign', disabled: busy }));
        footer.append(shareCode, extra);
        const metadata = group('library-meta');
        if (row.jlpt_level) metadata.append(el('span', row.jlpt_level, { class: 'library-level' }));
        if (row.category) metadata.append(el('span', row.category, { class: 'library-category' }));
        if (row.content_language && i18n.languages[row.content_language]) {
          metadata.append(el('span', i18n.languages[row.content_language].label));
        }
        const title = richEl('h3', row.title || t('untitled'));
        const badge = el('span', t(row.status), { class: 'quiz-badge', 'data-status': row.status });
        const heading = group('library-heading', cover(row),
          group('library-info', group('library-title', title, badge), metadata));
        const card = group('quiz-entry quiz-library-item', heading);
        if (row.description) card.append(richEl('p', row.description));
        card.append(stats, lead, footer);
        card.dataset.status = row.status;
        card.dataset.level = row.jlpt_level || '';
        let subjectHash = 0;
        for (const ch of (row.category || row.jlpt_level || '')) {
          subjectHash = (subjectHash * 31 + ch.codePointAt(0)) % 6;
        }
        card.dataset.subject = String(subjectHash);
        list.append(card);
        entries.push({ row, node: card, haystack: [row.title, row.description, row.category, row.jlpt_level,
          row.content_language, i18n.languages[row.content_language]?.label].filter(Boolean).join(' ').normalize('NFKC').toLocaleLowerCase() });
      }
      area.append(list);
      list.dispatchEvent(new Event('sensei:library-ready'));
      content.append(area);
      if (dashboardState) return;
      const more = el('ul', '', { class: 'sensei-hub-list' });
      const reports = el('li', '', { class: 'sensei-hub-entry' });
      const heading = el('h2', sensei('results'));
      heading.prepend(icon('chart'));
      reports.append(heading);
      const available = cards.filter(row => row.status !== 'draft');
      for (const row of available) {
        reports.append(button(row.title || t('untitled'), () => openPlay('results', row), { disabled: busy }));
      }
      if (!available.length) reports.append(el('p', play('empty')));
      more.append(reports);
      content.append(more);
    }

    function settings() {
      const heading = el('h2', t('quizSettings'));
      heading.prepend(icon('layers'));
      const area = group('quiz-card quiz-view studio-settings', heading);
      const update = key => value => { quiz[key] = value; changed(); };
      area.append(
        // PR3 AI-first also from the settings step.
        button(t('aiCreateQuiz'), () => { view = 'questions'; openAiGen(); }, { variant: 'primary' }),
        field('title', quiz.title, update('title'), { maxlength: 160 }),
        field('description', quiz.description, update('description'), { multiline: true, maxlength: 3000 }),
        field('category', quiz.category, update('category'), { maxlength: 120 }),
        group('quiz-columns',
          field('jlpt_level', quiz.jlpt_level, update('jlpt_level'), { choices: [['', '—'], ...['N5', 'N4', 'N3', 'N2', 'N1'].map(level => [level, level])] }),
          field('content_language', quiz.content_language, update('content_language'), {
            choices: Object.entries(i18n.languages).map(([code, entry]) => [code, entry.label])
          })),
        button(t('questions'), () => go('questions'), { variant: 'primary', glyph: 'arrow' })
      );
      return area;
    }

    function go(next) {
      view = next;
      render(true);
    }

    function mutateQuestions(action, focus = '[name=question_text]') {
      action();
      changed();
      render();
      content.querySelector(focus)?.focus({ preventScroll: true });
    }

    // Upload a question image from the device: resize/compress in the
    // browser, store in the existing public avatars bucket under the
    // teacher's own folder, and keep only the https URL on the question.
    async function uploadImage(q, file, note) {
      if (!file || !file.type.startsWith('image/')) { note.textContent = t('uploadImageError'); return; }
      note.textContent = t('uploadingImage');
      try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        let blob = null;
        for (const quality of [0.85, 0.7, 0.55, 0.4]) {
          blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', quality));
          if (blob && blob.size <= 250 * 1024) break;
        }
        if (!blob) throw new Error('encode');
        const bucket = db().storage.from('avatars');
        const path = owner + '/quiz/' + id() + '.jpg';
        const { error } = await bucket.upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
        if (error) throw error;
        q.media_path = bucket.getPublicUrl(path).data.publicUrl;
        changed();
        render();
      } catch (error) {
        console.error('quiz image upload failed', error);
        note.textContent = t('uploadImageError');
      }
    }

    function imageEditor(q, compact = false) {
      const wrap = group('quiz-image-editor' + (compact ? ' canvas-image' : ''));
      const note = el('p', '', { class: 'quiz-note', role: 'status' });
      const picker = el('input', '', { type: 'file', accept: 'image/*', class: 'quiz-file-picker',
        'aria-label': t('uploadImage') });
      picker.addEventListener('change', () => uploadImage(q, picker.files[0], note));
      const valid = /^https:\/\/[^\s]+$/.test(q.media_path || '');
      const preview = Object.assign(
        el('img', '', { class: 'play-question-image quiz-image-preview', alt: t('imageUrl'), loading: 'lazy', referrerpolicy: 'no-referrer' }),
        { hidden: !valid, ...(valid ? { src: q.media_path } : {}) });
      const actions = group('quiz-actions',
        button('⬆ ' + t('uploadImage'), () => picker.click(), { variant: 'primary' }));
      if (q.media_path) actions.append(button(t('removeImage'), () => {
        q.media_path = null;
        changed();
        render();
      }, { variant: 'danger' }));
      wrap.append(actions, picker, preview, note);
      // Canvas mode keeps the URL field under More; upload stays one tap.
      if (!compact) wrap.append(
        field('imageUrl', q.media_path || '', value => {
          q.media_path = value.trim() || null;
          changed();
          const ok = /^https:\/\/[^\s]+$/.test(q.media_path || '');
          preview.hidden = !ok;
          if (ok) preview.src = q.media_path; else preview.removeAttribute('src');
        }, { maxlength: 2048, inputmode: 'url', placeholder: 'https://…' }),
        el('p', t('imageUrlHint'), { class: 'quiz-note' }));
      wrap.addEventListener('dragover', event => event.preventDefault());
      wrap.addEventListener('drop', event => {
        event.preventDefault();
        uploadImage(q, event.dataTransfer.files[0], note);
      });
      return wrap;
    }

    // AI question drafting: the teacher states topic/rules, level, count,
    // type and languages; the server drafts questions; every generated
    // question is fully editable in the preview (text, options, correct
    // answer, explanation, delete, reorder, regenerate) before it is added
    // to the quiz, where normal builder editing takes over. Nothing is
    // saved or published by generation itself.
    function openAiGen() {
      // PR3: topic + count up front (default 5); level from the quiz,
      // languages from the UI, difficulty normal — the rest is one
      // 'More options' tap away. Preview-edit/publish guarantees unchanged.
      aiGen = aiGen || {
        topic: '', level: quiz.jlpt_level || 'N5', count: 5, type: 'mcq',
        quizLanguage: quiz.content_language || i18n.getLanguage(),
        explanationLanguage: i18n.getLanguage(), difficulty: 'normal',
        busy: false, error: '', preview: null, more: false
      };
      render();
      content.querySelector('[name=aiTopic]')?.focus();
    }

    async function callAiGen(count) {
      const session = (await db().auth.getSession()).data.session;
      if (!session?.access_token) throw new Error('sign_in_required');
      const response = await fetch('/api/sensei-ai', {
        method: 'POST',
        // Hard client deadline: never leave the teacher staring at a stuck
        // button (2026-12-15 bug). Server budget is 55s.
        signal: AbortSignal.timeout(70_000),
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({
          topic: aiGen.topic, level: aiGen.level, count, type: aiGen.type,
          quizLanguage: aiGen.quizLanguage, explanationLanguage: aiGen.explanationLanguage,
          difficulty: aiGen.difficulty
        })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok || !Array.isArray(payload.questions)) {
        throw new Error(payload?.error || 'ai_error');
      }
      return payload.questions;
    }

    function aiBusyTicker() {
      aiGen.startedAt = Date.now();
      aiGen.elapsed = 0;
      clearInterval(aiGen.ticker);
      aiGen.ticker = setInterval(() => {
        aiGen.elapsed = Math.floor((Date.now() - aiGen.startedAt) / 1000);
        render();
      }, 1000);
    }

    function aiBusyDone() {
      clearInterval(aiGen.ticker);
      aiGen.busy = false;
    }

    async function generateAi() {
      if (aiGen.busy || aiGen.topic.trim().length < 2) return;
      aiGen.busy = true;
      aiGen.error = '';
      aiBusyTicker();
      render();
      try {
        aiGen.preview = await callAiGen(aiGen.count);
      } catch (error) {
        aiGen.error = (error.message === 'ai_quota_no_groq' || error.message === 'ai_key_rejected' || error.message === 'ai_quota_exceeded') ? 'aiQuota' : error.message === 'rate_limited' ? 'aiRate'
          : error.message === 'sign_in_required' ? 'aiSignIn' : 'aiError';
      } finally {
        aiBusyDone();
        render();
      }
    }

    async function regenerateAi(questionIndex) {
      if (aiGen.busy) return;
      aiGen.busy = true;
      aiGen.error = '';
      aiBusyTicker();
      render();
      try {
        const [fresh] = await callAiGen(1);
        if (fresh) aiGen.preview[questionIndex] = fresh;
      } catch (error) {
        aiGen.error = (error.message === 'ai_quota_no_groq' || error.message === 'ai_key_rejected' || error.message === 'ai_quota_exceeded') ? 'aiQuota' : error.message === 'rate_limited' ? 'aiRate'
          : error.message === 'sign_in_required' ? 'aiSignIn' : 'aiError';
      } finally {
        aiBusyDone();
        render();
      }
    }

    function addAiQuestions() {
      const drafted = aiGen.preview.filter(q => q.question_text.trim()
        && q.options.every(option => option.trim())
        && (aiGen.type !== 'multi_select' ||
          ((q.correct_indexes?.length || 0) >= 2 && q.correct_indexes.length < q.options.length)));
      if (!drafted.length) return;
      mutateQuestions(() => {
        for (const draft of drafted) {
          const fresh = newQuestion(aiGen.type);
          fresh.question_text = draft.question_text.trim();
          fresh.explanation = draft.explanation.trim();
          fresh.options = draft.options.map(text => makeOption(text.trim()));
          const indexes = aiGen.type === 'multi_select' && draft.correct_indexes?.length
            ? draft.correct_indexes : [draft.correct_index];
          fresh.key.correct_option_ids = indexes
            .map(optionIndex => fresh.options[optionIndex]?.id).filter(Boolean);
          fresh.key.correct_option_id = fresh.key.correct_option_ids[0] || fresh.options[0].id;
          quiz.questions.push(fresh);
        }
        index = quiz.questions.length - drafted.length;
        aiGen.preview = null;
      });
    }

    function aiPanel() {
      const panel = group('quiz-entry quiz-ai-panel');
      const set = key => value => { aiGen[key] = value; };
      const languageChoices = Object.entries(i18n.languages).map(([code, entry]) => [code, entry.label]);
      const advanced = group('quiz-ai-advanced',
        group('quiz-columns',
          field('aiLevel', aiGen.level, set('level'), {
            choices: [...['N5', 'N4', 'N3', 'N2', 'N1'].map(level => [level, level]),
              ['custom', t('aiCustom')]]
          }),
          field('question_type', aiGen.type, set('type'), {
            choices: [['mcq', t('mcq')], ['multi_select', t('multi_select')], ['true_false', t('true_false')]]
          })),
        group('quiz-columns',
          field('aiDifficulty', aiGen.difficulty, set('difficulty'), {
            choices: [['easy', t('aiEasy')], ['normal', t('aiNormal')], ['hard', t('aiHard')]]
          }),
          field('aiQuizLanguage', aiGen.quizLanguage, set('quizLanguage'), { choices: languageChoices })),
        field('aiExplanationLanguage', aiGen.explanationLanguage, set('explanationLanguage'),
          { choices: languageChoices }));
      advanced.hidden = !aiGen.more;
      const moreToggle = button(t('moreOptions'), () => { aiGen.more = !aiGen.more; render(); },
        { variant: 'quiz-ai-more', pressed: Boolean(aiGen.more) });
      moreToggle.setAttribute('aria-expanded', String(Boolean(aiGen.more)));
      panel.append(
        el('h3', t('aiGenerate')),
        field('aiTopic', aiGen.topic, set('topic'),
          { multiline: true, maxlength: 500, placeholder: t('aiTopicHint') }),
        field('aiCount', aiGen.count, value => set('count')(Number(value)), {
          choices: [5, 10, 15, 20].map(count => [count, number(count)])
        }),
        moreToggle,
        advanced,
        group('quiz-actions',
          button(aiGen.busy ? t('aiMaking') + ' (' + number(aiGen.elapsed || 0) + 's)' : t('aiMake'), generateAi,
            { variant: 'primary', disabled: aiGen.busy }),
          button(t('close'), () => { aiGen = null; render(); }, { disabled: aiGen.busy }))
      );
      if (aiGen.error) {
        // Demo safety: AI failure always offers retry or the manual
        // canvas path — never a dead panel or endless spinner.
        panel.append(el('p', t(aiGen.error), { class: 'quiz-note', role: 'alert' }),
          group('quiz-actions',
            button(sensei('retry'), generateAi, { variant: 'primary', disabled: aiGen.busy }),
            button(t('addQuestion'), () => {
              aiGen = null;
              mutateQuestions(() => {
                quiz.questions.push(newQuestion('mcq'));
                index = quiz.questions.length - 1;
              });
            }, { disabled: aiGen.busy })));
      }
      if (aiGen.preview) {
        panel.append(el('p', t('aiPreviewNote'), { class: 'quiz-note' }));
        aiGen.preview.forEach((draft, questionIndex) => {
          const card = group('quiz-entry quiz-ai-question');
          const move = delta => {
            const target = questionIndex + delta;
            [aiGen.preview[questionIndex], aiGen.preview[target]] =
              [aiGen.preview[target], aiGen.preview[questionIndex]];
            render();
          };
          card.append(
            group('quiz-toolbar', el('strong', t('question') + ' ' + number(questionIndex + 1)),
              group('quiz-actions',
                button('↑', () => move(-1), { label: t('up'), disabled: questionIndex === 0 || aiGen.busy }),
                button('↓', () => move(1), {
                  label: t('down'), disabled: questionIndex === aiGen.preview.length - 1 || aiGen.busy
                }),
                button(t('aiRegenerate'), () => regenerateAi(questionIndex), { disabled: aiGen.busy }),
                button(t('deleteQuestion'), () => { aiGen.preview.splice(questionIndex, 1); render(); },
                  { variant: 'danger', disabled: aiGen.busy }))),
            field('question_text', draft.question_text,
              value => { draft.question_text = value; }, { multiline: true, maxlength: 1000 })
          );
          draft.options.forEach((option, optionIndex) => {
            const optionLabel = String.fromCharCode(65 + optionIndex);
            const input = el('input', '', {
              type: 'text', maxlength: 300, 'aria-label': t('option') + ' ' + optionLabel
            });
            input.value = option;
            input.oninput = () => { draft.options[optionIndex] = input.value; };
            const multi = aiGen.type === 'multi_select';
            const marked = multi
              ? (draft.correct_indexes || [draft.correct_index]).includes(optionIndex)
              : draft.correct_index === optionIndex;
            const mark = button(marked ? '✓' : '○', () => {
              if (multi) {
                const set = new Set(draft.correct_indexes || [draft.correct_index]);
                if (set.has(optionIndex)) set.delete(optionIndex); else set.add(optionIndex);
                draft.correct_indexes = [...set].sort((a, b) => a - b);
                draft.correct_index = draft.correct_indexes[0] ?? 0;
              } else {
                draft.correct_index = optionIndex;
                draft.correct_indexes = [optionIndex];
              }
              render();
            }, { label: t('mark') + ' ' + optionLabel, pressed: marked });
            card.append(group('quiz-option-row',
              el('span', optionLabel, { 'aria-hidden': 'true' }), input, mark));
          });
          card.append(field('explanation', draft.explanation,
            value => { draft.explanation = value; }, { multiline: true, maxlength: 1000 }));
          panel.append(card);
        });
        panel.append(group('quiz-actions',
          button(t('aiAddToQuiz') + ' (' + number(aiGen.preview.length) + ')', addAiQuestions,
            { variant: 'primary', disabled: aiGen.busy || !aiGen.preview.length }),
          button(t('aiDiscard'), () => { aiGen.preview = null; render(); }, { disabled: aiGen.busy })));
      }
      return panel;
    }

    function questionLabel(q, i) {
      return number(i + 1) + '. ' + typeIcons[q.question_type] + ' ' +
        (q.question_text.trim() || t(q.question_type)) + (questionIssues(q).length ? ' ⚠' : '');
    }

    function questions() {
      // A new question is always blank. Only the type, points and time limit
      // carry over from the current question — never its text or options.
      const add = () => mutateQuestions(() => {
        const current = quiz.questions[index];
        const fresh = newQuestion(current?.question_type || 'mcq');
        if (current) {
          fresh.time_limit_sec = current.time_limit_sec;
          if (!ungraded(fresh.question_type)) fresh.points = current.points;
        }
        quiz.questions.push(fresh);
        index = quiz.questions.length - 1;
      });
      const list = el('ol', '', { class: 'quiz-question-list' });
      quiz.questions.forEach((q, i) => {
        const item = el('li');
        const select = button(questionLabel(q, i), () => {
          index = i;
          render();
          content.querySelector('[name=question_text]')?.focus();
        }, { pressed: i === index });
        item.append(select);
        list.append(item);
      });
      const side = group('quiz-card quiz-question-nav', el('h2', t('questions')), list,
        button(t('addQuestion'), add, { variant: 'primary', glyph: 'plus' }),
        button(t('aiGenerate'), openAiGen, { variant: 'primary' }),
        button(t('questionBank'), openBank, { glyph: 'book' }));
      if (aiGen) side.append(aiPanel());
      if (bank) {
        const panel = group('quiz-entry');
        if (!bank.items) panel.append(el('p', sensei('loading')));
        else if (!bank.items.length) panel.append(el('p', t('bankEmpty')));
        else {
          const search = el('input', '', { type: 'search', 'aria-label': t('bankSearch'), placeholder: t('bankSearch') });
          search.value = bank.query;
          const listNode = group('quiz-bank-list');
          const draw = () => {
            const query = bank.query.trim().toLowerCase();
            listNode.replaceChildren(...bank.items
              .filter(item => !query || item.question_text.toLowerCase().includes(query))
              .slice(0, 50)
              .map(item => button((item.question_text.trim() || t(item.question_type)) + ' · ' + t(item.question_type),
                () => mutateQuestions(() => {
                  quiz.questions.push(copyQuestion(item));
                  index = quiz.questions.length - 1;
                  bank = null;
                }))));
          };
          search.addEventListener('input', () => { bank.query = search.value; draw(); });
          draw();
          panel.append(search, listNode);
        }
        panel.append(button(t('close'), () => { bank = null; render(); }));
        side.append(panel);
      }
      const q = quiz.questions[index];
      const editor = group('quiz-card quiz-view');
      const layout = group('quiz-editor', side, editor);
      if (!q) {
        editor.append(group('studio-start', icon('cards', 'studio-illustration'), el('p', t('needQuestion'))));
        return layout;
      }

      const move = delta => mutateQuestions(() => {
        const target = index + delta;
        quiz.questions.splice(index, 1);
        quiz.questions.splice(target, 0, q);
        index = target;
      });
      const update = key => value => {
        q[key] = value;
        changed();
      };
      // PR3 Kahoot-style canvas: one screen per question — big question
      // field, image tap area, colored 2x2 answer boxes typed in place,
      // time/points chips, everything else collapsed under More.
      const canvas = choiceType(q.question_type) || q.question_type === 'true_false';
      editor.classList.toggle('quiz-canvas', canvas);
      const questionField = field('question_text', q.question_text, update('question_text'),
        { multiline: true, maxlength: 3000 });
      if (canvas) questionField.classList.add('canvas-question');
      const menu = el('details', '', { class: 'canvas-menu' });
      menu.append(el('summary', '⋯', { 'aria-label': t('more') }),
        button(t('duplicateQuestion'), () => mutateQuestions(() => {
          quiz.questions.splice(index + 1, 0, copyQuestion(q));
          index++;
        })),
        button(t('deleteQuestion'), () => mutateQuestions(() => {
          quiz.questions.splice(index, 1);
          index = Math.max(0, Math.min(index, quiz.questions.length - 1));
        }), { variant: 'danger' }));
      editor.append(
        group('quiz-toolbar', el('h2', t('question') + ' ' + number(index + 1)),
          group('quiz-actions',
            button('↑', () => move(-1), { label: t('up'), disabled: index === 0 }),
            button('↓', () => move(1), { label: t('down'), disabled: index === quiz.questions.length - 1 }),
            menu)),
        field('question_type', q.question_type, type => mutateQuestions(() => {
          const fresh = newQuestion(type);
          Object.assign(q, {
            question_type: type, options: fresh.options, key: fresh.key,
            word_bank_tiles: false, points: ungraded(q.question_type) || ungraded(type) ? fresh.points : q.points
          });
        }, '[name=question_type]'), { choices: types.map(type => [type, t(type)]) }),
        questionField
      );
      if (canvas) editor.append(imageEditor(q, true));
      if (['word_cloud', 'open_ended', 'scale'].includes(q.question_type)) {
        editor.append(el('p', t('ungradedNote'), { class: 'quiz-note poll-note' }));
      } else if (q.question_type === 'fill_blank') {
        editor.append(
          field('answer_text', q.key.answer_text, value => { q.key.answer_text = value; changed(); }, { maxlength: 500 }),
          field('accepted_alternatives', q.key.accepted_alternatives.join('\n'), value => {
            q.key.accepted_alternatives = value.split('\n');
            changed();
          }, { multiline: true, maxlength: 3000 }),
          field('word_bank_tiles', q.word_bank_tiles, update('word_bank_tiles'), { type: 'checkbox' }),
          el('p', t('normalization'), { class: 'quiz-note' })
        );
      } else {
        if (q.question_type === 'multi_select') {
          editor.append(el('p', t('multiHint'), { class: 'quiz-note poll-note' }));
        }
        editor.append(renderOptions(q));
      }
      // Compact preset chips instead of a number input / 51-option list.
      const second = value => new Intl.NumberFormat(i18n.getLanguage(),
        { style: 'unit', unit: 'second', unitDisplay: 'short' }).format(value);
      const timePresets = [10, 20, 30, 60, 90];
      if (q.time_limit_sec && !timePresets.includes(q.time_limit_sec)) {
        timePresets.push(q.time_limit_sec);
        timePresets.sort((a, b) => a - b);
      }
      const pointPresets = [0, 500, 1000, 2000];
      if (!pointPresets.includes(q.points)) pointPresets.push(q.points);
      const chips = group('canvas-chips',
        ...(ungraded(q.question_type) ? [] : [
          field('points', q.points, value => update('points')(Number(value)),
            { choices: pointPresets.map(points => [points, number(points)]) })
        ]),
        field('time_limit_sec', q.time_limit_sec,
          value => update('time_limit_sec')(value ? Number(value) : null),
          { choices: [['', t('off')], ...timePresets.map(seconds => [seconds, second(seconds)])] }));
      const more = el('details', '', { class: 'canvas-more' });
      more.append(el('summary', t('moreOptions')),
        ...(canvas ? [] : [imageEditor(q)]),
        ...(canvas ? [field('imageUrl', q.media_path || '', value => {
          q.media_path = value.trim() || null;
          changed();
          const preview = content.querySelector('.canvas-image .quiz-image-preview');
          const ok = /^https:\/\/[^\s]+$/.test(q.media_path || '');
          if (preview) {
            preview.hidden = !ok;
            if (ok) preview.src = q.media_path; else preview.removeAttribute('src');
          }
        }, { maxlength: 2048, inputmode: 'url', placeholder: 'https://…' })] : []),
        field('explanation', q.explanation, update('explanation'), { multiline: true, maxlength: 3000 }),
        field('hint', q.hint, update('hint'), { maxlength: 1000 }));
      const addNext = button('+ ' + t('addQuestion'), add, { variant: 'primary', label: t('addQuestion') });
      addNext.classList.add('quiz-add-next');
      editor.append(chips, more,
        group('canvas-sticky-bar', addNext,
          button(t('preview'), startPreview)));
      return layout;
    }

    // PR3 canvas answer boxes: same colors/shapes as live play, type
    // directly inside the colored box, correct circle inside the box.
    function renderOptions(q) {
      const shapes = ['▲', '◆', '●', '■', '▲', '●'];
      const choices = el('fieldset', '', { class: 'quiz-options canvas-answers' });
      choices.append(el('legend', t('options')));
      const keyButtons = [];
      const boxes = [];
      q.options.forEach((option, i) => {
        const optionLabel = String.fromCharCode(65 + i);
        const row = group('quiz-option-row canvas-box tile-' + (i % 6));
        boxes.push(row);
        row.append(el('span', shapes[i % shapes.length],
          { class: 'canvas-shape', 'aria-hidden': 'true' }));
        if (choiceType(q.question_type)) {
          const input = el('textarea', '', { maxlength: 500, rows: 2,
            'aria-label': t('option') + ' ' + optionLabel });
          input.value = option.option_text;
          input.oninput = () => { option.option_text = input.value; changed(); };
          row.append(input);
        } else {
          row.append(el('strong', optionText(q, i), { class: 'canvas-tf-label' }));
        }
        if (!ungraded(q.question_type)) {
          const isTrueFalse = q.question_type === 'true_false';
          const multi = q.question_type === 'multi_select';
          const isCorrect = () => multi
            ? correctIds(q).includes(option.id)
            : q.key.correct_option_id === option.id;
          const mark = button(isCorrect() ? '✓' : '', () => {
            if (multi) {
              // Toggle this option in the correct set; the first marked
              // option (in option order) stays in correct_option_id for
              // older readers.
              const set = new Set(correctIds(q));
              if (set.has(option.id)) set.delete(option.id); else set.add(option.id);
              q.key.correct_option_ids = q.options
                .filter(item => set.has(item.id)).map(item => item.id);
              q.key.correct_option_id = q.key.correct_option_ids[0] || null;
              keyButtons.forEach((control, index) => {
                const on = set.has(q.options[index].id);
                control.setAttribute('aria-pressed', String(on));
                control.textContent = on ? '✓' : '';
                boxes[index].classList.toggle('is-correct', on);
              });
            } else {
              q.key.correct_option_id = option.id;
              q.key.correct_option_ids = [option.id];
              keyButtons.forEach((control, index) => {
                control.setAttribute('aria-pressed', String(index === i));
                control.textContent = index === i ? '✓' : '';
                boxes[index].classList.toggle('is-correct', index === i);
              });
            }
            changed();
          }, { label: isTrueFalse ? optionText(q, i) : t('mark') + ' ' + optionLabel,
            pressed: isCorrect(), variant: 'canvas-mark' });
          if (isCorrect()) row.classList.add('is-correct');
          keyButtons.push(mark);
          row.append(mark);
        }
        if (choiceType(q.question_type) &&
            q.options.length > (q.question_type === 'multi_select' ? 3 : 2)) {
          row.append(button('×', () => mutateQuestions(() => {
            q.options.splice(i, 1);
            q.key.correct_option_ids = correctIds(q).filter(correctId => correctId !== option.id);
            if (q.key.correct_option_id === option.id) {
              q.key.correct_option_id = q.key.correct_option_ids[0] || null;
            }
          }), { label: t('removeOption') + ' ' + optionLabel, variant: 'danger canvas-remove' }));
        }
        choices.append(row);
      });
      if (choiceType(q.question_type) && q.options.length < 6) {
        choices.append(button('+ ' + t('addOption'), () => {
          mutateQuestions(() => q.options.push(makeOption()), '.canvas-box:last-of-type textarea');
        }, { variant: 'canvas-add-option' }));
      }
      return choices;
    }

    function startPreview() {
      if (!quiz.questions.length) {
        errors = [{ key: 'needQuestion' }];
        render();
        return;
      }
      clearTimeout(debounce);
      preview = { questions: structuredClone(quiz.questions), index: 0, reveal: false, selection: '', from: view };
      showPreviewQuestion();
    }

    function showPreviewQuestion() {
      clearTimeout(previewTimer);
      const question = preview.questions[preview.index];
      preview.reveal = false;
      preview.selection = '';
      preview.startedAt = performance.now();
      go('preview');
      if (question?.time_limit_sec) {
        previewTimer = setTimeout(reveal, question.time_limit_sec * 1000);
      }
    }

    function reveal() {
      clearTimeout(previewTimer);
      preview.reveal = true;
      render(true);
    }

    function renderPreview() {
      const q = preview.questions[preview.index];
      const area = group('quiz-card quiz-preview quiz-view');
      const back = button(t('backEditor'), () => {
        clearTimeout(previewTimer);
        go(preview.from);
        if (dirty) changed();
      });
      area.append(group('quiz-toolbar', el('h2', t('preview')), back));
      if (!q) {
        const sparks = el('div', '', { class: 'quiz-podium', 'aria-hidden': 'true' });
        for (const shape of ['✦', '●', '★', '●', '✦']) sparks.append(el('span', shape));
        area.append(group('quiz-finish', sparks, el('h3', t('finished')),
          button(t('replay'), () => { preview.index = 0; showPreviewQuestion(); }, { variant: 'primary' })));
        return area;
      }
      const progress = el('progress', '', { value: preview.index + 1, max: preview.questions.length, 'aria-label': t('questions') });
      area.append(group('quiz-toolbar',
        el('span', number(preview.index + 1) + ' / ' + number(preview.questions.length), { class: 'quiz-badge' }), progress));
      if (q.time_limit_sec && !preview.reveal) {
        const bar = el('div', '', { class: 'quiz-timer', role: 'img', 'aria-label': t('time_limit_sec') });
        const fill = el('span');
        fill.style.animationDuration = q.time_limit_sec + 's';
        fill.style.animationDelay = -(performance.now() - preview.startedAt) + 'ms';
        bar.append(fill);
        const duration = new Intl.NumberFormat(i18n.getLanguage(), {
          style: 'unit', unit: 'second', unitDisplay: 'short'
        }).format(q.time_limit_sec);
        area.append(group('quiz-toolbar', bar, el('span', duration, { class: 'quiz-note' })));
      }
      area.append(richEl('h3', q.question_text || t('untitled')));
      if (/^https:\/\/[^\s]+$/.test(q.media_path || '')) {
        area.append(el('img', '', { src: q.media_path, alt: t('imageUrl'), class: 'play-question-image', loading: 'lazy', referrerpolicy: 'no-referrer' }));
      }
      if (!preview.reveal && q.hint?.trim()) {
        const hint = el('details');
        hint.append(el('summary', t('hint')), richEl('p', q.hint));
        area.append(hint);
      }
      if (!preview.reveal && ['fill_blank', 'word_cloud', 'open_ended'].includes(q.question_type)) {
        area.append(field('yourAnswer', preview.selection, value => { preview.selection = value; },
          { maxlength: q.question_type === 'word_cloud' ? 40 : q.question_type === 'open_ended' ? 300 : 500,
            multiline: q.question_type === 'open_ended' }));
      }
      if (!preview.reveal && q.question_type === 'scale') {
        const scale = group('play-scale', ...Array.from({ length: 10 }, (_, i) => button(String(i + 1), () => {
          preview.selection = String(i + 1); render();
        }, { pressed: preview.selection === String(i + 1) })));
        area.append(scale);
      }
      if (q.options.length) {
        const options = group('quiz-preview-options');
        const controls = q.options.map((option, i) => { const control = button('', () => {
          if (q.question_type === 'multi_select') {
            const picked = new Set(preview.selection ? preview.selection.split(',') : []);
            if (picked.has(option.id)) picked.delete(option.id); else picked.add(option.id);
            preview.selection = [...picked].join(',');
            render();
            return;
          }
          if (q.question_type === 'ranking') {
            const picked = preview.selection ? preview.selection.split(',') : [];
            if (!picked.includes(option.id)) picked.push(option.id);
            preview.selection = picked.join(',');
            render();
            return;
          }
          preview.selection = option.id;
          controls.forEach((control, j) => control.setAttribute('aria-pressed', String(j === i)));
        }, {
          pressed: ['ranking', 'multi_select'].includes(q.question_type)
            ? preview.selection.split(',').includes(option.id) : preview.selection === option.id,
          variant: preview.reveal && correctIds(q).includes(option.id) ? 'correct' : '',
          disabled: preview.reveal
        }); control.append(richText(optionText(q, i) || '—')); return control; });
        options.append(...controls);
        area.append(options);
      }
      if (!preview.reveal) {
        if (q.question_type === 'multi_select') {
          area.append(el('p', play('multiHint'), { class: 'poll-hint' }));
        }
        area.append(button(t('reveal'), reveal, { variant: 'primary' }));
      } else {
        const answer = q.question_type === 'fill_blank' ? q.key.answer_text :
          q.options.filter(option => correctIds(q).includes(option.id))
            .map(option => optionText(q, q.options.indexOf(option))).join(' + ');
        const result = group('quiz-reveal', el('strong', t(ungraded(q.question_type) ? 'pollReveal' : 'answer_text')));
        if (!ungraded(q.question_type)) result.append(richEl('p', answer?.trim() || t('needAnswer')));
        else if (preview.selection) {
          const selected = q.options.length ? preview.selection.split(',').map(id =>
            q.options.find(option => option.id === id)?.option_text).join(' → ') : preview.selection;
          result.append(richEl('p', selected));
        }
        if (q.explanation?.trim()) result.append(richEl('p', q.explanation));
        area.append(result, button(t(preview.index + 1 === preview.questions.length ? 'finish' : 'next'), () => {
          preview.index++;
          showPreviewQuestion();
        }, { variant: 'primary' }));
      }
      return area;
    }

    function refreshReadiness() {
      const note = content.querySelector('.quiz-readiness');
      if (!note) return;
      const issues = validate();
      if (note.dataset.issues === String(issues.length)) return;
      note.dataset.issues = String(issues.length);
      note.dataset.ready = String(!issues.length);
      note.textContent = issues.length ? t('notReadyPublish') + ' (' + number(issues.length) + ')'
        : t('readyPublish');
      note.prepend(icon(issues.length ? 'clock' : 'check'));
    }

    function renderEditor() {
      const steps = group('quiz-steps');
      for (const [step, key] of [['settings', 'quizSettings'], ['questions', 'questions'], ['preview', 'preview']]) {
        const control = button(t(key), step === 'preview' ? startPreview : () => go(step), { disabled: busy });
        const complete = view === 'questions' && step === 'settings' && quiz.title.trim();
        control.prepend(el('span', complete ? '✓' : number(steps.childElementCount + 1), { 'aria-hidden': 'true' }));
        if (view === step) control.setAttribute('aria-current', 'step');
        steps.append(control);
      }
      statusNode = el('p', saveState ? t(saveState) : '', { class: 'quiz-save-status', role: 'status' });
      const back = button(sensei('quizzes'), async () => {
        if (busy) return;
        busy = true;
        render();
        const saved = await flush();
        busy = false;
        if (saved && !dirty) await dashboard();
        else render();
      }, { glyph: 'back', disabled: busy });
      const actions = group('quiz-actions',
        button(sensei('save'), () => flush(), { glyph: 'save', disabled: busy }),
        button(t('publish'), async () => {
          if (busy) return;
          errors = validate();
          if (errors.length) {
            // PR3 title-last: ask for the title right here, in publish.
            askTitle = !quiz.title.trim();
            render();
            (content.querySelector('.quiz-title-ask input') ||
              content.querySelector('.quiz-errors'))?.focus();
            return;
          }
          askTitle = false;
          busy = true;
          render();
          await flush('published');
          busy = false;
          render();
        }, { variant: 'primary', glyph: 'send', disabled: busy }));
      if (quiz.status === 'published') actions.append(button(t('launch'), async () => {
        if (await flush('published')) {
          const step = view;
          openPlay('share', quiz, () => go(step));
        }
      }, { glyph: 'launch', disabled: busy }));
      const readiness = el('p', '', { class: 'quiz-note quiz-readiness' });
      content.append(group('quiz-card quiz-editor-top',
        group('quiz-toolbar editor-heading', back, el('span', t(quiz.status), { class: 'quiz-badge', 'data-status': quiz.status })),
        group('editor-workspace', steps, actions),
        group('editor-state', statusNode, readiness)));
      refreshReadiness();
      if (askTitle && !quiz.title.trim()) {
        content.append(group('quiz-card quiz-title-ask',
          el('p', t('needTitle'), { class: 'quiz-note' }),
          field('title', quiz.title, value => { quiz.title = value; changed(); },
            { maxlength: 160 })));
      }
      if (errors.length) {
        const errorList = el('ul', '', { class: 'quiz-errors', role: 'alert', tabindex: '-1' });
        for (const error of errors) {
          const item = el('li');
          if (error.index === undefined) item.textContent = t(error.key);
          else item.append(button(t('question') + ' ' + number(error.index + 1) + ' · ' + t(error.key), () => {
            index = error.index;
            go('questions');
          }));
          errorList.append(item);
        }
        content.append(errorList);
      }
      const pane = view === 'settings' ? settings() : questions();
      if (busy) pane.inert = true;
      content.append(pane);
    }

    function render(focusHeading = false) {
      home.replaceChildren(icon('home'), sensei('home'));
      profile.replaceChildren(icon('cap'), sensei('teacherProfile'));
      hero.querySelector('.studio-brand p').textContent = sensei('description');
      if (view === 'play') return;
      document.body.dataset.senseiView = view;
      content.replaceChildren();
      if (view === 'dashboard') renderDashboard();
      else if (view === 'preview') content.append(renderPreview());
      else renderEditor();
      if (focusHeading) {
        const activeHeading = content.querySelector('h2') || hero.querySelector('h1');
        activeHeading.tabIndex = -1;
        activeHeading.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
    }

    content.classList.add('quiz-hub');
    window.addEventListener('aponar:languagechange', () => render());
    dashboard();
  }

  window.ANSenseiQuiz = { mount };
})();
