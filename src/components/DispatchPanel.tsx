import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, Nation, SourceRecord } from '@/types/data';

const NATION_TAG: Record<Nation, string> = { British: 'GB', French: 'FR', Spanish: 'ES' };

const CATEGORY_ICON: Record<string, string> = {
  sighting: '👁',
  order: '🎏',
  manoeuvre: '↻',
  'line-break': '⚔',
  combat: '💥',
  damage: '✕',
  surrender: '▽',
  capture: '⚑',
  casualty: '✝',
  fire: '▲',
  aftermath: '⛈',
};

const CONFIDENCE_LABEL: Record<string, string> = {
  documented: 'Documented',
  'high-confidence-reconstruction': 'High-confidence reconstruction',
  approximate: 'Approximate',
  disputed: 'Disputed',
};

interface Props {
  dispatches: Dispatch[];
  visibleUpToMs: number;
  selectedShipId: string | null;
  filterShipId: string | null;
  categoryFilter: string | null;
  sources: SourceRecord[];
  shipName: (id: string) => string;
  onSelectShip: (id: string) => void;
  /** Go to this dispatch: the timeline, the framing and the ship it names. */
  onSeek: (dispatch: { timeMs: number; ships: string[]; primaryShipId: string | null }) => void;
  onFilterShip: (id: string | null) => void;
  onFilterCategory: (category: string | null) => void;
  onInteraction: () => void;
}

/**
 * Battle Dispatches.
 *
 * A chronological feed generated entirely from the structured historical events
 * in `data/curated/events.json`. There is no language model involved at runtime
 * and no network call; every entry, its timestamp, its sources and its
 * confidence rating come from the dataset. Entries later than the currently
 * selected historical time are simply not rendered, so rewinding removes them
 * and replaying restores them with no possibility of duplication.
 */
export function DispatchFeed(props: Props): JSX.Element {
  const {
    dispatches, visibleUpToMs, selectedShipId, filterShipId, categoryFilter, sources,
    shipName, onSelectShip, onSeek, onFilterShip, onFilterCategory, onInteraction,
  } = props;

  const listRef = useRef<HTMLOListElement | null>(null);
  const [atLatest, setAtLatest] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const visible = useMemo(() => {
    let out = dispatches.filter((d) => d.timeMs <= visibleUpToMs);
    if (filterShipId) out = out.filter((d) => d.shipIds.includes(filterShipId));
    if (categoryFilter) out = out.filter((d) => d.category === categoryFilter);
    /*
     * Newest first. At speed the feed fills faster than it can be read, and a
     * reader who wants to know what just happened should not have to chase the
     * foot of a growing list to find it. Ties keep the underlying order, which
     * is the deterministic event order.
     */
    return [...out].reverse();
  }, [dispatches, visibleUpToMs, filterShipId, categoryFilter]);

  const categories = useMemo(() => [...new Set(dispatches.map((d) => d.category))].sort(), [dispatches]);

  const onScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    setAtLatest(el.scrollTop < 80);
  }, []);

  // Auto-scroll only when the reader is already at the newest item; otherwise
  // their reading position is preserved. The newest item is now at the top, so
  // "already there" means scrolled to the top.
  useEffect(() => {
    const el = listRef.current;
    if (!el || !atLatest) return;
    el.scrollTop = 0;
  }, [visible.length, atLatest]);

  const jumpToLatest = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = 0;
    setAtLatest(true);
  }, []);

  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  return (
    <div className="feed" onPointerDown={onInteraction}>
      <div className="feed__filters">
        <label className="feed__filter">
          <span className="visually-hidden">Filter dispatches by category</span>
          <select
            value={categoryFilter ?? ''}
            onChange={(e) => onFilterCategory(e.target.value || null)}
            aria-label="Filter dispatches by category"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={`btn btn--small${filterShipId ? ' btn--active' : ''}`}
          onClick={() => onFilterShip(filterShipId ? null : selectedShipId)}
          disabled={!selectedShipId && !filterShipId}
        >
          {filterShipId ? `Only ${shipName(filterShipId)} ✕` : 'Only selected ship'}
        </button>
      </div>

      <ol className="feed__list" ref={listRef} onScroll={onScroll} aria-label="Battle dispatches, newest last">
        {visible.length === 0 ? (
          <li className="feed__empty">No dispatches yet at this point in the timeline.</li>
        ) : null}
        {visible.map((d) => {
          const isOpen = expanded.has(d.id);
          return (
            <li key={d.id} className={`dispatch dispatch--${d.category}`}>
              <div className="dispatch__head">
                <span className="dispatch__avatar" aria-hidden="true">
                  {CATEGORY_ICON[d.category] ?? '•'}
                </span>
                <button
                  type="button"
                  className="dispatch__time"
                  onClick={() => onSeek({ timeMs: d.timeMs, ships: d.shipIds, primaryShipId: d.primaryShipId })}
                  aria-label={`Jump the timeline to ${d.time}`}
                >
                  {d.time}
                  {d.precision !== 'exact' ? <span className="dispatch__approx"> approx.</span> : null}
                </button>
                {d.primaryShipId ? (
                  <button
                    type="button"
                    className={`dispatch__ship nation-${d.primaryShipNation ?? 'unknown'}`}
                    onClick={() => onSelectShip(d.primaryShipId as string)}
                  >
                    <span className="dispatch__flag" aria-hidden="true">
                      {d.primaryShipNation ? NATION_TAG[d.primaryShipNation] : '—'}
                    </span>
                    {shipName(d.primaryShipId)}
                  </button>
                ) : null}
              </div>
              <p className="dispatch__text">{d.text}</p>
              {d.quotation ? (
                <blockquote className="dispatch__quote">
                  “{d.quotation.text}”
                  <cite>{d.quotation.attributedTo}</cite>
                </blockquote>
              ) : null}
              <div className="dispatch__foot">
                <button
                  type="button"
                  className="linkish linkish--small"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setExpanded((prev) => {
                      const next = new Set(prev);
                      if (next.has(d.id)) next.delete(d.id);
                      else next.add(d.id);
                      return next;
                    })
                  }
                >
                  {isOpen ? 'Hide sources' : 'Sources & confidence'}
                </button>
                <span className={`badge badge--${d.confidence}`}>{CONFIDENCE_LABEL[d.confidence] ?? d.confidence}</span>
              </div>
              {isOpen ? (
                <div className="dispatch__details">
                  {d.detail ? <p>{d.detail}</p> : null}
                  {d.alternatives && d.alternatives.length > 0 ? (
                    <div className="dispatch__dispute">
                      <h4>Where the records disagree</h4>
                      <ul>
                        {d.alternatives.map((alt, i) => (
                          <li key={`${d.id}-alt-${i}`}>
                            {alt.time ? <strong>{alt.time}</strong> : null} {alt.claim}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <ul>
                    {d.sources.map((id) => {
                      const s = sourceById.get(id);
                      if (!s) return <li key={id}>{id}</li>;
                      return (
                        <li key={id}>
                          <span className="source__tier">Tier {s.tier}</span> {s.title}
                          {s.url ? (
                            <>
                              {' '}
                              <a href={s.url} target="_blank" rel="noreferrer noopener">
                                link
                              </a>
                            </>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      {!atLatest ? (
        <button type="button" className="feed__jump btn btn--small" onClick={jumpToLatest}>
          ↑ Latest dispatch
        </button>
      ) : null}
    </div>
  );
}
