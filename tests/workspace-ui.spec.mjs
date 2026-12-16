import {test,expect} from '@playwright/test';

// Synthetic account data exercises UI without touching a real account/database.
async function mockAccount(page,role='student'){
 await page.addInitScript(()=>localStorage.setItem('aponarNihonCookieConsent','essential'));
 await page.route(/^https:\/\//,route=>route.abort());
 await page.route('**/account.js*',route=>route.fulfill({contentType:'application/javascript',body:`
 const demo={id:'00000000-0000-0000-0000-000000000001',full_name:'Demo Student',email:'demo@example.test',role:'${role}',jlpt_target:'N4',city:'Tokyo',school:'Demo School'};
 const query={
   select(){return this},eq(){return this},neq(){return this},in(){return this},order(){return this},limit(){return this},
   gt(){this.nextPage=true;return this},
   then(resolve){return Promise.resolve({data:this.table==='profiles'&&!this.nextPage?[{...demo,role:'student'}]:[],error:null}).then(resolve)}
 };
 window.AN={session:async()=>({user:{id:demo.id,email:demo.email,user_metadata:{},app_metadata:{provider:'email'}}}),profile:async()=>demo,ensureProfile:async()=>demo,log:async()=>{},logout:async()=>{},sb:{from(table){return {...query,table}}}};
 `}));
}
async function noOverflow(page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);}

test('CV review returns to a missing field and filled details survive reload',async({page})=>{
 await page.goto('/cv-builder.html');
 await expect(page.locator('#cvStepHelp')).toContainText('কাজের ধরন');
 await page.locator('[data-step="4"]').click();
 await page.locator('#cvReview button').filter({hasText:'পুরো নাম'}).click();
 await expect(page.locator('#name')).toBeFocused();
 await page.locator('#name').fill('テスト');
 await page.locator('[data-step="4"]').click();
 await expect(page.locator('#cvReview button').filter({hasText:'পুরো নাম'})).toHaveClass('done');
 await page.reload();
 await page.locator('[data-step="1"]').click();
 await expect(page.locator('#name')).toHaveValue('テスト');
 const paper=page.locator('.page:visible').first();
 const paperBox=await paper.boundingBox();
 const previewBox=await page.locator('#paperArea').boundingBox();
 expect(paperBox.width).toBeLessThanOrEqual(previewBox.width);
 await noOverflow(page);
});

test('student learning and settings tabs preserve the real form and activity IDs',async({page})=>{
 await mockAccount(page);
 await page.goto('/profile.html');
 await expect(page.locator('#loadingLayer')).toBeHidden();
 await expect(page.locator('#studentLearning')).toBeVisible();
 await expect(page.locator('#studentSettings')).toBeHidden();
 await expect(page.locator('#studentLearning #events')).toHaveText('0');
 await page.locator('#studentTab1').click();
 await expect(page.locator('#name')).toHaveValue('Demo Student');
 await expect(page.locator('.admin-shortcut')).toBeHidden();
 await page.locator('[data-check=goal]').click();
 await expect(page.locator('#goal')).toBeFocused();
 await page.locator('#goal').fill('Read every day');
 await expect(page.locator('[data-check=goal]')).toHaveClass(/done/);
 await page.locator('#studentTab1').press('ArrowLeft');
 await expect(page.locator('#studentLearning')).toBeVisible();
 await noOverflow(page);
});

test('admin filters reset and student drawer supports escape with restored focus',async({page})=>{
 await mockAccount(page,'admin');
 await page.goto('/admin.html');
 await expect(page.locator('#adminName')).toHaveText('Demo Student');
 await expect(page.locator('.admin-profile')).toHaveAttribute('href','/profile.html#studentSettings');
 await expect(page.locator('#totalStudents')).toHaveText('1');
 await expect(page.locator('#chart li')).toHaveCount(7);
 await noOverflow(page);
 await page.locator('nav a[href="#students"]').click();
 const students=page.locator('#students .student-link:visible');
 await expect(students).toHaveCount(1);
 await page.locator('#levelFilter').selectOption('N3');
 await expect(students).toHaveCount(0);
 await page.locator('#search').fill('no matching student');
 await expect(page.locator('#export')).toBeDisabled();
 await page.locator('#resetStudentFilters').click();
 await expect(page.locator('#search')).toHaveValue('');
 await expect(page.locator('#levelFilter')).toHaveValue('');
 await expect(students).toHaveCount(1);
 await expect(page.locator('#export')).toBeEnabled();
 await students.click();
 await expect(page.locator('#drawer')).toBeVisible();
 await expect(page.locator('#drawerClose')).toBeFocused();
 await page.locator('#drawerClose').press('Escape');
 await expect(page.locator('#drawer')).toBeHidden();
 await expect(students).toBeFocused();
 await noOverflow(page);
});

test('jobs category filters only the employer directory and restores all groups',async({page})=>{
 await page.goto('/jobs-in-japan.html');
 await expect(page.locator('#employerFilters')).toBeVisible();
 await page.locator('#employerFilters [data-category="1"]').click();
 await expect(page.locator('.an-brand-groups>div').nth(0)).toBeHidden();
 await expect(page.locator('.an-brand-groups>div').nth(1)).toBeVisible();
 await page.locator('#employerFilters [data-category="all"]').click();
 await expect(page.locator('.an-brand-groups>div').nth(0)).toBeVisible();
 await expect(page.locator('#find')).toBeVisible();
 await noOverflow(page);
});

// The production worker caches account.js across these three navigations.
// Keep the simulated session in control of each request in the round trip.
test.describe('Administrator profile navigation',()=>{
test.use({serviceWorkers:'block'});
test('profile shows the dashboard shortcut only to administrators',async({page})=>{
 await mockAccount(page,'admin');
 await page.goto('/profile.html');
 await expect(page.locator('.admin-shortcut')).toBeVisible();
 await page.locator('.admin-shortcut').click();
 await expect(page.locator('#dashboard')).toBeVisible();
 await page.locator('.admin-profile').click();
 await expect(page.locator('#profileForm')).toBeVisible();
 await noOverflow(page);
});

test('non-admin direct visit returns to the student profile',async({page})=>{
 await mockAccount(page);
 await page.goto('/admin.html');
 await expect(page).toHaveURL(/\/profile.html$/);
 await expect(page.locator('.admin-shortcut')).toBeHidden();
 await expect(page.locator('#studentLearning')).toBeVisible();
});
});
