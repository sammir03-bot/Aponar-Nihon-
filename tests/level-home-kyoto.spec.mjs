import {test, expect} from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem('aponarNihonLanguage', 'bn');
    localStorage.setItem('aponarNihonCookieConsent', 'essential');
    localStorage.setItem('an-landscape-tone', 'day');
  });
});

for (const level of ['n5', 'n4']) {
  test(`${level} home uses the N3 Kyoto UI`, async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto(`/${level}.html`, {waitUntil: 'domcontentloaded'});
    await expect(page.locator(`body[data-hub="${level}"]`)).toHaveCount(1);
    await expect(page.locator('link[href*="n3-home-kyoto.css"]')).toHaveCount(1);
    await expect(page.locator('#grid article')).toHaveCount(9);
    await expect(page.locator('h1')).toContainText(level.toUpperCase());
    await expect(page.locator('.dock > *')).toHaveCount(4);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    // Day/night toggle persists.
    await page.locator('.switch button').nth(1).click();
    await expect(page.locator('body')).toHaveAttribute('data-tone', 'night');
    // Weekly plan checklist renders 6 tasks.
    await expect(page.locator('#planner .tasks label')).toHaveCount(6);
  });
}

test('n3 quick practice reading link is not the 404 route', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/n3.html', {waitUntil: 'domcontentloaded'});
  const hrefs = await page.locator('#links a').evaluateAll(links => links.map(a => a.getAttribute('href')));
  expect(hrefs.some(h => h && h.includes('jlpt-reading'))).toBe(false);
  expect(hrefs.some(h => h && h.includes('n3-reading'))).toBe(true);
});
