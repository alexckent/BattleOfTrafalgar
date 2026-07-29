import { useCallback, useEffect, useState } from 'react';
import { clearDiagnostics, collectDiagnostics, diagnosticEntries, onDiagnostic } from '@/app/diagnostics';
import { resetLocalSettings, type Settings } from '@/app/store';
import {
  formatBytes,
  requestPersistence,
  storageStatus,
  verifyOfflinePackage,
  type StorageEstimate,
  type VerificationResult,
} from '@/offline/integrity';
import { applyUpdate, purgeOfflinePackage, type ServiceWorkerStatus } from '@/offline/register';
import type { GeographyFile, ShipsFile, SourcesFile, TimelineFile } from '@/types/data';
import type { RendererStats } from '@/render/types';

export function Screen({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}): JSX.Element {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="screen" role="dialog" aria-modal="true" aria-label={title}>
      <div className="screen__bar">
        <h1>{title}</h1>
        <button type="button" className="btn" onClick={onClose} autoFocus>
          Close
        </button>
      </div>
      <div className="screen__body">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function HelpScreen({ onClose }: { onClose: () => void }): JSX.Element {
  return (
    <Screen title="Help" onClose={onClose}>
      <section>
        <h2>Playback</h2>
        <ul>
          <li>
            <strong>Play / Pause</strong> — the large ► button. The space bar does the same on a keyboard.
          </li>
          <li>
            <strong>Speed</strong> — the dropdown starts on <strong>Dynamic</strong>, which runs the six-hour approach
            at 300× and drops to 120× the moment the first shots are fired. Fixed speeds of 1×, 5×, 10×, 30×, 60×,
            120× and 300× are there too, and can be changed while it is running, in either direction of travel.
          </li>
          <li>
            <strong>Sound</strong> — the 🔊 button on the bar mutes and unmutes. Everything you hear is synthesised on
            the device; no audio is downloaded.
          </li>
          <li>
            <strong>Reverse</strong> — the ⇄ button flips the direction. A red “REVERSE” indicator appears while
            playing backwards.
          </li>
          <li>
            <strong>Scrub</strong> — drag the timeline. Small ◄ ► steps move one historical minute; ⏪ ⏩ move ten.
            Left and right arrow keys do the same, with Shift for the larger jump.
          </li>
          <li>
            <strong>Events</strong> — in the ☰ menu; it lists every major moment, and tapping one jumps straight to
            it. The small notches on the timeline do the same thing.
          </li>
          <li>
            <strong>Showing and hiding the timeline</strong> — the bar stays out of the way until you ask for it. Tap
            the strip marked <em>tap to show controls</em> to bring it up; touching the chart — a pan, a pinch, or a
            tap on a ship or open water — puts it away again, so the battle has the whole screen. <strong>Pin controls
            open</strong> in the ☰ menu keeps it up permanently.
          </li>
        </ul>
      </section>
      <section>
        <h2>How the chart follows the battle</h2>
        <ul>
          <li>
            <strong>Fit to battle</strong> (the default) re-frames the whole action every few seconds. The fleets
            spread over some fifteen kilometres during the afternoon, so a view framed at noon would leave half the
            action off-screen by four o’clock.
          </li>
          <li>
            <strong>Fixed</strong> leaves the chart exactly where you put it and never moves it.
          </li>
          <li>
            <strong>Show action</strong> closes in on the ships named by each new dispatch and keeps them in frame as
            they sail, so the chart follows the story as it is told.
          </li>
          <li>
            Whichever is chosen, panning, pinching or zooming takes precedence: the chart stops moving itself for a
            few seconds and then carries on.
          </li>
        </ul>
      </section>
      <section>
        <h2>Fleet strength</h2>
        <p>
          The <strong>Fleet strength</strong> panel, at the head of the side panel, counts both sides at the moment on
          the timeline: still fighting, crippled, struck or taken, and sunk or blown up. Ships of the line only — the measure every
          contemporary account uses — and each vessel is counted under the flag she began the day under, so a prize is
          a loss to one side and a gain to the other rather than being counted twice.
        </p>
      </section>
      <section>
        <h2>The chart</h2>
        <ul>
          <li>
            Pinch with two fingers to zoom; drag to pan; double-tap to zoom in on a point. On a laptop, a trackpad
            pinch or the scroll wheel zooms about the pointer.
          </li>
          <li>Tap a vessel to select her. Tap open water to clear the selection.</li>
          <li>
            Panning by hand leaves any follow mode. The “Resume follow” button puts you back where you were.
          </li>
        </ul>
      </section>
      <section>
        <h2>Orientation modes</h2>
        <ul>
          <li>
            <strong>North Up</strong> — true north at the top. Always available, and the safe fallback.
          </li>
          <li>
            <strong>Course Up</strong> — the chart turns so that your vessel's direction of travel is up. This is the
            preferred mode aboard a moving ship.
          </li>
          <li>
            <strong>Compass Up</strong> — the chart turns with the way the phone is pointing.
          </li>
          <li>
            <strong>Free Rotation</strong> — you set the angle yourself.
          </li>
        </ul>
        <h3>Course over ground is not the same as a compass heading</h3>
        <p>
          <em>Course over ground</em> comes from GPS: it is the direction you are actually travelling across the
          seabed. It is reliable when you are moving, and meaningless when you are not — so the app ignores it below
          about 1.5 knots, and never calculates a course from movement smaller than twice the GPS accuracy radius.
        </p>
        <p>
          A <em>compass heading</em> comes from the phone's magnetometer: it is the direction the phone is pointing.
          On a cruise ship it can be badly wrong. You are standing inside a very large steel structure, often near
          motors, davits and bulkheads, all of which deflect the magnetic field. If Compass Up looks wrong, it
          probably is — use Course Up or North Up instead. The app always shows which source it is using and a
          quality bar for it.
        </p>
      </section>
      <section>
        <h2>What is reconstructed, and what is not</h2>
        <p>
          The order of battle, the divisions, who fought whom, and the documented events and their times are
          historical. The <strong>metre-by-metre position of any vessel at any minute is not</strong>. Nobody recorded
          it, and this application does not pretend otherwise.
        </p>
        <p>Every keyframe and every event carries a confidence rating:</p>
        <ul>
          <li>
            <span className="badge badge--documented">documented</span> — directly attested by a contemporary record
            or a specialist maritime institution.
          </li>
          <li>
            <span className="badge badge--high-confidence-reconstruction">high-confidence reconstruction</span> —
            agreed within a narrow range by multiple recognised sources.
          </li>
          <li>
            <span className="badge badge--approximate">approximate</span> — the order and rough timing are supported;
            the exact minute is reconstructed.
          </li>
          <li>
            <span className="badge badge--disputed">disputed</span> — recognised sources materially disagree, and the
            disagreement is recorded rather than hidden.
          </li>
        </ul>
        <p>
          Turn on <strong>Uncertainty overlays</strong> in Settings to see, as a translucent halo around each vessel,
          how loosely her position is actually known at that moment.
        </p>
      </section>
      <section>
        <h2>Colours, control and flags</h2>
        <p>
          A vessel's <strong>hull fill</strong> is her controlling force at the selected time. Her{' '}
          <strong>outline</strong> always keeps her original nationality, so a captured ship shows both at once. Every
          status also has a symbol and an outline pattern, so nothing depends on colour alone.
        </p>
        <p>
          The <strong>ensign</strong> drawn at her stern is what she is actually flying. When a ship strikes, her
          colours come down and a bare staff is shown. She does <em>not</em> suddenly hoist a British ensign: the flag
          only changes when the event data supports it, and an inferred flag change is labelled “reconstructed”.
        </p>
      </section>
      <section>
        <h2>Installing it on the Home Screen</h2>
        <h3>iPhone and iPad</h3>
        <ol>
          <li>Open the app in Safari over HTTPS. It must be Safari; other iOS browsers cannot install it.</li>
          <li>
            Tap the <strong>Share</strong> button (the square with the arrow).
          </li>
          <li>
            Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
          </li>
          <li>Launch it from the Home Screen icon — it opens full screen, with no browser chrome.</li>
        </ol>
        <h3>Android</h3>
        <ol>
          <li>Open the app in Chrome (Edge, Samsung Internet, Brave and Firefox work too).</li>
          <li>
            Tap the <strong>Install app</strong> prompt, or the install icon in the address bar. If neither appears,
            open <strong>⋮</strong> and choose <strong>Add to Home screen</strong> → <strong>Install</strong>.
          </li>
          <li>
            Launch it from the app drawer or the Home screen. Android keeps it as a real installed app, so its storage
            is much less likely to be evicted than on iOS.
          </li>
        </ol>
        <p>
          Either way, run the <strong>Offline readiness check</strong> before you lose signal, and confirm it in
          Airplane Mode.
        </p>
      </section>
      <section>
        <h2>Permissions</h2>
        <p>
          <strong>Location</strong> is requested only when you press GO. If you refused earlier: iPhone{' '}
          <strong>Settings › Privacy &amp; Security › Location Services</strong>, find Safari or this app, and choose{' '}
          <strong>While Using the App</strong>.
        </p>
        <p>
          <strong>Motion &amp; Orientation</strong> (the compass) is requested only from the compass button. If you
          refused: <strong>Settings › Apps › Safari › Motion &amp; Orientation Access</strong>, then reload.
        </p>
        <p>Refusing either one costs you nothing but the live overlay: the whole reconstruction still works.</p>
      </section>
      <section>
        <h2>Checking it works offline before you sail</h2>
        <ol>
          <li>
            Open <strong>Offline readiness</strong> and run the check while you still have a connection. It verifies
            every file against a SHA-256 digest recorded at build time.
          </li>
          <li>Wait for “verified”, and note the file count and version.</li>
          <li>Turn on Airplane Mode.</li>
          <li>Close the app completely (swipe it away from the app switcher).</li>
          <li>Open it again from the Home Screen. It should start normally and show the OFFLINE indicator.</li>
        </ol>
      </section>
    </Screen>
  );
}

/* ------------------------------------------------------------------ */

export function CreditsScreen({
  onClose,
  sources,
  ships,
  timeline,
  geography,
  appVersion,
}: {
  onClose: () => void;
  sources: SourcesFile;
  ships: ShipsFile;
  timeline: TimelineFile;
  geography: GeographyFile;
  appVersion: string;
}): JSX.Element {
  const article = ships.metadata.sourceArticle;
  const depictedShips = ships.ships.filter((ship) => ship.depiction);
  return (
    <Screen title="Credits and sources" onClose={onClose}>
      <section>
        <h2>Author</h2>
        <p>
          Written by <strong>Alex Kent</strong>. The historical research, reconstruction model and original chart
          artwork were created for this application; every external source and historical ship depiction it draws on
          is listed below.
        </p>
      </section>
      <section>
        <h2>Disclaimer</h2>
        <p className="callout">
          This application is an <strong>evidence-based visual reconstruction</strong> of the Battle of Trafalgar. It
          is not a recording of every vessel's position. Fleet composition, command, engagement pairings and the
          documented events are drawn from the sources listed below; the precise track of any individual ship is an
          informed reconstruction, labelled as such throughout.
        </p>
      </section>

      <section>
        <h2>Versions</h2>
        <ul>
          <li>Application version: {appVersion}</li>
          <li>Historical data version: {timeline.metadata.dataVersion}</li>
          <li>Geographic data retrieved: {geography.metadata.retrievedAt}</li>
        </ul>
        <p>
          The full method — including the reconstruction model, its constants and its limits — is documented in{' '}
          <code>HISTORICAL_METHODOLOGY.md</code> in the project repository, and the complete source list in{' '}
          <code>SOURCES.md</code>.
        </p>
      </section>

      <section>
        <h2>Source hierarchy</h2>
        <ol>
          {sources.hierarchy.map((h) => (
            <li key={h.tier}>
              <strong>Tier {h.tier} — {h.label}.</strong> {h.policy}
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2>Wikimedia attribution</h2>
        <p>
          Order of battle, gun counts, complements, casualty figures and post-battle outcomes were imported from the
          English Wikipedia article “{article.title}” (page {article.pageId}, revision {article.revisionId}, retrieved{' '}
          {article.retrievedAt} from {article.project}) via the MediaWiki Action API. That text is available under{' '}
          {article.license}; see{' '}
          <a href={article.licenseUrl} target="_blank" rel="noreferrer noopener">
            {article.licenseUrl}
          </a>
          . The permanent link to the exact revision used is{' '}
          <a href={article.permanentUrl} target="_blank" rel="noreferrer noopener">
            {article.permanentUrl}
          </a>
          .
        </p>
        <p>
          Structured identifiers, launch dates and vessel classes were taken from Wikidata, released under CC0 1.0.
          Each vessel's own record links to its Wikidata item.
        </p>
        <p>
          The application bundles {depictedShips.length} reviewed ship drawings and paintings from Wikimedia Commons.
          Each is stored locally for offline use. The file-level rights record was retrieved through the MediaWiki
          Action API; only files marked public domain or CC0 are accepted by validation.
        </p>
        <ul className="sources">
          {depictedShips.map((ship) => {
            const depiction = ship.depiction!;
            return (
              <li key={ship.id}>
                <strong>
                  {ship.displayName}: {depiction.title}
                </strong>{' '}
                — {depiction.creator}, {depiction.created}. {depiction.historicalNote} {depiction.licenseName};{' '}
                <a href={depiction.sourcePageUrl} target="_blank" rel="noreferrer noopener">
                  Commons file page
                </a>
                , retrieved {depiction.retrievedAt}.
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2>Geographic data</h2>
        <p>
          {geography.metadata.attribution} — coastline and place data from {geography.metadata.source}, retrieved{' '}
          {geography.metadata.retrievedAt} via {geography.metadata.api}. Licensed under the{' '}
          {geography.metadata.license};{' '}
          <a href={geography.metadata.licenseUrl} target="_blank" rel="noreferrer noopener">
            {geography.metadata.licenseUrl}
          </a>
          . Full copyright notice:{' '}
          <a href={geography.metadata.sourceUrl} target="_blank" rel="noreferrer noopener">
            {geography.metadata.sourceUrl}
          </a>
          .
        </p>
        <p>
          Coordinates are {geography.metadata.crs}. Geometry was simplified for size using{' '}
          {geography.metadata.simplification}. Projection: {timeline.battle.geography.projection.name}.{' '}
          {timeline.battle.geography.projection.reference}
        </p>
      </section>

      <section>
        <h2>Historical sources</h2>
        <ol className="sources">
          {sources.sources.map((s) => (
            <li key={s.id}>
              <span className="source__tier">Tier {s.tier}</span> <strong>{s.title}</strong>
              {s.publisher ? ` — ${s.publisher}` : ''}
              {s.isbn ? ` (ISBN ${s.isbn})` : ''}
              {s.retrievedAt ? `, retrieved ${s.retrievedAt}` : ''}
              {s.license ? `. ${s.license}` : ''}
              {s.url ? (
                <>
                  {' '}
                  <a href={s.url} target="_blank" rel="noreferrer noopener">
                    {s.url}
                  </a>
                </>
              ) : null}
              <ul className="sources__usedfor">
                {s.usedFor.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2>Fonts, artwork and sound</h2>
        <ul>
          <li>
            <strong>Typefaces.</strong> No webfont is downloaded or bundled. The interface uses the system serif and
            system sans-serif stacks already present on the device, so there is no font licence to satisfy and nothing
            to fetch at runtime.
          </li>
          <li>
            <strong>Artwork.</strong> Chart decoration, vessel silhouettes, ensigns, icons and the launch image are
            original vector work released under the project's MIT licence. The historical ship depictions are
            separately credited above and retain their recorded public-domain or CC0 status.
          </li>
          <li>
            <strong>Sound.</strong> The optional ambience and gunfire are synthesised at runtime by the Web Audio API
            from original code in <code>src/audio/</code>. No recorded sample from any source, commercial or
            otherwise, is bundled or used.
          </li>
        </ul>
      </section>

      <section>
        <h2>Privacy</h2>
        <p>
          No analytics, telemetry, advertising or remote error reporting of any kind. Your position never leaves the
          device.
        </p>
      </section>
    </Screen>
  );
}

/* ------------------------------------------------------------------ */

export function OfflineScreen({
  onClose,
  swStatus,
  lastVerification,
  onVerified,
}: {
  onClose: () => void;
  swStatus: ServiceWorkerStatus;
  lastVerification: string | null;
  onVerified: (isoDate: string) => void;
}): JSX.Element {
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [storage, setStorage] = useState<StorageEstimate | null>(null);

  useEffect(() => {
    void storageStatus().then(setStorage);
  }, []);

  const run = useCallback(async () => {
    setBusy(true);
    setResult(null);
    const r = await verifyOfflinePackage((done, total) => setProgress({ done, total }));
    setResult(r);
    setBusy(false);
    setProgress(null);
    if (r.ok) onVerified(r.finishedAt);
    setStorage(await storageStatus());
  }, [onVerified]);

  const askPersist = useCallback(async () => {
    await requestPersistence();
    setStorage(await storageStatus());
  }, []);

  const repair = useCallback(async () => {
    await purgeOfflinePackage();
    location.reload();
  }, []);

  return (
    <Screen title="Offline readiness" onClose={onClose}>
      <section>
        <h2>Installed version</h2>
        <dl className="kv">
          <div>
            <dt>Application</dt>
            <dd>{swStatus.version ?? result?.manifest?.version ?? 'not yet installed'}</dd>
          </div>
          <div>
            <dt>Historical data</dt>
            <dd>{swStatus.dataVersion ?? result?.manifest?.dataVersion ?? '—'}</dd>
          </div>
          <div>
            <dt>Built</dt>
            <dd>{swStatus.builtAt ?? result?.manifest?.builtAt ?? '—'}</dd>
          </div>
          <div>
            <dt>Offline installer</dt>
            <dd>
              {!swStatus.supported
                ? 'Not supported by this browser — the app will need a connection each time.'
                : swStatus.registered
                  ? 'Installed'
                  : 'Not installed (this is normal in development)'}
            </dd>
          </div>
          <div>
            <dt>Last successful verification</dt>
            <dd>{lastVerification ? new Date(lastVerification).toLocaleString() : 'never'}</dd>
          </div>
        </dl>
        {swStatus.error ? <p className="callout callout--warn">{swStatus.error}</p> : null}
        {swStatus.updateState === 'ready' ? (
          <p className="callout">
            A new version has finished downloading and passed its integrity checks.{' '}
            <button type="button" className="btn btn--small" onClick={applyUpdate}>
              Switch to it now
            </button>
          </p>
        ) : null}
        {swStatus.updateState === 'installing' ? (
          <p className="callout">
            A new version is downloading. Your working offline copy stays in place until the new one is complete and
            verified.
          </p>
        ) : null}
      </section>

      <section>
        <h2>Integrity check</h2>
        <p>
          Every mandatory file is re-read from the offline cache and its SHA-256 digest compared with the digest
          recorded when the app was built.
        </p>
        <button type="button" className="btn btn--primary" onClick={() => void run()} disabled={busy}>
          {busy ? 'Checking…' : 'Run the offline readiness check'}
        </button>
        {progress ? (
          <p aria-live="polite">
            Checking {progress.done} of {progress.total}…
          </p>
        ) : null}
        {result ? (
          <div className={`callout ${result.ok ? 'callout--ok' : 'callout--warn'}`} aria-live="polite">
            {result.error ? (
              <p>{result.error}</p>
            ) : (
              <>
                <p>
                  <strong>
                    {result.verified} of {result.checked} files cached and verified
                  </strong>{' '}
                  ({formatBytes(result.totalBytes)}).
                </p>
                {result.missing.length > 0 ? (
                  <p>
                    Missing: {result.missing.length} file(s) — {result.missing.slice(0, 4).join(', ')}
                    {result.missing.length > 4 ? '…' : ''}
                  </p>
                ) : null}
                {result.mismatched.length > 0 ? (
                  <p>
                    Corrupt: {result.mismatched.length} file(s) failed their digest —{' '}
                    {result.mismatched.slice(0, 4).join(', ')}
                    {result.mismatched.length > 4 ? '…' : ''}
                  </p>
                ) : null}
                {result.ok ? (
                  <p>The offline package is complete. You can safely go out of signal.</p>
                ) : (
                  <p>
                    The offline package is incomplete or damaged. Use <strong>Repair</strong> below while you still
                    have a connection.
                  </p>
                )}
              </>
            )}
          </div>
        ) : null}
      </section>

      <section>
        <h2>Storage</h2>
        <dl className="kv">
          <div>
            <dt>Used by this app</dt>
            <dd>{formatBytes(storage?.usageBytes ?? null)}</dd>
          </div>
          <div>
            <dt>Quota</dt>
            <dd>{formatBytes(storage?.quotaBytes ?? null)}</dd>
          </div>
          <div>
            <dt>Persistent storage</dt>
            <dd>
              {storage?.persistenceSupported
                ? storage.persisted
                  ? 'Granted — the browser will not evict the offline package'
                  : 'Not granted'
                : 'Not supported by this browser'}
            </dd>
          </div>
        </dl>
        {storage?.persistenceSupported && !storage.persisted ? (
          <button type="button" className="btn" onClick={() => void askPersist()}>
            Ask the browser to keep the offline package
          </button>
        ) : null}
      </section>

      <section>
        <h2>Test offline mode</h2>
        <ol>
          <li>Run the readiness check above and wait for “verified”.</li>
          <li>
            Turn on <strong>Airplane Mode</strong>.
          </li>
          <li>Close the app completely — swipe it away in the app switcher.</li>
          <li>Open it again from the Home Screen. It should start normally and show the OFFLINE indicator.</li>
        </ol>
      </section>

      <section>
        <h2>Repair</h2>
        <p>
          If the check reports missing or corrupt files, this deletes the offline package and reloads so it can be
          downloaded again. It needs a connection.
        </p>
        <button type="button" className="btn btn--danger" onClick={() => void repair()}>
          Delete the offline package and re-download
        </button>
      </section>
    </Screen>
  );
}

/* ------------------------------------------------------------------ */

export function SettingsScreen({
  onClose,
  settings,
  onChange,
  wakeLockSupported,
  wakeLockHeld,
  onOpenDiagnostics,
}: {
  onClose: () => void;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  wakeLockSupported: boolean;
  wakeLockHeld: boolean;
  onOpenDiagnostics: () => void;
}): JSX.Element {
  const toggle = (key: keyof Settings, label: string, help?: string): JSX.Element => (
    <label className="setting">
      <input
        type="checkbox"
        checked={Boolean(settings[key])}
        onChange={(e) => onChange({ [key]: e.target.checked } as Partial<Settings>)}
      />
      <span>
        {label}
        {help ? <small>{help}</small> : null}
      </span>
    </label>
  );

  return (
    <Screen title="Settings" onClose={onClose}>
      <section>
        <h2>Chart</h2>
        {toggle('showGrid', 'Latitude and longitude grid')}
        {toggle('showUncertainty', 'Uncertainty overlays', 'Show how loosely each position is actually known.')}
        {toggle('showAllLabels', 'Label every vessel', 'Off by default: only selected and important ships are named.')}
        {toggle('showProjectedTrack', 'Show the selected ship’s projected future track')}
        {toggle('showUserTrack', 'Show my recent movement track')}
      </section>
      <section>
        <h2>On-screen furniture</h2>
        <p className="setting__note">
          Everything the chart draws over itself can be turned off. On a phone, screen given to furniture is screen
          taken from the battle.
        </p>
        {toggle('showCompass', 'Compass rose')}
        {toggle('showScaleBar', 'Scale bar')}
        {toggle('showPlaceLabels', 'Place names on the coast')}
        {toggle('showLegend', 'Legend panel')}
        {toggle('showFleetStrength', 'Fleet strength panel')}
        {toggle(
          'showDispatchFlash',
          'Flash new dispatches over the chart',
          'When the side panel is closed, a short line in the corner says what has just happened to the ships you are watching.',
        )}
      </section>
      <section>
        <h2>Effects and performance</h2>
        <label className="setting">
          <span>Effects density</span>
          <select
            value={settings.effectsDensity}
            onChange={(e) => onChange({ effectsDensity: e.target.value as Settings['effectsDensity'] })}
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
        <label className="setting">
          <span>Detail distance</span>
          <select
            value={settings.detailPreference}
            onChange={(e) => onChange({ detailPreference: e.target.value as Settings['detailPreference'] })}
          >
            <option value="lean">Close in only</option>
            <option value="standard">Standard</option>
            <option value="rich">Keep detail wide</option>
          </select>
        </label>
        <p className="setting__note">
          Yards, canvas, the heel of a hull in the swell, the ripple of flame down a gun deck and the splinters a
          strike throws are drawn only when the chart is close enough in for them to be seen — they cost the same
          whether or not they cover a pixel, and seventy-three hulls of invisible detail is what drops frames in the
          middle of the melee. Each one fades in over a range of zoom rather than appearing at a threshold, so there
          is no moment at which detail switches on. This moves those ranges.
        </p>
        {toggle('lowPower', 'Low-power mode', 'Fewer particles and simpler drawing, for a long day on deck.')}
        {toggle('reducedMotion', 'Reduced motion', 'No smoke, wakes or easing. Follows your system setting by default.')}
        <p className="setting__note">
          Screen wake lock: {wakeLockSupported ? (wakeLockHeld ? 'held while playing' : 'supported') : 'not supported by this browser — the screen will dim as usual'}.
        </p>
      </section>
      <section>
        <h2>Accessibility</h2>
        {toggle('highContrast', 'High-contrast mode')}
        {toggle('colourBlindMode', 'Colour-blind-friendly palette')}
        <p className="setting__note">
          Status is always carried by a symbol and an outline pattern as well as by colour, in every mode.
        </p>
      </section>
      <section>
        <h2>Controls</h2>
        <label className="setting">
          <span>Auto-hide delay</span>
          <select
            value={settings.autoHideDelayMs}
            onChange={(e) => onChange({ autoHideDelayMs: Number(e.target.value) })}
          >
            <option value={2000}>2 seconds</option>
            <option value={4000}>4 seconds (default)</option>
            <option value={8000}>8 seconds</option>
            <option value={20000}>20 seconds</option>
          </select>
        </label>
        {toggle('controlsPinned', 'Pin the controls open')}
        {toggle(
          'loopAtEnd',
          'Loop at the end of the battle',
          'On by default: playback runs round from nightfall to first light again instead of stopping.',
        )}
      </section>
      <section>
        <h2>Sound</h2>
        {toggle(
          'soundEnabled',
          'Play sounds',
          'Synthesised sea, wind and gunfire — nothing is downloaded. There is a mute button on the control bar as well.',
        )}
      </section>
      <section>
        <h2>Diagnostics</h2>
        <p className="setting__note">
          A phone has no developer console. The diagnostics screen is this app’s stand-in for one: it holds the local
          log of everything the app has recorded this session — renderer faults, permission refusals, cache
          problems — and it can be copied to the clipboard. Nothing in it is sent anywhere.
        </p>
        <button type="button" className="btn" onClick={onOpenDiagnostics}>
          Open the diagnostic log
        </button>
      </section>
      <section>
        <h2>Developer and demonstration</h2>
        <p className="callout callout--warn">
          These are for testing only. A simulated position is drawn hollow and always labelled SIMULATED, so it can
          never be mistaken for a real fix.
        </p>
        {toggle('simulatedGps', 'Use the built-in simulated cruise route instead of real GPS')}
        {toggle('diagnostics', 'Show the performance diagnostic overlay')}
      </section>
      <section>
        <h2>Reset</h2>
        <button
          type="button"
          className="btn btn--danger"
          onClick={() => {
            resetLocalSettings();
            onClose();
          }}
        >
          Reset all local settings
        </button>
      </section>
    </Screen>
  );
}

/* ------------------------------------------------------------------ */

export function DiagnosticsScreen({
  onClose,
  stats,
  backend,
}: {
  onClose: () => void;
  stats: RendererStats | null;
  backend: 'webgl' | 'canvas' | null;
}): JSX.Element {
  const [copied, setCopied] = useState(false);
  // The log grows while this screen is open, so it subscribes rather than
  // showing whatever happened to be recorded at the moment it was mounted.
  const [tick, setTick] = useState(0);
  useEffect(() => onDiagnostic(() => setTick((n) => n + 1)), []);
  const entries = diagnosticEntries();
  void tick;
  return (
    <Screen title="Diagnostics" onClose={onClose}>
      <section>
        <h2>Renderer</h2>
        <dl className="kv">
          <div>
            <dt>Backend</dt>
            <dd>{backend ?? 'not started'}{backend === 'canvas' ? ' (WebGL unavailable; particle effects disabled)' : ''}</dd>
          </div>
          <div>
            <dt>Frame rate</dt>
            <dd>{stats ? `${stats.fps} fps` : '—'}</dd>
          </div>
          <div>
            <dt>Draw calls</dt>
            <dd>{stats?.drawCalls ?? '—'}</dd>
          </div>
          <div>
            <dt>Particles</dt>
            <dd>{stats?.particles ?? '—'}</dd>
          </div>
          <div>
            <dt>Vessels drawn</dt>
            <dd>{stats?.visibleVessels ?? '—'}</dd>
          </div>
        </dl>
      </section>
      <section>
        <h2>Local log</h2>
        <p>Nothing here is transmitted. Copying puts it on your clipboard so you can paste it yourself.</p>
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={() => {
              void navigator.clipboard
                .writeText(collectDiagnostics())
                .then(() => setCopied(true))
                .catch(() => window.prompt('Copy the report', collectDiagnostics()));
            }}
          >
            {copied ? 'Copied' : 'Copy diagnostic report'}
          </button>
          <button type="button" className="btn" onClick={() => clearDiagnostics()}>
            Clear log
          </button>
        </div>
        <pre className="log">
          {entries.length === 0
            ? '(empty)'
            : entries
                .map(
                  (e) =>
                    `${e.at.slice(11, 19)} [${e.level}] ${e.message}${e.detail ? `\n    ${e.detail.split('\n').slice(0, 8).join('\n    ')}` : ''}`,
                )
                .join('\n')}
        </pre>
      </section>
    </Screen>
  );
}

/* ------------------------------------------------------------------ */

export function EventListScreen({
  onClose,
  events,
  onJump,
}: {
  onClose: () => void;
  events: {
    id: string;
    time: string;
    title: string;
    markerLabel?: string;
    precision: string;
    confidence: string;
    timeMs: number;
    ships: string[];
    primaryShip?: string;
  }[];
  /** The whole event, not just its time: the chart is framed on it as well. */
  onJump: (event: { timeMs: number; ships: string[]; primaryShip?: string }) => void;
}): JSX.Element {
  return (
    <Screen title="Major events" onClose={onClose}>
      <ol className="eventlist">
        {events.map((e) => (
          <li key={e.id}>
            <button
              type="button"
              className="eventlist__item"
              onClick={() => {
                onJump(e);
                onClose();
              }}
            >
              <span className="eventlist__time">
                {e.time}
                {e.precision !== 'exact' ? ' approx.' : ''}
              </span>
              <span className="eventlist__title">{e.markerLabel ?? e.title}</span>
              <span className={`badge badge--${e.confidence}`}>{e.confidence}</span>
            </button>
          </li>
        ))}
      </ol>
    </Screen>
  );
}
