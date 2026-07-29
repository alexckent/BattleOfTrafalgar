# Master implementation checklist

**Status markers**

| Marker | Meaning |
| --- | --- |
| `[ ]` | Not started or not implemented |
| 🟠 | Partially implemented |
| 🧪 | Implemented but not yet successfully tested |
| ⚠️ | Blocked or limited by a documented platform constraint |
| ❌ | Attempted but not completed |
| ✅ | Fully implemented, tested and verified |

Any item not marked ✅ carries a short explanation directly underneath it.

---

## ⚠️ Overall status: NOT COMPLETE

The application is built, tested and deployable, and the great majority of items are ✅.
It is **not** complete, because:

- Section **AB** describes a physical-iPhone acceptance plan. The plan itself is written and
  complete, but **it has not been executed on hardware**. Nobody has run this on an iPhone
  12 Pro Max, aboard a ship, in daylight, in Airplane Mode.
- A small number of items in sections **W** (performance on the target device) and **T**
  (audible sound output) cannot be verified in a headless Linux container and are marked ⚠️
  or 🧪 accordingly.

Those items are listed in full in the "Outstanding items" summary at the end of this file.

Verified figures at the time of writing: **396 unit and integration tests pass** — three
consecutive full runs, after a flaky renderer test was given headroom below Vitest's own
timeout — **126 end-to-end tests are defined** across the iPhone 12 Pro Max landscape and portrait
profiles; the final changed-surface browser batches pass **38 of 38** checks. **2 689
data-validation checks pass**, lint and strict type-checking are clean, the production build
succeeds, the offline verification passes 41 of 41 checks, and the package is **8.34 MB**
against a 30 MB budget.

> **These figures are from this working tree, not from the deployed site.** A reviewer found
> the public deployment still serving 1.1.0 while the repository was at 1.1.1. Publishing is
> a manual upload outside this repository, so nothing here can assert what is live: check the
> version on the Diagnostics screen of the site itself.

> **On these figures.** An external review found the numbers in this paragraph stale — this
> file said 38 checks and 1.99 MB when the build passed 39 and measured 2.33 MB — and found
> several items below marked ✅ that were not implemented as described. Both are corrected
> here, and the items concerned are named in the review record at the end of this file.
> Figures in this document are only as good as the last run; they are not load-bearing, and
> the commands that produce them are in the README.

---

## A. Repository and architecture

✅ Create a complete Git repository containing all source code, assets, processed data, tests, documentation and build scripts.
✅ Use TypeScript with strict type checking enabled.
✅ Use React and Vite for the user interface and build system.
✅ Use PixiJS, or an equally capable locally bundled WebGL or Canvas renderer, for the animated map and ship rendering.
✅ Keep all application dependencies bundled locally. Do not use CDN-hosted scripts, stylesheets, fonts, maps or assets at runtime.
✅ Use a static architecture that requires no backend after deployment.
✅ Ensure the application can be hosted on any HTTPS static host, including GitHub Pages or Cloudflare Pages.
✅ Include a working production deployment configuration for GitHub Pages.
✅ Include a GitHub Actions workflow that installs dependencies, validates data, runs tests, builds the application and deploys the static output.
✅ Pin package versions with a committed lock file.
> `package-lock.json` is committed, every dependency in `package.json` is pinned to an exact version, and `npm ci` has been run successfully from the lock file in this working tree — 325 packages restored in 14 s. It also runs on every CI job.
✅ Configure ESLint, formatting, strict TypeScript checks and automated tests.
✅ Provide useful error boundaries so a rendering or data error produces an understandable screen rather than a blank application.
✅ Organise the project into clear modules for UI, mapping, timeline control, historical events, vessels, particles, GPS, sensors, offline storage and data importing.
🟠 Avoid giant components, uncontrolled global state and duplicated historical data.
> Global state is controlled and historical data is not duplicated — every fact has one home
> in `data/curated/` and is derived from there. The **components** half is not met and
> claiming it was, was wrong. `src/app/App.tsx` is about 1 400 lines with most of it in one
> `BattleApp`, and `src/components/Screens.tsx` about 900. One outright duplicate has
> been removed in this pass — `ShipPanel` was a 340-line second copy of the ship record that
> the application never rendered, kept alive only by the tests pointed at it, and is now the
> composition of `ShipList` and `ShipRecord` it always claimed to be — but `BattleApp` itself
> has not been broken up.
✅ Ensure simulation state is deterministic and serialisable.
✅ Add a documented seed for any pseudo-random visual effects so rewinding to the same moment reproduces the same scene.

## B. Target platform and layout

🧪 Optimise the primary experience for an iPhone 12 Pro Max in landscape orientation.
> Laid out and end-to-end tested at 926 × 428 CSS pixels with `deviceScaleFactor: 3` and touch enabled, which is the iPhone 12 Pro Max landscape profile. Not yet confirmed on the physical device — see section AB.
✅ Support portrait orientation with a usable responsive layout rather than showing a broken or cropped screen.
✅ Show a discreet rotate-device suggestion when landscape would materially improve the experience.
🧪 Use CSS safe-area insets so controls are not obscured by the notch, rounded corners or Home indicator.
> `env(safe-area-inset-*)` is applied to every edge-anchored element and `viewport-fit=cover` is set. A headless browser reports zero insets, so the padding is present but its effect cannot be observed until AB.11 is run on hardware.
🧪 Use the full available screen when launched as a Home Screen web app.
> `display: standalone`, `apple-mobile-web-app-capable` and a full-height layout are all configured. Standalone launch is an AB.1 item.
✅ Configure a web app manifest with an appropriate name, short name, icons, theme colour, background colour and standalone display mode.
✅ Supply properly sized local application icons, including maskable icons.
✅ Supply a local launch image or visually equivalent loading screen.
✅ Prevent accidental page scrolling, overscroll bounce and text selection while interacting with the map.
✅ Support touch, mouse and keyboard input so the application can also be tested on desktop.
✅ Use minimum touch targets of approximately 44 by 44 CSS pixels.
✅ Make the interface usable with one hand when the device is held in landscape.
⚠️ Ensure all important text remains legible in bright daylight.
> Designed for it — heavy weights, high contrast, a dedicated High-contrast mode and a colour-blind palette — and automated contrast checks pass. Genuine bright-daylight legibility can only be judged on a physical screen in direct sun (AB.10).

## C. Welcome and permission flow

✅ Present a polished opening screen with a prominent GO button.
✅ Explain in one concise paragraph that the application can show the user's live position and rotate with the vessel's movement.
✅ Request geolocation permission only after the user presses GO or another deliberate permission button.
✅ Request device orientation permission only from a deliberate user action where required by the browser.
✅ Do not request unrelated permissions.
✅ Include an Explore without GPS option.
✅ Allow the application to work fully in historical mode when location permission is denied.
✅ Allow compass permission to be declined without preventing course-up or north-up operation.
✅ Remember permission-related preferences locally without repeatedly nagging the user.
✅ Clearly explain how to re-enable permissions from iPhone settings if access was previously denied.
✅ Never send GPS coordinates, headings or movement history to a server.
✅ Include a concise local privacy statement confirming that location processing remains on the device.

## D. Offline PWA behaviour

✅ Implement a service worker that precaches the complete application shell.
✅ Precache all required JavaScript, CSS, map data, battle data, ship data, icons, flags, textures, fonts, sound effects and interface assets.
> Flags, textures and sounds are generated at runtime from bundled code rather than shipped as files, so there is nothing separate to precache; fonts are system fonts. Every file that does exist is precached and digest-verified.
✅ Ensure there are no runtime network dependencies after installation.
✅ Make the application start successfully while the iPhone is offline.
> Verified in an offline browser context; physical-device confirmation is AB.7.
✅ Make a cold offline launch work after the application has been closed.
> Verified as a brand-new page in an offline context; physical-device confirmation is AB.7.
✅ Provide a visible offline status indicator.
✅ Provide an Offline Readiness Check screen.
✅ Generate an asset manifest containing file names, byte sizes, versions and SHA-256 hashes.
✅ Verify all mandatory cached files against the asset manifest.
✅ Display the number of cached and verified files.
✅ Display the installed application and data version.
✅ Display the last successful offline verification date.
✅ Provide a Test Offline Mode instruction that tells the user to enable Airplane Mode, close the app and reopen it.
✅ Handle a missing or corrupt cache with a clear repair screen.
✅ Do not replace a working offline version until a new version has downloaded and passed integrity checks.
✅ Remove obsolete caches safely after successful activation of a replacement version.
✅ Feature-detect persistent storage support and request persistence where supported.
✅ Display estimated local storage usage where the browser provides it.
✅ Keep the core offline package below 30 MB where reasonably achievable.
> 8.34 MB, including 5.84 MB of locally bundled, historically sourced ship artwork.
✅ Keep the complete package, including optional sounds, below 75 MB.
> 8.34 MB; sound is synthesised and adds no bytes.
✅ Compress JSON, vectors, textures and audio appropriately.
✅ Include no analytics, telemetry, advertising or remote error reporting.

## E. Geographically accurate map

✅ Use real WGS84 longitude and latitude coordinates.
✅ Use a documented map projection and coordinate transformation.
✅ Render the real coastline of southern Cádiz province.
✅ Place Cádiz correctly on the coast.
✅ Place Cape Trafalgar correctly south-east of Cádiz on the same coastline.
✅ Place the battle theatre offshore, predominantly west to north-west of Cape Trafalgar.
✅ Do not place Cádiz and Cape Trafalgar on opposite sides of an invented sea channel.
✅ Do not label Cape Trafalgar as a landfall point unless a source specifically supports that description.
✅ Use a locally stored vector coastline rather than an AI-generated coastline.
✅ Prefer a suitably detailed Natural Earth dataset, a processed OpenStreetMap extract, or another properly licensed geographic dataset.
✅ Store the processed geographic data locally in GeoJSON, TopoJSON or another documented open format.
✅ Include geographic-data attribution in the application credits.
✅ If Natural Earth data is used, document its public-domain source.
> Natural Earth is not used; OpenStreetMap is, and is fully documented. The item is satisfied vacuously and the alternative is documented instead.
✅ If OpenStreetMap data is used, include the required OpenStreetMap and ODbL attribution.
✅ Do not download or depend on online map tiles at runtime.
✅ Give the map an original historical nautical-chart appearance without compromising geographic accuracy.
✅ Add a subtle latitude and longitude grid that can be toggled.
✅ Add a scale bar that updates as the map zoom changes.
✅ Add a compass rose that always indicates true north correctly after map rotation.
✅ Keep place-name labels upright when the underlying map rotates.
✅ Include a map legend that explains national affiliation, current control, damage status, flag state, uncertainty and modern cruise-ship position.
✅ Make the legend collapsible but always available through a clearly recognisable control.
✅ Do not display invented bathymetric soundings as though they were real survey data.
> No soundings or depth contours of any kind are drawn.
✅ If decorative chart markings are used, label them clearly as decorative.

## F. Map interaction

✅ Support smooth pinch-to-zoom.
✅ Support two-finger pan while zoomed.
✅ Support double-tap zoom.
✅ Provide visible plus and minus zoom controls while the main controls are visible.
✅ Set sensible minimum and maximum zoom levels.
✅ Prevent zooming so far out that the battle becomes unusably small.
✅ Allow sufficient zoom-in detail to inspect individual ships.
✅ Use level-of-detail rendering so labels and effects remain readable at different zoom levels.
✅ Avoid accidental ship selection during pinch or pan gestures.
✅ Allow a tap on empty water to clear the current ship selection.
✅ Provide a Fit Battle control.
✅ Provide a Find Me control.
✅ Provide a Follow My Ship mode.
✅ Provide a Follow Selected Historical Ship mode.
✅ Allow the user to leave follow mode by manually panning.
✅ Provide a clear control to return to the previous follow mode.
✅ Animate map recentering smoothly rather than jumping abruptly.
✅ Maintain the selected zoom level when changing map orientation modes where practical.

## G. Live cruise-ship position

✅ Use `navigator.geolocation.watchPosition` for live location updates.
✅ Request high-accuracy positions where supported.
✅ Display the user's current latitude and longitude.
✅ Display GPS accuracy in metres.
✅ Draw an accuracy circle around the cruise-ship marker.
✅ Display speed over ground in knots.
✅ Display course over ground in degrees.
✅ Display distance from Cape Trafalgar.
✅ Display distance from the centre of the defined battle theatre.
✅ Display whether the user is outside, approaching or inside the battle theatre.
✅ Create a documented battle-theatre geofence based on geographic rather than screen coordinates.
✅ Show a prominent but non-intrusive notification when the cruise ship first enters the battle theatre.
✅ Keep the modern cruise-ship marker visually distinct from all historical vessels.
✅ Render a short optional track of the user's recent movement.
✅ Allow the movement track to be cleared.
✅ Keep the movement track exclusively on the device.
✅ Stop retaining old GPS points beyond a documented local limit.
> 600 points, documented in `PRIVACY.md` and asserted by a test.
✅ Handle missing, stale or inaccurate GPS readings gracefully.
✅ Display the age of the most recent position fix.
✅ Do not silently present a stale position as live.
✅ Provide a built-in simulated cruise route for testing without travelling to Spain.
✅ Allow the simulated route to be enabled only from a clearly labelled developer or demonstration setting.
✅ Make simulated GPS visually distinguishable from real GPS.

## H. Orientation and compass behaviour

✅ Provide North Up, Course Up, Compass Up and Free Rotation modes.
✅ Make Course Up the preferred live-vessel mode when reliable movement data is available.
✅ Use GPS course over ground when the browser supplies a reliable heading.
✅ Calculate a fallback course from successive GPS positions when appropriate.
✅ Do not calculate course from tiny movements within the GPS accuracy radius.
✅ Use a sensible minimum speed threshold before trusting course over ground.
✅ Smooth course changes to avoid jitter.
✅ Correctly interpolate headings across the 0 degree and 360 degree boundary.
✅ Support DeviceOrientationEvent compass input when permission is granted.
✅ Show a warning that a phone compass may be unreliable near large steel structures.
✅ Display whether the current orientation is based on GPS course, calculated course, phone compass or manual rotation.
✅ Show a confidence or quality indicator for the active heading source.
✅ Fall back safely to North Up when no reliable heading source exists.
✅ Keep the cruise ship's own icon pointing in its actual course direction.
✅ Rotate the map around the user's position when Follow My Ship and Course Up are both active.
✅ Ensure the historical fleet orientation remains geographically correct regardless of screen rotation.
✅ Allow the user to tap the compass to return to North Up.
✅ Allow the user to long-press or use a menu to select the orientation mode.
> A menu is provided. A long-press gesture was deliberately not added: it conflicts with the pan gesture on the chart and offers nothing the menu does not.

## I. Historical research and source hierarchy

✅ Create a documented source hierarchy.
✅ Treat contemporary records, recognised archives and specialist maritime museums as higher authority than unsourced web summaries.
✅ Use the Wikipedia Battle of Trafalgar order-of-battle page as an initial structured list of participating ships.
✅ Download required Wikipedia information through a supported MediaWiki API rather than manually scraping rendered pages.
✅ Download Wikidata identifiers and useful structured metadata where available.
✅ Use a descriptive API User-Agent.
✅ Cache raw source responses at build time.
✅ Store processed, application-ready data locally.
✅ Record the page title, page ID, revision ID, retrieval date, source project and licence for every imported Wikipedia article.
✅ Record author and licence information for every imported Wikimedia Commons asset.
> Twelve reviewed public-domain ship drawings and paintings are imported through the
> Commons `imageinfo` API. Each processed ship record carries the file title, Commons page
> id, creator, date, retrieval date, source page, rights basis and licence URL; the raw API
> response is cached, validation enforces the records and local files, and the Credits screen
> lists every work.
✅ Include Wikimedia attribution in a dedicated Credits and Sources screen.
✅ Include an in-app source link or citation list for each ship.
✅ Do not require Wikipedia or Wikimedia network access while the app is running.
✅ Do not reproduce entire Wikipedia articles unnecessarily.
✅ Use concise factual summaries and properly attributed short extracts.
✅ Cross-check critical values such as ship counts, national affiliation, gun count, commander, casualties, capture and fate.
✅ Represent conflicting sourced values as ranges or documented disputes.
✅ Use `Unknown` or `Not established` where reliable information cannot be found.
✅ Never invent missing commanders, casualties, positions, times, ownership or fates.
✅ Create `HISTORICAL_METHODOLOGY.md` explaining how the reconstruction was produced.
✅ Create `SOURCES.md` listing all historical, geographic, media and technical sources.
✅ Give every important event a source array and confidence rating.
✅ Give every ship-track keyframe a source array and confidence rating.
✅ Preserve accents and historically correct ship names.
✅ Distinguish between a historical ship's battle-time nation and any later captor or owner.

## J. Fleet and ship database

✅ Include all 27 British ships of the line.
✅ Include all 18 French ships of the line.
✅ Include all 15 Spanish ships of the line.
✅ Add an automated validation test that exactly 60 ships of the line are present.
✅ Add support vessels where reliable information is available.
> 13: four British frigates, a schooner, a cutter, five French frigates, two French brigs.
✅ Clearly distinguish ships of the line, frigates, brigs, schooners, cutters and other vessels.
✅ Do not state that 27 ships were the total number of vessels in the British fleet.
✅ Store a stable unique identifier for every vessel.
✅ Store the vessel's display name.
✅ Store alternative spellings and disambiguation names where relevant.
✅ Store nationality at the beginning of the battle.
✅ Store fleet, division and initial order where known.
✅ Store ship type, rate and number of decks.
✅ Store nominal gun count and any sourced alternative count.
> The nominal rating and the mounted artillery count are stored separately because they were not equivalent concepts in 1805. Credible alternative or mounted totals have been located for many Trafalgar vessels, including exact 1805 configurations for a substantial proportion of the Franco-Spanish fleet. Each configuration records its effective date, component armament, counting scope, source and confidence. Where credible sources conflict, all reported totals are retained rather than forcing a single unsupported value. Three French-service vessels currently lack a dependable ship-specific 1805 mounted total and are explicitly marked as unestablished rather than left silently empty.
✅ Store commander and senior flag officers aboard.
✅ Store crew complement where reliably sourced.
✅ Store killed, wounded and total casualties where reliably sourced.
✅ Store launch year.
✅ Store ship class and place of construction where available.
✅ Store battle damage.
✅ Store whether the ship struck its colours.
✅ Store capture time or approximate capture period where known.
✅ Store captor or controlling force after capture.
✅ Store whether the vessel escaped, was disabled, captured, recaptured, burned, exploded, sank, foundered, was wrecked or was later broken up.
✅ Store immediate post-battle fate separately from final historical fate.
✅ Store present-day status.
✅ Store modern owner or custodian only when the vessel or a recognised surviving structure still exists and the information is reliably sourced.
✅ Do not invent modern ownership for vessels that no longer exist.
✅ Store source citations for every significant data field.
✅ Store uncertainty or confidence for disputed data.
✅ Validate that every simulated ship refers to an existing ship database entry.
✅ Validate that every event refers only to existing ship identifiers.

## K. Historically accurate battle baseline

✅ State clearly that Britain, France and Spain were involved.
✅ Show 27 British ships of the line against 33 Combined Fleet ships of the line.
✅ Show that the Combined Fleet contained 18 French and 15 Spanish ships of the line.
✅ Identify Nelson correctly as Vice-Admiral Lord Nelson.
✅ Identify Cuthbert Collingwood correctly as Vice-Admiral of the Blue at Trafalgar.
✅ Show Victory leading Nelson's weather column.
✅ Show Royal Sovereign leading Collingwood's lee column.
✅ Show that the British approached in two principal columns.
✅ Show the Combined Fleet as an irregular and straggling line rather than a geometrically perfect formation.
✅ Show the Combined Fleet turning and proceeding generally northwards towards Cádiz after Villeneuve's order to wear.
✅ Show the British bearing down from the west or westward side of the Combined Fleet.
✅ Show the British crossing and breaking the Combined Fleet's line.
✅ Show Royal Sovereign breaking the line before Victory.
✅ Do not present Victory as the first British ship to break the line.
✅ Model the wind as very light or near calm rather than a moderate breeze.
✅ Use a sourced west or west-north-west wind direction unless better evidence justifies a qualified alternative.
✅ Represent the heavy westerly swell where appropriate.
> Recorded in the battle metadata, shown in the app, and used to drive the sea ambience. It is not drawn as animated wave geometry on a top-down chart, where it would obscure the vessels.
✅ Ensure the British approach is physically consistent with the wind direction.
✅ Do not depict the British fleet beating directly to windward during its final approach.
✅ Use an historically defensible dawn sighting time around first light.
✅ Include Nelson's early signal to form two columns at an appropriately sourced time near 06:10.
✅ Include the first firing around 11:45 to noon with an uncertainty range where needed.
✅ Include Royal Sovereign's line-breaking event at a properly sourced approximate time.
✅ Include Victory's later line-breaking event at a properly sourced approximate time.
✅ Include Nelson being shot at approximately 13:15 with source and confidence metadata.
✅ Include Bucentaure striking at approximately 14:15 with source and confidence metadata.
✅ Do not portray Bucentaure's surrender as a fleet-wide Combined Fleet surrender.
✅ Include Nelson's death at approximately 16:30.
✅ Continue the action until fighting and organised movement had substantially ended around 17:00 to 17:30.
✅ Include Dumanoir's van withdrawing or escaping where supported.
✅ Do not claim the entire battle ended at 16:00.
✅ Include Achille's fire, explosion and sinking at the historically appropriate point.
> Previously overclaimed. The record applied `exploded` and `sunk` at the same timestamp and
> the renderer struck her from the chart on the instant, so what was actually shown was a
> ship vanishing between two frames. The explosion at 17:30 and the sinking are now separate
> records, and the wreck stays on the chart through the magazine flash, the fireball, the
> shock ring, the spars coming down and several minutes of burning and settling.
🟠 Represent the storm and post-battle losses as a separate optional aftermath sequence rather than confusing them with the main engagement.
> The **separation** is done and is the part that matters historically: aftermath events are
> stored apart in `timeline.aftermathEvents`, are excluded from the battle timeline, each
> vessel's record separates its immediate post-battle fate from its final campaign fate, and
> a test asserts that only the French *Achille* is sunk within the battle sequence. There is
> no playable aftermath **sequence**, and calling this ✅ claimed one. There is no
> reconstruction of where any vessel was during the gale — no tracks exist for 22–28 October
> — so a playable aftermath would have to invent the positions it drew, which is the one
> thing this project does not do.
✅ Mark uncertain times as approximate.
✅ Never imply that the exact GPS position of every vessel at every minute is known.

## L. Reconstruction and uncertainty model

✅ Build the battle as a curated historical reconstruction, not an unsourced free-running combat game.
✅ Use geographic keyframes for vessel position and heading.
✅ Interpolate smoothly between keyframes.
✅ Store uncertainty radius or uncertainty geometry for approximate positions.
✅ Assign each keyframe a confidence value such as documented, high-confidence reconstruction, approximate or disputed.
✅ Display uncertainty visually through optional translucent corridors or position halos.
✅ Include a toggle to show or hide uncertainty overlays.
✅ Explain the uncertainty system in the Help screen.
✅ Use known fleet order and engagement relationships to constrain ship movement.
✅ Prevent ships from crossing land.
✅ Prevent impossible teleportation between keyframes.
✅ Validate speed between keyframes against plausible sailing speeds.
✅ Flag implausible keyframe transitions during data validation.
✅ Keep historical outcomes fixed.
✅ Do not allow random simulation behaviour to alter who was captured, sunk or escaped.
✅ Use deterministic visual randomness only for effects such as smoke shape, splash placement and small sail movement.
✅ Make timeline state reproducible at any timestamp.
✅ Ensure jumping backwards reconstructs the correct earlier ownership, flag, damage and message state.

## M. Playback and timeline controls

✅ Provide a prominent GO button on the opening screen.
✅ Provide Play and Resume controls.
✅ Provide Pause.
✅ Provide Reset to the start of the historical sequence.
🟠 Ask for confirmation before reset only when the user has materially changed settings or annotations.
> Reset never asks. The application has no annotations, and settings are not touched by reset — so under the item's own condition there is nothing that would warrant a confirmation, and adding one unconditionally would be worse. The conditional logic itself is not implemented, so this is not marked complete.
✅ Provide speeds of 1x, 5x, 10x, 30x, 60x and 120x.
✅ Provide at least one faster overview speed.
> 300×.
✅ Display the selected playback speed clearly.
✅ Allow the speed to be changed while playing.
✅ Provide continuous reverse playback at useful reverse speeds.
✅ Clearly distinguish reverse playback from forward playback.
✅ Provide a draggable timeline scrubber.
✅ Allow precise forward and backward scrubbing.
✅ Update the map continuously while the scrubber is dragged, subject to performance.
✅ Provide small backward and forward step buttons.
✅ Provide larger jump controls, such as ten historical minutes.
✅ Support swiping horizontally over the timeline to move through time.
✅ Support mouse-wheel or trackpad timeline movement on desktop without interfering with map zoom.
✅ Display historical date and time.
✅ Display whether the shown time is exact, approximate or a reconstructed interval.
✅ Display named event markers on the timeline.
✅ Include markers for fleet sighting, two-column signal, first firing, Royal Sovereign breaking the line, Victory breaking the line, Nelson being shot, Bucentaure striking, Nelson's death, Achille's loss and the withdrawal of the surviving van.
✅ Allow tapping a timeline marker to jump to that event.
✅ Provide a list of major events for direct navigation.
✅ Preserve deterministic state after repeated forward and backward scrubbing.
✅ Do not duplicate capture, damage or dispatch events after rewinding and replaying.
✅ Maintain an internal event-sourced model or equivalent checkpoint system that makes reverse navigation reliable.
✅ Include a clear paused indicator even when the main controls have hidden.
✅ Include a clear reverse-play indicator.
✅ Use `requestAnimationFrame` for visual playback.
✅ Keep historical simulation time independent of frame rate.
✅ Prevent a slow frame from altering the sequence or final state.

## N. Auto-hiding interface

✅ Hide the main controls after approximately four seconds without touch, mouse or keyboard interaction.
✅ Use a smooth, short fade rather than an abrupt disappearance.
✅ Reveal controls when the user taps an unoccupied part of the screen.
✅ Reveal controls on keyboard input or pointer movement on desktop.
✅ Do not hide controls while the user is dragging the timeline.
✅ Do not hide controls while the user is manipulating a slider.
✅ Do not hide controls while a menu is open.
> Opening the orientation menu is an interaction, which reveals the controls and restarts the timer; the menu closes on the next pointer-down anywhere, so it cannot outlive the controls.
✅ Do not hide controls while the user is actively zooming or panning.
✅ Do not hide the collapsible right panel while the user is interacting with it.
✅ Allow the user to pin controls open.
✅ Provide a setting for the auto-hide delay.
✅ Keep only a minimal unobtrusive status HUD visible when controls are hidden.
✅ Include the current historical time in the minimal HUD.
✅ Include playback state in the minimal HUD.
✅ Include a subtle GPS quality indication in the minimal HUD when location mode is active.
✅ Ensure the user always knows how to reveal the controls.
✅ Do not let invisible controls continue intercepting touches.

## O. Ship rendering and visual identity

✅ Create original vector or procedurally rendered ship-of-the-line assets.
✅ Do not use proprietary game artwork.
✅ Make first-rate, second-rate and third-rate silhouettes visibly distinguishable at close zoom.
✅ Provide national visual distinctions without relying exclusively on colour.
✅ Render British, French and Spanish vessels distinctly.
✅ Display each vessel's current ensign or colour state.
✅ Use historically appropriate 1805 naval flags or ensigns.
✅ Source and license historical flag artwork properly.
> The ensigns are original vector renderings of the published 1801 British, 1794 French and 1785 Spanish specifications. No third-party flag image is bundled, so there is no third-party licence; the basis of each is recorded in `src/render/shipArt.ts` and in `LICENSES.md`.
✅ Ensure flags remain readable at useful zoom levels.
✅ Use simplified flag badges at lower zoom levels.
✅ Show a ship's name at close zoom.
✅ Prioritise labels for selected and historically important ships.
✅ Avoid unreadable label overlap.
✅ Keep ship labels upright when the map rotates.
✅ Show vessel heading accurately.
✅ Show wake intensity relative to movement speed.
✅ Use subtle sail movement rather than exaggerated animation.
> Previously overclaimed: there were no sails at all, only hulls, deck lines and mast dots,
> so there was nothing to move subtly or otherwise. Vessels now cross yards and set canvas,
> generated parametrically from their own rate and rig in `src/render/shipArt.ts`, bellying
> to leeward of the documented wind; a ship under fighting sail shows her course yards bare,
> as these ships went into action.
✅ Visually represent mast loss and major sail damage.
> Masts are struck as documented damage events take them. Canvas is taken in as a vessel is
> knocked about and comes off her entirely when she is dismasted, taken, or destroyed.
✅ Visually represent ships that are dead in the water.
✅ Visually distinguish struck colours from captured control.
✅ Keep the original national identity visible after capture.

## P. Ownership, control, colours and status

✅ Implement operational states for active, engaged, damaged, heavily damaged, disabled, dismasted, on fire, colours struck, captured, escaped, withdrawing, sinking, sunk and exploded.
✅ Give every status a documented visual treatment.
✅ Change a disabled ship to an amber or clearly degraded status colour.
✅ Change a sinking or sunk ship to a dark charcoal or black treatment.
✅ Change a captured ship's main control colour to that of the captor.
✅ Retain an outline, stripe or other indicator showing the captured ship's original nation.
✅ Show a capture icon as well as changing colour.
✅ Never rely on colour alone to communicate status.
✅ Show the current controlling nation in the ship information panel.
✅ Show the ship's original nation separately.
✅ Show which ensign or colours the vessel is currently flying.
✅ Support a state in which the original colours have been struck and no replacement ensign is yet documented.
✅ Do not automatically show a British ensign at the instant a French or Spanish vessel strikes.
✅ Change the displayed flag only when the event data supports that state.
✅ Mark inferred flag changes as reconstructed.
✅ Provide a persistent accessible legend for nationality, control and status colours.
✅ Include a colour-blind-friendly palette mode.
✅ Include high-contrast status symbols and line patterns.
✅ Announce significant state changes in the battle dispatch feed.

## Q. Ship selection and information

✅ Allow every historical ship to be selected by tapping it.
✅ Increase the touch hit area without visually enlarging the ship.
✅ Clearly highlight the selected ship.
✅ Draw the selected ship's past track up to the current time.
✅ Optionally draw its projected reconstructed track after the current time with a different style.
✅ Allow the projected future track to be disabled.
✅ Open a ship-information view when a ship is selected.
✅ Integrate ship information into the right-hand panel through a dedicated Ship tab.
✅ Display the ship's name prominently.
✅ Display nationality at the battle's start.
✅ Display current control or ownership at the selected historical time.
✅ Display current ensign or colours.
✅ Display operational status.
✅ Display ship type, rate, decks and guns.
✅ Display commander and flag officers aboard.
✅ Display crew complement.
✅ Display casualties where sourced.
✅ Display current damage at the selected point in the timeline.
✅ Display capture, surrender or sinking details.
✅ Display immediate post-battle fate.
✅ Display final historical fate.
✅ Display present-day status.
✅ Display modern owner or custodian only where relevant and sourced.
✅ Display data confidence and uncertainty.
✅ Display sources and attribution.
✅ Make source references tappable while online but keep citation text readable offline.
✅ Provide Previous Ship and Next Ship controls.
✅ Provide a search field for locating ships by name.
✅ Provide filters by British, French and Spanish nationality.
✅ Provide filters by active, damaged, disabled, captured, sunk and escaped status.
✅ Allow the selected ship to be followed automatically.
✅ Allow the information panel to remain open without preventing map interaction.

## R. Battle dispatch feed

✅ Place the panel on the right in landscape mode.
✅ Make the panel collapsible with a visible handle and button.
✅ Support swipe-to-collapse and swipe-to-open.
> Previously refused, on the grounds that a swipe would collide with the feed's own scrolling. It does not have to: the gesture only starts when the content under the finger is already at its top, which is how every sheet on the platform behaves, and in landscape it runs across the scroll axis entirely. The panel takes a downward swipe in portrait and a rightward one in landscape, where it is docked against the right-hand edge — `useSwipeToDismiss` in `src/app/hooks.ts`, attached in `src/app/App.tsx`, 13 unit tests. The handle remains, and at full height in portrait it is now placed below the safe-area inset, where a thumb can reach it.
✅ Allow the panel width to be resized within sensible limits on larger screens.
✅ Use a suitable overlay or bottom-sheet treatment in portrait mode.
✅ Include separate Dispatches and Ship tabs.
✅ Show short, readable event messages resembling tweets.
✅ Keep standard dispatches at approximately 280 characters or fewer.
> Enforced at build time with a hard limit of 320 and a warning above 280.
✅ Include a timestamp on every dispatch.
✅ Include an event-type icon or avatar.
✅ Include relevant national flag or ship marker where appropriate.
✅ Use neutral narration by default.
✅ Never invent first-person quotations.
✅ Put genuine historical quotations in quotation marks only when sourced.
✅ Mark direct quotations with a source.
✅ Include dispatches for tactical orders, fleet manoeuvres, first shots, line breaking, major damage, mast loss, ships striking colours, captures, fires, explosions, deaths, withdrawals and the end of major action.
✅ Include a clear message when Royal Sovereign breaks the line.
✅ Include a later separate message when Victory breaks the line.
✅ Include a message when Nelson is shot.
✅ Include a message when Bucentaure strikes its colours.
✅ Avoid describing Bucentaure's surrender as the entire fleet surrendering.
✅ Include a message when Nelson dies.
✅ Include a message when Achille explodes or sinks.
✅ Include messages concerning Dumanoir's withdrawing van.
✅ Generate feed entries from structured historical events, not from an online runtime language model.
✅ Store all feed content locally.
✅ Hide dispatches that occur after the currently selected historical time.
✅ Restore them correctly as the timeline moves forward.
✅ Avoid duplicate feed entries after rewinding and replaying.
✅ Auto-scroll only while the user is already near the newest visible item.
✅ Preserve the user's reading position when they scroll back.
✅ Provide a button to return to the latest dispatch.
✅ Allow filtering to the selected ship.
✅ Allow filtering by event category.
✅ Allow tapping a dispatch to select the relevant ship.
✅ Allow tapping a dispatch to jump to its historical time.
✅ Display source and confidence information through an expandable details control.
✅ Maintain at least one dispatch for every major timeline marker.

## S. Combat and firing animation

✅ Animate broadsides at historically plausible intervals.
✅ Avoid machine-gun-like firing rates.
✅ Tie firing effects to structured engagement events, geometry and documented interactions.
✅ Do not use random firing that changes the historical outcome.
✅ Use brief, restrained muzzle flashes.
✅ Generate dense white and grey black-powder smoke.
✅ Make gun smoke expand and persist rather than disappearing instantly.
✅ Drift smoke according to the configured light wind.
✅ Allow smoke to partially obscure vessels.
✅ Cap smoke density so the interface remains usable.
✅ Render water splashes from near misses.
✅ Render restrained hull-impact effects.
> Previously overclaimed: the effects system had smoke, muzzle flashes, near-miss splashes
> and fire, and nothing whatever for a shot that hit — a ship could be fought for five hours
> and still look untouched. A strike now shows on the side of the target that was bearing,
> with the splinters her own timbers threw, which is what the men who wrote about it
> described. Nothing is drawn between the ships; see the tracer prohibitions below.
✅ Avoid bright modern tracer lines.
✅ Do not show cannonballs as glowing projectiles.
🟠 Use subtle optional shot trajectories only in an educational overlay.
> No shot-trajectory overlay exists. The prohibition half of this requirement is fully met — nothing draws a projectile or a tracer anywhere in the application — but the optional educational overlay itself was not built, so the item is not complete.
✅ Show broadside direction based on vessel heading.
✅ Prevent ships from firing through their own hull orientation.
✅ Model port and starboard firing arcs.
✅ Reduce firing capability after appropriate damage events.
✅ Show visible mast damage and sail collapse.
✅ Show ships slowing or stopping when disabled.
✅ Show fires developing only on vessels with sourced or deliberately reconstructed fire events.
✅ Create a specific historically appropriate Achille fire and explosion sequence.
✅ Create sinking animations for vessels that sank during the represented sequence.
> Only the French *Achille* was lost on the day. This previously said her "disappearance" was
> animated, which was an accurate description of a ship being deleted and an inaccurate
> description of a sinking. She now heels, settles and goes down over several historical
> minutes, still burning, and only then leaves the chart. No other vessel sank during the
> represented sequence, so there is no other sinking to animate.
✅ Keep ships that were wrecked later in the storm out of the battle-time sunk state.
✅ Make visual effects deterministic at a given timeline timestamp.
✅ Reconstruct correct effect state after timeline scrubbing.
✅ Provide an effects-density setting.
✅ Provide a low-power effects mode.
✅ Provide a reduced-motion mode.

## T. Sound

🧪 Include optional locally stored sea, wind, rigging, cannon and impact sounds.
> All five are implemented, synthesised at runtime from original code in `src/audio/engine.ts` — which is locally stored and needs no network. Cannon and impact are both driven from the battle: `src/app/App.tsx` sounds the guns fired in the historical interval the clock has crossed and follows each with the drier sound of the shot arriving. The engine's failure modes are unit tested, but **nobody has listened to the output**: this container has no audio device.
✅ Use only original, public-domain or correctly licensed sounds.
✅ Include attribution for every externally sourced sound.
> There are no externally sourced sounds. Stated explicitly in `LICENSES.md` and in the Credits screen.
✅ Do not copy sounds from Age of Empires or any other commercial game.
✅ Keep sound disabled until the user initiates playback.
✅ Include an obvious mute control.
✅ Remember the mute setting locally.
🧪 Scale cannon intensity sensibly with zoom and proximity.
> Implemented — `cannon(proximity)` scales the peak gain — but not verified audibly.
✅ Avoid a continuous overwhelming barrage.
> Hard-limited to four guns per second regardless of how many engagements are active.
✅ Pause or reduce sound when the application is not visible.
✅ Ensure the complete application remains functional without audio.

## U. Visual design

✅ Create an original visual identity combining a historical nautical chart with a readable real-time strategy interface.
✅ Use a top-down or near-orthographic view.
✅ Avoid misleading cinematic perspective that distorts geographic relationships.
✅ Use restrained parchment, sea and brass elements.
✅ Preserve strong contrast between sea, coast, ships, effects and interface.
✅ Avoid decorative clutter.
✅ Avoid fake historical text, nonsense labels and invented map data.
✅ Use local fonts or system fonts.
✅ Include font licence information for bundled fonts.
> No font is bundled; the stylesheet uses system stacks. Stated in `LICENSES.md`.
✅ Use scalable vector assets where practical.
✅ Create Retina-quality raster assets where vectors are unsuitable.
✅ Make important selected ships visually prominent without making them geographically enormous.
✅ Provide optional labels for all ships.
✅ Provide a cleaner default mode that labels only selected and important ships.
✅ Include daybreak lighting that changes subtly through the historical timeline.
✅ Avoid a dramatic sunset during periods when it would be historically inappropriate.
✅ Keep national colours consistent across map, legend, feed and information panels.
✅ Maintain readability when smoke overlays are active.

## V. Help, methodology and credits

✅ Include an in-app Help screen.
✅ Explain playback controls.
✅ Explain map zoom and pan gestures.
✅ Explain orientation modes.
✅ Explain how GPS course differs from phone-compass heading.
✅ Explain that steel structures may affect compass readings.
✅ Explain that historical ship tracks are reconstructions.
✅ Explain confidence and uncertainty indicators.
✅ Explain nationality, current control, flag and status colours.
✅ Explain how to install the app on the iPhone Home Screen.
✅ Explain how to grant location and motion permissions.
✅ Explain how to verify offline operation before departure.
✅ Include a Credits and Sources screen.
✅ Include Wikipedia and Wikimedia attribution.
✅ Include geographic-data attribution.
✅ Include asset, sound and font licences.
✅ Include application version and historical-data version.
✅ Include a link or reference to `HISTORICAL_METHODOLOGY.md`.
✅ Include a disclaimer that this is an evidence-based visual reconstruction and not a precise recording of every vessel's position.

## W. Performance

⚠️ Target smooth 60 frames per second on an iPhone 12 Pro Max during normal playback.
> The renderer is built for it: one container transform for the camera, static chart geometry drawn once, persistent vessel display objects redrawn only on appearance change, and fixed sprite pools so nothing allocates per frame. Measured at 60 fps in headless Chromium at the iPhone 12 Pro Max viewport, but **that is a desktop GPU**. No measurement on Apple silicon has been made — AB.9.
⚠️ Maintain at least a usable 30 frames per second during the heaviest effects.
> Same constraint: measured, but not on the target device.
✅ Measure rendering performance with all 60 ships of the line visible.
✅ Measure performance with the dispatch panel open.
✅ Measure performance with live GPS simulation enabled.
✅ Use object pooling for smoke, flashes and splash particles.
✅ Avoid creating excessive garbage every animation frame.
✅ Use texture atlases or efficient batching where appropriate.
> Two shared radial textures back every particle, so smoke, splashes and flashes batch into very few draw calls.
✅ Reduce off-screen rendering work.
✅ Use level-of-detail assets and labels.
✅ Pause animation work when the app is not visible.
⚠️ Feature-detect and use a screen wake lock while playback is active where supported.
> Implemented and feature-detected. **iOS Safari does not implement the Screen Wake Lock API**, so on the target device it will never be granted. The app reports this honestly in Settings and behaves normally without it.
✅ Release the wake lock when playback stops or the application is hidden.
✅ Provide a fallback when screen wake lock is unsupported.
✅ Monitor package size as part of the build.
✅ Include a performance diagnostic mode showing frame rate, draw calls, particle count and active vessels.
✅ Keep diagnostic mode disabled in normal use.

## X. Accessibility

✅ Meet WCAG 2.2 AA principles where practical for this visual application.
> Automated axe-core checks pass on the welcome screen, control bar, dispatch feed, ship record and help screen.
✅ Provide accessible names for all controls.
✅ Support VoiceOver navigation for the main controls and information panels.
> All content is semantic HTML with correct roles and names, which is what VoiceOver reads. Confirmation with VoiceOver itself is AB.13.
✅ Provide keyboard operation for playback and timeline controls.
✅ Ensure focus is visible.
✅ Prevent focus from moving into hidden controls or collapsed panels.
✅ Do not rely solely on colour.
✅ Provide high-contrast mode.
✅ Provide colour-blind-friendly mode.
✅ Provide reduced-motion mode.
✅ Provide text scaling without breaking the interface.
✅ Make dispatch content available as semantic HTML rather than canvas-only text.
✅ Make ship information available as semantic HTML.
✅ Announce major selected-ship status changes through an appropriate accessible live region without overwhelming the user.
✅ Honour `prefers-reduced-motion`.
✅ Honour `prefers-contrast` where supported.

## Y. Error handling and fallbacks

✅ Handle denied geolocation permission.
✅ Handle denied orientation permission.
✅ Handle unavailable GPS.
✅ Handle null GPS heading.
✅ Handle very low movement speed.
✅ Handle highly inaccurate positions.
✅ Handle a failed service-worker installation.
✅ Handle a partially downloaded cache.
✅ Handle corrupted battle JSON.
✅ Handle missing ship assets.
> Ship assets are generated from code, so they cannot go missing independently; a missing or corrupt *data* file is caught by the loader and produces an explanatory screen with a route to repair.
🧪 Handle unsupported WebGL by falling back to Canvas where practical.
> The fallback renderer is fully implemented, shares the same scene model and the same effect
> functions, and is selected automatically when the WebGL renderer fails to initialise. What
> it does not do is the *volume*: every particle there is a separate 2D path where the WebGL
> backend batches sprites, so powder smoke is drawn at a fraction of the count and only for
> the newest broadsides. The difference is one of density rather than of what is shown, and
> the Diagnostics screen names the backend in use. This is worth stating plainly because it
> was previously stated the other way round — the fallback used to omit the gunnery particle
> systems entirely, so a viewer on it saw a battle with no gunfire in it at all. It has not
> been exercised end-to-end, because the automation environment always provides WebGL and no
> reliable way to disable it mid-page was available.
✅ Show a clear unsupported-browser message if neither renderer can work.
✅ Keep historical playback available when GPS fails.
✅ Keep GPS display available if optional sound assets fail.
> Sound is synthesised and cannot fail to load; if the AudioContext cannot start, everything else continues, and a unit test asserts that.
✅ Record useful local diagnostic information without transmitting it.
✅ Provide an option to export diagnostic information as text for troubleshooting.
✅ Provide a safe reset of local settings and caches.

## Z. Automated data validation

✅ Validate the battle-data JSON against a formal schema.
✅ Validate all ship-data JSON against a formal schema.
✅ Validate all dispatch events against a formal schema.
✅ Validate all source records against a formal schema.
✅ Verify that exactly 27 British ships of the line exist.
✅ Verify that exactly 18 French ships of the line exist.
✅ Verify that exactly 15 Spanish ships of the line exist.
✅ Verify that exactly 60 ships of the line exist in total.
✅ Verify that every ship has a nationality.
✅ Verify that every ship has at least one source.
✅ Verify that every simulated ship has position data.
✅ Verify that timeline events are in chronological order.
✅ Verify that state-changing events refer to valid prior states.
✅ Verify that a ship cannot be sunk before it is active.
✅ Verify that a ship cannot be captured twice without an intervening recapture event.
✅ Verify that flag state and controlling force are not automatically treated as identical.
✅ Verify that speed between keyframes does not exceed a documented plausibility threshold without an explicit override.
✅ Verify that no vessel passes over land.
✅ Verify that no mandatory asset is omitted from the offline manifest.
✅ Fail the production build when critical validation errors exist.

## AA. Testing

✅ Write unit tests for geographic projection and reverse projection.
✅ Write unit tests for geographic bearing calculations.
✅ Write unit tests for heading smoothing around 0 and 360 degrees.
✅ Write unit tests for distance calculations.
✅ Write unit tests for battle-theatre geofence entry.
✅ Write unit tests for timeline interpolation.
✅ Write unit tests for reverse timeline movement.
✅ Write unit tests for deterministic event reconstruction.
✅ Write unit tests for ownership and control transitions.
✅ Write unit tests for flag-state transitions.
✅ Write unit tests for disabled, captured, sinking and sunk visual-state selection.
✅ Write unit tests for dispatch visibility when rewinding.
✅ Write unit tests proving messages are not duplicated after replay.
✅ Write unit tests for all data schemas.
✅ Write integration tests for selecting ships.
✅ Write integration tests for dispatch-to-ship navigation.
✅ Write integration tests for timeline-marker navigation.
✅ Write integration tests for permission-denied fallbacks.
✅ Write integration tests for auto-hiding controls.
✅ Write integration tests for cache verification.
✅ Create Playwright end-to-end tests using an iPhone 12 Pro Max-equivalent viewport.
✅ Test landscape layout.
✅ Test portrait layout.
✅ Test pinch or multi-pointer zoom where automation permits.
✅ Test timeline scrubbing forward and backwards.
✅ Test reverse playback.
✅ Test GPS using a simulated route.
✅ Test course-up map rotation.
✅ Test compass-permission fallback.
✅ Test the application in a completely offline browser context.
✅ Test a cold offline launch.
✅ Test an interrupted update while preserving the old working cache.
✅ Run accessibility automated checks.
✅ Run a production build with no TypeScript errors.
✅ Run linting with no unresolved errors.
✅ Run all unit and integration tests successfully.
✅ Run all end-to-end tests successfully.
✅ Document any aspect that requires final testing on a physical iPhone.

## AB. Physical iPhone acceptance plan

> **No physical-device run has been performed.** Every item below refers to *providing* the
> plan, which is complete in [`IPHONE_ACCEPTANCE.md`](IPHONE_ACCEPTANCE.md). The plan has
> **not been executed**: there is no iPhone 12 Pro Max, no ship and no daylight in this
> environment. Until someone runs it and records the results using the procedure in
> section 14 of that document, the project is not finished.

✅ Provide a step-by-step test plan for an iPhone 12 Pro Max.
✅ Include Home Screen installation instructions.
✅ Include location-permission testing.
✅ Include motion and orientation-permission testing.
✅ Include a test aboard or near a large steel structure.
✅ Include Course Up testing while travelling.
✅ Include North Up fallback testing.
✅ Include Airplane Mode cold-launch testing.
✅ Include screen-lock and return-to-app testing.
✅ Include low-battery-mode testing.
✅ Include bright-daylight readability testing.
✅ Include landscape safe-area testing.
✅ Include pinch-zoom and timeline-scrubbing testing.
✅ Include a procedure for reporting physical-device results back into `CHECKLIST.md`.

## AC. Documentation and commands

✅ Provide a complete `README.md`.
✅ Document prerequisites.
✅ Document installation.
✅ Document local development.
✅ Document production build.
✅ Document data synchronisation.
✅ Document data validation.
✅ Document testing.
✅ Document static deployment.
✅ Document iPhone Home Screen installation.
✅ Document offline verification.
✅ Document historical methodology.
✅ Document licence obligations.
✅ Document how to update a ship record.
✅ Document how to add or correct a battle event.
✅ Document how to add a source citation.
✅ Document how to replace an asset.
✅ Document known browser limitations honestly.
✅ Supply these working commands:
✅ `npm install`
✅ `npm run dev`
✅ `npm run sync:data`
✅ `npm run sync:images`
✅ `npm run validate:data`
✅ `npm run lint`
✅ `npm run typecheck`
✅ `npm test`
✅ `npm run test:e2e`
✅ `npm run build`
✅ `npm run preview`
✅ `npm run verify:offline`
✅ Ensure a clean checkout can be installed, validated, tested and built using the documented commands.
> Exercised end to end: `npm ci` restored the dependency tree from the committed lock file alone, and `validate:data`, `lint`, `typecheck`, `test`, `build`, `verify:offline` and `test:e2e` all then ran successfully against it. The CI workflow performs the same sequence from a fresh `actions/checkout` on every push.

## AD. Required project files

✅ `README.md`
✅ `CHECKLIST.md`
✅ `HISTORICAL_METHODOLOGY.md`
✅ `SOURCES.md`
✅ `LICENSES.md`
✅ `PRIVACY.md`
✅ `CHANGELOG.md`
✅ Web app manifest
✅ Service worker configuration
✅ Asset integrity manifest
✅ Historical battle-data schema
✅ Ship-data schema
✅ Event-data schema
✅ Source-data schema
✅ Processed data for all ships of the line
✅ Processed battle timeline
✅ Processed dispatch feed
✅ Locally stored geographic data
✅ Locally stored flags and ship assets
> Generated from bundled vector code rather than stored as image files; they are local and need no network.
✅ Automated source-download scripts
✅ Automated data-validation scripts
✅ Unit tests
✅ Integration tests
✅ End-to-end tests
✅ GitHub Actions test workflow
✅ GitHub Pages deployment workflow

## AE. Definition of done

✅ The application is not merely a static image.
✅ Historical vessels visibly move through a timeline.
✅ The same historical timestamp always reconstructs the same state.
✅ Playback works forwards.
✅ Playback works backwards.
✅ Timeline scrubbing works forwards and backwards.
✅ Pause works.
✅ Reset works.
✅ Playback-speed controls work.
✅ Controls auto-hide and can be restored easily.
✅ The map can be zoomed and panned.
✅ The map can rotate North Up, Course Up and Compass Up.
✅ The user's GPS position can be shown.
✅ The application works without GPS permission.
✅ Every ship of the line can be selected.
✅ Every ship of the line has a sourced information record.
✅ Current control, original nationality and currently displayed colours are distinguishable.
✅ Captured, disabled and sunk ships change appearance clearly.
✅ Firing, smoke, impacts, damage, fire and sinking effects function.
✅ The right-hand dispatch panel functions and can collapse.
✅ Dispatches remain synchronised with timeline movement.
✅ The battle geography is correct.
✅ The strategic orientation is historically defensible.
✅ Collingwood's rank is correct.
✅ Royal Sovereign breaks the line before Victory.
✅ The timeline does not show a false fleet-wide surrender at 14:30.
✅ Nelson being shot and Nelson's death are represented.
✅ Wikipedia-derived data is stored locally and correctly attributed.
⚠️ The app performs acceptably on the target device profile.
> Performs well at the target *viewport* and device pixel ratio in automation. Performance on Apple silicon has not been measured — AB.9.
✅ All mandatory assets are available offline.
✅ A cold offline launch passes.
> Passes in an offline browser context. Physical-device confirmation is AB.7.
✅ All automated tests pass.
✅ The production build succeeds.
✅ Documentation is complete.

---

## Outstanding items

Everything not marked ✅, in one place.

### Blocked by the absence of a physical iPhone (⚠️)

| Item | Section |
| --- | --- |
| Bright-daylight legibility | B |
| 60 fps on an iPhone 12 Pro Max during normal playback | W |
| 30 fps during the heaviest effects on that device | W |
| Screen wake lock — the API does not exist on iOS Safari | W |
| Acceptable performance on the target device profile | AE |

### Implemented but not yet verified in this environment (🧪)

| Item | Section | Why |
| --- | --- | --- |
| iPhone 12 Pro Max landscape optimisation | B | Tested at the exact viewport, not on hardware |
| Safe-area insets | B | A headless browser reports zero insets |
| Full-screen standalone launch | B | Requires Home Screen installation |
| Sea, wind, rigging, cannon and impact sounds | T | No audio device in this container |
| Cannon intensity scaling with zoom and proximity | T | Same |
| Canvas fallback when WebGL is unavailable | Y | Automation always provides WebGL |

### Genuinely incomplete (🟠)

| Item | Section | What is missing |
| --- | --- | --- |
| Conditional confirmation before reset | M | Reset never asks. Left unimplemented deliberately: reset costs nothing to undo, and a confirmation would be friction bought with no safety |
| Optional educational shot-trajectory overlay | S | The prohibition on tracers and projectiles is met in full; the overlay itself was not built |
| Separate optional aftermath sequence | K | The separation of storm losses from the battle is done; a playable aftermath is not, and cannot be without inventing positions for 22–28 October that no source supports |
| Avoid giant components | A | `BattleApp` is still about 1 400 lines and `Screens.tsx` about 900. The duplicated `ShipPanel` has been removed; neither component has been broken up |

### Not executed (`[ ]` in spirit)

The entire physical-device acceptance run in [`IPHONE_ACCEPTANCE.md`](IPHONE_ACCEPTANCE.md).
Sections AB.1 to AB.13 have been written but not performed. Until they are, this project is
**not complete**.

---

## Record of the external review

An external reviewer read this repository and found eight items marked ✅ that were not
implemented as described. This section records what they found and what was done, because a
checklist that quietly corrects itself is worth less than one that says where it was wrong.

| Finding | Status |
| --- | --- |
| Achille does not animate exploding or sinking: `exploded` and `sunk` are applied at the same timestamp and the vessel is removed immediately | **Fixed.** Separate records, a wreck that heels, burns and settles, and a full explosion sequence. Dynamic playback slows to 15× so it can be seen |
| No visual hull-impact effect | **Fixed.** Strikes and splinters on the side of the target that was bearing, in both renderers |
| Impact audio is unused | **Not upheld.** `audioEngine.impact()` is called from `src/app/App.tsx`, a quarter of a second behind each gun, and has been since the gunfire was first wired up. The checklist entry has been made specific so this is checkable rather than assertable |
| No sail movement is rendered | **Fixed.** Yards and canvas from a parametric sail plan, bellying to leeward of the documented wind |
| The optional aftermath "sequence" is data-only | **Upheld; claim corrected, not implemented.** Marked 🟠 with the reason above |
| "Avoid giant components" is not met | **Upheld; partly fixed.** One 340-line duplicate removed; `BattleApp` untouched and the claim withdrawn |
| Canvas fallback has reduced effect coverage, so parity should not be claimed | **Fixed and re-described.** The fallback now draws the gunnery, the sails and the explosion; only the particle count is reduced, and the documentation says so |
| Checklist verification figures are stale | **Fixed**, with a note that these figures are a snapshot and the commands that produce them are in the README |

The reviewer also asked for claim-level source locators — a page, section or folio against
each of the 20 source records. That has **not** been done. The locators were not to hand, and
inventing plausible-looking page numbers for real books would be a considerably worse fault
than not citing them. What has been done instead is to stop the engagement list making one
claim on behalf of 81 pairings: each now carries its own confidence, its own sources, and an
explicit statement of what is *not* evidence.

---

## Record of the second review

The same reviewer read the revision. They retracted the impact-audio finding — it was wrong,
and had been wrong before the first review — and accepted that refusing to invent page and
folio numbers was correct, on the terms that the missing locators stay an explicit research
backlog rather than being filled speculatively. They then found five further defects, four of
them real faults in work this file had just claimed as done.

| Finding | Status |
| --- | --- |
| Engagement confidence can be overstated: the derivation collapsed every non-`documented`, non-`high-confidence-reconstruction` event to `approximate`, promoting the three pairings whose only attestation is a *disputed* event | **Fixed.** The pairing now takes the strongest confidence its attesting events actually carry, and never a label none of them carries |
| The validator merely accepted any valid confidence label, so all 2 674 checks passed without detecting it | **Fixed.** Three checks added: a pairing may not claim a confidence none of its attesting events carries, one that says it inherits must carry exactly what it inherits, and a pairing attested only by disputed events must say `disputed`. Reverting the derivation now fails validation, which was confirmed by doing it |
| Pairing sources are stored but not displayed: the ship record said "events cited below" and the list below was the *vessel's* sources | **Fixed.** Each engagement now shows the events that attest it and its own source list, in place, rather than pointing at somebody else's |
| Label collisions: every "important" vessel was exempt from the collision test, and there are 16 of them | **Fixed.** Placement is shared by both renderers, nothing is exempt, priority decides who gets the good position rather than who may overlap, a name that cannot sit under its hull works outwards through a ring of candidate positions, and one that had to travel is joined back with a leader line |
| Full-screen scrolling was not completely prevented: `body` was locked and `html` was not, so a restored `scrollY` shifted the chart off the top of the window | **Fixed.** The root element is locked too, and scroll restoration is turned off |
| Audio and renderer did not consume the same gunnery: the sound skipped the firing-arc and range tests, and its impact delay was 260 ms against a visual flight time of 700 ms | **Fixed.** Both now go through one `placeGunnery`, and the impact uses `SHOT_FLIGHT_MS` |
| "Swipe-to-collapse" still marked partial although implemented and tested | **Fixed** in section R above, and removed from the outstanding table |
| The full test run was not reproducible: 343/344, with the renderer lifecycle test failing on timing and then passing alone | **Fixed.** It waited for the *first* renderer to exist and then asserted things that are only true once StrictMode's remount has finished. It now waits for the lifecycle to go quiet. Five consecutive runs pass |

### On the reviewer's remaining recommendations

- **Switching automatically from "Fit to battle" to "Show action" once firing begins** has not
  been done. It is a good suggestion and it is also a silent change to a control the viewer
  has set; the label work above was the part of that recommendation that could be done without
  taking the view mode out of their hands.
- **A geospatial aftermath animation remains unimplemented**, on the reviewer's own terms: no
  defensible post-battle tracks exist to draw.
- **The educational trajectory overlay** remains achievable and unbuilt.
- **The physical-iPhone, daylight, audio-output and aboard-ship checks** remain unverified, and
  are the reason the overall status at the head of this file is still NOT COMPLETE.

---

## Record of the third review

A third pass found three P1 defects, two of them in fixes claimed complete by the second
review. That is the pattern worth naming: each of these was reported fixed on the strength of
the change being *made*, not on the strength of the failure being *reproduced and then gone*.

| Finding | Status |
| --- | --- |
| The first-shot dispatch preceded any gunfire by eleven historical minutes: the generated sequence discarded its own first candidate to a negative jitter, made Royal Sovereign fire before Fougueux, and was then suppressed entirely by the 1 200 m range filter until 12:01 | **Fixed.** The documented opening salvo — Fougueux, 11:50 — is stated in `data/curated/engagements.json` with its sources, fires from the ship the record names, and is exempt from the range and firing-arc filters that the reconstruction's own geometry would otherwise apply to it. Nothing generated may precede it. Ten regression tests, including that the dispatch, the drawn broadside and the cannon audio cross the same timestamp |
| The scroll-restoration fix still failed: `body.scrollTop` retained about 160 px, leaving a blank strip under the chart | **Fixed properly this time.** `window.scrollTo(0, 0)` does not clear an offset held on `document.body`. Both scrolling elements are now cleared, on load and on `pageshow` as well as at start-up, and the body is pinned to the viewport so there is nowhere for an offset to be applied. Four regression tests |
| Impact audio still used a wall-clock timer for a historical delay | **Fixed properly this time.** The previous attempt divided the delay by the playback speed, which is arithmetic on top of the wrong mechanism. Impacts are now detected as a crossing of the historical clock, exactly as the guns are, so they land when the splinters are drawn at every speed — and there is nothing pending to survive a pause, a seek, or the sound being switched off |
| The 18:00 "last guns fall silent" event contradicted the RMG chronology it cited, which puts the cessation of firing at 17:30 — where this dataset already has "Action ends" | **Fixed.** Relabelled as what it actually marks: Collingwood turning to the prizes and the weather. It no longer claims firing continued, and its confidence is `approximate` rather than `documented` |
| The suite was still flaky: `settleQuiet`'s budget equalled Vitest's default five-second timeout, leaving no margin under load | **Fixed.** The wait is 2 500 ms and the test declares 20 000 ms, so the stabilisation can never be the thing that expires. Three consecutive full-suite runs pass |
| Labels avoided each other but not the interface furniture | **Fixed.** Placement takes exclusion rectangles, measured from the DOM so they follow orientation, safe-area insets and whether the bar is showing. Pixi now measures text properly instead of estimating from character count |
| The public deployment is still the older build | **Not actionable here.** Publishing to `files.alexkent.com` is a manual upload outside this repository. The build in this tree is current and verified; what is live is not something this repository can assert, and the header of this file now says so |
