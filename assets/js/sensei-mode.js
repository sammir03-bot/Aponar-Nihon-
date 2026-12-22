(() => {
  const i18n = window.AponarI18n;
  const page = document.body.dataset.page;
  const onboardingUrl = '/onboarding.html';
  const homeUrl = '/';
  const hubUrl = '/sensei-hub.html';
  const modes = ['student', 'teacher'];
  const t = key => i18n.t('sensei.' + key);
  const sessionKey = 'sb-xgudgxnkolpqfovfmijl-auth-token';

  function step(profile) {
    // Keep the app usable during a staggered database and website rollout.
    if (typeof profile?.onboarding_completed !== 'boolean') return 'done';
    if (!profile.onboarding_completed && !profile.onboarding_language_selected) return 'language';
    if (!modes.includes(profile.active_mode)) return 'mode';
    return profile.onboarding_completed ? 'done' : 'profile';
  }

  function element(tag, text, properties) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return Object.assign(node, properties);
  }

  function button(text, type = 'button') {
    return element('button', text, { className: 'sensei-button', type });
  }

  function translatedElement(tag, key) {
    const node = element(tag, t(key));
    node.dataset.i18n = 'sensei.' + key;
    return node;
  }

  function field(form, key, input, optional = true, labelKey = key) {
    const label = element('label', '', { className: 'sensei-field' });
    const caption = element('span');
    caption.append(translatedElement('span', labelKey));
    if (optional) caption.append(' · ', translatedElement('span', 'optional'));
    input.name = key;
    if (!optional) input.required = true;
    label.append(caption, input);
    form.append(label);
  }

  function options(select, values) {
    for (const [value, label] of values) select.add(new Option(label, value));
    return select;
  }

  async function updateProfile(values, filters) {
    const session = await window.AN.session();
    if (!session) throw new Error('Session required');
    const query = window.AN.sb.from('profiles').update(values).eq('id', session.user.id);
    const { error } = await filters(query);
    if (error) throw error;
  }

  function onboard(content, profile, session, run) {
    const preferred = i18n.normalizeLanguage(profile.preferred_language);
    const stored = i18n.normalizeLanguage(localStorage.getItem('aponarNihonLanguage'));
    const currentStep = step(profile);
    if (currentStep !== 'language') {
      // Completed accounts: device choice only — the profile language must
      // not silently switch the UI when Sensei Hub opens (2026-12-22 fix).
      // Mid-onboarding, the profile language is the explicit choice the
      // user just made in the language step, so resuming it is intended.
      const language = profile.onboarding_completed
        ? stored || i18n.getLanguage()
        : preferred || stored || i18n.getLanguage();
      i18n.setLanguage(language, { persistProfile: false });
    }

    const headingKey = { language: 'language', mode: 'who', profile: 'createProfile' };
    const heading = element('h1', t(headingKey[currentStep]));
    const hero = element('header', '', { className: 'sensei-onboarding-hero' });
    const brand = element('div', '', { className: 'sensei-onboarding-brand' });
    brand.append(element('img', '', { src: '/logo.png', alt: '', width: 34, height: 34 }), 'Aponar Nihon');
    const progress = element('ol', '', { className: 'sensei-progress' });
    progress.setAttribute('role', 'list');
    ['Language', 'Mode', 'Profile'].forEach((key, index) => {
      const item = element('li');
      const number = element('span', String(index + 1), { className: 'sensei-step-number' });
      item.append(number, element('span', t('step' + key)));
      if (key.toLowerCase() === currentStep) item.setAttribute('aria-current', 'step');
      progress.append(item);
    });
    hero.append(brand, heading, progress);
    const form = element('form', '', { className: 'sensei-form' });
    const save = button(t(currentStep === 'profile' ? 'save' : 'continue'), 'submit');

    if (currentStep === 'language') {
      const select = options(element('select'), Object.entries(i18n.languages).map(([code, entry]) => [code, entry.label]));
      select.value = stored || i18n.getLanguage();
      field(form, 'language', select, false, 'stepLanguage');
      form.append(save);
      form.onsubmit = event => {
        event.preventDefault();
        run(form, async () => {
          // Explicit onboarding choice: apply it to this device at once.
          i18n.setLanguage(select.value);
          await updateProfile(
            { preferred_language: select.value, onboarding_language_selected: true },
            query => query.eq('onboarding_language_selected', false).eq('onboarding_completed', false)
          );
          return window.AN.ensureProfile();
        });
      };
    } else if (currentStep === 'mode') {
      const choices = element('fieldset', '', { className: 'sensei-choices' });
      heading.id = 'senseiModeHeading';
      choices.setAttribute('aria-labelledby', heading.id);
      for (const mode of modes) {
        const choice = element('label', '', { className: 'sensei-choice' });
        choice.dataset.mode = mode;
        const radio = element('input', '', { type: 'radio', name: 'mode', value: mode, required: true });
        const icon = element('span', mode === 'student' ? '🎓' : '🧑‍🏫', { className: 'sensei-role-icon' });
        const check = element('span', '✓', { className: 'sensei-role-check' });
        icon.setAttribute('aria-hidden', 'true');
        check.setAttribute('aria-hidden', 'true');
        const title = mode === 'student' && i18n.getLanguage() === 'ur' ? t('studentRole') : t(mode);
        const copy = element('span', '', { className: 'sensei-role-copy' });
        copy.append(element('strong', title), element('span', t(mode + 'Intent')));
        choice.append(radio, icon, copy, check);
        choices.append(choice);
      }
      form.append(choices, save);
      form.onsubmit = event => {
        event.preventDefault();
        const mode = new FormData(form).get('mode');
        run(form, async () => {
          await updateProfile({ active_mode: mode }, query => query.is('active_mode', null).eq('onboarding_language_selected', true));
          return window.AN.ensureProfile();
        });
      };
    } else {
      field(form, 'displayName', element('input', '', { value: profile.full_name || '', autocomplete: 'nickname', maxLength: 120 }), false);
      field(form, 'photo', element('input', '', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }));
      field(form, 'country', element('input', '', { autocomplete: 'country-name', maxLength: 120 }));
      field(form, 'jlpt', options(element('select'), [['', '—'], ...['N5', 'N4', 'N3', 'N2', 'N1'].map(level => [level, level])]));
      field(form, 'bio', element('textarea', '', { maxLength: 1000 }));
      if (profile.active_mode === 'teacher') {
        field(form, 'institution', element('input', '', { maxLength: 160 }));
        field(form, 'experience', element('textarea', '', { maxLength: 1000 }));
      }
      form.append(save);
      form.onsubmit = event => {
        event.preventDefault();
        const data = new FormData(form);
        const name = data.get('displayName').trim();
        if (!name) {
          form.elements.displayName.value = '';
          form.reportValidity();
          return;
        }
        run(form, async () => {
          const photo = data.get('photo');
          let photoUrl = null;
          if (photo.size) {
            if (photo.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) {
              throw new Error(t('photoError'));
            }
            const bucket = window.AN.sb.storage.from('avatars');
            const path = session.user.id + '/' + crypto.randomUUID();
            const { error } = await bucket.upload(path, photo, { contentType: photo.type });
            if (error) throw error;
            photoUrl = bucket.getPublicUrl(path).data.publicUrl;
          }

          const { error } = await window.AN.sb.rpc('complete_sensei_onboarding', {
            expected_mode: profile.active_mode,
            display_name: name,
            country: data.get('country'),
            jlpt_level: data.get('jlpt'),
            profile_bio: data.get('bio'),
            photo_url: photoUrl,
            teacher_institution: data.get('institution'),
            teacher_experience: data.get('experience')
          });
          if (error) throw error;
          return window.AN.ensureProfile();
        });
      };
    }

    const exit = button(t('signOut'));
    exit.classList.add('sensei-exit');
    exit.onclick = () => run(form, () => window.AN.logout());
    const panel = element('section', '', { className: 'sensei-panel' });
    panel.append(form, exit);
    content.replaceChildren(hero, panel);
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  async function bootPage() {
    const content = document.getElementById('senseiContent');
    const status = document.getElementById('senseiStatus');

    function show(profile, session) {
      if (page === 'onboarding') {
        if (step(profile) === 'done') {
          location.replace(homeUrl);
          return;
        }
        content.hidden = false;
        onboard(content, profile, session, run);
      } else {
        if (step(profile) !== 'done') return location.replace(onboardingUrl);
        if (profile?.active_mode !== 'teacher') return location.replace(homeUrl);
        content.hidden = false;
        window.ANSenseiQuiz.mount(content, session.user.id, profile.preferred_language);
      }
    }

    async function run(form, action) {
      const controls = [...form.elements, content.querySelector('.sensei-exit')].filter(Boolean);
      controls.forEach(control => { control.disabled = true; });
      status.textContent = '';
      try {
        const profile = await action();
        if (profile) show(profile, await window.AN.session());
      } catch (error) {
        status.textContent = error.message === t('photoError') ? error.message : t('error');
      } finally {
        controls.forEach(control => { control.disabled = false; });
      }
    }

    status.textContent = t('loading');
    try {
      const session = await window.AN.session();
      if (!session) return location.replace('/auth.html');
      const profile = await window.AN.ensureProfile();
      status.textContent = '';
      show(profile, session);
    } catch {
      status.textContent = t('error');
      const retry = button(t('retry'));
      retry.onclick = () => location.reload();
      content.replaceChildren(retry);
      content.hidden = false;
    }
  }

  function mountSettings(profile) {
    if (step(profile) !== 'done') {
      location.replace(onboardingUrl);
      return true;
    }
    const panel = document.getElementById('senseiModeSettings');
    if (!panel || !modes.includes(profile?.active_mode)) return false;

    function render() {
      const next = profile.active_mode === 'teacher' ? 'student' : 'teacher';
      const change = button(t(next === 'student' ? 'switchStudent' : 'switchTeacher'));
      const status = element('p');
      status.setAttribute('role', 'status');
      change.onclick = async () => {
        change.disabled = true;
        status.textContent = '';
        try {
          await updateProfile({ active_mode: next }, query => query.eq('onboarding_completed', true));
          location.assign(homeUrl);
        } catch {
          status.textContent = t('error');
          change.disabled = false;
        }
      };
      panel.classList.add('sensei-mode-settings');
      panel.replaceChildren(element('h2', t('modeSetting')), element('p', t(profile.active_mode)), change, status);
      panel.hidden = false;
    }

    window.addEventListener('aponar:languagechange', render);
    render();
    return false;
  }

  function mountTeacherProfile(profile, session, fallbackPhoto) {
    const hero = document.getElementById('senseiTeacherHero');
    const editor = document.getElementById('senseiTeacherEditor');
    const owner = session.user.id;
    const table = () => window.AN.sb.from('teacher_profiles');
    const name = profile.full_name || session.user.user_metadata?.full_name ||
      session.user.user_metadata?.name || t('teacher');
    const photoUrl = profile.avatar_url || fallbackPhoto;

    const icon = key => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const use = document.createElementNS(svg.namespaceURI, 'use');
      use.setAttribute('href', '/assets/images/profile-icons.svg#' + key);
      svg.setAttribute('class', 'pi');
      svg.setAttribute('aria-hidden', 'true');
      svg.append(use);
      return svg;
    };
    const banner = element('div', '', { className: 'landscape' });
    const identity = element('div', '', { className: 'identity' });
    const avatar = element('div', '', { className: 'sensei-teacher-avatar' });
    const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
    avatar.textContent = initials;
    if (photoUrl) {
      const photo = element('img', '', { src: photoUrl, alt: '' });
      photo.onerror = () => photo.remove();
      avatar.append(photo);
    }
    const title = element('div', '', { className: 'identity-copy' });
    const verification = translatedElement('span', 'unverified');
    verification.className = 'sensei-teacher-verification';
    const role = element('div', '', { className: 'eyebrow' });
    role.append(icon('cap'), translatedElement('span', 'teacherProfile'));
    const hub = element('a', 'Sensei Hub', { className: 'hub-link', href: hubUrl });
    hub.append(icon('arrow'));
    const identityText = element('div', '', { className: 'identity-text' });
    identityText.append(role, element('h1', name, { dir: 'auto' }));
    title.append(identityText, verification);
    identity.append(avatar, title, hub);
    banner.append(identity);

    const details = element('dl', '', { className: 'sensei-teacher-details' });
    details.hidden = true;
    const institution = element('dd', '—');
    const experience = element('dd', '—');
    details.append(translatedElement('dt', 'institution'), institution, translatedElement('dt', 'experience'), experience);

    // Read counts only. The teacher can open and edit their profile independently
    // of the Hub, including when an older deployment lacks an activity table.
    const stats = element('ul', '', { className: 'stats sensei-teacher-stats' });
    stats.setAttribute('role', 'list');
    stats.setAttribute('aria-label', 'Sensei Hub');
    const countOptions = { count: 'exact', head: true };
    async function addMetric(key, symbol, query) {
      const item = element('li', '', { className: 'stat' });
      const value = element('strong', '—');
      const label = element('span', i18n.t(key));
      label.dataset.i18n = key;
      item.append(icon(symbol), value, label);
      stats.append(item);
      try {
        const { count, error } = await query();
        if (!error && Number.isInteger(count)) value.textContent = String(count);
      } catch { /* An unavailable count stays unknown. */ }
    }
    const owned = table => window.AN.sb.from(table).select('id', countOptions).eq('teacher_id', owner);
    addMetric('sensei.quizzes', 'quiz', () => owned('quizzes'));
    addMetric('sensei.homework', 'book', () => owned('sensei_assignments'));
    addMetric('sensei.submissions', 'chart', () => window.AN.sb.from('sensei_attempts')
      .select('id,sensei_sessions!inner(quizzes!inner(teacher_id))', countOptions)
      .eq('sensei_sessions.quizzes.teacher_id', owner));
    addMetric('sensei.sessions', 'screen', () => window.AN.sb.from('sensei_sessions')
      .select('id,quizzes!inner(teacher_id)', countOptions).eq('quizzes.teacher_id', owner));
    hero.replaceChildren(banner, stats, details);
    hero.hidden = false;
    editor.hidden = false;

    function showDetails(data) {
      institution.textContent = data?.institution || '—';
      experience.textContent = data?.teaching_experience || '—';
      details.hidden = !data?.institution && !data?.teaching_experience;
      const state = data?.verification_status || 'unverified';
      const localized = ['verified', 'unverified'].includes(state);
      verification.textContent = localized ? t(state) : state;
      verification.dataset.i18n = localized ? 'sensei.' + state : '';
      verification.dataset.verification = state;
    }

    function showForm(data) {
      showDetails(data);
      const form = element('form', '', { className: 'sensei-form' });
      field(form, 'institution', element('input', '', { value: data?.institution || '', maxLength: 160 }));
      field(form, 'experience', element('textarea', '', { value: data?.teaching_experience || '', maxLength: 1000 }));
      field(form, 'bio', element('textarea', '', { value: data?.bio || '', maxLength: 1000 }));
      const save = button(t('save'), 'submit');
      save.dataset.i18n = 'sensei.save';
      const status = element('p');
      status.setAttribute('role', 'status');
      form.append(save, status);
      const heading = element('div', '', { className: 'card-head' });
      const mark = element('span', '', { className: 'card-icon' });
      mark.append(icon('user'));
      heading.append(mark, translatedElement('h2', 'teacherProfile'));
      editor.replaceChildren(heading, form);

      let hasRow = Boolean(data);
      form.onsubmit = async event => {
        event.preventDefault();
        if (save.disabled) return;
        const values = new FormData(form);
        const trim = key => values.get(key).trim() || null;
        const changes = { institution: trim('institution'), teaching_experience: trim('experience'), bio: trim('bio') };
        const update = () => table().update(changes).eq('user_id', owner)
          .select('institution, teaching_experience, bio, verification_status').single();
        save.disabled = true;
        status.textContent = '';
        try {
          let result = hasRow ? await update() : await table().insert({ user_id: owner, ...changes })
            .select('institution, teaching_experience, bio, verification_status').single();
          if (!hasRow && result.error?.code === '23505') result = await update();
          if (result.error) throw result.error;
          hasRow = true;
          showDetails(result.data);
          status.textContent = t('saved');
        } catch {
          status.textContent = t('error');
        } finally {
          save.disabled = false;
        }
      };
    }

    async function load() {
      const status = element('p', t('loading'));
      status.setAttribute('role', 'status');
      editor.replaceChildren(status);
      try {
        const { data, error } = await table().select('institution, teaching_experience, bio, verification_status')
          .eq('user_id', owner).maybeSingle();
        if (error) throw error;
        showForm(data);
      } catch {
        status.textContent = t('error');
        const retry = button(t('retry'));
        retry.onclick = load;
        editor.append(retry);
      }
    }

    load();
  }

  function mountHome() {
    const grid = document.querySelector('.app-tools-grid');
    const dashboard = document.getElementById('dashboard');
    if (!grid || !dashboard) return;
    let section;
    let toggle;
    let generation = 0;
    let canSwitch = false;
    let currentMode = 'student';
    let switching = false;

    function teacherSection() {
      const wrap = element('section', '', { className: 'home-group home-group--sensei' });
      wrap.setAttribute('aria-labelledby', 'heading-sensei');
      wrap.setAttribute('data-i18n-preserve', '');
      const heading = element('h2', 'Sensei Hub', { id: 'heading-sensei' });
      const items = element('div', '', { className: 'home-items' });
      const tiles = [
        ['dashboard', 'teacher', 'fa-chalkboard-user'],
        ['quizzes', 'quiz', 'fa-clipboard-question'],
        ['classes', 'talk', 'fa-users'],
        ['results', 'test', 'fa-chart-simple'],
        ['settings', 'tools', 'fa-gear']
      ];
      for (const [key, iconKey, fa] of tiles) {
        const tile = element('a', '', { className: 'app-tool', href: hubUrl });
        tile.dataset.label = 'Sensei Hub ' + t(key);
        tile.dataset.search = 'Sensei Hub ' + t(key) + ' ' + t('description');
        tile.dataset.searchIcon = fa;
        tile.dataset.key = iconKey;
        tile.setAttribute('data-i18n-preserve', '');
        tile.innerHTML = '<span class="home-key" aria-hidden="true"></span><b></b>';
        tile.querySelector('b').textContent = t(key);
        items.append(tile);
      }
      wrap.append(heading, items);
      return wrap;
    }

    function renderToggle() {
      if (!toggle) {
        toggle = element('div', '', { className: 'home-mode-switch' });
        toggle.setAttribute('role', 'group');
        toggle.setAttribute('aria-label', t('modeSetting'));
        toggle.setAttribute('data-i18n-preserve', '');
        for (const mode of modes) {
          const btn = element('button', '', { type: 'button' });
          btn.dataset.mode = mode;
          btn.onclick = () => switchMode(mode);
          toggle.append(btn);
        }
        dashboard.before(toggle);
      }
      toggle.hidden = !canSwitch;
      toggle.querySelectorAll('button').forEach(btn => {
        const mode = btn.dataset.mode;
        btn.textContent = (mode === 'student' ? '🎓 ' : '🧑‍🏫 ') + t(mode);
        btn.setAttribute('aria-pressed', String(mode === currentMode));
        btn.disabled = switching;
      });
    }

    function render(teacher) {
      currentMode = teacher ? 'teacher' : 'student';
      document.body.dataset.activeMode = currentMode;
      grid.querySelectorAll('[data-student-home]').forEach(entry => { entry.hidden = teacher; });
      if (teacher && !section) {
        section = teacherSection();
        grid.prepend(section);
      } else if (!teacher && section) {
        section.remove();
        section = null;
      }
      renderToggle();
      window.dispatchEvent(new Event('an-home-mode'));
    }

    async function switchMode(next) {
      if (!canSwitch || switching || next === currentMode) return;
      switching = true;
      toggle.querySelector('.home-mode-error')?.remove();
      renderToggle();
      try {
        await updateProfile({ active_mode: next }, query => query.eq('onboarding_completed', true));
        switching = false;
        render(next === 'teacher');
      } catch {
        switching = false;
        renderToggle();
        const note = element('p', t('error'), { className: 'home-mode-error' });
        note.setAttribute('role', 'status');
        toggle.append(note);
      }
    }

    async function sync() {
      const current = ++generation;
      try {
        if (!window.AN && !localStorage.getItem(sessionKey)) {
          canSwitch = false;
          return render(false);
        }
        const account = await window.ANLearning.account();
        const profile = await account.profile();
        if (current !== generation) return;
        if (!profile) {
          canSwitch = false;
          return render(false);
        }
        if (step(profile) !== 'done') return location.replace(onboardingUrl);
        canSwitch = modes.includes(profile.active_mode);
        render(profile.active_mode === 'teacher');
      } catch {
        if (current === generation) {
          canSwitch = false;
          render(false);
        }
      }
    }

    window.addEventListener('aponar:languagechange', () => {
      if (section) {
        const fresh = teacherSection();
        section.replaceWith(fresh);
        section = fresh;
      }
      renderToggle();
      window.dispatchEvent(new Event('an-home-mode'));
    });
    window.addEventListener('an-auth-changed', event => {
      if (['SIGNED_IN', 'SIGNED_OUT'].includes(event.detail.event)) setTimeout(sync, 0);
    });
    window.addEventListener('pageshow', event => { if (event.persisted) sync(); });
    window.addEventListener('storage', event => { if (!event.key || event.key === sessionKey) sync(); });
    sync();
  }

  if (!i18n) return;
  window.ANSensei = { mountSettings, mountTeacherProfile };
  if (page === 'onboarding' || page === 'sensei-hub') bootPage();
  if (page === 'home') mountHome();
})();
