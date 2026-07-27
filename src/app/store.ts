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
  showGrid: boolean;
  showUncertainty: boolean;
  showAllLabels: boolean;
  showProjectedTrack: boolean;
  showUserTrack: boolean;
  effectsDensity: 'low' | 'medium' | 'high';
  lowPower: boolean;
  reducedMotion: boolean;
  colourBlindMode: boolean;
  highContrast: boolean;
  soundEnabled: boolean;
  muted: boolean;
  diagnostics: boolean;
  simulatedGps: boolean;
  showAftermath: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  autoHideDelayMs: 4000,
  controlsPinned: false,
  showGrid: true,
  showUncertainty: false,
  showAllLabels: false,
  showProjectedTrack: false,
  showUserTrack: true,
  effectsDensity: 'medium',
  lowPower: false,
  reducedMotion: false,
  colourBlindMode: false,
  highContrast: false,
  soundEnabled: false,
  muted: true,
  diagnostics: false,
  simulatedGps: false,
  showAftermath: false,
};

export interface Preferences {
  /** Remembered so the welcome screen does not nag on every launch. */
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
export type Screen = 'welcome' | 'map' | 'help' | 'credits' | 'offline' | 'settings' | 'diagnostics';

export interface FollowMode {
  kind: 'none' | 'user' | 'ship';
  shipId: string | null;
}

export interface AppState {
  screen: Screen;
  previousScreen: Screen;
  selectedShipId: string | null;
  panelOpen: boolean;
  panelTab: PanelTab;
  panelWidth: number;
  follow: FollowMode;
  previousFollow: FollowMode;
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

const STORAGE_KEY = 'trafalgar1805:v1';

function loadPersisted(): { settings: Partial<Settings>; preferences: Partial<Preferences> } {
  if (typeof localStorage === 'undefined') return { settings: {}, preferences: {} };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { settings: {}, preferences: {} };
    const parsed = JSON.parse(raw) as { settings?: Partial<Settings>; preferences?: Partial<Preferences> };
    return { settings: parsed.settings ?? {}, preferences: parsed.preferences ?? {} };
  } catch {
    return { settings: {}, preferences: {} };
  }
}

function systemPreferences(): Partial<Settings> {
  if (typeof matchMedia !== 'function') return {};
  return {
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    highContrast: matchMedia('(prefers-contrast: more)').matches,
  };
}

const persisted = loadPersisted();

export const initialAppState: AppState = {
  screen: 'welcome',
  previousScreen: 'welcome',
  selectedShipId: null,
  panelOpen: true,
  panelTab: 'dispatches',
  panelWidth: 340,
  follow: { kind: 'none', shipId: null },
  previousFollow: { kind: 'none', shipId: null },
  orientationMode: 'north-up',
  manualRotationDeg: 0,
  settings: { ...DEFAULT_SETTINGS, ...systemPreferences(), ...persisted.settings },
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, preferences }));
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
  } catch {
    // ignore
  }
  appStore.setState({ settings: { ...DEFAULT_SETTINGS }, preferences: { ...DEFAULT_PREFERENCES } });
}
