import { expect, test, type Page } from '@playwright/test';
import { enterWithoutGps, menuAction, openPanel } from './helpers';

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

async function installOfflinePackage(page: Page): Promise<number> {
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null || performance.now() > 8000, null, {
    timeout: 30_000,
  });
  // Wait for the worker to finish precaching and become active.
  const cached = await page.waitForFunction(
    async () => {
      const names = await caches.keys();
      const name = names.find((n) => n.startsWith('trafalgar-'));
      if (!name) return false;
      const keys = await (await caches.open(name)).keys();
      return keys.length > 5 ? keys.length : false;
    },
    null,
    { timeout: 60_000, polling: 500 },
  );
  return (await cached.jsonValue()) as number;
}

/**
 * The app's own statement that it is offline.
 *
 * There used to be an "Offline" pill in the corner as well as the menu's
 * Offline entry, which said the same word twice about two different things —
 * one a status, one a readiness screen. The status is now a mark in the
 * compact heads-up strip, so this waits for the control bar to settle down to
 * that strip and reads it there. The pointer is moved off the bar first,
 * because hovering it deliberately keeps it up.
 */
async function expectOfflineIndicator(page: Page): Promise<void> {
  await page.mouse.move(2, 2);
  await expect(page.locator('.hud__offline')).toBeVisible({ timeout: 20_000 });
  // And it must be legible to a screen reader, not only as a glyph.
  await expect(page.locator('.hud')).toContainText(/offline/i);
}

test.describe('offline operation', () => {
  test('precaches the whole package and reports it as verified', async ({ page }) => {
    const count = await installOfflinePackage(page);
    expect(count).toBeGreaterThanOrEqual(20);
    const shipImageEntries = await page.evaluate(async () => {
      const manifest = await (await fetch('./asset-manifest.json', { cache: 'no-cache' })).json();
      return manifest.files.filter((file: { url: string; precache: boolean }) =>
        file.precache && file.url.includes('/ship-images/'),
      ).length;
    });
    expect(shipImageEntries).toBe(24);

    await enterWithoutGps(page);
    await menuAction(page, 'Offline readiness');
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
      await page.getByRole('button', { name: 'GO' }).click();
      await expect(page.locator('[data-testid="app-root"]')).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('canvas')).toBeVisible();
      await expectOfflineIndicator(page);
      // The historical data must have come from the cache, not the network.
      // Portrait opens the panel as a shallow drawer, so ask for it first.
      await openPanel(page);
      await expect(page.getByRole('region', { name: 'Battle Dispatches' })).toBeVisible();
      await expect(page.locator('.shippanel__item')).toHaveCount(73);
      await page.getByPlaceholder('Search vessels…').fill('Victory');
      await page.getByRole('button', { name: /^Victory/ }).first().click();
      const depiction = page.getByRole('img', { name: /1778 watercolour profile of HMS Victory/i });
      await expect(depiction).toBeVisible();
      expect(await depiction.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    } finally {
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
      await cold.getByRole('button', { name: 'GO' }).click();
      await expect(cold.locator('canvas')).toBeVisible();
      await expectOfflineIndicator(cold);
      await cold.close();
    } finally {
      await context.setOffline(false);
    }
  });

  test('an interrupted update leaves the working cache untouched', async ({ page, context }) => {
    const before = await installOfflinePackage(page);

    /*
     * A partially downloaded update must never displace a working one.
     *
     * The network cannot simply be cut here: the active service worker answers
     * from its own cache, so aborting requests changes nothing. Instead this
     * replays the worker's precache contract against a throwaway cache with one
     * genuinely unreachable file added to the list, and asserts that the partial
     * cache is discarded while the working one is left alone.
     *
     * The unreachable entry is deliberately cross-origin on a dead port: the
     * preview server answers unknown same-origin paths with the SPA fallback, so
     * a missing local file would return 200, and the worker ignores cross-origin
     * requests entirely, so this reaches the network and genuinely fails.
     *
     * That the shipped worker implements the same discard-on-failure is
     * additionally asserted statically by `npm run verify:offline`, which
     * checks sw.js for it.
     */
    const result = await page.evaluate(async () => {
      const manifest = await (await fetch('./asset-manifest.json', { cache: 'no-cache' })).json();
      const name = 'trafalgar-test-partial';
      const cache = await caches.open(name);
      const urls: string[] = manifest.files
        .filter((f: { precache: boolean }) => f.precache)
        .map((f: { url: string }) => f.url)
        .concat(['http://127.0.0.1:9/unreachable.js']);
      let failed = 0;
      for (const url of urls) {
        try {
          const res = await fetch(url, { cache: 'reload' });
          if (!res.ok) throw new Error(String(res.status));
          await cache.put(url, res);
        } catch {
          failed += 1;
        }
      }
      if (failed > 0) await caches.delete(name);
      const names = await caches.keys();
      return { failed, partialKept: names.includes(name), working: names.filter((n) => n.startsWith('trafalgar-')) };
    });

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
        const name = names.find((n) => n.startsWith('trafalgar-'))!;
        return (await (await caches.open(name)).keys()).length;
      });
      expect(after).toBe(before);
    } finally {
      await context.setOffline(false);
    }
  });

  test('reports a damaged cache instead of failing silently', async ({ page }) => {
    await installOfflinePackage(page);
    /*
     * Corrupt one cached entry. An icon is chosen deliberately: it is a
     * mandatory, digest-checked file, but nothing about the running page
     * depends on it, so the readiness check is what is under test rather than
     * the browser's reaction to a broken stylesheet.
     */
    await page.evaluate(async () => {
      const names = await caches.keys();
      const name = names.find((n) => n.startsWith('trafalgar-'))!;
      const cache = await caches.open(name);
      const manifest = await (await fetch('./asset-manifest.json', { cache: 'no-cache' })).json();
      const target = manifest.files.find(
        (f: { url: string; precache: boolean }) => f.precache && f.url.endsWith('.png'),
      );
      await cache.put(target.url, new Response('not a png', { headers: { 'Content-Type': 'image/png' } }));
    });
    await enterWithoutGps(page);
    await menuAction(page, 'Offline readiness');
    await page.getByRole('button', { name: /Run the offline readiness check/i }).click();
    await expect(page.getByText(/Corrupt: 1 file/i)).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole('button', { name: /Delete the offline package and re-download/i })).toBeVisible();
  });
});
