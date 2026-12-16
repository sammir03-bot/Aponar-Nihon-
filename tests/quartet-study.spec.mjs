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
  await page.getByLabel('অধ্যায় বেছে নিন').selectOption('3');
  await page.locator('#guide-3').getByRole('link', { name: /^Reading Lab/ }).click();
  await expect(page).toHaveURL(/#guide-3-part-6$/);
  await expect(page.locator('#guide-3 .sentence-note')).toHaveCount(57);
  expect(await page.locator('#guide-3 .sentence .jp ruby rt').count()).toBeGreaterThan(0);
});

test('QUARTET shows only the requested chapter without horizontal overflow', async ({ page }) => {
  await page.goto('/n3-quartet-study-guide.html');
  const select = page.locator('#study-chapter-select');
  await expect(select).toHaveAccessibleName('অধ্যায় বেছে নিন');
  const visible = page.locator('.study-chapter:visible');
  for (let chapter = 0; chapter < 8; chapter++) {
    await select.selectOption(String(chapter));
    // Check the full set of visible chapters and the phone layout in one pass.
    await expect.poll(() => visible.evaluateAll(nodes => ({
      ids: nodes.map(node => node.id),
      fits: document.documentElement.scrollWidth <= window.innerWidth
    }))).toEqual({ ids: ['guide-' + chapter], fits: true });
  }
});

test('QUARTET deep links survive reload and restore the chapter on return', async ({ page }) => {
  await page.goto('/n3-quartet-study-guide.html#guide-3-part-6');
  await expect(page.locator('#guide-3-part-6')).toBeVisible();
  await page.reload();
  await expect(page.locator('#guide-3')).toBeVisible();
  await page.goto('/n3-quartet-study-guide.html');
  await expect(page.getByLabel('অধ্যায় বেছে নিন')).toHaveValue('3');
});

test('QUARTET chapter selection follows the browser history', async ({ page }) => {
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
