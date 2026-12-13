import { test, expect, type Page } from '@playwright/test';
import { registerAndVerify } from './verify';
test.use({
    baseURL: process.env.PLANNER_URL ?? 'http://localhost:8000',
    locale: 'en-US',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
});
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
test('manual templates, local sets and project data work without paid endpoints', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (req) => {
        if (/\/(generations|credits|purchases|api\/stripe)\b/.test(req.url())) requests.push(req.url());
    });
    await page.goto('/');
    await click(page, 'Dismiss guide');
    await click(page, 'New');
    await expect(page.locator('.sheet')).not.toContainText('AI');
    await click(page, 'Garden house');
    await expect(page.locator('.title')).toHaveValue('Garden house');
    await click(page, 'Objects');
    await click(page, 'Furniture sets');
    await click(page, 'Dining for four');
    await page.locator('.drawing').click({ position: { x: 310, y: 290 } });
    await click(page, 'Furniture sets');
    page.once('dialog', (d) => d.accept('Saved group'));
    await click(page, 'Save selection (5)');
    await expect(page.locator('.sheet')).toContainText('Saved group');
    await page.reload();
    await click(page, 'Objects');
    await click(page, 'Furniture sets');
    await click(page, 'Saved group');
    await page.locator('.drawing').click({ position: { x: 380, y: 440 } });
    await click(page, 'Export');
    const downloaded = page.waitForEvent('download');
    await click(page, 'Download project data');
    const file = await downloaded;
    expect(file.suggestedFilename()).toBe('Garden house.json');
    expect(requests).toEqual([]);
});
test('verified owner publishes a named walkthrough and phone visitor can pause and navigate', async ({
    page,
    browser,
}) => {
    await page.goto('/');
    await click(page, 'Walk');
    await page.getByTitle('Graphics and movement').click();
    await click(page, 'Save viewpoint');
    page.once('dialog', (d) => d.accept('Entrance'));
    await click(page, 'Rename');
    await click(page, 'Save viewpoint');
    await page.getByLabel('Start in').selectOption('Walk');
    await page.getByTitle('Graphics and movement').click();
    await expect(page.getByRole('status')).toContainText('On device');
    await click(page, 'Sign in');
    await page.getByText('Register and transfer local projects').click();
    await page.locator('#email').fill('tour-' + crypto.randomUUID() + '@example.com');
    await page.locator('#password').fill('localtest1234');
    await page.locator('#password_confirmation').fill('localtest1234');
    await page.locator('select[name=locale]').selectOption('en');
    await registerAndVerify(page);
    await page.locator('.cards .cover').first().click();
    await click(page, 'Share');
    await click(page, 'Create link');
    const url = await page.locator('.sheet input').inputValue();
    const phone = await browser.newPage({ viewport: { width: 390, height: 810 }, hasTouch: true, locale: 'en-US' });
    await phone.goto(url);
    await expect(phone.locator('.playback')).toContainText('Entrance');
    await expect(phone.locator('.joystick')).toBeVisible();
    await click(phone, 'Play');
    await click(phone, 'Pause');
    await phone.getByTitle('Next view').click();
    await expect(phone.locator('.playback')).toContainText('View 2');
    await phone.getByTitle('Restart').click();
    await expect(phone.locator('.playback')).toContainText('Entrance');
    await expect(phone.locator('.exportBtn')).toHaveCount(0);
    await phone.close();
});

test('private cloud sets survive a fresh tab and account deletion ends access', async ({ page, context }) => {
    await page.goto('/');
    await expect(page.getByRole('status')).toContainText('On device');
    await click(page, 'Sign in');
    await page.getByText('Register and transfer local projects').click();
    await page.locator('#email').fill('sets-' + crypto.randomUUID() + '@example.com');
    await page.locator('#password').fill('localtest1234');
    await page.locator('#password_confirmation').fill('localtest1234');
    await page.locator('select[name=locale]').selectOption('en');
    await registerAndVerify(page);
    await page.locator('.cards .cover').first().click();
    await click(page, 'Objects');
    await click(page, 'Furniture sets');
    await click(page, 'Work desk');
    await page.locator('.drawing').click({ position: { x: 350, y: 330 } });
    await click(page, 'Furniture sets');
    page.once('dialog', (d) => d.accept('Saved in cloud'));
    await click(page, 'Save selection (3)');
    await expect(page.locator('.sheet')).toContainText('Saved in cloud');
    await expect(page.getByRole('status')).toHaveText('Saved');
    const second = await context.newPage();
    await second.goto('/dashboard');
    await expect(second.locator('.usage')).toContainText('1/100 sets');
    await click(second, 'New project');
    await click(second, 'Design studio');
    await click(second, 'Objects');
    await click(second, 'Furniture sets');
    await click(second, 'Saved in cloud');
    await expect(second.getByRole('status')).toHaveText('Saved');
    await second.goto('/settings');
    await second.locator('form[action="/account"] input[type=password]').fill('localtest1234');
    second.once('dialog', (d) => d.accept());
    await click(second, 'Delete account');
    await expect(second).toHaveURL(/\/login/);
    await second.close();
});
test('public help and privacy pages switch languages', async ({ page }) => {
    await page.goto('/help');
    await expect(page.locator('main')).toContainText('Planner guide');
    await click(page, 'CS');
    await expect(page.locator('main')).toContainText('Průvodce plánovačem');
    await page.goto('/privacy');
    await expect(page.locator('main')).toContainText('Soukromí');
    await page.goto('/terms');
    await expect(page.locator('main')).toContainText('Podmínky použití');
});
