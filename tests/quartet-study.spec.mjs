import { expect, test } from '@playwright/test';

test('QUARTET study guide opens from N3 with translated practice texts and mobile navigation', async ({ page }) => {
  await page.goto('/n3.html');
  await page.locator('#grid article .course').nth(6).click();
  await expect(page.locator('#inside a.primary')).toHaveAttribute('href', '/n3-quartet-study-guide.html');
  await page.goto('/n3-quartet-study-guide.html');
  await expect(page.locator('#study-chapter-select option')).toHaveCount(8);
  await expect(page.locator('.sentence-note')).toHaveCount(304);
  await expect(page.locator('.sentence')).toHaveCount(347);
  await expect(page.locator('.dialogue-meaning')).toHaveCount(27);
  await expect(page.locator('#aponarLanguageButton')).toBeVisible();
  for (let chapter = 0; chapter < 8; chapter++) {
    await page.getByLabel('অধ্যায় বেছে নিন').selectOption(String(chapter));
    await expect(page.locator('.study-chapter:visible')).toHaveCount(1);
    await expect(page.locator('#guide-' + chapter)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.getByLabel('অধ্যায় বেছে নিন').selectOption('3');
  await page.locator('#guide-3').getByRole('link', { name: /^Reading Lab/ }).click();
  await expect(page).toHaveURL(/#guide-3-part-6$/);
  await expect(page.locator('#guide-3 .sentence-note')).toHaveCount(5);
  expect(await page.locator('#guide-3 .sentence .jp ruby rt').count()).toBeGreaterThan(0);
  await page.reload();
  await expect(page.locator('#guide-3')).toBeVisible();
  await page.goto('/n3-quartet-study-guide.html');
  await expect(page.getByLabel('অধ্যায় বেছে নিন')).toHaveValue('3');
  await page.goto('/n3-quartet-study-guide.html#guide-2');
  await expect(page.getByLabel('অধ্যায় বেছে নিন')).toHaveValue('2');
  await page.getByLabel('অধ্যায় বেছে নিন').selectOption('4');
  await expect(page.locator('#guide-4')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#guide-2')).toBeVisible();
});

test('QUARTET study guide remains readable when preference storage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new DOMException('Blocked', 'SecurityError'); };
    Storage.prototype.setItem = () => { throw new DOMException('Blocked', 'SecurityError'); };
  });
  await page.goto('/n3-quartet-study-guide.html#guide-6-part-6');
  await expect(page.locator('#guide-6')).toBeVisible();
  await page.getByLabel('অধ্যায় বেছে নিন').selectOption('1');
  await expect(page.locator('#guide-1')).toBeVisible();
  await expect(page.locator('#guide-1 .sentence')).toHaveCount(65);
});

for (const [volume, route, hash] of [[1, 'n3', '#guide-1-part-6'], [2, 'n2', '#guide-1-part-5']]) {
  test(`QUARTET ${volume} passage preserves ruby, Bengali meaning and note in the new reader at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(`/${route}-quartet-study-guide.html${hash}`);
    const sentence = page.locator('#guide-1 .sentence:visible').first();
    await expect(sentence).toBeVisible();
    await expect(sentence).toHaveCSS('display', 'grid');
    await expect(sentence.locator('.jp').first()).toBeVisible();
    await expect(sentence.locator('ruby rt').first()).toBeVisible();
    await expect(sentence.locator('.sentence-note').first()).toBeVisible();
    expect(await sentence.evaluate(node => node.getBoundingClientRect().width <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
