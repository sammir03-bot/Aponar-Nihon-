import {test, expect} from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem('aponarNihonLanguage', 'bn');
    localStorage.setItem('aponarNihonCookieConsent', 'essential');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#challenge .answers')).toBeVisible();
});

test('Home has five direct destinations and keeps CV and jobs in the directory', async ({page}) => {
  const dock = page.locator('.app-dock > a');
  await expect(dock).toHaveCount(5);
  expect(await dock.evaluateAll(links => links.map(link => link.getAttribute('href'))))
    .toEqual(['/', '/quiz.html', '/tutor-section.html', '/mock-test.html', '/profile.html']);
  await expect(page.locator('.app-tools-grid [href="/cv-builder.html"]')).toBeVisible();
  await expect(page.locator('.app-tools-grid [href="/jobs-in-japan.html"]')).toBeVisible();
  await expect(page.locator('.home-group')).toHaveCount(5);
  await expect(page.locator('[data-language-option]')).toHaveCount(14);
  await expect(page.locator('[data-key="revision"]')).toHaveAttribute('href','/jlpt-revision#revision');
  await expect(page.locator('[data-key="flash"]')).toHaveAttribute('href','/jlpt-revision#flash');
});

test('Level switching updates lessons without losing the grid or the active quiz', async ({page}) => {
  await page.locator('[data-level="3"]').click();
  await page.locator('#challenge [data-answer="0"]').click();
  await expect(page.locator('#challenge .ok')).toBeVisible();
  await page.locator('[data-level="2"]').click();
  await expect(page.locator('[data-key="kanji"]')).toHaveAttribute('href','/n2-quartet-study-guide.html#guide-1-part-3');
  await expect(page.locator('#challenge [data-answer="0"]')).toBeEnabled();
  await page.locator('[data-level="5"]').click();
  await expect(page.locator('[data-key="read"]')).toHaveAttribute('href','/N5-Reading-part1.html');
  await page.locator('[data-level="3"]').click();
  await expect(page.locator('#challenge .ok')).toBeVisible();
  await expect(page.locator('#start')).toHaveAttribute('href','/n3-quartet-study-guide.html#guide-2-part-6');
});