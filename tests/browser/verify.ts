import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// The local test server uses synchronous delivery to the log mailer.
export async function registerAndVerify(page: Page) {
    const email = await page.locator('#email').inputValue();
    await page.locator('button[type=submit]').click();
    await page.waitForURL('**/dashboard');
    await expect(page.getByRole('status')).toContainText('On device');
    expect((await page.request.get('/projects', { headers: { Accept: 'application/json' } })).status()).toBe(403);
    await page.goto('/verify-email');
    await page.locator('form[action="/verify-email"] button').click();
    const file = process.env.PLANNER_MAIL_LOG;
    if (!file) throw Error('Set PLANNER_MAIL_LOG to the local test server log');
    let url = '';
    await expect
        .poll(async () => {
            const line = (await readFile(file, 'utf8'))
                .split('\n')
                .reverse()
                .find((s) => s.includes(email) && s.includes('mail logged'));
            url = line ? (JSON.parse(line).text.match(/https?:\/\/[^\s]+\/email\/verify\/[^\s]+/)?.[0] ?? '') : '';
            return !!url;
        })
        .toBe(true);
    expect(new URL(url).origin).toBe(new URL(page.url()).origin);
    await page.goto(url);
    await expect(page.locator('.gallery')).toBeVisible();
}
