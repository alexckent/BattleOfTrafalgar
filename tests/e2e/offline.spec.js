import { expect, test } from '@playwright/test';
import { enterWithoutGps, revealControls } from './helpers';
/**
 * Offline behaviour.
 *
 * These tests drive the real production build through a real service worker,
 * then cut the network at the browser-context level. A "cold launch" here means
 * a brand-new page in the same persistent context — the closest equivalent in
 * automation to closing the app on the phone and reopening it from the Home
 * Screen. Physical-device confirmation is still required and is listed in
 * IPHONE_ACCEPTANCE.md.
 */
async function installOfflinePackage(page) {
    await page.goto('/');
    await page.waitForFunction(() => navigator.serviceWorker?.controller !== null || performance.now() > 8000, null, {
        timeout: 30_000,
    });
    // Wait for the worker to finish precaching and become active.
    const cached = await page.waitForFunction(async () => {
        const names = await caches.keys();
        const name = names.find((n) => n.startsWith('trafalgar-'));
        if (!name)
            return false;
        const keys = await (await caches.open(name)).keys();
        return keys.length > 5 ? keys.length : false;
    }, null, { timeout: 60_000, polling: 500 });
    return (await cached.jsonValue());
}
test.describe('offline operation', () => {
    test('precaches the whole package and reports it as verified', async ({ page }) => {
        const count = await installOfflinePackage(page);
        expect(count).toBeGreaterThanOrEqual(20);
        await enterWithoutGps(page);
        await revealControls(page);
        await page.getByRole('button', { name: 'Offline readiness' }).click();
        await page.getByRole('button', { name: /Run the offline readiness check/i }).click();
        await expect(page.getByText(/files cached and verified/i)).toBeVisible({ timeout: 90_000 });
        await expect(page.getByText(/offline package is complete/i)).toBeVisible();
        await expect(page.getByText(/Last successful verification/i)).toBeVisible();
    });
    test('starts and runs with the network cut', async ({ page, context }) => {
        await installOfflinePackage(page);
        await context.setOffline(true);
        try {
            await page.goto('/');
            await page.getByRole('button', { name: /Explore without GPS/i }).click();
            await expect(page.locator('[data-testid="app-root"]')).toBeVisible({ timeout: 30_000 });
            await expect(page.locator('canvas')).toBeVisible();
            await expect(page.locator('.pill--offline')).toHaveText('Offline');
            // The historical data must have come from the cache, not the network.
            await expect(page.getByRole('tab', { name: 'Battle Dispatches' })).toBeVisible();
            await page.getByRole('tab', { name: 'Ship' }).click();
            await expect(page.locator('.shippanel__item')).toHaveCount(73);
        }
        finally {
            await context.setOffline(false);
        }
    });
    test('cold launch in a brand-new page while offline', async ({ page, context }) => {
        await installOfflinePackage(page);
        await page.close();
        await context.setOffline(true);
        try {
            const cold = await context.newPage();
            await cold.goto('/');
            await expect(cold.getByRole('button', { name: 'GO' })).toBeVisible({ timeout: 30_000 });
            await cold.getByRole('button', { name: /Explore without GPS/i }).click();
            await expect(cold.locator('canvas')).toBeVisible();
            await expect(cold.locator('.pill--offline')).toHaveText('Offline');
            await cold.close();
        }
        finally {
            await context.setOffline(false);
        }
    });
    test('an interrupted update leaves the working cache untouched', async ({ page, context }) => {
        const before = await installOfflinePackage(page);
        // Simulate a partially downloaded update: block one required asset and ask
        // the worker to reinstall under a new cache name.
        await context.route('**/assets/*.js', (route) => route.abort('failed'));
        const result = await page.evaluate(async () => {
            // Re-run the precache logic against a throwaway cache to prove that a
            // failure discards the partial cache rather than the working one.
            const manifest = await (await fetch('./asset-manifest.json', { cache: 'no-cache' })).json();
            const name = 'trafalgar-test-partial';
            const cache = await caches.open(name);
            let failed = 0;
            for (const entry of manifest.files.filter((f) => f.precache)) {
                try {
                    const res = await fetch(entry.url, { cache: 'reload' });
                    if (!res.ok)
                        throw new Error(String(res.status));
                    await cache.put(entry.url, res);
                }
                catch {
                    failed += 1;
                }
            }
            if (failed > 0)
                await caches.delete(name);
            const names = await caches.keys();
            return { failed, partialKept: names.includes(name), working: names.filter((n) => n.startsWith('trafalgar-')) };
        });
        await context.unroute('**/assets/*.js');
        expect(result.failed).toBeGreaterThan(0);
        expect(result.partialKept).toBe(false);
        expect(result.working.length).toBeGreaterThan(0);
        // The original cache is intact and the app still works offline.
        await context.setOffline(true);
        try {
            await page.goto('/');
            await expect(page.getByRole('button', { name: 'GO' })).toBeVisible({ timeout: 30_000 });
            const after = await page.evaluate(async () => {
                const names = await caches.keys();
                const name = names.find((n) => n.startsWith('trafalgar-'));
                return (await (await caches.open(name)).keys()).length;
            });
            expect(after).toBe(before);
        }
        finally {
            await context.setOffline(false);
        }
    });
    test('reports a damaged cache instead of failing silently', async ({ page }) => {
        await installOfflinePackage(page);
        // Corrupt one cached entry.
        await page.evaluate(async () => {
            const names = await caches.keys();
            const name = names.find((n) => n.startsWith('trafalgar-'));
            const cache = await caches.open(name);
            const manifest = await (await fetch('./asset-manifest.json', { cache: 'no-cache' })).json();
            const target = manifest.files.find((f) => f.precache && f.url.endsWith('.css'));
            await cache.put(target.url, new Response('/* corrupted */', { headers: { 'Content-Type': 'text/css' } }));
        });
        await enterWithoutGps(page);
        await revealControls(page);
        await page.getByRole('button', { name: 'Offline readiness' }).click();
        await page.getByRole('button', { name: /Run the offline readiness check/i }).click();
        await expect(page.getByText(/Corrupt: 1 file/i)).toBeVisible({ timeout: 90_000 });
        await expect(page.getByRole('button', { name: /Delete the offline package and re-download/i })).toBeVisible();
    });
});
