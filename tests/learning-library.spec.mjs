import { expect, test } from '@playwright/test';

// N4/N5 hubs now use the N3 Kyoto home UI (user order 2026-12-16):
// illustrated course library, category filters, Bengali search, weekly
// plan checklist and detail modal opening the real course page.
for (const level of ['n4', 'n5']) {
  test(`${level} Kyoto library combines category filters, Bengali search and empty recovery`, async ({ page }) => {
    await page.goto(`/${level}.html`);
    const visible = page.locator('#grid article:visible');
    await expect(visible).toHaveCount(9);
    await page.locator('[data-cat="practice"]').click();
    await expect(visible).toHaveCount(3);
    await page.locator('[data-cat="all"]').click();
    await expect(visible).toHaveCount(9);
    await page.locator('#searchBtn').click();
    await page.locator('#q').fill('কানজি');
    await expect(visible).toHaveCount(1);
    await page.locator('#q').fill('অজানারিসোর্স');
    await expect(visible).toHaveCount(0);
    await expect(page.locator('#empty')).toBeVisible();
    await page.locator('#empty button').click();
    await expect(visible).toHaveCount(9);
    // Card opens detail modal linking to the real course page.
    await page.locator('#grid article').nth(1).locator('.course').click();
    await expect(page.locator('#pop a.primary')).toHaveAttribute('href', `/${level}-kanji.html`);
  });

  test(`${level} Kyoto weekly plan checklist persists`, async ({ page }) => {
    await page.goto(`/${level}.html`);
    await expect(page.locator('#planner .tasks label')).toHaveCount(6);
    await page.locator('#planner .tasks label').first().click();
    await expect(page.locator('#counter')).toContainText('১/৬');
    await page.reload();
    await expect(page.locator('#planner .tasks input').first()).toBeChecked();
    await expect(page.locator('#counter')).toContainText('১/৬');
  });

  test(`${level} Kyoto cards remain readable at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(`/${level}.html`);
    await expect(page.locator('#grid article')).toHaveCount(9);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
