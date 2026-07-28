import type { Page } from '@playwright/test';

export const BATTLE_DATE = '1805-10-21';

export function battleMs(hhmm: string): number {
  return Date.parse(`${BATTLE_DATE}T${hhmm}:00Z`);
}

/**
 * Enter the map with no position.
 *
 * There is one way in — GO — and it asks the browser for a position. Clearing
 * the permission first makes the browser refuse, which is the no-fix path a
 * user gets when they decline the prompt.
 */
export async function enterWithoutGps(page: Page, options: { furniture?: boolean } = {}): Promise<void> {
  await page.context().clearPermissions();
  /*
   * The compass rose and the scale bar are off by default — the chart gets the
   * screen — so a test that needs to read them asks for them up front, through
   * the same stored settings the Settings screen writes.
   */
  if (options.furniture) {
    await page.addInitScript(() => {
      localStorage.setItem(
        'trafalgar1805:v2',
        JSON.stringify({ settings: { showCompass: true, showScaleBar: true } }),
      );
    });
  }
  await page.goto('/');
  await page.getByRole('button', { name: 'GO' }).click();
  await page.locator('[data-testid="app-root"]').waitFor();
  await page.locator('canvas').waitFor();
}

/** Move the timeline to an exact historical time. */
export async function seekTo(page: Page, hhmm: string): Promise<void> {
  await revealControls(page);
  await page.locator('.scrubber__input').evaluate((el, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, String(value));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, battleMs(hhmm));
  await page.waitForTimeout(350);
}

/**
 * The ☰ menu.
 *
 * Deliberately the one in the persistent top-right HUD rather than the copy on
 * the control bar, so opening the menu never depends on the bar being up.
 */
export async function openMenu(page: Page): Promise<void> {
  await page.locator('.app__topright button[aria-label="Menu"]').click();
  await page.getByRole('dialog', { name: 'Menu' }).waitFor();
}

/** Open the menu and press one of its buttons. */
export async function menuAction(page: Page, name: string | RegExp): Promise<void> {
  await openMenu(page);
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name }).click();
}

/** Open the menu and choose an orientation mode. */
export async function setOrientation(page: Page, label: string): Promise<void> {
  await openMenu(page);
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('radio', { name: label }).check();
  await page.getByRole('button', { name: 'Close the menu' }).click();
}

/** The orientation currently chosen in the menu. */
export async function currentOrientation(page: Page): Promise<string> {
  await openMenu(page);
  const menu = page.getByRole('dialog', { name: 'Menu' });
  const checked = menu.getByRole('radio', { checked: true });
  const labels = await checked.evaluateAll((nodes) =>
    nodes
      .filter((n) => (n as HTMLInputElement).name === 'orientation-mode')
      .map((n) => n.closest('label')?.textContent?.trim() ?? ''),
  );
  await page.getByRole('button', { name: 'Close the menu' }).click();
  return labels[0] ?? '';
}

/**
 * Bring the control bar up and wait until it really is up.
 *
 * The bar hides itself again after a few seconds, so checking once and moving
 * on races the timer: an action a moment later could find it gone. This keeps
 * asking until it is visible.
 */
export async function revealControls(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if ((await page.locator('.controls--hidden').count()) === 0) return;
    await page.locator('.hud').click();
    await page.waitForTimeout(150);
  }
  await page.locator('.controls:not(.controls--hidden)').waitFor({ timeout: 5000 });
}

/**
 * A tap on open water, clear of the chart furniture.
 *
 * The top-left corner carries the compass rose and the scale bar, which
 * intercept the pointer, so a tap meant for the sea is aimed at the middle of
 * the canvas instead.
 */
export async function tapChart(page: Page): Promise<void> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('canvas has no box');
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.45);
}

/**
 * Make sure the whole side panel is showing.
 *
 * There are no tabs any more: the panel is a column of collapsible sections,
 * and in portrait it opens as a shallow drawer with the tally alone until it is
 * asked for a second time.
 */
export async function openPanel(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await page.getByRole('region', { name: 'Battle Dispatches' }).count()) return;
    await page
      .getByRole('button', { name: /Open the .*panel|Expand the panel|Open the fleet strength drawer/i })
      .first()
      .click();
    await page.waitForTimeout(250);
  }
}

/** Open the panel and expand one of its sections. */
export async function openPanelSection(page: Page, name: string | RegExp): Promise<void> {
  await openPanel(page);
  const section = page.getByRole('region', { name });
  const toggle = section.getByRole('button', { expanded: false });
  if (await toggle.count()) await toggle.first().click();
}

export async function shownTime(page: Page): Promise<string> {
  await revealControls(page);
  return (await page.locator('.controls__time').textContent())?.trim() ?? '';
}

/** Pause playback so a test is not racing the clock. */
export async function pause(page: Page): Promise<void> {
  await revealControls(page);
  const pauseButton = page.getByRole('button', { name: 'Pause playback' });
  if (await pauseButton.count()) await pauseButton.click();
}

/** A two-finger pinch, using two synthetic pointers over the chart. */
export async function pinch(page: Page, scale: number): Promise<void> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('canvas has no box');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const start = 60;
  const end = start * scale;
  await page.evaluate(
    ({ cx, cy, start, end }) => {
      const canvas = document.querySelector('canvas')!;
      const send = (type: string, id: number, x: number, y: number): void => {
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: id,
            clientX: x,
            clientY: y,
            bubbles: true,
            cancelable: true,
            pointerType: 'touch',
            isPrimary: id === 1,
          }),
        );
      };
      send('pointerdown', 1, cx - start, cy);
      send('pointerdown', 2, cx + start, cy);
      const steps = 10;
      for (let i = 1; i <= steps; i += 1) {
        const d = start + ((end - start) * i) / steps;
        send('pointermove', 1, cx - d, cy);
        send('pointermove', 2, cx + d, cy);
      }
      send('pointerup', 1, cx - end, cy);
      send('pointerup', 2, cx + end, cy);
    },
    { cx, cy, start, end },
  );
  await page.waitForTimeout(400);
}

/** The scale bar's distance in metres, for comparing how far the chart is zoomed. */
export async function scaleBarMetres(page: Page): Promise<number> {
  const label = await scaleBarLabel(page);
  const m = /^([\d.]+)\s*(km|m)/.exec(label);
  if (!m) throw new Error(`unreadable scale bar: ${label}`);
  return Number(m[1]) * (m[2] === 'km' ? 1000 : 1);
}

export async function scaleBarLabel(page: Page): Promise<string> {
  return (await page.locator('.scalebar__label').textContent())?.trim() ?? '';
}
