import { expect, test } from '@playwright/test';

test('Kyoto x Tokyo N3 hub filters and search expose QUARTET without losing other courses', async ({ page }) => {
  // N3 hub replaced by the user-approved Kyoto x Tokyo demo (2026-12-15):
  // 9 course cards, category filters, demo search, popup detail links.
  await page.goto('/n3.html');
  const cards = page.locator('#grid article:not([hidden])');
  await expect(cards).toHaveCount(9);
  await page.locator('[data-cat="quartet"]').click();
  await expect(cards).toHaveCount(2);
  await page.locator('[data-cat="all"]').click();
  await expect(cards).toHaveCount(9);
  if (!(await page.locator('#q').isVisible())) await page.locator('#searchBtn').click();
  await page.locator('#q').fill('kanji');
  await expect(cards).toHaveCount(1);
  await page.locator('#q').fill('অজানারিসোর্স');
  await expect(cards).toHaveCount(0);
  await expect(page.locator('#empty')).toBeVisible();
  await page.locator('#q').fill('');
  await expect(cards).toHaveCount(9);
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

test('N3 keeps the selected theme, bookmarked study guide and weekly plan after reload', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/n3.html');
  await expect(page.locator('#grid article')).toHaveCount(9);
  await page.locator('.switch button').first().click();
  await page.locator('#grid .pin').nth(6).click();
  await page.locator('#planner .tasks label').first().click();
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-tone', 'day');
  await expect(page.locator('#planner input').first()).toBeChecked();
  await page.locator('#saved').click();
  const visible = page.locator('#grid article:visible');
  await expect(visible).toHaveCount(1);
  await expect(visible.locator('.pin')).toHaveAttribute('aria-pressed', 'true');
  await visible.locator('.course').click();
  await expect(page.locator('#inside a.primary')).toHaveAttribute('href', '/n3-quartet-study-guide.html');
  await page.keyboard.press('Escape');
  await expect(page.locator('#pop')).toBeHidden();
  await page.locator('#saved').click();
  await expect(visible).toHaveCount(9);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
