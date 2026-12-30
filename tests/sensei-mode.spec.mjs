import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { senseiBackend } from './fixtures/sensei-room.mjs';

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
});

const user = { id: 'sensei-test', email: 'sensei@example.test', email_confirmed_at: '2026-01-01' };
const tokenKey = 'sb-xgudgxnkolpqfovfmijl-auth-token';

async function useAccount(page, initial, signedIn = true) {
  const state = { profile: { id: user.id, ...initial }, teacher: null, quizzes: new Map(), quizWrites: 0, assignments: new Map(), uploads: [] };
  await page.addInitScript(({ signedIn, tokenKey, user }) => {
    if (!sessionStorage.getItem('test-auth-seeded')) {
      if (signedIn) localStorage.setItem(tokenKey, JSON.stringify({ access_token: 'test', user }));
      sessionStorage.setItem('test-auth-seeded', '1');
    }
  }, { signedIn, tokenKey, user });

  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.supabase = {createClient() {
      const key = ${JSON.stringify(tokenKey)};
      const user = ${JSON.stringify(user)};
      const getSession = () => JSON.parse(localStorage.getItem(key));
      async function request(path, values) {
        const response = await fetch('/__sensei_test/' + path, {
          method: 'POST', body: JSON.stringify(values)
        });
        return response.json();
      }
      return {
        auth: {
          getSession: async () => ({data: {session: getSession()}}),
          onAuthStateChange: () => ({data: {subscription: {unsubscribe() {}}}}),
          signInWithPassword: async () => {
            const session = {access_token: 'test', user};
            localStorage.setItem(key, JSON.stringify(session));
            return {data: {session, user}};
          },
          signOut: async () => {
            localStorage.removeItem(key);
            return {};
          }
        },
        from(table) {
          const filters = {};
          let values;
          let countOnly = false;
          const query = {
            select(columns, options) { countOnly = options?.head && options.count === 'exact'; return this; },
            eq(key, value) { filters[key] = value; return this; },
            is(key, value) { return this.eq(key, value); },
            update(row) { values = row; return this; },
            insert(row) { values = row; return this; },
            delete() { values = { delete: true }; return this; },
            order() { return this; },
            limit() { return this; },
            single() { return this; },
            maybeSingle() { return this; },
            then(resolve, reject) { return request(table, {filters, values, countOnly}).then(resolve, reject); }
          };
          return query;
        },
        rpc: (name, values) => request(name, values || {}),
        storage: { from: () => ({
          upload: async (path, blob) => { await request('storage_upload', { path, type: blob.type, size: blob.size }); return { error: null }; },
          getPublicUrl: path => ({ data: { publicUrl: 'https://example.test/' + path } })
        }) }
      };
    }};`
  }));

  await page.route('**/__sensei_test/**', async route => {
    const operation = new URL(route.request().url()).pathname.split('/').at(-1);
    const input = route.request().postDataJSON();
    let data = null;
    let error = null;
    if (input.countOnly) {
      const ownerFilter = { quizzes: 'teacher_id', sensei_assignments: 'teacher_id',
        sensei_attempts: 'sensei_sessions.quizzes.teacher_id', sensei_sessions: 'quizzes.teacher_id' };
      expect(input.filters[ownerFilter[operation]]).toBe(user.id);
      expect(input.values).toBeUndefined();
      return route.fulfill({ json: { count: state.counts?.[operation] ?? 0, error: null, data: null } });
    }
    if (operation === 'profiles') {
      if (input.values && Object.entries(input.filters).every(([key, value]) => state.profile[key] === value)) {
        Object.assign(state.profile, input.values);
      }
      data = state.profile;
    }
    if (operation === 'teacher_profiles') {
      if (input.values && 'verification_status' in input.values) {
        error = { code: '42501' };
      } else if (input.values?.user_id === user.id && !state.teacher) {
        state.teacher = { ...input.values, verification_status: 'unverified' };
      } else if (input.values && input.filters.user_id === user.id && state.teacher) {
        Object.assign(state.teacher, input.values);
      }
      if (input.filters.user_id === user.id || input.values?.user_id === user.id) data = state.teacher;
    }
    if (operation === 'complete_sensei_onboarding' && !state.profile.onboarding_completed) {
      Object.assign(state.profile, { full_name: input.display_name, onboarding_completed: true, bio: input.profile_bio });
      if (input.expected_mode === 'teacher') {
        state.teacher = { institution: input.teacher_institution, teaching_experience: input.teacher_experience };
      }
    }
    if (operation === 'quizzes') {
      const rows = [...state.quizzes.values()].map(({ questions, ...quiz }) => ({
        ...quiz,
        quiz_questions: questions.map(({ options, key, ...q }, index) => ({
          ...q, sort_order: index,
          question_options: options.map((option, i) => ({ ...option, sort_order: i })),
          question_answer_keys: key?.correct_option_id || q.question_type === 'fill_blank' ? key : null
        }))
      }));
      data = input.filters.id ? rows.find(row => row.id === input.filters.id) : rows;
      if (input.values?.delete) state.quizzes.delete(input.filters.id);
    }
    if (operation === 'storage_upload') { state.uploads.push(input); data = { path: input.path }; }
    if (operation === 'sensei_sessions') data = [...(state.play?.sessions.values() || [])];
    if (operation === 'sensei_assignments') {
      if (input.values?.id) {
        state.assignments.set(input.values.id,
          { ...input.values, created_at: new Date().toISOString() });
        data = { id: input.values.id };
      } else {
        const sessions = [...(state.play?.sessions.values() || [])];
        data = [...state.assignments.values()]
          .filter(assignment => !input.filters.quiz_id || assignment.quiz_id === input.filters.quiz_id)
          .map(assignment => ({ ...assignment,
            sensei_attempts: sessions.flatMap(session => session.sensei_attempts)
              .filter(attempt => attempt.assignment_id === assignment.id),
            sensei_sessions: sessions.filter(session => session.assignment_id === assignment.id)
              .map(({ pin, mode, deadline, created_at }) => ({ pin, mode, deadline, created_at })) }));
      }
    }
    if (operation === 'quiz_questions') {
      data = [...state.quizzes.values()].flatMap(quiz => quiz.questions.map((q, index) => {
        const { options, key, ...fields } = q;
        return { ...fields, quiz_id: quiz.id, sort_order: index,
          question_options: options.map((option, i) => ({ ...option, sort_order: i })),
          question_answer_keys: key?.correct_option_id || q.question_type === 'fill_blank' ? key : null };
      }));
    }
    if (operation === 'create_sensei_share') {
      state.shareQuizId = input.target_quiz;
      data = 'ABCDEF0123456789ABCD';
    }
    if (operation === 'import_sensei_share') {
      const source = state.quizzes.get(state.shareQuizId);
      if (input.share_code !== 'ABCDEF0123456789ABCD' || !source) error = { message: 'share_not_found' };
      else {
        const copy = structuredClone(source);
        copy.id = crypto.randomUUID();
        copy.title = source.title + ' (imported)';
        copy.status = 'draft';
        copy.updated_at = new Date(Date.UTC(2026, 0, 2)).toISOString();
        state.quizzes.set(copy.id, copy);
        data = copy.id;
      }
    }
    if (operation === 'save_sensei_quiz') {
      const current = state.quizzes.get(input.quiz_data.id);
      if ((current?.updated_at ?? null) !== input.expected_updated_at) {
        error = { message: 'quiz_conflict' };
      } else {
        data = new Date(Date.UTC(2026, 0, 1, 0, 0, ++state.quizWrites)).toISOString();
        state.quizzes.set(input.quiz_data.id, { ...input.quiz_data, updated_at: data });
      }
    }
    await route.fulfill({ json: { data, error } });
  });
  return state;
}

async function expectHome(page, mode) {
  await expect(page.locator('body')).toHaveAttribute('data-active-mode', mode, { timeout: 12000 });
  await expect(page).toHaveURL(/\/(?:[a-z]{2,3}\/)?(?:index\.html)?$/);
}

test('new account resumes the saved language, then resumes profile creation', async ({ page }) => {
  const state = await useAccount(page, {
    onboarding_language_selected: false, onboarding_completed: false, preferred_language: 'bn', active_mode: null
  });
  await page.goto('/onboarding.html');
  await expect(page.locator('select[name=language] option')).toHaveCount(14);
  await expect(page.locator('.sensei-progress [aria-current=step]')).toHaveText('1ভাষা');
  await page.locator('select[name=language]').selectOption('ja');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'あなたはどちらですか？' })).toBeVisible();

  await page.evaluate(() => localStorage.removeItem('aponarNihonLanguage'));
  await page.reload();
  await expect(page.locator('.sensei-progress [aria-current=step]')).toHaveText('2タイプ');
  const student = page.locator('.sensei-choice[data-mode=student]');
  const teacher = page.locator('.sensei-choice[data-mode=teacher]');
  await expect(student.locator('strong')).toHaveText('学習者');
  await expect(teacher.locator('strong')).toHaveText('教師');
  await expect(student).toContainText('日本語を学びます');
  await expect(teacher).toContainText('授業を行い、クイズを作ります');
  await expect(teacher.locator('.sensei-role-check')).toBeHidden();
  await teacher.click();
  await expect(teacher.getByRole('radio')).toBeChecked();
  await expect(teacher.locator('.sensei-role-check')).toBeVisible();
  await expect(student).toHaveCSS('opacity', '0.78');
  expect(state.profile.active_mode).toBeNull();
  await page.getByRole('button', { name: '次へ' }).click();
  await expect(page.locator('.sensei-progress [aria-current=step]')).toHaveText('3プロフィール');
  await expect(page.getByRole('heading', { name: 'プロフィールを作成' })).toBeVisible();

  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expectHome(page, 'student');
  await page.goto('/auth.html');
  await page.locator('#loginEmail').fill(user.email);
  await page.locator('#loginPass').fill('test-password');
  await page.locator('#loginForm button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'プロフィールを作成' })).toBeVisible();
  await expect(page.locator('form :required')).toHaveCount(1);
  await page.locator('input[name=displayName]').fill('Akira');
  await page.locator('input[name=institution]').fill('Language School');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expectHome(page, 'teacher');
  expect(state.profile).toMatchObject({ full_name: 'Akira', preferred_language: 'ja', onboarding_completed: true });
  expect(state.teacher.institution).toBe('Language School');
});

test('existing account chooses a mode once and keeps its profile', async ({ page }) => {
  const state = await useAccount(page, {
    onboarding_language_selected: true, onboarding_completed: true, preferred_language: 'ja',
    active_mode: null, full_name: 'Existing name', bio: 'Existing bio'
  }, false);
  await page.addInitScript(() => localStorage.setItem('aponarNihonLanguage', 'bn'));
  await page.goto('/auth.html');
  await page.locator('#loginEmail').fill(user.email);
  await page.locator('#loginPass').fill('test-password');
  await page.locator('#loginForm button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'আপনি কে?' })).toBeVisible();
  await expect(page.locator('.sensei-choice strong')).toHaveText(['শিক্ষার্থী', 'শিক্ষক']);
  await page.locator('.sensei-choice[data-mode=student]').click();
  await page.getByRole('button', { name: 'এগিয়ে যান' }).click();
  await expectHome(page, 'student');
  await page.goto('/auth.html');
  await expectHome(page, 'student');
  expect(state.profile).toMatchObject({ active_mode: 'student', full_name: 'Existing name', bio: 'Existing bio', preferred_language: 'ja' });
  expect(state.teacher).toBeNull();
});

test('settings switch modes, replace the home cards, and keep the existing profile', async ({ page }) => {
  test.setTimeout(90000);
  const expected = { full_name: 'Existing name', preferred_language: 'bn', role: 'student', bio: 'Existing bio' };
  const state = await useAccount(page, {
    ...expected, onboarding_language_selected: true, onboarding_completed: true, active_mode: 'student'
  });
  await page.goto('/');
  await expectHome(page, 'student');
  const replaced = page.locator('.app-tools-grid [data-student-home]');
  await expect(replaced).toHaveCount(3);
  for (const entry of await replaced.all()) await expect(entry).toBeVisible();
  await expect(page.getByRole('link', { name: /Sensei Hub/ })).toHaveCount(0);

  await page.goto('/profile.html');
  await page.getByRole('tab', { name: 'প্রোফাইল ও সেটিংস' }).click();
  await expect(page.locator('#profileForm')).toBeVisible();
  await expect(page.locator('#senseiTeacherHero')).toBeHidden();
  await page.getByRole('button', { name: 'শিক্ষক মোডে যান' }).click();
  await expectHome(page, 'teacher');
  for (const entry of await replaced.all()) await expect(entry).toBeHidden();
  const card = page.locator('.app-tools-grid a[href="/sensei-hub.html"]');
  await expect(card.first()).toBeVisible();
  // Teacher mode: the Sensei Hub section sits at the top of the directory.
  await expect(page.locator('.app-tools-grid > .home-group').first()).toHaveClass(/home-group--sensei/);
  await expect(page.locator('.home-group--sensei a[href="/sensei-hub.html"]')).toHaveCount(5);
  await page.locator('#appSearchInput').fill('Muslim Japan');
  await expect(page.locator('#appSearchResults a[href*="muslim-japan"]')).toHaveCount(0);
  await page.locator('#appSearchInput').fill('Sensei Hub');
  await expect(page.locator('#appSearchResults a[href="/sensei-hub.html"]').first()).toBeVisible();

  // Home toggle switches both ways without leaving the page.
  await page.locator('.home-mode-switch button[data-mode="student"]').click();
  await expectHome(page, 'student');
  await expect(page.locator('.home-group--sensei')).toHaveCount(0);
  for (const entry of await replaced.all()) await expect(entry).toBeVisible();
  await page.locator('.home-mode-switch button[data-mode="teacher"]').click();
  await expectHome(page, 'teacher');
  await expect(page.locator('.app-tools-grid > .home-group').first()).toHaveClass(/home-group--sensei/);
  expect(state.profile.active_mode).toBe('teacher');
  await page.reload();
  await expectHome(page, 'teacher');

  await page.goto('/profile.html');
  await page.getByRole('button', { name: 'শিক্ষার্থী মোডে যান' }).click();
  await expectHome(page, 'student');
  for (const entry of await replaced.all()) await expect(entry).toBeVisible();
  expect(state.profile).toMatchObject({ ...expected, active_mode: 'student' });
});

test('Sensei Hub links to the teacher shell and gates direct student visits', async ({ page }) => {
  const state = await useAccount(page, {
    onboarding_language_selected: true, onboarding_completed: true, preferred_language: 'bn', active_mode: 'teacher'
  });
  await page.goto('/');
  // The home directory uses a section heading and a localized Dashboard link.
  const hub = page.locator('.home-group--sensei');
  await expect(hub.getByRole('heading', { name: 'Sensei Hub' })).toBeVisible();
  await hub.getByRole('link', { name: 'ড্যাশবোর্ড' }).click();
  await expect(page).toHaveURL(/\/sensei-hub\.html$/);
  await expect(page.getByRole('heading', { name: 'Sensei Hub' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'আমার কুইজ' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'কুইজ তৈরি করুন' })).toBeVisible();
  await expect(page.locator('.sensei-hub-list h2')).toHaveText(['ফলাফল']);
  await expect(page.locator('.studio-guide li')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'শিক্ষক প্রোফাইল' })).toHaveAttribute('href', '/profile.html');
  await expect(page.getByText('পরবর্তী ধাপে আসছে', { exact: true })).toHaveCount(0);

  state.profile.active_mode = 'student';
  await page.goto('/sensei-hub.html');
  await expectHome(page, 'student');
});


test('teacher profile shortcut opens the authenticated Sensei Hub', async ({ page }) => {
  await useAccount(page, {
    onboarding_language_selected: true, onboarding_completed: true, preferred_language: 'bn', active_mode: 'teacher'
  });
  await page.goto('/profile.html');
  await page.locator('#senseiTeacherHero').getByRole('link', { name: 'Sensei Hub' }).click();
  await expect(page).toHaveURL(/\/sensei-hub\.html$/);
  await expect(page.getByRole('heading', { name: 'আমার কুইজ' })).toBeVisible();
});

test('teacher profile reads and saves teacher fields without changing the student profile', async ({ page }) => {
  const student = { full_name: 'Amina Rahman', school: 'Student school', bio: 'Student bio', avatar_url: '/logo.png' };
  const state = await useAccount(page, {
    ...student, onboarding_language_selected: true, onboarding_completed: true,
    preferred_language: 'bn', active_mode: 'teacher'
  });

  await page.goto('/profile.html');
  const hero = page.locator('#senseiTeacherHero');
  const editor = page.locator('#senseiTeacherEditor');
  await expect(hero.getByRole('heading', { name: student.full_name })).toBeVisible();
  await expect(hero.locator('img')).toHaveAttribute('src', '/logo.png');
  await expect(hero.getByText('যাচাই হয়নি')).toBeVisible();
  await expect(hero.getByRole('listitem')).toHaveText(['0আমার কুইজ', '0অ্যাসাইনমেন্ট', '0জমা পড়েছে', '0সেশন']);
  await expect(hero.getByRole('link', { name: 'Sensei Hub' })).toHaveAttribute('href','/sensei-hub.html');
  await expect(page.locator('#profileForm')).toBeHidden();
  await expect(page.getByRole('tab', { name: 'আমার শেখা' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'শিক্ষার্থী মোডে যান' })).toBeVisible();

  await editor.locator('[name=institution]').fill('  Nihon Language School  ');
  await editor.locator('[name=experience]').fill('Teaching Japanese since 2019');
  await editor.locator('[name=bio]').fill('Teacher bio');
  await editor.getByRole('button', { name: 'সংরক্ষণ করুন' }).click();
  await expect(hero.getByText('Nihon Language School')).toBeVisible();
  await expect(editor.getByRole('status')).toHaveText('প্রোফাইল সংরক্ষিত হয়েছে।');
  expect(state.teacher).toEqual({
    user_id: user.id, institution: 'Nihon Language School', teaching_experience: 'Teaching Japanese since 2019',
    bio: 'Teacher bio', verification_status: 'unverified'
  });

  state.teacher.verification_status = 'verified';
  state.counts = { quizzes: 8, sensei_assignments: 4, sensei_attempts: 53, sensei_sessions: 12 };
  await page.reload();
  await expect(hero.locator('.stat strong')).toHaveText(['8', '4', '53', '12']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await expect(hero.getByText('যাচাইকৃত')).toBeVisible();
  await expect(editor.locator('[name=bio]')).toHaveValue('Teacher bio');
  await editor.locator('[name=experience]').fill('Teaching Japanese since 2018');
  await editor.getByRole('button', { name: 'সংরক্ষণ করুন' }).click();
  await expect(hero.getByText('Teaching Japanese since 2018')).toBeVisible();
  expect(state.teacher.verification_status).toBe('verified');
  expect(state.profile).toMatchObject(student);

  await page.getByRole('button', { name: 'শিক্ষার্থী মোডে যান' }).click();
  await expectHome(page, 'student');
  await page.goto('/profile.html#studentSettings');
  await expect(page.locator('#bio')).toHaveValue(student.bio);
  await expect(page.locator('#school')).toHaveValue(student.school);
  await expect(hero).toBeHidden();
});

async function useQuizTeacher(page) {
  await page.addInitScript(() => localStorage.setItem('aponarNihonLanguage', 'en'));
  return useAccount(page, {
    preferred_language: 'en', onboarding_language_selected: true,
    onboarding_completed: true, active_mode: 'teacher'
  });
}

test('teacher authors all question types, fixes publish errors, and autosaves a draft', async ({ page }) => {
  const state = await useQuizTeacher(page);
  await page.goto('/sensei-hub.html');
  await page.getByRole('button', { name: 'Create quiz' }).click();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('alert')).toContainText('Enter a quiz title.');
  await expect(page.getByRole('alert')).toContainText('Add at least one question.');
  // PR3 title-last: Create landed on Questions; publish asked the title.
  await page.getByLabel('Title', { exact: true }).fill('Everyday Japanese');
  await page.getByRole('button', { name: 'Quiz settings' }).click();
  await page.getByLabel('Description').fill('Greetings, travel and classroom practice');
  await page.getByLabel('Category').fill('Conversation');
  await page.getByLabel('JLPT level').selectOption('N5');
  await page.getByLabel('Content language').selectOption('ja');
  await page.getByRole('button', { name: 'Questions', exact: true }).first().click();

  const add = page.getByRole('button', { name: 'Add question' }).first();
  const type = page.getByLabel('Question type');
  const text = page.getByLabel('Question text');
  const optionA = page.getByRole('textbox', { name: 'Option A' });
  const optionB = page.getByRole('textbox', { name: 'Option B' });
  const publish = page.getByRole('button', { name: 'Publish' });
  await add.click();
  await text.fill('Which greeting means good morning?');
  await publish.click();
  await expect(page.getByRole('alert')).toContainText('Enter 2–6 non-empty options.');
  await expect(page.getByRole('alert')).toContainText('Set a correct answer.');
  await optionA.fill('おはよう');
  await optionB.fill('こんばんは');
  await page.getByRole('button', { name: 'Mark correct A' }).click();
  await expect(page.getByRole('button', { name: 'Mark correct A' })).toHaveAttribute('aria-pressed', 'true');

  await add.click();
  await type.selectOption('true_false');
  await text.fill('こんにちは is a daytime greeting.');
  await page.getByRole('button', { name: '○ True' }).click();

  await add.click();
  await type.selectOption('fill_blank');
  await text.fill('Write the kanji for train.');
  await page.getByLabel('Correct answer').fill('電車');
  await page.getByLabel('Accepted alternatives (one per line)').fill('でんしゃ\nデンシャ');
  await page.getByLabel('Word bank tiles').check();
  await page.getByLabel('Points').selectOption('500');
  await page.getByLabel('Time limit').selectOption('');

  await add.click();
  await type.selectOption('poll');
  await text.fill('Which topic should we practice next?');
  await optionA.fill('Travel');
  await optionB.fill('Food');
  await expect(page.getByLabel('Points', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Mark correct/ })).toHaveCount(0);
  await page.locator('.canvas-menu summary').click();
  await page.getByRole('button', { name: 'Duplicate question' }).click();
  await expect(page.locator('.quiz-question-list li')).toHaveCount(5);
  await page.getByRole('button', { name: 'Move up' }).click();
  await expect(page.getByRole('heading', { name: 'Question 4' })).toBeVisible();
  await page.locator('.canvas-menu summary').click();
  await page.getByRole('button', { name: 'Delete question' }).click();
  await expect(page.locator('.quiz-question-list li')).toHaveCount(4);
  await expect(page.locator('.quiz-save-status')).toHaveText('Saved');
  const savedDraft = [...state.quizzes.values()][0];
  expect(savedDraft.status).toBe('draft');
  expect(savedDraft.questions.map(q => q.question_type)).toEqual(['mcq', 'true_false', 'fill_blank', 'poll']);
  expect(savedDraft.questions[0].key.correct_option_id).toBe(savedDraft.questions[0].options[0].id);
  expect(savedDraft.questions[1].key.correct_option_id).toBe(savedDraft.questions[1].options[0].id);
  expect(savedDraft.questions[2]).toMatchObject({
    word_bank_tiles: true, points: 500, time_limit_sec: null,
    key: { answer_text: '電車', accepted_alternatives: ['でんしゃ', 'デンシャ'] }
  });
  expect(savedDraft.questions[3].points).toBe(0);

  await page.reload();
  const card = page.locator('.quiz-entry').filter({ hasText: 'Everyday Japanese' });
  await expect(card.getByText('Draft', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Everyday Japanese');
  await publish.click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
  expect(state.quizzes.get(savedDraft.id).status).toBe('published');
});

test('preview reveals the answer without saving and duplicate makes an independent draft', async ({ page }) => {
  const state = await useQuizTeacher(page);
  await page.goto('/sensei-hub.html');
  await page.getByRole('button', { name: 'Create quiz' }).click();
  await page.getByRole('button', { name: 'Quiz settings' }).click();
  await page.getByLabel('Title', { exact: true }).fill('Greetings in Japanese');
  await page.getByLabel('Description').fill('Choose the right greeting for the time of day.');
  await page.getByRole('button', { name: 'Questions', exact: true }).first().click();
  await page.getByRole('button', { name: 'Add question' }).first().click();
  await page.getByLabel('Question text').fill('What do you say in the morning?');
  await page.getByRole('textbox', { name: 'Option A' }).fill('おはようございます');
  await page.getByRole('textbox', { name: 'Option B' }).fill('こんばんは');
  await page.getByRole('button', { name: 'Mark correct A' }).click();
  await page.locator('.canvas-more summary').click();
  await page.getByLabel('Explanation').fill('おはようございます is a polite morning greeting.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.quiz-save-status')).toHaveText('Saved');
  const writes = state.quizWrites;

  const screenshots = process.env.SENSEI_SCREENSHOTS;
  if (screenshots && test.info().project.name === 'chromium-mobile') {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: screenshots + '/editor.png', fullPage: true, animations: 'disabled', scale: 'css' });
  }
  // PR3: Preview lives in the stepper and the canvas sticky bar.
  await page.locator('.canvas-sticky-bar').getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Time limit' })).toBeVisible();
  await page.getByRole('button', { name: 'こんばんは' }).click();
  await page.getByRole('button', { name: 'Reveal answer' }).click();
  await expect(page.locator('.quiz-reveal')).toContainText('おはようございます');
  await expect(page.locator('.quiz-reveal')).toContainText('is a polite morning greeting.');
  if (screenshots && test.info().project.name === 'chromium-mobile') {
    await page.screenshot({ path: screenshots + '/preview.png', animations: 'disabled', scale: 'css' });
  }
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: 'Preview complete' })).toBeVisible();
  expect(state.quizWrites).toBe(writes);

  await page.getByRole('button', { name: 'Back to editor' }).click();
  await page.getByRole('button', { name: 'My Quizzes' }).click();
  const original = page.locator('.quiz-entry').filter({ has: page.getByRole('heading', { name: 'Greetings in Japanese', exact: true }) });
  await original.locator('summary').click();
  await original.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Copy of Greetings in Japanese' })).toBeVisible();
  const [before, copy] = [...state.quizzes.values()];
  expect(copy.status).toBe('draft');
  expect(copy.id).not.toBe(before.id);
  expect(copy.questions[0].id).not.toBe(before.questions[0].id);
  expect(copy.questions[0].key.correct_option_id).toBe(copy.questions[0].options[0].id);
  expect(copy.questions[0].options[0].id).not.toBe(before.questions[0].options[0].id);
  if (screenshots && test.info().project.name === 'chromium-mobile') {
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: screenshots + '/dashboard.png', fullPage: true, animations: 'disabled', scale: 'css' });
  }

  await original.locator('summary').click();
  await original.getByRole('button', { name: 'Archive' }).click();
  await expect(original.getByText('Archived', { exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await original.locator('summary').click();
  await original.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(original).toHaveCount(0);
  expect(state.quizzes.size).toBe(1);
});

function seedPlayQuiz(state, live = false, pollTypes = false, liveQuestions = 1) {
  const option = option_text => ({ id: crypto.randomUUID(), option_text });
  const question = (question_type, question_text, labels, explanation, settings = {}) => {
    const options = labels.map(option);
    return { id: crypto.randomUUID(), question_type, question_text, options, explanation,
      time_limit_sec: 10, points: ['poll', 'word_cloud', 'open_ended', 'ranking', 'scale'].includes(question_type) ? 0 : 100,
      key: question_type === 'mcq' || question_type === 'true_false'
        ? { correct_option_id: options[0].id, accepted_alternatives: [] } : null, ...settings };
  };
  const id = crypto.randomUUID();
  const first = question('mcq', 'Which <ruby>挨拶<rt>あいさつ</rt></ruby> means good morning?',
    ['おはよう', 'こんばんは'], 'Use おはよう in the morning. 朝{あさ}の挨拶{あいさつ}です。',
    { media_path: 'https://example.com/morning.png' });
  state.quizzes.set(id, {
    id, title: live ? 'Japanese live challenge' : 'Everyday Japanese', description: 'Greetings and classroom Japanese',
    category: 'Conversation', jlpt_level: 'N5', content_language: 'ja',
    status: 'draft', updated_at: '2026-01-01T00:00:00.000Z',
    questions: pollTypes ? [
      question('word_cloud', 'One word for Japan?', [], ''),
      question('open_ended', 'What do you want to learn?', [], ''),
      question('ranking', 'Rank these topics.', ['Grammar', 'Kanji', 'Speaking'], ''),
      question('scale', 'How confident are you?', [], '')
    ] : live ? [first,
      question('true_false', 'こんにちは is a daytime greeting.', ['True', 'False'], 'It is used during the day.'),
      question('mcq', 'How do you say station?', ['駅', '電車'], '駅 means station.')
    ].slice(0, liveQuestions) : [
      first,
      question('true_false', 'こんにちは is a daytime greeting.', ['True', 'False'], 'It is used during the day.'),
      question('fill_blank', 'How do you say train?', [], '電車 means train.', {
        key: { answer_text: '電車', accepted_alternatives: ['でんしゃ'] }
      }),
      question('fill_blank', 'Write the word for to eat.', [], '食べる means to eat.', {
        key: { answer_text: '食べる', accepted_alternatives: ['たべる'] }
      }),
      question('fill_blank', 'Build the word for a station.', [], '駅 means station.', {
        word_bank_tiles: true, key: { answer_text: '駅', accepted_alternatives: [] }
      }),
      question('poll', 'Which topic should we practice next?', ['Travel', 'Food'], 'Your teacher will see your result.')
    ]
  });
}

async function capture(page, name) {
  const dir = process.env.SENSEI_PHASE3_SCREENSHOTS;
  if (!dir || test.info().project.name !== 'chromium-mobile') return;
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: dir + '/' + name + '.png', fullPage: true, animations: 'disabled', scale: 'css' });
}

async function setupPlay(page, baseURL, live = false, pollTypes = false) {
  if (process.env.SENSEI_PHASE3_SCREENSHOTS && test.info().project.name === 'chromium-mobile') {
    await page.setViewportSize({ width: 390, height: 844 });
  }
  const state = await useQuizTeacher(page);
  seedPlayQuiz(state, live, pollTypes);
  const backend = senseiBackend(state.quizzes, state.assignments);
  state.play = backend;
  await page.context().route('**/api/sensei', backend.route);
  await page.goto('/sensei-hub.html');
  if (!live) await capture(page, 'dashboard');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Questions', exact: true }).first().click();
  if (!live) await capture(page, 'editor');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Run quiz', exact: true }).click();
  await page.getByRole('button', { name: live ? 'Live class' : 'Self-paced' }).click();
  await expect(page.getByRole('img', { name: 'Quiz QR code' })).toBeVisible();
  const link = await page.locator('.play-link').getAttribute('href');
  expect(new URL(link).origin).toBe(baseURL);
  const route = new URL(link).pathname;
  const pin = route.split('/').at(-1);
  expect(route).toBe('/sensei/' + (live ? 'live/' : 'play/') + pin);
  expect(pin).toMatch(/^\d{6}$/);
  const pixels = await page.locator('canvas').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return new Set(pixels).size;
  });
  expect(pixels).toBeGreaterThan(2);
  return { backend, link, pin };
}

async function guest(browser, baseURL, viewport, backend) {
  const context = await browser.newContext({ baseURL, viewport, serviceWorkers: 'block' });
  await context.addInitScript(origin => {
    if (location.origin === origin) localStorage.setItem('aponarNihonLanguage', 'en');
  }, baseURL);
  await context.route(/^https:\/\//, route => route.abort());
  await context.route(/\/sensei\/(live|play)\/\d{6}$/, route => route.fulfill({
    path: resolve('_site/sensei-join.html'), contentType: 'text/html'
  }));
  await context.route('**/api/sensei', backend.route);
  const page = await context.newPage();
  return { context, page };
}

test('published QR opens anonymous self-paced play and results show the completed attempt', async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const { backend, link } = await setupPlay(page, baseURL);
  const student = await guest(browser, baseURL, page.viewportSize(), backend);
  try {
    await capture(page, 'share');
    const play = student.page;
    const assets = [];
    const initialPayload = [];
    play.on('response', response => {
      const url = new URL(response.url());
      assets.push(url.pathname);
      if (['document', 'stylesheet', 'script'].includes(response.request().resourceType()) ||
          url.pathname === '/api/sensei' || url.pathname.includes('/sensei-locales/join-')) {
        initialPayload.push(response.body());
      }
    });
    await play.goto(link);
    await expect(play.getByRole('button', { name: 'Join quiz' })).toBeVisible();
    await expect(play.getByLabel('PIN', { exact: true })).toHaveValue(new URL(link).pathname.split('/').at(-1));
    await expect.poll(() => assets).toContain('/api/sensei');
    expect(assets.sort()).toEqual([
      new URL(link).pathname, '/api/sensei', '/assets/css/sensei-join.css', '/assets/js/sensei-join.js',
      '/assets/js/sensei-locales/join-en.json', '/assets/js/sensei-play-shared.js'
    ].sort());
    const bytes = (await Promise.all(initialPayload)).reduce((total, item) => total + item.length, 0);
    expect(bytes).toBeLessThan(20_000);
    console.log('Sensei guest initial payload: ' + bytes + ' bytes');
    await capture(play, 'student-join');
    await play.getByLabel('Name or nickname').fill('Aki');
    await play.getByRole('button', { name: 'Join quiz' }).click();
    await expect(play.locator('ruby rt')).toHaveText('あいさつ');
    // Furigana brace notation renders in options/explanations too, kanji-only
    // base, and authored HTML never injects.
    const rendered = await play.evaluate(async () => {
      const m = await import('/assets/js/sensei-play-shared.js');
      const btn = m.richButton('宿題{しゅくだい}を終わって', () => {});
      const line = m.prompt('映画を見たあとで、食事{しょくじ}をしました。', 'p');
      const xss = m.rich('<script>alert(1)</' + 'script>漢字{かんじ}');
      return {
        btnRt: [...btn.querySelectorAll('rt')].map(n => n.textContent),
        btnBase: btn.querySelector('ruby').firstChild.textContent,
        lineRt: [...line.querySelectorAll('rt')].map(n => n.textContent),
        noScript: xss.querySelector('script') === null,
        xssText: xss.textContent
      };
    });
    expect(rendered.btnRt).toEqual(['しゅくだい']);
    expect(rendered.btnBase).toBe('宿題');
    expect(rendered.lineRt).toEqual(['しょくじ']);
    expect(rendered.noScript).toBe(true);
    expect(rendered.xssText).toContain('<script>');
    expect(assets.filter(path => path.endsWith('.json')).sort())
      .toEqual(['/assets/js/sensei-locales/en.json', '/assets/js/sensei-locales/join-en.json']);
    expect(assets).not.toContain('/assets/js/sensei-results.js');
    expect(assets).not.toContain('/assets/js/sensei-review.js');
    expect(assets).not.toContain('/assets/js/sensei-celebration.js');
    expect(await play.evaluate(key => localStorage.getItem(key), tokenKey)).toBeNull();
    await expect(play.getByText('Use おはよう in the morning.')).toHaveCount(0);
    await capture(play, 'student-question');
    await play.getByRole('button', { name: 'おはよう', exact: true }).click();
    // R20 instant feedback: correct, correct answer, explanation, +points.
    await expect(play.locator('.play-outcome')).toHaveText('Correct');
    await expect(play.getByText('Correct answer おはよう')).toBeVisible();
    await expect(play.getByText('Use おはよう in the morning.')).toBeVisible();
    await expect(play.locator('ruby rt', { hasText: 'あさ' })).toBeVisible();
    await expect(play.getByText('Points earned +100')).toBeVisible();
    await expect(play.getByText(/Question 1 \/ 6/)).toBeVisible();
    // Feedback survives reload; Next is the student's own tap.
    await play.reload();
    await expect(play.getByText('Correct answer おはよう')).toBeVisible();
    await play.getByRole('button', { name: 'Next question' }).click();
    const trueOrFalse = play.getByRole('heading', { name: 'こんにちは is a daytime greeting.' });
    await expect(trueOrFalse).toBeVisible();
    await play.reload();
    await expect(trueOrFalse).toBeVisible();
    await play.getByRole('button', { name: 'True', exact: true }).click();
    await expect(play.getByText('It is used during the day.')).toBeVisible();
    await play.getByRole('button', { name: 'Next question' }).click();
    await expect(play.getByRole('heading', { name: 'How do you say train?' })).toBeVisible();
    await play.getByLabel('Your answer').fill('デンシャ');
    await play.getByRole('button', { name: 'Submit answer' }).click();
    await expect(play.getByText('電車 means train.')).toBeVisible();
    await play.getByRole('button', { name: 'Next question' }).click();
    await expect(play.getByRole('heading', { name: 'Write the word for to eat.' })).toBeVisible();
    await play.getByLabel('Your answer').fill('食べ');
    await play.getByRole('button', { name: 'Submit answer' }).click();
    await expect(play.getByText('食べる means to eat.')).toBeVisible();
    await play.getByRole('button', { name: 'Next question' }).click();
    await expect(play.getByRole('heading', { name: 'Build the word for a station.' })).toBeVisible();
    await play.getByRole('button', { name: '駅', exact: true }).click();
    await play.getByRole('button', { name: 'Submit answer' }).click();
    await expect(play.getByText('駅 means station.')).toBeVisible();
    await play.getByRole('button', { name: 'Next question' }).click();
    await expect(play.getByRole('heading', { name: 'Which topic should we practice next?' })).toBeVisible();
    await play.getByRole('button', { name: 'Travel', exact: true }).click();
    // Ungraded feedback: thanks, no fake correct/points, then results.
    await expect(play.getByText('Thanks — your answer is in!')).toBeVisible();
    await expect(play.getByText(/Points earned/)).toHaveCount(0);
    await play.getByRole('button', { name: 'See results' }).click();
    await expect(play.getByText('Score · 500 / 500')).toBeVisible();
    // PR2: review waits behind the See review tap.
    await expect(play.locator('.play-reveal')).toHaveCount(0);
    await play.getByRole('button', { name: 'See review' }).click();
    await expect(play.locator('.play-reveal')).toHaveCount(6);
    await expect(play.getByText('Correct answer おはよう')).toHaveCount(0);
    await expect(play.getByText('Use おはよう in the morning.')).toHaveCount(0);
    await expect(play.getByText('Correct', { exact: true })).toHaveCount(5);
    for (const { body } of backend.payloads.filter(({ body }) => body.phase === 'finished')) {
      expect(Object.keys(body.result).sort()).toEqual(['possible', 'score']);
      for (const item of body.review) {
        expect(item).not.toHaveProperty('answer');
        expect(item).not.toHaveProperty('explanation');
      }
    }
    for (const { body } of backend.payloads.filter(({ body }) => body.phase === 'question')) {
      expect(body).not.toHaveProperty('review');
      expect(body).not.toHaveProperty('reveal');
      expect(body.question).not.toHaveProperty('explanation');
      expect(JSON.stringify(body)).not.toContain('correct_option_id');
    }
    await capture(play, 'student-result');
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(1);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'My Quizzes' }).click();
    await page.getByRole('button', { name: 'Results', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Aki' })).toBeVisible();
    await expect(page.getByText('100% · 1 / 1').first()).toBeVisible();
    await page.getByLabel('Sort by').selectOption('score');
    await capture(page, 'teacher-results');
  } finally {
    await student.context.close();
    backend.close();
  }
});

test('live PIN lobby, locking, reveal, leaderboard and podium save both guest results', async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const { backend, pin } = await setupPlay(page, baseURL, true);
  const first = await guest(browser, baseURL, page.viewportSize(), backend);
  const second = await guest(browser, baseURL, page.viewportSize(), backend);
  try {
    for (const [index, { page: play }] of [first, second].entries()) {
      await play.goto('/sensei-join.html');
      await play.getByLabel('PIN', { exact: true }).fill(pin);
      await play.getByRole('button', { name: 'Join quiz' }).click();
      await play.getByLabel('Name or nickname').fill(index ? 'Ren' : 'Aki');
      await play.getByRole('button', { name: 'Join quiz' }).click();
      await expect(play.getByRole('heading', { name: 'Live lobby' })).toBeVisible();
    }
    await expect(page.getByRole('button', { name: 'Remove Aki' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove Ren' })).toBeVisible();
    await page.getByRole('button', { name: 'Lock joining' }).click();
    await expect(page.getByRole('button', { name: 'Allow joining' })).toBeVisible();
    await capture(page, 'live-lobby');
    await page.getByRole('button', { name: 'Start game' }).click();
    // Host skips get-ready + reading so Q&A runs inside the answer beat.
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    // PR2: Q&A lives behind the extras toggle during question/reveal.
    await first.page.locator('.play-extras summary').click();
    await first.page.getByLabel('Ask the teacher a question').fill('Can we practice speaking?');
    await first.page.getByRole('button', { name: 'Send question' }).click();
    await page.locator('.play-extras summary').click();
    await expect(page.getByText('Can we practice speaking?')).toBeVisible();
    await expect(second.page.getByText('Can we practice speaking?')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show to class' }).click();
    await second.page.locator('.play-extras summary').click();
    await expect(second.page.getByText('Can we practice speaking?')).toBeVisible();
    await first.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    await expect(first.page.getByText('Use おはよう in the morning.')).toHaveCount(0);
    await second.page.getByRole('button', { name: 'こんばんは', exact: true }).click();
    await expect(page.getByText('Correct answer おはよう')).toBeVisible();
    await expect(page.getByText('Use おはよう in the morning.')).toBeVisible();
    await expect(first.page.locator('.play-outcome')).toHaveText('Correct');
    await expect(second.page.locator('.play-outcome')).toHaveText('Incorrect');
    // R11/R12: reveal teaches the correct answer + personal feedback.
    await expect(second.page.getByText('Correct answer おはよう')).toBeVisible();
    await expect(second.page.getByText('Use おはよう in the morning.')).toBeVisible();
    await expect(first.page.getByText(/Points earned \+\d+/)).toBeVisible();
    await expect(first.page.getByRole('heading', { name: 'Leaderboard' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Next question' }).click();
    await expect(first.page.getByRole('heading', { name: 'Leaderboard' }).first()).toBeVisible();
    await expect(second.page.getByText('Your rank #2')).toBeVisible();
    await page.getByRole('button', { name: 'Show podium' }).click();
    await expect(page.getByRole('heading', { name: 'Podium' })).toBeVisible();
    await expect(first.page.getByRole('heading', { name: 'Podium' })).toBeVisible();
    await expect(page.locator('.play-podium li')).toHaveCount(2);
    await capture(page, 'podium');
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(2);
    expect([...backend.sessions.values()][0]).toMatchObject({ mode: 'live', finished: true });
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'My Quizzes' }).click();
    await page.getByRole('button', { name: 'Results', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Ren' })).toBeVisible();
    await expect(page.getByText('Live class', { exact: true })).toHaveCount(2);
  } finally {
    await Promise.all([first.context.close(), second.context.close()]);
    backend.close();
  }
});

test('poll types play self-paced and teacher results aggregate responses', async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const { backend, link } = await setupPlay(page, baseURL, false, true);
  const student = await guest(browser, baseURL, page.viewportSize(), backend);
  try {
    const play = student.page;
    await play.goto(link);
    await play.getByLabel('Name or nickname').fill('Mina');
    await play.getByRole('button', { name: 'Join quiz' }).click();
    await expect(play.getByRole('heading', { name: 'One word for Japan?' })).toBeVisible();
    await play.getByLabel('One word or short phrase').fill('Sakura');
    await play.getByRole('button', { name: 'Submit answer' }).click();
    await expect(play.getByText('Thanks — your answer is in!')).toBeVisible();
    await play.getByRole('button', { name: 'Next question' }).click();
    await expect(play.getByRole('heading', { name: 'What do you want to learn?' })).toBeVisible();
    await play.getByLabel('Your sentence').fill('I want to speak with my teacher.');
    await play.getByRole('button', { name: 'Submit answer' }).click();
    await play.getByRole('button', { name: 'Next question' }).click();
    await expect(play.getByRole('heading', { name: 'Rank these topics.' })).toBeVisible();
    await play.getByRole('button', { name: 'Grammar', exact: true }).click();
    await play.getByRole('button', { name: 'Clear', exact: true }).click();
    await play.getByRole('button', { name: 'Speaking', exact: true }).click();
    await play.getByRole('button', { name: 'Grammar', exact: true }).click();
    await play.getByRole('button', { name: 'Kanji', exact: true }).click();
    await play.getByRole('button', { name: 'Submit answer' }).click();
    await play.getByRole('button', { name: 'Next question' }).click();
    await expect(play.getByRole('heading', { name: 'How confident are you?' })).toBeVisible();
    await play.getByRole('button', { name: '8', exact: true }).click();
    await play.getByRole('button', { name: 'See results' }).click();
    await expect(play.getByText('Score · 0 / 0')).toBeVisible();
    await play.getByRole('button', { name: 'See review' }).click();
    await expect(play.locator('.poll-cloud .poll-word')).toHaveText(['Sakura']);
    await expect(play.getByText('I want to speak with my teacher.', { exact: true })).toBeVisible();
    await expect(play.getByText('Average · 8 / 10')).toBeVisible();
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(1);
    const attempt = [...backend.sessions.values()][0].sensei_attempts[0];
    expect(attempt.questions.map(q => q.correct)).toEqual([null, null, null, null]);
    expect(attempt.questions.map(q => q.type)).toEqual(['word_cloud', 'open_ended', 'ranking', 'scale']);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'My Quizzes' }).click();
    await page.getByRole('button', { name: 'Results', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Poll results' })).toBeVisible();
    await expect(page.locator('.poll-cloud .poll-word')).toHaveText(['Sakura']);
    await expect(page.getByText('Average · 8 / 10')).toBeVisible();
    await expect(page.getByText('Mina · Speaking → Grammar → Kanji')).toBeVisible();
  } finally {
    await student.context.close();
    backend.close();
  }
});

async function startLive(page, baseURL, options = {}) {
  const state = await useQuizTeacher(page);
  seedPlayQuiz(state, true, false, options.questions || 1);
  const backend = senseiBackend(state.quizzes, state.assignments);
  state.play = backend;
  await page.context().route('**/api/sensei', backend.route);
  await page.goto('/sensei-hub.html');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Run quiz', exact: true }).click();
  if (options.teams || options.hideAnswer || options.projector) {
    await page.locator('.session-advanced summary').click();
  }
  if (options.teams) {
    await page.getByLabel('Team mode').check();
    await page.getByLabel('Number of teams').selectOption(String(options.teams));
  }
  if (options.auto) await page.getByLabel('Auto-advance questions').check();
  if (options.speed) await page.getByLabel('Speed bonus points').check();
  if (options.hideAnswer) await page.getByLabel('Hide the correct answer until the end').check();
  if (options.projector) await page.getByLabel(/Projector mode/).check();
  await page.getByRole('button', { name: 'Live class' }).click();
  await expect(page.getByRole('img', { name: 'Quiz QR code' })).toBeVisible();
  const link = await page.locator('.play-link').getAttribute('href');
  return { backend, pin: link.split('/').at(-1) };
}

async function joinLive(browser, baseURL, viewport, backend, pin, nickname) {
  const student = await guest(browser, baseURL, viewport, backend);
  await student.page.goto('/sensei-join.html');
  await student.page.getByLabel('PIN', { exact: true }).fill(pin);
  await student.page.getByRole('button', { name: 'Join quiz' }).click();
  await student.page.getByLabel('Name or nickname').fill(nickname);
  await student.page.getByRole('button', { name: 'Join quiz' }).click();
  await expect(student.page.getByRole('heading', { name: 'Live lobby' })).toBeVisible();
  return student;
}

test('team mode scores teams, image renders, and rematch resets with fresh attempts', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const { backend, pin } = await startLive(page, baseURL, { teams: 2 });
  const first = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Aki');
  const second = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Ren');
  try {
    await expect(first.page.getByText('Your team · Team 1')).toBeVisible();
    await expect(second.page.getByText('Your team · Team 2')).toBeVisible();
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(first.page.locator('img.play-question-image'))
      .toHaveAttribute('src', 'https://example.com/morning.png');
    await first.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    await second.page.getByRole('button', { name: 'こんばんは', exact: true }).click();
    // Early reveal: both answered, nobody waits for the timer.
    await expect(first.page.getByText('Correct', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Next question' }).click();
    await expect(first.page.getByRole('heading', { name: 'Team leaderboard' })).toBeVisible();
    await expect(page.locator('.play-team-ranks li').first()).toContainText('Team 1');
    await page.getByRole('button', { name: 'Show podium' }).click();
    await expect(page.getByRole('heading', { name: 'Team leaderboard' })).toBeVisible();
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(2);
    const firstIds = [...backend.sessions.values()][0].sensei_attempts.map(attempt => attempt.id);
    await page.getByRole('button', { name: 'Play again (rematch)' }).click();
    await expect(first.page.getByRole('heading', { name: 'Live lobby' })).toBeVisible();
    await expect(second.page.getByRole('heading', { name: 'Live lobby' })).toBeVisible();
    await page.getByRole('button', { name: 'Start game' }).click();
    await first.page.getByRole('button', { name: 'こんばんは', exact: true }).click();
    await second.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    await expect(second.page.getByText('Correct', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Next question' }).click();
    await page.getByRole('button', { name: 'Show podium' }).click();
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(4);
    const allIds = [...backend.sessions.values()][0].sensei_attempts.map(attempt => attempt.id);
    expect(new Set(allIds).size).toBe(4);
    expect(allIds.slice(2)).not.toEqual(firstIds);
    // Retry-wrong practice for the student who missed it this time.
    await first.page.getByRole('button', { name: 'Practice the ones I got wrong' }).click();
    await expect(first.page.getByText(/Practice · 1 \/ 1/)).toBeVisible();
    await first.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    await expect(first.page.getByText('Correct', { exact: true })).toBeVisible();
    await first.page.getByRole('button', { name: 'Show podium' }).click();
    await expect(first.page.getByText('Score · 1 / 1')).toBeVisible();
  } finally {
    await Promise.all([first.context.close(), second.context.close()]);
    backend.close();
  }
});

test('auto-advance reveals and finishes without host clicks', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const { backend, pin } = await startLive(page, baseURL, { auto: true });
  const student = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Mina');
  try {
    await page.getByRole('button', { name: 'Start game' }).click();
    await student.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    await expect(student.page.getByText('Correct', { exact: true })).toBeVisible();
    // Auto beats: reveal ~4s -> leaderboard ~5s -> podium, no host clicks.
    await expect(student.page.getByRole('heading', { name: 'Podium' })).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(1);
  } finally {
    await student.context.close();
    backend.close();
  }
});

test('hide-answer reveal shows counts only and speed bonus rewards the faster correct answer', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const { backend, pin } = await startLive(page, baseURL, { speed: true, hideAnswer: true });
  const first = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Aki');
  const second = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Ren');
  try {
    await page.getByRole('button', { name: 'Start game' }).click();
    await first.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    await second.page.waitForTimeout(2500);
    await second.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    await expect(first.page.getByRole('heading', { name: 'Class answers' })).toBeVisible();
    await expect(first.page.getByText('Correct answer おはよう')).toHaveCount(0);
    await expect(first.page.locator('.poll-bar-row').first()).toContainText('おはよう');
    for (const { body } of backend.payloads.filter(({ body }) => body.phase === 'reveal')) {
      expect(JSON.stringify(body)).not.toContain('correct_option_id');
      expect(body.reveal).not.toHaveProperty('answer');
      expect(body.reveal).not.toHaveProperty('feedback');
      expect(body.ranks).toEqual([]);
      expect(body.reveal.correct).toBeNull();
    }
    await page.getByRole('button', { name: 'Next question' }).click();
    await page.getByRole('button', { name: 'Show podium' }).click();
    await first.page.getByRole('button', { name: 'See review' }).click();
    await expect(first.page.getByText('Correct', { exact: true })).toBeVisible();
    await expect(first.page.getByText('Correct answer おはよう')).toHaveCount(0);
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(2);
    const attempts = [...backend.sessions.values()][0].sensei_attempts;
    const aki = attempts.find(attempt => attempt.nickname === 'Aki');
    const ren = attempts.find(attempt => attempt.nickname === 'Ren');
    expect(aki.score).toBeGreaterThan(ren.score);
    expect(ren.score).toBeGreaterThanOrEqual(50);
    expect(aki.score).toBeLessThanOrEqual(100);
  } finally {
    await Promise.all([first.context.close(), second.context.close()]);
    backend.close();
  }
});

test('builder sets an image, copies from the question bank, and shares/imports by code', async ({ page }) => {
  test.setTimeout(60_000);
  const state = await useQuizTeacher(page);
  seedPlayQuiz(state, true);
  await page.goto('/sensei-hub.html');
  await page.getByRole('button', { name: 'Code for teachers', exact: true }).click();
  await expect(page.locator('.quiz-share-code')).toHaveText('ABCDEF0123456789ABCD');
  await page.getByRole('button', { name: 'Import with a code' }).click();
  await page.getByLabel('Enter share code').fill('ABCDEF0123456789ABCD');
  await page.locator('form').getByRole('button', { name: 'Import with a code' }).click();
  await expect(page.getByRole('heading', { name: 'Japanese live challenge (imported)' })).toBeVisible();
  expect(state.quizzes.size).toBe(2);
  // Open the imported quiz, add the original question from the bank, set an image.
  const imported = page.locator('.quiz-entry', { hasText: '(imported)' });
  await imported.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Questions', exact: true }).first().click();
  await page.getByRole('button', { name: 'Take from my earlier questions' }).click();
  await page.locator('.quiz-bank-list').getByRole('button').first().click();
  await expect(page.getByRole('heading', { name: 'Question 2' })).toBeVisible();
  await page.locator('.canvas-more summary').click();
  await page.getByLabel('Image URL (https)').fill('https://example.com/station.png');
  await expect(page.locator('.quiz-image-preview')).toHaveAttribute('src', 'https://example.com/station.png');
  await expect.poll(() => [...state.quizzes.values()]
    .some(quiz => quiz.questions.some(q => q.media_path === 'https://example.com/station.png'))).toBe(true);
});

async function createAssignment(page, baseURL, { title, max, showAfter = false }) {
  await page.goto('/sensei-hub.html');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'My Quizzes' }).click();
  await page.getByRole('button', { name: 'Assign as homework' }).click();
  await page.getByLabel('Assignment title').fill(title);
  const due = await page.evaluate(() => {
    const date = new Date(Date.now() + 86400000);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  });
  await page.getByLabel('Due by').fill(due);
  if (max) await page.getByLabel(/Max attempts/).fill(String(max));
  if (showAfter) {
    await page.getByLabel('Show correct answers only after the deadline').check();
  }
  await page.getByRole('button', { name: 'Create assignment' }).click();
  await expect(page.getByRole('img', { name: 'Quiz QR code' })).toBeVisible();
  const link = await page.locator('.play-link').getAttribute('href');
  expect(new URL(link).origin).toBe(baseURL);
  return link;
}

async function signedInGuest(browser, baseURL, viewport, backend) {
  const student = await guest(browser, baseURL, viewport, backend);
  await student.page.addInitScript(key => {
    localStorage.setItem(key, JSON.stringify({ access_token: 'student-token' }));
  }, tokenKey);
  return student;
}

test('assignment homework: student report card hides answers, teacher progress and CSV', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const state = await useQuizTeacher(page);
  seedPlayQuiz(state);
  const backend = senseiBackend(state.quizzes, state.assignments);
  state.play = backend;
  await page.context().route('**/api/sensei', backend.route);
  const link = await createAssignment(page, baseURL,
    { title: 'Week 1 homework', max: 2, showAfter: true });
  const student = await signedInGuest(browser, baseURL, page.viewportSize(), backend);
  try {
    const play = student.page;
    await play.goto(link);
    await expect(play.locator('#joinInfo')).toContainText('Week 1 homework');
    await expect(play.locator('#joinInfo')).toContainText('Due by');
    await play.getByLabel('Name or nickname').fill('Aki');
    await play.getByRole('button', { name: 'Join quiz' }).click();
    await play.getByRole('button', { name: 'こんばんは', exact: true }).click();
    // Answers hidden until deadline: no feedback beat, no correct answer.
    await expect(play.getByRole('heading', { name: 'こんにちは is a daytime greeting.' })).toBeVisible();
    await expect(play.getByText('Correct answer おはよう')).toHaveCount(0);
    await expect(play.getByRole('button', { name: 'Next question' })).toHaveCount(0);
    await play.getByRole('button', { name: 'True', exact: true }).click();
    // These questions reuse the same input and submit labels. Wait for the
    // server-confirmed prompt before interacting with each new form.
    await expect(play.getByRole('heading', { name: 'How do you say train?' })).toBeVisible();
    await play.getByLabel('Your answer').fill('デンシャ');
    await play.getByRole('button', { name: 'Submit answer' }).click();
    await expect(play.getByRole('heading', { name: 'Write the word for to eat.' })).toBeVisible();
    await play.getByLabel('Your answer').fill('食べる');
    await play.getByRole('button', { name: 'Submit answer' }).click();
    await expect(play.getByRole('heading', { name: 'Build the word for a station.' })).toBeVisible();
    await play.getByRole('button', { name: '駅', exact: true }).click();
    await play.getByRole('button', { name: 'Submit answer' }).click();
    await expect(play.getByRole('heading', { name: 'Which topic should we practice next?' })).toBeVisible();
    await play.getByRole('button', { name: 'Travel', exact: true }).click();
    await expect(play.getByRole('heading', { name: 'Report card' })).toBeVisible();
    await expect(play.getByText(/Score · 400 \/ 500/)).toBeVisible();
    await expect(play.getByText(/Attempts used · 1 \/ 2/)).toBeVisible();
    // Show-answers-after-deadline: correct/wrong stays, answers stay hidden.
    await expect(play.getByText('Correct answers and explanations will appear after the deadline.'))
      .toBeVisible();
    await expect(play.getByText('Correct answer おはよう')).toHaveCount(0);
    await expect(play.getByText('Use おはよう in the morning.')).toHaveCount(0);
    await play.getByRole('button', { name: 'See review' }).click();
    await expect(play.getByText('Incorrect', { exact: true })).toBeVisible();
    await expect(play.getByText('Correct answer おはよう')).toHaveCount(0);
    await expect(play.getByText('Use おはよう in the morning.')).toHaveCount(0);
    await expect(play.getByRole('button', { name: 'Practice the ones I got wrong' })).toHaveCount(0);
    for (const { body } of backend.payloads.filter(({ body }) => body.review)) {
      expect(JSON.stringify(body)).not.toContain('correct_option_id');
      expect(body.review[0]).not.toHaveProperty('correctId');
      expect(body.review[0]).not.toHaveProperty('answer');
      expect(body.review[0]).not.toHaveProperty('explanation');
    }
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(1);
    const attempt = [...backend.sessions.values()][0].sensei_attempts[0];
    expect(attempt.assignment_id).toBe([...state.assignments.keys()][0]);
    expect(attempt.student_id).toBe('11111111-1111-4111-8111-111111111111');
    // Reloading reaches the same report card, now with the class average.
    await play.reload();
    await expect(play.getByRole('heading', { name: 'Report card' })).toBeVisible();
    await expect(play.getByText(/Class average · 80%/)).toBeVisible();
    // Teacher progress: who finished, best score, attempts, question rates.
    await page.getByRole('button', { name: 'Assignments', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Week 1 homework' })).toBeVisible();
    await expect(page.getByText(/Finished · 1/)).toBeVisible();
    await page.getByRole('button', { name: 'Results', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Aki' })).toBeVisible();
    await expect(page.getByText(/Best score · 80%/)).toBeVisible();
    await expect(page.getByText(/Attempts used · 1 \/ 2/)).toBeVisible();
    await expect(page.getByText('0% · 0 / 1')).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const download = await downloadPromise;
    const csv = await (await import('node:fs/promises'))
      .readFile(await download.path(), 'utf8');
    expect(csv).toContain('"Aki","400","500","80.0","1"');
  } finally {
    await student.context.close();
    backend.close();
  }
});

test('assignment max attempts blocks the signed-in student, nickname check stays soft', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const state = await useQuizTeacher(page);
  seedPlayQuiz(state, true);
  const backend = senseiBackend(state.quizzes, state.assignments);
  state.play = backend;
  await page.context().route('**/api/sensei', backend.route);
  const link = await createAssignment(page, baseURL, { title: 'One try only', max: 1 });
  const first = await signedInGuest(browser, baseURL, page.viewportSize(), backend);
  const second = await signedInGuest(browser, baseURL, page.viewportSize(), backend);
  const guestStudent = await guest(browser, baseURL, page.viewportSize(), backend);
  try {
    await first.page.goto(link);
    await first.page.getByLabel('Name or nickname').fill('Aki');
    await first.page.getByRole('button', { name: 'Join quiz' }).click();
    await first.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    // No answer-hiding on this assignment: instant feedback, then results.
    await expect(first.page.getByText('Correct answer おはよう')).toBeVisible();
    await first.page.getByRole('button', { name: 'See results' }).click();
    await expect(first.page.getByRole('heading', { name: 'Report card' })).toBeVisible();
    await expect(first.page.getByText('Correct answer おはよう')).toHaveCount(0);
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(1);
    // Same account, new device: the server refuses a second attempt.
    await second.page.goto(link);
    await second.page.getByLabel('Name or nickname').fill('Aki again');
    await second.page.getByRole('button', { name: 'Join quiz' }).click();
    await expect(second.page.getByText('You have used all your attempts for this assignment.'))
      .toBeVisible();
    // A guest nickname is only a soft check and can still join.
    await guestStudent.page.goto(link);
    await guestStudent.page.getByLabel('Name or nickname').fill('Ren');
    await guestStudent.page.getByRole('button', { name: 'Join quiz' }).click();
    await expect(guestStudent.page.getByRole('button', { name: 'おはよう', exact: true }))
      .toBeVisible();
  } finally {
    await Promise.all([first.context.close(), second.context.close(),
      guestStudent.context.close()]);
    backend.close();
  }
});

test('projector mode: tiles on phones, big screen view, live progress snapshot', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const { backend, pin } = await startLive(page, baseURL, { projector: true });
  const student = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Aki');
  await page.context().route(/^https:\/\//, route => route.abort());
  try {
    const [projector] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('button', { name: 'Open projector view' }).click()
    ]);
    await expect(projector.getByRole('heading', { name: 'Live lobby' })).toBeVisible();
    await expect(projector.locator('.projector-pin strong')).toHaveText(pin);
    expect(await page.evaluate(pin => localStorage.getItem('sensei-host:' + pin), pin)).toBeNull();
    await page.getByRole('button', { name: 'Start game' }).click();
    // Reading beat: question on big screen, no options yet; host skips ahead.
    await expect(projector.getByText(/means good morning/)).toBeVisible({ timeout: 10_000 });
    await expect(projector.locator('.projector-option')).toHaveCount(0);
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    // Big screen shows the question and options; the phone shows tiles only.
    await expect(projector.locator('.projector-option')).toHaveCount(2);
    await expect(projector.locator('.stage-course-progress')).toHaveAttribute('value', '1');
    await expect(projector.getByText(/Answered · 0 \/ 1/)).toBeVisible();
    await expect(student.page.getByRole('button', { name: 'Choice 1' })).toBeVisible();
    await expect(student.page.getByText('Look at the big screen, then tap your answer tile.'))
      .toBeVisible();
    await expect(student.page.getByText(/means good morning/)).toHaveCount(0);
    await expect(student.page.getByText('おはよう')).toHaveCount(0);
    const tilePayload = backend.payloads.map(({ body }) => body)
      .find(body => body.phase === 'question' && body.question && !body.progress);
    expect(tilePayload.question.prompt).toBe('');
    expect(tilePayload.question.media).toBeNull();
    expect(tilePayload).not.toHaveProperty('progress');
    // R8 count is public in-room; tile mode still hides the choice text.
    expect(tilePayload.answeredCount).toBe(0);
    expect(tilePayload).not.toHaveProperty('ownAnswer');
    expect(tilePayload.question.options).toHaveLength(2);
    for (const option of tilePayload.question.options) {
      expect(Object.keys(option)).toEqual(['id']);
    }
    await student.page.getByRole('button', { name: 'Choice 1' }).click();
    await expect(projector.getByText('Correct answer おはよう')).toBeVisible();
    await page.locator('.play-extras summary').click();
    await expect(page.getByRole('heading', { name: 'Live progress' })).toBeVisible();
    await expect(page.locator('.play-progress-row').first()).toContainText('Aki');
    await expect(page.locator('.play-progress-row').first()).toContainText(/1 \/ 1 · ([89]\d|100)/);
    const progressPayload = backend.payloads.map(({ body }) => body)
      .filter(body => body.progress?.length).at(-1);
    expect(progressPayload.answeredCount).toBe(1);
    expect(progressPayload.progress[0]).toMatchObject(
      { nickname: 'Aki', answered: 1, currentIndex: 0, finished: false });
    expect(progressPayload.progress[0].score).toBeGreaterThan(80);
    expect(JSON.stringify(progressPayload.progress)).not.toContain('correct');
    await page.getByRole('button', { name: 'Next question' }).click();
    await page.getByRole('button', { name: 'Show podium' }).click();
    await expect(projector.getByRole('heading', { name: 'Podium' })).toBeVisible();
    await projector.close();
  } finally {
    await student.context.close();
    backend.close();
  }
});

test('builder: new question is blank, duplicate copies, image uploads from device', async ({ page }) => {
  test.setTimeout(60_000);
  const state = await useQuizTeacher(page);
  await page.goto('/sensei-hub.html');
  await page.getByRole('button', { name: 'Create quiz' }).click();
  await page.getByRole('button', { name: 'Quiz settings' }).click();
  await page.getByLabel('Title', { exact: true }).fill('Builder fix');
  await page.getByRole('button', { name: 'Questions', exact: true }).first().click();
  await page.getByRole('button', { name: 'Add question' }).first().click();
  await page.getByLabel('Question text').fill('First question?');
  await page.getByRole('textbox', { name: 'Option A' }).fill('Alpha');
  await page.getByRole('textbox', { name: 'Option B' }).fill('Beta');
  await page.getByRole('button', { name: 'Mark correct A' }).click();

  // The big bottom button adds a BLANK question — no carried-over text.
  await page.locator('.quiz-add-next').click();
  await expect(page.getByRole('heading', { name: 'Question 2' })).toBeVisible();
  await expect(page.getByLabel('Question text')).toHaveValue('');
  await expect(page.getByRole('textbox', { name: 'Option A' })).toHaveValue('');
  await expect(page.getByRole('textbox', { name: 'Option B' })).toHaveValue('');

  // Duplicate is the explicit way to copy.
  await page.locator('.quiz-question-list li').first().getByRole('button').click();
  await page.locator('.canvas-menu summary').click();
  await page.getByRole('button', { name: 'Duplicate question' }).click();
  await expect(page.getByLabel('Question text')).toHaveValue('First question?');
  await expect(page.locator('.quiz-question-list li')).toHaveCount(3);

  // Upload an image from the device (no link needed).
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR4nGP4z8DAAMIM////ZwAAHu8E/KPItPcAAAAASUVORK5CYII=',
    'base64');
  await page.locator('.quiz-file-picker').setInputFiles(
    { name: 'station.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.quiz-image-preview')).toHaveAttribute('src', /example\.test\/sensei-test\/quiz\/.+\.jpg/);
  await expect.poll(() => state.uploads.length).toBe(1);
  expect(state.uploads[0]).toMatchObject({ type: 'image/jpeg' });
  expect(state.uploads[0].path).toMatch(/^sensei-test\/quiz\/.+\.jpg$/);
  await expect.poll(() => [...state.quizzes.values()]
    .some(quiz => quiz.questions.some(q => /example\.test\/sensei-test\/quiz\//.test(q.media_path || '')))).toBe(true);

  // Preview (what students see) renders the uploaded image.
  await page.locator('.canvas-sticky-bar').getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByRole('button', { name: 'Reveal answer' }).click();
  await page.getByRole('button', { name: 'Next question' }).click();
  await expect(page.locator('img.play-question-image')).toHaveAttribute('src', /example\.test\/sensei-test\/quiz\//);
});

test('rhythm PR A: duplicate name blocked, reading phase, disconnect tolerance, late join', async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const { backend, pin } = await startLive(page, baseURL);
  const first = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Aki');
  const second = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Ren');
  const ghost = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Ghost');
  const dupe = await guest(browser, baseURL, page.viewportSize(), backend);
  let late;
  try {
    // R2: duplicate nickname (case-insensitive) refused, stays on join form.
    await dupe.page.goto('/sensei-join.html');
    await dupe.page.getByLabel('PIN', { exact: true }).fill(pin);
    await dupe.page.getByRole('button', { name: 'Join quiz' }).click();
    await dupe.page.getByLabel('Name or nickname').fill('aki');
    await dupe.page.getByRole('button', { name: 'Join quiz' }).click();
    await expect(dupe.page.getByText('That name is already taken. Pick another.')).toBeVisible();
    await dupe.context.close();

    await page.getByRole('button', { name: 'Start game' }).click();
    // R4 get-ready, then R5 reading: question only, no options.
    await expect(first.page.getByText('Get ready…')).toBeVisible();
    await expect(first.page.getByText(/means good morning/)).toBeVisible({ timeout: 10_000 });
    await expect(first.page.getByRole('button', { name: 'おはよう', exact: true })).toHaveCount(0);
    for (const { body } of backend.payloads.filter(({ body }) =>
      ['getready', 'reading', 'question'].includes(body.phase))) {
      expect(JSON.stringify(body)).not.toContain('correct_option_id');
      if (body.phase === 'reading' && body.question) expect(body.question.options).toEqual([]);
    }
    // Host skip jumps reading -> answer options.
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(first.page.getByRole('button', { name: 'おはよう', exact: true })).toBeVisible();

    // R10: ghost disconnects; remaining answers still trigger early reveal.
    await ghost.context.close();
    await first.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    await second.page.getByRole('button', { name: 'こんばんは', exact: true }).click();
    await expect(first.page.getByText('Correct', { exact: true })).toBeVisible({ timeout: 25_000 });
    await expect(second.page.getByText('Correct answer おはよう')).toBeVisible();
    const revealPayload = backend.payloads.map(({ body }) => body)
      .find(body => body.phase === 'reveal' && body.reveal?.feedback?.pointsEarned > 50);
    expect(revealPayload.reveal.feedback).toMatchObject({ streak: 1, rank: 1, prevRank: 1 });
    expect(revealPayload.reveal.feedback.pointsEarned).toBeGreaterThan(50);
    expect(revealPayload.reveal.aggregate.items.some(item => item.correct)).toBe(true);

    // R3: late join after start lands in the game, appears on leaderboard.
    late = await guest(browser, baseURL, page.viewportSize(), backend);
    await late.page.goto('/sensei-join.html');
    await late.page.getByLabel('PIN', { exact: true }).fill(pin);
    await late.page.getByRole('button', { name: 'Join quiz' }).click();
    await late.page.getByLabel('Name or nickname').fill('Mina');
    await late.page.getByRole('button', { name: 'Join quiz' }).click();
    await expect(late.page.getByText('Correct answer おはよう')).toBeVisible();
    await page.getByRole('button', { name: 'Next question' }).click();
    await expect(late.page.getByRole('heading', { name: 'Leaderboard' }).first()).toBeVisible();
    await expect(late.page.getByText('Mina')).toBeVisible();
    await page.getByRole('button', { name: 'Show podium' }).click();
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(4);
  } finally {
    await Promise.allSettled([first.context.close(), second.context.close(), late?.context.close()]);
    backend.close();
  }
});

test('rhythm PR B: lively lobby, premium leaderboard, podium sequence, mute persists', async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const { backend, pin } = await startLive(page, baseURL);
  const first = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Aki');
  const second = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Ren');
  const third = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Mina');
  try {
    // R1 lively lobby: own name big, classmates listed, count grows.
    await expect(first.page.getByText("You are in!")).toBeVisible();
    await expect(first.page.locator('.stage-own-name')).toHaveText('Aki');
    await expect(first.page.locator('.stage-lobby-names li')).toHaveCount(3);
    await expect(first.page.locator('.stage-lobby-names li.you')).toContainText('Aki');
    await expect(second.page.getByText('Mina')).toBeVisible();

    // R18 mute toggle persists per device across reload.
    await first.page.getByRole('button', { name: /Sound on/ }).click();
    await expect(first.page.getByRole('button', { name: /Sound off/ })).toBeVisible();
    expect(await first.page.evaluate(() => localStorage.getItem('senseiSoundMuted'))).toBe('1');
    await first.page.reload();
    await expect(first.page.getByRole('button', { name: /Sound off/ })).toBeVisible();
    await first.page.getByRole('button', { name: /Sound off/ }).click();
    await expect(first.page.getByRole('button', { name: /Sound on/ })).toBeVisible();

    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(first.page.getByText(/means good morning/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await first.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    await second.page.getByRole('button', { name: 'こんばんは', exact: true }).click();
    await third.page.getByRole('button', { name: 'こんばんは', exact: true }).click();
    await expect(first.page.getByText('Correct', { exact: true })).toBeVisible({ timeout: 25_000 });
    await page.getByRole('button', { name: 'Next question' }).click();

    // Premium leaderboard: medal rows, own row marked, payload carries
    // prevRank/streak/you and no answer key.
    await expect(first.page.locator('.stage-board .stage-row')).toHaveCount(3);
    await expect(first.page.locator('.stage-row.medal-1')).toContainText('Aki');
    await expect(first.page.locator('.stage-row.you')).toContainText('You');
    await expect(second.page.locator('.stage-row.you')).not.toContainText('Aki');
    const board = backend.payloads.map(({ body }) => body)
      .find(body => body.phase === 'intermission' && body.ranks?.length === 3);
    expect(board.ranks[0]).toMatchObject({ nickname: 'Aki', rank: 1, prevRank: 1, streak: 1 });
    expect(JSON.stringify(board)).not.toContain('correct_option_id');

    // R16/R17 podium: steps reveal 3 -> 2 -> 1, winner banner, own rank.
    await page.getByRole('button', { name: 'Show podium' }).click();
    await expect(first.page.locator('.play-podium li')).toHaveCount(3);
    await expect(first.page.locator('.stage-step.medal-3.shown')).toBeVisible({ timeout: 10_000 });
    await expect(first.page.locator('.stage-step.medal-1.shown')).toBeVisible({ timeout: 10_000 });
    await expect(first.page.getByText(/You won!/)).toBeVisible({ timeout: 10_000 });
    await expect(second.page.getByText('Your rank #3')).toBeVisible();
    await capture(first.page, 'stage-podium');
  } finally {
    await Promise.allSettled([first.context.close(), second.context.close(), third.context.close()]);
    backend.close();
  }
});

test('rhythm regression: full 3-question live game beats in order, no key leak', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const { backend, pin } = await startLive(page, baseURL, { questions: 3 });
  const first = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Aki');
  const second = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Ren');
  const rounds = [
    { prompt: /means good morning/, correct: 'おはよう', wrong: 'こんばんは' },
    { prompt: 'こんにちは is a daytime greeting.', correct: 'True', wrong: 'False' },
    { prompt: 'How do you say station?', correct: '駅', wrong: '電車' }
  ];
  try {
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(first.page.getByText('Get ready…')).toBeVisible();
    for (const [i, round] of rounds.entries()) {
      // Reading beat: prompt only, options withheld.
      await expect(first.page.getByText(round.prompt)).toBeVisible({ timeout: 10_000 });
      await expect(first.page.getByRole('button', { name: round.correct, exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Skip', exact: true }).click();
      await first.page.getByRole('button', { name: round.correct, exact: true }).click();
      if (i === 0) {
        // R8 locked-in choice + live answered count.
        await expect(first.page.getByText(/Answer locked in/)).toBeVisible();
        await expect(first.page.getByText(/Answered · 1 \/ 2/)).toBeVisible();
      }
      await second.page.getByRole('button', { name: round.wrong, exact: true }).click();
      // Reveal beat, then leaderboard as its own moment.
      await expect(first.page.getByText('Correct', { exact: true })).toBeVisible({ timeout: 25_000 });
      await expect(second.page.getByText('Incorrect', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Next question' }).click();
      await expect(first.page.getByRole('heading', { name: 'Leaderboard' }).first()).toBeVisible();
      await page.getByRole('button',
        { name: i + 1 === rounds.length ? 'Show podium' : 'Next question' }).click();
    }
    await expect(first.page.getByRole('heading', { name: 'Podium' })).toBeVisible();
    await expect(first.page.locator('.play-podium li')).toHaveCount(2);
    await expect.poll(() => [...backend.sessions.values()][0].sensei_attempts.length).toBe(2);

    // Beat order as one student actually received it (deduped polls).
    const beats = [];
    for (const { body } of backend.payloads) {
      if (body.ownNickname !== 'Aki') continue;
      const beat = body.phase + ':' + body.index;
      if (beats.at(-1) !== beat) beats.push(beat);
    }
    expect(beats).toEqual([
      'lobby:0', 'getready:0', 'reading:0', 'question:0', 'reveal:0', 'intermission:0',
      'reading:1', 'question:1', 'reveal:1', 'intermission:1',
      'reading:2', 'question:2', 'reveal:2', 'intermission:2', 'finished:2'
    ]);
    // Answer keys never leak before reveal, in any payload to anyone.
    for (const { body } of backend.payloads.filter(({ body }) =>
      ['lobby', 'getready', 'reading', 'question'].includes(body.phase))) {
      const json = JSON.stringify(body);
      expect(json).not.toContain('correct_option_id');
      expect(json).not.toContain('Use おはよう in the morning.');
      expect(body).not.toHaveProperty('reveal');
      if (body.phase === 'reading' && body.question) expect(body.question.options).toEqual([]);
    }
  } finally {
    await Promise.allSettled([first.context.close(), second.context.close()]);
    backend.close();
  }
});

test('PR1: teacher refresh mid-question resumes host controls', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const { backend, pin } = await startLive(page, baseURL, { questions: 1 });
  const first = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Aki');
  try {
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(first.page.getByText('Get ready…')).toBeVisible();
    // PR1: skipping get-ready lands in reading (prompt only), not answers.
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(first.page.getByText(/means good morning/)).toBeVisible();
    await expect(first.page.getByRole('button', { name: 'おはよう', exact: true })).toHaveCount(0);
    await expect(first.page.locator('.play-reading-bar')).toBeVisible();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(first.page.getByRole('button', { name: 'おはよう', exact: true })).toBeVisible();
    // Host capability is stored on-device only, never in the URL.
    const stored = await page.evaluate(() =>
      Object.keys(localStorage).filter(key => key.startsWith('senseiHost:')));
    expect(stored).toHaveLength(1);
    expect(page.url()).not.toContain('token');
    // Refresh the teacher phone mid-question: resume banner returns control.
    await page.reload();
    await page.getByRole('button', { name: 'Resume live game' }).click();
    await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
    await first.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    await expect(first.page.getByText('Correct', { exact: true })).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText('Correct answer おはよう')).toBeVisible();
    await page.getByRole('button', { name: 'Next question' }).click();
    await page.getByRole('button', { name: 'Show podium' }).click();
    await expect(page.getByRole('heading', { name: 'Podium' })).toBeVisible();
    // Finished clears the stored host capability.
    await expect.poll(() => page.evaluate(() =>
      Object.keys(localStorage).filter(key => key.startsWith('senseiHost:')).length)).toBe(0);
  } finally {
    await first.context.close();
    backend.close();
  }
});

test('PR1: locked tiles stay lit and time-up beat precedes reveal', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const { backend, pin } = await startLive(page, baseURL, { questions: 1 });
  const first = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Aki');
  const second = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Ren');
  try {
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(first.page.getByText('Get ready…')).toBeVisible();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(first.page.getByText(/means good morning/)).toBeVisible();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await first.page.getByRole('button', { name: 'おはよう', exact: true }).click();
    // R8/PR1: own tile stays lit, the other dimmed, count below.
    await expect(first.page.locator('.play-locked .lit')).toHaveCount(1);
    await expect(first.page.locator('.play-locked .dim')).toHaveCount(1);
    await expect(first.page.getByText(/Answer locked in/)).toBeVisible();
    await expect(first.page.getByText(/Answered · 1 \/ 2/)).toBeVisible();
    // Ren never answers: the 10s timer expires, "Time is up!" shows
    // before the reveal on the student phone.
    await expect(second.page.getByText('Time is up!')).toBeVisible({ timeout: 20_000 });
    await expect(second.page.getByText('Incorrect', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(first.page.getByText('Correct', { exact: true })).toBeVisible();
    // No key leak in pre-reveal payloads, ownChoiceId is own choice only.
    for (const { body } of backend.payloads.filter(({ body }) =>
      ['lobby', 'getready', 'reading', 'question'].includes(body.phase))) {
      expect(JSON.stringify(body)).not.toContain('correct_option_id');
      expect(body).not.toHaveProperty('reveal');
    }
  } finally {
    await Promise.allSettled([first.context.close(), second.context.close()]);
    backend.close();
  }
});

test('AI generation: panel, editable preview, regenerate, add to builder', async ({ page }) => {
  test.setTimeout(90_000);
  const state = await useQuizTeacher(page);
  const requests = [];
  let attempt = 0;
  await page.route('**/api/sensei-ai', async route => {
    const input = route.request().postDataJSON();
    requests.push(input);
    attempt++;
    // First call simulates invalid AI output rejected by the server.
    if (attempt === 1) {
      return route.fulfill({ status: 502, json: { ok: false, error: 'invalid_ai_response' } });
    }
    const make = i => ({
      question_text: 'AI question ' + i + '?',
      options: ['Alpha ' + i, 'Beta ' + i, 'Gamma ' + i, 'Delta ' + i],
      correct_index: i % 4,
      explanation: 'Because ' + i
    });
    const questions = input.count === 1
      ? [{ question_text: 'Regenerated question?', options: ['One', 'Two', 'Three', 'Four'],
          correct_index: 2, explanation: 'Fresh explanation' }]
      : Array.from({ length: input.count }, (_, i) => make(i + 1));
    return route.fulfill({ json: { ok: true, questions, requested: input.count, returned: questions.length } });
  });
  await page.goto('/sensei-hub.html');
  await page.getByRole('button', { name: 'Create quiz' }).click();
  await page.getByRole('button', { name: 'Quiz settings' }).click();
  await page.getByLabel('Title', { exact: true }).fill('AI quiz');
  await page.getByRole('button', { name: 'Questions', exact: true }).first().click();
  await page.getByRole('button', { name: '✨ Make questions with AI' }).click();
  await page.getByLabel('Topic / rules / name').fill('〜てから grammar');
  // PR3: count defaults to 5; level lives behind More options.
  await expect(page.locator('[name=aiCount]')).toHaveValue('5');
  await expect(page.locator('[name=aiLevel]')).toBeHidden();
  await page.getByRole('button', { name: 'More options' }).click();
  await page.locator('[name=aiLevel]').selectOption('N4');
  await page.locator('[name=aiCount]').selectOption('5');

  // Invalid AI output is rejected gracefully, nothing added.
  await page.getByRole('button', { name: 'Make questions', exact: true }).click();
  await expect(page.getByText("AI couldn't make questions. Try again.")).toBeVisible();
  await expect(page.locator('.quiz-question-list li')).toHaveCount(0);

  // Valid generation lands in an editable preview (error state: Try again).
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.locator('.quiz-ai-question')).toHaveCount(5);
  expect(requests.at(-1)).toMatchObject({ topic: '〜てから grammar', level: 'N4', count: 5, type: 'mcq' });

  // Edit text + option + correct answer in the preview.
  const first = page.locator('.quiz-ai-question').first();
  await first.getByLabel('Question text').fill('Edited AI question?');
  await first.getByRole('textbox', { name: 'Option A' }).fill('Edited alpha');
  await first.getByRole('button', { name: 'Mark correct C' }).click();
  await expect(first.getByRole('button', { name: 'Mark correct C' })).toHaveAttribute('aria-pressed', 'true');

  // Regenerate one question, delete one, reorder.
  await page.locator('.quiz-ai-question').nth(1)
    .getByRole('button', { name: '↻ New question' }).click();
  await expect(page.locator('.quiz-ai-question').nth(1).getByLabel('Question text'))
    .toHaveValue('Regenerated question?');
  await page.locator('.quiz-ai-question').nth(4)
    .getByRole('button', { name: 'Delete question' }).click();
  await expect(page.locator('.quiz-ai-question')).toHaveCount(4);
  await page.locator('.quiz-ai-question').nth(1).getByRole('button', { name: 'Move up' }).click();
  await expect(page.locator('.quiz-ai-question').first().getByLabel('Question text'))
    .toHaveValue('Regenerated question?');

  // Add: questions land in the normal builder, fully editable, autosaved.
  await page.getByRole('button', { name: /Add to quiz/ }).click();
  await expect(page.locator('.quiz-question-list li')).toHaveCount(4);
  await expect(page.getByLabel('Question text')).toHaveValue('Regenerated question?');
  await page.locator('.quiz-question-list li').nth(1).getByRole('button').click();
  await expect(page.getByLabel('Question text')).toHaveValue('Edited AI question?');
  await expect(page.getByRole('textbox', { name: 'Option A' })).toHaveValue('Edited alpha');
  await expect(page.getByRole('button', { name: 'Mark correct C' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => [...state.quizzes.values()]
    .some(quiz => quiz.questions.length === 4
      && quiz.questions[1].key.correct_option_id === quiz.questions[1].options[2].id)).toBe(true);
});


test('studio library filters real teacher quiz summaries without writing data', async ({ page }) => {
  const state = await useQuizTeacher(page);
  seedPlayQuiz(state);
  seedPlayQuiz(state, true);
  const [first, second] = [...state.quizzes.values()];
  second.status = 'published';
  second.jlpt_level = 'N3';
  second.category = '文法';
  await page.goto('/sensei-hub.html');
  const search = page.getByRole('searchbox', { name: 'Search quizzes' });
  const status = page.getByLabel('Quiz status', { exact: true });
  const firstCard = page.locator('.quiz-library-item').filter({ has: page.getByRole('heading', { name: first.title, exact: true }) });
  const secondCard = page.locator('.quiz-library-item').filter({ has: page.getByRole('heading', { name: second.title, exact: true }) });
  await expect(firstCard).toBeVisible();
  await expect(secondCard).toBeVisible();
  await expect(secondCard).toContainText('N3');
  await expect(secondCard.locator('.library-lead').getByRole('button', { name: 'Run quiz', exact: true })).toBeVisible();
  await expect(firstCard.locator('.library-lead').getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await expect(secondCard.locator('.library-management')).toBeHidden();
  await secondCard.locator('summary').press('Enter');
  await expect(secondCard.locator('.library-management').getByRole('button', { name: 'Duplicate', exact: true })).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-sensei-view', 'dashboard');
  await search.fill('Ｎ３ 文法');
  await expect(firstCard).toBeHidden();
  await expect(secondCard).toBeVisible();
  await status.selectOption('draft');
  await expect(secondCard).toBeHidden();
  await expect(page.getByText('No quizzes match your search.')).toBeVisible();
  await search.clear();
  await expect(firstCard).toBeVisible();
  await expect(secondCard).toBeHidden();
  await status.selectOption('');
  await expect(secondCard).toBeVisible();
  expect(state.quizWrites).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('teacher can launch the first published quiz on a phone and read graded and poll results', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('aponarNihonCookieConsent', 'essential'));
  const state = await useQuizTeacher(page);
  seedPlayQuiz(state);
  const quiz = [...state.quizzes.values()][0];
  quiz.status = 'published';
  const attempt = (nickname, score, possible) => ({
    nickname, score, possible, completed_at: '2026-01-01T00:00:00.000Z', elapsed_ms: 8000,
    questions: [{ id: 'q1', prompt: '朝{あさ}', correct: possible ? score > 0 : null }]
  });
  state.play = { sessions: new Map([['room', { mode: 'self', sensei_attempts: [
    attempt('Rina', 100, 100), attempt('Kai', 0, 100), attempt('Ema', 0, 0)
  ] }]]) };
  await page.goto('/sensei-hub.html');
  const launch = page.getByRole('button', { name: 'Run quiz', exact: true });
  await expect(launch).toBeInViewport({ ratio: 1 });
  await launch.click();
  await expect(page.getByRole('heading', { name: 'Live class' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Self-paced' })).toBeVisible();
  // Accuracy naming: speed bonus off is labelled Accuracy mode.
  await page.getByLabel('Speed bonus points').uncheck();
  await expect(page.getByText('Accuracy mode (no speed bonus)')).toBeVisible();
  await page.getByLabel('Speed bonus points').check();
  await expect(page.getByText('Accuracy mode (no speed bonus)')).toHaveCount(0);
  // Randomize answers is opt-in under Advanced, default off.
  await page.locator('.session-advanced summary').click();
  await expect(page.getByLabel('Randomize answers')).not.toBeChecked();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Results', exact: true }).click();
  await expect(page.locator('.report-summary dd')).toHaveText(['3', '50%', '100%']);
  await expect(page.locator('.report-chart meter')).toHaveAttribute('value', '1');
  await expect(page.locator('.report-chart meter')).toHaveAttribute('max', '2');
  await expect(page.locator('.report-chart rt')).toHaveText('あさ');
  await expect(page.locator('.report-attempts meter')).toHaveCount(2);
  // Report flags: Kai (0%) needs support; 50% correct is not difficult.
  await expect(page.locator('.report-flag')).toHaveText(['Needs support']);
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(state.quizWrites).toBe(0);
});

test('PR3: AI-first create lands on Questions with collapsed AI panel', async ({ page }) => {
  await useQuizTeacher(page);
  await page.goto('/sensei-hub.html');
  await page.getByRole('button', { name: '✨ Make a quiz with AI' }).click();
  // Questions step + AI panel open, topic first, count default 5.
  await expect(page.getByLabel('Topic / rules / name')).toBeVisible();
  await expect(page.locator('[name=aiCount]')).toHaveValue('5');
  await expect(page.locator('[name=aiLevel]')).toBeHidden();
  await expect(page.locator('[name=aiDifficulty]')).toBeHidden();
  await page.getByRole('button', { name: 'More options' }).click();
  await expect(page.locator('[name=aiLevel]')).toBeVisible();
  // Title was never asked up front.
  await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0);
});

test('PR2: no-scroll 2x2 tiles, sequenced reveal, review behind tap', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const { backend, pin } = await startLive(page, baseURL, { questions: 1 });
  const first = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Aki');
  const second = await joinLive(browser, baseURL, page.viewportSize(), backend, pin, 'Ren');
  try {
    await first.page.setViewportSize({ width: 360, height: 640 });
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(first.page.getByText('Get ready…')).toBeVisible();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    const correct = first.page.getByRole('button', { name: 'おはよう', exact: true });
    const wrong = first.page.getByRole('button', { name: 'こんばんは', exact: true });
    await expect(correct).toBeVisible();
    // 2x2 at 360px: same row, both inside the viewport (no scroll).
    // One-frame rects: sequential boundingBox() calls race page scroll.
    const tileRects = () => first.page.evaluate(() =>
      [...document.querySelectorAll('.play-options button')].slice(0, 2)
        .map(node => { const r = node.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
    // Poll past the staggered tile-in animation to the settled layout.
    await expect.poll(async () => {
      const [boxA, boxB] = await tileRects();
      return Math.abs(boxA.y - boxB.y) < 4 &&
        boxA.y + boxA.height <= 640 && boxB.y + boxB.height <= 640;
    }).toBe(true);
    // Q&A sits behind the extras toggle during the question beat.
    await expect(first.page.locator('.play-extras summary')).toBeVisible();
    await correct.click();
    await second.page.getByRole('button', { name: 'こんばんは', exact: true }).click();
    // Sequenced reveal: chart before correct-answer line in the DOM,
    // big outcome word on the feedback card.
    await expect(first.page.locator('.play-outcome')).toHaveText('Correct', { timeout: 25_000 });
    const order = await first.page.evaluate(() => {
      const chart = document.querySelector('.reveal-seq-1');
      const answer = document.querySelector('.reveal-seq-2');
      return Boolean(chart && answer &&
        (chart.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    expect(order).toBe(true);
    await page.getByRole('button', { name: 'Next question' }).click();
    await page.getByRole('button', { name: 'Show podium' }).click();
    await expect(first.page.getByRole('heading', { name: 'Podium' })).toBeVisible();
    // Review waits behind the See review tap.
    await expect(first.page.locator('.play-review')).toHaveCount(0);
    await first.page.getByRole('button', { name: 'See review' }).click();
    await expect(first.page.locator('.play-review')).toBeVisible();
  } finally {
    await Promise.allSettled([first.context.close(), second.context.close()]);
    backend.close();
  }
});

test('PR3 canvas: manual question written in colored 2x2 boxes, one screen', async ({ page }) => {
  test.setTimeout(60_000);
  const state = await useQuizTeacher(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/sensei-hub.html');
  await page.getByRole('button', { name: 'Create quiz' }).click();
  // Title-last: straight to Questions, Add opens a blank canvas question.
  await page.getByRole('button', { name: 'Add question' }).first().click();
  await page.getByLabel('Question text').fill('「ありがとう」の意味は？');
  await page.getByRole('button', { name: '+ Add option' }).click();
  await page.getByRole('button', { name: '+ Add option' }).click();
  const boxes = page.locator('.canvas-box');
  await expect(boxes).toHaveCount(4);
  // 2x2 grid on a phone: A/B same row, C below A. Measure all rects in
  // one frame — sequential boundingBox() calls race page scroll.
  const [a, b, c] = await boxes.evaluateAll(nodes =>
    nodes.slice(0, 3).map(node => { const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
  expect(Math.abs(a.y - b.y)).toBeLessThan(4);
  expect(c.y).toBeGreaterThan(a.y + a.height - 4);
  // Type inside the colored boxes, tap the correct circle in box B.
  await page.getByRole('textbox', { name: 'Option A' }).fill('すみません');
  await page.getByRole('textbox', { name: 'Option B' }).fill('Thank you');
  await page.getByRole('textbox', { name: 'Option C' }).fill('さようなら');
  await page.getByRole('textbox', { name: 'Option D' }).fill('おはよう');
  await page.getByRole('button', { name: 'Mark correct B' }).click();
  await expect(boxes.nth(1)).toHaveClass(/is-correct/);
  await expect(page.getByRole('button', { name: 'Mark correct B' })).toHaveText('✓');
  // Time/points are preset chips, explanation waits under More.
  await page.getByLabel('Points').selectOption('500');
  await page.getByLabel('Time limit').selectOption('20');
  await expect(page.getByLabel('Explanation')).toBeHidden();
  await expect(page.locator('.canvas-sticky-bar')).toBeVisible();
  // Autosave kept every field exactly.
  await expect(page.locator('.quiz-save-status')).toHaveText('Saved');
  const saved = [...state.quizzes.values()][0];
  expect(saved.questions).toHaveLength(1);
  expect(saved.questions[0].points).toBe(500);
  expect(saved.questions[0].time_limit_sec).toBe(20);
  expect(saved.questions[0].options.map(o => o.option_text))
    .toEqual(['すみません', 'Thank you', 'さようなら', 'おはよう']);
  expect(saved.questions[0].key.correct_option_id).toBe(saved.questions[0].options[1].id);
});

test('kahoot-logic: spin fills a two-word nickname and regenerates', async ({ browser, baseURL }) => {
  const backend = senseiBackend(new Map());
  const student = await guest(browser, baseURL, { width: 390, height: 844 }, backend);
  try {
    await student.page.goto('/sensei-join.html');
    await student.page.getByLabel('PIN', { exact: true }).fill('123456');
    await student.page.getByRole('button', { name: 'Join quiz' }).click();
    const name = student.page.getByLabel('Name or nickname');
    await student.page.getByRole('button', { name: 'Spin a nickname' }).click();
    const first = await name.inputValue();
    expect(first).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    await student.page.getByRole('button', { name: 'Spin a nickname' }).click();
    const second = await name.inputValue();
    expect(second).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    expect(second).not.toBe(first);
  } finally {
    await student.context.close();
    backend.close();
  }
});

test('kahoot-logic: under 0.5s earns full points; randomize shuffles mcq only, chart stays labelled', async () => {
  const quizId = crypto.randomUUID();
  const options = ['Alpha', 'Beta', 'Gamma', 'Delta'].map(option_text =>
    ({ id: crypto.randomUUID(), option_text }));
  const quizzes = new Map([[quizId, { status: 'published', title: 'Speed quiz', questions: [{
    id: crypto.randomUUID(), question_type: 'mcq', question_text: 'Pick Alpha',
    options, explanation: '', time_limit_sec: 5, points: 1000,
    key: { correct_option_id: options[0].id, accepted_alternatives: [] }
  }] }]]);
  const backend = senseiBackend(quizzes);
  const host = crypto.randomUUID();
  const student = crypto.randomUUID();
  const call = async (body, auth) => {
    const result = await backend.request(new Request('http://sensei.test/api/sensei', {
      method: 'POST', headers: { 'content-type': 'application/json',
        ...(auth ? { authorization: 'Bearer test' } : {}) },
      body: JSON.stringify(body)
    }));
    return { status: result.status, body: await result.json() };
  };
  try {
    const created = await call({ action: 'create', token: host, quiz: quizId,
      mode: 'live', speed: true, randomize: true }, true);
    expect(created.status).toBe(200);
    const pin = created.body.pin;
    await call({ action: 'join', pin, token: student, nickname: 'Aki' });
    await call({ action: 'start', pin, token: host });
    await call({ action: 'skip', pin, token: host, index: 0 }); // get-ready -> reading
    await call({ action: 'skip', pin, token: host, index: 0 }); // reading -> answer timer starts
    const state = await call({ action: 'state', pin, token: student });
    expect(state.body.randomize).toBe(true);
    // Same four options, per-student order (a permutation, nothing lost).
    expect(state.body.question.options.map(o => o.id).sort())
      .toEqual(options.map(o => o.id).sort());
    // ~0.38s in: without the floor this would be ~962 of 1000.
    await new Promise(resolve => setTimeout(resolve, 380));
    const answered = await call({ action: 'answer', pin, token: student,
      index: 0, answer: options[0].id });
    expect(answered.body.phase).toBe('reveal');
    expect(answered.body.reveal.feedback.pointsEarned).toBe(1000);
    // Reveal chart still labels by option text with the correct flag.
    const chart = answered.body.reveal.aggregate.items;
    expect(chart.find(item => item.text === 'Alpha'))
      .toMatchObject({ count: 1, correct: true });
    expect(chart.filter(item => item.correct)).toHaveLength(1);
  } finally {
    backend.close();
  }
});

test('multi-select: student toggles several options, submits once, partial credit named', async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const state = await useQuizTeacher(page);
  const option = option_text => ({ id: crypto.randomUUID(), option_text });
  const options = ['Alpha', 'Beta', 'Gamma', 'Delta'].map(option);
  const quizId = crypto.randomUUID();
  state.quizzes.set(quizId, {
    id: quizId, title: 'Multi select quiz', description: 'Pick every correct answer', category: 'Grammar',
    jlpt_level: 'N5', content_language: 'en', status: 'draft',
    updated_at: '2026-01-01T00:00:00.000Z',
    questions: [{
      id: crypto.randomUUID(), question_type: 'multi_select',
      question_text: 'Pick Alpha and Gamma', options,
      explanation: 'Alpha and Gamma are correct.', time_limit_sec: 30, points: 100,
      key: {
        correct_option_id: options[0].id,
        correct_option_ids: [options[0].id, options[2].id],
        answer_text: null, accepted_alternatives: []
      }
    }]
  });
  const backend = senseiBackend(state.quizzes, state.assignments);
  state.play = backend;
  await page.context().route('**/api/sensei', backend.route);
  await page.goto('/sensei-hub.html');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Questions', exact: true }).first().click();
  // Builder shows both correct marks lit.
  await expect(page.locator('.canvas-box.is-correct')).toHaveCount(2);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Run quiz', exact: true }).click();
  await page.getByRole('button', { name: 'Self-paced' }).click();
  await expect(page.getByRole('img', { name: 'Quiz QR code' })).toBeVisible();
  const link = await page.locator('.play-link').getAttribute('href');
  const student = await guest(browser, baseURL, page.viewportSize(), backend);
  try {
    const play = student.page;
    await play.goto(link);
    await play.getByLabel('Name or nickname').fill('Aki');
    await play.getByRole('button', { name: 'Join quiz' }).click();
    await expect(play.getByText('Choose all correct answers, then submit.')).toBeVisible();
    const submit = play.getByRole('button', { name: 'Submit answer' });
    await expect(submit).toBeDisabled();
    await play.getByRole('button', { name: 'Alpha', exact: true }).click();
    await expect(play.getByRole('button', { name: /Alpha/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(submit).toBeEnabled();
    await submit.click();
    // Half the correct set: partial credit, named as such, +50 of 100.
    await expect(play.getByText('Partial credit', { exact: true })).toBeVisible();
    await expect(play.getByText(/\+50/)).toBeVisible();
    await expect(play.getByText(/Alpha \+ Gamma/)).toBeVisible();
    // No student payload ever carried the key.
    for (const { body } of backend.payloads) {
      expect(JSON.stringify(body)).not.toContain('correct_option_id');
    }
  } finally {
    await student.context.close();
    backend.close();
  }
});
