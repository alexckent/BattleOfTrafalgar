# Changelog

All notable changes to this project are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [semantic versioning](https://semver.org/spec/v2.0.0.html).

The **historical data version** is tracked separately from the application version and is
declared in `data/curated/battle.json`. Both are shown on the welcome screen and in the
Credits and Offline readiness screens.

---

## [1.5.0] — 2026-07-29

Application version 1.5.0. Historical data version 1.1.0, unchanged.

### Added — historically sourced ship artwork

- Twelve prominent British, French and Spanish vessels now carry locally bundled drawings
  or paintings. A selected vessel shows the larger work, its creator and date, and a plain
  statement of whether it is contemporary or a later reconstruction.
- A mouse or trackpad hover over any charted vessel opens a compact ship preview after
  250 ms. It uses the topmost hull in a crowded melee, remains inside the chart, and never
  changes the existing touch, pan, pinch, double-tap or repeated-selection gestures.
- `npm run sync:images` retrieves the pinned Commons `imageinfo` records and 320/1200-pixel
  derivatives at build time. The application never hotlinks them.

### Rights and evidence

- Only Commons files marked public domain or CC0 are accepted. The first candidate for the
  French *Achille* was a copyrighted modern model photograph and was rejected; a
  public-domain later painting of her destruction is used instead.
- Every work records its file title, Commons page id, source page, retrieval date, creator,
  date, rights basis, licence link, local paths, alt text and a historical-accuracy note.
  Validation checks all of that, requires the local files and enforces an 8 MB artwork
  budget.
- The raw Commons API response is committed alongside the normalized attribution record,
  and the Credits screen lists all twelve works individually.

---

## [1.4.0] — 2026-07-29

Application version 1.4.0. Historical data version 1.1.0; the position
reconstruction changed materially.

Three faults reported from the chart at 12:10, all three real, all three in the position
model rather than in the record.

### Fixed

- **Belleisle was ahead of Royal Sovereign.** The closing relaxation pulls a ship towards the
  opponent she is recorded as engaging, and nothing stopped that pull carrying her out of —
  or past — her own column. At 12:10 it had Belleisle 312 m *ahead* of the leader she was
  following, and the ship celebrated for going in alone and well ahead of her division was
  being overtaken by her next astern. The order of sailing is now a constraint: each British
  column is walked from its leader astern and no vessel may pass her next-ahead or stray more
  than 260 m off her own station, until she reaches the enemy line or her own engagement
  opens — the columns *did* dissolve, but on arrival, not a mile and a half short of it.
- **Mars was 568 m out of line**, from the same cause, and is now within 145 m.
- **The engagement lead was forty minutes**, which is most of the run-in, so ships began
  crabbing sideways towards their intended opponents while still far from the line. It is
  twenty — long enough that a pair is lying properly abeam when the record has them engaged,
  short enough that it happens as they come into the line.
- **"Royal Sovereign cuts the Combined Fleet's line" was announced while she was 1.1 km from
  the ship she was said to be raking.** The formation model had her arriving at 12:10 and the
  speed governor could not get her there from 21 km out; she did not close to a cable until
  nearly a quarter to one, so the dispatch and the chart were describing different afternoons.
  The run-in is 16 km — about 8.6 nautical miles, an average of some 1.3 knots over the six
  hours and forty minutes from first light, well inside the very light airs of that morning.
  She is now 261 m from Santa Ana at 12:10 and 77 m at 12:20.

### Added

- **Validation now compares the dispatches against the reconstruction.** An event that places
  two named ships at a distance — breaking a line, raking a stern, opening fire — must be
  supported by the tracks at the moment it is made. Two had been caught disagreeing by eye
  and neither was visible to any check. The two kinds of claim are kept apart: breaking the
  line means within 600 m, while the first shots of the day were fired at long range and are
  checked against the limit of aimed fire instead.

### A trade-off worth naming

Shortening the engagement lead is what holds the columns together, and it also gives a pair
less time to swing abeam before their engagement opens. At twelve minutes the proportion of
close pairs lying end-on rose above the 30% the reconstruction holds itself to. Twenty is the
setting that keeps both. The "hull points where it is going" test now examines 593 legs rather
than 600, because a shorter run-in covers less ground per keyframe; that is a sample-size
floor and has been lowered to 550, while the correctness assertion it guards — that no leg is
more than 7° off its course made good — still holds for every leg.

---

## [1.3.0] — 2026-07-29

Application version 1.3.0. Historical data version 1.1.0, unchanged.

### Added — detail that follows the zoom

- **Fine detail is drawn only where it can be seen, and more of it where there is room.** With
  the whole battle on screen a vessel is about nine pixels long, and her yards, the canvas on
  them, the heel the swell gives her, the ripple of flame down her gun deck and the splinters
  a strike throws were all being computed and composited at that size. None of it covered a
  pixel; all of it cost the same as if it had, and seventy-three hulls' worth of invisible
  work is what drops frames in the middle of the melee, which is exactly where the frames
  matter. Close in, the opposite was true: there was room for far more than was being drawn.

  Two things make hiding it safe, and both are the point rather than an implementation
  detail:

  - **Every threshold is a band, not a line.** Each feature fades across a range of zoom, so
    there is no frame at which detail switches on. A viewer never sees it happen — which is
    the whole purpose of hiding work.
  - **The bands are generous.** A first rate on a 600-pixel axis is nine pixels long when
    about 3 800 m is visible; canvas is still at full strength there and does not finish
    fading until 9 000 m. Nothing is dropped while it is still legible.

- **At close quarters a broadside gains detail rather than merely keeping it.** Inside a
  couple of hundred metres of the hull, more of her guns take part in the ripple and each
  port throws its own jet of powder smoke standing out from the ship's side — which is what a
  broadside at a cable's distance actually looked like.

- **Configurable, in Settings → Effects and performance → Detail distance.** *Close in only*,
  *Standard* and *Keep detail wide* scale every band by a factor, for a machine that cannot
  afford the standard distances or one that can afford much more. The bands themselves are a
  single documented table in `src/render/detail.ts`.

Both rendering backends read the same budget from the scene model, so the Canvas fallback
thins out at exactly the same distances as the WebGL chart. Fifteen tests cover the bands,
including that strength never steps by more than a twentieth across a fade, that it falls
monotonically as the chart pulls back, and that every feature is still at full strength at
the zoom where a hull stops being legible.

---

## [1.2.0] — 2026-07-29

Application version 1.2.0. Historical data version 1.1.0.

A third review. Three P1 defects, two of them in fixes the previous release claimed complete
— which is the finding under the findings: each had been reported fixed on the strength of
the change being made rather than the failure being reproduced and then found gone.

### Fixed — the first shots

- **The dispatch announced the opening of the battle eleven historical minutes before
  anything fired.** RMG records Fougueux firing on Royal Sovereign at about ten to twelve, and
  the dispatch said so; the firing model did not. Its first candidate carries a negative
  jitter and falls outside its own engagement, the next is Royal Sovereign rather than
  Fougueux, and every candidate before 12:01 is beyond the 1 200 m range at which gunfire is
  drawn — the two ships being about 1 560 m apart at 11:50 in this reconstruction. So the
  first broadside seen or heard was late, and from the wrong ship.

  The opening salvo is now stated in the data with its own sources, fires from the ship the
  record names at the time the record gives, and is exempt from the range and firing-arc
  filters. That exemption is the point: those filters exist to stop the *reconstruction*
  drawing gunfire it cannot support, and here it is the reconstruction that is uncertain, not
  the event. Nothing generated may precede it. Ten regression tests, including that the
  dispatch, the drawn broadside and the cannon audio all cross the same timestamp.

### Fixed — twice-reported defects, properly this time

- **The retained scroll offset.** The previous fix locked `html` and called
  `window.scrollTo(0, 0)`; the failure persisted, because the offset can sit on
  `document.body`, which that API does not address, and because `overflow: hidden` does not
  reset an offset already there. Both scrolling elements are cleared — at start-up, on `load`
  and on `pageshow` — and the body is pinned to the viewport so there is nowhere to hold one.
- **The impact audio clock.** The previous fix divided a wall-clock delay by the playback
  speed, which is arithmetic applied to the wrong mechanism. Impacts are now detected as a
  crossing of the historical clock, exactly as the guns already were, so the strike is heard
  when it is drawn at every speed and nothing is left pending to survive a pause, a seek, or
  the sound being switched off. The duplicated literal `700` in the splash model is now
  `SHOT_FLIGHT_MS` as well.

### Fixed — history

- **The 18:00 event contradicted its own citation.** "The last guns fall silent" claimed
  firing ceased at six o'clock and cited the RMG chronology, which places it at half past
  five — where this dataset already has "Organised fighting ends", and past which no
  engagement extends. It is now what it actually marks: Collingwood turning to the prizes and
  to the weather coming in from the west, at `approximate` confidence.

### Fixed — the chart and the suite

- **Names now avoid the interface furniture, not merely each other.** A vessel low on the
  chart could have her name placed neatly under the control bar and the algorithm would count
  that a success. Placement takes exclusion rectangles measured from the DOM, so they follow
  orientation, safe-area insets and whether the bar is showing.
- **Pixi measures text rather than estimating it** from character count, which was wrong
  enough on names like *Nuestra Señora de la Santísima Trinidad* to leave gaps and overlaps.
- **The suite is reproducible.** `settleQuiet`'s budget equalled Vitest's default five-second
  timeout, so a loaded run could time out the very test the wait was added to stabilise, and
  the failure cascaded through the file. The wait is 2 500 ms and the test declares 20 000 ms.
  Three consecutive full runs pass.

### Not actionable here

- **The public deployment is still an older build.** Publishing to `files.alexkent.com` is a
  manual upload outside this repository, so nothing in this tree can put it right or assert
  what is live. `CHECKLIST.md` now says that explicitly rather than letting its own figures be
  read as a statement about the deployed site.

---

## [1.1.2] — 2026-07-28

Application version 1.1.2. Historical data version 1.1.0, unchanged.

Two findings from the automated review on the merged pull request. Both are real, both are
in the dispatch-flash work from 1.1.0, and both only appear at speed — which is the default.

### Fixed

- **The flash could stick on the chart for ever, and then do nothing when tapped.** Its
  removal timer was armed by the effect that watched the incoming text and cancelled by that
  effect's cleanup. When the backing dispatch aged out of the caller's four-minute window —
  under a second of real time at 300× — the cleanup cancelled the timer and the re-run
  returned early without clearing what was displayed, so the line stayed up until another
  dispatch happened along. Tapping it then asked the caller to act on whatever it currently
  thought was newest, which was nothing, so the tap did nothing at all and said nothing about
  it. The flash now reports the dispatch it is *showing*, by id, and the removal timer belongs
  to what is displayed rather than to what the caller last sent. Seven regression tests.
- **The impact sound waited real milliseconds for a historical delay.** `SHOT_FLIGHT_MS` is
  simulation time and `setTimeout` counts wall-clock time, so at 300× the chart drew the
  strike about two milliseconds after the flash while the sound waited the full seven hundred
  — most of a second after the splinters had come and gone. The delay is now divided by the
  playback speed, and a strike is not landed into a chart that has since been paused.

---

## [1.1.1] — 2026-07-28

Application version 1.1.1. Historical data version 1.1.0, unchanged.

A second review of the 1.1.0 work. It retracted the impact-audio finding — that one was
wrong, and had been wrong before the first review — and accepted the refusal to invent page
and folio numbers, on the terms that the missing locators stay an explicit research backlog.
It then found five further defects, four of them in work 1.1.0 had just claimed as done.

### Fixed — provenance

- **A pairing could claim more than its evidence.** The derivation that carries an event's
  confidence on to an engagement collapsed everything that was neither `documented` nor
  `high-confidence-reconstruction` into `approximate` — which quietly promoted the three
  pairings whose only attestation is a *disputed* event: Bellerophon and Monarca, and the two
  on Santísima Trinidad. A pairing now takes the strongest confidence its attesting events
  actually carry, and never a label none of them carries.
- **And validation did not notice.** Checking that a confidence label is *valid* is not a
  check. Three real ones replace it: a pairing may not claim a confidence none of its
  attesting events carries; one that says it inherits must carry exactly what it inherits;
  and a pairing attested only by disputed events must say so. Putting the old derivation back
  now fails validation with the three pairings named, which is how it was confirmed.
- **The pairing sources were stored and never shown.** The ship record said "attested by the
  events cited below" and the list below was the *vessel's* sources — so the one thing the
  per-pairing evidence exists for, seeing what carries this pairing rather than what carries
  the ship, was the one thing it did not do. Each engagement now names the events that attest
  it and lists its own sources, in place.

### Fixed — the chart

- **Ship names no longer collide.** Every "important" vessel was exempt from the collision
  test, and the sixteen importance-1 and -2 ships are exactly the ones that pile up in a
  melee, so the exemption guaranteed an unreadable cluster precisely where the action was.
  Placement is now shared by both renderers and nothing is exempt: priority decides who gets
  the position under their own hull rather than who may overlap, a name that cannot fit works
  outwards through a ring of candidates, one that had to travel is joined back to its ship
  with a leader line, and what still cannot be placed fades rather than being drawn through
  its neighbour. The selected vessel is never dropped.
- **The gunfire you hear is the gunfire you see.** The sound worked straight from the
  engagement list while the chart applied a firing-arc and range test on top, so a pairing the
  chart had ruled out — bearing through her own bow, or two kilometres off — was still heard
  firing, and still heard hitting something nothing was drawn hitting. Both go through one
  `placeGunnery` now. The impact also sounded 260 ms after the gun against a visual flight
  time of 700; it uses the same constant as the splashes and the splinters.
- **A restored scroll position no longer shifts the chart off the top of the window.** `body`
  was locked and `html` was not, so reading down the Offline readiness screen and reloading to
  take an update brought the map back with a blank strip beneath it. The root element is
  locked as well, and scroll restoration is turned off.

### Fixed — the checklist

- **"Swipe-to-collapse" was still marked partial**, with a note claiming no gesture existed,
  three commits after it was implemented and covered by 13 tests. It is now ✅, and it is out
  of the outstanding-items table where it should never have remained.
- **"All automated tests pass" was not reproducible.** The renderer lifecycle test waited for
  the *first* renderer to be created and then asserted things that only hold once StrictMode's
  unmount-and-remount has finished, so it passed or failed on how busy the machine was. It now
  waits for the lifecycle to go quiet — renderer count, teardown count and canvases in the
  document all steady — before asserting anything. Five consecutive runs pass.
- The component line counts in the giant-components entry were stale, and are measured.

### Not done

- **Switching automatically from "Fit to battle" to "Show action" once firing begins.** A good
  suggestion, and also a silent change to a control the viewer has set. The label work above
  was the part of that recommendation that could be taken without taking the view mode out of
  their hands.
- The aftermath animation, the trajectory overlay, and breaking up `BattleApp`, all for the
  reasons already recorded.

---

## [1.1.0] — 2026-07-28

Application version 1.1.0. Historical data version 1.1.0.

This release answers an external code review. The review was complimentary about the
reconstruction and then found, correctly, that several things this project said it had done
were not done — so the first thing to record is which claims were wrong, and the second is
what has been built since.

### Fixed — claims that were not true

- **Achille did not blow up; she disappeared.** The record applied `exploded` and `sunk` at
  the same timestamp and the renderer struck any vessel that was not afloat from the chart
  on the instant, so the one ship destroyed on 21 October left the battle between two
  frames. The explosion and the sinking are now separate records at separate times, a
  destroyed hull carries the moment it was destroyed separately from its last state change,
  and the wreck stays on the chart for as long as the sequence lasts.
- **There was no hull-impact effect**, though the checklist claimed one. There was smoke, a
  muzzle flash, a near-miss splash and fire, and nothing at all for a shot that hit.
- **There were no sails**, though the checklist claimed subtle sail movement. Vessels were
  hulls, deck lines and mast dots.
- **The Canvas fallback omitted the gunnery entirely**, which was described as a documented
  reduction but amounted to a battle with no gunfire in it.
- **The verification figures were stale** — the checklist reported 38 offline checks and
  1.99 MB when the build the reviewer measured passed 39 and came to 2.33 MB. It is 39 checks
  and 2.45 MB now, this release having added artwork. *"Avoid giant components"* was also
  marked complete beside a 1 300-line `App.tsx`. The checklist now says what is true, records
  that these figures are a snapshot, and points at the commands that produce them.
- **The icons on a home screen were not the icon in the repository.** The PNGs had been made
  by hand and had lost the `N` and the `1805` the SVG carried. They are now generated from
  the SVG by `npm run build:icons`, so they cannot drift again.
- **The version was typed out twice** — in `package.json` and again in `src/app/App.tsx` —
  so the number on the Diagnostics screen could disagree with the number in the offline
  package manifest, which is the one thing that number exists to tell you. It is now taken
  from `package.json` at build time.

### Fixed — reported from the phone

- **A full-height panel could not be closed in portrait.** At full height the panel reaches
  the top of the screen and its handle was placed at `top: 0`, which on a notched iPhone is
  underneath the status bar. The only way out was to turn the phone to landscape, where the
  handle moves to the side. The handle now sits below the safe-area inset, and is larger.

### Added — the battle as it looked

- **The destruction of Achille.** Magazine flash, an expanding fireball, a ring of disturbed
  water running out from the hull, spars and wreckage thrown clear on their own parabolas,
  and then a burning wreck that heels, settles and goes down over several historical
  minutes. Like every other effect here it is a pure function of the historical timestamp,
  so scrubbing back to 17:31 reproduces it exactly.
- **Dynamic playback slows to 15× for it.** At 120× the whole sequence is over in about four
  seconds. The instants it slows for are read from the timeline — any event of type
  `explosion` — in the same way the first-fire gear change already was.
- **The rolling broadside.** A broadside was not one bang: the guns went off in succession
  along the deck, and what an observer saw was a ripple of flame running the length of the
  ship over a few seconds. It replaces a single rectangle of light down the ship's side,
  which was the one place in this renderer where a thing was drawn as it never looked.
- **What the shot did when it arrived.** A strike shows on the side of the target that was
  bearing, throwing splinters out of her own timbers — which is what killed most of the men
  who died that day, and what the survivors wrote about. Still nothing is drawn in flight: a
  round shot was not visible, and there are no tracers here.
- **Sails and rigging.** Yards and canvas, generated parametrically from each vessel's own
  rate and rig, bellying to leeward of the documented wind. A ship under fighting sail shows
  her course yards bare, because the courses were commonly hauled up out of the way of the
  guns. Canvas is taken in as she is knocked about and comes off a wreck entirely.
- **The sea.** The heavy westerly swell every account of the day mentions now runs across
  the chart when it is zoomed in far enough for it to mean anything, each hull rolls on her
  own phase, and there is foam under the bow of a ship with way on her.
- **Powder smoke is lit by its own flash** for the moment the charge burns, instead of
  appearing as a grey ball.
- **Swipe the panel away** — down in portrait, right in landscape, where it is docked
  against the right-hand edge. A downward drag inside a list that is scrolled part-way is
  still a scroll, as it should be.
- **The Canvas fallback draws all of it**: sails, the rolling broadside, splinters, the
  explosion and the wreck, from the same shared functions. Only the particle *count* is
  reduced, and the reduction is now described accurately.

### Changed — reported from the phone

- **The dispatch flash is readable.** It was set at 11.5px, which is a caption on a line that
  is only ever read out of the corner of an eye. It is now 15px, in a box that grew with it
  so the same sentence still fits.
- **Tapping the dispatch flash takes you to the action.** It used to answer the tap by opening
  the side panel over the top of the battle, which is the opposite of what somebody reading
  *"Victory passes under Bucentaure's stern"* wants to happen next. It now seeks back to the
  moment the dispatch describes, frames the chart on the ships it names, selects and follows
  the principal one, and leaves the panel shut. It also drops the playback to 30×: the flash
  carries dispatches up to four historical minutes old, which at 300× is under a second, so
  framing the ships and then running straight past them would have answered the tap with
  nothing.
- **Hiding the fleet-strength tally now says so.** It is shown by default and always has been,
  but the × wrote the preference away in silence, with nothing on screen to say the tally had
  been switched off rather than lost, or where to switch it back on.

### Added — evidence

- **Engagements carry their own evidence.** All 81 pairings used to inherit one confidence
  and one source list from the head of the file, so a pair named in Collingwood's despatch
  made exactly the same claim as a pair carried only by a general narrative. Each pairing now
  states its own confidence and sources, states where they came from, and states separately
  that its start and end minutes are reconstruction and its rate of fire is a model. 23 of
  the 81 are separately attested by a documented event; the other 58 say plainly that they
  inherit. The ship record shows this.
- **Where the records disagree is now shown rather than resolved silently.** An event can
  carry the readings it is not playing, and the dispatch shows them under *"Where the records
  disagree"*. Three do:
  - **Nelson's death.** Beatty and the Royal Museums Greenwich chronology give about half
    past four; The National Archives' description of *Victory*'s log notes a record shortly
    after twenty to four. Beatty was in the cockpit, so his time is played and the other is
    shown beside it.
  - **The 06:10 signal has been split in two.** *Form the order of sailing in two columns*
    and *prepare for battle* were one dispatch, which compressed two signals made at
    different times. RMG puts the second at about twenty to seven; signal records put it
    immediately after the first.
  - **Monarca and Santísima Trinidad**, whose surrenders were already marked disputed but
    carried the disagreement only in prose.
- **Validation now enforces all of this**: every engagement must carry its own evidence and
  must not claim its timings as evidence; every disputed event must record the reading it is
  not playing; and no vessel may be exploded and sunk in the same instant.

### Changed

- `ShipPanel` was a 340-line second copy of the ship record that the application never
  rendered, kept alive only by the tests pointed at it. It is now the composition of
  `ShipList` and `ShipRecord` it always described itself as.
- The app icon is a three-decker under her yards standing on into the allied line, drawn from
  the same hull geometry the chart uses. The rasters are larger than the ones they replace —
  54 kB against 23 kB at 512 px — because there is more drawing in them; the sea behind it is
  flat rather than a gradient, which is what keeps that figure from being three times higher
  again, since a smooth ramp is the one thing PNG cannot compress.
- `playwright.config.ts` and `scripts/build-icons.mjs` both take `CHROMIUM_PATH`, so a
  machine that already has a Chromium need not fetch a second one.

### Verified

344 unit and integration tests, 126 end-to-end tests across the iPhone 12 Pro Max landscape
and portrait profiles, 2 674 data-validation checks, lint, strict type-checking, the
production build, and 39 of 39 offline package checks. The package is 2.45 MB against a
30 MB budget.

### Not done, and why

- **No playable aftermath sequence.** The separation of the storm losses from the battle is
  done and is the part that matters; a playable aftermath is not, because no reconstruction
  of where any vessel was during the gale exists and building one would mean inventing the
  positions it drew.
- **`BattleApp` has not been broken up.** The duplicate is gone; the 1 300-line component
  is not, and the checklist no longer claims otherwise.
- **No claim-level source locators.** The review asked for a page, section or folio against
  each of the 20 source records. Those locators were not to hand, and inventing plausible
  page numbers for real books would be a far worse fault than not citing them at all.

---

## [1.1.0] — earlier in this cycle

Work finished before the review, released together with the section above.

Historical data version 1.1.0 — the position reconstruction changed materially.

### Changed — the reconstruction

- **Hulls carry their way round a corner.** Straight lines between keyframes with the heading
  interpolated separately produced a ship that sailed to a corner, pivoted on the spot, and
  set off again. The path is a centripetal Catmull-Rom spline through the plotted keyframes —
  passing through every one of them exactly — and the heading is the mean course made good
  over four minutes of it. The instantaneous tangent swung the bow at up to 238° per minute;
  the whole dataset is now under 60, and a test says so.
- **Wearing round takes time.** A movement leg used to begin the instant the last one ended,
  reversing a vessel's course in no time at all. Legs now ease in and out over eight minutes,
  which is about what a ship of the line needs in these airs.
- **Two ships in action lie alongside one another**, not merely near. The line between a
  documented pair is turned perpendicular to their mean course at about a ship's length, so
  they fight broadside to broadside instead of bow to bow. Seventy per cent of close
  engagement-minutes are now on roughly parallel or opposed courses.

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

- **A link preview.** Sharing the address on Facebook, WhatsApp, Slack or iMessage now shows
  a 1200 × 630 card drawn from the application's own reconstruction — the real 12:10
  keyframes, the two British columns cutting the line, the coast of Cádiz — with the title
  and a sentence of description. Generated by `npm run build:og` and committed, so an
  ordinary build needs no browser. The absolute address the tags need is substituted at
  build time and can be overridden with `SITE_URL`.
- **One panel convention.** Every section of the side column — the fleet tally, the selected
  ship, your position, the dispatches, the vessel list — is the same collapsible section
  with the same chrome. Some of it used to close with an ✕ that could only be undone from
  the menu while the rest had its own ▾.
- **The selected ship has her own section**, directly below the fleet tally, instead of
  living behind a tab.
- **Portrait opens as a shallow drawer** with the fleet tally alone, so a tall screen keeps
  its chart; asking a second time gives the whole screen, with the dispatches and the ship
  record.
- **Dispatches flash over the chart** when the side panel is closed: one short line, top
  right, only for ships actually on screen, and only for a few seconds. It can be turned off
  in Settings.
- **The Events list and the dispatch feed both take you there** — the timeline, the framing,
  and the ship the moment is about, which the chart then follows.
- **Android installation instructions**, in the Help screen and in `INSTALL.md`.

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

### Changed — the reconstruction

- **Hulls carry their way round a corner.** Straight lines between keyframes with the heading
  interpolated separately produced a ship that sailed to a corner, pivoted on the spot, and
  set off again. The path is a centripetal Catmull-Rom spline through the plotted keyframes —
  passing through every one of them exactly — and the heading is the mean course made good
  over four minutes of it. The instantaneous tangent swung the bow at up to 238° per minute;
  the whole dataset is now under 60, and a test says so.
- **Wearing round takes time.** A movement leg used to begin the instant the last one ended,
  reversing a vessel's course in no time at all. Legs now ease in and out over eight minutes,
  which is about what a ship of the line needs in these airs.
- **Two ships in action lie alongside one another**, not merely near. The line between a
  documented pair is turned perpendicular to their mean course at about a ship's length, so
  they fight broadside to broadside instead of bow to bow. Seventy per cent of close
  engagement-minutes are now on roughly parallel or opposed courses., again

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
