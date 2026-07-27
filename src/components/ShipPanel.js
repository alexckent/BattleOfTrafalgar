import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMemo, useState } from 'react';
import { statusLabel } from '@/render/palette';
const FLAG_STATE_LABEL = {
    'own-colours': 'Flying her own colours',
    struck: 'Colours struck — no replacement ensign documented',
    'captor-colours': "Flying the captor's colours",
    destroyed: 'Destroyed',
};
function statusBucket(state) {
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
/**
 * Ship tab.
 *
 * Everything shown here is semantic HTML, not canvas text, so VoiceOver can
 * read the whole record and the browser can scale the type.
 */
export function ShipPanel(props) {
    const { ships, selected, state, sources, search, nationFilter, statusFilter, fleetStates, following, onSearch, onToggleNation, onToggleStatus, onSelect, onPrevious, onNext, onFollow, onFilterDispatches, onInteraction, } = props;
    const [showSources, setShowSources] = useState(false);
    const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);
    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return ships.filter((s) => {
            if (!nationFilter[s.nationAtBattle])
                return false;
            const st = fleetStates.get(s.id);
            if (st && !statusFilter[statusBucket(st)])
                return false;
            if (!q)
                return true;
            return (s.displayName.toLowerCase().includes(q) ||
                s.sortName.toLowerCase().includes(q) ||
                s.altNames.some((n) => n.toLowerCase().includes(q)));
        });
    }, [ships, search, nationFilter, statusFilter, fleetStates]);
    return (_jsxs("div", { className: "shippanel", onPointerDown: onInteraction, children: [_jsxs("div", { className: "shippanel__search", children: [_jsx("label", { className: "visually-hidden", htmlFor: "ship-search", children: "Search vessels by name" }), _jsx("input", { id: "ship-search", type: "search", value: search, placeholder: "Search vessels\u2026", onChange: (e) => onSearch(e.target.value) })] }), _jsxs("fieldset", { className: "shippanel__filters", children: [_jsx("legend", { className: "visually-hidden", children: "Filter by nationality" }), ['British', 'French', 'Spanish'].map((n) => (_jsxs("label", { className: `chip chip--${n}`, children: [_jsx("input", { type: "checkbox", checked: Boolean(nationFilter[n]), onChange: () => onToggleNation(n) }), n] }, n)))] }), _jsxs("fieldset", { className: "shippanel__filters", children: [_jsx("legend", { className: "visually-hidden", children: "Filter by status" }), ['active', 'damaged', 'disabled', 'captured', 'sunk', 'escaped'].map((s) => (_jsxs("label", { className: "chip", children: [_jsx("input", { type: "checkbox", checked: Boolean(statusFilter[s]), onChange: () => onToggleStatus(s) }), s] }, s)))] }), selected && state ? (_jsxs("article", { className: "shipcard", "aria-label": `Record for ${selected.displayName}`, children: [_jsxs("header", { className: "shipcard__head", children: [_jsx("h2", { children: selected.displayName }), _jsxs("p", { className: "shipcard__sub", children: [selected.vesselTypeLabel, " \u00B7 ", selected.guns ?? '—', " guns \u00B7 ", selected.rate] }), selected.disambiguation ? _jsx("p", { className: "shipcard__warn", children: selected.disambiguation }) : null] }), _jsxs("div", { className: "shipcard__nav", children: [_jsx("button", { type: "button", className: "btn btn--small", onClick: onPrevious, children: "\u2039 Previous ship" }), _jsx("button", { type: "button", className: "btn btn--small", onClick: onNext, children: "Next ship \u203A" }), _jsx("button", { type: "button", className: `btn btn--small${following ? ' btn--active' : ''}`, onClick: onFollow, "aria-pressed": following, children: following ? 'Following' : 'Follow this ship' }), _jsx("button", { type: "button", className: "btn btn--small", onClick: onFilterDispatches, children: "Her dispatches" })] }), _jsxs("dl", { className: "shipcard__grid", children: [_jsxs("div", { children: [_jsx("dt", { children: "Nation at the battle" }), _jsx("dd", { children: selected.nationAtBattle })] }), _jsxs("div", { children: [_jsx("dt", { children: "Controlled at this moment by" }), _jsxs("dd", { className: state.controlledBy !== state.originalNation ? 'shipcard__changed' : '', children: [state.controlledBy, state.captorShipId ? ` (taken by ${state.captorShipId})` : ''] })] }), _jsxs("div", { children: [_jsx("dt", { children: "Colours currently flying" }), _jsxs("dd", { children: [FLAG_STATE_LABEL[state.flagState] ?? state.flagState, state.flagStateReconstructed ? ' — reconstructed' : ''] })] }), _jsxs("div", { children: [_jsx("dt", { children: "Operational status" }), _jsx("dd", { children: statusLabel(state.status) })] }), _jsxs("div", { children: [_jsx("dt", { children: "Damage at this time" }), _jsx("dd", { children: state.damage === 'none' ? 'No recorded damage yet' : state.damage })] }), _jsxs("div", { children: [_jsx("dt", { children: "Masts lost" }), _jsx("dd", { children: state.mastsLost })] }), _jsxs("div", { children: [_jsx("dt", { children: "Fleet and division" }), _jsxs("dd", { children: [selected.fleet, selected.division ? ` · ${selected.division}` : '', selected.divisionOrder ? ` · position ${selected.divisionOrder}` : ''] })] }), _jsxs("div", { children: [_jsx("dt", { children: "Decks" }), _jsx("dd", { children: selected.decks ?? 'Not established' })] }), _jsxs("div", { children: [_jsx("dt", { children: "Launched" }), _jsxs("dd", { children: [selected.launchYear ?? 'Not established', selected.launchYearBasis === 'wikipedia-article-title-disambiguator' ? ' (from article title)' : ''] })] }), _jsxs("div", { children: [_jsx("dt", { children: "Class" }), _jsx("dd", { children: selected.shipClass })] }), _jsxs("div", { children: [_jsx("dt", { children: "Built at" }), _jsx("dd", { children: selected.placeOfConstruction })] }), _jsxs("div", { children: [_jsx("dt", { children: "Complement" }), _jsx("dd", { children: selected.complement ?? selected.complementNote ?? 'Not established' })] }), _jsxs("div", { children: [_jsx("dt", { children: "Killed" }), _jsx("dd", { children: selected.casualties.killed ?? 'Not established' })] }), _jsxs("div", { children: [_jsx("dt", { children: "Wounded" }), _jsx("dd", { children: selected.casualties.wounded ?? 'Not established' })] }), _jsxs("div", { children: [_jsx("dt", { children: "Total casualties" }), _jsx("dd", { children: selected.casualties.total ?? 'Not established' })] })] }), _jsx("h3", { children: "Commanders" }), _jsx("ul", { className: "shipcard__list", children: selected.commanders.map((c) => (_jsxs("li", { children: [c.text, c.killedInAction ? ' — killed in action' : '', c.diedOfWounds ? ' — died of wounds' : '', c.wounded ? ' — wounded' : ''] }, c.text))) }), selected.flagOfficers.length > 0 ? (_jsxs(_Fragment, { children: [_jsx("h3", { children: "Flag officers aboard" }), _jsx("ul", { className: "shipcard__list", children: selected.flagOfficers.map((f) => (_jsxs("li", { children: [_jsx("strong", { children: f.rank }), " ", f.name, " \u2014 ", f.role, f.outcome ? `. ${f.outcome}` : ''] }, f.name))) })] })) : null, _jsx("h3", { children: "Fate" }), _jsxs("dl", { className: "shipcard__grid", children: [_jsxs("div", { className: "shipcard__wide", children: [_jsx("dt", { children: "Immediately after the battle" }), _jsx("dd", { children: selected.immediatePostBattleFate })] }), _jsxs("div", { className: "shipcard__wide", children: [_jsx("dt", { children: "Final fate in the campaign" }), _jsx("dd", { children: selected.finalFateDuringCampaign })] }), _jsxs("div", { className: "shipcard__wide", children: [_jsx("dt", { children: "Present day" }), _jsxs("dd", { children: [selected.presentDay.status, selected.presentDay.custodian ? (_jsxs(_Fragment, { children: [_jsx("br", {}), _jsx("strong", { children: "Custodian:" }), " ", selected.presentDay.custodian] })) : null] })] })] }), selected.notes ? _jsx("p", { className: "shipcard__notes", children: selected.notes }) : null, _jsx("h3", { children: "Confidence" }), _jsx("ul", { className: "shipcard__list shipcard__list--compact", children: Object.entries(selected.confidence).map(([field, level]) => (_jsxs("li", { children: [_jsx("span", { className: `badge badge--${level}`, children: level }), " ", field] }, field))) }), _jsx("button", { type: "button", className: "linkish", "aria-expanded": showSources, onClick: () => setShowSources((v) => !v), children: showSources ? 'Hide sources and attribution' : 'Sources and attribution' }), showSources ? (_jsxs("div", { className: "shipcard__sources", children: [_jsx("ul", { children: selected.sources.map((id) => {
                                    const s = sourceById.get(id);
                                    return (_jsxs("li", { children: [s ? `Tier ${s.tier}: ${s.title}` : id, s?.url ? (_jsxs(_Fragment, { children: [' ', _jsx("a", { href: s.url, target: "_blank", rel: "noreferrer noopener", children: "link" })] })) : null] }, id));
                                }) }), selected.attribution ? (_jsxs("p", { className: "shipcard__attribution", children: ["Wikipedia: \u201C", selected.attribution.title, "\u201D, page ", selected.attribution.pageId, ", revision", ' ', selected.attribution.revisionId, ", retrieved ", selected.attribution.retrievedAt, " from", ' ', selected.attribution.project, ". Text available under ", selected.attribution.license, ".", ' ', _jsx("a", { href: selected.attribution.url, target: "_blank", rel: "noreferrer noopener", children: selected.attribution.url })] })) : null, selected.wikidata ? (_jsxs("p", { className: "shipcard__attribution", children: ["Wikidata ", selected.wikidata.id, " (", selected.wikidata.license, ") \u2014", ' ', _jsx("a", { href: selected.wikidata.url, target: "_blank", rel: "noreferrer noopener", children: selected.wikidata.url })] })) : null] })) : null] })) : (_jsx("p", { className: "shippanel__hint", children: "Tap a vessel on the chart, or choose one from the list below." })), _jsxs("h3", { className: "shippanel__listhead", children: ["Vessels (", filtered.length, " of ", ships.length, ")"] }), _jsx("ul", { className: "shippanel__list", children: filtered.map((s) => {
                    const st = fleetStates.get(s.id);
                    return (_jsx("li", { children: _jsxs("button", { type: "button", className: `shippanel__item nation-${s.nationAtBattle}${selected?.id === s.id ? ' shippanel__item--selected' : ''}`, onClick: () => onSelect(s.id), "aria-current": selected?.id === s.id ? 'true' : undefined, children: [_jsx("span", { className: "shippanel__name", children: s.displayName }), _jsxs("span", { className: "shippanel__meta", children: [s.nationAtBattle, " \u00B7 ", s.guns ?? '—', " guns", st ? ` · ${statusLabel(st.status)}` : '', s.isShipOfTheLine ? '' : ` · ${s.vesselTypeLabel}`] })] }) }, s.id));
                }) })] }));
}
