import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { compassPoint, metresToNauticalMiles } from '@/geo/geodesy';
import { hex, statusLabel } from '@/render/palette';
import { formatBattleTime } from '@/sim/timeline';
/** Compass rose. Always points at true north whatever the chart rotation. */
export function CompassRose({ rotationDeg, onTapNorthUp, palette, }) {
    return (_jsx("button", { type: "button", className: "compass", onClick: onTapNorthUp, "aria-label": `Compass rose. Chart rotated ${Math.round(((rotationDeg % 360) + 360) % 360)} degrees. Tap to return to North Up.`, title: "Tap to return to North Up", children: _jsxs("svg", { viewBox: "-50 -50 100 100", width: "60", height: "60", "aria-hidden": "true", children: [_jsx("circle", { r: "46", fill: "rgba(8,26,34,0.72)", stroke: hex(palette.brass), strokeWidth: "1.5" }), _jsxs("g", { transform: `rotate(${-rotationDeg})`, children: [_jsx("polygon", { points: "0,-40 8,0 0,10 -8,0", fill: hex(palette.nations.British) }), _jsx("polygon", { points: "0,40 8,0 0,-10 -8,0", fill: hex(palette.ink), opacity: "0.55" }), _jsx("text", { x: "0", y: "-44", textAnchor: "middle", fontSize: "14", fill: hex(palette.brass), fontFamily: "Georgia, serif", children: "N" })] })] }) }));
}
/** Scale bar. Recomputed from the camera scale, in nautical miles and metres. */
export function ScaleBar({ metresPerPixel }) {
    const targetPx = 110;
    const rawM = metresPerPixel * targetPx;
    const nice = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000];
    const chosen = nice.find((n) => n >= rawM) ?? nice[nice.length - 1] ?? 1000;
    const widthPx = chosen / metresPerPixel;
    const nm = metresToNauticalMiles(chosen);
    return (_jsxs("div", { className: "scalebar", "aria-label": `Scale bar: ${chosen} metres, ${nm.toFixed(2)} nautical miles`, children: [_jsx("div", { className: "scalebar__bar", style: { width: `${widthPx}px` } }), _jsxs("span", { className: "scalebar__label", children: [chosen >= 1000 ? `${(chosen / 1000).toFixed(chosen >= 10_000 ? 0 : 1)} km` : `${chosen} m`, " \u00B7", ' ', nm >= 1 ? `${nm.toFixed(1)} nm` : `${(nm * 10).toFixed(1)} cables`] })] }));
}
/** Place labels, drawn in HTML so they always stay upright and are selectable. */
export function PlaceLabels({ features, project, }) {
    return (_jsx("div", { className: "placelabels", "aria-hidden": "true", children: features.map((f) => {
            if (f.properties.kind !== 'settlement' && f.properties.kind !== 'cape')
                return null;
            const c = f.geometry.coordinates;
            const p = project(c[0], c[1]);
            if (!p)
                return null;
            return (_jsx("span", { className: `placelabel placelabel--${f.properties.kind} placelabel--rank${f.properties.rank}`, style: { transform: `translate(${p.x}px, ${p.y}px)` }, children: f.properties.name }, f.properties.osmId));
        }) }));
}
/** Map legend. Collapsible, but always reachable from a labelled control. */
export function Legend({ palette, open, onToggle, decorativeNote }) {
    const swatch = (colour) => (_jsx("span", { className: "legend__swatch", style: { background: hex(colour) }, "aria-hidden": "true" }));
    return (_jsxs("section", { className: `legend${open ? ' legend--open' : ''}`, "aria-label": "Map legend", children: [_jsx("button", { type: "button", className: "legend__toggle btn", onClick: onToggle, "aria-expanded": open, children: open ? 'Hide legend' : 'Legend' }), open ? (_jsxs("div", { className: "legend__body", children: [_jsx("h3", { children: "National affiliation" }), _jsxs("ul", { children: [_jsxs("li", { children: [swatch(palette.nations.British), " British \u2014 hull outline: solid stripe"] }), _jsxs("li", { children: [swatch(palette.nations.French), " French \u2014 hull outline: chevron"] }), _jsxs("li", { children: [swatch(palette.nations.Spanish), " Spanish \u2014 hull outline: dotted"] })] }), _jsx("h3", { children: "Current control" }), _jsxs("p", { children: ["The hull fill shows who controls the vessel ", _jsx("em", { children: "at the selected time" }), ". The outline always keeps the vessel's original nationality, so a captured ship shows both."] }), _jsx("h3", { children: "Status" }), _jsxs("ul", { children: [_jsxs("li", { children: ["\u2691 ", statusLabel('captured'), " \u2014 hull takes the captor's colour, outline stays original"] }), _jsxs("li", { children: ["\u25BD ", statusLabel('colours-struck'), " \u2014 colours down, no replacement ensign shown"] }), _jsxs("li", { children: ["\u2298 ", statusLabel('disabled'), " / \u2715 ", statusLabel('dismasted'), " \u2014 amber hull, dashed outline"] }), _jsxs("li", { children: ["\u25B2 ", statusLabel('on-fire'), " \u00B7 \u25BC ", statusLabel('sinking'), " \u00B7 \u271A ", statusLabel('sunk'), " \u2014 dark charcoal"] }), _jsxs("li", { children: ["\u2192 ", statusLabel('withdrawing')] })] }), _jsx("h3", { children: "Flag state" }), _jsxs("p", { children: ["A drawn ensign is what the vessel is flying. A bare staff means her colours are down and no replacement is documented \u2014 that is deliberately ", _jsx("em", { children: "not" }), " the same thing as being under the captor's control."] }), _jsx("h3", { children: "Uncertainty" }), _jsx("p", { children: "When enabled, a translucent halo shows the reconstruction's positional uncertainty for that vessel at that moment. It is not a measured position." }), _jsx("h3", { children: "Your vessel" }), _jsxs("p", { children: [swatch(palette.user), " A modern chevron with an accuracy circle \u2014 deliberately unlike every historical marker. A hollow chevron means a simulated position."] }), _jsx("h3", { children: "Chart decoration" }), _jsx("p", { className: "legend__note", children: decorativeNote })] })) : null] }));
}
/** The minimal HUD that stays visible once the controls have faded. */
export function MinimalHud({ timeMs, playing, reverse, speed, gpsQuality, online, onReveal }) {
    const gpsLabel = {
        none: 'GPS off',
        good: 'GPS good',
        poor: 'GPS weak',
        stale: 'GPS stale',
        simulated: 'GPS simulated',
    };
    return (_jsxs("button", { type: "button", className: "hud", onClick: onReveal, "aria-label": "Show the controls", children: [_jsx("span", { className: "hud__time", children: formatBattleTime(timeMs) }), _jsx("span", { className: `hud__state${reverse ? ' hud__state--reverse' : ''}`, children: playing ? (reverse ? `◀ ${Math.abs(speed)}×` : `▶ ${Math.abs(speed)}×`) : '❚❚ PAUSED' }), _jsx("span", { className: `hud__gps hud__gps--${gpsQuality}`, children: gpsLabel[gpsQuality] }), !online ? _jsx("span", { className: "hud__offline", children: "OFFLINE" }) : null, _jsx("span", { className: "hud__hint", children: "tap to show controls" })] }));
}
/** Live position readout. */
export function PositionPanel({ fix, speedKn, courseDeg, ageMs, stale, theatreLabel, distanceToCapeM, distanceToCentreM, onClearTrack, headingSourceLabel, headingQuality, }) {
    const [open, setOpen] = useState(true);
    if (!fix) {
        return (_jsx("section", { className: "position position--empty", "aria-label": "Your position", children: _jsx("p", { children: "No live position. The historical reconstruction works fully without GPS." }) }));
    }
    return (_jsxs("section", { className: `position${stale ? ' position--stale' : ''}`, "aria-label": "Your position", children: [_jsxs("button", { type: "button", className: "position__toggle", onClick: () => setOpen((v) => !v), "aria-expanded": open, children: [fix.simulated ? 'SIMULATED position' : 'Your position', " ", open ? '▾' : '▸'] }), open ? (_jsxs("dl", { className: "position__grid", children: [_jsxs("div", { children: [_jsx("dt", { children: "Latitude" }), _jsxs("dd", { children: [fix.lat.toFixed(5), "\u00B0"] })] }), _jsxs("div", { children: [_jsx("dt", { children: "Longitude" }), _jsxs("dd", { children: [fix.lon.toFixed(5), "\u00B0"] })] }), _jsxs("div", { children: [_jsx("dt", { children: "Accuracy" }), _jsx("dd", { children: fix.accuracyM === null ? 'unknown' : `± ${Math.round(fix.accuracyM)} m` })] }), _jsxs("div", { children: [_jsx("dt", { children: "Speed" }), _jsx("dd", { children: speedKn === null ? 'unknown' : `${speedKn.toFixed(1)} kn` })] }), _jsxs("div", { children: [_jsx("dt", { children: "Course" }), _jsx("dd", { children: courseDeg === null ? 'unknown' : `${Math.round(courseDeg)}° ${compassPoint(courseDeg)}` })] }), _jsxs("div", { children: [_jsx("dt", { children: "Fix age" }), _jsxs("dd", { className: stale ? 'position__warn' : '', children: [ageMs === null ? '—' : `${Math.round(ageMs / 1000)} s`, stale ? ' (stale — not live)' : ''] })] }), _jsxs("div", { children: [_jsx("dt", { children: "Cape Trafalgar" }), _jsx("dd", { children: distanceToCapeM === null ? '—' : `${(distanceToCapeM / 1000).toFixed(2)} km` })] }), _jsxs("div", { children: [_jsx("dt", { children: "Theatre centre" }), _jsx("dd", { children: distanceToCentreM === null ? '—' : `${(distanceToCentreM / 1000).toFixed(2)} km` })] }), _jsxs("div", { className: "position__wide", children: [_jsx("dt", { children: "Battle theatre" }), _jsx("dd", { children: theatreLabel })] }), _jsxs("div", { className: "position__wide", children: [_jsx("dt", { children: "Chart heading from" }), _jsxs("dd", { children: [headingSourceLabel, _jsx("span", { className: "quality", "aria-label": `Heading quality ${Math.round(headingQuality * 100)} per cent`, children: _jsx("span", { className: "quality__fill", style: { width: `${Math.round(headingQuality * 100)}%` } }) })] })] }), _jsx("div", { className: "position__wide", children: _jsx("button", { type: "button", className: "btn btn--small", onClick: onClearTrack, children: "Clear movement track" }) })] })) : null] }));
}
