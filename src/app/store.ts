import { useCallback, useSyncExternalStore } from 'react';
import type { OrientationMode } from '@/sensors/types';

/**
 * A very small observable store.
 *
 * The playback clock changes on every animation frame, so it is deliberately
 * kept out of React state: the renderer reads it directly, and only components
 * that select a coarse projection of it (the displayed minute, say) re-render.
 */

export type ThemeMode = 'chart' | 'high-contrast';

export interface Settings {
  autoHideDelayMs: number;
  controlsPinned: boolean;
  /** Run the battle round again when it reaches nightfall. */
  loopAtEnd: boolean;
  showGrid: boolean;
  showUncertainty: boolean;
  showAllLabels: boolean;
  showProjectedTrack: boolean;
  showUserTrack: boolean;
  /**
   * The pale line astern of every vessel.
   *
   * Off by default. It was drawn for every hull on the chart and read as a
   * grey thread tied to each stern rather than as disturbed water — and in the
   * one-to-two-knot airs of that morning a ship of the line left very little
   * wake to draw. Anyone who wants the sense of movement can have it back.
   */
  showWakes: boolean;
  effectsDensity: 'low' | 'medium' | 'high';
  /**
   * How far out the fine detail on a vessel survives.
   *
   * Yards, canvas, heel, the gunport ripple and the splinters are computed for
   * every hull whether or not they cover a pixel. This moves the zoom bands
   * over which each fades out, so a fast machine can keep them at a wider view
   * and a slow one can bring them in.
   */
  detailPreference: 'lean' | 'standard' | 'rich';
  lowPower: boolean;
  reducedMotion: boolean;
  colourBlindMode: boolean;
  highContrast: boolean;
  /**
   * One switch, not two. There used to be an `enabled` flag and a separate
   * `muted` flag, which meant four states for a thing with two.
   */
  soundEnabled: boolean;
  diagnostics: boolean;
  simulatedGps: boolean;
  showAftermath: boolean;
  /* On-screen furniture. Every one of these can be turned off. */
  showCompass: boolean;
  showScaleBar: boolean;
  showPlaceLabels: boolean;
  showLegend: boolean;
  showFleetStrength: boolean;
  /** A one-line flash of a new dispatch over the chart when the panel is shut. */
  showDispatchFlash: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  autoHideDelayMs: 4000,
  controlsPinned: false,
  loopAtEnd: true,
  showGrid: true,
  showUncertainty: false,
  showAllLabels: false,
  showProjectedTrack: false,
  showUserTrack: true,
  showWakes: false,
  effectsDensity: 'medium',
  detailPreference: 'standard',
  lowPower: false,
  reducedMotion: false,
  colourBlindMode: false,
  highContrast: false,
  soundEnabled: true,
  diagnostics: false,
  simulatedGps: false,
  showAftermath: false,
  showCompass: false,
  showScaleBar: false,
  showPlaceLabels: true,
  showLegend: false,
  showFleetStrength: true,
  showDispatchFlash: true,
};

export interface Preferences {
  /**
   * Remembered so the welcome screen does not nag on every launch.
   *
   * `explore-without-gps` is no longer produced — there is one way in now, and
   * the browser's own answer decides whether there is a position — but it is
   * still accepted so a device that stored it keeps its remembered choice.
   */
  locationChoice: 'not-asked' | 'granted' | 'denied' | 'explore-without-gps';
  compassChoice: 'not-asked' | 'granted' | 'denied';
  seenWelcome: boolean;
  lastOfflineVerification: string | null;
}

export const DEFAULT_PREFERENCES: Preferences = {
  locationChoice: 'not-asked',
  compassChoice: 'not-asked',
  seenWelcome: false,
  lastOfflineVerification: null,
};

export type PanelTab = 'dispatches' | 'ship';

/**
 * How much of the side panel is showing.
 *
 * Portrait has three states rather than two. `peek` is a shallow drawer with
 * the fleet-strength tally and nothing else, so the chart keeps most of a tall
 * screen; asking again gives `full`, which takes the screen and brings the
 * dispatches and the ship record with it. In landscape there is room for the
 * whole column at once, so `peek` and `full` look the same.
 */
export type PanelStage = 'closed' | 'peek' | 'full';

/** Which section of the side panel the reader has collapsed. */
export interface PanelSections {
  strength: boolean;
  ship: boolean;
  position: boolean;
  dispatches: boolean;
}
export type Screen = 'welcome' | 'map' | 'help' | 'credits' | 'offline' | 'settings' | 'diagnostics';

/**
 * How the chart moves itself.
 *
 * - `fit`    keeps the whole action on screen, re-fitting every few seconds.
 * - `fixed`  never moves the chart; the view is entirely yours.
 * - `action` follows the dispatches, closing in on the ships each one names.
 *
 * A pan, pinch or zoom always wins: automatic movement stands off for a few
 * seconds afterwards rather than snatching the chart back.
 */
export type ViewMode = 'fit' | 'fixed' | 'action';

export const VIEW_MODE_LABELS: Record<ViewMode, string> = {
  fit: 'Fit to battle',
  fixed: 'Fixed',
  action: 'Show action',
};

export const VIEW_MODE_HELP: Record<ViewMode, string> = {
  fit: 'Re-frames the whole action every few seconds.',
  fixed: 'The chart stays exactly where you leave it.',
  action: 'Closes in on the ships named by each new dispatch.',
};

export interface FollowMode {
  kind: 'none' | 'user' | 'ship';
  shipId: string | null;
}

export interface AppState {
  screen: Screen;
  previousScreen: Screen;
  selectedShipId: string | null;
  panelStage: PanelStage;
  panelSections: PanelSections;
  panelTab: PanelTab;
  panelWidth: number;
  follow: FollowMode;
  previousFollow: FollowMode;
  viewMode: ViewMode;
  orientationMode: OrientationMode;
  manualRotationDeg: number;
  settings: Settings;
  preferences: Preferences;
  controlsVisible: boolean;
  dispatchFilterShipId: string | null;
  dispatchCategoryFilter: string | null;
  shipSearch: string;
  shipNationFilter: Record<string, boolean>;
  shipStatusFilter: Record<string, boolean>;
  toast: { id: string; text: string; tone: 'info' | 'warn' } | null;
}

const STORAGE_KEY = 'trafalgar1805:v2';
const LEGACY_STORAGE_KEY = 'trafalgar1805:v1';

function systemPreferences(): Partial<Settings> {
  if (typeof matchMedia !== 'function') return {};
  return {
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    highContrast: matchMedia('(prefers-contrast: more)').matches,
  };
}

/** What a setting is worth when the user has expressed no opinion about it. */
function baselineSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...systemPreferences() };
}

/**
 * Only the settings the user has actually changed are stored.
 *
 * Version 1 wrote the whole settings object, so the defaults in force the first
 * time anything was touched were frozen into that device's storage — and a
 * later change of default never reached anyone who had used the app before.
 * Fleet strength was the case that showed it up: shipped off, changed to on,
 * and still off for everybody who had already been here.
 *
 * Storing the difference from the baseline instead means an untouched setting
 * follows the default for ever, and a system preference like reduced motion
 * keeps tracking the system rather than being frozen at whatever it was.
 */
function changedSettings(settings: Settings): Partial<Settings> {
  const baseline = baselineSettings();
  const out: Partial<Settings> = {};
  for (const key of Object.keys(settings) as (keyof Settings)[]) {
    if (settings[key] !== baseline[key]) (out[key] as Settings[keyof Settings]) = settings[key];
  }
  return out;
}

function loadPersisted(): { settings: Partial<Settings>; preferences: Partial<Preferences> } {
  if (typeof localStorage === 'undefined') return { settings: {}, preferences: {} };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { settings?: Partial<Settings>; preferences?: Partial<Preferences> };
      return { settings: parsed.settings ?? {}, preferences: parsed.preferences ?? {} };
    }
    /*
     * Migrating from version 1: its preferences are carried over, because they
     * record real decisions — whether location was allowed, whether the welcome
     * screen has been seen — but its settings are not, because they are a
     * snapshot of old defaults and cannot be told apart from deliberate
     * choices. One-off cost, paid once, so that defaults work from here on.
     */
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as { preferences?: Partial<Preferences> };
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      return { settings: {}, preferences: parsed.preferences ?? {} };
    }
    return { settings: {}, preferences: {} };
  } catch {
    return { settings: {}, preferences: {} };
  }
}

const persisted = loadPersisted();

export const initialAppState: AppState = {
  screen: 'welcome',
  previousScreen: 'welcome',
  selectedShipId: null,
  /*
   * `peek` rather than `full`: in landscape the column has room for everything
   * and shows it, and in portrait the app opens with the shallow drawer — the
   * tally and nothing more — so a tall screen keeps its chart.
   */
  panelStage: 'peek',
  panelSections: { strength: true, ship: true, position: true, dispatches: true },
  panelTab: 'dispatches',
  panelWidth: 340,
  follow: { kind: 'none', shipId: null },
  previousFollow: { kind: 'none', shipId: null },
  viewMode: 'fit',
  orientationMode: 'north-up',
  manualRotationDeg: 0,
  settings: { ...baselineSettings(), ...persisted.settings },
  preferences: { ...DEFAULT_PREFERENCES, ...persisted.preferences },
  controlsVisible: true,
  dispatchFilterShipId: null,
  dispatchCategoryFilter: null,
  shipSearch: '',
  shipNationFilter: { British: true, French: true, Spanish: true },
  shipStatusFilter: { active: true, damaged: true, disabled: true, captured: true, sunk: true, escaped: true },
  toast: null,
};

type Listener = () => void;

class Store<T extends object> {
  private listeners = new Set<Listener>();

  constructor(private state: T) {}

  getState = (): T => this.state;

  setState = (patch: Partial<T> | ((prev: T) => Partial<T>)): void => {
    const next = typeof patch === 'function' ? patch(this.state) : patch;
    let changed = false;
    for (const key of Object.keys(next) as (keyof T)[]) {
      if (!Object.is(this.state[key], next[key])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.state = { ...this.state, ...next };
    for (const l of this.listeners) l();
  };

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
}

export const appStore = new Store<AppState>(initialAppState);

let persistTimer: ReturnType<typeof setTimeout> | null = null;
appStore.subscribe(() => {
  if (typeof localStorage === 'undefined') return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    const { settings, preferences } = appStore.getState();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings: changedSettings(settings), preferences }));
    } catch {
      // Private browsing or a full quota: preferences simply are not remembered.
    }
  }, 250);
});

export function useAppState<S>(selector: (state: AppState) => S): S {
  const getSnapshot = useCallback(() => selector(appStore.getState()), [selector]);
  return useSyncExternalStore(appStore.subscribe, getSnapshot, getSnapshot);
}

export const setAppState = appStore.setState;
export const getAppState = appStore.getState;

export function updateSettings(patch: Partial<Settings>): void {
  appStore.setState((s) => ({ settings: { ...s.settings, ...patch } }));
}

export function updatePreferences(patch: Partial<Preferences>): void {
  appStore.setState((s) => ({ preferences: { ...s.preferences, ...patch } }));
}

export function showToast(text: string, tone: 'info' | 'warn' = 'info'): void {
  appStore.setState({ toast: { id: `${Date.now()}-${text.length}`, text, tone } });
}

export function clearToast(): void {
  appStore.setState({ toast: null });
}

/** Wipes every locally stored preference. Used by the "safe reset" control. */
export function resetLocalSettings(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // ignore
  }
  appStore.setState({ settings: baselineSettings(), preferences: { ...DEFAULT_PREFERENCES } });
}
