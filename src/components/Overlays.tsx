import { useEffect, useState } from 'react';
import { compassPoint, metresToNauticalMiles } from '@/geo/geodesy';
import type { CameraState } from '@/render/camera';
import type { FleetStrength } from '@/sim/state';
import { hex, statusLabel, type Palette } from '@/render/palette';
import { formatBattleTime } from '@/sim/timeline';
import type { GeoFeature } from '@/types/data';

/** Compass rose. Always points at true north whatever the chart rotation. */
export function CompassRose({
  rotationDeg,
  onTapNorthUp,
  palette,
}: {
  rotationDeg: number;
  onTapNorthUp: () => void;
  palette: Palette;
}): JSX.Element {
  return (
    <button
      type="button"
      className="compass"
      onClick={onTapNorthUp}
      aria-label={`Compass rose. Chart rotated ${Math.round(((rotationDeg % 360) + 360) % 360)} degrees. Tap to return to North Up.`}
      title="Tap to return to North Up"
    >
      <svg viewBox="-50 -50 100 100" width="60" height="60" aria-hidden="true">
        <circle r="46" fill="rgba(8,26,34,0.72)" stroke={hex(palette.brass)} strokeWidth="1.5" />
        <g transform={`rotate(${-rotationDeg})`}>
          <polygon points="0,-40 8,0 0,10 -8,0" fill={hex(palette.nations.British)} />
          <polygon points="0,40 8,0 0,-10 -8,0" fill={hex(palette.ink)} opacity="0.55" />
          <text x="0" y="-44" textAnchor="middle" fontSize="14" fill={hex(palette.brass)} fontFamily="Georgia, serif">
            N
          </text>
        </g>
      </svg>
    </button>
  );
}

/** Scale bar. Recomputed from the camera scale, in nautical miles and metres. */
export function ScaleBar({ metresPerPixel }: { metresPerPixel: number }): JSX.Element {
  const targetPx = 110;
  const rawM = metresPerPixel * targetPx;
  const nice = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000];
  const chosen = nice.find((n) => n >= rawM) ?? nice[nice.length - 1] ?? 1000;
  const widthPx = chosen / metresPerPixel;
  const nm = metresToNauticalMiles(chosen);
  return (
    <div className="scalebar" aria-label={`Scale bar: ${chosen} metres, ${nm.toFixed(2)} nautical miles`}>
      <div className="scalebar__bar" style={{ width: `${widthPx}px` }} />
      <span className="scalebar__label">
        {chosen >= 1000 ? `${(chosen / 1000).toFixed(chosen >= 10_000 ? 0 : 1)} km` : `${chosen} m`} ·{' '}
        {nm >= 1 ? `${nm.toFixed(1)} nm` : `${(nm * 10).toFixed(1)} cables`}
      </span>
    </div>
  );
}

/** Place labels, drawn in HTML so they always stay upright and are selectable. */
export function PlaceLabels({
  features,
  project,
}: {
  features: GeoFeature[];
  project: (lon: number, lat: number) => { x: number; y: number } | null;
}): JSX.Element {
  return (
    <div className="placelabels" aria-hidden="true">
      {features.map((f) => {
        if (f.properties.kind !== 'settlement' && f.properties.kind !== 'cape') return null;
        const c = f.geometry.coordinates;
        const p = project(c[0] as number, c[1] as number);
        if (!p) return null;
        return (
          <span
            key={f.properties.osmId}
            className={`placelabel placelabel--${f.properties.kind} placelabel--rank${f.properties.rank}`}
            style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
          >
            {f.properties.name}
          </span>
        );
      })}
    </div>
  );
}

function sameCamera(a: CameraState | null, b: CameraState | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.centreX === b.centreX &&
    a.centreY === b.centreY &&
    a.scale === b.scale &&
    a.rotationDeg === b.rotationDeg &&
    a.widthPx === b.widthPx &&
    a.heightPx === b.heightPx
  );
}

/**
 * The HTML overlays that sit on the chart and move with it.
 *
 * The camera lives in a ref inside `MapView` and is mutated by the pointer
 * handlers and the animation loop, neither of which causes a React render. A
 * parent that read it during its own render would leave these labels and the
 * scale bar frozen at wherever they were when the parent last happened to
 * re-render — during playback, potentially many historical minutes later.
 * Watching the camera each frame keeps them attached to the chart, and because
 * the state lives here, a camera change re-renders these few nodes rather than
 * the whole application.
 */
export function useLiveCamera(getCamera: () => CameraState | null): CameraState | null {
  const [camera, setCamera] = useState<CameraState | null>(getCamera);
  useEffect(() => {
    let frame = 0;
    const watch = (): void => {
      frame = requestAnimationFrame(watch);
      const next = getCamera();
      setCamera((prev) => (sameCamera(prev, next) ? prev : next));
    };
    frame = requestAnimationFrame(watch);
    return () => cancelAnimationFrame(frame);
  }, [getCamera]);
  return camera;
}

/** Place labels that follow the chart. */
export function LivePlaceLabels({
  features,
  getCamera,
  project,
}: {
  features: GeoFeature[];
  getCamera: () => CameraState | null;
  project: (camera: CameraState, lon: number, lat: number) => { x: number; y: number } | null;
}): JSX.Element | null {
  const camera = useLiveCamera(getCamera);
  if (!camera) return null;
  return <PlaceLabels features={features} project={(lon, lat) => project(camera, lon, lat)} />;
}

/** Scale bar that follows the chart's zoom. */
export function LiveScaleBar({ getCamera }: { getCamera: () => CameraState | null }): JSX.Element | null {
  const camera = useLiveCamera(getCamera);
  if (!camera) return null;
  return <ScaleBar metresPerPixel={1 / Math.max(1e-6, camera.scale)} />;
}

export interface LegendProps {
  palette: Palette;
  onClose: () => void;
  decorativeNote: string;
}

/**
 * Map legend.
 *
 * Shown or hidden from the ☰ menu and from Settings rather than by a button on
 * the chart: every square centimetre of a phone screen given to furniture is
 * one taken from the battle.
 */
export function Legend({ palette, onClose, decorativeNote }: LegendProps): JSX.Element {
  const swatch = (colour: number): JSX.Element => (
    <span className="legend__swatch" style={{ background: hex(colour) }} aria-hidden="true" />
  );
  return (
    <section className="legend legend--open" aria-label="Map legend">
      <div className="legend__body">
        <button type="button" className="btn btn--icon legend__close" onClick={onClose} aria-label="Hide the legend">
          ✕
        </button>
          <h3>National affiliation</h3>
          <ul>
            <li>{swatch(palette.nations.British)} British — hull outline: solid stripe</li>
            <li>{swatch(palette.nations.French)} French — hull outline: chevron</li>
            <li>{swatch(palette.nations.Spanish)} Spanish — hull outline: dotted</li>
          </ul>
          <h3>Current control</h3>
          <p>
            The hull fill shows who controls the vessel <em>at the selected time</em>. The outline always keeps the
            vessel's original nationality, so a captured ship shows both.
          </p>
          <h3>Status</h3>
          <ul>
            <li>⚑ {statusLabel('captured')} — hull takes the captor's colour, outline stays original</li>
            <li>▽ {statusLabel('colours-struck')} — colours down, no replacement ensign shown</li>
            <li>⊘ {statusLabel('disabled')} / ✕ {statusLabel('dismasted')} — amber hull, dashed outline</li>
            <li>▲ {statusLabel('on-fire')} · ▼ {statusLabel('sinking')} · ✚ {statusLabel('sunk')} — dark charcoal</li>
            <li>→ {statusLabel('withdrawing')}</li>
          </ul>
          <h3>Flag state</h3>
          <p>
            A drawn ensign is what the vessel is flying. A bare staff means her colours are down and no replacement is
            documented — that is deliberately <em>not</em> the same thing as being under the captor's control.
          </p>
          <h3>Uncertainty</h3>
          <p>
            When enabled, a translucent halo shows the reconstruction's positional uncertainty for that vessel at that
            moment. It is not a measured position.
          </p>
          <h3>Your vessel</h3>
          <p>
            {swatch(palette.user)} A modern chevron with an accuracy circle — deliberately unlike every historical
            marker. A hollow chevron means a simulated position.
          </p>
          <h3>Chart decoration</h3>
        <p className="legend__note">{decorativeNote}</p>
      </div>
    </section>
  );
}

export interface HudProps {
  timeMs: number;
  playing: boolean;
  reverse: boolean;
  speed: number;
  gpsQuality: 'none' | 'good' | 'poor' | 'stale' | 'simulated';
  online: boolean;
  onReveal: () => void;
}

/** The minimal HUD that stays visible once the controls have faded. */
export function MinimalHud({ timeMs, playing, reverse, speed, gpsQuality, online, onReveal }: HudProps): JSX.Element {
  const gpsLabel: Record<HudProps['gpsQuality'], string> = {
    none: 'GPS off',
    good: 'GPS good',
    poor: 'GPS weak',
    stale: 'GPS stale',
    simulated: 'GPS simulated',
  };
  /*
   * One line, fixed width per field.
   *
   * The strip used to grow and shrink as the clock ticked and the speed
   * changed, so it twitched its way through the battle. Every field now has a
   * reserved width and tabular figures, and the hint is an icon rather than
   * four words, so the whole thing is the same size from first light to dusk.
   */
  return (
    <button type="button" className="hud" onClick={onReveal} aria-label="Show the controls">
      <span className="hud__time">{formatBattleTime(timeMs)}</span>
      <span className={`hud__state${reverse ? ' hud__state--reverse' : ''}`}>
        {playing ? `${reverse ? '◀' : '▶'} ${Math.abs(speed)}×` : '❚❚'}
      </span>
      <span className={`hud__gps hud__gps--${gpsQuality}`} title={gpsLabel[gpsQuality]}>
        {gpsQuality === 'none' ? '⌖' : '⌖'}
      </span>
      {!online ? (
        <span className="hud__offline" title="Offline">
          ⚡︎
        </span>
      ) : null}
      <span className="hud__hint" aria-hidden="true">
        ⌃
      </span>
      <span className="visually-hidden">
        {gpsLabel[gpsQuality]}
        {online ? '' : ', offline'}. Tap to show the controls.
      </span>
    </button>
  );
}

/** Live position readout. */
export function PositionPanel({
  fix,
  speedKn,
  courseDeg,
  ageMs,
  stale,
  theatreLabel,
  distanceToCapeM,
  distanceToCentreM,
  onClearTrack,
  headingSourceLabel,
  headingQuality,
}: {
  fix: { lat: number; lon: number; accuracyM: number | null; simulated: boolean } | null;
  speedKn: number | null;
  courseDeg: number | null;
  ageMs: number | null;
  stale: boolean;
  theatreLabel: string;
  distanceToCapeM: number | null;
  distanceToCentreM: number | null;
  onClearTrack: () => void;
  headingSourceLabel: string;
  headingQuality: number;
}): JSX.Element {
  const [open, setOpen] = useState(true);
  if (!fix) {
    return (
      <section className="position position--empty" aria-label="Your position">
        <p>No live position. The historical reconstruction works fully without GPS.</p>
      </section>
    );
  }
  return (
    <section className={`position${stale ? ' position--stale' : ''}`} aria-label="Your position">
      <button type="button" className="position__toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {fix.simulated ? 'SIMULATED position' : 'Your position'} {open ? '▾' : '▸'}
      </button>
      {open ? (
        <dl className="position__grid">
          <div>
            <dt>Latitude</dt>
            <dd>{fix.lat.toFixed(5)}°</dd>
          </div>
          <div>
            <dt>Longitude</dt>
            <dd>{fix.lon.toFixed(5)}°</dd>
          </div>
          <div>
            <dt>Accuracy</dt>
            <dd>{fix.accuracyM === null ? 'unknown' : `± ${Math.round(fix.accuracyM)} m`}</dd>
          </div>
          <div>
            <dt>Speed</dt>
            <dd>{speedKn === null ? 'unknown' : `${speedKn.toFixed(1)} kn`}</dd>
          </div>
          <div>
            <dt>Course</dt>
            <dd>
              {courseDeg === null ? 'unknown' : `${Math.round(courseDeg)}° ${compassPoint(courseDeg)}`}
            </dd>
          </div>
          <div>
            <dt>Fix age</dt>
            <dd className={stale ? 'position__warn' : ''}>
              {ageMs === null ? '—' : `${Math.round(ageMs / 1000)} s`}
              {stale ? ' (stale — not live)' : ''}
            </dd>
          </div>
          <div>
            <dt>Cape Trafalgar</dt>
            <dd>{distanceToCapeM === null ? '—' : `${(distanceToCapeM / 1000).toFixed(2)} km`}</dd>
          </div>
          <div>
            <dt>Theatre centre</dt>
            <dd>{distanceToCentreM === null ? '—' : `${(distanceToCentreM / 1000).toFixed(2)} km`}</dd>
          </div>
          <div className="position__wide">
            <dt>Battle theatre</dt>
            <dd>{theatreLabel}</dd>
          </div>
          <div className="position__wide">
            <dt>Chart heading from</dt>
            <dd>
              {headingSourceLabel}
              <span className="quality" aria-label={`Heading quality ${Math.round(headingQuality * 100)} per cent`}>
                <span className="quality__fill" style={{ width: `${Math.round(headingQuality * 100)}%` }} />
              </span>
            </dd>
          </div>
          <div className="position__wide">
            <button type="button" className="btn btn--small" onClick={onClearTrack}>
              Clear movement track
            </button>
          </div>
        </dl>
      ) : null}
    </section>
  );
}

/**
 * Fleet strength.
 *
 * A running tally of both sides at the displayed moment, counted from the same
 * reconstructed state the chart is drawing. Ships of the line only — the
 * measure every contemporary account uses — and each vessel is counted under
 * the flag she began the day with, so a prize is a loss to one side and a gain
 * to the other rather than being counted twice.
 */
export function FleetStrengthPanel({
  british,
  allied,
  onClose,
}: {
  british: FleetStrength;
  allied: FleetStrength;
  onClose: () => void;
}): JSX.Element {
  const row = (label: string, a: number, b: number, tone?: string): JSX.Element => (
    <tr className={tone ? `strength__row strength__row--${tone}` : 'strength__row'}>
      <th scope="row">{label}</th>
      <td>{a}</td>
      <td>{b}</td>
    </tr>
  );
  return (
    <section className="strength" aria-label="Fleet strength">
      <div className="strength__head">
        <h2>Fleet strength</h2>
        <button
          type="button"
          className="btn btn--icon btn--small"
          onClick={onClose}
          aria-label="Hide the fleet strength panel"
        >
          ✕
        </button>
      </div>
      <table className="strength__table">
        <caption className="visually-hidden">Ships of the line by state, at the moment shown on the timeline</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">State</span>
            </th>
            <th scope="col">Britain</th>
            <th scope="col">Combined</th>
          </tr>
        </thead>
        <tbody>
          {row('Fighting', british.effective, allied.effective, 'good')}
          {row('Crippled', british.crippled, allied.crippled, 'warn')}
          {row('Struck or taken', british.lost, allied.lost, 'bad')}
          {row('Sunk or blown up', british.destroyed, allied.destroyed, 'bad')}
        </tbody>
      </table>
      {/* The rest is a footnote rather than four more rows of table on a phone. */}
      <p className="strength__footnote">
        Prizes held {british.prizes}/{allied.prizes} · started {british.started}/{allied.started} · ships of the line
        only, each counted under the flag she began the day under.
      </p>
    </section>
  );
}
