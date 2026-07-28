# Installing on a phone

Trafalgar 1805 is a Progressive Web App. It installs from a web page — no App Store, no Play
Store, no Apple developer account. These instructions cover **iPhone** first and **Android**
below. Once installed it runs entirely from the
phone's own storage — no signal, no data, no roaming.

**It must be served over HTTPS.** iOS only allows a site to install itself to the Home
Screen, and only allows a service worker (the thing that makes it work offline), on a
secure origin. `http://` on a local network — the `192.168.x.x:5173` development server —
can display the app, but it can neither install nor work offline. `localhost` is the one
exception, and only on the machine running it.

---

## 1. Put the app on an HTTPS address

Either option produces the same result.

### Option A — GitHub Pages (already configured in this repository)

1. On GitHub, open **Settings → Pages**.
2. Under **Source**, choose **GitHub Actions**. (This is a one-time setting, and it cannot
   be set from the command line — it has to be done in the web interface.)
3. Merge the work to `main`. The **Deploy to GitHub Pages** workflow builds it and
   publishes automatically on every push to `main`.
4. The app appears at **`https://alexckent.github.io/BattleOfTrafalgar/`**.

Check the **Actions** tab: the deploy must show a green tick before the address works.

### Option B — any HTTPS web server

`npm run build` writes a completely static `dist/` directory. Upload its **contents** to
any HTTPS host — a directory on your own server, Netlify, Cloudflare Pages, S3 behind
CloudFront, anything. There is no backend, no database and no API.

Three things the server must do:

- **Serve over HTTPS.** Required for installation, for the service worker, and for GPS.
- **Serve `sw.js` from the same directory as `index.html`.** A service worker can only
  control pages at or below its own path.
- **Not cache `sw.js` and `asset-manifest.json` aggressively.** `Cache-Control: no-cache`
  on those two is ideal; everything else is content-hashed and can be cached forever.

The build uses relative asset URLs, so it works at a domain root (`https://example.com/`)
or in a subdirectory (`https://example.com/trafalgar/`) with no rebuild or configuration.
Serve it from a subdirectory of a site that already has a service worker at the root and
they will coexist; the scopes do not overlap.

---

## 2. Install it on the phone

**Use Safari.** Chrome, Firefox and Edge on iOS cannot add a web app to the Home Screen —
that is an iOS restriction, not a limitation of this app.

1. Open the address in **Safari**.
2. Tap the **Share** button (the square with the upward arrow, in the bottom toolbar).
3. Scroll down and tap **Add to Home Screen**.
4. Tap **Add**. An icon appears on the Home Screen.
5. **Open it from that icon**, not from Safari. Launched from the icon it runs full-screen
   with no browser chrome, and it is the installed copy that stores itself offline.

---

## 3. Prepare it for use at sea — do this while you still have a connection

1. Open the app from the Home Screen icon and tap **GO**.
2. Allow location access when asked — this is what puts your ship on the chart. (Declining
   is fine; the battle still plays. You can change it later in iOS Settings → Trafalgar
   1805 → Location.)
3. Leave it open for a few seconds on a good connection. It downloads its complete package
   — chart, data, artwork, everything, about 2 MB — in the background.
4. Tap the **settings gear**, then **Offline readiness**, then **Run the offline readiness
   check**. Wait for **"The offline package is complete"**. Every file is verified against
   a SHA-256 digest recorded at build time, so this is a real check, not a guess.
5. On the same screen, tap **Keep this app's data** if it is offered. This asks iOS not to
   evict the package when storage runs low.

### Confirm it really works offline

Do this before you sail, not after.

1. Swipe the app away in the app switcher so it is fully closed.
2. Turn on **Airplane Mode** (and turn Wi-Fi off if it stays on).
3. Open the app from the Home Screen icon.

It must start, draw the chart and play the battle. The status pill at the top reads
**Offline**. GPS still works in Airplane Mode on an iPhone once Location Services is on —
the receiver is passive and needs no network.

---

## 4. On the day

- **Battery.** The app holds the screen awake while the battle is playing. In Settings,
  **Low-power mode** reduces the drawing work considerably; it is worth turning on for a
  long day on deck.
- **Orientation.** **Course Up** turns the chart to your ship's actual course over ground,
  which is what makes the historical positions line up with what you are looking at.
  **Compass Up** uses the phone's magnetometer — on a large steel ship it can be badly
  wrong, and the app says so on the Help screen. **North Up** is always trustworthy.
- **Landscape** gives the chart the most room, but everything works in portrait.

---

---

## Android

Android supports this properly — better than iOS, in fact, because Chrome offers the install
itself rather than hiding it in a share sheet.

1. Open the address in **Chrome** (Edge, Samsung Internet, Brave and Firefox also work).
2. Chrome usually shows an **Install app** prompt at the bottom of the screen, or an install
   icon in the address bar. Tap it.
3. If no prompt appears, open the **⋮** menu and choose **Add to Home screen** → **Install**.
4. Open it from the Home screen icon. It runs full screen, with no browser chrome.

Everything else is the same: allow location when asked, leave it a few seconds on a good
connection to download its package, and run the **Offline readiness check** before you sail.

Two differences worth knowing:

- **The install is a real one.** Android keeps a WebAPK, so the app appears in the app
  drawer, in the app switcher by name, and in Settings → Apps like any other application.
  Storage is far less likely to be evicted than on iOS.
- **Location permission is per-app once installed**, under Settings → Apps → Trafalgar 1805
  → Permissions → Location. Choose **Allow only while using the app**.

Samsung Internet has its own **Add page to → Home screen**; Firefox for Android uses
**⋮ → Install**. Both produce a standalone app that works offline.

## If something goes wrong

The **Diagnostics** screen — Settings → **Open the diagnostic log** — is this app's stand-in
for a developer console, which a phone does not have. It records renderer faults, permission
refusals and cache problems as they happen, with timestamps, and **Copy diagnostic report**
puts the whole thing on the clipboard so you can paste it into a message. It contains no
coordinates, no headings and no movement history, and nothing in it is ever transmitted.

| Symptom | Cause and remedy |
| --- | --- |
| No **Add to Home Screen** in the Share sheet | You are not in Safari, or the page is not HTTPS. |
| No install prompt on Android | Open **⋮ → Add to Home screen**. If that is missing too, the page is not being served over HTTPS. |
| Installed, but blank or broken offline | The package never finished downloading. Reconnect, open the app, and run the Offline readiness check. |
| **Corrupt: n files** on the readiness screen | Tap **Delete the offline package and re-download** while connected. |
| Location never appears | iOS Settings → Trafalgar 1805 → Location → **While Using the App**, then reopen. Safari's per-site permission is separate from the installed app's. |
| The chart is blank over `http://192.168.x.x` | The development server is plain HTTP and registers no service worker. That address is for development only; use an HTTPS address for the real thing. |
