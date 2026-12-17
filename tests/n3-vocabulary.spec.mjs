import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('aponarNihonCookieConsent', 'essential');
    localStorage.setItem('tryN3Theme', 'light');
    localStorage.setItem('aponarNihonTheme', 'dark');
  });
});

test('N3 vocabulary follows the book outline and preserves the study bank', async ({ page }) => {
  await page.goto('/n3-vocabulary-content.html');
  const outline = await page.locator('.week').evaluateAll(weeks => weeks.map(week => ({
    days: [...week.querySelectorAll('.lesson-card')].map(card => {
      const option = document.querySelector('#lessonSelect option[value="' + card.id + '"]');
      return [card.querySelector('.lesson-num').textContent, option.textContent]
        .map(text => text.split(' · ').slice(0, 2).join(' · '));
    }),
    questions: week.querySelectorAll('.exam-card .question').length
  })));
  expect(outline).toHaveLength(6);
  outline.forEach(({days, questions}, index) => {
    expect(questions).toBe(25);
    expect(days).toEqual(Array.from({length: 6}, (_, day) => {
      const label = `Part ${index + 1} · Day ${day + 1}`;
      return [label, label];
    }));
  });
  await expect(page.locator('[data-vocab-row]')).toHaveCount(1336);
  await expect(page.locator('#lesson-36')).toHaveCSS('content-visibility', 'auto');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#lesson-36')).toHaveCSS('content-visibility', 'visible');
});

for (const [url, language, direction] of [
  ['/n3-vocabulary-content.html', 'bn', 'ltr'],
  ['/en/n3-vocabulary-content/', 'en', 'ltr'],
  ['/ur/n3/vocabulary/', 'ur', 'rtl']
]) {
  test(`${language} vocabulary picker fits and restores the Part after Back`, async ({ page }) => {
    await page.goto(url);
    const picker = page.locator('#lessonSelect');
    if (url.endsWith('/vocabulary/')) {
      await expect(page.locator('.n3-example-toggle')).toHaveCount(1336);
    }
    await expect(picker).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.locator('html')).toHaveAttribute('dir', direction);
    await expect(page.locator('html')).toHaveAttribute('data-an-theme', 'dark');
    expect(await page.locator('.part-nav').evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(844);

    const part = page.locator('.part-btn[data-week="2"]');
    await part.click();
    await expect(page.locator('[data-item]:not([hidden])')).toHaveCount(7);
    // A real selection also runs the browser's native focus restoration.
    if (await page.evaluate(() => CSS.supports('appearance', 'base-select'))) {
      await picker.click();
      const option = picker.locator('option[value="lesson-11"]');
      await option.evaluate(el => el.scrollIntoView({block: 'center'}));
      if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await option.tap();
      else await option.click();
    } else {
      await picker.selectOption('lesson-11');
    }
    await expect(page.locator('#lesson-11 h3')).toBeFocused();
    await expect(page.locator('#lesson-11 .lesson-num')).toContainText('Part 2 · Day 5');
    await expect(page.locator('#lesson-11 h3')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.locator('#lesson-11 .done-label').click();
    expect(await page.evaluate(() => JSON.parse(localStorage.aponarNihonN3GoiProgressV1)['lesson-11'])).toBe(true);

    if (direction === 'rtl') {
      await expect(page.locator('#progressText bdi[dir="ltr"]')).toHaveText('1 / 42');
    }
    await page.goBack();
    await expect(picker).toBeFocused();
    await expect(picker).toBeInViewport();
    await expect(part).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-item]:not([hidden])')).toHaveCount(7);
    await page.goForward();
    await expect(page.locator('#lesson-11 h3')).toBeInViewport();
    await expect(page.locator('#lesson-11 .done-check')).toBeChecked();
  });
}
