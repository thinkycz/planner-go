import { registerAndVerify } from './verify';
import { test, expect, type Page } from '@playwright/test';
test.use({ baseURL: process.env.PLANNER_URL ?? 'http://localhost:8000', locale: 'en-US' });
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
test('rotate and crop locally, review a private import after reload, reject without opening a project', async ({
    page,
}, info) => {
    test.skip(!process.env.PLANNER_AI_TESTS, 'Requires dormant feature flags and fake provider responses');
    await page.goto('/');
    await click(page, 'Sign in');
    await page.getByText('Register and transfer local projects').click();
    await page.locator('#email').fill('import-' + crypto.randomUUID() + '@example.com');
    await page.locator('#password').fill('localtest1234');
    await page.locator('#password_confirmation').fill('localtest1234');
    await page.locator('select[name=locale]').selectOption('en');
    await registerAndVerify(page);
    await expect(page.locator('.gallery')).toBeVisible();
    const bytes = await page.screenshot();
    let status = 'pending',
        sent = 0;
    const job = {
        id: 'synthetic',
        created: new Date().toISOString(),
        purpose: 'House',
        expires: new Date(Date.now() + 86400000).toISOString(),
        stage: 'recognition',
        rooms: 2,
        area: 65,
        issues: 1,
    };
    await page.route('**/credits', (r) => r.fulfill({ json: { balance: 1, ai: true, history: [] } }));
    await page.route('**/generations', async (r) => {
        if (r.request().method() === 'POST') {
            sent++;
            const body = r.request().postDataJSON();
            expect(body.consent).toBe(true);
            job.id = body.id;
            await r.fulfill({ json: true });
        } else await r.fulfill({ json: sent ? [{ ...job, status }] : [] });
    });
    await page.route('**/preview/*', (r) => r.fulfill({ body: bytes, contentType: 'image/png' }));
    await page.route('**/reject', (r) => {
        status = 'rejected';
        return r.fulfill({ json: true });
    });
    await page.reload();
    await click(page, 'New project');
    await click(page, 'Generate with AI');
    await page
        .locator('.import input[type=file]')
        .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: bytes });
    await click(page, '↻ 90°');
    await page.getByLabel('Use', { exact: true }).selectOption('House');
    await page
        .getByText(/Send this crop/)
        .locator('input')
        .check();
    const box = await page.locator('.cropBox').boundingBox();
    await page.mouse.move(box!.x + 5, box!.y + 5);
    await page.mouse.down();
    await page.mouse.move(box!.x + 30, box!.y + 35);
    await page.mouse.up();
    await expect(page.getByText(/Send this crop/).locator('input')).not.toBeChecked();
    expect(sent).toBe(0);
    await page
        .getByText(/Send this crop/)
        .locator('input')
        .check();
    await page.screenshot({ path: info.outputPath('crop.png') });
    await click(page, 'Reserve 1 credit and generate');
    await expect(page.locator('.sheet')).toContainText('Recognizing architecture');
    status = 'ready';
    await page.reload();
    await click(page, 'AI imports');
    await page.locator('.importRow').click();
    await expect(page.getByText('Accept and edit · 1 credit')).toBeEnabled();
    await click(page, 'Overlay');
    await page.screenshot({ path: info.outputPath('review.png') });
    await click(page, 'Reject and refund');
    await expect(page.locator('.sheet')).toHaveCount(0);
    expect(status).toBe('rejected');
    expect(sent).toBe(1);
});

test('Czech multipage PDF stays local and selected page can be traced', async ({ browser, baseURL }) => {
    const page = await browser.newPage({
        baseURL,
        locale: 'cs-CZ',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
    });
    const { PDFDocument } = await import('pdf-lib');
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 200]);
    pdf.addPage([200, 400]);
    const posts: string[] = [];
    page.on('request', (req) => {
        if (req.method() === 'POST') posts.push(req.url());
    });
    await page.goto('/');
    await page.getByText('Nový', { exact: true }).first().click({ timeout: 2500 });
    await click(page, 'Obkreslit plán');
    await page
        .locator('.import input[type=file]')
        .setInputFiles({ name: 'two.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
    await page.locator('.pageStrip button').nth(1).tap();
    await expect
        .poll(() => page.locator('.cropView canvas').evaluate((c: HTMLCanvasElement) => c.height / c.width))
        .toBe(2);
    await page.getByLabel(/Šířka výřezu/).fill('10');
    await click(page, 'Začít obkreslovat');
    await expect(page.locator('.drawing canvas').first()).toBeVisible();
    expect(posts).toHaveLength(0);
    await page.close();
});
test('accepting unlocks the editor and undo restores review checks', async ({ page }) => {
    test.skip(!process.env.PLANNER_AI_TESTS, 'Requires dormant feature flags and fake provider responses');
    await page.goto('/');
    await click(page, 'Sign in');
    await page.getByText('Register and transfer local projects').click();
    await page.locator('#email').fill('accept-' + crypto.randomUUID() + '@example.com');
    await page.locator('#password').fill('localtest1234');
    await page.locator('#password_confirmation').fill('localtest1234');
    await page.locator('select[name=locale]').selectOption('en');
    await registerAndVerify(page);
    await expect(page.locator('.gallery')).toBeVisible();
    const bytes = await page.screenshot();
    const job = {
        id: 'demo',
        status: 'ready',
        created: new Date().toISOString(),
        purpose: 'Apartment',
        expires: new Date(Date.now() + 86400000).toISOString(),
        rooms: 1,
        area: 25,
        issues: 1,
    };
    await page.route('**/generations', (r) => r.fulfill({ json: [job] }));
    await page.route('**/preview/*', (r) => r.fulfill({ body: bytes, contentType: 'image/png' }));
    let accepted = false;
    await page.route('**/accept', (r) => {
        accepted = true;
        return r.fulfill({ json: true });
    });
    const { blank } = await import('../../resources/js/planner/model');
    const { rectangle } = await import('../../resources/js/planner/precision');
    const p = blank('Apartment');
    rectangle(p, { x: 1, y: 1 }, 5, 5);
    p.ai = true;
    p.estimated = true;
    p.diagnostics = [{ kind: 'uncertain', id: p.walls[0].id, x: 3, y: 1 }];
    p.reference = { src: '', width: 10, height: 8, opacity: 0.5 };
    await page.route('**/projects/demo', (r) => {
        expect(accepted).toBe(true);
        if (r.request().method() === 'PUT') return r.fulfill({ json: { revision: 2 } });
        return r.fulfill({
            json: {
                project: { id: 'demo', document: JSON.stringify(p), revision: 1, token: '' },
                src: 'data:image/png;base64,' + bytes.toString('base64'),
            },
        });
    });
    await click(page, 'AI imports');
    await page.locator('.importRow').click();
    await click(page, 'Accept and edit · 1 credit');
    await click(page, 'Import review');
    await page.getByText(/Check against drawing/).click();
    await click(page, 'Import review');
    await click(page, 'Confirm');
    await expect(page.locator('.sheet')).toContainText('No outstanding checks');
    await page.getByTitle('Close').click();
    await page.getByTitle('Undo').click();
    await click(page, 'Import review');
    await expect(page.locator('.sheet')).toContainText('Check against drawing');
});
