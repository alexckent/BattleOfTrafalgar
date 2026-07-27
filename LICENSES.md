# Licences and obligations

Everything in this repository, what it is licensed under, and what you have to do about it.

---

## 1. This project's own code and artwork

**MIT** — see [`LICENSE`](LICENSE).

That covers all TypeScript, JavaScript, CSS, build scripts, the curated historical dataset
authored for this project, and **all original artwork**: the parametric vessel silhouettes,
the vector ensigns, the chart decoration, the application icons and the launch mark.

---

## 2. Historical text derived from Wikimedia projects

### English Wikipedia — CC BY-SA 4.0

Order of battle, gun counts, complements, casualty figures, post-battle outcomes, launch
years, ship classes, places of construction and one-sentence vessel summaries are derived
from English Wikipedia.

**Licence:** Creative Commons Attribution-ShareAlike 4.0 International
<https://creativecommons.org/licenses/by-sa/4.0/>

**Obligations, and how this project meets them:**

| Obligation | How it is met |
| --- | --- |
| Attribute the source | Every ship record stores and displays the article title, page id, revision id, retrieval date, source project and licence. The Credits and Sources screen names the order-of-battle article, its page id and its revision id, and links to the permanent revision URL. |
| Indicate changes | The methodology document states plainly that values were parsed, restructured, cross-checked and in places overridden by the curated layer, and each ship record shows the basis for derived values such as rate and launch year. |
| Link to the licence | The Credits screen links to the CC BY-SA 4.0 deed; so does this file. |
| ShareAlike | Adaptations of that text — the processed `ships.json` fields derived from it, and the derived prose in this repository — are available under CC BY-SA 4.0. The application code around them remains MIT; the two are separable. |

**Only short factual summaries and structured values are reproduced.** No Wikipedia article
is reproduced in full, and no long extract is used.

### Wikidata — CC0 1.0

Vessel identifiers, launch dates and vessel classes.
<https://creativecommons.org/publicdomain/zero/1.0/>

CC0 imposes no obligation, but attribution is given anyway: each ship record links to its
Wikidata item and names the licence.

### Wikimedia Commons

**Nothing is used.** No Commons image, sound or other media asset is bundled or referenced.
All artwork in this application is original.

---

## 3. Geographic data — OpenStreetMap, ODbL 1.0

Coastline geometry, land polygons and place names for southern Cádiz province.

**Licence:** Open Database License (ODbL) 1.0
<https://opendatacommons.org/licenses/odbl/1-0/>
**Copyright page:** <https://www.openstreetmap.org/copyright>

**Required attribution, reproduced in the app's Credits screen and on the chart legend:**

> © OpenStreetMap contributors

**Obligations, and how this project meets them:**

| Obligation | How it is met |
| --- | --- |
| Attribute | "© OpenStreetMap contributors" appears in the Credits and Sources screen, together with the retrieval date and the API used. |
| Keep the licence with the data | `data/processed/geography.geojson` carries a `metadata` block naming the source, licence, licence URL, attribution string, retrieval date, API, bounding box, simplification method and CRS. |
| Share Alike for a Derivative Database | The processed GeoJSON — a simplified, stitched extract — is a Derivative Database and is offered under ODbL 1.0. Its source is in this repository and can be regenerated with `npm run sync:data`. |
| Produced Work | The rendered chart is a Produced Work under the ODbL and carries the attribution notice above. |

---

## 4. Fonts

**None are bundled and none are downloaded.**

The interface uses the system serif stack (Georgia, Iowan Old Style, Times New Roman,
Times) and the system sans-serif stack (`-apple-system`, BlinkMacSystemFont, Segoe UI,
Roboto, Helvetica, Arial). These are fonts already present on the user's device. There is no
font file in this repository, no `@font-face` rule, and therefore no font licence to satisfy
and no font to fetch at runtime.

---

## 5. Sound

**No audio file exists in this repository.**

All sound is synthesised at runtime by the Web Audio API from original code in
`src/audio/engine.ts`. Sea and wind are filtered deterministic noise; rigging is a set of
damped resonances; a cannon is a noise burst through an exponential low-pass sweep. Nothing
is sampled, recorded or copied from any source — commercial, free or otherwise — and
specifically nothing from *Age of Empires* or any other game.

The consequences are that there is nothing to license, nothing to attribute, and the offline
package carries no audio bytes at all.

---

## 6. Software dependencies

All are bundled locally at build time. **No CDN-hosted script, stylesheet, font, map or
asset is used at runtime.**

### Runtime dependencies

| Package | Version | Licence |
| --- | --- | --- |
| pixi.js | 8.6.6 | MIT |
| react | 18.3.1 | MIT |
| react-dom | 18.3.1 | MIT |

### Build and test dependencies (not shipped to the browser)

| Package | Licence |
| --- | --- |
| vite, @vitejs/plugin-react | MIT |
| typescript | Apache-2.0 |
| vitest | MIT |
| @testing-library/react, /dom, /jest-dom, /user-event | MIT |
| @playwright/test | Apache-2.0 |
| ajv, ajv-formats | MIT |
| axe-core | MPL-2.0 |
| eslint, @eslint/js, typescript-eslint | MIT |
| eslint-plugin-react-hooks, eslint-plugin-react-refresh | MIT |
| globals | MIT |
| jsdom | MIT |
| @types/* | MIT |

`axe-core` is MPL-2.0. It is used only in the test suite and is never bundled into `dist/`,
so the MPL's file-level copyleft does not reach the shipped application. Its source is
available from <https://github.com/dequelabs/axe-core>.

Exact resolved versions and their integrity hashes are pinned in the committed
`package-lock.json`. To reproduce the dependency licence list:

```bash
npm ls --all --json > dependencies.json
```

---

## 7. Trademarks and third-party interface elements

This application deliberately uses **no** artwork, interface element, sound, font, icon or
other proprietary asset from *Age of Empires* or from any other commercial game or product.
The visual identity — a period nautical chart crossed with a legible real-time-strategy
interface — is an original design created for this project.

Ship names, place names and the names of historical persons are used descriptively, as
matters of historical fact.

---

## 8. Summary of what you must do if you reuse this

1. Keep the MIT notice for the code and original artwork.
2. Keep "© OpenStreetMap contributors" visible wherever the chart is shown, and keep the
   ODbL notice with the geographic data.
3. Keep the Wikipedia attribution — title, page id, revision id, retrieval date, licence —
   with any Wikipedia-derived values, and license adaptations of that text under
   CC BY-SA 4.0.
4. That is all. There is no font, sound or image licence to worry about, because there are
   no third-party fonts, sounds or images.
