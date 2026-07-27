import { useState } from 'react';

interface Props {
  onGo: (options: { requestLocation: boolean }) => void;
  onExploreWithoutGps: () => void;
  onRequestCompass: () => void;
  compassNeedsPermission: boolean;
  compassChoice: 'not-asked' | 'granted' | 'denied';
  locationChoice: 'not-asked' | 'granted' | 'denied' | 'explore-without-gps';
  onOpenHelp: () => void;
  onOpenOffline: () => void;
  appVersion: string;
  dataVersion: string;
}

/**
 * Opening screen.
 *
 * Permissions are only ever requested from a deliberate press here — never on
 * load — because iOS requires a user gesture for motion access and because
 * asking unprompted is bad manners.
 */
export function Welcome(props: Props): JSX.Element {
  const {
    onGo, onExploreWithoutGps, onRequestCompass, compassNeedsPermission, compassChoice,
    locationChoice, onOpenHelp, onOpenOffline, appVersion, dataVersion,
  } = props;
  const [showPrivacy, setShowPrivacy] = useState(false);

  return (
    <div className="welcome">
      <div className="welcome__plate">
        <p className="welcome__eyebrow">21 October 1805 · off Cape Trafalgar</p>
        <h1 className="welcome__title">
          Trafalgar 1805
          <span className="welcome__subtitle">Live Battle Map</span>
        </h1>

        <p className="welcome__lead">
          An animated, geographically accurate reconstruction of the battle. With your permission the chart can also
          show your own live position on the same map and turn with your vessel's course, so you can see where you are
          in relation to the fleets. Everything runs on your phone and works with no signal at all.
        </p>

        <div className="welcome__actions">
          <button type="button" className="btn btn--go" onClick={() => onGo({ requestLocation: true })} autoFocus>
            GO
          </button>
          <button type="button" className="btn btn--ghost" onClick={onExploreWithoutGps}>
            Explore without GPS
          </button>
        </div>

        {compassNeedsPermission && compassChoice !== 'granted' ? (
          <button type="button" className="btn btn--small" onClick={onRequestCompass}>
            Enable compass (Motion &amp; Orientation)
          </button>
        ) : null}

        {locationChoice === 'denied' ? (
          <p className="welcome__note welcome__note--warn">
            Location was previously refused. Everything below still works in historical mode. To turn it back on:
            iPhone <strong>Settings › Privacy &amp; Security › Location Services</strong>, then find Safari (or this
            app on your Home Screen) and choose <strong>While Using the App</strong>.
          </p>
        ) : null}

        <div className="welcome__meta">
          <button type="button" className="linkish" onClick={onOpenHelp}>
            Help &amp; how to install
          </button>
          <button type="button" className="linkish" onClick={onOpenOffline}>
            Offline readiness check
          </button>
          <button type="button" className="linkish" onClick={() => setShowPrivacy((v) => !v)} aria-expanded={showPrivacy}>
            Privacy
          </button>
        </div>

        {showPrivacy ? (
          <div className="welcome__privacy" role="region" aria-label="Privacy statement">
            <h2>Where your position goes</h2>
            <p>
              Nowhere. Your coordinates, heading, speed and movement track are processed entirely on this device and
              are never sent to any server. This application contains no analytics, no telemetry, no advertising and
              no remote error reporting. The recent-movement track is held in memory only, is capped at 600 points,
              and is discarded when you close the app or press <em>Clear track</em>.
            </p>
          </div>
        ) : null}

        <p className="welcome__version">
          App {appVersion} · Historical data {dataVersion} · An evidence-based reconstruction, not a recording of
          every vessel's exact position.
        </p>
      </div>
    </div>
  );
}
