import {test, expect} from '@playwright/test';

const hubs = ['/n5.html', '/n4.html', '/jft.html', '/driving.html', '/quiz.html', '/daily-news.html', '/muslim-japan.html', '/student-tools.html'];

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem('aponarNihonLanguage', 'bn');
    localStorage.setItem('aponarNihonCookieConsent', 'essential');
  });
});

for (const hub of hubs) {
  test(`section home UI family applies on ${hub}`, async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto(hub, {waitUntil: 'domcontentloaded'});
    await expect(page.locator('body.section-home-ui')).toHaveCount(1);
    await expect(page.locator('link[href*="section-home-ui.css"]')).toHaveCount(1);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundImage);
    expect(bg).toContain('gradient');
  });
}
