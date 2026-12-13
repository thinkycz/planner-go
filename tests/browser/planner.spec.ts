import { registerAndVerify } from './verify';
import process from 'node:process';
import { test, expect } from '@playwright/test';
test.use({
    baseURL: process.env.PLANNER_URL ?? 'http://localhost:8000',
    locale: 'en-US',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
});
test('draw a room, restore it, and explore all views', async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const click = async (name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
    await expect(page.locator('.drawing canvas').first()).toBeVisible({ timeout: 7000 });
    await page.screenshot({ path: info.outputPath('apartment.png') });
    await click('3D');
    await expect(page.locator('.drawing > canvas')).toBeVisible();
    await page.waitForTimeout(800);
    await page.screenshot({ path: info.outputPath('model.png') });
    for (const name of ['Interior', 'Exterior', 'Walk', 'Plan']) await click(name);
    await click('New');
    await click('Start from scratch');
    await click('Wall');
    for (const [x, y] of [
        [380, 280],
        [820, 280],
        [820, 520],
        [380, 520],
        [380, 280],
    ])
        await page.mouse.click(x, y);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('status')).toContainText('On device');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.title')).toHaveValue('Untitled');
    await expect(page.locator('.drawing canvas').first()).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: info.outputPath('room.png') });
    await page.mouse.click(540, 370);
    await expect(page.locator('aside')).toContainText('m²');
    await click('CS');
    await expect(page.locator('nav')).toContainText('Chůze');
    expect(errors).toEqual([]);
});
test('registration transfers guest edits and shares a revocable read-only plan', async ({ page, browser }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.locator('.title').fill('Studio');
    await expect(page.getByRole('status')).toContainText('On device');
    await page.getByText('Sign in', { exact: true }).click();
    await page.getByText('Register and transfer local projects').click();
    await page.locator('#email').fill('test-' + Date.now() + '@example.com');
    await page.locator('#password').fill('localtest1234');
    await page.locator('#password_confirmation').fill('localtest1234');
    await page.locator('select[name=locale]').selectOption('en');
    await registerAndVerify(page);
    await page.getByTitle('Favorite', { exact: true }).click();
    await page.getByRole('button', { name: 'Favorites', exact: true }).click();
    await expect(page.locator('.cards article')).toHaveCount(1);
    await page.locator('.cards .cover').filter({ hasText: 'Studio' }).click({ timeout: 8000 });
    await expect(page.locator('.title')).toHaveValue('Studio', { timeout: 8000 });
    await page.getByText('Share', { exact: true }).click();
    await page.getByText('Create link').click();
    const url = await page.locator('.sheet input').inputValue({ timeout: 4000 });
    const guest = await browser.newPage();
    await guest.goto(url, { waitUntil: 'domcontentloaded' });
    await expect(guest.locator('.title')).toHaveValue('Studio');
    await expect(guest.locator('.tools')).toHaveCount(0);
    await page.getByText('Revoke link').click();
    await expect(page.getByText('Create link')).toBeVisible();
    expect((await guest.reload({ waitUntil: 'domcontentloaded' }))?.status()).toBe(404);
    await guest.close();
});
test('trace and calibrate a drawing locally', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (req) => {
        if (req.method() !== 'GET') requests.push(req.url());
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('status')).toContainText('On device');
    await page.getByText('New', { exact: true }).click();
    await page.getByText('Trace a plan').click();
    const file = process.env.PLANNER_PDF ?? {
        name: 'plan.png',
        mimeType: 'image/png',
        buffer: await page.screenshot(),
    };
    await page.locator('input[type=file]').setInputFiles(file);
    await expect(page.locator('.import img')).toBeVisible();
    await page.getByText('Start tracing').click();
    await page.getByText('Estimated scale', { exact: false }).click();
    page.once('dialog', (dialog) => void dialog.accept('5'));
    await page.mouse.click(310, 320);
    await page.mouse.click(580, 320);
    await expect(page.locator('.hint')).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText('On device');
    expect(requests).toEqual([]);
});
for (const mobile of [false, true])
    test('walkthrough rendering ' + (mobile ? 'phone' : 'desktop'), async ({ browser, baseURL }, info) => {
        const page = await browser.newPage({
            baseURL,
            locale: 'en-US',
            hasTouch: mobile,
            isMobile: mobile,
            viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
        });
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await page.getByText('Walk', { exact: true }).click();
        await expect(page.locator('.drawing > canvas')).toBeVisible();
        await page.waitForTimeout(1500);
        await page.keyboard.down('w');
        const rate = await page.evaluate(async () => {
            const start = performance.now();
            let count = 0;
            do {
                await new Promise(requestAnimationFrame);
                count++;
            } while (performance.now() - start < 1800);
            return (count * 1000) / (performance.now() - start);
        });
        await page.keyboard.up('w');
        console.log(mobile ? 'phone' : 'desktop', rate.toFixed(1), 'animation frames/s');
        await page.screenshot({ path: info.outputPath('walk.png') });
        await expect(page.locator('.joystick')).toBeVisible();
        await page.close();
    });
test('place, resize, duplicate and delete shop fixtures', async ({ page }, info) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const click = async (name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
    await click('New');
    await click('Example grocery store');
    await expect(page.locator('.title')).toHaveValue('Corner market');
    await click('Objects');
    await page.locator('.catalog button').filter({ hasText: 'Checkout' }).click();
    await page.mouse.click(545, 420);
    const field = page.locator('aside label').filter({ hasText: 'Width' }).locator('input');
    await field.fill('1.45');
    await field.press('Enter');
    await expect(field).toHaveValue('1.45 m');
    await click('Duplicate');
    await click('Delete');
    await click('Undo');
    await click('3D');
    await expect(page.locator('.drawing > canvas')).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: info.outputPath('market.png') });
});
test('exact interior rectangle and editable materials', async ({ page }, info) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const click = async (name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
    await click('New');
    await click('Start from scratch');
    await click('Rectangle');
    await page.getByLabel('Length', { exact: true }).fill('4000 mm');
    await page.getByLabel('Depth', { exact: true }).fill('5,0 m');
    await click('Draw');
    await page.locator('.drawing').click({ position: { x: 490, y: 250 } });
    await expect(page.locator('aside')).toContainText('20.00 m²');
    await click('Materials');
    await click('Walnut');
    await expect(page.locator('.catalog button.active')).toContainText('Walnut');
    await page.screenshot({ path: info.outputPath('materials.png') });
});
test('new café and detailed assets in each view', async ({ page }, info) => {
    test.setTimeout(90000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('response', (r) => {
        if (r.status() >= 400 && r.url().includes('/catalog/')) errors.push(r.url());
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const click = async (name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
    await click('New');
    await click('Modern café');
    await click('Objects');
    await expect(page.locator('.catalog button')).toHaveCount(72);
    await page
        .locator('.catalog img')
        .first()
        .evaluate(async (img: HTMLImageElement) => img.decode());
    await expect(page.getByRole('status')).toContainText('On device');
    await page.screenshot({ path: info.outputPath('library.png') });
    for (const name of ['Plan', '3D', 'Interior', 'Exterior', 'Walk']) {
        await click(name);
        if (name === '3D') {
            const panel = page.getByTitle('Graphics and movement');
            await panel.click();
            await page.getByText('Quality').locator('select').selectOption('Medium');
            await panel.click();
        }
        await expect(page.locator('.drawing canvas').first()).toBeVisible();
        await page.waitForTimeout(800);
        if (process.env.PLANNER_VISUALS)
            await expect(page).toHaveScreenshot('cafe-' + name + '.png', { maxDiffPixelRatio: 0.025, timeout: 12000 });
        await page.screenshot({ path: info.outputPath(name + '.png') });
    }
    await page.getByTitle('Graphics and movement').click();
    await page.getByText('Quality').locator('select').selectOption('High');
    await page.waitForTimeout(500);
    await page.getByText('Save viewpoint').click();
    await expect(page.locator('.prefs')).toContainText('View 1');
    expect(errors).toEqual([]);
});
test('Czech phone layout and dark theme', async ({ browser, baseURL }, info) => {
    const page = await browser.newPage({
        baseURL,
        colorScheme: 'dark',
        locale: 'cs-CZ',
        isMobile: true,
        hasTouch: true,
        viewport: { width: 390, height: 844 },
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[role=status]')).toContainText('V zařízení');
    await page.locator('.rail').getByText('Vybavení', { exact: true }).tap();
    await page
        .locator('.catalog img')
        .first()
        .evaluate(async (img: HTMLImageElement) => img.decode());
    await page.screenshot({ path: info.outputPath('cz.png') });
    await page.locator('.catalog button').first().tap();
    await page.locator('.drawing').tap({ position: { x: 140, y: 245 } });
    await expect(page.locator('aside')).toContainText('Pohovka');
    await page.close();
});
