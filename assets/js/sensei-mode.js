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

  function field(form, key, input, optional = true) {
    const label = element('label', t(key) + (optional ? ' · ' + t('optional') : ''), { className: 'sensei-field' });
    input.name = key;
    if (!optional) input.required = true;
    label.append(input);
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
      const language = profile.onboarding_completed
        ? stored || preferred || i18n.getLanguage()
        : preferred || i18n.getLanguage();
      i18n.setLanguage(language, { persistProfile: false });
    }

    const heading = element('h1', t(currentStep === 'profile' ? 'createProfile' : currentStep));
    const form = element('form', '', { className: 'sensei-form' });
    const save = button(t(currentStep === 'profile' ? 'save' : 'continue'), 'submit');

    if (currentStep === 'language') {
      const select = options(element('select'), Object.entries(i18n.languages).map(([code, entry]) => [code, entry.label]));
      select.value = stored || i18n.getLanguage();
      field(form, 'language', select, false);
      form.append(save);
      form.onsubmit = event => {
        event.preventDefault();
        run(form, async () => {
          await updateProfile(
            { preferred_language: select.value, onboarding_language_selected: true },
            query => query.eq('onboarding_language_selected', false).eq('onboarding_completed', false)
          );
          return window.AN.ensureProfile();
        });
      };
    } else if (currentStep === 'mode') {
      for (const mode of modes) {
        const choice = button(t(mode === 'student' ? 'learn' : 'teach'));
        choice.dataset.mode = mode;
        choice.onclick = () => run(form, async () => {
          await updateProfile({ active_mode: mode }, query => query.is('active_mode', null).eq('onboarding_language_selected', true));
          return window.AN.ensureProfile();
        });
        form.append(choice);
      }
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
    content.replaceChildren(heading, form, exit);
    heading.tabIndex = -1;
    heading.focus();
  }

  function renderHub(content) {
    const home = element('a', t('home'), { href: homeUrl });
    const heading = element('h1', 'Sensei Hub');
    const panels = element('ul', '', { className: 'sensei-hub-list' });
    for (const key of ['dashboard', 'quizzes', 'classes', 'results', 'settings']) {
      const item = element('li', '', { className: 'sensei-hub-entry' });
      item.append(element('h2', t(key)));
      if (key === 'dashboard') item.append(element('p', t('welcome')));
      item.append(element('p', t('coming')));
      panels.append(item);
    }
    content.replaceChildren(home, heading, panels);
  }

  async function bootPage() {
    const content = document.getElementById('senseiContent');
    const status = document.getElementById('senseiStatus');

    function show(profile, session) {
      if (page === 'onboarding') {
        if (step(profile) === 'done') {
          const saved = i18n.normalizeLanguage(profile?.preferred_language);
          if (saved && !localStorage.getItem('aponarNihonLanguage')) {
            i18n.setLanguage(saved, { persistProfile: false });
          }
          location.replace(homeUrl);
          return;
        }
        content.hidden = false;
        onboard(content, profile, session, run);
      } else {
        if (step(profile) !== 'done') return location.replace(onboardingUrl);
        if (profile?.active_mode !== 'teacher') return location.replace(homeUrl);
        content.hidden = false;
        renderHub(content);
        window.addEventListener('aponar:languagechange', () => renderHub(content));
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

  function mountHome() {
    const grid = document.querySelector('.app-tools-grid');
    const anchor = grid.querySelector('[data-student-home]');
    let card;
    let generation = 0;

    function render(teacher) {
      document.body.dataset.activeMode = teacher ? 'teacher' : 'student';
      grid.querySelectorAll('[data-student-home]').forEach(entry => { entry.hidden = teacher; });
      if (teacher && !card) {
        card = element('a', '', { className: 'app-tool', href: hubUrl });
        card.dataset.label = 'Sensei Hub';
        card.dataset.searchIcon = 'fa-chalkboard-user';
        card.setAttribute('data-i18n-preserve', '');
        card.innerHTML = '<span class="app-tool-icon tone-purple"><i class="fa-solid fa-chalkboard-user" aria-hidden="true"></i></span><b>Sensei Hub</b><small></small>';
        anchor.before(card);
        translateCard();
      } else if (!teacher && card) {
        card.remove();
        card = null;
      }
      window.dispatchEvent(new Event('an-home-mode'));
    }

    function translateCard() {
      if (!card) return;
      card.querySelector('small').textContent = t('description');
      card.dataset.search = 'Sensei Hub ' + t('description');
    }

    async function sync() {
      const current = ++generation;
      try {
        if (!window.AN && !localStorage.getItem(sessionKey)) return render(false);
        const account = await window.ANLearning.account();
        const profile = await account.profile();
        if (current !== generation) return;
        if (step(profile) !== 'done') return location.replace(onboardingUrl);
        render(profile?.active_mode === 'teacher');
      } catch {
        if (current === generation) render(false);
      }
    }

    window.addEventListener('aponar:languagechange', translateCard);
    window.addEventListener('an-auth-changed', event => {
      if (['SIGNED_IN', 'SIGNED_OUT'].includes(event.detail.event)) setTimeout(sync, 0);
    });
    window.addEventListener('pageshow', event => { if (event.persisted) sync(); });
    window.addEventListener('storage', event => { if (!event.key || event.key === sessionKey) sync(); });
    sync();
  }

  if (!i18n) return;
  window.ANSensei = { mountSettings };
  if (page === 'onboarding' || page === 'sensei-hub') bootPage();
  if (page === 'home') mountHome();
})();
