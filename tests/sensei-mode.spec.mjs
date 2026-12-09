import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
});

const user = { id: 'sensei-test', email: 'sensei@example.test', email_confirmed_at: '2026-01-01' };
const tokenKey = 'sb-xgudgxnkolpqfovfmijl-auth-token';

async function useAccount(page, initial, signedIn = true) {
  const state = { profile: { id: user.id, ...initial }, teacher: null };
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
            insert() { return this; },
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
    if (operation === 'profiles') {
      if (input.values && Object.entries(input.filters).every(([key, value]) => state.profile[key] === value)) {
        Object.assign(state.profile, input.values);
      }
      data = state.profile;
    }
    if (operation === 'complete_sensei_onboarding' && !state.profile.onboarding_completed) {
      Object.assign(state.profile, { full_name: input.display_name, onboarding_completed: true, bio: input.profile_bio });
      if (input.expected_mode === 'teacher') {
        state.teacher = { institution: input.teacher_institution, teaching_experience: input.teacher_experience };
      }
    }
    await route.fulfill({ json: { data } });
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
  await page.locator('select[name=language]').selectOption('ja');
  await page.locator('form button[type=submit]').click();
  await page.getByRole('heading', { name: 'モードを選択' }).waitFor();

  await page.evaluate(() => localStorage.removeItem('aponarNihonLanguage'));
  await page.reload();
  await expect(page.getByRole('button', { name: '教えたい' })).toBeVisible();
  await page.getByRole('button', { name: '教えたい' }).click();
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
  await page.getByRole('button', { name: 'আমি শিখতে চাই' }).click();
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
  await page.getByRole('tab', { name: 'প্রোফাইল ও সেটিংস' }).click();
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
  await expect(page.locator('.sensei-hub-list h2')).toHaveText([
    'ড্যাশবোর্ড', 'আমার কুইজ', 'ক্লাস', 'ফলাফল', 'সেটিংস'
  ]);
  await expect(page.getByText('পরবর্তী ধাপে আসছে', { exact: true })).toHaveCount(5);
  await expect(page.locator('.sensei-hub-list a, .sensei-hub-list button')).toHaveCount(0);

  state.profile.active_mode = 'student';
  await page.goto('/sensei-hub.html');
  await expectHome(page, 'student');
});
