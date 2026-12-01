import { expect, test } from '@playwright/test';

test('library filters and search expose QUARTET on the appropriate level hubs without losing other courses', async ({ page }) => {
  await page.goto('/n3.html#course');
  const cards = page.locator('[data-library-grid] .lh-resource-card:visible');
  const inventory = ['vocabulary', 'kanji', 'grammar', 'matome', 'quartet-grammar', 'quartet-study', 'reading', 'mock'];
  const titles = ['N3 Vocabulary System', 'N3 Kanji Lab', '১১৩টি Deep Grammar', 'N3 Grammar Matome', 'QUARTET I বাংলা গ্রামার', 'QUARTET I বাংলা স্টাডি সহায়িকা', 'N3 Reading Practice', 'N3 Full Mock Center'];
  await expect(cards).toHaveCount(8);
  expect(await cards.evaluateAll(nodes => nodes.map(node => node.dataset.track))).toEqual(inventory);
  await expect(cards.locator('h3')).toHaveText(titles);
  await page.locator('[data-library-filter="quartet"]').click();
  await expect(cards).toHaveCount(2);
  await expect(cards.locator('h3')).toHaveText(titles.slice(4, 6));
  const search = page.getByRole('searchbox', { name: 'রিসোর্স খুঁজুন' });
  await search.fill('গ্রামার');
  await expect(cards).toHaveCount(2);
  await expect(cards.locator('h3')).toHaveText(titles.slice(4, 6));
  await search.fill('QUARTET I বাংলা গ্রামার');
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('h3')).toHaveText([titles[4]]);
  await search.fill('অজানারিসোর্স');
  await expect(page.locator('[data-library-empty]')).toBeVisible();
  await search.fill('');
  await page.locator('[data-library-filter="all"]').click();
  await expect(cards).toHaveCount(8);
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
