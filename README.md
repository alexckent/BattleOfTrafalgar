# Trafalgar 1805: Live Battle Map

An offline-first Progressive Web App that reconstructs the Battle of Trafalgar,
21 October 1805, as an animated, geographically accurate chart — and, if you let it, puts
your own live position on the same chart.

It was built for one specific use: standing on the deck of a cruise ship off Cádiz with an
iPhone and no signal.

---

## What it does

- **Animates the battle** from first light at 05:30 to the last guns at 18:00, with all 60
  ships of the line and 13 support vessels moving through a sourced reconstruction.
- **Full transport control** — play, pause, reset, 1× to 300×, continuous reverse playback,
  and a draggable timeline with a marker for every major event.
- **Deterministic scrubbing.** The same historical timestamp always reconstructs the same
  state, forwards or backwards, including ownership, colours, damage and the dispatch feed.
- **Your live position** on the same chart, with accuracy circle, speed, course, distance
  from Cape Trafalgar, and a geofence that tells you when you have entered the battle
  theatre. Nothing leaves the device.
- **Four orientation modes** — North Up, Course Up, Compass Up and Free Rotation — with the
  active heading source and its quality always on display.
- **Three view modes** — Fit to battle, Fixed and Show action, the last following the ships
  each new dispatch names.
- **Works completely offline** after installation, with a SHA-256 integrity check you can
  run before you sail.
- **A sourced record for every vessel**, distinguishing original nationality from current
  control from currently displayed colours, with confidence ratings and citations.
- **Battle Dispatches**, a chronological feed generated from structured historical events —
  no language model, no network. Where the records disagree — Nelson's death, the morning
  signals, two surrenders — the dispatch shows the reading it is not playing, rather than
  presenting a contested minute as a settled one.
- **The battle as it looked.** Vessels cross yards and set canvas; a broadside is a ripple of
  gunport flashes running the length of the deck over a few seconds, not one flat bar of
  light; a shot that hits throws splinters out of the target's own timbers; and the French
  *Achille*'s magazine goes up, throws her spars clear, and leaves a burning wreck that
  settles over several historical minutes. Every one of these is a pure function of the
  historical timestamp, so rewinding reproduces exactly the same scene — and none of them
  decides anything. Nothing is ever drawn in flight between two ships: a round shot was not
  visible, and there are no tracers here.

Everything is honest about its own limits: see
[`HISTORICAL_METHODOLOGY.md`](HISTORICAL_METHODOLOGY.md).

---

## Prerequisites

- **Node.js 20.19, 22.13 or 24 and later** — the range in `engines.node` — and npm 10 or later.
  (Built and tested on Node 22.22.2.) `node scripts/check-node.mjs` answers the question for
  whatever you have installed; the Windows scripts run it for you before they do anything.
- A **modern browser** for development. The production target is Safari on iOS 16.4+.
- **Network access** is needed only for `npm install`, the data/media sync commands and the first
  install of the app on a device. Everything else, including the full test suite, runs
  offline against the committed dataset.
- Chromium for the end-to-end tests, installed with `npx playwright install chromium`.

---

## Quick start

```bash
git clone https://github.com/alexckent/battleoftrafalgar.git
cd battleoftrafalgar
npm install
npm run dev            # http://localhost:5173
```

A clean checkout already contains the complete processed dataset, so you do **not** need to
run `sync:data` before developing, testing or building.

---

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Installs dependencies from the committed `package-lock.json`. |
| `npm run dev` | Vite dev server on port 5173, with the processed dataset served at `/data/`. |
| `npm run sync:data` | Re-downloads every external source (Wikipedia, Wikimedia Commons, Wikidata, OpenStreetMap) into `data/raw/`, refreshes the pinned local ship-image derivatives and regenerates the machine-derived parts of `data/processed/`. Needs network. Never touches `data/curated/`. |
| `npm run sync:images` | Refreshes only the twelve curated Commons rights records and local 320/1200-pixel ship images. Needs network; never hotlinks media at runtime. |
| `npm run validate:data` | Rebuilds the processed dataset from the curated layer and runs its full schema and invariant suite. Exits non-zero on any critical failure. |
| `npm run lint` | ESLint over the whole repository, zero warnings tolerated. |
| `npm run typecheck` | TypeScript in strict mode. |
| `npm test` | Vitest: unit and integration tests. |
| `npm run test:e2e` | Playwright end-to-end tests against the production build, in iPhone 12 Pro Max landscape and portrait profiles. Set `CHROMIUM_PATH` to run against a Chromium that is already installed. |
| `npm run build` | Validates the data, type-checks, builds to `dist/`, then generates the SHA-256 asset manifest and enforces the package-size budget. |
| `npm run preview` | Serves `dist/` on port 4173 with the service worker active. |
| `npm run verify:offline` | Headless check that a freshly built `dist/` is complete, self-consistent and free of external references. |
| `npm run size` | Prints the package size breakdown. |
| `npm run build:icons` | Redraws `public/icons/` — the SVG and every PNG size — from one source, so the icon on a home screen cannot drift from the icon in the repository. Needs a Chromium; set `CHROMIUM_PATH` to use one already installed. |
| `npm run build:og` | Redraws the link-preview image. Same requirement. |

`npm run build` runs `validate:data` first, so a data error fails the build rather than
shipping.

---

## Local development

```bash
npm run dev
```

Open http://localhost:5173. In development the service worker is deliberately **not**
registered, so reloads always show fresh code. To exercise offline behaviour, use
`npm run build && npm run preview`, which serves on `127.0.0.1` — a secure context as far as
service workers and geolocation are concerned.

The dev server serves `data/processed/` at `/data/` through a small Vite plugin
(`vite.config.ts`), so the dataset exists exactly once in the repository and is not
duplicated into `public/`.

### Useful things while developing

- **Settings → Developer and demonstration → simulated cruise route** replays a plausible
  southbound track past Cape Trafalgar so you can test GPS, Course Up and the geofence
  without travelling to Spain. Simulated positions are always drawn hollow and labelled
  `SIMULATED`.
- **Settings → Show the performance diagnostic overlay** shows frame rate, draw calls,
  particle count, visible vessels and the active renderer backend.
- Keyboard: space to play/pause, `r` to reverse, arrows to step (shift for ten minutes),
  Home/End, `n` for North Up, `?` for help.

---

## Production build and deployment

### On Windows

Double-click **`build.cmd`** in the project root. It installs the dependencies and writes the
finished site to `dist\`, and says what it is doing at each step. **`preview.cmd`** then
serves that folder on this machine so you can look at it before uploading.

You do not need `npm run dev` to build: that starts a development server for working on the
code and writes nothing to `dist\`.

### On macOS and Linux

```bash
npm run build     # -> dist/
npm run preview   # check it locally first
```

`dist/` is a completely static site. It can be served from any HTTPS static host with no
backend of any kind. Asset URLs are relative (`base: './'`), so it works from a subdirectory.

**HTTPS is mandatory in production.** Service workers, geolocation and device orientation
are all secure-context features; over plain HTTP the app will still render but will not
install offline and will not offer your position.

### GitHub Pages (configured)

`.github/workflows/deploy.yml` builds and deploys on every push to `main`.

1. In the repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`. The workflow installs, validates the data, lints, type-checks, runs the
   unit, integration and end-to-end suites, builds, verifies the offline package and
   deploys.
3. The site appears at `https://<owner>.github.io/<repo>/`.

### Cloudflare Pages

- Build command: `npm run build`
- Build output directory: `dist`
- Node version: 20 or later

### Any other static host

Upload the contents of `dist/`. Two requirements:

- Serve over HTTPS.
- Serve `sw.js` and `asset-manifest.json` from the site root with no aggressive caching
  header (`Cache-Control: no-cache` is ideal for those two files). Everything else is
  content-hashed and can be cached indefinitely.

---

## Installing on an iPhone Home Screen

No App Store, no Apple developer account, no TestFlight.

1. Open the site in **Safari** on the iPhone, over HTTPS.
2. Tap the **Share** button — the square with an arrow pointing out of it.
3. Scroll down and tap **Add to Home Screen**.
4. Tap **Add**.
5. Launch it from the new Home Screen icon. It opens full screen with no browser chrome.

It must be Safari: on iOS, Add to Home Screen from other browsers does not produce a
standalone web app.

---

## Verifying offline operation before you sail

Do this while you still have a connection.

1. Launch the app from the Home Screen.
2. Open **Offline readiness** (the ☰ menu, or the link on the welcome screen).
3. Tap **Run the offline readiness check**. Every mandatory file is re-read from the cache
   and its SHA-256 digest compared with the digest recorded at build time. Wait for
   *"N of N files cached and verified"* and *"The offline package is complete"*.
4. If the browser offers it, tap **Ask the browser to keep the offline package** so it is
   not evicted under storage pressure.
5. Note the application and historical-data versions shown.

Then confirm it for real:

1. Turn on **Airplane Mode**.
2. **Close the app completely** — swipe up and flick it away in the app switcher. Leaving it
   in the background does not test a cold launch.
3. Open it again from the Home Screen.
4. It should start normally, show the **OFFLINE** indicator, and let you play the whole
   battle, select any ship and read the dispatch feed.

If anything is missing, the readiness screen will say which files, and the **Repair** button
deletes the package so it can be downloaded again. Repair needs a connection.

---

## Editing the historical data

All historical content lives in `data/curated/`. The processed dataset in
`data/processed/` is regenerated from it, so the two cannot drift apart. After any change:

```bash
npm run validate:data
```

### Update a ship record

Curated overrides live in `data/curated/fleet.json`, keyed by
`"<Nation>:<name as it appears in the Wikipedia order-of-battle table>"`. Only put things
there that the machine import cannot supply or that need correcting — flag officers,
present-day status, disambiguation notes, a display-name override for a correct accented
spelling. Everything else (guns, complement, casualties, commanders, outcomes, launch year)
is imported and attributed automatically.

```jsonc
"Spanish:Bahama": {
  "id": "es-bahama",
  "flagOfficers": [
    { "name": "Commodore Dionisio Alcalá Galiano", "rank": "Brigadier",
      "role": "Commanding officer and squadron commodore", "outcome": "Killed in action" }
  ]
}
```

To change a value that *is* imported, correct it upstream and re-run `npm run sync:data`, or
add an explicit override and document why in the entry's `notes`.

### Add or correct a battle event

Events live in `data/curated/events.json`. Each needs an id, a time, a precision marker, a
category, a title, at least one source, a confidence rating, and its `effects` — the
authoritative state transitions the runtime replays.

```jsonc
{
  "id": "ev-example",
  "time": "14:45",
  "precision": "approximate",
  "range": ["14:30", "15:00"],
  "category": "surrender",
  "type": "strike",
  "title": "Example strikes her colours",
  "dispatch": "A short, neutral, factual message of 280 characters or fewer.",
  "ships": ["fr-example", "gb-captor"],
  "primaryShip": "fr-example",
  "sources": ["adkin-2005"],
  "confidence": "approximate",
  "effects": [
    { "shipId": "fr-example", "status": "colours-struck", "flagState": "struck" },
    { "shipId": "fr-example", "status": "captured", "controlledBy": "British",
      "captorShipId": "gb-captor", "damage": "critical" }
  ]
}
```

Two rules the validator enforces: a strike must set `flagState: "struck"`, and a capture
effect must **never** also set `captor-colours` — control and colours are separate facts.

### Correct or extend a vessel's armament

`data/curated/armament.json` keeps the **nominal rating** and the **pieces actually
mounted** as separate facts, because in 1805 they were separate facts. Each configuration
needs an effective date, a mounted total, its relationship to the battle, a counting scope
(long guns, carronades, obuses, pedreros, esmeriles), a source and a confidence. Itemised
batteries must add up to the stated total, or the configuration must set
`"itemisationComplete": false` and the ship must carry a `researchNote` saying why.

Where credible sources disagree, add every reported total to `alternativeReportedCounts`
rather than choosing one. Where no dependable total exists for the service the vessel was
in at Trafalgar, set `"mountedTotalEstablished": false` and explain it — do not leave it
silently empty.

### Add a source citation

Add the record to `data/curated/sources.json` with an id, a tier (1, 2 or 3), a title and a
`usedFor` list, then reference the id from the ship, event or keyframe. Every reference must
resolve; the validator fails the build otherwise.

### Add or change an engagement

`data/curated/engagements.json` drives both the melee geometry and the firing animation.
Each entry needs two ship ids, a start and end time and an intensity between 0 and 1. Mark
the principal opponent with `"primary": true`. Intensity scales only the modelled rate of
fire — it can never change an outcome.

### Replace an asset

- **Vessel shapes and ensigns** are generated as vectors in `src/render/shipArt.ts`. Edit
  the parametric station table or the ensign band specification; there is no sprite sheet.
- **Icons** live in `public/icons/`. Replace the PNGs and `icon.svg`, keeping the sizes
  listed in `public/manifest.webmanifest`.
- **Sound** is synthesised at runtime in `src/audio/engine.ts`. There are no audio files.
- After replacing anything in `public/` or `data/processed/`, run `npm run build` so the
  asset manifest and its digests are regenerated.

---

## Project layout

```
data/
  curated/       hand-authored research layer (the source of truth)
  processed/     application-ready dataset, regenerated from curated/
  raw/           cached verbatim API responses
  schema/        JSON Schemas for every processed file
scripts/         data sync, data build, validation, asset manifest, offline verify
src/
  app/           application shell, store, hooks, diagnostics, error boundary
  audio/         synthesised sound engine
  components/    React UI
  data/          dataset loading and structural validation
  geo/           projection, geodesy, heading selection, geofence
  gps/           geolocation and the simulated cruise route
  offline/       service-worker registration and integrity verification
  render/        camera, palette, ship art, effects, scene model, two renderers
  sensors/       device orientation
  sim/           clock, timeline interpolation, event-sourced state, deterministic RNG
  styles/        the single stylesheet
  types/         dataset types
tests/
  unit/          pure logic
  integration/   React components and hooks
  e2e/           Playwright, iPhone 12 Pro Max profiles
public/          manifest, service worker, icons
```

---

## Known browser limitations, stated honestly

- **iOS Safari has no Screen Wake Lock API** in the versions this was targeted at. The app
  feature-detects it, uses it where available, and otherwise the screen dims on its normal
  schedule. There is no workaround that does not abuse audio or video playback, and doing
  that would drain the battery.
- **The phone compass is often wrong aboard ship.** You are standing inside a very large
  steel structure. Compass Up is offered, and the app warns you every time you select it.
  Course Up from GPS is the mode to trust while under way.
- **iOS requires a user gesture for Motion & Orientation access**, so the compass can only
  ever be enabled from a deliberate button press, not automatically.
- **`prefers-contrast` is not supported everywhere.** The app honours it where available and
  also provides an explicit High-contrast setting.
- **Storage persistence is advisory.** `navigator.storage.persist()` may be refused. The app
  asks, reports the answer, and works either way — but under severe storage pressure iOS can
  evict the cache, which is why the readiness check exists.
- **`navigator.storage.estimate()` is not available in all browsers**, in which case the
  storage figures read "not reported" rather than showing a guess.
- **Safari can evict service-worker caches after weeks of non-use.** Run the readiness check
  again if the app has been idle for a long time before a voyage.
- **WebGL may be unavailable** in a locked-down configuration. The app falls back to a Canvas
  2D renderer that draws the same coastline, vessels under sail, gunnery, fires, the
  destruction of *Achille*, tracks and position, from the same shared effect functions — but
  at a fraction of the particle count, because each one there is a separate 2D path rather
  than a batched sprite. Powder smoke in particular is thinner and shorter-lived. The
  diagnostics screen says which backend is active.
- **Automated tests cannot fully substitute for a physical iPhone.** What still needs
  hands-on confirmation is listed in [`IPHONE_ACCEPTANCE.md`](IPHONE_ACCEPTANCE.md) and in
  the checklist.

---

## Documentation

| File | Contents |
| --- | --- |
| [`CHECKLIST.md`](CHECKLIST.md) | The full implementation checklist with honest per-item status. |
| [`HISTORICAL_METHODOLOGY.md`](HISTORICAL_METHODOLOGY.md) | How the reconstruction was produced and where its limits are. |
| [`SOURCES.md`](SOURCES.md) | Every historical, geographic, media and technical source. |
| [`LICENSES.md`](LICENSES.md) | Licence obligations for data, code and dependencies. |
| [`PRIVACY.md`](PRIVACY.md) | What the app does with your position. (Nothing.) |
| [`CHANGELOG.md`](CHANGELOG.md) | Release history. |
| [`IPHONE_ACCEPTANCE.md`](IPHONE_ACCEPTANCE.md) | Step-by-step physical-device test plan. |
| [`INSTALL.md`](INSTALL.md) | How to deploy it and install it on an iPhone or an Android phone. |

---

## Author

Written by Alex Kent.

---

## Licence

Code and original artwork: MIT, see [`LICENSE`](LICENSE). Data carries its own licences —
see [`LICENSES.md`](LICENSES.md). Geographic data is © OpenStreetMap contributors under the
ODbL; Wikipedia-derived text is CC BY-SA 4.0 and is attributed with page and revision
identifiers in the app.
