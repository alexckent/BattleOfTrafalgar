# Physical iPhone acceptance plan

Everything in this plan requires a real iPhone 12 Pro Max and, for several items, a real
voyage. None of it can be done in automation, and none of it has been done at the time of
writing — every item below is marked `[ ]` in [`CHECKLIST.md`](CHECKLIST.md) section AB for
that reason.

Work through it in order. Record the result of every step using the reporting procedure in
section 14.

**Device profile assumed:** iPhone 12 Pro Max, 428 × 926 CSS pixels, devicePixelRatio 3,
iOS 16.4 or later, Safari.

---

## 1. Home Screen installation

| # | Step | Expected |
| --- | --- | --- |
| 1.1 | Open the deployed HTTPS URL in **Safari**. | The welcome screen appears with a large GO button. |
| 1.2 | Tap **Share → Add to Home Screen → Add**. | An icon named "Trafalgar 1805" appears on the Home Screen. |
| 1.3 | Check the icon. | It is the compass mark, correctly masked to the iOS squircle with no white box and no cropping of the needle. |
| 1.4 | Launch from the Home Screen icon. | It opens **full screen**: no Safari address bar, no toolbar. |
| 1.5 | Note the launch appearance. | The loading mark and "Trafalgar 1805" appear on the dark ground; there is no flash of white. |
| 1.6 | Rotate to landscape. | The chart fills the width; the dispatch panel is on the right. |

Record: iOS version, Safari version, whether the icon rendered correctly, time from tap to
interactive.

---

## 2. Location permission

| # | Step | Expected |
| --- | --- | --- |
| 2.1 | Fresh install, launch, do **not** press anything for 30 seconds. | **No** location prompt appears. Permission must only be requested from a deliberate press. |
| 2.2 | Press **GO**. | iOS shows the location prompt. |
| 2.3 | Choose **Allow While Using App**. | Within a few seconds the Ship tab shows latitude, longitude, accuracy, and distance from Cape Trafalgar. |
| 2.4 | Check the accuracy circle on the chart. | A translucent circle around the marker whose radius matches the quoted accuracy against the scale bar. |
| 2.5 | Force-quit, relaunch, press **GO**. | No second prompt; the position appears directly. |
| 2.6 | Settings → Privacy & Security → Location Services → set this app to **Never**. Relaunch and press GO. | The app explains the refusal and tells you the exact path to re-enable it. The whole historical reconstruction still works. |
| 2.7 | Re-enable, relaunch. | Position returns. |
| 2.8 | Fresh install, press **GO** and refuse the location prompt. | The app is fully usable; the battle plays, and nothing asks again. |

Record: whether any prompt appeared before a press, time to first fix on deck, typical
accuracy in metres on deck and inside the ship.

---

## 3. Motion and orientation permission

| # | Step | Expected |
| --- | --- | --- |
| 3.1 | Fresh install; observe. | **No** motion prompt on load. |
| 3.2 | Select **Compass Up** from the ☰ menu. | iOS shows the Motion & Orientation prompt at that moment, not before. |
| 3.3 | Allow. Rotate the phone slowly through 360°. | The chart rotates smoothly with the phone. It must pass through north without spinning the long way round. |
| 3.4 | Watch the compass rose. | The N arrow keeps pointing at true north on screen, whatever the rotation. |
| 3.5 | Watch the place labels and ship names during rotation. | They stay upright and readable at every angle. |
| 3.6 | Deny the permission on a fresh install, then select Compass Up. | An explanation with the exact Settings path appears; the chart falls back to North Up; nothing breaks. |

Record: whether rotation was smooth or jumpy, whether labels stayed upright, the reported
compass accuracy figure.

---

## 4. Compass near a large steel structure

**This is the test that matters most aboard ship.**

| # | Step | Expected |
| --- | --- | --- |
| 4.1 | Stand on an open deck of the ship. Select **Compass Up**. Note the heading. | A warning appears that a phone compass can be deflected by the steel structure. |
| 4.2 | Compare the app's compass heading with the ship's own displayed heading (bridge display, cabin TV navigation channel, or a bridge announcement). | Record the difference in degrees. |
| 4.3 | Repeat beside a bulkhead, near a lifeboat davit, in a stairwell and in an interior corridor. | Record the difference at each. Large errors are expected and are the point of the test. |
| 4.4 | Switch to **Course Up**. | The chart orients to the ship's actual course over ground and should agree with the ship's heading to within a few degrees while under way. |
| 4.5 | Check the heading-source display in the Ship tab. | It says "Phone compass" or "GPS course" correctly, with a quality bar. |

Record: the compass error at each location, and whether Course Up agreed with the ship's
heading.

---

## 5. Course Up while travelling

Requires the ship to be under way at 8 knots or more.

| # | Step | Expected |
| --- | --- | --- |
| 5.1 | Select **Course Up**. | The chart rotates so the direction of travel is up. |
| 5.2 | Check the Ship tab. | Speed in knots and course in degrees are shown and match the ship's own figures to within a knot or two and a few degrees. |
| 5.3 | Watch during a course change. | The rotation is smooth, not jumpy, and does not oscillate. |
| 5.4 | Watch the heading-source label. | It reads "GPS course", or "Calculated course" if the device does not report a heading. |
| 5.5 | Enable **Follow My Ship** with **Find me**, keeping Course Up. | The chart rotates about your own position rather than about the screen centre. |
| 5.6 | Pan the chart by hand. | Follow mode is released and a **Resume following** button appears. Tap it; the chart returns. |
| 5.7 | While stopped in port or at anchor, watch Course Up. | The chart must **not** spin. Below about 1.5 knots the app should stop trusting course over ground and say so. |

Record: whether rotation was smooth under way, and whether it stayed stable at rest.

---

## 6. North Up fallback

| # | Step | Expected |
| --- | --- | --- |
| 6.1 | Select **North Up**. | The chart is fixed with true north at the top. |
| 6.2 | Tap the compass rose from any other mode. | It returns to North Up immediately. |
| 6.3 | Deny both permissions entirely and use the app. | It sits in North Up, says so, and everything historical works. |

---

## 7. Airplane Mode cold launch

**Do this before you lose signal, then again once at sea.**

| # | Step | Expected |
| --- | --- | --- |
| 7.1 | With a connection, open **Offline readiness** and run the check. | "N of N files cached and verified" and "The offline package is complete". Note N and the versions. |
| 7.2 | Tap **Ask the browser to keep the offline package** if offered. | Persistent storage is reported as granted, or the app says it was refused. |
| 7.3 | Turn on **Airplane Mode**. | — |
| 7.4 | **Force-quit the app** — swipe up and flick it away in the app switcher. | The app is no longer in memory. This is what makes it a cold launch. |
| 7.5 | Launch from the Home Screen. | It starts normally within a few seconds and shows the **OFFLINE** indicator. |
| 7.6 | Press GO and play the battle through at 120×. | The whole battle animates. Ships, dispatches, labels and the coastline are all present. |
| 7.7 | Open Ship, search for *Santísima Trinidad*, select her. | The full record appears, including sources and attribution text. |
| 7.8 | Open Help, Credits and Offline readiness. | All three render fully with no missing content. |
| 7.9 | Re-run the readiness check while offline. | It still verifies from the cache. |
| 7.10 | Leave Airplane Mode on and repeat 7.4–7.5 after several hours. | Still launches. |

Record: whether the cold launch succeeded, time to interactive, the verified file count, and
anything that failed to load.

---

## 8. Screen lock and returning to the app

| # | Step | Expected |
| --- | --- | --- |
| 8.1 | Start playback, then lock the screen with the side button. | — |
| 8.2 | Wait one minute, unlock and return. | The app is still there, playback has not jumped wildly, and the historical time is sensible. A slow or suspended tab must not skip the battle. |
| 8.3 | Switch to another app for two minutes, then return. | Same. Rendering resumes; nothing has crashed. |
| 8.4 | With sound enabled, background the app. | Sound stops or ducks, and resumes on return. |
| 8.5 | Repeat with playback paused. | The time is exactly where it was left. |

---

## 9. Low Power Mode

| # | Step | Expected |
| --- | --- | --- |
| 9.1 | Enable iOS Low Power Mode (Settings → Battery). | — |
| 9.2 | Play the battle at 60× with the dispatch panel open. | Still smooth enough to read; iOS may cap the frame rate. |
| 9.3 | Enable the app's own **Low-power mode** in Settings. | Fewer particles; the frame rate recovers. |
| 9.4 | Turn on the diagnostics overlay and record the frame rate in each combination. | — |
| 9.5 | Run for 30 minutes and note the battery drop. | Record the percentage. |

Record: frames per second with and without Low Power Mode, with and without the app's
low-power setting, and the battery drop over 30 minutes.

---

## 10. Bright daylight readability

Do this on deck, in direct sun, at maximum brightness.

| # | Step | Expected |
| --- | --- | --- |
| 10.1 | Read the historical clock in the control bar. | Legible at arm's length. |
| 10.2 | Read the ship names on the chart. | Legible when zoomed in to squadron level. |
| 10.3 | Read a dispatch in the right-hand panel. | Legible without shading the screen. |
| 10.4 | Distinguish British, French and Spanish hulls. | Distinguishable. If not, enable **High-contrast mode** and repeat. |
| 10.5 | Try **High-contrast mode** and **Colour-blind-friendly palette**. | Both improve legibility; status symbols remain readable. |

Record: which elements were hard to read, and whether high-contrast mode fixed them.

---

## 11. Landscape safe areas

| # | Step | Expected |
| --- | --- | --- |
| 11.1 | Landscape with the notch on the **left**. | No control is under the notch or the rounded corners. |
| 11.2 | Landscape with the notch on the **right**. | Same. |
| 11.3 | Check the bottom edge in both. | Nothing sits under the Home indicator; the control bar clears it. |
| 11.4 | Portrait. | The rotate suggestion appears; the panel becomes a bottom sheet; nothing is cropped and the page does not scroll horizontally. |
| 11.5 | Hold the phone one-handed in landscape. | The transport controls, the timeline and the panel handle are all reachable with the thumb. |

---

## 12. Pinch zoom and timeline scrubbing

| # | Step | Expected |
| --- | --- | --- |
| 12.1 | Pinch to zoom in and out on the chart. | Smooth; the point between your fingers stays put; the scale bar updates. |
| 12.2 | Zoom right in on *Victory* and *Redoutable* at 13:00. | Individual hulls, ensigns, masts and names are distinguishable. |
| 12.3 | Zoom right out. | The battle stays legible; the app refuses to zoom out to uselessness. |
| 12.4 | Two-finger pan while zoomed. | The chart pans; no ship is accidentally selected. |
| 12.5 | Double-tap. | Zooms in on the tapped point. |
| 12.6 | Tap a ship, then tap open water. | Selects, then clears the selection. |
| 12.7 | Drag the timeline slowly through 12:00–15:00. | The chart updates continuously; dispatches appear and disappear in step. |
| 12.8 | Drag rapidly back and forth ten times. | No duplicated dispatches, no stuck state; the same time always shows the same thing. |
| 12.9 | Swipe horizontally across the timeline. | Time moves. |
| 12.10 | Leave the app untouched for five seconds. | The controls fade; the minimal HUD remains with the time, playback state and GPS quality. Tap to bring them back. |

---

## 13. VoiceOver

| # | Step | Expected |
| --- | --- | --- |
| 13.1 | Enable VoiceOver (Settings → Accessibility). | — |
| 13.2 | Swipe through the control bar. | Every control announces a meaningful name. |
| 13.3 | Navigate to the timeline slider. | It announces "Historical time" and reads the ship's time and its precision. |
| 13.4 | Navigate the dispatch feed. | Each dispatch is read as text. |
| 13.5 | Open a ship record. | The whole record is read, including nationality, control, colours and sources. |
| 13.6 | Let the controls auto-hide, then swipe. | Focus must **not** enter the hidden controls. |

---

## 14. Reporting results back into CHECKLIST.md

For each item in section **AB** of [`CHECKLIST.md`](CHECKLIST.md):

1. Run the corresponding numbered step above.
2. Change the item's marker from `[ ]` to:
   - `✅` if it passed exactly as described;
   - `🟠` if it partly worked — and add a one-line note underneath saying what did not;
   - `⚠️` if it is blocked by a platform limitation — add the limitation and, if it belongs
     there, add it to the "Known browser limitations" section of `README.md`;
   - `❌` if it failed — add a one-line note, and open an issue.
3. Under the section heading, add a test-run record in this exact form:

   ```markdown
   > **Physical device run:** iPhone 12 Pro Max · iOS 18.5 · Safari 18.5 · 3 August 2026 ·
   > aboard MS Example, off Cádiz · tester: A. Kent
   > Frame rate 58–60 fps normal, 41 fps heaviest effects (diagnostics overlay).
   > Compass error on open deck +14°, in interior corridor +63°.
   > Cold Airplane Mode launch: pass, 2.1 s to interactive, 23 of 23 files verified.
   ```

4. If you recorded numbers — frame rate, compass error, battery drop, time to interactive —
   put them in the record. A bare "pass" tells nobody anything.
5. Commit with a message of the form
   `Record iPhone 12 Pro Max acceptance run, 3 August 2026`.
6. If any item is worse than `✅`, the checklist's own rule applies: the project is not
   complete, and the summary at the top of `CHECKLIST.md` must say so.
