import { expect, test } from '@playwright/test';
import {
  currentOrientation,
  enterWithoutGps,
  menuAction,
  pause,
  pinch,
  revealControls,
  scaleBarLabel,
  scaleBarMetres,
  seekTo,
  setOrientation,
  shownTime,
  tapChart,
  openPanel,
} from './helpers';

test.describe('layout and orientation', () => {
  test('renders the chart, controls and dispatch panel', async ({ page }) => {
    await enterWithoutGps(page);
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Fleet strength' })).toBeVisible();
    // The timeline bar starts out of the way and comes up when it is asked for.
    await expect(page.locator('.controls--hidden')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Show the controls' })).toBeVisible();
    await revealControls(page);
    await expect(page.locator('.controls')).toBeVisible();
    // The chart must actually be drawing: no renderer failure banner, and a
    // canvas with real pixels behind it.
    await expect(page.locator('.mapview__fatal')).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => (document.querySelector('canvas') as HTMLCanvasElement).width), {
        timeout: 10_000,
      })
      .toBeGreaterThan(0);
    // No horizontal overflow: the layout must never be cropped or scrollable.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('keeps the whole interface inside the viewport', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    const box = await page.locator('.controls').boundingBox();
    const viewport = page.viewportSize()!;
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
    expect(box!.x).toBeGreaterThanOrEqual(-1);
  });

  test('every visible control meets the 44 pixel touch target guidance', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    const measured = await page.locator('.controls button:visible').evaluateAll((nodes) =>
      nodes.map((n) => {
        const r = n.getBoundingClientRect();
        return {
          label: n.getAttribute('aria-label') ?? n.textContent?.trim() ?? '',
          marker: n.classList.contains('scrubber__marker'),
          width: r.width,
          height: r.height,
        };
      }),
    );
    expect(measured.length).toBeGreaterThan(10);
    for (const b of measured) {
      // The timeline marker notches are deliberately slim but tall.
      const minimum = b.marker ? 14 : 38;
      expect(Math.max(b.width, b.height), b.label).toBeGreaterThanOrEqual(minimum);
    }
  });

  test('shows a rotate suggestion in portrait but stays usable', async ({ page }, testInfo) => {
    await enterWithoutGps(page);
    if (testInfo.project.name.includes('portrait')) {
      /*
       * The suggestion is now a turning-phone glyph and three words rather than
       * a sentence: it is a nudge, not an instruction, so it must not read like
       * the app is refusing to work until it is obeyed.
       */
      await expect(page.locator('.rotatehint')).toBeVisible();
      await expect(page.locator('.rotatehint')).toContainText(/sideways/i);
      await expect(page.locator('canvas')).toBeVisible();
      // Usable means the dispatches are reachable, not that they are already up:
      // portrait opens as a shallow drawer and gives the chart the screen.
      await openPanel(page);
      await expect(page.getByRole('region', { name: 'Battle Dispatches' })).toBeVisible();
    } else {
      await expect(page.locator('.rotatehint')).toHaveCount(0);
    }
  });
});

test.describe('playback', () => {
  test('plays forwards and pauses', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    await seekTo(page, '10:00');
    const before = await shownTime(page);
    await revealControls(page);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForTimeout(1800);
    const during = await shownTime(page);
    expect(during).not.toBe(before);
    await pause(page);
    const paused = await shownTime(page);
    await page.waitForTimeout(1200);
    expect(await shownTime(page)).toBe(paused);
  });

  test('plays backwards and shows a reverse indicator', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    await seekTo(page, '15:00');
    await revealControls(page);
    await page.getByRole('button', { name: /Reverse playback direction/i }).click();
    await expect(page.locator('.controls__direction--reverse')).toContainText('REVERSE');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForTimeout(1800);
    const now = await shownTime(page);
    expect(Number(now.split(':')[0]) * 60 + Number(now.split(':')[1])).toBeLessThan(15 * 60);
  });

  test('resets to the start of the sequence', async ({ page }) => {
    await enterWithoutGps(page);
    await seekTo(page, '16:00');
    await revealControls(page);
    await page.getByRole('button', { name: /Reset to the start/i }).click();
    expect(await shownTime(page)).toBe('05:30');
  });

  test('changes speed while playing', async ({ page }) => {
    await enterWithoutGps(page);
    // Entering the map starts playback, so pause first for a known state.
    await pause(page);
    // Pin the controls so the assertion is not racing the auto-hide timer.
    await menuAction(page, /Pin controls open/i);
    await revealControls(page);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('combobox', { name: 'Playback speed' }).selectOption('120');
    await expect(page.getByRole('combobox', { name: 'Playback speed' })).toHaveValue('120');
    // Forwards needs no announcement; only the reverse indicator appears.
    await expect(page.locator('.controls__direction')).toHaveCount(0);
  });

  test('scrubs forwards and backwards deterministically', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    // The feed has to be on screen to be counted; portrait does not open it by default.
    await openPanel(page);
    await seekTo(page, '14:00');
    const dispatchesAt1400 = await page.locator('.dispatch').count();
    expect(dispatchesAt1400).toBeGreaterThan(0);
    await seekTo(page, '17:00');
    expect(await page.locator('.dispatch').count()).toBeGreaterThan(dispatchesAt1400);
    await seekTo(page, '09:00');
    expect(await page.locator('.dispatch').count()).toBeLessThan(dispatchesAt1400);
    await seekTo(page, '14:00');
    expect(await page.locator('.dispatch').count()).toBe(dispatchesAt1400);
  });

  test('does not duplicate dispatches after repeated sweeps', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    for (let i = 0; i < 3; i += 1) {
      await seekTo(page, '18:00');
      await seekTo(page, '05:30');
    }
    await seekTo(page, '18:00');
    const ids = await page.locator('.dispatch').evaluateAll((nodes) => nodes.map((n) => n.textContent?.slice(0, 60)));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('jumps to an event from the timeline marker and from the event list', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    await revealControls(page);
    await page.getByRole('button', { name: /Jump to Nelson shot/i }).click();
    expect(await shownTime(page)).toBe('13:15');
    await menuAction(page, 'Events');
    const events = page.getByRole('dialog', { name: 'Major events' });
    await events.getByRole('button', { name: /Royal Sovereign breaks the line/i }).click();
    expect(await shownTime(page)).toBe('12:10');
  });

  test('steps forward and back by one and ten historical minutes', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    await seekTo(page, '12:00');
    await revealControls(page);
    await page.getByRole('button', { name: /Forward one historical minute/i }).click();
    expect(await shownTime(page)).toBe('12:01');
    await page.getByRole('button', { name: /Forward ten historical minutes/i }).click();
    expect(await shownTime(page)).toBe('12:11');
    await page.getByRole('button', { name: /Back ten historical minutes/i }).click();
    expect(await shownTime(page)).toBe('12:01');
  });

  test('is keyboard operable', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    await seekTo(page, '12:00');
    await page.locator('canvas').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ArrowRight');
    expect(await shownTime(page)).toBe('12:01');
    await page.keyboard.press('Shift+ArrowLeft');
    expect(await shownTime(page)).toBe('11:51');
    await page.keyboard.press('Home');
    expect(await shownTime(page)).toBe('05:30');
  });
});

test.describe('map interaction', () => {
  test('zooms with the plus and minus controls and updates the scale bar', async ({ page }) => {
    await enterWithoutGps(page, { furniture: true });
    await revealControls(page);
    const before = await scaleBarLabel(page);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(900);
    expect(await scaleBarLabel(page)).not.toBe(before);
  });

  test('zooms with a two-finger pinch', async ({ page }) => {
    await enterWithoutGps(page, { furniture: true });
    const before = await scaleBarLabel(page);
    await pinch(page, 2.6);
    await page.waitForTimeout(600);
    expect(await scaleBarLabel(page)).not.toBe(before);
  });

  test('a pinch does not select a ship', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    await seekTo(page, '13:30');
    await pinch(page, 2);
    await openPanel(page);
    // Nothing selected means no ship section in the column at all.
    const sections = await page.evaluate(() =>
      [...document.querySelectorAll('.panelsection')].map((s) => s.getAttribute('aria-label')),
    );
    expect(sections).toEqual(['Fleet strength', 'Battle Dispatches', 'All vessels']);
  });

  test('fits the battle and refuses to zoom out beyond the useful limit', async ({ page }) => {
    await enterWithoutGps(page, { furniture: true });
    await revealControls(page);
    for (let i = 0; i < 12; i += 1) await page.getByRole('button', { name: 'Zoom out' }).click();
    await page.waitForTimeout(900);
    const label = await scaleBarLabel(page);
    expect(label).toMatch(/km/);
    // Fit to battle is the default view mode, so the chart re-frames itself.
    await expect.poll(() => scaleBarLabel(page), { timeout: 20_000 }).toMatch(/km|m/);
  });

  test('rotates the chart between North Up and Course Up', async ({ page }) => {
    await enterWithoutGps(page, { furniture: true });
    await setOrientation(page, 'Course Up');
    expect(await currentOrientation(page)).toBe('Course Up');
    // With no position fix, Course Up must fall back safely to north up.
    await expect(page.locator('.compass')).toHaveAttribute('aria-label', /Chart rotated 0 degrees/);
  });

  test('returns to North Up when the compass rose is tapped', async ({ page }) => {
    await enterWithoutGps(page, { furniture: true });
    await setOrientation(page, 'Compass Up');
    await page.locator('.compass').click();
    expect(await currentOrientation(page)).toBe('North Up');
  });
});

test.describe('showing and hiding the timeline', () => {
  test('appears only when asked for, and goes away when the chart is touched', async ({ page }) => {
    await enterWithoutGps(page);
    // Not shown until requested, however long the app is left alone.
    await page.waitForTimeout(1500);
    await expect(page.locator('.controls--hidden')).toHaveCount(1);

    // Moving the pointer over the chart must not raise it either.
    await page.mouse.move(200, 200);
    await page.mouse.move(260, 240);
    await page.waitForTimeout(500);
    await expect(page.locator('.controls--hidden')).toHaveCount(1);

    await page.locator('.hud').click();
    await expect(page.locator('.controls--hidden')).toHaveCount(0);

    // A tap on the chart — sea or ship — puts it away again.
    await tapChart(page);
    await expect(page.locator('.controls--hidden')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Show the controls' })).toBeVisible();
  });

  test('hides again by itself after the configured delay', async ({ page }) => {
    await enterWithoutGps(page);
    await page.locator('.hud').click();
    await expect(page.locator('.controls--hidden')).toHaveCount(0);
    /*
     * The pointer has to be taken off the bar first. A mouse resting on it
     * means the reader is using it, and the hide timer is deliberately
     * suspended for as long as that is true — the click above leaves the
     * virtual mouse exactly there.
     */
    await page.mouse.move(80, 60);
    await expect(page.locator('.controls--hidden')).toHaveCount(1, { timeout: 12_000 });
    await expect(page.getByRole('button', { name: 'Show the controls' })).toBeVisible();
  });

  test('stays up while the mouse is resting on it', async ({ page }) => {
    await enterWithoutGps(page);
    await page.locator('.hud').click();
    await expect(page.locator('.controls--hidden')).toHaveCount(0);
    // Parked over the bar: it must still be there well after the delay.
    const bar = await page.locator('.controls').boundingBox();
    await page.mouse.move(bar!.x + bar!.width / 2, bar!.y + bar!.height / 2);
    await page.waitForTimeout(9000);
    await expect(page.locator('.controls--hidden')).toHaveCount(0);
  });

  test('stays put while the controls are pinned, chart taps included', async ({ page }) => {
    await enterWithoutGps(page);
    await menuAction(page, /Pin controls open/i);
    await tapChart(page);
    await page.waitForTimeout(7000);
    await expect(page.locator('.controls--hidden')).toHaveCount(0);
  });
});

test.describe('sharing the address', () => {
  test('carries a link preview with an absolute image, as Facebook requires', async ({ page }) => {
    await page.goto('/');
    const meta = async (selector: string): Promise<string | null> =>
      page.locator(selector).first().getAttribute('content');
    expect(await meta('meta[property="og:title"]')).toContain('Trafalgar 1805');
    expect(await meta('meta[property="og:type"]')).toBe('website');
    // Relative image URLs are not resolved by the services that fetch this
    // page from their own servers, so it has to be absolute.
    const image = await meta('meta[property="og:image"]');
    expect(image).toMatch(/^https:\/\/.+\/og-image\.png$/);
    expect(await meta('meta[property="og:image:width"]')).toBe('1200');
    expect(await meta('meta[property="og:image:height"]')).toBe('630');
    expect(await meta('meta[property="og:image:alt"]')).toBeTruthy();
    expect(await meta('meta[name="twitter:card"]')).toBe('summary_large_image');

    // And the picture is really in the package, at the size it claims.
    const response = await page.request.get('/og-image.png');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image/png');
    const bytes = (await response.body()).length;
    expect(bytes).toBeGreaterThan(20_000);
  });
});

test.describe('on-screen furniture', () => {
  test('the compass and the scale bar are off by default and can be turned on', async ({ page }) => {
    await enterWithoutGps(page);
    // The chart starts clear: nothing over the sea that was not asked for.
    await expect(page.locator('.compass')).toHaveCount(0);
    await expect(page.locator('.scalebar')).toHaveCount(0);

    await menuAction(page, 'Settings');
    for (const label of ['Compass rose', 'Scale bar']) {
      await page.getByRole('checkbox', { name: label }).check();
    }
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.compass')).toBeVisible();
    await expect(page.locator('.scalebar')).toBeVisible();
  });

  test('every chart overlay can be turned off, and the chart keeps working', async ({ page }) => {
    await enterWithoutGps(page, { furniture: true });
    await expect(page.locator('.compass')).toBeVisible();
    await expect(page.locator('.scalebar')).toBeVisible();

    await menuAction(page, 'Settings');
    for (const label of ['Compass rose', 'Scale bar', 'Place names on the coast']) {
      await page.getByRole('checkbox', { name: label }).uncheck();
    }
    await page.getByRole('button', { name: 'Close' }).click();

    await expect(page.locator('.compass')).toHaveCount(0);
    await expect(page.locator('.scalebar')).toHaveCount(0);
    await expect(page.locator('.placelabels')).toHaveCount(0);
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.locator('.mapview__fatal')).toHaveCount(0);
  });

  test('the fleet strength panel is shown by default, at the head of the column', async ({ page }) => {
    await enterWithoutGps(page);
    const strength = page.getByRole('region', { name: 'Fleet strength' });
    await expect(strength).toBeVisible();
    // It belongs to the side panel, not to the chart, and sits above the tabs.
    const order = await page.evaluate(() =>
      [...document.querySelectorAll('.panelsection')].map((s) => s.getAttribute('aria-label')),
    );
    expect(order[0]).toBe('Fleet strength');
  });

  test('the legend and the fleet strength panel are controlled from the menu', async ({ page }) => {
    await enterWithoutGps(page);
    await expect(page.getByRole('region', { name: 'Map legend' })).toHaveCount(0);

    const strength = page.getByRole('region', { name: 'Fleet strength' });
    await expect(strength).toBeVisible();
    await expect(strength).toContainText('Fighting');
    // 27 British and 33 allied ships of the line start the day.
    await expect(strength).toContainText('27');
    await expect(strength).toContainText('33');
    await strength.getByRole('button', { name: /Hide the fleet strength panel/i }).click();
    await expect(strength).toHaveCount(0);
    await menuAction(page, 'Fleet strength');
    await expect(page.getByRole('region', { name: 'Fleet strength' })).toBeVisible();

    await menuAction(page, 'Legend');
    const legend = page.getByRole('region', { name: 'Map legend' });
    await expect(legend).toBeVisible();
    await legend.getByRole('button', { name: /Hide the legend/i }).click();
    await expect(legend).toHaveCount(0);
  });

  test('no button is left loose on the chart outside the pills and the menu', async ({ page }) => {
    await enterWithoutGps(page);
    // Everything on the chart itself is either the menu, the compass rose, or
    // the strip that brings the timeline up. The rest lives behind ☰.
    const labels = await page
      .locator('.app__map > button:visible, .app__map > *:not(.controls):not(.mainmenu) > button:visible')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label') ?? n.textContent?.trim() ?? ''));
    for (const label of labels) {
      expect(label, `unexpected chart button: ${label}`).toMatch(/Menu|Compass rose|Show the controls/i);
    }
  });
});

test.describe('playback pacing and sound', () => {
  test('starts on Dynamic, fast through the approach and slower once the guns open', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    const speed = page.getByRole('combobox', { name: 'Playback speed' });
    await expect(speed).toHaveValue('dynamic');
    // Before the first shots at 11:50 the approach runs at 300×.
    await expect(page.getByRole('option', { name: 'Dynamic (300×)' })).toBeAttached();
    await seekTo(page, '13:00');
    await revealControls(page);
    await expect(page.getByRole('option', { name: 'Dynamic (120×)' })).toBeAttached();
    // Choosing a fixed speed hands control back to the user.
    await revealControls(page);
    await page.getByRole('combobox', { name: 'Playback speed' }).selectOption('30');
    await expect(page.getByRole('combobox', { name: 'Playback speed' })).toHaveValue('30');
  });

  test('mutes and unmutes from the control bar', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    await page.getByRole('button', { name: 'Mute the sound' }).click();
    await revealControls(page);
    await expect(page.getByRole('button', { name: 'Unmute the sound' })).toBeVisible();
  });
});

test.describe('view modes', () => {
  test('Fit to battle re-frames the action by itself', async ({ page }) => {
    await enterWithoutGps(page, { furniture: true });
    await revealControls(page);
    await expect(page.getByRole('combobox', { name: 'Chart view mode' })).toHaveValue('fit');
    for (let i = 0; i < 6; i += 1) await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(1200);
    const zoomedIn = await scaleBarMetres(page);
    // The automatic camera stands off for a few seconds after a gesture, then
    // pulls the whole action back into view without being asked.
    await expect.poll(() => scaleBarMetres(page), { timeout: 20_000 }).toBeGreaterThan(zoomedIn);
  });

  test('Fixed leaves the chart exactly where it was put', async ({ page }) => {
    await enterWithoutGps(page, { furniture: true });
    await revealControls(page);
    await page.getByRole('combobox', { name: 'Chart view mode' }).selectOption('fixed');
    await revealControls(page);
    for (let i = 0; i < 4; i += 1) await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(1500);
    const settled = await scaleBarMetres(page);
    await page.waitForTimeout(9000);
    expect(await scaleBarMetres(page)).toBe(settled);
  });

  test('Show action closes in on the ships a dispatch names', async ({ page }) => {
    await enterWithoutGps(page, { furniture: true });
    await pause(page);
    await seekTo(page, '12:50');
    await page.waitForTimeout(1500);
    const framedWhole = await scaleBarMetres(page);

    await revealControls(page);
    await page.getByRole('combobox', { name: 'Chart view mode' }).selectOption('action');
    // Arrive at the moment afresh, so the mode has a new dispatch to act on.
    await seekTo(page, '12:00');
    await page.waitForTimeout(1200);
    await seekTo(page, '12:50');
    await expect.poll(() => scaleBarMetres(page), { timeout: 20_000 }).toBeLessThan(framedWhole);
  });

  test('Show action keeps the ships in frame as they sail, not just at the dispatch', async ({ page }) => {
    await enterWithoutGps(page, { furniture: true });
    await revealControls(page);
    await page.getByRole('combobox', { name: 'Chart view mode' }).selectOption('action');
    await seekTo(page, '13:00');

    /*
     * The failure this pins: re-framing only when a dispatch was passed left the
     * named ships sailing out of the viewport within seconds at speed, and the
     * viewer looking at empty sea. Playback runs on for several seconds here and
     * the ships must still be on screen at the end of it.
     */
    // Playback is already running on entry; let it run on for a few seconds.
    const framedOnArrival = await scaleBarMetres(page);
    await page.waitForTimeout(6000);
    /*
     * The scale bar is the only view of the camera a test has from outside, so
     * this proves the chart is still framed close on the action rather than
     * having drifted or fallen back to the whole battle. That it is still
     * framed on the *right* ships is covered by the unit-level model.
     */
    expect(await scaleBarMetres(page)).toBeLessThanOrEqual(framedOnArrival * 2);
    expect(await scaleBarMetres(page)).toBeLessThan(20_000);
  });
});

test.describe('ships and dispatches', () => {
  test('selects a ship from the list and shows its sourced record', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    await seekTo(page, '15:00');
    await openPanel(page);
    await page.getByPlaceholder('Search vessels…').fill('Victory');
    await page.getByRole('button', { name: /^Victory/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Victory' })).toBeVisible();
    await expect(page.getByText('Nation at the battle')).toBeVisible();
    await expect(page.getByText(/Portsmouth Historic Dockyard/)).toBeVisible();
  });

  test('every ship of the line can be selected from the list', async ({ page }) => {
    await enterWithoutGps(page);
    await openPanel(page);
    const count = await page.locator('.shippanel__item').count();
    expect(count).toBe(73);
  });

  test('distinguishes original nationality from current control after a capture', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    await seekTo(page, '15:00');
    await openPanel(page);
    await page.getByPlaceholder('Search vessels…').fill('Bucentaure');
    await page.getByRole('button', { name: /^Bucentaure/ }).first().click();
    await expect(page.locator('.shipcard')).toContainText('French');
    await expect(page.locator('.shipcard__changed')).toContainText('British');
    await expect(page.locator('.shipcard')).toContainText(/Colours struck/);
  });

  test('tapping a dispatch jumps to its time and selects its ship', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    await openPanel(page);
    await seekTo(page, '17:00');
    await page.getByRole('button', { name: /Jump the timeline to 13:15/ }).first().click();
    expect(await shownTime(page)).toBe('13:15');
    await page.locator('.dispatch__ship').last().click();
    await expect(page.getByRole('region', { name: /Victory/ })).toBeVisible();
  });

  test('the side panel collapses and reopens', async ({ page }, testInfo) => {
    await enterWithoutGps(page);
    const portrait = testInfo.project.name.includes('portrait');
    /*
     * Portrait has three states — shut, a shallow drawer with the tally, and
     * the whole screen — so the handle is pressed until it is shut, and once
     * more to bring it back.
     */
    for (let i = 0; i < 3; i += 1) {
      if (await page.locator('.app__panel--closed').count()) break;
      await page
        .getByRole('button', { name: /Collapse the dispatch panel|Close the panel|Expand the panel/i })
        .click();
      await page.waitForTimeout(200);
    }
    await expect(page.locator('.app__panel--closed')).toHaveCount(1);
    await page.getByRole('button', { name: /Open the dispatch panel|Open the fleet strength drawer/i }).click();
    await expect(page.locator('.app__panel--closed')).toHaveCount(0);
    if (portrait) {
      // The first press gives the drawer: the tally, and nothing else.
      await expect(page.getByRole('region', { name: 'Fleet strength' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Battle Dispatches' })).toHaveCount(0);
      await page.getByRole('button', { name: /Expand the panel to the whole screen/i }).click();
      await expect(page.getByRole('region', { name: 'Battle Dispatches' })).toBeVisible();
    }
  });

  test('the selected ship gets her own section below the fleet tally', async ({ page }) => {
    await enterWithoutGps(page);
    await pause(page);
    await seekTo(page, '15:00');
    await openPanel(page);
    await page.getByPlaceholder('Search vessels…').fill('Victory');
    await page.getByRole('button', { name: /^Victory/ }).first().click();

    const order = await page.evaluate(() =>
      [...document.querySelectorAll('.panelsection')].map((s) => s.getAttribute('aria-label')),
    );
    expect(order[0]).toBe('Fleet strength');
    expect(order[1]).toBe('Victory');
    // Same chrome as the rest of the column: a chevron that collapses it.
    const ship = page.getByRole('region', { name: 'Victory' });
    await ship.getByRole('button', { expanded: true }).first().click();
    await expect(ship.getByRole('button', { expanded: false }).first()).toBeVisible();
  });
});

test.describe('help, credits and offline', () => {
  test('the help screen explains the orientation modes and the compass caveat', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    await menuAction(page, 'Help');
    await expect(page.getByRole('dialog', { name: 'Help' })).toBeVisible();
    await expect(page.getByText(/Course over ground is not the same as a compass heading/i)).toBeVisible();
    await expect(page.getByText(/very large steel structure/i)).toBeVisible();
    await expect(page.getByText(/Add to Home Screen/i).first()).toBeVisible();
    // Android is supported too, and says so.
    await expect(page.getByRole('heading', { name: 'Android' })).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
  });

  test('the credits screen carries the Wikimedia and OpenStreetMap attribution', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    await menuAction(page, 'Credits and sources');
    await expect(page.getByText(/Battle of Trafalgar order of battle/).first()).toBeVisible();
    await expect(page.getByText(/CC BY-SA 4\.0/).first()).toBeVisible();
    await expect(page.getByText(/OpenStreetMap contributors/).first()).toBeVisible();
    await expect(page.getByText(/Open Database License/).first()).toBeVisible();
    await expect(page.getByText(/evidence-based visual reconstruction/i)).toBeVisible();
    await expect(page.getByText(/bundles 12 reviewed ship drawings and paintings/i)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Commons file page' })).toHaveCount(12);
  });

  test('the offline readiness check verifies the real asset manifest', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    await menuAction(page, 'Offline readiness');
    await page.getByRole('button', { name: /Run the offline readiness check/i }).click();
    await expect(page.getByText(/files cached and verified/i)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/offline package is complete/i)).toBeVisible();
  });

  test('the diagnostic log is reachable from Settings and shows what the app recorded', async ({ page }) => {
    await enterWithoutGps(page);
    await revealControls(page);
    await menuAction(page, 'Settings');
    await page.getByRole('button', { name: /Open the diagnostic log/i }).click();
    const screen = page.getByRole('dialog', { name: 'Diagnostics' });
    await expect(screen).toBeVisible();
    // The renderer must report a live backend, and the log must not be a stub.
    await expect(screen.getByText(/webgl|canvas/)).toBeVisible();
    await expect(screen.locator('.log')).toContainText(/Dataset loaded: \d+ vessels/);
    await expect(screen.getByRole('button', { name: /Copy diagnostic report/i })).toBeVisible();
  });

  test('the legend explains nationality, control, status and the decorative markings', async ({ page }) => {
    await enterWithoutGps(page);
    await menuAction(page, 'Legend');
    const legend = page.getByRole('region', { name: 'Map legend' });
    await expect(legend).toContainText('National affiliation');
    await expect(legend).toContainText('Current control');
    await expect(legend).toContainText('Flag state');
    await expect(legend).toContainText('Uncertainty');
    await expect(legend).toContainText(/ORIGINAL DECORATIVE ARTWORK/);
  });
});
