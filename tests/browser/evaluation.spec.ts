import { test, expect, type Page } from '@playwright/test';
import { evaluate, type Report, type Sample } from '../../resources/js/evaluation/score';
import { decision, defaults, price, observed } from '../../resources/js/evaluation/analysis';
import { blank, calibrate, furniture } from '../../resources/js/planner/model';
import { rectangle } from '../../resources/js/planner/precision';
import { readFile } from 'node:fs/promises';
function example(): Sample {
    const p = blank('Home');
    p.centerlines = true;
    rectangle(p, { x: 0, y: 0 }, 8, 4);
    p.reference = { src: '', width: 10, height: 6, opacity: 0.5 };
    p.openings = [{ id: 'door', wall: p.walls[0].id, at: 1, kind: 'Door', width: 0.9, height: 2, sill: 0 }];
    return {
        id: 1,
        purpose: 'Apartment',
        group: 'development',
        format: 'pdf',
        seconds: 0,
        requests: [],
        furnish: false,
        dimensions: [8, 4, 8, 4],
        hash: '',
        source: '',
        truth: p,
        draft: structuredClone(p),
        entrances: [0],
        polygons: [
            [
                [0, 0],
                [8, 0],
                [8, 4],
                [0, 4],
            ],
        ],
        adjacency: [],
        metrics: {} as Sample['metrics'],
    };
}
test('checks entrance, topology, isolated scale error and item conflicts', () => {
    const s = example();
    expect(evaluate(s).usable).toBe(true);
    calibrate(s.draft!, 2);
    expect(evaluate(s)).toMatchObject({ initialError: 1, dimensionError: 0, scaleError: 1, usable: true });
    s.draft!.openings = [];
    expect(evaluate(s).usable).toBe(false);
    const r = example();
    r.draft!.openings.push({ ...r.draft!.openings[0], id: 'duplicate' });
    expect(evaluate(r).openingF1).toBeCloseTo(2 / 3);
    r.draft!.openings.pop();
    r.furnish = true;
    r.draft!.items = [
        furniture('Chair', { x: 1, y: 0.1 }),
        furniture('Chair', { x: 1, y: 0.1 }),
        furniture('Chair', { x: 10, y: 2 }),
    ];
    expect(evaluate(r).layout).toEqual(expect.arrayContaining(['outside', 'overlap', 'doorway']));
    expect(evaluate(r).usable).toBe(true);
    r.polygons = [
        [
            [0, 0],
            [4, 0],
            [4, 4],
            [0, 4],
        ],
        [
            [4, 0],
            [8, 0],
            [8, 4],
            [4, 4],
        ],
    ];
    r.adjacency = [[0, 1]];
    expect(evaluate(r)).toMatchObject({ footprint: 1, adjacency: false, usable: false });
    r.draft!.walls.pop();
    expect(evaluate(r).footprint).toBe(0);
});
test('pricing includes retries, acceptance, package fees and failed calls', () => {
    const v = {
        ...defaults,
        completion: 100,
        retry: 0,
        furnish: 0,
        architecture: 0.1,
        hosting: 0,
        storage: 0,
        fixed: 0.1,
        fee: 5,
    };
    expect(price(v, 50, 1)?.usd).toBeCloseTo(1.5);
    expect(price(v, 50, 5)?.usd).toBeCloseTo(1.1);
    expect(price({ ...v, retry: 50 }, 50, 1)?.usd).toBeCloseTo(2);
    expect(price(v, 0, 1)).toBeNull();
    expect(price({ ...v, fee: 25 }, 30, 1)).toBeNull();
    const s = example();
    s.requests = [
        {
            model: 'test',
            stage: 'architecture',
            seconds: 2,
            attempt: 1,
            status: 'failed',
            usd: 0.3,
            input: 0,
            output: 0,
        },
    ];
    expect(observed([s, { ...s, draft: null }]).perPreview).toBeCloseTo(0.6);
    expect(decision({ mode: 'simulated', cases: [] } as unknown as Report, {})).toBe('insufficient');
});
const click = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
test.use({
    baseURL: 'http://127.0.0.1:8139',
    locale: 'en-US',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
});
test.describe('private evaluation', () => {
    test.skip(!process.env.PLANNER_EVALUATION, 'requires npm run evaluate');
    test('inspect results, pricing and interactive 3D without sending data', async ({ page }, info) => {
        const bad: string[] = [];
        page.on('request', (req) => {
            if (
                req.method() !== 'GET' ||
                (/^https?:/.test(req.url()) && !req.url().startsWith('http://127.0.0.1:8139/'))
            )
                bad.push(req.url());
        });
        page.on('pageerror', (e) => console.log(e.message));
        await page.goto('/');
        await click(page, 'Explore offline demo');
        await expect(page.locator('h1:visible').filter({ hasText: 'Insufficient evidence' })).toBeVisible();
        await page.screenshot({ path: info.outputPath('overview.png') });
        await click(page, 'Pricing');
        await expect(page.locator('.costHero')).toContainText('Kč');
        await click(page, 'Cases');
        await page.locator('tbody button').first().click();
        await page.screenshot({ path: info.outputPath('inspect.png') });
        await click(page, '3D');
        await expect(page.locator('.drawing canvas').first()).toBeVisible();
        expect(bad).toEqual([]);
    });
    test('blind package, timed corrections, pause and submission', async ({ page, browser }, info) => {
        await page.goto('/');
        await click(page, 'Explore offline demo');
        await click(page, 'Blind review');
        const pending = page.waitForEvent('download');
        await click(page, 'Export blind package');
        const path = await (await pending).path();
        const data = JSON.parse(await readFile(path, 'utf8'));
        expect(JSON.stringify(data)).not.toContain('gpt-');
        expect(data.tasks[0]).not.toHaveProperty('metrics');
        expect(data.tasks[0]).not.toHaveProperty('truth');
        const reviewer = await browser.newPage({ locale: 'en-US' });
        reviewer.on('pageerror', (e) => console.log(e.message));
        await reviewer.goto('http://127.0.0.1:8139/');
        await reviewer.locator('input[type=file]').setInputFiles(path);
        await click(reviewer, 'Next anonymous case');
        await click(reviewer, 'Start editing');
        await expect(reviewer.locator('.drawing canvas').first()).toBeVisible();
        await reviewer.screenshot({ path: info.outputPath('blind.png') });
        await click(reviewer, 'Column');
        await reviewer.mouse.click(550, 340);
        await click(reviewer, 'Pause');
        await click(reviewer, 'Save and exit');
        await click(reviewer, 'Next anonymous case');
        await click(reviewer, 'Resume review');
        await click(reviewer, 'Finish review');
        await reviewer.locator('select').selectOption('minor');
        await click(reviewer, 'Submit assessment');
        await expect(reviewer.getByText('1 / 50 submitted')).toBeVisible();
        const download = reviewer.waitForEvent('download');
        await click(reviewer, 'Export submissions');
        const answer = JSON.parse(await readFile(await (await download).path(), 'utf8'));
        expect(answer.submissions[0].changes).toBeGreaterThan(0);
        await page.locator('input[type=file]').setInputFiles(await (await download).path());
        await expect(page.getByText(/1 \/ 50 ·/)).toBeVisible();
        const final = page.waitForEvent('download');
        await click(page, 'Report');
        const report = JSON.parse(await readFile(await (await final).path(), 'utf8'));
        expect(report.commercialApproval).toBe(false);
        expect(Object.keys(report.reviews)).toHaveLength(1);
        expect(report.prices).toHaveLength(4);
        await reviewer.close();
    });
});

test('readiness requires blind evidence and all primary entrances', () => {
    const cases = Array.from({ length: 20 }, (_, i) => {
        const s = example();
        s.hash = 'case' + i;
        s.group = i < 10 ? 'held-out' : 'real';
        s.purpose = i % 2 ? 'Shop' : 'Apartment';
        s.metrics = evaluate(s);
        return s;
    });
    const report = {
        version: 2,
        mode: 'live',
        model: 'fake',
        group: 'all',
        cases,
        created: '',
        spent: 0,
        budget: 0,
        complete: true,
        stopped: false,
    } satisfies Report;
    const reviews = Object.fromEntries(
        cases.slice(10).map((s) => [
            s.hash,
            {
                hash: s.hash,
                blind: true,
                plan: s.draft,
                note: '',
                changes: 0,
                removed: 0,
                elapsed: 100,
                calibration: 0,
                outcome: 'minor' as const,
            },
        ]),
    );
    expect(decision(report, reviews)).toBe('ready');
    cases[1].metrics.entrances = false;
    expect(decision(report, reviews)).toBe('improve');
    reviews.case17.blind = false;
    expect(decision(report, reviews)).toBe('insufficient');
});
