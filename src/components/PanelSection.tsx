import { useEffect, useId, useRef, useState } from 'react';

/**
 * A section of the side panel.
 *
 * Every panel in the column — fleet strength, the selected ship, your own
 * position, the dispatch feed — uses this, so they all behave the same way and
 * carry the same chrome. Before this, some closed with an ✕ and never came
 * back without going through the menu, while others had their own ▾ toggle: two
 * conventions for the same idea, in the same column.
 *
 * Collapsing keeps the header, so a panel is always one tap from returning.
 * `onDismiss` is separate and optional: it is for the panels that can be taken
 * out of the column altogether from the menu or Settings.
 */
export interface PanelSectionProps {
  title: string;
  /** Shown beside the title when collapsed, e.g. a one-line summary. */
  summary?: string;
  open: boolean;
  onToggle: () => void;
  /** Offered as an ✕ only when a panel can be removed from the column. */
  onDismiss?: () => void;
  /** Fills the remaining height and scrolls, rather than sizing to content. */
  fill?: boolean;
  tone?: 'default' | 'ship';
  children: React.ReactNode;
}

export function PanelSection({
  title,
  summary,
  open,
  onToggle,
  onDismiss,
  fill = false,
  tone = 'default',
  children,
}: PanelSectionProps): JSX.Element {
  const bodyId = useId();
  return (
    <section
      className={`panelsection${open ? '' : ' panelsection--closed'}${fill && open ? ' panelsection--fill' : ''}${
        tone === 'ship' ? ' panelsection--ship' : ''
      }`}
      aria-label={title}
    >
      <div className="panelsection__head">
        <button
          type="button"
          className="panelsection__toggle"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
        >
          <span className="panelsection__chevron" aria-hidden="true">
            {open ? '▾' : '▸'}
          </span>
          <span className="panelsection__title">{title}</span>
          {!open && summary ? <span className="panelsection__summary">{summary}</span> : null}
        </button>
        {onDismiss ? (
          <button
            type="button"
            className="panelsection__dismiss"
            onClick={onDismiss}
            aria-label={`Hide the ${title.toLowerCase()} panel`}
          >
            ✕
          </button>
        ) : null}
      </div>
      <div className="panelsection__body" id={bodyId} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

/**
 * The newest dispatch, over the chart, when the panel is not there to show it.
 *
 * With the side panel closed the battle is silent in the other sense: things
 * happen and nothing says what. This is deliberately small and short-lived —
 * one line in the corner, gone after a few seconds — because it is meant to be
 * read out of the corner of the eye while watching the ships, and it can be
 * turned off entirely in Settings.
 */
export function DispatchFlash({
  text,
  ship,
  onOpen,
}: {
  text: string | null;
  ship: string | null;
  onOpen: () => void;
}): JSX.Element | null {
  const [shown, setShown] = useState<{ text: string; ship: string | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!text) return undefined;
    setShown({ text, ship });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(null), 7000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [text, ship]);

  if (!shown) return null;
  return (
    <button type="button" className="dispatchflash" onClick={onOpen} aria-live="polite">
      {shown.ship ? <span className="dispatchflash__ship">{shown.ship}:</span> : null}
      <span className="dispatchflash__text">{shown.text}</span>
    </button>
  );
}
