import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '@/audio/engine';
import { Controls } from '@/components/Controls';
import { DispatchFeed } from '@/components/DispatchPanel';
import { MapView } from '@/components/MapView';
import { CompassRose, Legend, MinimalHud, PlaceLabels, PositionPanel, ScaleBar } from '@/components/Overlays';
import { CreditsScreen, DiagnosticsScreen, EventListScreen, HelpScreen, OfflineScreen, SettingsScreen, } from '@/components/Screens';
import { ShipPanel } from '@/components/ShipPanel';
import { Welcome } from '@/components/Welcome';
import { loadDataset } from '@/data/load';
import { distanceM } from '@/geo/geodesy';
import { TheatreEntryDetector } from '@/geo/geofence';
import { HeadingSmoother, selectHeading } from '@/geo/heading';
import { createProjection } from '@/geo/projection';
import { useGeolocation } from '@/gps/useGeolocation';
import { serviceWorkerStatus, subscribeServiceWorker } from '@/offline/register';
import { getPalette } from '@/render/palette';
import { worldToScreen } from '@/render/camera';
import { useDeviceOrientation } from '@/sensors/useDeviceOrientation';
import { PlaybackClock } from '@/sim/clock';
import { createFleetStateReconstructor } from '@/sim/state';
import { formatBattleTime } from '@/sim/timeline';
import { ErrorBoundary } from './ErrorBoundary';
import { logInfo } from './diagnostics';
import { useAutoHide, useOnlineStatus, useOrientationHint, useWakeLock } from './hooks';
import { clearToast, getAppState, setAppState, showToast, updatePreferences, updateSettings, useAppState, } from './store';
const APP_VERSION = '1.0.0';
const HEADING_SOURCE_LABEL = {
    'gps-course': 'GPS course',
    'derived-course': 'Calculated course',
    compass: 'Phone compass',
    manual: 'Manual rotation',
    none: 'North Up',
};
export default function App() {
    const [dataset, setDataset] = useState(null);
    const [loadError, setLoadError] = useState(null);
    useEffect(() => {
        let cancelled = false;
        loadDataset()
            .then((d) => {
            if (!cancelled) {
                setDataset(d);
                logInfo(`Dataset loaded: ${d.ships.length} vessels, ${d.timeline.events.length} events`);
            }
        })
            .catch((err) => {
            if (!cancelled)
                setLoadError(err instanceof Error ? err.message : String(err));
        });
        return () => {
            cancelled = true;
        };
    }, []);
    if (loadError) {
        return (_jsx("div", { className: "fatal", role: "alert", children: _jsxs("div", { className: "fatal__inner", children: [_jsx("h1", { children: "The battle data could not be loaded" }), _jsx("p", { className: "fatal__lead", children: loadError }), _jsx("p", { children: "This usually means the offline package is incomplete or damaged. Reload while you have a connection, or use the repair option on the Offline readiness screen." }), _jsx("button", { type: "button", className: "btn btn--primary", onClick: () => location.reload(), children: "Reload" })] }) }));
    }
    if (!dataset) {
        return (_jsxs("div", { className: "splash", role: "status", "aria-live": "polite", children: [_jsx("div", { className: "splash__mark", "aria-hidden": "true", children: _jsxs("svg", { viewBox: "0 0 120 120", width: "120", height: "120", children: [_jsx("circle", { cx: "60", cy: "60", r: "54", fill: "none", stroke: "#c9a24a", strokeWidth: "2", opacity: "0.7" }), _jsx("path", { d: "M60 14 L70 60 L60 74 L50 60 Z", fill: "#e4453a" }), _jsx("path", { d: "M60 106 L70 60 L60 46 L50 60 Z", fill: "#e8dcc0", opacity: "0.6" })] }) }), _jsx("p", { className: "splash__title", children: "Trafalgar 1805" }), _jsx("p", { className: "splash__sub", children: "Loading the chart and the order of battle\u2026" })] }));
    }
    return (_jsx(ErrorBoundary, { area: "battle map", children: _jsx(BattleApp, { dataset: dataset }) }));
}
function BattleApp({ dataset }) {
    const battle = dataset.timeline.battle;
    const projection = useMemo(() => createProjection(battle.geography.theatre.centre.lat, battle.geography.theatre.centre.lon), [battle]);
    const bounds = useMemo(() => ({ startMs: dataset.timeline.metadata.startMs, endMs: dataset.timeline.metadata.endMs }), [dataset]);
    const clockRef = useRef(null);
    if (!clockRef.current)
        clockRef.current = new PlaybackClock(bounds);
    const clock = clockRef.current;
    const reconstruct = useMemo(() => createFleetStateReconstructor(dataset.ships, dataset.timeline.events), [dataset]);
    /* --- clock subscription (coarse, for React) --- */
    const [clockState, setClockState] = useState(() => clock.get());
    useEffect(() => {
        clock.start();
        let raf = 0;
        const pump = () => {
            raf = requestAnimationFrame(pump);
            const s = clock.get();
            setClockState((prev) => 
            // Re-render only when the displayed minute or the transport changes.
            Math.floor(prev.timeMs / 15_000) === Math.floor(s.timeMs / 15_000) &&
                prev.playing === s.playing &&
                prev.speed === s.speed
                ? prev
                : s);
        };
        raf = requestAnimationFrame(pump);
        return () => {
            cancelAnimationFrame(raf);
            clock.stop();
        };
    }, [clock]);
    const timeMs = clockState.timeMs;
    const fleet = useMemo(() => reconstruct(timeMs), [reconstruct, timeMs]);
    /* --- app state --- */
    const screen = useAppState((s) => s.screen);
    const settings = useAppState((s) => s.settings);
    const preferences = useAppState((s) => s.preferences);
    const selectedShipId = useAppState((s) => s.selectedShipId);
    const panelOpen = useAppState((s) => s.panelOpen);
    const panelTab = useAppState((s) => s.panelTab);
    const panelWidth = useAppState((s) => s.panelWidth);
    const follow = useAppState((s) => s.follow);
    const previousFollow = useAppState((s) => s.previousFollow);
    const orientationMode = useAppState((s) => s.orientationMode);
    const manualRotationDeg = useAppState((s) => s.manualRotationDeg);
    const dispatchFilterShipId = useAppState((s) => s.dispatchFilterShipId);
    const dispatchCategoryFilter = useAppState((s) => s.dispatchCategoryFilter);
    const shipSearch = useAppState((s) => s.shipSearch);
    const shipNationFilter = useAppState((s) => s.shipNationFilter);
    const shipStatusFilter = useAppState((s) => s.shipStatusFilter);
    const toast = useAppState((s) => s.toast);
    const [legendOpen, setLegendOpen] = useState(false);
    const [eventsOpen, setEventsOpen] = useState(false);
    const [swStatus, setSwStatus] = useState(serviceWorkerStatus());
    const [stats, setStats] = useState(null);
    const mapRef = useRef(null);
    useEffect(() => subscribeServiceWorker(setSwStatus), []);
    const online = useOnlineStatus();
    const { landscape, narrow } = useOrientationHint();
    const wakeLock = useWakeLock(clockState.playing && screen === 'map');
    /* --- sensors --- */
    const gps = useGeolocation({
        simulated: settings.simulatedGps,
        enabled: preferences.locationChoice === 'granted' || settings.simulatedGps,
    });
    const compass = useDeviceOrientation(orientationMode === 'compass-up');
    const smoother = useRef(new HeadingSmoother(1400));
    const [smoothHeading, setSmoothHeading] = useState(0);
    const headingEstimate = useMemo(() => selectHeading({
        gpsHeadingDeg: gps.fix?.headingDeg ?? null,
        gpsSpeedKn: gps.speedKn,
        derivedCourseDeg: gps.derivedCourseDeg,
        derivedSpeedKn: gps.derivedSpeedKn,
        compassHeadingDeg: compass.headingDeg,
        compassAccuracyDeg: compass.accuracyDeg,
        manualRotationDeg,
        mode: orientationMode,
    }), [gps.fix, gps.speedKn, gps.derivedCourseDeg, gps.derivedSpeedKn, compass.headingDeg, compass.accuracyDeg, manualRotationDeg, orientationMode]);
    useEffect(() => {
        let raf = 0;
        const tick = () => {
            raf = requestAnimationFrame(tick);
            const next = smoother.current.update(headingEstimate.headingDeg, performance.now());
            setSmoothHeading((prev) => (Math.abs(prev - next) < 0.25 ? prev : next));
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [headingEstimate.headingDeg]);
    const chartRotationDeg = orientationMode === 'north-up' ? 0 : smoothHeading;
    /* --- theatre geofence --- */
    const theatreDetector = useRef(new TheatreEntryDetector(battle.geography.theatre));
    const [theatreLabel, setTheatreLabel] = useState('Outside the battle theatre');
    const [distanceToCentre, setDistanceToCentre] = useState(null);
    const distanceToCape = gps.fix
        ? distanceM(gps.fix.lat, gps.fix.lon, battle.geography.capeTrafalgar.lat, battle.geography.capeTrafalgar.lon)
        : null;
    useEffect(() => {
        if (!gps.fix)
            return;
        const { status, justEntered } = theatreDetector.current.update(gps.fix.lat, gps.fix.lon);
        setTheatreLabel(status.label);
        setDistanceToCentre(status.distanceFromCentreM);
        if (justEntered) {
            showToast('You are now inside the Trafalgar battle theatre. The action took place all around you.', 'info');
        }
    }, [gps.fix]);
    useEffect(() => {
        if (!toast)
            return undefined;
        const id = setTimeout(clearToast, 8000);
        return () => clearTimeout(id);
    }, [toast]);
    /* --- auto-hide ---
     * `hold` and `reveal` are stable callbacks; depending on the whole hook
     * object here would reset the hide timer on every clock tick and the controls
     * would never fade. */
    const { visible: controlsVisible, reveal: revealControls, hold: holdControls } = useAutoHide(settings.autoHideDelayMs, settings.controlsPinned);
    useEffect(() => {
        holdControls('panel', panelOpen && panelTab === 'ship');
    }, [holdControls, panelOpen, panelTab]);
    useEffect(() => {
        holdControls('screen', screen !== 'map');
    }, [holdControls, screen]);
    /* --- audio --- */
    useEffect(() => {
        if (!settings.soundEnabled || settings.muted) {
            audioEngine.setOptions({ enabled: false, muted: true, intensity: 0 });
            return;
        }
        void audioEngine.start().then(() => {
            audioEngine.setOptions({ enabled: true, muted: false, intensity: 0.8 });
        });
    }, [settings.soundEnabled, settings.muted]);
    useEffect(() => {
        const onVis = () => audioEngine.setVisible(document.visibilityState === 'visible');
        document.addEventListener('visibilitychange', onVis);
        return () => document.removeEventListener('visibilitychange', onVis);
    }, []);
    /* --- derived data --- */
    const palette = useMemo(() => getPalette({ colourBlind: settings.colourBlindMode, highContrast: settings.highContrast }), [settings.colourBlindMode, settings.highContrast]);
    const renderOptions = useMemo(() => ({
        palette,
        showGrid: settings.showGrid,
        showUncertainty: settings.showUncertainty,
        showAllLabels: settings.showAllLabels,
        showProjectedTrack: settings.showProjectedTrack,
        showUserTrack: settings.showUserTrack,
        effectsDensity: settings.effectsDensity,
        lowPower: settings.lowPower,
        reducedMotion: settings.reducedMotion,
        selectedShipId,
        diagnostics: settings.diagnostics,
    }), [palette, settings, selectedShipId]);
    const markers = useMemo(() => dataset.timeline.events.filter((e) => e.marker), [dataset]);
    const selectedShip = selectedShipId ? (dataset.shipsById.get(selectedShipId) ?? null) : null;
    const selectedState = selectedShipId ? (fleet.get(selectedShipId) ?? null) : null;
    const currentPrecision = useMemo(() => {
        const nearest = dataset.timeline.events.reduce((best, e) => {
            const d = Math.abs(e.timeMs - timeMs);
            return d < best.d ? { e, d } : best;
        }, { e: null, d: Infinity });
        if (nearest.e && nearest.d < 6 * 60_000) {
            return nearest.e.precision === 'exact'
                ? 'exact time'
                : nearest.e.precision === 'interval'
                    ? 'reconstructed interval'
                    : 'approximate time';
        }
        return 'reconstructed interval';
    }, [dataset, timeMs]);
    const followTarget = useMemo(() => {
        if (follow.kind === 'user' && gps.fix)
            return projection.forward(gps.fix.lon, gps.fix.lat);
        if (follow.kind === 'ship' && follow.shipId) {
            const track = dataset.tracksById.get(follow.shipId);
            if (!track)
                return null;
            const kf = track.keyframes;
            if (kf.length === 0)
                return null;
            // Reuse the interpolation the renderer uses so follow never lags.
            const pos = kf.reduce((acc, k) => (k.timeMs <= timeMs ? k : acc), kf[0]);
            return projection.forward(pos.lon, pos.lat);
        }
        return null;
    }, [follow, gps.fix, projection, dataset, timeMs]);
    /* --- actions --- */
    const onInteraction = useCallback(() => revealControls(), [revealControls]);
    const selectShip = useCallback((id) => {
        setAppState({ selectedShipId: id, ...(id ? { panelTab: 'ship', panelOpen: true } : {}) });
        onInteraction();
    }, [onInteraction]);
    const leaveFollow = useCallback(() => {
        const state = getAppState();
        if (state.follow.kind !== 'none') {
            setAppState({ previousFollow: state.follow, follow: { kind: 'none', shipId: null } });
        }
    }, []);
    const fitBattle = useCallback(() => {
        const points = dataset.tracks.flatMap((t) => t.keyframes
            .filter((k) => Math.abs(k.timeMs - timeMs) < 45 * 60_000)
            .map((k) => projection.forward(k.lon, k.lat)));
        if (points.length > 0)
            mapRef.current?.fitTo(points);
        leaveFollow();
    }, [dataset, projection, timeMs, leaveFollow]);
    const findMe = useCallback(() => {
        if (!gps.fix)
            return;
        const p = projection.forward(gps.fix.lon, gps.fix.lat);
        mapRef.current?.centreOn(p.x, p.y);
        setAppState({ follow: { kind: 'user', shipId: null } });
    }, [gps.fix, projection]);
    const shipName = useCallback((id) => dataset.shipsById.get(id)?.displayName ?? id, [dataset]);
    const orderedShips = useMemo(() => [...dataset.ships].sort((a, b) => a.sortName.localeCompare(b.sortName)), [dataset]);
    const cycleShip = useCallback((delta) => {
        if (orderedShips.length === 0)
            return;
        const idx = orderedShips.findIndex((s) => s.id === selectedShipId);
        const next = orderedShips[(idx + delta + orderedShips.length) % orderedShips.length];
        if (next)
            selectShip(next.id);
    }, [orderedShips, selectedShipId, selectShip]);
    /* --- keyboard --- */
    useEffect(() => {
        const onKey = (e) => {
            const target = e.target;
            if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName))
                return;
            switch (e.key) {
                case ' ':
                    e.preventDefault();
                    clock.toggle();
                    break;
                case 'r':
                    clock.reverse();
                    break;
                case 'Home':
                    clock.seek(bounds.startMs);
                    break;
                case 'End':
                    clock.seek(bounds.endMs);
                    break;
                case 'ArrowLeft':
                    clock.step(e.shiftKey ? -600_000 : -60_000);
                    break;
                case 'ArrowRight':
                    clock.step(e.shiftKey ? 600_000 : 60_000);
                    break;
                case 'n':
                    setAppState({ orientationMode: 'north-up' });
                    break;
                case '?':
                    setAppState({ screen: 'help' });
                    break;
                default:
                    break;
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [clock, bounds]);
    /* --- diagnostics polling --- */
    useEffect(() => {
        if (!settings.diagnostics)
            return undefined;
        const id = setInterval(() => setStats(mapRef.current?.stats() ?? null), 500);
        return () => clearInterval(id);
    }, [settings.diagnostics]);
    const gpsQuality = !gps.fix
        ? 'none'
        : gps.fix.simulated
            ? 'simulated'
            : gps.stale
                ? 'stale'
                : (gps.fix.accuracyM ?? 999) < 30
                    ? 'good'
                    : 'poor';
    /* --- welcome --- */
    if (screen === 'welcome') {
        return (_jsx(Welcome, { appVersion: APP_VERSION, dataVersion: dataset.timeline.metadata.dataVersion, locationChoice: preferences.locationChoice, compassChoice: preferences.compassChoice, compassNeedsPermission: compass.supported, onOpenHelp: () => setAppState({ screen: 'help', previousScreen: 'welcome' }), onOpenOffline: () => setAppState({ screen: 'offline', previousScreen: 'welcome' }), onRequestCompass: () => {
                void compass.request().then(() => {
                    updatePreferences({ compassChoice: compass.permission === 'granted' ? 'granted' : 'denied' });
                });
            }, onExploreWithoutGps: () => {
                updatePreferences({ locationChoice: 'explore-without-gps', seenWelcome: true });
                setAppState({ screen: 'map' });
                clock.play();
            }, onGo: () => {
                updatePreferences({ locationChoice: 'granted', seenWelcome: true });
                setAppState({ screen: 'map' });
                gps.request();
                clock.play();
            } }));
    }
    const chartRotationForCompass = chartRotationDeg;
    return (_jsxs("div", { className: `app${settings.highContrast ? ' app--contrast' : ''}${landscape ? ' app--landscape' : ' app--portrait'}`, "data-testid": "app-root", children: [_jsxs("main", { className: "app__map", children: [_jsx(ErrorBoundary, { area: "chart", children: _jsx(MapView, { ref: mapRef, dataset: dataset, projection: projection, getTimeMs: () => clock.get().timeMs, getFleet: reconstruct, options: renderOptions, userFix: gps.fix, userTrack: gps.track, userHeadingDeg: gps.fix?.headingDeg ?? gps.derivedCourseDeg, rotationDeg: chartRotationDeg, followTarget: followTarget, onSelectShip: selectShip, onUserPan: leaveFollow, onInteraction: onInteraction, paused: !clockState.playing }) }), _jsx(PlaceLabels, { features: dataset.geography.features, project: (lon, lat) => {
                            const cam = mapRef.current?.camera();
                            if (!cam)
                                return null;
                            const w = projection.forward(lon, lat);
                            const s = worldToScreen(cam, w.x, w.y);
                            if (s.x < -60 || s.y < -30 || s.x > cam.widthPx + 60 || s.y > cam.heightPx + 30)
                                return null;
                            return s;
                        } }), _jsxs("div", { className: "app__topleft", children: [_jsx(CompassRose, { rotationDeg: chartRotationForCompass, palette: palette, onTapNorthUp: () => setAppState({ orientationMode: 'north-up', manualRotationDeg: 0 }) }), _jsx(ScaleBar, { metresPerPixel: 1 / Math.max(1e-6, mapRef.current?.camera().scale ?? 0.02) })] }), _jsxs("div", { className: "app__topright", children: [_jsx("span", { className: `pill pill--${online ? 'online' : 'offline'}`, children: online ? 'Online' : 'Offline' }), gps.fix?.simulated ? _jsx("span", { className: "pill pill--warn", children: "SIMULATED GPS" }) : null, _jsx("button", { type: "button", className: "btn btn--icon", onClick: () => setAppState({ screen: 'help', previousScreen: 'map' }), "aria-label": "Help", children: "?" }), _jsx("button", { type: "button", className: "btn btn--icon", onClick: () => setAppState({ screen: 'settings', previousScreen: 'map' }), "aria-label": "Settings", children: "\u2699" }), _jsx("button", { type: "button", className: "btn btn--icon", onClick: () => setAppState({ screen: 'credits', previousScreen: 'map' }), "aria-label": "Credits and sources", children: "\u00A9" }), _jsx("button", { type: "button", className: "btn btn--icon", onClick: () => setAppState({ screen: 'offline', previousScreen: 'map' }), "aria-label": "Offline readiness", children: "\u21E9" })] }), _jsx(Legend, { palette: palette, open: legendOpen, onToggle: () => setLegendOpen((v) => !v), decorativeNote: battle.decorativeChartMarkings.note }), follow.kind === 'none' && previousFollow.kind !== 'none' ? (_jsxs("button", { type: "button", className: "btn btn--resume", onClick: () => setAppState({ follow: previousFollow }), children: ["Resume following ", previousFollow.kind === 'user' ? 'my ship' : shipName(previousFollow.shipId ?? '')] })) : null, !landscape ? (_jsx("p", { className: "rotatehint", role: "note", children: "Turn your phone sideways for the full chart and the dispatch panel." })) : null, settings.diagnostics && stats ? (_jsxs("div", { className: "diagnostics-overlay", "aria-hidden": "true", children: [stats.fps, " fps \u00B7 ", stats.drawCalls, " draws \u00B7 ", stats.particles, " particles \u00B7 ", stats.visibleVessels, " vessels \u00B7", ' ', stats.backend] })) : null, toast ? (_jsxs("div", { className: `toast toast--${toast.tone}`, role: "status", "aria-live": "polite", children: [toast.text, _jsx("button", { type: "button", className: "toast__close", onClick: clearToast, "aria-label": "Dismiss", children: "\u2715" })] })) : null, !controlsVisible ? (_jsx(MinimalHud, { timeMs: timeMs, playing: clockState.playing, reverse: clockState.speed < 0, speed: clockState.speed, gpsQuality: gpsQuality, online: online, onReveal: revealControls })) : null, _jsx(Controls, { visible: controlsVisible, timeMs: timeMs, startMs: bounds.startMs, endMs: bounds.endMs, playing: clockState.playing, speed: clockState.speed, markers: markers, precisionLabel: currentPrecision, orientationMode: orientationMode, headingSourceLabel: `${HEADING_SOURCE_LABEL[headingEstimate.source]}`, gpsAvailable: Boolean(gps.fix), pinned: settings.controlsPinned, onTogglePin: () => updateSettings({ controlsPinned: !settings.controlsPinned }), onPlayPause: () => clock.toggle(), onReset: () => {
                            clock.reset();
                            setAppState({ selectedShipId: null, dispatchFilterShipId: null });
                        }, onSeek: (ms) => clock.seek(ms), onStep: (ms) => clock.step(ms), onSpeed: (s) => clock.setSpeed(s), onReverse: () => clock.reverse(), onScrubStart: () => {
                            clock.scrubbing = true;
                            holdControls('scrub', true);
                        }, onScrubEnd: () => {
                            clock.scrubbing = false;
                            holdControls('scrub', false);
                        }, onZoom: (f) => mapRef.current?.zoomBy(f), onFitBattle: fitBattle, onFindMe: findMe, onOrientationMode: (mode) => {
                            setAppState({ orientationMode: mode });
                            if (mode === 'compass-up' && compass.permission !== 'granted') {
                                void compass.request();
                            }
                            if (mode === 'compass-up') {
                                showToast('A phone compass can be badly deflected by the steel structure of a large ship. If it looks wrong, use Course Up or North Up.', 'warn');
                            }
                        }, onOpenEvents: () => setEventsOpen(true), onInteraction: onInteraction })] }), _jsxs("aside", { className: `app__panel${panelOpen ? '' : ' app__panel--closed'}`, style: landscape ? { width: `${panelWidth}px` } : undefined, "aria-label": "Battle Dispatches and ship information", children: [_jsx("button", { type: "button", className: "app__panel-handle", onClick: () => setAppState({ panelOpen: !panelOpen }), "aria-expanded": panelOpen, "aria-label": panelOpen ? 'Collapse the dispatch panel' : 'Open the dispatch panel', children: panelOpen ? '›' : '‹' }), panelOpen ? (_jsxs(_Fragment, { children: [landscape ? (_jsx("div", { className: "app__splitter", role: "separator", "aria-orientation": "vertical", "aria-label": "Resize the dispatch panel", "aria-valuenow": panelWidth, "aria-valuemin": 260, "aria-valuemax": 560, tabIndex: 0, onKeyDown: (e) => {
                                    if (e.key === 'ArrowLeft')
                                        setAppState({ panelWidth: Math.min(560, panelWidth + 24) });
                                    if (e.key === 'ArrowRight')
                                        setAppState({ panelWidth: Math.max(260, panelWidth - 24) });
                                }, onPointerDown: (e) => {
                                    const startX = e.clientX;
                                    const startWidth = panelWidth;
                                    const move = (ev) => {
                                        setAppState({ panelWidth: Math.max(260, Math.min(560, startWidth - (ev.clientX - startX))) });
                                    };
                                    const up = () => {
                                        window.removeEventListener('pointermove', move);
                                        window.removeEventListener('pointerup', up);
                                    };
                                    window.addEventListener('pointermove', move);
                                    window.addEventListener('pointerup', up);
                                } })) : null, _jsxs("div", { className: "app__tabs", role: "tablist", "aria-label": "Panel sections", children: [_jsx("button", { type: "button", role: "tab", "aria-selected": panelTab === 'dispatches', className: `tab${panelTab === 'dispatches' ? ' tab--active' : ''}`, onClick: () => setAppState({ panelTab: 'dispatches' }), children: "Battle Dispatches" }), _jsx("button", { type: "button", role: "tab", "aria-selected": panelTab === 'ship', className: `tab${panelTab === 'ship' ? ' tab--active' : ''}`, onClick: () => setAppState({ panelTab: 'ship' }), children: "Ship" })] }), _jsx("div", { className: "app__panel-body", children: panelTab === 'dispatches' ? (_jsx(DispatchFeed, { dispatches: dataset.dispatches, visibleUpToMs: timeMs, selectedShipId: selectedShipId, filterShipId: dispatchFilterShipId, categoryFilter: dispatchCategoryFilter, sources: dataset.sources.sources, shipName: shipName, onSelectShip: selectShip, onSeek: (ms) => clock.seek(ms), onFilterShip: (id) => setAppState({ dispatchFilterShipId: id }), onFilterCategory: (c) => setAppState({ dispatchCategoryFilter: c }), onInteraction: onInteraction })) : (_jsx(ShipPanel, { ships: orderedShips, selected: selectedShip, state: selectedState, sources: dataset.sources.sources, search: shipSearch, nationFilter: shipNationFilter, statusFilter: shipStatusFilter, fleetStates: fleet, following: follow.kind === 'ship' && follow.shipId === selectedShipId, onSearch: (v) => setAppState({ shipSearch: v }), onToggleNation: (n) => setAppState((s) => ({ shipNationFilter: { ...s.shipNationFilter, [n]: !s.shipNationFilter[n] } })), onToggleStatus: (st) => setAppState((s) => ({ shipStatusFilter: { ...s.shipStatusFilter, [st]: !s.shipStatusFilter[st] } })), onSelect: selectShip, onPrevious: () => cycleShip(-1), onNext: () => cycleShip(1), onFollow: () => setAppState({
                                        follow: follow.kind === 'ship' && follow.shipId === selectedShipId
                                            ? { kind: 'none', shipId: null }
                                            : { kind: 'ship', shipId: selectedShipId },
                                    }), onFilterDispatches: () => setAppState({ dispatchFilterShipId: selectedShipId, panelTab: 'dispatches' }), onInteraction: onInteraction })) }), panelTab === 'ship' ? (_jsx(PositionPanel, { fix: gps.fix, speedKn: gps.speedKn, courseDeg: gps.fix?.headingDeg ?? gps.derivedCourseDeg, ageMs: gps.ageMs, stale: gps.stale, theatreLabel: theatreLabel, distanceToCapeM: distanceToCape, distanceToCentreM: distanceToCentre, onClearTrack: gps.clearTrack, headingSourceLabel: HEADING_SOURCE_LABEL[headingEstimate.source], headingQuality: headingEstimate.quality })) : null] })) : null] }), _jsx("div", { "aria-live": "polite", className: "visually-hidden", children: selectedShip && selectedState
                    ? `${selectedShip.displayName}: ${selectedState.status}, controlled by ${selectedState.controlledBy}, at ${formatBattleTime(timeMs)}.`
                    : '' }), screen === 'help' ? _jsx(HelpScreen, { onClose: () => setAppState({ screen: 'map' }) }) : null, screen === 'credits' ? (_jsx(CreditsScreen, { onClose: () => setAppState({ screen: 'map' }), sources: dataset.sources, ships: dataset.shipsFile, timeline: dataset.timeline, geography: dataset.geography, appVersion: APP_VERSION })) : null, screen === 'offline' ? (_jsx(OfflineScreen, { onClose: () => setAppState({ screen: 'map' }), swStatus: swStatus, lastVerification: preferences.lastOfflineVerification, onVerified: (iso) => updatePreferences({ lastOfflineVerification: iso }) })) : null, screen === 'settings' ? (_jsx(SettingsScreen, { onClose: () => setAppState({ screen: 'map' }), settings: settings, onChange: updateSettings, wakeLockSupported: wakeLock.supported, wakeLockHeld: wakeLock.held })) : null, screen === 'diagnostics' ? (_jsx(DiagnosticsScreen, { onClose: () => setAppState({ screen: 'map' }), stats: stats, backend: mapRef.current?.backend() ?? null })) : null, eventsOpen ? (_jsx(EventListScreen, { onClose: () => setEventsOpen(false), events: dataset.timeline.events.filter((e) => e.marker || e.type === 'strike' || e.type === 'capture'), onJump: (ms) => clock.seek(ms) })) : null, narrow && !landscape ? null : null] }));
}
