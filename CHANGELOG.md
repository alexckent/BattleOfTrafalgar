# Changelog

All notable changes to this project are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [semantic versioning](https://semver.org/spec/v2.0.0.html).

The **historical data version** is tracked separately from the application version and is
declared in `data/curated/battle.json`. Both are shown on the welcome screen and in the
Credits and Offline readiness screens.

---

## [Unreleased]

Historical data version 1.1.0 — the position reconstruction changed materially.

### Changed — the reconstruction

- **Hulls point where they are going.** Heading was produced by the formation model
  independently of the position the speed governor actually settled on, so a third of all
  moving legs had the hull more than 45° off its own track and some ships sailed
  stern-first. Heading is now derived from the leg the vessel actually makes; every moving
  leg is within 7° of its course made good. A vessel moving less than 150 m between
  keyframes — dismasted, immobilised or becalmed — keeps her heading, because a hulk really
  does lie where the sea leaves it.
- **The engagement list is now used as positional evidence.** Two ships recorded as engaged
  at Trafalgar were a few hundred yards apart; the model ignored that, and could leave a
  documented pair four or five kilometres apart, firing broadsides into open water. Desired
  positions are relaxed toward each documented pairing before the speed governor runs,
  starting forty minutes before the action. Documented opponents are now within 1.2 km of
  each other for 78% of engagement-minutes, against 62% before.
- **Gunfire is not drawn at a ship that is not there.** Where the reconstruction still
  places a documented pair beyond the range of aimed fire, no broadside is drawn: full
  weight within 500 m, tapering to nothing at 1 200 m. The engagement remains in the ship
  record and the dispatches, which is where the evidence lives.

### Added — interface

- **Choosing a ship follows her**, and the vessel the camera is holding is drawn with a
  second, wider ring, so it is clear which one the chart is moving for.
- **Your position is shown only when there is one.** With location refused the panel had
  nothing to say and took the ship record's space to say it.
- The strip at the foot of the chart is one fixed-width line — it used to grow and shrink
  as the clock ticked — and the hint is a nudging chevron rather than four words. The
  duplicate Offline pill beside the ☰ button is gone; the strip already says it.
- The rotate suggestion is quieter: a small phone icon that turns on its side, and three
  words.

- **Three view modes.** *Fit to battle* (the default) re-frames the whole action every few
  seconds; *Fixed* never moves the chart; *Show action* closes in on the ships each new
  dispatch names. A pan, pinch or zoom always takes precedence, and automatic movement
  stands off for six seconds before resuming.
- **A ☰ menu**, replacing the row of icon buttons: view mode, orientation, fit, find me,
  events, pin, and every screen. Playback speed is now a dropdown rather than seven buttons.
- **A fleet-strength overlay** counting both sides at the displayed moment — fighting,
  crippled, struck or taken, sunk or blown up, and prizes held. Ships of the line only, each
  counted under the flag she began the day under.
- **A burning ship is now drawn as one**, from a shared, deterministic fire model: a
  flickering pool of flame, a wind-borne column of black smoke, and a glow on the water,
  fading up over four minutes as the fire takes hold. It is a pure function of the
  timestamp, like every other effect here, and both rendering backends draw it. Under
  reduced motion it burns without flickering.
- **Trackpad pinch** zooms about the pointer, alongside the existing touch pinch, drag,
  double-tap and wheel.

### Changed — the reconstruction, again

- **The British columns exist from first light.** Every ship interpolated from one shared
  column-start point, so at 05:30 the whole fleet stood on a single mark — 286 overlapping
  pairs — and the two columns lay through one another until after six. Each ship now holds
  her station astern of her leader for the whole approach, at an interval closing from about
  two and a half cables at dawn to under two at contact. The frigates and small craft start
  spread out rather than piled on one anchor point.
- **No two hulls occupy the same water.** A final repulsion pass parts anything closer than
  two half-lengths plus a margin, using the renderer's own hull sizes. The exceptions are the
  pairs documented as physically in contact — Victory/Redoutable/Téméraire/Fougueux locked
  together, Algésiras foul of Tonnant's rigging, Aigle aboard Bellerophon and then boarded
  from Defiance — now marked `locked` in the engagement data. `validate-data.mjs` fails the
  build if any other pair overlaps.
- The declared theatre radius goes from 24 km to 26 km, because it is defined as enclosing
  every reconstructed position and the tail of Collingwood's column at dawn is now further
  astern.

### Added — history

- **Dumanoir's van now wears round.** The four ships of the van stood north-east all
  afternoon and then, in the reconstruction, simply flipped to south-west at a quarter to
  four. The documented manoeuvre in between was missing: they wore at about two o'clock and
  came down towards the fighting on the disengaged side before hauling off. That leg is now
  a marked event of its own, which is also the manoeuvre Dumanoir was court-martialled over.
- **Departure bearings are data, not a rule in the build script.** Each is recorded beside
  the manoeuvre it belongs to with its own note, sources and confidence, and a ship may now
  be given several legs in order rather than one bearing for the rest of the day.

- **James "Jack" Spratt of Defiance**, who swam to Aigle with his cutlass between his teeth
  when no boat could be got across, is now in the dispatch feed. The boarding and capture of
  Aigle are documented; the manner of his crossing rests largely on his own later account and
  the standard secondary histories that repeat it, so it is recorded as a high-confidence
  reconstruction and says so in its own detail text.

### Changed — the way in

- **One button on the welcome screen.** *Explore without GPS* and *Enable compass* are gone.
  Pressing GO asks the browser for a position: if it is granted the chart carries your
  vessel, and if it is refused the battle plays exactly the same. There was never a second
  path, only a second button that claimed there was. Compass permission is now requested at
  the moment Compass Up is chosen, which is the only moment it is any use.
- The application is credited to **Alex Kent** on the welcome screen and in Credits.

### Changed — pacing, panels and defaults

- **Show action now follows the ships, not just the dispatch.** Re-framing once when a
  dispatch was passed left the ships it named sailing out of the frame within seconds at
  speed, leaving nothing but sea. The camera keeps them in view continuously, pads the frame
  to a minimum span so an alongside pair does not fill the screen edge to edge, and falls
  back to the whole action when a dispatch names nobody who can be placed.
- **Dynamic playback, and the new default.** The morning is six hours of two fleets creeping
  towards each other; the battle is five hours of everything at once. Dynamic runs the
  approach at 300× and drops to 120× the moment the first shots are fired — read from the
  timeline, so correcting the event corrects the playback. Choosing a fixed speed hands
  control back. The default fixed speed is now 300× rather than 60×.
- **Fleet strength is shown by default**, at the head of the side panel above the Battle
  Dispatches and Ship tabs, rather than floating over the chart.
- **Dispatches are newest first.** At speed the feed fills faster than it can be read, and
  the newest item should not have to be chased to the foot of a growing list.
- **The compass rose and the scale bar are off by default.** Both remain in Settings, and
  the chart starts clear.
- **One sound switch, not two.** `Enable sound` and `Muted` were four states for a thing
  with two; there is now a single *Play sounds*, on by default, and a mute button on the
  control bar.
- **Fit battle is gone from the menu**, superseded by the view modes it duplicated.

### Changed — controls

- **The timeline bar now appears only when it is asked for.** It starts out of the way;
  tapping the *tap to show controls* strip brings it up, and touching the chart — pan,
  pinch, or a tap on a ship or open water — puts it away again. Moving the pointer over the
  chart no longer counts as activity, so the bar no longer pops up under the cursor. *Pin
  controls open* still overrides all of it.
- The bar carries the transport, the scrubber, the zoom and the view mode, and nothing else:
  the ☰ button on it was a duplicate of the one in the corner, and the speed was written out
  beside the dropdown that already showed it. Only the reverse indicator remains, and only
  while playing backwards.
- **Loop at the end of the battle**, on by default: playback runs round from nightfall to
  first light rather than stopping, wrapping by the overshoot so the loop is as
  frame-rate-independent as the rest of the clock. Reverse playback wraps the other way.

### Fixed

- **One finger stopped zooming the chart.** A touch that ended outside the chart — over the
  control bar or the panel — or that was cut short by a system gesture or the app being
  backgrounded delivered no `pointerup` to the chart, and that finger stayed in the book for
  ever. The next single finger was then counted as the *second* one, so a one-finger drag
  zoomed. Releases are now caught at the window, and the book is emptied whenever the page is
  hidden or loses focus.
- **Sound works in the installed iOS app.** iOS will not let a page make a sound until the
  user has touched it, and never relents afterwards: a context created outside a gesture
  stays suspended for good. Sound used to be off until you ticked a box, which was itself the
  gesture; now that it is on by default the engine is unlocked on the first touch or keypress,
  and on the GO button.
- **Gunfire is limited to what you can see.** A ship off the edge of the chart is silent
  rather than faint — zoomed in on one duel, the rest of a five-hour fleet action was
  drowning it.
- **The ☰ menu opens over the panel in portrait.** It was rendered inside the chart pane,
  which clips its contents, so on a tall screen it was cut off at the panel and looked as
  though it were behind it. It is now fixed to the window.
- **The chart reaches the bottom of the screen in portrait.** A closed panel still carried
  the top safe-area inset as padding, and with `box-sizing: border-box` that padding is a
  floor: a notched phone kept a strip of panel the height of the status bar along the bottom.
- **Ships stacked on top of one another can all be selected.** Tapping the same place again
  works down through the stack, so a hulk lying under her captor is reachable.
- **A zoom no longer stops the chart following a ship.** Pinching in on the vessel you are
  following is the obvious thing to do, and it used to throw the follow away; only dragging
  the chart says "look somewhere else" now.
- **A changed default now reaches people who have used the app before.** Settings were
  persisted whole, so the defaults in force the first time anything was touched were frozen
  into that device's storage and no later change of default could ever reach it. Fleet
  strength was the case that showed it up: shipped off, changed to on, and still off for
  everyone who had already been here. Only settings the user has actually changed are stored
  now, so an untouched one follows the default for ever — and a system preference such as
  reduced motion keeps tracking the system instead of being frozen at whatever it was. The
  storage key moves to `v2`; version 1's *preferences* are carried over, because they record
  real decisions, and its settings are discarded, because they cannot be told apart from old
  defaults.
- **The flame bed follows the hull.** `fireFor` produces offsets along and across the ship,
  but both renderers were adding them straight into world coordinates, so Achille — heading
  about 080° throughout her fire — burned across her own beam.
- **The zoom buttons count as a camera gesture.** Only pan, pinch, wheel and double-tap
  recorded one, so in Fit to battle mode the automatic camera could undo a button zoom on
  its next tick instead of standing off for six seconds.
- **Show action no longer skips a dispatch it could not act on.** The dispatch was marked as
  focused before the guard that suppresses automatic movement, so one reached during the
  gesture stand-off was treated as already shown and the mode sat idle until the next one.
- **The chart drew nothing under the development server.** Every renderer instance now gets
  its own canvas element. Pixi loses the WebGL context of the canvas it is given when it is
  destroyed, and a lost context cannot be re-acquired on the same element, so React
  StrictMode's development double-mount left the surviving renderer holding a dead context.
  It failed later, mid-frame, as `shaderSource … parameter 1 is not of type 'WebGLShader'`,
  and the chart showed "The chart renderer stopped with an error". The same hazard applied
  to any change of dataset or projection in a production build.
- **A renderer that fails mid-frame now falls back to Canvas 2D** on a fresh canvas instead
  of stopping the chart. The banner is shown only if that also fails, and it now names the
  underlying error.
- **Each deployment gets its own service-worker cache**, named with a fingerprint derived
  from the file digests rather than the package version alone. Two deployments sharing a
  version previously shared a cache, so an installing worker overwrote the live package
  file by file and a single late failure deleted the cache the running app was served from.
- **The offline readiness check reads Cache Storage directly**, never the network. A
  `fetch` — even with `force-cache` — could fall through to the network for an evicted
  file, so the digest matched and the screen reported a complete package that was not on
  the device.
- **A service-worker update already waiting at start-up is now surfaced.** No `updatefound`
  fires for an update downloaded during an earlier visit, so the readiness screen never
  offered the switch and the downloaded package went unused.
- **Compass mode no longer removes the listener it just attached.** The effect returned
  `stop` as its cleanup, which ran when `enabled` flipped true — breaking the browsers that
  attach synchronously, and the flow where permission was granted on the welcome screen.
- **Following a ship uses the interpolated position**, not the last keyframe reached.
  Keyframes are 10–15 minutes apart, so the chart lagged astern of the followed vessel and
  jumped forward each time one was passed.
- **Place labels and the scale bar track the camera.** They are positioned from a camera
  that lives in a ref and is mutated by the animation loop, so they previously froze during
  pan, pinch, zoom and rotation until an unrelated re-render.

### Added

- **The Diagnostics screen is reachable**, from a labelled button in Settings. It was
  implemented but nothing ever opened it. It now updates live, shows timestamps and stack
  traces, and remains copyable to the clipboard. Nothing in it is transmitted.
- Errors are mirrored to the browser console as well as the in-app log, and uncaught errors
  and unhandled promise rejections are captured into it.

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
