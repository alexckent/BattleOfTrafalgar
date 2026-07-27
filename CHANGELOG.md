# Changelog

All notable changes to this project are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [semantic versioning](https://semver.org/spec/v2.0.0.html).

The **historical data version** is tracked separately from the application version and is
declared in `data/curated/battle.json`. Both are shown on the welcome screen and in the
Credits and Offline readiness screens.

---

## [1.0.0] — 2026-07-27

Application version 1.0.0 · Historical data version 1.0.0

### Added — historical data

- Complete order of battle: 27 British, 18 French and 15 Spanish ships of the line,
  plus 13 support vessels, imported through the MediaWiki Action API and cross-checked
  against the Royal Navy's published figures.
- Curated research layer: source registry with a three-tier hierarchy, battle metadata,
  fleet overrides, 37 documented events with state effects, and 81 documented ship-to-ship
  engagements.
- Deterministic position reconstruction producing 2 625 keyframes across 36 timesteps, each
  with an uncertainty radius, a confidence rating and a source array.
- Real coastline and place names for southern Cádiz province from OpenStreetMap, with land
  polygons stitched from directed coastline ways.
- Formal JSON Schemas for ships, battle, events, tracks, dispatches and sources.

### Added — application

- Animated chart with a WebGL renderer and a Canvas 2D fallback, sharing one scene model.
- Original parametric vessel artwork and vector ensigns for the 1801 British, 1794 French
  and 1785 Spanish patterns.
- Playback at 1×, 5×, 10×, 30×, 60×, 120× and 300×, forwards and in continuous reverse,
  with a draggable timeline, event markers, step and jump controls, and keyboard operation.
- Event-sourced state reconstruction: the same timestamp always reproduces the same
  ownership, colours, damage and dispatch state, in either direction of travel.
- Deterministic visual effects — smoke, splashes, flashes and fire are pure functions of the
  historical timestamp and a documented seed.
- Live position with accuracy circle, speed, course, fix age, staleness warning, a
  geographic battle-theatre geofence and a one-time entry notification.
- North Up, Course Up, Compass Up and Free Rotation, with heading-source selection,
  short-way-round smoothing and a quality indicator.
- Battle Dispatches feed with filtering, source and confidence disclosure, and two-way
  navigation between the feed, the timeline and the ship records.
- Full ship records with original nationality, current control and displayed colours kept
  strictly separate.
- Service worker with SHA-256 integrity verification, an Offline readiness screen, storage
  persistence request, and a repair path. A partial update can never replace a working one.
- Accessibility: semantic HTML for all textual content, keyboard operation, visible focus,
  high-contrast and colour-blind palettes, reduced motion, and status conveyed by symbol and
  outline pattern as well as by colour.
- Auto-hiding controls with holds, a pin, a configurable delay and a minimal status HUD.

### Added — engineering

- TypeScript in strict mode, ESLint with zero tolerated warnings, Vitest and Playwright.
- `npm run validate:data` runs the full schema and invariant suite and fails the build on
  any critical error.
- Post-build asset manifest with per-file sizes and SHA-256 digests, and enforced
  package-size budgets of 30 MB core and 75 MB total.
- GitHub Actions workflows for continuous integration and GitHub Pages deployment.

### Known limitations at 1.0.0

- Screen Wake Lock is unavailable on iOS Safari; the app feature-detects it and degrades
  cleanly.
- Physical-iPhone acceptance items in [`IPHONE_ACCEPTANCE.md`](IPHONE_ACCEPTANCE.md) have not
  been executed on hardware and are marked as such in [`CHECKLIST.md`](CHECKLIST.md).
