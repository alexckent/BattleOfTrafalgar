import { useMemo, useState } from 'react';
import { statusLabel } from '@/render/palette';
import type { ShipRuntimeState } from '@/sim/state';
import type {
  Armament,
  CountingScope,
  Nation,
  Ship,
  SourceRecord,
  WeaponType,
} from '@/types/data';

const FLAG_STATE_LABEL: Record<string, string> = {
  'own-colours': 'Flying her own colours',
  struck: 'Colours struck — no replacement ensign documented',
  'captor-colours': "Flying the captor's colours",
  destroyed: 'Destroyed',
};

interface Props {
  ships: Ship[];
  selected: Ship | null;
  state: ShipRuntimeState | null;
  sources: SourceRecord[];
  search: string;
  nationFilter: Record<string, boolean>;
  statusFilter: Record<string, boolean>;
  fleetStates: ReadonlyMap<string, ShipRuntimeState>;
  following: boolean;
  onSearch: (value: string) => void;
  onToggleNation: (nation: string) => void;
  onToggleStatus: (status: string) => void;
  onSelect: (id: string) => void;
  onPrevious: () => void;
  onNext: () => void;
  onFollow: () => void;
  onFilterDispatches: () => void;
  onInteraction: () => void;
}

function statusBucket(state: ShipRuntimeState): string {
  switch (state.status) {
    case 'sunk':
    case 'exploded':
    case 'sinking':
      return 'sunk';
    case 'captured':
    case 'colours-struck':
      return 'captured';
    case 'disabled':
    case 'dismasted':
      return 'disabled';
    case 'damaged':
    case 'heavily-damaged':
      return 'damaged';
    case 'escaped':
    case 'withdrawing':
      return 'escaped';
    default:
      return 'active';
  }
}


const WEAPON_LABEL: Record<WeaponType, string> = {
  long_gun: 'long guns',
  carronade: 'carronades',
  obus: 'obuses',
  pedrero: 'pedreros',
  esmeril: 'esmeriles',
};

function scopeSummary(scope: CountingScope): string {
  const included = (
    [
      [scope.longGuns, 'long guns'],
      [scope.carronades, 'carronades'],
      [scope.obuses, 'obuses'],
      [scope.pedreros, 'pedreros'],
      [scope.esmeriles, 'esmeriles'],
    ] as const
  )
    .filter(([on]) => on)
    .map(([, label]) => label);
  return included.length ? `counts ${included.join(', ')}` : 'counting scope not stated';
}

/**
 * Armament.
 *
 * Deliberately shows the nominal rating and the mounted total as two separate
 * facts, because they were two separate things. Where sources disagree, every
 * reported total is shown rather than one being silently chosen.
 */
function ArmamentSection({ armament }: { armament: Armament }): JSX.Element {
  const [open, setOpen] = useState(false);
  const principal = armament.armamentConfigurations[0];
  const established = armament.mountedTotalEstablished !== false;

  return (
    <section className="armament">
      <h3>Armament</h3>
      <dl className="shipcard__grid">
        <div>
          <dt>Nominal rating</dt>
          <dd>
            {armament.nominalGunCount} guns
            <small className="armament__basis">{armament.nominalCountBasis}</small>
          </dd>
        </div>
        <div>
          <dt>Pieces actually mounted</dt>
          <dd>
            {established && principal ? (
              <>
                {principal.mountedArtilleryCount}
                <small className="armament__basis">
                  {principal.effectiveDate} · {principal.relationshipToBattle}
                </small>
              </>
            ) : (
              <span className="armament__unestablished">Not established for her service at Trafalgar</span>
            )}
          </dd>
        </div>
      </dl>

      {principal ? (
        <p className="armament__scope">
          <span className={`badge badge--${principal.confidence}`}>{principal.confidence}</span>{' '}
          {scopeSummary(principal.countingScope)}
          {principal.itemisationComplete === false ? ' · batteries only partly transcribed' : ''}
        </p>
      ) : null}

      <button type="button" className="linkish linkish--small" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? 'Hide the armament detail' : 'Armament detail and competing totals'}
      </button>

      {open ? (
        <div className="armament__detail">
          {armament.armamentConfigurations.map((config) => (
            <div key={`${config.effectiveDate}-${config.mountedArtilleryCount}`} className="armament__config">
              <h4>
                {config.effectiveDate} — {config.mountedArtilleryCount} pieces
              </h4>
              <p className="armament__basis">{config.relationshipToBattle}</p>
              {config.weapons.length > 0 ? (
                <ul>
                  {config.weapons.map((w, i) => (
                    <li key={`${w.type}-${w.batteryOrder ?? i}`}>
                      {w.quantity} ×{' '}
                      {w.calibrePounds !== null ? `${w.calibrePounds}-pounder ` : ''}
                      {WEAPON_LABEL[w.type]}
                      {w.note ? ` — ${w.note}` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="armament__basis">Batteries not itemised in the consulted record.</p>
              )}
            </div>
          ))}

          {(armament.alternativeReportedCounts ?? []).length > 0 ? (
            <>
              <h4>Competing reported totals</h4>
              <ul>
                {(armament.alternativeReportedCounts ?? []).map((alt) => (
                  <li key={`${alt.count}-${alt.author ?? ''}`}>
                    <strong>{alt.count}</strong>
                    {alt.author ? ` — ${alt.author}` : ''}
                    {alt.effectiveDate ? ` (${alt.effectiveDate})` : ''}{' '}
                    <span className={`badge badge--${alt.confidence}`}>{alt.confidence}</span>
                    {alt.note ? <div className="armament__basis">{alt.note}</div> : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {armament.researchNote ? <p className="armament__note">{armament.researchNote}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * Ship tab.
 *
 * Everything shown here is semantic HTML, not canvas text, so VoiceOver can
 * read the whole record and the browser can scale the type.
 */
export function ShipPanel(props: Props): JSX.Element {
  const {
    ships, selected, state, sources, search, nationFilter, statusFilter, fleetStates, following,
    onSearch, onToggleNation, onToggleStatus, onSelect, onPrevious, onNext, onFollow,
    onFilterDispatches, onInteraction,
  } = props;

  const [showSources, setShowSources] = useState(false);
  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ships.filter((s) => {
      if (!nationFilter[s.nationAtBattle]) return false;
      const st = fleetStates.get(s.id);
      if (st && !statusFilter[statusBucket(st)]) return false;
      if (!q) return true;
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.sortName.toLowerCase().includes(q) ||
        s.altNames.some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [ships, search, nationFilter, statusFilter, fleetStates]);

  return (
    <div className="shippanel" onPointerDown={onInteraction}>
      <div className="shippanel__search">
        <label className="visually-hidden" htmlFor="ship-search">
          Search vessels by name
        </label>
        <input
          id="ship-search"
          type="search"
          value={search}
          placeholder="Search vessels…"
          onChange={(e) => onSearch(e.target.value)}
        />
      </div>

      <fieldset className="shippanel__filters">
        <legend className="visually-hidden">Filter by nationality</legend>
        {(['British', 'French', 'Spanish'] as Nation[]).map((n) => (
          <label key={n} className={`chip chip--${n}`}>
            <input type="checkbox" checked={Boolean(nationFilter[n])} onChange={() => onToggleNation(n)} />
            {n}
          </label>
        ))}
      </fieldset>
      <fieldset className="shippanel__filters">
        <legend className="visually-hidden">Filter by status</legend>
        {['active', 'damaged', 'disabled', 'captured', 'sunk', 'escaped'].map((s) => (
          <label key={s} className="chip">
            <input type="checkbox" checked={Boolean(statusFilter[s])} onChange={() => onToggleStatus(s)} />
            {s}
          </label>
        ))}
      </fieldset>

      {selected && state ? (
        <article className="shipcard" aria-label={`Record for ${selected.displayName}`}>
          <header className="shipcard__head">
            <h2>{selected.displayName}</h2>
            <p className="shipcard__sub">
              {selected.vesselTypeLabel} · {selected.guns ?? '—'}-gun rating · {selected.rate}
            </p>
            {selected.disambiguation ? <p className="shipcard__warn">{selected.disambiguation}</p> : null}
          </header>

          <div className="shipcard__nav">
            <button type="button" className="btn btn--small" onClick={onPrevious}>
              ‹ Previous ship
            </button>
            <button type="button" className="btn btn--small" onClick={onNext}>
              Next ship ›
            </button>
            <button
              type="button"
              className={`btn btn--small${following ? ' btn--active' : ''}`}
              onClick={onFollow}
              aria-pressed={following}
            >
              {following ? 'Following' : 'Follow this ship'}
            </button>
            <button type="button" className="btn btn--small" onClick={onFilterDispatches}>
              Her dispatches
            </button>
          </div>

          <dl className="shipcard__grid">
            <div>
              <dt>Nation at the battle</dt>
              <dd>{selected.nationAtBattle}</dd>
            </div>
            <div>
              <dt>Controlled at this moment by</dt>
              <dd className={state.controlledBy !== state.originalNation ? 'shipcard__changed' : ''}>
                {state.controlledBy}
                {state.captorShipId ? ` (taken by ${state.captorShipId})` : ''}
              </dd>
            </div>
            <div>
              <dt>Colours currently flying</dt>
              <dd>
                {FLAG_STATE_LABEL[state.flagState] ?? state.flagState}
                {state.flagStateReconstructed ? ' — reconstructed' : ''}
              </dd>
            </div>
            <div>
              <dt>Operational status</dt>
              <dd>{statusLabel(state.status)}</dd>
            </div>
            <div>
              <dt>Damage at this time</dt>
              <dd>{state.damage === 'none' ? 'No recorded damage yet' : state.damage}</dd>
            </div>
            <div>
              <dt>Masts lost</dt>
              <dd>{state.mastsLost}</dd>
            </div>
            <div>
              <dt>Fleet and division</dt>
              <dd>
                {selected.fleet}
                {selected.division ? ` · ${selected.division}` : ''}
                {selected.divisionOrder ? ` · position ${selected.divisionOrder}` : ''}
              </dd>
            </div>
            <div>
              <dt>Decks</dt>
              <dd>{selected.decks ?? 'Not established'}</dd>
            </div>
            <div>
              <dt>Launched</dt>
              <dd>
                {selected.launchYear ?? 'Not established'}
                {selected.launchYearBasis === 'wikipedia-article-title-disambiguator' ? ' (from article title)' : ''}
              </dd>
            </div>
            <div>
              <dt>Class</dt>
              <dd>{selected.shipClass}</dd>
            </div>
            <div>
              <dt>Built at</dt>
              <dd>{selected.placeOfConstruction}</dd>
            </div>
            <div>
              <dt>Complement</dt>
              <dd>{selected.complement ?? selected.complementNote ?? 'Not established'}</dd>
            </div>
            <div>
              <dt>Killed</dt>
              <dd>{selected.casualties.killed ?? 'Not established'}</dd>
            </div>
            <div>
              <dt>Wounded</dt>
              <dd>{selected.casualties.wounded ?? 'Not established'}</dd>
            </div>
            <div>
              <dt>Total casualties</dt>
              <dd>{selected.casualties.total ?? 'Not established'}</dd>
            </div>
          </dl>

          {selected.armament ? <ArmamentSection armament={selected.armament} /> : null}

          <h3>Commanders</h3>
          <ul className="shipcard__list">
            {selected.commanders.map((c) => (
              <li key={c.text}>
                {c.text}
                {c.killedInAction ? ' — killed in action' : ''}
                {c.diedOfWounds ? ' — died of wounds' : ''}
                {c.wounded ? ' — wounded' : ''}
              </li>
            ))}
          </ul>
          {selected.flagOfficers.length > 0 ? (
            <>
              <h3>Flag officers aboard</h3>
              <ul className="shipcard__list">
                {selected.flagOfficers.map((f) => (
                  <li key={f.name}>
                    <strong>{f.rank}</strong> {f.name} — {f.role}
                    {f.outcome ? `. ${f.outcome}` : ''}
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          <h3>Fate</h3>
          <dl className="shipcard__grid">
            <div className="shipcard__wide">
              <dt>Immediately after the battle</dt>
              <dd>{selected.immediatePostBattleFate}</dd>
            </div>
            <div className="shipcard__wide">
              <dt>Final fate in the campaign</dt>
              <dd>{selected.finalFateDuringCampaign}</dd>
            </div>
            <div className="shipcard__wide">
              <dt>Present day</dt>
              <dd>
                {selected.presentDay.status}
                {selected.presentDay.custodian ? (
                  <>
                    <br />
                    <strong>Custodian:</strong> {selected.presentDay.custodian}
                  </>
                ) : null}
              </dd>
            </div>
          </dl>

          {selected.notes ? <p className="shipcard__notes">{selected.notes}</p> : null}

          <h3>Confidence</h3>
          <ul className="shipcard__list shipcard__list--compact">
            {Object.entries(selected.confidence).map(([field, level]) => (
              <li key={field}>
                <span className={`badge badge--${level}`}>{level}</span> {field}
              </li>
            ))}
          </ul>

          <button
            type="button"
            className="linkish"
            aria-expanded={showSources}
            onClick={() => setShowSources((v) => !v)}
          >
            {showSources ? 'Hide sources and attribution' : 'Sources and attribution'}
          </button>
          {showSources ? (
            <div className="shipcard__sources">
              <ul>
                {selected.sources.map((id) => {
                  const s = sourceById.get(id);
                  return (
                    <li key={id}>
                      {s ? `Tier ${s.tier}: ${s.title}` : id}
                      {s?.url ? (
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
              {selected.attribution ? (
                <p className="shipcard__attribution">
                  Wikipedia: “{selected.attribution.title}”, page {selected.attribution.pageId}, revision{' '}
                  {selected.attribution.revisionId}, retrieved {selected.attribution.retrievedAt} from{' '}
                  {selected.attribution.project}. Text available under {selected.attribution.license}.{' '}
                  <a href={selected.attribution.url} target="_blank" rel="noreferrer noopener">
                    {selected.attribution.url}
                  </a>
                </p>
              ) : null}
              {selected.wikidata ? (
                <p className="shipcard__attribution">
                  Wikidata {selected.wikidata.id} ({selected.wikidata.license}) —{' '}
                  <a href={selected.wikidata.url} target="_blank" rel="noreferrer noopener">
                    {selected.wikidata.url}
                  </a>
                </p>
              ) : null}
            </div>
          ) : null}
        </article>
      ) : (
        <p className="shippanel__hint">Tap a vessel on the chart, or choose one from the list below.</p>
      )}

      <h3 className="shippanel__listhead">
        Vessels ({filtered.length} of {ships.length})
      </h3>
      <ul className="shippanel__list">
        {filtered.map((s) => {
          const st = fleetStates.get(s.id);
          return (
            <li key={s.id}>
              <button
                type="button"
                className={`shippanel__item nation-${s.nationAtBattle}${selected?.id === s.id ? ' shippanel__item--selected' : ''}`}
                onClick={() => onSelect(s.id)}
                aria-current={selected?.id === s.id ? 'true' : undefined}
              >
                <span className="shippanel__name">{s.displayName}</span>
                <span className="shippanel__meta">
                  {s.nationAtBattle} · {s.guns ?? '—'} guns
                  {st ? ` · ${statusLabel(st.status)}` : ''}
                  {s.isShipOfTheLine ? '' : ` · ${s.vesselTypeLabel}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */

/**
 * The record for one vessel, on its own.
 *
 * Split out so that the selected ship can be a section of the side panel in
 * its own right, below the fleet tally, with the same chrome as everything
 * else in that column.
 */
export function ShipRecord({
  ship,
  state,
  sources,
  following,
  onPrevious,
  onNext,
  onFollow,
  onFilterDispatches,
}: {
  ship: Ship;
  state: ShipRuntimeState;
  sources: readonly SourceRecord[];
  following: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onFollow: () => void;
  onFilterDispatches: () => void;
}): JSX.Element {
  const [showSources, setShowSources] = useState(false);
  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);
  const selected = ship;
  return (
    <article className="shipcard" aria-label={`Record for ${selected.displayName}`}>
          <header className="shipcard__head">
            <h2>{selected.displayName}</h2>
            <p className="shipcard__sub">
              {selected.vesselTypeLabel} · {selected.guns ?? '—'}-gun rating · {selected.rate}
            </p>
            {selected.disambiguation ? <p className="shipcard__warn">{selected.disambiguation}</p> : null}
          </header>

          <div className="shipcard__nav">
            <button type="button" className="btn btn--small" onClick={onPrevious}>
              ‹ Previous ship
            </button>
            <button type="button" className="btn btn--small" onClick={onNext}>
              Next ship ›
            </button>
            <button
              type="button"
              className={`btn btn--small${following ? ' btn--active' : ''}`}
              onClick={onFollow}
              aria-pressed={following}
            >
              {following ? 'Following' : 'Follow this ship'}
            </button>
            <button type="button" className="btn btn--small" onClick={onFilterDispatches}>
              Her dispatches
            </button>
          </div>

          <dl className="shipcard__grid">
            <div>
              <dt>Nation at the battle</dt>
              <dd>{selected.nationAtBattle}</dd>
            </div>
            <div>
              <dt>Controlled at this moment by</dt>
              <dd className={state.controlledBy !== state.originalNation ? 'shipcard__changed' : ''}>
                {state.controlledBy}
                {state.captorShipId ? ` (taken by ${state.captorShipId})` : ''}
              </dd>
            </div>
            <div>
              <dt>Colours currently flying</dt>
              <dd>
                {FLAG_STATE_LABEL[state.flagState] ?? state.flagState}
                {state.flagStateReconstructed ? ' — reconstructed' : ''}
              </dd>
            </div>
            <div>
              <dt>Operational status</dt>
              <dd>{statusLabel(state.status)}</dd>
            </div>
            <div>
              <dt>Damage at this time</dt>
              <dd>{state.damage === 'none' ? 'No recorded damage yet' : state.damage}</dd>
            </div>
            <div>
              <dt>Masts lost</dt>
              <dd>{state.mastsLost}</dd>
            </div>
            <div>
              <dt>Fleet and division</dt>
              <dd>
                {selected.fleet}
                {selected.division ? ` · ${selected.division}` : ''}
                {selected.divisionOrder ? ` · position ${selected.divisionOrder}` : ''}
              </dd>
            </div>
            <div>
              <dt>Decks</dt>
              <dd>{selected.decks ?? 'Not established'}</dd>
            </div>
            <div>
              <dt>Launched</dt>
              <dd>
                {selected.launchYear ?? 'Not established'}
                {selected.launchYearBasis === 'wikipedia-article-title-disambiguator' ? ' (from article title)' : ''}
              </dd>
            </div>
            <div>
              <dt>Class</dt>
              <dd>{selected.shipClass}</dd>
            </div>
            <div>
              <dt>Built at</dt>
              <dd>{selected.placeOfConstruction}</dd>
            </div>
            <div>
              <dt>Complement</dt>
              <dd>{selected.complement ?? selected.complementNote ?? 'Not established'}</dd>
            </div>
            <div>
              <dt>Killed</dt>
              <dd>{selected.casualties.killed ?? 'Not established'}</dd>
            </div>
            <div>
              <dt>Wounded</dt>
              <dd>{selected.casualties.wounded ?? 'Not established'}</dd>
            </div>
            <div>
              <dt>Total casualties</dt>
              <dd>{selected.casualties.total ?? 'Not established'}</dd>
            </div>
          </dl>

          {selected.armament ? <ArmamentSection armament={selected.armament} /> : null}

          <h3>Commanders</h3>
          <ul className="shipcard__list">
            {selected.commanders.map((c) => (
              <li key={c.text}>
                {c.text}
                {c.killedInAction ? ' — killed in action' : ''}
                {c.diedOfWounds ? ' — died of wounds' : ''}
                {c.wounded ? ' — wounded' : ''}
              </li>
            ))}
          </ul>
          {selected.flagOfficers.length > 0 ? (
            <>
              <h3>Flag officers aboard</h3>
              <ul className="shipcard__list">
                {selected.flagOfficers.map((f) => (
                  <li key={f.name}>
                    <strong>{f.rank}</strong> {f.name} — {f.role}
                    {f.outcome ? `. ${f.outcome}` : ''}
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          <h3>Fate</h3>
          <dl className="shipcard__grid">
            <div className="shipcard__wide">
              <dt>Immediately after the battle</dt>
              <dd>{selected.immediatePostBattleFate}</dd>
            </div>
            <div className="shipcard__wide">
              <dt>Final fate in the campaign</dt>
              <dd>{selected.finalFateDuringCampaign}</dd>
            </div>
            <div className="shipcard__wide">
              <dt>Present day</dt>
              <dd>
                {selected.presentDay.status}
                {selected.presentDay.custodian ? (
                  <>
                    <br />
                    <strong>Custodian:</strong> {selected.presentDay.custodian}
                  </>
                ) : null}
              </dd>
            </div>
          </dl>

          {selected.notes ? <p className="shipcard__notes">{selected.notes}</p> : null}

          <h3>Confidence</h3>
          <ul className="shipcard__list shipcard__list--compact">
            {Object.entries(selected.confidence).map(([field, level]) => (
              <li key={field}>
                <span className={`badge badge--${level}`}>{level}</span> {field}
              </li>
            ))}
          </ul>

          <button
            type="button"
            className="linkish"
            aria-expanded={showSources}
            onClick={() => setShowSources((v) => !v)}
          >
            {showSources ? 'Hide sources and attribution' : 'Sources and attribution'}
          </button>
          {showSources ? (
            <div className="shipcard__sources">
              <ul>
                {selected.sources.map((id) => {
                  const s = sourceById.get(id);
                  return (
                    <li key={id}>
                      {s ? `Tier ${s.tier}: ${s.title}` : id}
                      {s?.url ? (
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
              {selected.attribution ? (
                <p className="shipcard__attribution">
                  Wikipedia: “{selected.attribution.title}”, page {selected.attribution.pageId}, revision{' '}
                  {selected.attribution.revisionId}, retrieved {selected.attribution.retrievedAt} from{' '}
                  {selected.attribution.project}. Text available under {selected.attribution.license}.{' '}
                  <a href={selected.attribution.url} target="_blank" rel="noreferrer noopener">
                    {selected.attribution.url}
                  </a>
                </p>
              ) : null}
              {selected.wikidata ? (
                <p className="shipcard__attribution">
                  Wikidata {selected.wikidata.id} ({selected.wikidata.license}) —{' '}
                  <a href={selected.wikidata.url} target="_blank" rel="noreferrer noopener">
                    {selected.wikidata.url}
                  </a>
                </p>
              ) : null}
            </div>
          ) : null}
        </article>
  );
}

/** The searchable list of every vessel, on its own. */
export function ShipList({
  ships,
  selected,
  search,
  nationFilter,
  statusFilter,
  fleetStates,
  onSearch,
  onToggleNation,
  onToggleStatus,
  onSelect,
  onInteraction,
}: {
  ships: readonly Ship[];
  selected: Ship | null;
  search: string;
  nationFilter: Record<string, boolean>;
  statusFilter: Record<string, boolean>;
  fleetStates: ReadonlyMap<string, ShipRuntimeState>;
  onSearch: (value: string) => void;
  onToggleNation: (nation: string) => void;
  onToggleStatus: (status: string) => void;
  onSelect: (id: string) => void;
  onInteraction: () => void;
}): JSX.Element {
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ships.filter((s) => {
      if (!nationFilter[s.nationAtBattle]) return false;
      const st = fleetStates.get(s.id);
      if (st && !statusFilter[statusBucket(st)]) return false;
      if (!q) return true;
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.sortName.toLowerCase().includes(q) ||
        s.altNames.some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [ships, search, nationFilter, statusFilter, fleetStates]);

  return (
    <div className="shippanel" onPointerDown={onInteraction}>
      <div className="shippanel__search">
        <label className="visually-hidden" htmlFor="ship-search">
          Search vessels by name
        </label>
        <input
          id="ship-search"
          type="search"
          value={search}
          placeholder="Search vessels…"
          onChange={(e) => onSearch(e.target.value)}
        />
      </div>

      <fieldset className="shippanel__filters">
        <legend className="visually-hidden">Filter by nationality</legend>
        {(['British', 'French', 'Spanish'] as Nation[]).map((n) => (
          <label key={n} className={`chip chip--${n}`}>
            <input type="checkbox" checked={Boolean(nationFilter[n])} onChange={() => onToggleNation(n)} />
            {n}
          </label>
        ))}
      </fieldset>
      <fieldset className="shippanel__filters">
        <legend className="visually-hidden">Filter by status</legend>
        {['active', 'damaged', 'disabled', 'captured', 'sunk', 'escaped'].map((st) => (
          <label key={st} className="chip">
            <input type="checkbox" checked={Boolean(statusFilter[st])} onChange={() => onToggleStatus(st)} />
            {st}
          </label>
        ))}
      </fieldset>
      <h3 className="shippanel__listhead">
        Vessels ({filtered.length} of {ships.length})
      </h3>
      <ul className="shippanel__list">
        {filtered.map((s) => {
          const st = fleetStates.get(s.id);
          return (
            <li key={s.id}>
              <button
                type="button"
                className={`shippanel__item nation-${s.nationAtBattle}${selected?.id === s.id ? ' shippanel__item--selected' : ''}`}
                onClick={() => onSelect(s.id)}
                aria-current={selected?.id === s.id ? 'true' : undefined}
              >
                <span className="shippanel__name">{s.displayName}</span>
                <span className="shippanel__meta">
                  {s.nationAtBattle} · {s.guns ?? '—'} guns
                  {st ? ` · ${statusLabel(st.status)}` : ''}
                  {s.isShipOfTheLine ? '' : ` · ${s.vesselTypeLabel}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
