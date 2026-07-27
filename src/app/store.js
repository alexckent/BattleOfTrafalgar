import { useCallback, useSyncExternalStore } from 'react';
export const DEFAULT_SETTINGS = {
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
export const DEFAULT_PREFERENCES = {
    locationChoice: 'not-asked',
    compassChoice: 'not-asked',
    seenWelcome: false,
    lastOfflineVerification: null,
};
const STORAGE_KEY = 'trafalgar1805:v1';
function loadPersisted() {
    if (typeof localStorage === 'undefined')
        return { settings: {}, preferences: {} };
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw)
            return { settings: {}, preferences: {} };
        const parsed = JSON.parse(raw);
        return { settings: parsed.settings ?? {}, preferences: parsed.preferences ?? {} };
    }
    catch {
        return { settings: {}, preferences: {} };
    }
}
function systemPreferences() {
    if (typeof matchMedia !== 'function')
        return {};
    return {
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        highContrast: matchMedia('(prefers-contrast: more)').matches,
    };
}
const persisted = loadPersisted();
export const initialAppState = {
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
class Store {
    state;
    listeners = new Set();
    constructor(state) {
        this.state = state;
    }
    getState = () => this.state;
    setState = (patch) => {
        const next = typeof patch === 'function' ? patch(this.state) : patch;
        let changed = false;
        for (const key of Object.keys(next)) {
            if (!Object.is(this.state[key], next[key])) {
                changed = true;
                break;
            }
        }
        if (!changed)
            return;
        this.state = { ...this.state, ...next };
        for (const l of this.listeners)
            l();
    };
    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };
}
export const appStore = new Store(initialAppState);
let persistTimer = null;
appStore.subscribe(() => {
    if (typeof localStorage === 'undefined')
        return;
    if (persistTimer)
        clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
        const { settings, preferences } = appStore.getState();
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, preferences }));
        }
        catch {
            // Private browsing or a full quota: preferences simply are not remembered.
        }
    }, 250);
});
export function useAppState(selector) {
    const getSnapshot = useCallback(() => selector(appStore.getState()), [selector]);
    return useSyncExternalStore(appStore.subscribe, getSnapshot, getSnapshot);
}
export const setAppState = appStore.setState;
export const getAppState = appStore.getState;
export function updateSettings(patch) {
    appStore.setState((s) => ({ settings: { ...s.settings, ...patch } }));
}
export function updatePreferences(patch) {
    appStore.setState((s) => ({ preferences: { ...s.preferences, ...patch } }));
}
export function showToast(text, tone = 'info') {
    appStore.setState({ toast: { id: `${Date.now()}-${text.length}`, text, tone } });
}
export function clearToast() {
    appStore.setState({ toast: null });
}
/** Wipes every locally stored preference. Used by the "safe reset" control. */
export function resetLocalSettings() {
    try {
        localStorage.removeItem(STORAGE_KEY);
    }
    catch {
        // ignore
    }
    appStore.setState({ settings: { ...DEFAULT_SETTINGS }, preferences: { ...DEFAULT_PREFERENCES } });
}
