# Privacy

**Short version: your position never leaves your phone. There is no server.**

---

## What this application collects

Nothing is collected, in the ordinary sense of the word, because there is nowhere for it to
go. This is a static site with no backend. After the first install it makes no network
request at all.

## What it processes on the device

Only if you press **GO** and grant permission:

| Data | Why | Where it lives |
| --- | --- | --- |
| Latitude and longitude | To draw your position on the chart and measure your distance from Cape Trafalgar and the battle theatre | In memory only, for as long as the app is open |
| Accuracy radius | To draw the accuracy circle honestly rather than pretending to a precision you do not have | In memory only |
| Speed and course over ground | To rotate the chart in Course Up mode and to display your speed | In memory only |
| Recent movement track | To draw a short trail behind you | In memory only, capped at **600 points**, discarded when the app closes, and clearable at any moment with **Clear movement track** |

Only if you grant Motion & Orientation access:

| Data | Why | Where it lives |
| --- | --- | --- |
| Compass heading and its reported accuracy | To rotate the chart in Compass Up mode | In memory only, never stored |

## What is stored on the device between sessions

One `localStorage` entry, `trafalgar1805:v1`, containing:

- your display and accessibility settings (grid, labels, effects density, high contrast,
  colour-blind palette, reduced motion, auto-hide delay, sound and mute);
- whether you chose GO or Explore without GPS, and whether you enabled the compass — so the
  app does not nag you on every launch;
- the date of your last successful offline verification.

**No coordinate, heading, speed or track point is ever written to storage.** You can delete
the whole entry at any time from **Settings → Reset all local settings**.

The offline package itself — the application code, the chart and the historical dataset —
is stored in a service-worker cache. It contains no personal data.

## What is transmitted

Nothing.

- No analytics.
- No telemetry.
- No advertising, and no advertising identifiers.
- No remote error reporting or crash reporting.
- No third-party scripts, fonts, map tiles or assets, at build time or at runtime.
- No cookies.

The application performs exactly one category of network request in its lifetime: fetching
its own files from its own origin, the first time you load it. After that it runs entirely
from the cache and works with the phone in Airplane Mode.

## Diagnostics

The Diagnostics screen keeps a short local log to help with troubleshooting. It records
browser and screen information and any errors. **It deliberately excludes every coordinate,
heading and track point**, so copying the report cannot disclose where you are or where you
have been. The report goes to your clipboard and nowhere else; it is up to you whether to
paste it anywhere.

## Permissions, and refusing them

Both permissions are optional and are only ever requested from a deliberate press:

- **Location** is requested when you press **GO** on the welcome screen. Choose **Explore
  without GPS** and it is never requested at all.
- **Motion & Orientation** is requested only from the compass button or when you select
  Compass Up.

Refusing either costs you nothing but the live overlay. The entire historical
reconstruction — every ship, every event, the full timeline, the dispatch feed — works
without either permission.

To change your mind later on an iPhone:

- **Location:** Settings → Privacy & Security → Location Services → Safari (or this app on
  your Home Screen) → While Using the App.
- **Motion & Orientation:** Settings → Apps → Safari → Motion & Orientation Access, then
  reload the app.

## Children

The application collects nothing, transmits nothing and contains no advertising or
third-party content, so it poses no data-protection concerns for users of any age.

## Changes to this statement

Any change will appear in [`CHANGELOG.md`](CHANGELOG.md) and in this file. The application
version and historical-data version are always visible on the welcome screen and in Credits.

---

*Last reviewed: 27 July 2026, for version 1.0.0.*
