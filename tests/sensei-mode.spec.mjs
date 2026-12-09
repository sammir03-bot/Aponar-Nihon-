import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
});

const user = { id: 'sensei-test', email: 'sensei@example.test', email_confirmed_at: '2026-01-01' };
const tokenKey = 'sb-xgudgxnkolpqfovfmijl-auth-token';

async function useAccount(page, initial, signedIn = true) {
  const state = { profile: { id: user.id, ...initial }, teacher: null, quizzes: new Map(), quizWrites: 0 };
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
          const query = {
            select() { return this; },
            eq(key, value) { filters[key] = value; return this; },
            is(key, value) { return this.eq(key, value); },
            update(row) { values = row; return this; },
            insert(row) { values = row; return this; },
            delete() { values = { delete: true }; return this; },
            order() { return this; },
            limit() { return this; },
            single() { return this; },
            maybeSingle() { return this; },
            then(resolve, reject) { return request(table, {filters, values}).then(resolve, reject); }
          };
          return query;
        },
        rpc: (name, values) => request(name, values || {})
      };
    }};`
  }));

  await page.route('**/__sensei_test/**', async route => {
    const operation = new URL(route.request().url()).pathname.split('/').at(-1);
    const input = route.request().postDataJSON();
    let data = null;
    let error = null;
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
          question_answer_keys: key.correct_option_id || q.question_type === 'fill_blank' ? key : null
        }))
      }));
      data = input.filters.id ? rows.find(row => row.id === input.filters.id) : rows;
      if (input.values?.delete) state.quizzes.delete(input.filters.id);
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
  await expect(card).toBeVisible();
  await expect(page.locator('.app-tools-grid a[href="/sensei-hub.html"] + [data-student-home]')).toHaveAttribute('href', '/muslim-japan.html');
  await page.locator('#appSearchInput').fill('Muslim Japan');
  await expect(page.locator('#appSearchResults a[href*="muslim-japan"]')).toHaveCount(0);
  await page.locator('#appSearchInput').fill('Sensei Hub');
  await expect(page.locator('#appSearchResults a[href="/sensei-hub.html"]')).toBeVisible();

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
  await page.getByRole('link', { name: /Sensei Hub/ }).click();
  await expect(page).toHaveURL(/\/sensei-hub\.html$/);
  await expect(page.getByRole('heading', { name: 'Sensei Hub' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'আমার কুইজ' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'কুইজ তৈরি করুন' })).toBeVisible();
  await expect(page.locator('.sensei-hub-list h2')).toHaveText(['ক্লাস', 'ফলাফল', 'সেটিংস']);
  await expect(page.getByText('পরবর্তী ধাপে আসছে', { exact: true })).toHaveCount(3);

  state.profile.active_mode = 'student';
  await page.goto('/sensei-hub.html');
  await expectHome(page, 'student');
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
  await expect(hero.getByRole('listitem')).toHaveText(['0আমার কুইজ', '0ক্লাস', '0শিক্ষার্থী', '0সেশন']);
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
  await page.reload();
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
  await page.getByLabel('Title', { exact: true }).fill('Everyday Japanese');
  await page.getByLabel('Description').fill('Greetings, travel and classroom practice');
  await page.getByLabel('Category').fill('Conversation');
  await page.getByLabel('JLPT level').selectOption('N5');
  await page.getByLabel('Content language').selectOption('ja');
  await page.getByRole('button', { name: 'Questions', exact: true }).first().click();

  const add = page.getByRole('button', { name: 'Add question' });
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
  await page.getByLabel('Points').fill('500');
  await page.getByLabel('Time limit').selectOption('');

  await add.click();
  await type.selectOption('poll');
  await text.fill('Which topic should we practice next?');
  await optionA.fill('Travel');
  await optionB.fill('Food');
  await expect(page.getByLabel('Points', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Mark correct/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Duplicate question' }).click();
  await expect(page.locator('.quiz-question-list li')).toHaveCount(5);
  await page.getByRole('button', { name: 'Move up' }).click();
  await expect(page.getByRole('heading', { name: 'Question 4' })).toBeVisible();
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
  await page.getByLabel('Title', { exact: true }).fill('Greetings in Japanese');
  await page.getByLabel('Description').fill('Choose the right greeting for the time of day.');
  await page.getByRole('button', { name: 'Questions', exact: true }).first().click();
  await page.getByRole('button', { name: 'Add question' }).click();
  await page.getByLabel('Question text').fill('What do you say in the morning?');
  await page.getByRole('textbox', { name: 'Option A' }).fill('おはようございます');
  await page.getByRole('textbox', { name: 'Option B' }).fill('こんばんは');
  await page.getByRole('button', { name: 'Mark correct A' }).click();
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
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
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

  await original.getByRole('button', { name: 'Archive' }).click();
  await expect(original.getByText('Archived', { exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await original.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(original).toHaveCount(0);
  expect(state.quizzes.size).toBe(1);
});
