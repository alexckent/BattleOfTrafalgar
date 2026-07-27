import { useEffect, useRef } from 'react';
import { VIEW_MODE_HELP, VIEW_MODE_LABELS, type ViewMode } from '@/app/store';
import { ORIENTATION_MODE_LABELS, type OrientationMode } from '@/sensors/types';

/**
 * The menu behind the ☰ button.
 *
 * Everything that is a *choice* or a *destination* lives here, so that the
 * chart itself carries only the controls you reach for repeatedly: the
 * transport, the scrubber, the zoom and the view mode. On a phone held one-
 * handed at a rail, a short bar of large targets beats a long one of small
 * ones.
 */
export interface MainMenuProps {
  open: boolean;
  onClose: () => void;
  viewMode: ViewMode;
  onViewMode: (mode: ViewMode) => void;
  orientationMode: OrientationMode;
  onOrientationMode: (mode: OrientationMode) => void;
  headingSourceLabel: string;
  gpsAvailable: boolean;
  /** On-screen furniture that can be shown or hidden from here. */
  showLegend: boolean;
  showFleetStrength: boolean;
  onToggleLegend: () => void;
  onToggleFleetStrength: () => void;
  pinned: boolean;
  onTogglePin: () => void;
  onFitBattle: () => void;
  onFindMe: () => void;
  onOpenEvents: () => void;
  onOpenScreen: (screen: 'help' | 'settings' | 'credits' | 'offline' | 'diagnostics') => void;
}

export function MainMenu(props: MainMenuProps): JSX.Element | null {
  const {
    open, onClose, viewMode, onViewMode, orientationMode, onOrientationMode, headingSourceLabel,
    gpsAvailable, showLegend, showFleetStrength, onToggleLegend, onToggleFleetStrength,
    pinned, onTogglePin, onFitBattle, onFindMe, onOpenEvents, onOpenScreen,
  } = props;
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    // Move focus into the menu so it can be operated and dismissed by keyboard.
    panelRef.current?.querySelector<HTMLElement>('button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const act = (fn: () => void) => () => {
    fn();
    onClose();
  };

  return (
    <>
      <div className="mainmenu__scrim" onClick={onClose} aria-hidden="true" />
      <div className="mainmenu" role="dialog" aria-label="Menu" ref={panelRef}>
        <div className="mainmenu__head">
          <h2>Menu</h2>
          <button type="button" className="btn btn--icon" onClick={onClose} aria-label="Close the menu">
            ✕
          </button>
        </div>

        <fieldset className="mainmenu__group">
          <legend>How the chart follows the battle</legend>
          {(Object.keys(VIEW_MODE_LABELS) as ViewMode[]).map((mode) => (
            <label className="mainmenu__radio" key={mode}>
              <input
                type="radio"
                name="view-mode"
                checked={viewMode === mode}
                onChange={() => onViewMode(mode)}
              />
              <span>
                {VIEW_MODE_LABELS[mode]}
                <small>{VIEW_MODE_HELP[mode]}</small>
              </span>
            </label>
          ))}
          <p className="mainmenu__note">
            Panning, pinching or zooming always takes precedence; the chart stops moving itself for a few seconds and
            then carries on.
          </p>
        </fieldset>

        <fieldset className="mainmenu__group">
          <legend>Which way is up</legend>
          {(Object.keys(ORIENTATION_MODE_LABELS) as OrientationMode[]).map((mode) => (
            <label className="mainmenu__radio" key={mode}>
              <input
                type="radio"
                name="orientation-mode"
                checked={orientationMode === mode}
                onChange={() => onOrientationMode(mode)}
              />
              <span>{ORIENTATION_MODE_LABELS[mode]}</span>
            </label>
          ))}
          <p className="mainmenu__note">Currently steering by: {headingSourceLabel}.</p>
        </fieldset>

        <div className="mainmenu__group mainmenu__group--actions">
          <button
            type="button"
            className={`btn${showLegend ? ' btn--active' : ''}`}
            onClick={act(onToggleLegend)}
            aria-pressed={showLegend}
          >
            Legend
          </button>
          <button
            type="button"
            className={`btn${showFleetStrength ? ' btn--active' : ''}`}
            onClick={act(onToggleFleetStrength)}
            aria-pressed={showFleetStrength}
          >
            Fleet strength
          </button>
          <button type="button" className="btn" onClick={act(onFitBattle)}>
            Fit battle
          </button>
          <button type="button" className="btn" onClick={act(onFindMe)} disabled={!gpsAvailable}>
            Find me
          </button>
          <button type="button" className="btn" onClick={act(onOpenEvents)} aria-label="List of major events">
            Events
          </button>
          <button
            type="button"
            className={`btn${pinned ? ' btn--active' : ''}`}
            onClick={act(onTogglePin)}
            aria-pressed={pinned}
          >
            {pinned ? 'Unpin controls' : 'Pin controls open'}
          </button>
        </div>

        <div className="mainmenu__group mainmenu__group--actions">
          <button type="button" className="btn" onClick={act(() => onOpenScreen('help'))} aria-label="Help">
            Help
          </button>
          <button type="button" className="btn" onClick={act(() => onOpenScreen('settings'))} aria-label="Settings">
            Settings
          </button>
          <button
            type="button"
            className="btn"
            onClick={act(() => onOpenScreen('credits'))}
            aria-label="Credits and sources"
          >
            Credits
          </button>
          <button
            type="button"
            className="btn"
            onClick={act(() => onOpenScreen('offline'))}
            aria-label="Offline readiness"
          >
            Offline
          </button>
          <button type="button" className="btn" onClick={act(() => onOpenScreen('diagnostics'))}>
            Diagnostics
          </button>
        </div>
      </div>
    </>
  );
}
