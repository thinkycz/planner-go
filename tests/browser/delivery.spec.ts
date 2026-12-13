import { registerAndVerify } from './verify';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
test.use({
    baseURL: process.env.PLANNER_URL ?? 'http://localhost:8000',
    locale: 'en-US',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
});
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 6500 });
async function start(page: Page) {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('status')).toContainText('On device');
}
async function account(page: Page) {
    await start(page);
    await click(page, 'Sign in');
    await page.getByText('Register and transfer local projects').click();
    await page.locator('#email').fill('delivery-' + crypto.randomUUID() + '@example.com');
    await page.locator('#password').fill('localtest1234');
    await page.locator('#password_confirmation').fill('localtest1234');
    await page.locator('select[name=locale]').selectOption('en');
    await registerAndVerify(page);
    await page.locator('.cards .cover').first().click();
    await expect(page.getByRole('status')).toHaveText('Saved');
}
test('recover offline edits, compare two tabs, create and restore cloud versions', async ({ page, context }, info) => {
    await account(page);
    await page.locator('.saveStatus').click();
    await page.getByPlaceholder('Checkpoint name').fill('Starting point');
    await click(page, 'Save checkpoint');
    await expect(page.locator('.versions')).toContainText('Starting point');
    await page.getByTitle('Close').click();
    await context.setOffline(true);
    await page.locator('.title').fill('Offline plan');
    await expect(page.getByRole('status')).toContainText('Offline');
    await context.setOffline(false);
    await expect(page.getByRole('status')).toHaveText('Saved');
    const other = await context.newPage();
    await other.goto(page.url(), { waitUntil: 'domcontentloaded' });
    await expect(other.locator('.title')).toHaveValue('Offline plan');
    await other.locator('.title').fill('Other version');
    await expect(other.getByRole('status')).toHaveText('Saved');
    await page.locator('.title').fill('Local version');
    await expect(page.locator('.compare')).toContainText('Other version');
    await page.screenshot({ path: info.outputPath('conflict.png') });
    await click(page, 'Keep my version');
    await expect(page.getByRole('status')).toHaveText('Saved');
    await page.locator('.saveStatus').click();
    await page.locator('.versions button').filter({ hasText: 'Starting point' }).click();
    await expect(page.locator('.versionPreview img')).toBeVisible();
    await page.screenshot({ path: info.outputPath('history.png') });
    page.once('dialog', (d) => void d.accept());
    await click(page, 'Restore version');
    await expect(page.locator('.title')).toHaveValue('Garden apartment');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.title')).toHaveValue('Garden apartment');
    await other.close();
});
test('recover a closed tab with pending edits and open a guest checkpoint as a copy', async ({ page, context }) => {
    await start(page);
    await page.locator('.saveStatus').click();
    await page.getByPlaceholder('Checkpoint name').fill('Original');
    await click(page, 'Save checkpoint');
    await expect(page.locator('.versions')).toContainText('Original');
    await page.getByTitle('Close').click();
    await page.locator('.title').fill('Recovered draft');
    await page.waitForTimeout(80);
    await page.close();
    const recovered = await context.newPage();
    await start(recovered);
    await expect(recovered.locator('.title')).toHaveValue('Recovered draft');
    await recovered.locator('.saveStatus').click();
    await recovered.locator('.versions button').filter({ hasText: 'Original' }).click();
    await click(recovered, 'Open as new project');
    await expect(recovered.locator('.title')).toHaveValue('Garden apartment');
    await expect(recovered.getByRole('status')).toHaveText('On device');
    await recovered.getByTitle('Projects', { exact: true }).click();
    await expect(recovered.locator('.cards article')).toHaveCount(2);
});
test('scaled vector sheet measures exactly 80 by 100 mm and supports Czech', async ({ page }, info) => {
    await start(page);
    await click(page, 'New');
    await click(page, 'Start from scratch');
    await click(page, 'Rectangle');
    await page.getByLabel('Length', { exact: true }).fill('4');
    await page.getByLabel('Depth', { exact: true }).fill('5');
    await click(page, 'Draw');
    await page.locator('.title').fill('Půdorys · Žižkov');
    await click(page, 'Export');
    await page.getByRole('combobox', { name: 'Scale' }).selectOption('20');
    await expect(page.locator('.pagePreview')).toContainText('exceeds');
    await page.getByRole('combobox', { name: 'Scale' }).selectOption('50');
    await expect(page.locator('.pagePreview canvas')).toBeVisible();
    await page.screenshot({ path: info.outputPath('pdf.png') });
    const pending = page.waitForEvent('download');
    await click(page, 'Download PDF');
    const download = await pending;
    await download.saveAs(info.outputPath('plan.pdf'));
    const doc = await PDFDocument.load(await readFile(await download.path()));
    const first = doc.getPage(0);
    expect((first.getWidth() * 25.4) / 72).toBeCloseTo(210);
    const stream = (first.node.Contents() as PDFArray).lookup(0, PDFRawStream);
    const content = Buffer.from(decodePDFRawStream(stream).decode()).toString();
    const segments = [...content.matchAll(/([\d.]+) ([\d.]+) m\s+([\d.]+) ([\d.]+) l/g)].map(
        ([, x, y, a, b]) => (Math.hypot(+x - +a, +y - +b) * 25.4) / 72,
    );
    for (const length of [80, 100]) expect(segments.some((n) => Math.abs(n - length) < 0.1)).toBe(true);
    await page.getByTitle('Close').click();
    await click(page, 'CS');
    await click(page, 'Exportovat');
    await page.getByLabel('Papír').selectOption('A3');
    await page.getByLabel('Orientace').selectOption('landscape');
    await expect(page.locator('.pagePreview canvas')).toBeVisible();
    await page.screenshot({ path: info.outputPath('cz.png') });
});
test('clean PNG downloads in all four camera modes', async ({ page }, info) => {
    test.setTimeout(90000);
    await start(page);
    for (const name of ['3D', 'Interior', 'Exterior', 'Walk']) {
        await click(page, name);
        await expect(page.locator('.drawing > canvas')).toBeVisible();
        await page.waitForTimeout(850);
        await click(page, 'Export');
        if (name !== '3D') await click(page, '1280 px');
        const pending = page.waitForEvent('download');
        await click(page, 'Download PNG');
        const download = await pending;
        const image = await readFile(await download.path());
        expect(Math.max(image.readUInt32BE(16), image.readUInt32BE(20))).toBe(name === '3D' ? 2048 : 1280);
        expect(image.length).toBeGreaterThan(20000);
        await download.saveAs(info.outputPath(name + '.png'));
        await page.getByTitle('Close').click();
    }
});
test('lost save response retries the same request without duplicating history', async ({ page }) => {
    await account(page);
    const requests: string[] = [];
    await page.route('**/projects/*', async (route) => {
        if (route.request().method() !== 'PUT') return route.continue();
        requests.push((route.request().postDataJSON() as { requestId: string }).requestId);
        if (requests.length === 1) {
            await route.fetch();
            await route.abort('failed');
        } else await route.continue();
    });
    await page.locator('.title').fill('Retry once');
    await expect(page.getByRole('status')).toHaveText('Saved');
    expect(requests).toHaveLength(2);
    expect(requests[0]).toBe(requests[1]);
    await page.locator('.saveStatus').click();
    await expect(page.locator('.versions button')).toHaveCount(2);
});
test('local quota failure reports unsaved changes and retries', async ({ page }) => {
    await start(page);
    await page.evaluate(() => {
        const original = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put')!;
        IDBObjectStore.prototype.put = function (value, key) {
            if (typeof key === 'string' && key.startsWith('recovery:'))
                throw new DOMException('Quota', 'QuotaExceededError');
            return Reflect.apply(original.value, this, [value, key]) as IDBRequest<IDBValidKey>;
        };
        window.addEventListener('resetQuota', () => Object.defineProperty(IDBObjectStore.prototype, 'put', original));
    });
    await page.locator('.title').fill('Missing space');
    await expect(page.getByRole('status')).toHaveText('Recovery needed');
    await page.evaluate(() => window.dispatchEvent(new Event('resetQuota')));
    await page.locator('.saveStatus').click();
    await click(page, 'Retry');
    await expect(page.getByRole('status')).toHaveText('On device');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.title')).toHaveValue('Missing space');
});
test('guest conflict review repeats on stale overwrite, supports discard and copy', async ({ page, context }) => {
    await start(page);
    const second = await context.newPage();
    await start(second);
    const change = async (p: Page, value: string) => {
        await p.locator('.title').fill(value);
        await expect(p.getByRole('status')).toHaveText('On device');
    };
    await change(second, 'Other draft');
    await page.locator('.title').fill('Mine');
    await expect(page.locator('.compare')).toContainText('Other draft');
    await change(second, 'Newer draft');
    await click(page, 'Keep my version');
    await expect(page.locator('.compare')).toContainText('Newer draft');
    page.once('dialog', (d) => void d.accept());
    await click(page, 'Open saved version');
    await expect(page.locator('.title')).toHaveValue('Newer draft');
    await change(second, 'Even newer');
    await page.locator('.title').fill('Branch');
    await click(page, 'Save my changes as a copy');
    await expect(page.locator('.title')).toHaveValue('Branch copy');
    await page.getByTitle('Projects', { exact: true }).click();
    await expect(page.locator('.cards')).toContainText('Even newer');
    await expect(page.locator('.cards')).toContainText('Branch copy');
    await second.close();
});
test('traced plan requires calibration before scaled export and omits the private source', async ({ page }) => {
    await start(page);
    await click(page, 'New');
    await click(page, 'Trace a plan');
    await page
        .locator('input[type=file]')
        .setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: await page.screenshot() });
    await expect(page.locator('.import img')).toBeVisible();
    await click(page, 'Start tracing');
    await click(page, 'Rectangle');
    await page.getByLabel('Length', { exact: true }).fill('4');
    await page.getByLabel('Depth', { exact: true }).fill('5');
    await click(page, 'Draw');
    await click(page, 'Export');
    await expect(page.getByRole('combobox', { name: 'Scale' })).toBeDisabled();
    await expect(page.locator('.sheet')).toContainText('Estimated dimensions');
    const pending = page.waitForEvent('download');
    await click(page, 'Download PDF');
    const pdf = await PDFDocument.load(await readFile(await (await pending).path()));
    expect(
        pdf.context
            .enumerateIndirectObjects()
            .filter(([, v]) => v instanceof PDFRawStream && v.dict.toString().includes('/Image')),
    ).toHaveLength(0);
    await click(page, 'Calibrate');
    await expect(page.locator('.hint')).toContainText('Choose two points');
});
test('print preview and image comparisons for apartment, shop and café', async ({ page }) => {
    test.skip(!process.env.PLANNER_VISUALS, 'Opt-in Chromium snapshots');
    test.setTimeout(90000);
    await page.clock.setFixedTime(new Date('2026-12-13T12:00:00Z'));
    await start(page);
    for (const [name, template] of [
        ['apartment', ''],
        ['market', 'Example grocery store'],
        ['cafe', 'Modern café'],
    ]) {
        if (template) {
            await click(page, 'New');
            await click(page, template);
        }
        await click(page, 'Export');
        await expect(page.locator('.pagePreview canvas')).toBeVisible();
        await expect(page.locator('.pagePreview canvas')).toHaveScreenshot(name + '-print.png', {
            maxDiffPixelRatio: 0.005,
        });
        await page.getByTitle('Close').click();
        await click(page, '3D');
        await page.getByTitle('Graphics and movement').click();
        await page.getByText('Quality').locator('select').selectOption('Medium');
        await page.getByTitle('Graphics and movement').click();
        await click(page, 'Export');
        await click(page, '1280 px');
        const pending = page.waitForEvent('download');
        await click(page, 'Download PNG');
        const image = await readFile(await (await pending).path());
        expect(image).toMatchSnapshot(name + '-image.png', { maxDiffPixelRatio: 0.015 });
        await page.getByTitle('Close').click();
        await click(page, 'Plan');
    }
});
test('Czech phone can export a measured sheet and return to the editor', async ({ browser, baseURL }, info) => {
    const page = await browser.newPage({
        baseURL,
        locale: 'cs-CZ',
        colorScheme: 'dark',
        hasTouch: true,
        isMobile: true,
        viewport: { width: 390, height: 844 },
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Zobrazení', exact: true }).tap();
    await click(page, 'Exportovat');
    await expect(page.locator('.pagePreview canvas')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stáhnout PDF' })).toBeEnabled();
    expect(await page.locator('.sheet').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
    await page.screenshot({ path: info.outputPath('mobile.png') });
    await click(page, 'Zavřít');
    await expect(page.locator('.drawing canvas').first()).toBeVisible();
    await page.close();
});
test('account recovery after closing offline tab replays the draft only once', async ({ page, context }) => {
    await account(page);
    const url = page.url();
    await context.setOffline(true);
    await page.locator('.title').fill('Only on device');
    await expect(page.getByRole('status')).toContainText('Offline');
    await page.close();
    await context.setOffline(false);
    const restored = await context.newPage();
    await restored.goto(url, { waitUntil: 'domcontentloaded' });
    await expect(restored.locator('.title')).toHaveValue('Only on device');
    await expect(restored.getByRole('status')).toHaveText('Saved');
    await restored.reload({ waitUntil: 'domcontentloaded' });
    await expect(restored.locator('.title')).toHaveValue('Only on device');
    await restored.locator('.saveStatus').click();
    await expect(restored.locator('.versions button')).toHaveCount(2);
    await restored.close();
});
for (const mobile of [false, true])
    test('PNG fallback and retained browser heap ' + (mobile ? 'phone' : 'desktop'), async ({ browser, baseURL }) => {
        test.setTimeout(60000);
        const page = await browser.newPage({
            baseURL,
            locale: 'en-US',
            viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
            hasTouch: mobile,
            isMobile: mobile,
        });
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await click(page, '3D');
        await expect(page.locator('.drawing > canvas')).toBeVisible();
        const session = await page.context().newCDPSession(page);
        const measure = async () => {
            await session.send('HeapProfiler.collectGarbage');
            return (await session.send('Runtime.getHeapUsage')).usedSize;
        };
        const openExport = async () => {
            if (mobile) await page.getByRole('button', { name: 'View', exact: true }).tap();
            await click(page, 'Export');
        };
        await openExport();
        await page.locator('.drawing > canvas').evaluate((node: HTMLCanvasElement) => {
            const original = node.toBlob.bind(node);
            node.toBlob = (cb, ...args) =>
                Math.max(node.width, node.height) > 1280 ? cb(null) : original(cb, ...args);
        });
        await click(page, 'Download PNG');
        await expect(page.getByRole('alert')).toContainText('1280 px');
        const before = await measure();
        for (let i = 0; i < 3; i++) {
            await click(page, '1280 px');
            const pending = page.waitForEvent('download');
            await click(page, 'Download PNG');
            const data = await readFile(await (await pending).path());
            expect(Math.max(data.readUInt32BE(16), data.readUInt32BE(20))).toBe(1280);
        }
        const after = await measure();
        console.log(
            mobile ? 'phone' : 'desktop',
            'JS heap after three captures (MiB)',
            (before / 1048576).toFixed(1),
            '→',
            (after / 1048576).toFixed(1),
        );
        await page.close();
    });
test('private clearance guides do not change PDF or 3D image exports', async ({ page }) => {
    test.setTimeout(60000);
    await start(page);
    async function download(kind: string) {
        await click(page, 'Export');
        if (kind === 'PNG') await click(page, '1280 px');
        const pending = page.waitForEvent('download');
        await click(page, 'Download ' + kind);
        const bytes = await readFile(await (await pending).path());
        await page.getByTitle('Close').click();
        return bytes;
    }
    async function exportsForPlan() {
        const doc = await PDFDocument.load(await download('PDF'));
        const streams = doc.getPage(0).node.Contents() as PDFArray;
        const drawing = Array.from({ length: streams.size() }, (_, i) =>
            Buffer.from(decodePDFRawStream(streams.lookup(i, PDFRawStream)).decode()).toString(),
        );
        await click(page, '3D');
        await expect(page.locator('.drawing > canvas')).toBeVisible();
        await page.waitForTimeout(1000);
        const image = await download('PNG');
        await click(page, 'Plan');
        return { drawing, image };
    }
    const before = await exportsForPlan();
    await click(page, 'Review');
    await click(page, 'Draw clearance');
    await page.mouse.click(450, 355);
    await page.mouse.click(1000, 355);
    await click(page, 'Finish guide');
    await page.getByLabel('Guide name').fill('Private route');
    await page.keyboard.press('Escape');
    const after = await exportsForPlan();
    expect(after.drawing).toEqual(before.drawing);
    expect(after.image.equals(before.image)).toBe(true);
});
