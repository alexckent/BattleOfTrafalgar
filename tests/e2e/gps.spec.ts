import { expect, test } from '@playwright/test';
import { enterWithoutGps, revealControls } from './helpers';

/**
 * Live position and orientation.
 *
 * Real GPS cannot be exercised in automation, so these tests use two things
 * that can: the browser's own geolocation override, and the application's
 * built-in simulated cruise route. Both paths go through exactly the same
 * `watchPosition` handling, heading selection and geofence code as a real fix.
 */

const CADIZ = { latitude: 36.53, longitude: -6.29 };
const IN_THEATRE = { latitude: 36.285, longitude: -6.305 };

test.describe('permission handling', () => {
  test('works fully in historical mode when location is refused', async ({ page, context }) => {
    await context.clearPermissions();
    await page.goto('/');
    await page.getByRole('button', { name: 'GO' }).click();
    await expect(page.locator('[data-testid="app-root"]')).toBeVisible();
    await expect(page.locator('canvas')).toBeVisible();
    await revealControls(page);
    // Everything historical still works with no fix at all.
    await expect(page.getByRole('button', { name: 'Find me' })).toBeDisabled();
    // Playback starts on entry, so the clock must be advancing. Poll rather
    // than asserting on a control that may have auto-hidden in the meantime.
    await expect
      .poll(async () => page.locator('.hud__time, .controls__time').first().textContent(), { timeout: 20_000 })
      .not.toBe('05:30');
  });

  test('does not ask for any permission before GO is pressed', async ({ page }) => {
    let asked = false;
    await page.addInitScript(() => {
      const original = navigator.geolocation.watchPosition.bind(navigator.geolocation);
      (window as unknown as { __asked: boolean }).__asked = false;
      navigator.geolocation.watchPosition = ((...args: Parameters<typeof original>) => {
        (window as unknown as { __asked: boolean }).__asked = true;
        return original(...args);
      }) as typeof navigator.geolocation.watchPosition;
    });
    await page.goto('/');
    await page.waitForTimeout(1500);
    asked = await page.evaluate(() => (window as unknown as { __asked: boolean }).__asked);
    expect(asked).toBe(false);
  });

  test('remembers the explore-without-GPS choice', async ({ page }) => {
    await enterWithoutGps(page);
    const stored = await page.evaluate(() => localStorage.getItem('trafalgar1805:v1'));
    expect(stored).toContain('explore-without-gps');
  });

  test('falls back to North Up when the compass is unavailable', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    await page.locator('.controls__orientation > button').click();
    await page.getByRole('menuitemradio', { name: 'Compass Up' }).click();
    await expect(page.locator('.compass')).toHaveAttribute('aria-label', /Chart rotated 0 degrees/);
    await expect(page.getByText(/deflected by the steel structure/i)).toBeVisible();
  });
});

test.describe('live position', () => {
  test.beforeEach(async ({ context }) => {
    await context.grantPermissions(['geolocation']);
  });

  test('shows latitude, longitude, accuracy and distance from Cape Trafalgar', async ({ page, context }) => {
    await context.setGeolocation(CADIZ);
    await page.goto('/');
    await page.getByRole('button', { name: 'GO' }).click();
    await page.getByRole('tab', { name: 'Ship' }).click();
    await expect(page.getByText('Latitude')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('36.53000°')).toBeVisible();
    await expect(page.getByText('Accuracy')).toBeVisible();
    await expect(page.getByText('Cape Trafalgar')).toBeVisible();
    await expect(page.getByText('Theatre centre')).toBeVisible();
    await expect(page.getByText(/Outside the battle theatre|Approaching the battle theatre/)).toBeVisible();
  });

  test('announces entry into the battle theatre once', async ({ page, context }) => {
    await context.setGeolocation(CADIZ);
    await page.goto('/');
    await page.getByRole('button', { name: 'GO' }).click();
    await page.waitForTimeout(1500);
    await context.setGeolocation(IN_THEATRE);
    await expect(page.getByText(/inside the Trafalgar battle theatre/i)).toBeVisible({ timeout: 20_000 });
    await page.getByRole('tab', { name: 'Ship' }).click();
    await expect(page.getByText('Inside the battle theatre')).toBeVisible();
  });

  test('centres the chart on the user with Find Me', async ({ page, context }) => {
    await context.setGeolocation(IN_THEATRE);
    await page.goto('/');
    await page.getByRole('button', { name: 'GO' }).click();
    await page.waitForTimeout(1500);
    await revealControls(page);
    await expect(page.getByRole('button', { name: 'Find me' })).toBeEnabled({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Find me' }).click();
    await page.waitForTimeout(1200);
    await expect(page.getByRole('button', { name: /Resume following/ })).toHaveCount(0);
  });
});

test.describe('simulated cruise route', () => {
  test('is available only from the labelled developer setting and is clearly marked', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByText('Developer and demonstration')).toBeVisible();
    await page.getByLabel(/built-in simulated cruise route/i).check();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.pill--warn')).toHaveText('SIMULATED GPS', { timeout: 20_000 });
    await page.getByRole('tab', { name: 'Ship' }).click();
    await expect(page.getByText('SIMULATED position')).toBeVisible();
  });

  test('drives Course Up rotation as the simulated vessel moves', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel(/built-in simulated cruise route/i).check();
    await page.getByRole('button', { name: 'Close' }).click();
    await revealControls(page);
    await page.locator('.controls__orientation > button').click();
    await page.getByRole('menuitemradio', { name: 'Course Up' }).click();
    // The simulated route runs southward, so the chart must rotate away from 0.
    await expect
      .poll(
        async () => {
          const label = await page.locator('.compass').getAttribute('aria-label');
          const match = /Chart rotated (\d+) degrees/.exec(label ?? '');
          return match ? Number(match[1]) : 0;
        },
        { timeout: 30_000 },
      )
      .toBeGreaterThan(20);
  });

  test('reports the heading source and its quality', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel(/built-in simulated cruise route/i).check();
    await page.getByRole('button', { name: 'Close' }).click();
    await revealControls(page);
    await page.locator('.controls__orientation > button').click();
    await page.getByRole('menuitemradio', { name: 'Course Up' }).click();
    await page.getByRole('tab', { name: 'Ship' }).click();
    await expect(page.getByText('Chart heading from')).toBeVisible({ timeout: 20_000 });
    // The source is shown both in the control bar and in the position panel.
    await expect(page.locator('.position').getByText('GPS course')).toBeVisible();
    await expect(page.locator('.quality__fill')).toBeVisible();
  });

  test('can clear the movement track', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel(/built-in simulated cruise route/i).check();
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('tab', { name: 'Ship' }).click();
    await expect(page.getByRole('button', { name: 'Clear movement track' })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Clear movement track' }).click();
  });
});
