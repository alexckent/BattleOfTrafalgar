import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '@/audio/engine';
import { gunsBetween, proximityFor } from '@/audio/battleAudio';
import { Controls } from '@/components/Controls';
import { DispatchFeed } from '@/components/DispatchPanel';
import { MainMenu } from '@/components/MainMenu';
import { MapView, type MapViewHandle } from '@/components/MapView';
import {
  CompassRose,
  FleetStrength,
  Legend,
  LivePlaceLabels,
  LiveScaleBar,
  MinimalHud,
  PositionPanel,
} from '@/components/Overlays';
import {
  CreditsScreen,
  DiagnosticsScreen,
  EventListScreen,
  HelpScreen,
  OfflineScreen,
  SettingsScreen,
} from '@/components/Screens';
import { DispatchFlash, PanelSection } from '@/components/PanelSection';
import { ShipList, ShipRecord } from '@/components/ShipPanel';
import { Welcome } from '@/components/Welcome';
import { loadDataset, type Dataset } from '@/data/load';
import { distanceM } from '@/geo/geodesy';
import { TheatreEntryDetector } from '@/geo/geofence';
import { HeadingSmoother, selectHeading, type HeadingSource } from '@/geo/heading';
import { createProjection } from '@/geo/projection';
import { useGeolocation } from '@/gps/useGeolocation';
import { serviceWorkerStatus, subscribeServiceWorker, type ServiceWorkerStatus } from '@/offline/register';
import { SHOT_FLIGHT_MS } from '@/render/effects';
import { getPalette, statusLabel } from '@/render/palette';
import { worldToScreen } from '@/render/camera';
import type { RenderOptions, RendererStats } from '@/render/types';
import { useDeviceOrientation } from '@/sensors/useDeviceOrientation';
import type { OrientationMode } from '@/sensors/types';
import { PlaybackClock } from '@/sim/clock';
import { createFleetStateReconstructor, fleetStrength, type FleetState } from '@/sim/state';
import { formatBattleTime, interpolateTrack } from '@/sim/timeline';
import { ErrorBoundary } from './ErrorBoundary';
import { logInfo } from './diagnostics';
import { useAutoHide, useOnlineStatus, useOrientationHint, useSwipeToDismiss, useWakeLock } from './hooks';
import {
  clearToast,
  getAppState,
  setAppState,
  showToast,
  updatePreferences,
  updateSettings,
  useAppState,
  type PanelStage,
} from './store';

/**
 * The version, taken from `package.json` at build time rather than typed out
 * here a second time: the number on the Diagnostics screen has to be the same
 * number as the one in the offline package manifest, or it is worse than
 * useless to somebody trying to find out what their phone is holding.
 */
declare const __APP_VERSION__: string;
const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0-dev';

const HEADING_SOURCE_LABEL: Record<HeadingSource, string> = {
  'gps-course': 'GPS course',
  'derived-course': 'Calculated course',
  compass: 'Phone compass',
  manual: 'Manual rotation',
  none: 'North Up',
};

export default function App(): JSX.Element {
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadDataset()
      .then((d) => {
        if (!cancelled) {
          setDataset(d);
          logInfo(`Dataset loaded: ${d.ships.length} vessels, ${d.timeline.events.length} events`);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loadError) {
    return (
      <div className="fatal" role="alert">
        <div className="fatal__inner">
          <h1>The battle data could not be loaded</h1>
          <p className="fatal__lead">{loadError}</p>
          <p>
            This usually means the offline package is incomplete or damaged. Reload while you have a connection, or
            use the repair option on the Offline readiness screen.
          </p>
          <button type="button" className="btn btn--primary" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="splash" role="status" aria-live="polite">
        <div className="splash__mark" aria-hidden="true">
          <svg viewBox="0 0 120 120" width="120" height="120">
            <circle cx="60" cy="60" r="54" fill="none" stroke="#c9a24a" strokeWidth="2" opacity="0.7" />
            <path d="M60 14 L70 60 L60 74 L50 60 Z" fill="#e4453a" />
            <path d="M60 106 L70 60 L60 46 L50 60 Z" fill="#e8dcc0" opacity="0.6" />
          </svg>
        </div>
        <p className="splash__title">Trafalgar 1805</p>
        <p className="splash__sub">Loading the chart and the order of battle…</p>
      </div>
    );
  }

  return (
    <ErrorBoundary area="battle map">
      <BattleApp dataset={dataset} />
    </ErrorBoundary>
  );
}

function BattleApp({ dataset }: { dataset: Dataset }): JSX.Element {
  const battle = dataset.timeline.battle;
  const projection = useMemo(
    () => createProjection(battle.geography.theatre.centre.lat, battle.geography.theatre.centre.lon),
    [battle],
  );
  const bounds = useMemo(
    () => ({ startMs: dataset.timeline.metadata.startMs, endMs: dataset.timeline.metadata.endMs }),
    [dataset],
  );
  const clockRef = useRef<PlaybackClock | null>(null);
  if (!clockRef.current) clockRef.current = new PlaybackClock(bounds);
  const clock = clockRef.current;
  // Dynamic is the default: fast through the approach, slower once the guns
  // open. Choosing a fixed speed from the dropdown hands control back.
  const [dynamicSpeed, setDynamicSpeed] = useState(true);
  clock.dynamic = dynamicSpeed;

  const reconstruct = useMemo(
    () => createFleetStateReconstructor(dataset.ships, dataset.timeline.events),
    [dataset],
  );

  /* --- clock subscription (coarse, for React) --- */
  const [clockState, setClockState] = useState(() => clock.get());
  useEffect(() => {
    clock.start();
    let raf = 0;
    const pump = (): void => {
      raf = requestAnimationFrame(pump);
      const s = clock.get();
      setClockState((prev) =>
        // Re-render only when the displayed minute or the transport changes.
        Math.floor(prev.timeMs / 15_000) === Math.floor(s.timeMs / 15_000) &&
        prev.playing === s.playing &&
        prev.speed === s.speed
          ? prev
          : s,
      );
    };
    raf = requestAnimationFrame(pump);
    return () => {
      cancelAnimationFrame(raf);
      clock.stop();
    };
  }, [clock]);

  const timeMs = clockState.timeMs;
  const fleet: FleetState = useMemo(() => reconstruct(timeMs), [reconstruct, timeMs]);

  /* --- app state --- */
  const screen = useAppState((s) => s.screen);
  const settings = useAppState((s) => s.settings);
  /*
   * The clock reads this on every frame. Keeping it on the instance rather than
   * in the frame loop's dependencies means changing the preference never
   * restarts playback mid-battle.
   */
  clock.loop = settings.loopAtEnd;
  /*
   * Dynamic playback needs to know when the guns open; it is read from the
   * timeline rather than written down twice, so correcting the event corrects
   * the playback.
   */
  clock.firstFireMs =
    dataset.timeline.events.find((e) => e.type === 'first-fire')?.timeMs ??
    dataset.timeline.engagements[0]?.startMs ??
    null;
  /*
   * And the moments it slows right down for. A vessel being destroyed is the
   * one thing on this day that a viewer will otherwise miss entirely: at 120×
   * the whole of Achille's magazine, her spars coming down and the wreck going
   * is over in about four seconds.
   */
  clock.climaxMs = dataset.timeline.events
    .filter((e) => e.type === 'explosion')
    .map((e) => e.timeMs);
  const preferences = useAppState((s) => s.preferences);
  const selectedShipId = useAppState((s) => s.selectedShipId);
  const panelStage = useAppState((s) => s.panelStage);
  const panelSections = useAppState((s) => s.panelSections);
  const panelOpen = panelStage !== 'closed';
  const panelWidth = useAppState((s) => s.panelWidth);
  const follow = useAppState((s) => s.follow);
  const previousFollow = useAppState((s) => s.previousFollow);
  const viewMode = useAppState((s) => s.viewMode);
  const orientationMode = useAppState((s) => s.orientationMode);
  const manualRotationDeg = useAppState((s) => s.manualRotationDeg);
  const dispatchFilterShipId = useAppState((s) => s.dispatchFilterShipId);
  const dispatchCategoryFilter = useAppState((s) => s.dispatchCategoryFilter);
  const shipSearch = useAppState((s) => s.shipSearch);
  const shipNationFilter = useAppState((s) => s.shipNationFilter);
  const shipStatusFilter = useAppState((s) => s.shipStatusFilter);
  const toast = useAppState((s) => s.toast);

  const [menuOpen, setMenuOpen] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [swStatus, setSwStatus] = useState<ServiceWorkerStatus>(serviceWorkerStatus());
  const [stats, setStats] = useState<RendererStats | null>(null);
  const mapRef = useRef<MapViewHandle | null>(null);

  useEffect(() => subscribeServiceWorker(setSwStatus), []);

  const online = useOnlineStatus();
  const { landscape, narrow } = useOrientationHint();

  /*
   * Swipe the panel away.
   *
   * In portrait it is a sheet that comes up from the foot of the screen, so it
   * goes down; in landscape it is a column docked against the right-hand edge,
   * so it goes right. A swipe steps it back one stage — full to peek, peek to
   * shut — the same sequence the handle walks, which means a viewer who has
   * taken the panel to the whole screen can always get out of it with the
   * gesture the shape of the thing suggests.
   */
  const panelSwipe = useSwipeToDismiss(
    landscape ? 'right' : 'down',
    useCallback(() => {
      setAppState({
        panelStage: landscape ? 'closed' : getAppState().panelStage === 'full' ? 'peek' : 'closed',
      });
    }, [landscape]),
    panelOpen,
  );
  const wakeLock = useWakeLock(clockState.playing && screen === 'map');

  /* --- sensors --- */
  const gps = useGeolocation({
    simulated: settings.simulatedGps,
    enabled: preferences.locationChoice === 'granted' || settings.simulatedGps,
  });
  const compass = useDeviceOrientation(orientationMode === 'compass-up');

  /*
   * Switching the simulated cruise route on or off has to restart the position
   * watch, because the two sources are different code paths. This reacts only
   * to an actual transition, never on mount: permission must always come from a
   * deliberate press on the welcome screen, never from a remembered preference.
   */
  const previousSimulated = useRef(settings.simulatedGps);
  const requestGps = gps.request;
  const stopGps = gps.stop;
  useEffect(() => {
    if (previousSimulated.current === settings.simulatedGps) return;
    previousSimulated.current = settings.simulatedGps;
    if (settings.simulatedGps || preferences.locationChoice === 'granted') requestGps();
    else stopGps();
  }, [settings.simulatedGps, preferences.locationChoice, requestGps, stopGps]);

  const smoother = useRef(new HeadingSmoother(1400));
  const [smoothHeading, setSmoothHeading] = useState(0);

  const headingEstimate = useMemo(
    () =>
      selectHeading({
        gpsHeadingDeg: gps.fix?.headingDeg ?? null,
        gpsSpeedKn: gps.speedKn,
        derivedCourseDeg: gps.derivedCourseDeg,
        derivedSpeedKn: gps.derivedSpeedKn,
        compassHeadingDeg: compass.headingDeg,
        compassAccuracyDeg: compass.accuracyDeg,
        manualRotationDeg,
        mode: orientationMode,
      }),
    [gps.fix, gps.speedKn, gps.derivedCourseDeg, gps.derivedSpeedKn, compass.headingDeg, compass.accuracyDeg, manualRotationDeg, orientationMode],
  );

  useEffect(() => {
    let raf = 0;
    const tick = (): void => {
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
  const [distanceToCentre, setDistanceToCentre] = useState<number | null>(null);
  const distanceToCape = gps.fix
    ? distanceM(gps.fix.lat, gps.fix.lon, battle.geography.capeTrafalgar.lat, battle.geography.capeTrafalgar.lon)
    : null;

  useEffect(() => {
    if (!gps.fix) return;
    const { status, justEntered } = theatreDetector.current.update(gps.fix.lat, gps.fix.lon);
    setTheatreLabel(status.label);
    setDistanceToCentre(status.distanceFromCentreM);
    if (justEntered) {
      showToast('You are now inside the Trafalgar battle theatre. The action took place all around you.', 'info');
    }
  }, [gps.fix]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(clearToast, 8000);
    return () => clearTimeout(id);
  }, [toast]);

  /* --- auto-hide ---
   * `hold` and `reveal` are stable callbacks; depending on the whole hook
   * object here would reset the hide timer on every clock tick and the controls
   * would never fade. */
  const {
    visible: controlsVisible,
    reveal: revealControls,
    hide: hideControls,
    hold: holdControls,
  } = useAutoHide(settings.autoHideDelayMs, settings.controlsPinned);
  useEffect(() => {
    holdControls('screen', screen !== 'map');
  }, [holdControls, screen]);

  /* --- audio --- */
  useEffect(() => {
    if (!settings.soundEnabled) {
      audioEngine.setOptions({ enabled: false, muted: true, intensity: 0 });
      return undefined;
    }
    void audioEngine.start().then(() => {
      audioEngine.setOptions({ enabled: true, muted: false, intensity: 0.8 });
    });

    /*
     * iOS will not let a page make a sound until the user has touched it, and
     * it does not relent afterwards: an AudioContext created outside a gesture
     * stays suspended for ever. Sound used to be off until you ticked a box in
     * Settings — which was itself the gesture — so this never showed. Now that
     * it is on by default, the engine is started here and *unlocked* on the
     * first touch or keypress that follows, which is the only moment iOS will
     * accept. The listener removes itself as soon as sound is actually running.
     */
    let cancelled = false;
    const unlock = (): void => {
      void audioEngine.start().then(() => {
        audioEngine.setOptions({ enabled: true, muted: false, intensity: 0.8 });
        if (audioEngine.isRunning) detach();
      });
    };
    const detach = (): void => {
      if (cancelled) return;
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchend', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('touchend', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchend', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [settings.soundEnabled]);
  useEffect(() => {
    const onVis = (): void => audioEngine.setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  /*
   * Gunfire.
   *
   * The engine could make a cannon sound and the scene knew which broadsides
   * had been fired, but nothing joined the two, so five hours of close action
   * played out to sea and wind alone. Each tick sounds the guns fired in the
   * historical interval the clock has just crossed, loudest — nearest the
   * middle of the view — first. The engine's own limiter keeps a fleet action
   * from becoming a continuous roar.
   */
  useEffect(() => {
    if (!settings.soundEnabled) return undefined;
    let last = clock.get().timeMs;
    const id = setInterval(() => {
      const now = clock.get().timeMs;
      if (!clock.get().playing || document.visibilityState !== 'visible') {
        last = now;
        return;
      }
      const camera = mapRef.current?.camera();
      /* Where a vessel is, in the same world metres the chart works in. */
      const locate = (shipId: string) => {
        const track = dataset.tracksById.get(shipId);
        const pos = track ? interpolateTrack(track, now) : null;
        if (!pos) return null;
        const world = projection.forward(pos.lon, pos.lat);
        return { x: world.x, y: world.y, headingDeg: pos.headingDeg };
      };
      const proximityOf = (shipId: string): number => {
        // No camera means no view, and nothing to be inside it.
        if (!camera) return 0;
        const world = locate(shipId);
        if (!world) return 0;
        const screen = worldToScreen(camera, world.x, world.y);
        return proximityFor(screen.x, screen.y, camera.widthPx, camera.heightPx);
      };
      for (const gun of gunsBetween(
        dataset.timeline.engagements,
        reconstruct(now),
        last,
        now,
        proximityOf,
        locate,
      )) {
        audioEngine.cannon(gun.proximity);
        /*
         * The shot arriving is a quieter, drier sound a moment later — and the
         * moment is the one the splashes and the splinters use, so what is
         * heard striking is what is seen striking.
         *
         * `SHOT_FLIGHT_MS` is *historical* time and `setTimeout` counts real
         * time, so it has to be converted: at 300× the chart draws the strike
         * about two milliseconds after the flash, and waiting the full seven
         * hundred would put the sound most of a second after the splinters had
         * come and gone. At 1× the two are the same number, which is the case
         * the constant was written for.
         */
        const speed = Math.max(1, Math.abs(clock.get().speed));
        window.setTimeout(() => {
          // Do not land a strike into a chart that has since been stopped.
          if (clock.get().playing) audioEngine.impact(gun.proximity * 0.6);
        }, SHOT_FLIGHT_MS / speed);
      }
      last = now;
    }, 140);
    return () => clearInterval(id);
  }, [settings.soundEnabled, clock, dataset, projection, reconstruct]);

  /* --- derived data --- */
  const palette = useMemo(
    () => getPalette({ colourBlind: settings.colourBlindMode, highContrast: settings.highContrast }),
    [settings.colourBlindMode, settings.highContrast],
  );

  const renderOptions: RenderOptions = useMemo(
    () => ({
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
      followedShipId: follow.kind === 'ship' ? follow.shipId : null,
      diagnostics: settings.diagnostics,
    }),
    [palette, settings, selectedShipId, follow.kind, follow.shipId],
  );

  const markers = useMemo(() => dataset.timeline.events.filter((e) => e.marker), [dataset]);
  const selectedShip = selectedShipId ? (dataset.shipsById.get(selectedShipId) ?? null) : null;
  const selectedState = selectedShipId ? (fleet.get(selectedShipId) ?? null) : null;

  const currentPrecision = useMemo(() => {
    const nearest = dataset.timeline.events.reduce<{ e: (typeof dataset.timeline.events)[number] | null; d: number }>(
      (best, e) => {
        const d = Math.abs(e.timeMs - timeMs);
        return d < best.d ? { e, d } : best;
      },
      { e: null, d: Infinity },
    );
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
    if (follow.kind === 'user' && gps.fix) return projection.forward(gps.fix.lon, gps.fix.lat);
    if (follow.kind === 'ship' && follow.shipId) {
      const track = dataset.tracksById.get(follow.shipId);
      if (!track) return null;
      /*
       * The renderer's own interpolation, not the last keyframe reached: track
       * keyframes are 10–15 minutes apart and occasionally an hour, so
       * following a hull by its last keyframe would leave the chart centred
       * well astern of it and jump forward each time one was passed.
       */
      const pos = interpolateTrack(track, timeMs);
      if (!pos) return null;
      return projection.forward(pos.lon, pos.lat);
    }
    return null;
  }, [follow, gps.fix, projection, dataset, timeMs]);

  // Stable, so the overlays' camera watchers are never torn down and rebuilt.
  const getCamera = useCallback(() => mapRef.current?.camera() ?? null, []);

  /* --- actions --- */
  /** Touching the app's own furniture keeps the bar up and resets its timer. */
  const onInteraction = useCallback(() => revealControls(), [revealControls]);
  /*
   * Touching the chart puts the bar away. The timeline is shown when it is
   * asked for and dismissed by going back to the battle, rather than
   * reappearing under the finger at every pan.
   */
  const onChartInteraction = useCallback(() => hideControls(), [hideControls]);

  /*
   * Choosing a ship follows her.
   *
   * On a chart at 300× a hull you have just picked out is somewhere else a
   * second later, so selecting one and having the camera stay put made the
   * selection useless. Selecting another moves the follow to her; clearing the
   * selection lets the chart go back to whatever view mode is set.
   */
  const selectShip = useCallback((id: string | null) => {
    setAppState({
      selectedShipId: id,
      follow: id ? { kind: 'ship', shipId: id } : { kind: 'none', shipId: null },
      // Picking a hull opens the drawer if it was shut, so her record is there.
      ...(id && getAppState().panelStage === 'closed' ? { panelStage: 'peek' as const } : {}),
    });
  }, []);

  const leaveFollow = useCallback(() => {
    const state = getAppState();
    if (state.follow.kind !== 'none') {
      setAppState({ previousFollow: state.follow, follow: { kind: 'none', shipId: null } });
    }
  }, []);

  /*
   * A pan, pinch or zoom always beats the automatic camera. Rather than drop
   * out of the chosen view mode — which would mean the mode silently stopped
   * working — the automatic moves stand off for a few seconds and then resume.
   */
  const AUTOMATIC_CAMERA_STANDOFF_MS = 6000;
  const lastGestureRef = useRef(0);
  /** Record a deliberate camera change, whatever control made it. */
  const noteCameraGesture = useCallback(() => {
    lastGestureRef.current = Date.now();
  }, []);
  const onUserPan = useCallback(() => {
    noteCameraGesture();
    leaveFollow();
  }, [leaveFollow, noteCameraGesture]);
  const cameraIsMine = useCallback(
    () => Date.now() - lastGestureRef.current < AUTOMATIC_CAMERA_STANDOFF_MS,
    [],
  );

  /** The extent of the action around a given moment, in world coordinates. */
  const battlePoints = useCallback(
    (atMs: number) =>
      dataset.tracks.flatMap((t) =>
        t.keyframes
          .filter((k) => Math.abs(k.timeMs - atMs) < 45 * 60_000)
          .map((k) => projection.forward(k.lon, k.lat)),
      ),
    [dataset, projection],
  );

  /* --- automatic camera --------------------------------------------- */

  /*
   * Fit to battle: re-frame the whole action periodically. The fleets spread
   * over some fifteen kilometres during the afternoon, so a view framed at
   * noon has half the action off-screen by four o'clock unless it is refreshed.
   */
  useEffect(() => {
    if (viewMode !== 'fit') return undefined;
    const apply = (): void => {
      if (cameraIsMine() || getAppState().follow.kind !== 'none') return;
      const points = battlePoints(clock.get().timeMs);
      if (points.length > 0) mapRef.current?.fitTo(points);
    };
    apply();
    const id = setInterval(apply, 4000);
    return () => clearInterval(id);
  }, [viewMode, battlePoints, cameraIsMine, clock]);

  /*
   * Show action: close in on whatever the newest dispatch is about, and *stay*
   * on it.
   *
   * Re-framing once, when the dispatch is passed, was not enough: at 300× the
   * ships it named sailed out of the frame within a second or two and left the
   * viewer looking at empty sea until the next dispatch happened along. So the
   * camera keeps the named ships in view continuously, following them as they
   * move, and only re-frames properly when a new dispatch arrives. Before the
   * first dispatch of the day — and whenever a dispatch names nobody who can be
   * placed on the chart — it falls back to framing the whole action, which is
   * never nothing.
   */
  const focusedDispatchRef = useRef<string | null>(null);
  useEffect(() => {
    if (viewMode !== 'action') {
      focusedDispatchRef.current = null;
      return undefined;
    }

    /** Where the ships of a dispatch are at this instant. */
    const pointsFor = (shipIds: readonly string[], atMs: number): { x: number; y: number }[] =>
      shipIds.flatMap((id) => {
        const track = dataset.tracksById.get(id);
        const pos = track ? interpolateTrack(track, atMs) : null;
        return pos ? [projection.forward(pos.lon, pos.lat)] : [];
      });

    const apply = (): void => {
      if (cameraIsMine() || getAppState().follow.kind !== 'none') return;
      const now = clock.get().timeMs;
      let current: (typeof dataset.dispatches)[number] | null = null;
      for (const d of dataset.dispatches) {
        if (d.timeMs <= now && (!current || d.timeMs >= current.timeMs)) current = d;
      }
      const points = current ? pointsFor(current.shipIds, now) : [];
      if (points.length === 0) {
        // Nothing to close in on yet: keep the whole action in view instead.
        const whole = battlePoints(now);
        if (whole.length > 0) mapRef.current?.fitTo(whole);
        return;
      }
      /*
       * A pair of ships alongside each other occupies a few hundred metres, and
       * fitting exactly to them would put the camera at its zoom limit with the
       * hulls touching the edges. Padding the extent to a minimum span keeps
       * the surrounding action, and the ships' own movement, inside the frame.
       */
      const MINIMUM_SPAN_M = 1600;
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const half = Math.max(
        MINIMUM_SPAN_M / 2,
        (Math.max(...xs) - Math.min(...xs)) / 2,
        (Math.max(...ys) - Math.min(...ys)) / 2,
      );
      mapRef.current?.fitTo([
        { x: cx - half, y: cy - half },
        { x: cx + half, y: cy + half },
      ]);
      if (current) focusedDispatchRef.current = current.id;
    };

    apply();
    // Often enough to hold moving ships in frame at 300×, cheap enough to
    // leave running: it only ever sets the camera's target.
    const id = setInterval(apply, 400);
    return () => clearInterval(id);
  }, [viewMode, dataset, projection, battlePoints, cameraIsMine, clock]);

  /**
   * Go and look at a moment.
   *
   * Jumping to an event used to move the clock and nothing else, which on a
   * chart showing fifteen kilometres of ocean meant the thing you had asked to
   * see was a few pixels somewhere. This takes the timeline there, frames the
   * ships the event names, and follows the principal one so she stays in view
   * as the moment plays out.
   */
  const focusOn = useCallback(
    (moment: { timeMs: number; ships: readonly string[]; primaryShip?: string; primaryShipId?: string | null }) => {
      clock.seek(moment.timeMs);
      const principal = moment.primaryShip ?? moment.primaryShipId ?? moment.ships[0] ?? null;
      setAppState({
        ...(principal
          ? { selectedShipId: principal, follow: { kind: 'ship' as const, shipId: principal } }
          : {}),
      });
      const points = [...moment.ships]
        .map((id) => dataset.tracksById.get(id))
        .flatMap((track) => {
          const pos = track ? interpolateTrack(track, moment.timeMs) : null;
          return pos ? [projection.forward(pos.lon, pos.lat)] : [];
        });
      if (points.length === 0) return;
      // Padded, so the pair of ships is not pressed against the screen edges.
      const MINIMUM_SPAN_M = 1600;
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const half = Math.max(
        MINIMUM_SPAN_M / 2,
        (Math.max(...xs) - Math.min(...xs)) / 2,
        (Math.max(...ys) - Math.min(...ys)) / 2,
      );
      mapRef.current?.fitTo([
        { x: cx - half, y: cy - half },
        { x: cx + half, y: cy + half },
      ]);
    },
    [clock, dataset, projection],
  );

  const setOrientation = useCallback(
    (mode: OrientationMode) => {
      setAppState({ orientationMode: mode });
      if (mode === 'compass-up' && compass.permission !== 'granted') void compass.request();
      if (mode === 'compass-up') {
        showToast(
          'A phone compass can be badly deflected by the steel structure of a large ship. If it looks wrong, use Course Up or North Up.',
          'warn',
        );
      }
    },
    [compass],
  );

  const findMe = useCallback(() => {
    if (!gps.fix) return;
    const p = projection.forward(gps.fix.lon, gps.fix.lat);
    mapRef.current?.centreOn(p.x, p.y);
    setAppState({ follow: { kind: 'user', shipId: null } });
  }, [gps.fix, projection]);

  const shipName = useCallback((id: string) => dataset.shipsById.get(id)?.displayName ?? id, [dataset]);
  /** An event's own title, so a pairing can name what attests it. */
  const eventTitle = useCallback(
    (id: string) => dataset.timeline.events.find((e) => e.id === id)?.title ?? id,
    [dataset],
  );

  /*
   * The newest dispatch worth flashing over the chart.
   *
   * Only dispatches whose ships are actually on screen: the point is to say
   * what is happening to the vessels being watched, not to narrate the whole
   * battle over the top of them. Recomputed on the coarse clock tick, so it
   * costs nothing between them.
   */
  const flashDispatch = useMemo(() => {
    if (!settings.showDispatchFlash || panelOpen) return null;
    const camera = mapRef.current?.camera();
    if (!camera) return null;
    let newest: (typeof dataset.dispatches)[number] | null = null;
    for (const d of dataset.dispatches) {
      if (d.timeMs > timeMs || timeMs - d.timeMs > 4 * 60_000) continue;
      if (!newest || d.timeMs > newest.timeMs) newest = d;
    }
    if (!newest) return null;
    const onScreen = newest.shipIds.some((id) => {
      const track = dataset.tracksById.get(id);
      const pos = track ? interpolateTrack(track, timeMs) : null;
      if (!pos) return false;
      const world = projection.forward(pos.lon, pos.lat);
      const screen = worldToScreen(camera, world.x, world.y);
      return screen.x >= 0 && screen.y >= 0 && screen.x <= camera.widthPx && screen.y <= camera.heightPx;
    });
    if (!onScreen) return null;
    /*
     * A glance's worth: whole sentences while they fit, then a clean break.
     * The first sentence alone was sometimes too little — "First shots." on its
     * own does not say whose — and the whole dispatch is far too much to read
     * out of the corner of an eye.
     */
    const GLANCE = 120;
    let sentence = '';
    for (const part of newest.text.split(/(?<=\.)\s+/)) {
      if (sentence && (sentence + ' ' + part).length > GLANCE) break;
      sentence = sentence ? `${sentence} ${part}` : part;
    }
    if (sentence.length > GLANCE) {
      sentence = `${sentence.slice(0, sentence.lastIndexOf(' ', GLANCE)).replace(/[,;:]$/, '')}…`;
    }
    const name = newest.primaryShipId ? shipName(newest.primaryShipId) : null;
    return {
      id: newest.id,
      // No point naming her twice: many dispatches open with the ship's name.
      ship: name && !sentence.startsWith(name) ? name : null,
      text: sentence,
    };
  }, [settings.showDispatchFlash, panelOpen, dataset, timeMs, projection, shipName]);

  const orderedShips = useMemo(() => [...dataset.ships].sort((a, b) => a.sortName.localeCompare(b.sortName)), [dataset]);
  const cycleShip = useCallback(
    (delta: number) => {
      if (orderedShips.length === 0) return;
      const idx = orderedShips.findIndex((s) => s.id === selectedShipId);
      const next = orderedShips[(idx + delta + orderedShips.length) % orderedShips.length];
      if (next) selectShip(next.id);
    },
    [orderedShips, selectedShipId, selectShip],
  );

  /* --- keyboard --- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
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
    if (!settings.diagnostics) return undefined;
    const id = setInterval(() => setStats(mapRef.current?.stats() ?? null), 500);
    return () => clearInterval(id);
  }, [settings.diagnostics]);

  const gpsQuality: 'none' | 'good' | 'poor' | 'stale' | 'simulated' = !gps.fix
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
    return (
      <Welcome
        appVersion={APP_VERSION}
        dataVersion={dataset.timeline.metadata.dataVersion}
        locationChoice={preferences.locationChoice}
        onOpenHelp={() => setAppState({ screen: 'help', previousScreen: 'welcome' })}
        onOpenOffline={() => setAppState({ screen: 'offline', previousScreen: 'welcome' })}
        onGo={() => {
          /*
           * One path in. The browser is asked for a position; whether it says
           * yes, no, or nothing at all, the battle starts either way and the
           * app simply carries a live vessel or it does not.
           */
          updatePreferences({ locationChoice: 'granted', seenWelcome: true });
          setAppState({ screen: 'map' });
          gps.request();
          // A definite user gesture, and iOS wants one before it will make a
          // sound; taking it here means the battle is audible from the start.
          if (getAppState().settings.soundEnabled) void audioEngine.start();
          clock.play();
        }}
      />
    );
  }

  const chartRotationForCompass = chartRotationDeg;
  const british = fleetStrength(dataset.ships, fleet, 'British');
  const allied = fleetStrength(dataset.ships, fleet, 'Allied');
  /* Portrait's shallow drawer carries the tally only; everything else waits. */
  const showFullPanel = panelStage === 'full' || landscape;
  const togglePanelSection = (key: keyof typeof panelSections): void =>
    setAppState((st) => ({ panelSections: { ...st.panelSections, [key]: !st.panelSections[key] } }));

  const nextPanelStage: PanelStage = landscape
    ? panelStage === 'closed'
      ? 'full'
      : 'closed'
    : panelStage === 'closed'
      ? 'peek'
      : panelStage === 'peek'
        ? 'full'
        : 'closed';
  const panelStageLabel = landscape
    ? panelOpen
      ? 'Collapse the dispatch panel'
      : 'Open the dispatch panel'
    : panelStage === 'closed'
      ? 'Open the fleet strength drawer'
      : panelStage === 'peek'
        ? 'Expand the panel to the whole screen'
        : 'Close the panel';


  return (
    <div
      className={`app${settings.highContrast ? ' app--contrast' : ''}${landscape ? ' app--landscape' : ' app--portrait'}`}
      data-testid="app-root"
    >
      <main className="app__map">
        <ErrorBoundary area="chart">
          <MapView
            ref={mapRef}
            dataset={dataset}
            projection={projection}
            getTimeMs={() => clock.get().timeMs}
            getFleet={reconstruct}
            options={renderOptions}
            userFix={gps.fix}
            userTrack={gps.track}
            userHeadingDeg={gps.fix?.headingDeg ?? gps.derivedCourseDeg}
            rotationDeg={chartRotationDeg}
            followTarget={followTarget}
            onSelectShip={selectShip}
            onUserPan={onUserPan}
            onUserZoom={noteCameraGesture}
            onInteraction={onChartInteraction}
            paused={!clockState.playing}
          />
        </ErrorBoundary>

        {settings.showPlaceLabels ? (
        <LivePlaceLabels
          features={dataset.geography.features}
          getCamera={getCamera}
          project={(cam, lon, lat) => {
            const w = projection.forward(lon, lat);
            const s = worldToScreen(cam, w.x, w.y);
            if (s.x < -60 || s.y < -30 || s.x > cam.widthPx + 60 || s.y > cam.heightPx + 30) return null;
            return s;
          }}
        />
        ) : null}

        <div className="app__topleft">
          {settings.showCompass ? (
            <CompassRose
              rotationDeg={chartRotationForCompass}
              palette={palette}
              onTapNorthUp={() => setAppState({ orientationMode: 'north-up', manualRotationDeg: 0 })}
            />
          ) : null}
          {settings.showScaleBar ? <LiveScaleBar getCamera={getCamera} /> : null}
          {/*
            * With the panel shut, things happen and nothing says what. One line
            * at the top left — clear of the ☰ button, which it used to sit
            * under — for ships actually on screen, and only for a few seconds.
            * It lives in this column so it stacks below the compass and the
            * scale bar when those are showing, and moves up when they are not.
            */}
          {settings.showDispatchFlash && !panelOpen ? (
            <DispatchFlash
              flash={flashDispatch}
              onOpen={(id) => {
                /*
                 * Take the chart to it: back to the moment the dispatch
                 * describes, framed on the ships it names, with the principal
                 * one selected and followed. The panel is deliberately left
                 * shut — the whole point of the tap is to watch the action,
                 * and in portrait the panel would cover it.
                 *
                 * The dispatch is found by the id the flash was showing, not
                 * by asking what is newest now: at 300× the newest has moved
                 * on within a second of it being drawn, and a tap that
                 * resolved against that could act on the wrong dispatch or,
                 * worse, silently on none.
                 */
                const d = dataset.dispatches.find((x) => x.id === id);
                if (!d) return;
                focusOn({ timeMs: d.timeMs, ships: d.shipIds, primaryShipId: d.primaryShipId });
                /*
                 * And slow down enough to watch it. The flash carries
                 * dispatches up to four historical minutes old, which at 300×
                 * is under a second of playback: framing the ships and then
                 * running straight past them answers the tap with nothing.
                 * Tapping is a request to look at something, so it takes
                 * manual control of the speed the same way choosing one from
                 * the dropdown does.
                 */
                const WATCHABLE = 30;
                if (Math.abs(clock.get().speed) > WATCHABLE) {
                  setDynamicSpeed(false);
                  clock.setSpeed(clock.get().speed < 0 ? -WATCHABLE : WATCHABLE);
                }
              }}
            />
          ) : null}
        </div>

        <div className="app__topright">
          {gps.fix?.simulated ? <span className="pill pill--warn">SIMULATED GPS</span> : null}
          <button
            type="button"
            className="btn btn--icon"
            onClick={() => {
              onInteraction();
              setMenuOpen((v) => !v);
            }}
            aria-label="Menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
          >
            ☰
          </button>
        </div>



        {settings.showLegend ? (
          <Legend
            palette={palette}
            onClose={() => updateSettings({ showLegend: false })}
            decorativeNote={battle.decorativeChartMarkings.note}
          />
        ) : null}

        {follow.kind === 'none' && previousFollow.kind !== 'none' ? (
          <button
            type="button"
            className="btn btn--resume"
            onClick={() => setAppState({ follow: previousFollow })}
          >
            Resume following {previousFollow.kind === 'user' ? 'my ship' : shipName(previousFollow.shipId ?? '')}
          </button>
        ) : null}

        {!landscape ? (
          <p className="rotatehint" role="note">
            {/* A phone quietly turning on its side says it faster than a sentence. */}
            <svg className="rotatehint__icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <rect x="8" y="2" width="8" height="20" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <line x1="10.6" y1="4.4" x2="13.4" y2="4.4" stroke="currentColor" strokeWidth="1.2" />
            </svg>
            More chart sideways
          </p>
        ) : null}

        {settings.diagnostics && stats ? (
          <div className="diagnostics-overlay" aria-hidden="true">
            {stats.fps} fps · {stats.drawCalls} draws · {stats.particles} particles · {stats.visibleVessels} vessels ·{' '}
            {stats.backend}
          </div>
        ) : null}

        {toast ? (
          <div className={`toast toast--${toast.tone}`} role="status" aria-live="polite">
            {toast.text}
            <button type="button" className="toast__close" onClick={clearToast} aria-label="Dismiss">
              ✕
            </button>
          </div>
        ) : null}

        {!controlsVisible ? (
          <MinimalHud
            timeMs={timeMs}
            playing={clockState.playing}
            reverse={clockState.speed < 0}
            speed={clockState.speed}
            gpsQuality={gpsQuality}
            online={online}
            onReveal={revealControls}
          />
        ) : null}

        <Controls
          visible={controlsVisible}
          timeMs={timeMs}
          startMs={bounds.startMs}
          endMs={bounds.endMs}
          playing={clockState.playing}
          speed={clockState.speed}
          markers={markers}
          precisionLabel={currentPrecision}
          onPlayPause={() => clock.toggle()}
          onReset={() => {
            clock.reset();
            setAppState({ selectedShipId: null, dispatchFilterShipId: null });
          }}
          onSeek={(ms) => clock.seek(ms)}
          onStep={(ms) => clock.step(ms)}
          dynamicSpeed={dynamicSpeed}
          onSpeed={(s) => {
            setDynamicSpeed(false);
            clock.setSpeed(s);
          }}
          onDynamicSpeed={() => setDynamicSpeed(true)}
          soundEnabled={settings.soundEnabled}
          onToggleSound={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
          onReverse={() => clock.reverse()}
          onScrubStart={() => {
            clock.scrubbing = true;
            holdControls('scrub', true);
          }}
          onScrubEnd={() => {
            clock.scrubbing = false;
            holdControls('scrub', false);
          }}
          onZoom={(f) => {
            // A press of + or − is as much a camera gesture as a pinch: the
            // automatic camera must stand off from it for the same six seconds,
            // and like a pinch it does not give up a followed ship.
            noteCameraGesture();
            mapRef.current?.zoomBy(f);
          }}
          viewMode={viewMode}
          onViewMode={(mode) => setAppState({ viewMode: mode })}
          onInteraction={onInteraction}
          onHoverChange={(hovering) => holdControls('hover', hovering)}
        />
      </main>

        <MainMenu
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          viewMode={viewMode}
          onViewMode={(mode) => setAppState({ viewMode: mode })}
          orientationMode={orientationMode}
          onOrientationMode={setOrientation}
          headingSourceLabel={HEADING_SOURCE_LABEL[headingEstimate.source]}
          gpsAvailable={Boolean(gps.fix)}
          showLegend={settings.showLegend}
          showFleetStrength={settings.showFleetStrength}
          onToggleLegend={() => updateSettings({ showLegend: !settings.showLegend })}
          onToggleFleetStrength={() => updateSettings({ showFleetStrength: !settings.showFleetStrength })}
          pinned={settings.controlsPinned}
          onTogglePin={() => updateSettings({ controlsPinned: !settings.controlsPinned })}
          onFindMe={findMe}
          onOpenEvents={() => setEventsOpen(true)}
          onOpenScreen={(next) => setAppState({ screen: next, previousScreen: 'map' })}
        />

      <aside
        className={`app__panel${panelOpen ? '' : ' app__panel--closed'}${
          panelStage === 'peek' ? ' app__panel--peek' : ''
        }${panelStage === 'full' ? ' app__panel--full' : ''}`}
        style={landscape ? { width: `${panelWidth}px` } : undefined}
        aria-label="Battle Dispatches and ship information"
        {...panelSwipe}
      >
        {/*
          * One handle, three states in portrait: shut, a shallow drawer with the
          * tally in it, and the whole screen. In landscape there is room for the
          * column at once, so it is simply open or shut.
          */}
        <button
          type="button"
          className="app__panel-handle"
          onClick={() => setAppState({ panelStage: nextPanelStage })}
          aria-expanded={panelOpen}
          aria-label={panelStageLabel}
        >
          {landscape ? (panelOpen ? '›' : '‹') : panelStage === 'full' ? '⌄' : '⌃'}
        </button>
        {panelOpen ? (
          <>
            {landscape ? (
              <div
                className="app__splitter"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize the dispatch panel"
                aria-valuenow={panelWidth}
                aria-valuemin={260}
                aria-valuemax={560}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') setAppState({ panelWidth: Math.min(560, panelWidth + 24) });
                  if (e.key === 'ArrowRight') setAppState({ panelWidth: Math.max(260, panelWidth - 24) });
                }}
                onPointerDown={(e) => {
                  const startX = e.clientX;
                  const startWidth = panelWidth;
                  const move = (ev: PointerEvent): void => {
                    setAppState({ panelWidth: Math.max(260, Math.min(560, startWidth - (ev.clientX - startX))) });
                  };
                  const up = (): void => {
                    window.removeEventListener('pointermove', move);
                    window.removeEventListener('pointerup', up);
                  };
                  window.addEventListener('pointermove', move);
                  window.addEventListener('pointerup', up);
                }}
              />
            ) : null}
            <div className="app__panel-stack">
            {/*
              * One column of collapsible sections, all with the same chrome.
              * Some of it used to close with an ✕ that could only be undone
              * through the menu, and some with its own ▾: two conventions for
              * the same idea, side by side.
              *
              * In portrait's shallow drawer only the tally is shown — that is
              * what the drawer is for — and asking for the whole screen brings
              * the rest with it.
              */}
            {settings.showFleetStrength ? (
              <PanelSection
                title="Fleet strength"
                summary={`${british.effective} v ${allied.effective} fighting`}
                open={panelSections.strength}
                onToggle={() => togglePanelSection('strength')}
                /*
                 * Dismissing it is a real preference and is kept, but it used
                 * to be kept silently: the × wrote the setting away and there
                 * was nothing on screen to say the tally had been switched off
                 * rather than lost, or where to switch it back on. It is shown
                 * by default; this is the note for anyone who turns it off.
                 */
                onDismiss={() => {
                  updateSettings({ showFleetStrength: false });
                  showToast('Fleet strength hidden. Turn it back on from the ☰ menu.');
                }}
              >
                <FleetStrength british={british} allied={allied} />
              </PanelSection>
            ) : null}

            {showFullPanel && selectedShip && selectedState ? (
              <PanelSection
                title={selectedShip.displayName}
                tone="ship"
                summary={statusLabel(selectedState.status)}
                open={panelSections.ship}
                onToggle={() => togglePanelSection('ship')}
                onDismiss={() => selectShip(null)}
              >
                <ShipRecord
                  ship={selectedShip}
                  state={selectedState}
                  sources={dataset.sources.sources}
                  engagements={dataset.timeline.engagements}
                  shipName={shipName}
                  eventTitle={eventTitle}
                  following={follow.kind === 'ship' && follow.shipId === selectedShipId}
                  onPrevious={() => cycleShip(-1)}
                  onNext={() => cycleShip(1)}
                  onFollow={() =>
                    setAppState({
                      follow:
                        follow.kind === 'ship' && follow.shipId === selectedShipId
                          ? { kind: 'none', shipId: null }
                          : { kind: 'ship', shipId: selectedShipId },
                    })
                  }
                  onFilterDispatches={() => setAppState({ dispatchFilterShipId: selectedShipId })}
                />
              </PanelSection>
            ) : null}

            {showFullPanel && gps.fix ? (
              <PanelSection
                title={gps.fix.simulated ? 'Simulated position' : 'Your position'}
                summary={`${gps.fix.lat.toFixed(3)}°, ${gps.fix.lon.toFixed(3)}°`}
                open={panelSections.position}
                onToggle={() => togglePanelSection('position')}
              >
                <PositionPanel
                  fix={gps.fix}
                  speedKn={gps.speedKn}
                  courseDeg={gps.fix?.headingDeg ?? gps.derivedCourseDeg}
                  ageMs={gps.ageMs}
                  stale={gps.stale}
                  theatreLabel={theatreLabel}
                  distanceToCapeM={distanceToCape}
                  distanceToCentreM={distanceToCentre}
                  onClearTrack={gps.clearTrack}
                  headingSourceLabel={HEADING_SOURCE_LABEL[headingEstimate.source]}
                  headingQuality={headingEstimate.quality}
                />
              </PanelSection>
            ) : null}

            {showFullPanel ? (
              <PanelSection
                title="Battle Dispatches"
                open={panelSections.dispatches}
                onToggle={() => togglePanelSection('dispatches')}
                fill
              >
                <DispatchFeed
                  dispatches={dataset.dispatches}
                  visibleUpToMs={timeMs}
                  selectedShipId={selectedShipId}
                  filterShipId={dispatchFilterShipId}
                  categoryFilter={dispatchCategoryFilter}
                  sources={dataset.sources.sources}
                  shipName={shipName}
                  onSelectShip={selectShip}
                  onSeek={focusOn}
                  onFilterShip={(id) => setAppState({ dispatchFilterShipId: id })}
                  onFilterCategory={(c) => setAppState({ dispatchCategoryFilter: c })}
                  onInteraction={onInteraction}
                />
              </PanelSection>
            ) : null}

            {showFullPanel ? (
              <PanelSection
                title="All vessels"
                open={panelSections.ship && !selectedShip}
                onToggle={() => togglePanelSection('ship')}
              >
                <ShipList
                  ships={orderedShips}
                  selected={selectedShip}
                  search={shipSearch}
                  nationFilter={shipNationFilter}
                  statusFilter={shipStatusFilter}
                  fleetStates={fleet}
                  onSearch={(v) => setAppState({ shipSearch: v })}
                  onToggleNation={(n) =>
                    setAppState((st) => ({ shipNationFilter: { ...st.shipNationFilter, [n]: !st.shipNationFilter[n] } }))
                  }
                  onToggleStatus={(st2) =>
                    setAppState((st) => ({ shipStatusFilter: { ...st.shipStatusFilter, [st2]: !st.shipStatusFilter[st2] } }))
                  }
                  onSelect={selectShip}
                  onInteraction={onInteraction}
                />
              </PanelSection>
            ) : null}
            </div>
          </>
        ) : null}
      </aside>

      <div aria-live="polite" className="visually-hidden">
        {selectedShip && selectedState
          ? `${selectedShip.displayName}: ${selectedState.status}, controlled by ${selectedState.controlledBy}, at ${formatBattleTime(timeMs)}.`
          : ''}
      </div>

      {screen === 'help' ? <HelpScreen onClose={() => setAppState({ screen: 'map' })} /> : null}
      {screen === 'credits' ? (
        <CreditsScreen
          onClose={() => setAppState({ screen: 'map' })}
          sources={dataset.sources}
          ships={dataset.shipsFile}
          timeline={dataset.timeline}
          geography={dataset.geography}
          appVersion={APP_VERSION}
        />
      ) : null}
      {screen === 'offline' ? (
        <OfflineScreen
          onClose={() => setAppState({ screen: 'map' })}
          swStatus={swStatus}
          lastVerification={preferences.lastOfflineVerification}
          onVerified={(iso) => updatePreferences({ lastOfflineVerification: iso })}
        />
      ) : null}
      {screen === 'settings' ? (
        <SettingsScreen
          onClose={() => setAppState({ screen: 'map' })}
          settings={settings}
          onChange={updateSettings}
          wakeLockSupported={wakeLock.supported}
          wakeLockHeld={wakeLock.held}
          onOpenDiagnostics={() => setAppState({ screen: 'diagnostics' })}
        />
      ) : null}
      {screen === 'diagnostics' ? (
        <DiagnosticsScreen
          onClose={() => setAppState({ screen: 'map' })}
          stats={stats}
          backend={mapRef.current?.backend() ?? null}
        />
      ) : null}
      {eventsOpen ? (
        <EventListScreen
          onClose={() => setEventsOpen(false)}
          events={dataset.timeline.events.filter((e) => e.marker || e.type === 'strike' || e.type === 'capture')}
          onJump={focusOn}
        />
      ) : null}
      {narrow && !landscape ? null : null}
    </div>
  );
}
