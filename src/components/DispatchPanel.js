import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
const NATION_TAG = { British: 'GB', French: 'FR', Spanish: 'ES' };
const CATEGORY_ICON = {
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
const CONFIDENCE_LABEL = {
    documented: 'Documented',
    'high-confidence-reconstruction': 'High-confidence reconstruction',
    approximate: 'Approximate',
    disputed: 'Disputed',
};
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
export function DispatchFeed(props) {
    const { dispatches, visibleUpToMs, selectedShipId, filterShipId, categoryFilter, sources, shipName, onSelectShip, onSeek, onFilterShip, onFilterCategory, onInteraction, } = props;
    const listRef = useRef(null);
    const [nearBottom, setNearBottom] = useState(true);
    const [expanded, setExpanded] = useState(new Set());
    const visible = useMemo(() => {
        let out = dispatches.filter((d) => d.timeMs <= visibleUpToMs);
        if (filterShipId)
            out = out.filter((d) => d.shipIds.includes(filterShipId));
        if (categoryFilter)
            out = out.filter((d) => d.category === categoryFilter);
        return out;
    }, [dispatches, visibleUpToMs, filterShipId, categoryFilter]);
    const categories = useMemo(() => [...new Set(dispatches.map((d) => d.category))].sort(), [dispatches]);
    const onScroll = useCallback(() => {
        const el = listRef.current;
        if (!el)
            return;
        setNearBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
    }, []);
    // Auto-scroll only when the reader is already at the newest item; otherwise
    // their reading position is preserved.
    useEffect(() => {
        const el = listRef.current;
        if (!el || !nearBottom)
            return;
        el.scrollTop = el.scrollHeight;
    }, [visible.length, nearBottom]);
    const jumpToLatest = useCallback(() => {
        const el = listRef.current;
        if (!el)
            return;
        el.scrollTop = el.scrollHeight;
        setNearBottom(true);
    }, []);
    const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);
    return (_jsxs("div", { className: "feed", onPointerDown: onInteraction, children: [_jsxs("div", { className: "feed__filters", children: [_jsxs("label", { className: "feed__filter", children: [_jsx("span", { className: "visually-hidden", children: "Filter dispatches by category" }), _jsxs("select", { value: categoryFilter ?? '', onChange: (e) => onFilterCategory(e.target.value || null), "aria-label": "Filter dispatches by category", children: [_jsx("option", { value: "", children: "All categories" }), categories.map((c) => (_jsx("option", { value: c, children: c }, c)))] })] }), _jsx("button", { type: "button", className: `btn btn--small${filterShipId ? ' btn--active' : ''}`, onClick: () => onFilterShip(filterShipId ? null : selectedShipId), disabled: !selectedShipId && !filterShipId, children: filterShipId ? `Only ${shipName(filterShipId)} ✕` : 'Only selected ship' })] }), _jsxs("ol", { className: "feed__list", ref: listRef, onScroll: onScroll, "aria-label": "Battle dispatches, newest last", children: [visible.length === 0 ? (_jsx("li", { className: "feed__empty", children: "No dispatches yet at this point in the timeline." })) : null, visible.map((d) => {
                        const isOpen = expanded.has(d.id);
                        return (_jsxs("li", { className: `dispatch dispatch--${d.category}`, children: [_jsxs("div", { className: "dispatch__head", children: [_jsx("span", { className: "dispatch__avatar", "aria-hidden": "true", children: CATEGORY_ICON[d.category] ?? '•' }), _jsxs("button", { type: "button", className: "dispatch__time", onClick: () => onSeek(d.timeMs), "aria-label": `Jump the timeline to ${d.time}`, children: [d.time, d.precision !== 'exact' ? _jsx("span", { className: "dispatch__approx", children: " approx." }) : null] }), d.primaryShipId ? (_jsxs("button", { type: "button", className: `dispatch__ship nation-${d.primaryShipNation ?? 'unknown'}`, onClick: () => onSelectShip(d.primaryShipId), children: [_jsx("span", { className: "dispatch__flag", "aria-hidden": "true", children: d.primaryShipNation ? NATION_TAG[d.primaryShipNation] : '—' }), shipName(d.primaryShipId)] })) : null] }), _jsx("p", { className: "dispatch__text", children: d.text }), d.quotation ? (_jsxs("blockquote", { className: "dispatch__quote", children: ["\u201C", d.quotation.text, "\u201D", _jsx("cite", { children: d.quotation.attributedTo })] })) : null, _jsxs("div", { className: "dispatch__foot", children: [_jsx("button", { type: "button", className: "linkish linkish--small", "aria-expanded": isOpen, onClick: () => setExpanded((prev) => {
                                                const next = new Set(prev);
                                                if (next.has(d.id))
                                                    next.delete(d.id);
                                                else
                                                    next.add(d.id);
                                                return next;
                                            }), children: isOpen ? 'Hide sources' : 'Sources & confidence' }), _jsx("span", { className: `badge badge--${d.confidence}`, children: CONFIDENCE_LABEL[d.confidence] ?? d.confidence })] }), isOpen ? (_jsxs("div", { className: "dispatch__details", children: [d.detail ? _jsx("p", { children: d.detail }) : null, _jsx("ul", { children: d.sources.map((id) => {
                                                const s = sourceById.get(id);
                                                if (!s)
                                                    return _jsx("li", { children: id }, id);
                                                return (_jsxs("li", { children: [_jsxs("span", { className: "source__tier", children: ["Tier ", s.tier] }), " ", s.title, s.url ? (_jsxs(_Fragment, { children: [' ', _jsx("a", { href: s.url, target: "_blank", rel: "noreferrer noopener", children: "link" })] })) : null] }, id));
                                            }) })] })) : null] }, d.id));
                    })] }), !nearBottom ? (_jsx("button", { type: "button", className: "feed__jump btn btn--small", onClick: jumpToLatest, children: "\u2193 Latest dispatch" })) : null] }));
}
