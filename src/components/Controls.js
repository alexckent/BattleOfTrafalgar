import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatBattleTime, PLAYBACK_SPEEDS } from '@/sim/timeline';
import { ORIENTATION_MODE_LABELS } from '@/sensors/types';
const STEP_SMALL_MS = 60_000;
const STEP_LARGE_MS = 600_000;
/**
 * The main control bar: playback, timeline scrubber, zoom and orientation.
 * Every control is a real button of at least 44 × 44 CSS pixels and carries an
 * accessible name; the whole bar is keyboard operable.
 */
export function Controls(props) {
    const { timeMs, startMs, endMs, playing, speed, markers, precisionLabel, visible, orientationMode, headingSourceLabel, onPlayPause, onReset, onSeek, onStep, onSpeed, onReverse, onScrubStart, onScrubEnd, onZoom, onFitBattle, onFindMe, onOrientationMode, onOpenEvents, gpsAvailable, pinned, onTogglePin, onInteraction, } = props;
    const [orientationMenu, setOrientationMenu] = useState(false);
    const trackRef = useRef(null);
    const reverse = speed < 0;
    const magnitude = Math.abs(speed);
    const fraction = (timeMs - startMs) / Math.max(1, endMs - startMs);
    const seekFromClientX = useCallback((clientX) => {
        const el = trackRef.current;
        if (!el)
            return;
        const rect = el.getBoundingClientRect();
        const f = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        onSeek(startMs + f * (endMs - startMs));
    }, [endMs, onSeek, startMs]);
    const dragging = useRef(false);
    const onPointerDown = useCallback((e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        onScrubStart();
        seekFromClientX(e.clientX);
    }, [onScrubStart, seekFromClientX]);
    const onPointerMove = useCallback((e) => {
        if (!dragging.current)
            return;
        seekFromClientX(e.clientX);
    }, [seekFromClientX]);
    const onPointerUp = useCallback((e) => {
        if (!dragging.current)
            return;
        dragging.current = false;
        e.currentTarget.releasePointerCapture(e.pointerId);
        onScrubEnd();
    }, [onScrubEnd]);
    /** Trackpad and mouse wheel move through time, not the map zoom. */
    const onWheel = useCallback((e) => {
        e.stopPropagation();
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        onStep(delta * 2000);
    }, [onStep]);
    const onKeyDown = useCallback((e) => {
        const bigStep = e.shiftKey;
        switch (e.key) {
            case 'ArrowLeft':
                e.preventDefault();
                onStep(bigStep ? -STEP_LARGE_MS : -STEP_SMALL_MS);
                break;
            case 'ArrowRight':
                e.preventDefault();
                onStep(bigStep ? STEP_LARGE_MS : STEP_SMALL_MS);
                break;
            case 'Home':
                e.preventDefault();
                onSeek(startMs);
                break;
            case 'End':
                e.preventDefault();
                onSeek(endMs);
                break;
            default:
                break;
        }
    }, [endMs, onSeek, onStep, startMs]);
    useEffect(() => {
        if (!orientationMenu)
            return undefined;
        const close = () => setOrientationMenu(false);
        window.addEventListener('pointerdown', close);
        return () => window.removeEventListener('pointerdown', close);
    }, [orientationMenu]);
    return (_jsxs("div", { className: `controls${visible ? '' : ' controls--hidden'}`, "aria-hidden": visible ? undefined : true, ...(visible ? {} : { inert: '' }), onPointerDown: onInteraction, children: [_jsxs("div", { className: "controls__row controls__row--timeline", children: [_jsxs("div", { className: "scrubber", ref: trackRef, onPointerDown: onPointerDown, onPointerMove: onPointerMove, onPointerUp: onPointerUp, onPointerCancel: onPointerUp, onWheel: onWheel, children: [_jsx("div", { className: "scrubber__track" }), _jsx("div", { className: "scrubber__fill", style: { width: `${fraction * 100}%` } }), markers.map((m) => {
                                const f = (m.timeMs - startMs) / Math.max(1, endMs - startMs);
                                return (_jsx("button", { type: "button", className: "scrubber__marker", style: { left: `${f * 100}%` }, title: `${m.time} — ${m.markerLabel ?? m.title}`, "aria-label": `Jump to ${m.markerLabel ?? m.title} at ${m.time}`, onPointerDown: (e) => e.stopPropagation(), onClick: (e) => {
                                        e.stopPropagation();
                                        onSeek(m.timeMs);
                                    } }, m.id));
                            }), _jsx("input", { className: "scrubber__input", type: "range", min: startMs, max: endMs, step: 1000, value: Math.round(timeMs), onChange: (e) => onSeek(Number(e.target.value)), onKeyDown: onKeyDown, onFocus: onScrubStart, onBlur: onScrubEnd, "aria-label": "Historical time", "aria-valuetext": `${formatBattleTime(timeMs)} ship's time, ${precisionLabel}` })] }), _jsxs("div", { className: "controls__clock", children: [_jsx("span", { className: "controls__time", children: formatBattleTime(timeMs) }), _jsx("span", { className: "controls__date", children: "21 Oct 1805" }), _jsx("span", { className: "controls__precision", children: precisionLabel })] })] }), _jsxs("div", { className: "controls__row controls__row--buttons", children: [_jsx("button", { type: "button", className: "btn btn--icon", onClick: onReset, "aria-label": "Reset to the start of the battle", children: "\u23EE" }), _jsx("button", { type: "button", className: "btn btn--icon", onClick: () => onStep(-STEP_LARGE_MS), "aria-label": "Back ten historical minutes", children: "\u23EA" }), _jsx("button", { type: "button", className: "btn btn--icon", onClick: () => onStep(-STEP_SMALL_MS), "aria-label": "Back one historical minute", children: "\u25C4" }), _jsx("button", { type: "button", className: "btn btn--icon btn--primary", onClick: onPlayPause, "aria-label": playing ? 'Pause playback' : 'Play', "aria-pressed": playing, children: playing ? '❚❚' : '►' }), _jsx("button", { type: "button", className: "btn btn--icon", onClick: () => onStep(STEP_SMALL_MS), "aria-label": "Forward one historical minute", children: "\u25BA|" }), _jsx("button", { type: "button", className: "btn btn--icon", onClick: () => onStep(STEP_LARGE_MS), "aria-label": "Forward ten historical minutes", children: "\u23E9" }), _jsx("button", { type: "button", className: `btn btn--icon${reverse ? ' btn--active' : ''}`, onClick: onReverse, "aria-label": "Reverse playback direction", "aria-pressed": reverse, children: "\u21C4" }), _jsx("div", { className: "controls__speeds", role: "group", "aria-label": "Playback speed", children: PLAYBACK_SPEEDS.map((s) => (_jsxs("button", { type: "button", className: `btn btn--speed${magnitude === s ? ' btn--active' : ''}`, onClick: () => onSpeed(reverse ? -s : s), "aria-pressed": magnitude === s, "aria-label": `${s} times speed`, children: [s, "\u00D7"] }, s))) }), _jsx("span", { className: `controls__direction${reverse ? ' controls__direction--reverse' : ''}`, "aria-live": "polite", children: reverse ? `◀ REVERSE ${magnitude}×` : `${magnitude}× forward` }), _jsx("button", { type: "button", className: "btn", onClick: onOpenEvents, "aria-label": "List of major events", children: "Events" })] }), _jsxs("div", { className: "controls__row controls__row--map", children: [_jsx("button", { type: "button", className: "btn btn--icon", onClick: () => onZoom(1.6), "aria-label": "Zoom in", children: "+" }), _jsx("button", { type: "button", className: "btn btn--icon", onClick: () => onZoom(1 / 1.6), "aria-label": "Zoom out", children: "\u2212" }), _jsx("button", { type: "button", className: "btn", onClick: onFitBattle, children: "Fit battle" }), _jsx("button", { type: "button", className: "btn", onClick: onFindMe, disabled: !gpsAvailable, children: "Find me" }), _jsxs("div", { className: "controls__orientation", children: [_jsx("button", { type: "button", className: "btn", "aria-haspopup": "menu", "aria-expanded": orientationMenu, onPointerDown: (e) => e.stopPropagation(), onClick: () => setOrientationMenu((v) => !v), children: ORIENTATION_MODE_LABELS[orientationMode] }), orientationMenu ? (_jsx("ul", { className: "menu", role: "menu", onPointerDown: (e) => e.stopPropagation(), children: Object.keys(ORIENTATION_MODE_LABELS).map((mode) => (_jsx("li", { role: "none", children: _jsx("button", { role: "menuitemradio", "aria-checked": orientationMode === mode, type: "button", className: "menu__item", onClick: () => {
                                            onOrientationMode(mode);
                                            setOrientationMenu(false);
                                        }, children: ORIENTATION_MODE_LABELS[mode] }) }, mode))) })) : null] }), _jsx("span", { className: "controls__heading-source", children: headingSourceLabel }), _jsx("button", { type: "button", className: `btn btn--icon${pinned ? ' btn--active' : ''}`, onClick: onTogglePin, "aria-pressed": pinned, "aria-label": pinned ? 'Unpin controls so they auto-hide' : 'Pin controls open', children: pinned ? '📌' : '📍' })] })] }));
}
