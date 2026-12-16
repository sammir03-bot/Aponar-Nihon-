import {test,expect} from '@playwright/test';

test('Bangla home keeps the course links and scanner in their own groups after tracker initialization',async({page})=>{
 await page.goto('/');
 const grid=page.locator('.app-tools-grid');
 await expect(grid.locator('a[href="/quiz.html"] b')).toHaveText('কুইজ');
 const courses=grid.locator('[aria-labelledby="heading-course"] .app-tool');
 await expect(courses.first()).toHaveAttribute('href','/n5.html');
 await expect(courses.first()).toHaveAccessibleName('JLPT N5');
 await expect(courses.first()).toBeVisible();
 const life=grid.locator('[aria-labelledby="heading-life"]');
 const scanner=life.locator('a[href="/halal-scanner.html"]');
 await expect(scanner).toBeVisible();
 await expect(scanner).toHaveClass(/app-tool-halal/);
 await expect(scanner).toHaveAccessibleName('হালাল স্ক্যান');
 await expect(scanner.locator('.home-key svg')).toBeVisible();
 await expect(life.locator('.app-tool')).toHaveCount(4);
 await expect(life.locator('.app-tool').nth(2)).toHaveAttribute('href','/halal-scanner.html');
 await expect(grid.locator('a[href="/halal-scanner.html"]')).toHaveCount(1);
 await expect(page.locator('.levels [data-level="5"]')).toHaveText('N5 প্রাথমিক');
});

test('N4 vocabulary keeps the reviewed meaning and persists progress',async({page})=>{
 await page.goto('/jlpt-quiz.html?level=n4&category=vocabulary&part=1');
 const question=page.locator('.card[data-i="0"]');
 await question.getByRole('button',{name:/きせつ/}).click();
 await expect(question.locator('.explain')).toContainText('ঋতু');
 await expect(page.locator('#scoreText')).toContainText('1 / 8');
 await page.reload();
 await expect(page.locator('#scoreText')).toContainText('1 / 8');
 await expect(page.locator('.card[data-i="0"] .correct')).toContainText('きせつ');
});

test('fractional quiz part cannot crash the reading page',async({page})=>{
 await page.goto('/jlpt-quiz.html?level=n3&category=reading&part=1.5');
 await expect(page.locator('#quizHost .passage').first()).toBeVisible();
 await expect(page.locator('#quizHost .card')).toHaveCount(8);
});

test('CV wizard labels stay visible at the current screen width',async({page})=>{
 await page.goto('/cv-builder.html');
 for (const button of await page.locator('.wizard .wiz').all()) {
  await expect(button.locator('span')).toBeVisible();
  await expect(button).toHaveAccessibleName(/.+/);
 }
 await page.locator('.wizard [data-step="1"]').click();
 await expect(page.locator('[data-form="1"]')).toBeVisible();
});

test('news uses the article image with a clear archival credit',async({page})=>{
 await page.goto('/daily-news-reader.html?id=2026-09-08-kura-sushi-chiikawa-campaign');
 const image=page.locator('.news-reader-figure img');
 await expect(image).toBeVisible();
 await expect.poll(()=>image.evaluate(node=>node.complete && node.naturalWidth>0)).toBe(true);
 await expect(page.locator('.news-reader-figure figcaption')).toContainText('২০১৬');
 await expect(page.locator('.news-reader-figure figcaption')).toContainText('CC0');
});
