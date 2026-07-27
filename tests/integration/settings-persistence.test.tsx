import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Settings persistence.
 *
 * Version 1 stored the whole settings object, which froze the defaults in force
 * the first time anything was touched into that device's storage. A later change
 * of default then never reached anyone who had used the app before — fleet
 * strength shipped off, was changed to on, and stayed off for everybody who had
 * already been here. Only deliberate changes are stored now.
 *
 * The store reads localStorage once, at module load, so each case here starts
 * from a fresh module registry with the storage already arranged.
 */

const KEY = 'trafalgar1805:v2';
const LEGACY = 'trafalgar1805:v1';

/** The store reads storage at module load, so each case needs a fresh copy. */
async function freshStore() {
  vi.resetModules();
  return import('@/app/store');
}

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

describe('what gets written', () => {
  it('stores only the settings that differ from the defaults', async () => {
    const { updateSettings, DEFAULT_SETTINGS } = await freshStore();
    updateSettings({ showGrid: !DEFAULT_SETTINGS.showGrid });
    await new Promise((r) => setTimeout(r, 400));
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { settings: Record<string, unknown> };
    expect(Object.keys(stored.settings)).toEqual(['showGrid']);
    expect(stored.settings.showGrid).toBe(!DEFAULT_SETTINGS.showGrid);
  });

  it('drops a setting from storage again when it is put back to the default', async () => {
    const { updateSettings, DEFAULT_SETTINGS } = await freshStore();
    updateSettings({ showGrid: !DEFAULT_SETTINGS.showGrid });
    await new Promise((r) => setTimeout(r, 400));
    updateSettings({ showGrid: DEFAULT_SETTINGS.showGrid });
    await new Promise((r) => setTimeout(r, 400));
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { settings: Record<string, unknown> };
    expect(stored.settings).toEqual({});
  });
});

describe('what gets read', () => {
  it('follows a changed default for a setting the user never touched', async () => {
    // A device that has been here before and changed one unrelated thing.
    localStorage.setItem(KEY, JSON.stringify({ settings: { showGrid: false }, preferences: {} }));
    const { getAppState, DEFAULT_SETTINGS } = await freshStore();
    const settings = getAppState().settings;
    expect(settings.showGrid).toBe(false);
    // Everything else, including the panels, comes from the current defaults.
    expect(settings.showFleetStrength).toBe(DEFAULT_SETTINGS.showFleetStrength);
    expect(settings.soundEnabled).toBe(DEFAULT_SETTINGS.soundEnabled);
  });

  it('keeps a deliberate choice that happens to differ from the default', async () => {
    localStorage.setItem(KEY, JSON.stringify({ settings: { showFleetStrength: false }, preferences: {} }));
    const { getAppState } = await freshStore();
    expect(getAppState().settings.showFleetStrength).toBe(false);
  });
});

describe('migrating from version 1', () => {
  it('carries the preferences over and discards the stale settings snapshot', async () => {
    localStorage.setItem(
      LEGACY,
      JSON.stringify({
        // A full v1 snapshot: old defaults indistinguishable from real choices.
        settings: { showFleetStrength: false, soundEnabled: false, muted: true },
        preferences: { locationChoice: 'granted', seenWelcome: true, compassChoice: 'not-asked', lastOfflineVerification: null },
      }),
    );
    const { getAppState, DEFAULT_SETTINGS } = await freshStore();
    const state = getAppState();
    // The decisions survive.
    expect(state.preferences.seenWelcome).toBe(true);
    expect(state.preferences.locationChoice).toBe('granted');
    // The frozen defaults do not.
    expect(state.settings.showFleetStrength).toBe(DEFAULT_SETTINGS.showFleetStrength);
    expect(state.settings.soundEnabled).toBe(DEFAULT_SETTINGS.soundEnabled);
    expect(localStorage.getItem(LEGACY)).toBeNull();
  });
});
