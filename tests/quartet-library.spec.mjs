import { expect, test } from '@playwright/test';

test('library filters and search expose QUARTET on the appropriate level hubs without losing other courses', async ({ page }) => {
  await page.goto('/n3.html#course');
  const cards = page.locator('[data-library-grid] .lh-resource-card:visible');
  const inventory = ['vocabulary', 'kanji', 'grammar', 'passage', 'matome', 'quartet-grammar', 'quartet-study', 'reading', 'mock'];
  const titles = ['N3 Vocabulary System （語ご彙い）', 'N3 Kanji Lab', '১১৩টি Deep Grammar', 'Try n3 Passage', 'N3 Grammar Matome', 'QUARTET I বাংলা গ্রামার', 'QUARTET I বাংলা স্টাডি সহায়িকা', 'N3 Reading Practice', 'N3 Full Mock Center'];
  await expect(cards).toHaveCount(9);
  expect(await cards.evaluateAll(nodes => nodes.map(node => node.dataset.track))).toEqual(inventory);
  await expect(cards.locator('h3')).toHaveText(titles);
  await page.locator('[data-library-filter="quartet"]').click();
  await expect(cards).toHaveCount(2);
  await expect(cards.locator('h3')).toHaveText(titles.slice(5, 7));
  const search = page.getByRole('searchbox', { name: 'রিসোর্স খুঁজুন' });
  await search.fill('গ্রামার');
  await expect(cards).toHaveCount(2);
  await expect(cards.locator('h3')).toHaveText(titles.slice(5, 7));
  await search.fill('QUARTET I বাংলা গ্রামার');
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('h3')).toHaveText([titles[5]]);
  await search.fill('অজানারিসোর্স');
  await expect(page.locator('[data-library-empty]')).toBeVisible();
  await search.fill('');
  await page.locator('[data-library-filter="all"]').click();
  await expect(cards).toHaveCount(9);
  expect(await cards.evaluateAll(nodes => nodes.map(node => node.dataset.track))).toEqual(inventory);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto('/n2.html#course');
  await expect(page.locator('[data-track="quartet-ii"]')).toBeVisible();
  await expect(page.locator('[data-track="quartet-ii-study"]')).toBeVisible();
});

test('QUARTET II has independent saved progress, search and all chapter quizzes', async ({ page }) => {
  await page.goto('/n2-quartet-grammar.html');
  await expect(page.locator('#study-workspace')).toBeVisible();
  await expect(page.locator('#chapter-select option')).toHaveCount(6);
  const learned = page.locator('#panel button[data-learned]');
  await expect(learned).toBeVisible();
  await expect(learned).toHaveAccessibleName('শেখা হয়েছে চিহ্ন দিন');
  await expect(learned).toHaveAttribute('aria-pressed', 'false');
  console.log('Rendered mark-as-learned label:', await learned.innerText());
  await learned.click();
  await expect(learned).toHaveAccessibleName('✓ শেখা হয়েছে');
  await expect(learned).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#progress-text')).toHaveText('১ / ৩৬টি শেখা');
  await expect(page.locator('#progress-text')).toHaveText('১ / ৩৬টি শেখা');
  await page.reload();
  await expect(learned).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#progress-text')).toHaveText('১ / ৩৬টি শেখা');
  for (let chapter = 7; chapter <= 12; chapter++) {
    await page.locator('#chapter-select').selectOption(String(chapter));
    await page.getByRole('tab', { name: 'অনুশীলন', exact: true }).click();
    await expect(page.locator('.quiz-item')).toHaveCount(6);
    await page.locator('.quiz-item').first().getByRole('button').first().click();
    await expect(page.locator('.feedback')).toHaveCount(1);
    await page.getByRole('button', { name: 'এই অধ্যায় আবার চেষ্টা করুন', exact: true }).click();
    await expect(page.locator('.feedback')).toHaveCount(0);
  }
  await page.getByRole('searchbox', { name: 'গ্রামার খুঁজুন', exact: true }).fill('নির্বিশেষে');
  await expect(page.locator('.lesson-link:visible')).toHaveCount(1);
  await page.locator('.lesson-link:visible').click();
  await expect(page.locator('.grammar-title')).toContainText('にかかわらず');
  await expect(page.locator('.meta').first()).not.toContainText('undefined');
  await page.goto('/n3-quartet-grammar.html');
  await expect(page.locator('#progress-text')).toHaveText('০ / ৫৫টি শেখা');
  await page.goto('/n2.html');
  await expect(page.locator('[data-track="quartet-ii"] [data-card-status]')).toContainText('1/36');
});

test('QUARTET II companion restores its own chapter and contains readable original practice', async ({ page }) => {
  await page.goto('/n2-quartet-study-guide.html');
  await expect(page.locator('#study-chapter-select option')).toHaveCount(8);
  for (let chapter = 0; chapter < 8; chapter++) {
    await page.getByLabel('অধ্যায় বেছে নিন').selectOption(String(chapter));
    await expect(page.locator('.study-chapter:visible')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByLabel('অধ্যায় বেছে নিন').selectOption('4');
  await page.locator('#guide-4 .skill-nav').getByRole('link', { name: 'Reading Lab', exact: true }).click();
  await expect(page).toHaveURL(/#guide-4-part-5$/);
  await expect(page.locator('#guide-4 .sentence-note')).toHaveCount(5);
  await page.reload();
  await expect(page.locator('#guide-4')).toBeVisible();
  await page.goto('/n3-quartet-study-guide.html');
  await expect(page.getByLabel('অধ্যায় বেছে নিন')).toHaveValue('0');
});

test('N3 landscape cards preserve bookmarks, study progress and day mode', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/n3.html');
  await page.evaluate(() => {
    localStorage.setItem('quartetN3DoneV1', JSON.stringify(['quartet1-ch1-01']));
    localStorage.setItem('aponarNihonHub:n3:v1', JSON.stringify({
      checks: ['vocab'], lastHref: '/n3-quartet-grammar.html', opened: ['quartet-grammar']
    }));
  });
  await page.reload();
  const card = page.locator('[data-scene="quartet-grammar"]');
  await expect(page.locator('#grid .artwork')).toHaveCount(9);
  await expect(page.locator('#replay')).toBeHidden();
  await expect(page.locator('[data-plan-check="vocab"]')).toBeChecked();
  await expect(page.locator('[data-continue]')).toHaveAttribute('href', '/n3-quartet-grammar.html');
  await page.getByRole('button', { name: 'দিন', exact: true }).click();
  await card.locator('.pin').click();
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-tone', 'day');
  await page.locator('#saved').click();
  await expect(page.locator('[data-scene]:visible')).toHaveCount(1);
  await card.locator('.peek').click();
  await expect(page.locator('#pop [data-card-status]')).toContainText('1/55');
  await page.keyboard.press('Escape');
  await expect(page.locator('#pop')).not.toBeVisible();
  await page.locator('#saved').click();
  await expect(page.locator('#exam')).toHaveClass(/wide/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('localized N3 hubs show translated card captions, search and flashcards at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  for (const [locale, caption, word] of [['en', 'Four skills', 'spring'], ['ar', 'أربع مهارات', 'الربيع']]) {
    await page.goto('/' + locale + '/n3/');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('#layout > #course [data-scene]')).toHaveCount(9);
    await page.locator('#searchBtn').click();
    await page.locator('#library-search').fill(caption);
    await expect(page.locator('[data-scene]:visible')).toHaveCount(1);
    await expect(page.locator('[data-scene="quartet-study"]')).toBeVisible();
    await page.locator('#flash .textbtn').click();
    await expect(page.locator('#example p')).toContainText(word);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
