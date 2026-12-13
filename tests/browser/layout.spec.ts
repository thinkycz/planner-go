import { test, expect, type Page } from '@playwright/test';
import { blank, blocked, calibrate, furniture, usePlan } from '../../resources/js/planner/model';
import {
    arrange,
    repeat,
    rotate,
    unitsOf,
    placement,
    wallGap,
    patternConflicts,
} from '../../resources/js/planner/arrange';
import { footprint, penetration, polygonGap } from '../../resources/js/planner/footprint';
import { obstacles, review, SpatialIndex } from '../../resources/js/planner/review';
import { rectangle, wall } from '../../resources/js/planner/precision';
import { market } from './market';
test.use({
    baseURL: process.env.PLANNER_URL ?? 'http://localhost:8000',
    locale: 'en-US',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
});
test('rotated footprints respect contact, floor exclusions and angled wall snap', () => {
    const p = blank('rotated'),
        a = { ...furniture('Shelf', { x: 0, y: 0 }), angle: 45 },
        b = { ...furniture('Shelf', { x: -0.36, y: 0.36 }), angle: 45 };
    expect(penetration(footprint(a), footprint(b))).toBe(0);
    b.x = -0.3;
    b.y = 0.3;
    expect(penetration(footprint(a), footprint(b))).toBeGreaterThan(0.07);
    p.items = [a, furniture('Rug', a), furniture('Pendant', a)];
    expect(review(p)).toEqual([]);
    wall(p, { x: -3, y: -3 }, { x: 3, y: 3 }, 0.2);
    const idx = new SpatialIndex(obstacles(p));
    const hint = placement(p, [a], a, { x: -0.25, y: 0.25 }, 0.05, false, idx);
    expect(wallGap(hint.moved, p.walls[0]).gap).toBeCloseTo(0, 6);
    expect(hint.warning).toBeUndefined();
    expect(placement(p, [a], a, { x: 0.1, y: 0 }, 0, false, idx).warning?.kind).toBe('wall');
});
test('single, mirrored, double and sliding doors respect blocked passages', () => {
    const p = blank('openings');
    wall(p, { x: 0, y: 0 }, { x: 6, y: 0 });
    const door = {
        id: 'door',
        wall: p.walls[0].id,
        kind: 'Door',
        width: 2,
        height: 2.1,
        sill: 0,
        at: 3,
        swing: 90,
        hinge: false,
    };
    p.openings = [door];
    p.items = [furniture('Column', { x: 2.25, y: 1.55 })];
    expect(review(p).map((i) => i.kind)).toEqual(['swing']);
    door.hinge = true;
    expect(review(p)).toHaveLength(0);
    door.kind = 'Double';
    p.items[0].y = 0.6;
    expect(review(p)[0].kind).toBe('swing');
    door.swing = -90;
    expect(review(p)).toHaveLength(0);
    door.kind = 'Sliding';
    p.items[0].y = 0;
    expect(review(p)[0].kind).toBe('doorway');
    expect(blocked({ x: 3, y: 0 }, p)).toBe(false);
    expect(blocked({ x: 3, y: 0 }, p, true, new Map([['door', { open: false }]]))).toBe(true);
    wall(p, { x: 2.5, y: -1 }, { x: 2.5, y: -0.2 });
    door.kind = 'Double';
    expect(review(p).some((i) => i.kind === 'swing')).toBe(true);
});
test('corridor measures interior segment minima, bends and calibration', () => {
    const p = blank('Shop');
    rectangle(p, { x: 0, y: 0 }, 15, 10);
    const g = {
        id: 'aisle',
        points: [
            { x: 2, y: 2 },
            { x: 12, y: 2 },
            { x: 12, y: 8 },
        ],
        name: 'Aisle 2',
        width: 1.2,
        visible: true,
    };
    p.clearanceGuides = [g];
    p.items = [{ ...furniture('Shelf', { x: 7, y: 2.72 }), depth: 0.5 }];
    expect(review(p).find((i) => i.kind === 'narrow')?.amount).toBeCloseTo(0.94);
    p.items[0].y = 4;
    expect(review(p)).toHaveLength(0);
    p.items[0].x = 12;
    expect(review(p)[0].amount).toBe(0);
    calibrate(p, 2);
    expect(g.width).toBe(1.2);
    expect(g.points[2].x).toBe(24);
    p.items[0].x = -1;
    expect(review(p).some((i) => i.kind === 'outside')).toBe(true);
    expect(() => review(market())).not.toThrow();
});
test('six rows, exact gaps, lock references, group rotation, independent café grid and undo', () => {
    const shelf = furniture('Gondola', { x: 0, y: 0 });
    const row = repeat([shelf], { cols: 6, rows: 1, along: 1.4, across: 0, angle: 90 })!;
    expect(row.copies).toHaveLength(5);
    expect(polygonGap(footprint(shelf), footprint(row.copies[0])).distance).toBeCloseTo(1.4);
    const chain = [shelf, ...row.copies];
    chain[0].locked = true;
    chain[2].depth = 1.6;
    arrange(chain, 'y', 'distribute');
    expect(chain[0].y).toBe(0);
    arrange(chain, 'y', 'gap', 0.85);
    for (let j = 1; j < chain.length; j++)
        expect(polygonGap(footprint(chain[j - 1]), footprint(chain[j])).distance).toBeCloseTo(0.85);
    const group = [
        [0, 0],
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
    ].map(([x, y], j) => ({ ...furniture(j ? 'Chair' : 'CafeTable', { x, y }), group: 'table' }));
    rotate(group, 90);
    expect(group[1].y).toBeCloseTo(1);
    const spec = { cols: 3, rows: 4, along: 0.4, across: 0.6, angle: 32 };
    const grid = repeat(group, spec)!;
    expect(unitsOf(grid.copies)).toHaveLength(11);
    expect(new Set(grid.copies.map((i) => i.id)).size).toBe(55);
    expect(repeat(group, { ...spec, cols: 1000 })).toBeUndefined();
    const p = blank('Café');
    p.items = group;
    usePlan.getState().load(p);
    usePlan.getState().edit((d) => d.items.push(...grid.copies));
    expect(usePlan.getState().plan.items).toHaveLength(60);
    usePlan.getState().step(false);
    expect(usePlan.getState().plan.items).toHaveLength(5);
    expect(patternConflicts(p, [{ ...group[0], id: 'copy' }])).toContain('copy');
});
test('review benchmark for 1000 objects and incremental placement', () => {
    const p = blank('1k');
    rectangle(p, { x: 0, y: 0 }, 90, 60);
    p.items = Array.from({ length: 1000 }, (_, i) =>
        furniture('Chair', { x: 1 + 2 * (i % 40), y: 1 + 2 * Math.floor(i / 40) }),
    );
    const start = performance.now();
    const result = review(p);
    const elapsed = performance.now() - start;
    expect(result).toHaveLength(0);
    p.items.length = 300;
    const index = new SpatialIndex(obstacles(p)),
        time = performance.now();
    for (let i = 0; i < 300; i++) placement(p, [p.items[0]], p.items[0], { x: 1 + i * 0.01, y: 3 }, 0.1, false, index);
    console.log(
        '1000 items review ms',
        elapsed.toFixed(1),
        'drag geometry ms/frame',
        ((performance.now() - time) / 300).toFixed(2),
    );
    expect(elapsed).toBeLessThan(1000);
});
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
async function start(page: Page) {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await click(page, 'New');
    await click(page, 'Start from scratch');
}
test('draw a private route, inspect a narrow aisle, reload and hide', async ({ page }, info) => {
    await start(page);
    await click(page, 'Review');
    await page.getByLabel('Preset').selectOption('shop');
    await click(page, 'Draw clearance');
    await page.mouse.click(450, 355);
    await page.mouse.click(1000, 355);
    await page.mouse.click(1000, 490);
    await click(page, 'Finish guide');
    await page.getByLabel('Guide name').fill('Central aisle');
    await expect(page.getByLabel('Target width')).toHaveValue('1.2 m');
    await page.keyboard.press('Escape');
    await click(page, 'Column');
    await page.mouse.click(745, 355);
    await click(page, 'Review');
    await expect(page.locator('.problem')).toContainText('Narrow passage');
    await page.locator('.problem button').first().click();
    if (process.env.PLANNER_VISUALS)
        await expect(page.locator('.drawing')).toHaveScreenshot('clearance-review.png', { maxDiffPixelRatio: 0.01 });
    await page.screenshot({ path: info.outputPath('review.png') });
    await click(page, 'Edit guide');
    await click(page, 'Hide guide');
    await expect(page.getByRole('status')).toContainText('On device');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await click(page, 'Review');
    await expect(page.locator('.layoutTools')).toContainText('Central aisle');
    await page.getByText('Central aisle · 1.2 m', { exact: true }).click();
    await click(page, 'Show guide');
    await click(page, 'Delete');
    await click(page, 'Review');
    await expect(page.locator('.problem')).toHaveCount(0);
});
test('precise placement, repeat preview, arrange and a single undo', async ({ page }, info) => {
    await start(page);
    await click(page, 'Objects');
    await page.locator('.catalog button').filter({ hasText: 'Gondola' }).first().click();
    await page.mouse.click(570, 305);
    await page.getByText('Position & rotation').click();
    await page.getByLabel('X', { exact: true }).fill('120 cm');
    await page.getByLabel('X', { exact: true }).press('Enter');
    await expect(page.getByLabel('X', { exact: true })).toHaveValue('1.2 m');
    await click(page, 'Repeat');
    await page.getByLabel('Columns').fill('6');
    await page.getByLabel('Along gap').fill('1,4 m');
    await page.getByLabel('Direction °').fill('90');
    await expect(page.locator('.layoutTools')).toContainText('6 objects');
    await expect(page.locator('.layoutTools')).toContainText('12.7 m');
    await page.waitForTimeout(300);
    if (process.env.PLANNER_VISUALS)
        await expect(page.locator('.drawing')).toHaveScreenshot('row-preview.png', { maxDiffPixelRatio: 0.01 });
    await page.screenshot({ path: info.outputPath('repeat.png') });
    await page.keyboard.press('Enter');
    await click(page, 'Arrange');
    await click(page, 'Distribute Y');
    await page.keyboard.press('Escape');
    await click(page, 'Undo');
    await click(page, 'Undo');
    await expect(page.getByRole('status')).toContainText('On device');
    await expect(page.getByRole('button', { name: 'Arrange' })).toHaveCount(0);
});
async function seed(page: Page, p: ReturnType<typeof blank>) {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[role=status]')).toHaveText('On device');
    await page.evaluate(async (plan) => {
        await new Promise<void>((resolve, reject) => {
            const request = indexedDB.open('keyval-store');
            request.onsuccess = () => {
                const tx = request.result.transaction('keyval', 'readwrite'),
                    store = tx.objectStore('keyval');
                store.put(
                    {
                        document: JSON.stringify(plan),
                        id: 'benchmark',
                        name: plan.name,
                        revision: 1,
                        updated: new Date().toISOString(),
                        token: '',
                    },
                    'planner:benchmark',
                );
                store.put('benchmark', 'last-plan');
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
            };
        });
    }, p);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.title')).toHaveValue(p.name);
    await expect(page.locator('.drawing canvas').first()).toBeVisible();
}
for (const mobile of [false, true])
    test('300-object drag ' + (mobile ? 'phone' : 'desktop'), async ({ browser, baseURL }, info) => {
        const page = await browser.newPage({
            baseURL,
            locale: 'en-US',
            viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
            isMobile: mobile,
            hasTouch: mobile,
        });
        const p = blank('300 chairs');
        rectangle(p, { x: 0, y: 0 }, 20, 16);
        p.items = Array.from({ length: 300 }, (_, j) =>
            furniture('Chair', { x: 0.5 + (j % 20), y: 0.5 + Math.floor(j / 20) }),
        );
        p.items[150].x = 10.075;
        p.items[150].y = 8.075;
        await seed(page, p);
        await page.waitForTimeout(600);
        const rect = await page.locator('.drawing').boundingBox();
        const x = rect!.x + rect!.width / 2,
            y = rect!.y + rect!.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 18, y + 12, { steps: 5 });
        const fps = await page.evaluate(
            async ({ x, y }) => {
                const start = performance.now();
                let count = 0;
                do {
                    await new Promise(requestAnimationFrame);
                    count++;
                    window.dispatchEvent(
                        new MouseEvent('mousemove', {
                            clientX: x + 60 + Math.sin(count / 8) * 45,
                            clientY: y + Math.cos(count / 8) * 55,
                            buttons: 1,
                            bubbles: true,
                        }),
                    );
                } while (performance.now() - start < 1800);
                return (1000 * count) / (performance.now() - start);
            },
            { x, y },
        );
        console.log('300 objects', mobile ? 'phone' : 'desktop', fps.toFixed(1), 'animation frames/s');
        await page.screenshot({ path: info.outputPath('drag.png') });
        await page.mouse.up();
        await expect(page.locator('aside')).toContainText('Chair');
        await page.close();
    });
test('dismissed overlaps are tied to the pair geometry', async ({ page }) => {
    const p = blank('Studio');
    rectangle(p, { x: 0, y: 0 }, 10, 6);
    p.items = [furniture('Chair', { x: 3, y: 3 }), furniture('Sofa', { x: 3, y: 3 })];
    await seed(page, p);
    await click(page, 'Review');
    const issue = page.locator('.problem button').first();
    await issue.click();
    await click(page, 'Dismiss pair');
    await expect(page.locator('.layoutTools details')).toContainText('Dismissed');
    await page.locator('.layoutTools summary').click();
    await click(page, 'Restore warning');
    await click(page, 'Dismiss pair');
    await page.locator('.layoutTools summary').click();
    await click(page, 'Select obstruction');
    await page.keyboard.press('ArrowRight');
    await click(page, 'Review');
    await expect(page.locator('.problem')).toContainText('Furniture overlap');
});
test('guide review, clearance through openings and repeat warning use the same solids', () => {
    const p = blank('Open door');
    rectangle(p, { x: 0, y: 0 }, 10, 12);
    const g = {
        id: 'center',
        name: 'Aisle',
        points: [
            { x: 3, y: -1 },
            { x: 3, y: 7 },
        ],
        width: 1.2,
        visible: true,
    };
    p.clearanceGuides = [g];
    expect(review(p).find((i) => i.kind === 'narrow')?.amount).toBe(0);
    p.openings.push({ id: 'cut', wall: p.walls[0].id, at: 3, width: 1.8, sill: 0, height: 2.2, kind: 'Passage' });
    expect(review(p)).toHaveLength(0);
    const shelf = furniture('Shelf', { x: 3, y: 4 });
    expect(patternConflicts(p, [shelf])).toContain(shelf.id);
    expect(placement(p, [shelf], shelf, { x: 3, y: 2 }, 0, false, new SpatialIndex(obstacles(p))).warning?.kind).toBe(
        'narrow',
    );
});
test('Czech phone clearance workflow', async ({ browser, baseURL }, info) => {
    const page = await browser.newPage({
        baseURL,
        locale: 'cs-CZ',
        colorScheme: 'dark',
        hasTouch: true,
        isMobile: true,
        viewport: { width: 390, height: 844 },
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await click(page, 'Kontrola');
    await page.getByLabel('Předvolba').selectOption('shop');
    await click(page, 'Nakreslit trasu');
    await page.touchscreen.tap(118, 321);
    await page.touchscreen.tap(246, 391);
    await click(page, 'Dokončit trasu');
    await expect(page.getByLabel('Cílová šířka')).toHaveValue('1.2 m');
    await page.keyboard.press('Escape');
    await click(page, 'Kontrola');
    await expect(page.locator('.layoutTools')).toContainText('Trasa 1');
    await page.screenshot({ path: info.outputPath('mobile.png') });
    await page.close();
});
