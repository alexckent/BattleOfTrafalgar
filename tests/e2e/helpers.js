export const BATTLE_DATE = '1805-10-21';
export function battleMs(hhmm) {
    return Date.parse(`${BATTLE_DATE}T${hhmm}:00Z`);
}
/** Dismiss the welcome screen without asking for any permission. */
export async function enterWithoutGps(page) {
    await page.goto('/');
    await page.getByRole('button', { name: /Explore without GPS/i }).click();
    await page.locator('[data-testid="app-root"]').waitFor();
    await page.locator('canvas').waitFor();
}
/** Move the timeline to an exact historical time. */
export async function seekTo(page, hhmm) {
    await revealControls(page);
    await page.locator('.scrubber__input').evaluate((el, value) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        setter?.call(el, String(value));
        el.dispatchEvent(new Event('change', { bubbles: true }));
    }, battleMs(hhmm));
    await page.waitForTimeout(350);
}
export async function revealControls(page) {
    if (await page.locator('.controls--hidden').count()) {
        await page.locator('.hud').click();
        await page.waitForTimeout(200);
    }
}
export async function shownTime(page) {
    await revealControls(page);
    return (await page.locator('.controls__time').textContent())?.trim() ?? '';
}
/** Pause playback so a test is not racing the clock. */
export async function pause(page) {
    await revealControls(page);
    const pauseButton = page.getByRole('button', { name: 'Pause playback' });
    if (await pauseButton.count())
        await pauseButton.click();
}
/** A two-finger pinch, using two synthetic pointers over the chart. */
export async function pinch(page, scale) {
    const box = await page.locator('canvas').boundingBox();
    if (!box)
        throw new Error('canvas has no box');
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const start = 60;
    const end = start * scale;
    await page.evaluate(({ cx, cy, start, end }) => {
        const canvas = document.querySelector('canvas');
        const send = (type, id, x, y) => {
            canvas.dispatchEvent(new PointerEvent(type, {
                pointerId: id,
                clientX: x,
                clientY: y,
                bubbles: true,
                cancelable: true,
                pointerType: 'touch',
                isPrimary: id === 1,
            }));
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
    }, { cx, cy, start, end });
    await page.waitForTimeout(400);
}
export async function scaleBarLabel(page) {
    return (await page.locator('.scalebar__label').textContent())?.trim() ?? '';
}
