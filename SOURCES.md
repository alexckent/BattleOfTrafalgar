# Sources

Every historical, geographic, media and technical source used in this project, with what it
was used for. The same registry is machine-readable in `data/curated/sources.json`, is
copied into `data/processed/sources.json`, and is rendered in the app's Credits and Sources
screen with each source's tier shown.

The tier policy is explained in [`HISTORICAL_METHODOLOGY.md`](HISTORICAL_METHODOLOGY.md).

---

## Tier 1 — contemporary records, national archives, specialist maritime museums

**Collingwood's Trafalgar despatch to William Marsden, 22 October 1805**
Printed in *The London Gazette Extraordinary*, 6 November 1805, issue 15858.
<https://www.thegazette.co.uk/London/issue/15858/page/1>
*Used for:* Vice-Admiral Collingwood's own account of the approach, the breaking of the
line and the close of the action; his rank and role as second in command; the description
of the Combined Fleet's line as irregular.

**Log of HMS *Victory*, 21 October 1805** — The National Archives, Kew, ADM 51/4514.
<https://discovery.nationalarchives.gov.uk/details/r/C1968>
*Used for:* times of the first firing, *Victory* breaking the line, Nelson being wounded and
Nelson's death; wind and weather notes for the day.

**Beatty, William. *Authentic Narrative of the Death of Lord Nelson*.** London: T. Cadell and
W. Davies, 1807. <https://archive.org/details/authenticnarrat00beatgoog>
*Used for:* Nelson wounded at about a quarter past one and dying at about half past four;
the sourced wording of his last hours. Beatty was *Victory*'s surgeon and was present.

**Royal Museums Greenwich — Battle of Trafalgar timeline.**
<https://www.rmg.co.uk/stories/maritime-history/battle-trafalgar-timeline>
*Used for:* the overall chronology of 21 October 1805; the Combined Fleet turning north
towards Cádiz in light wind; the British approach in two columns led by *Victory* and
*Royal Sovereign*; Nelson shot; Nelson's death; the end of the action.

**Royal Museums Greenwich — The Battle of Trafalgar.**
<https://www.rmg.co.uk/stories/maritime-history/battle-trafalgar>
*Used for:* strategic background, Nelson's plan, outcome and casualties.

**National Museum of the Royal Navy — HMS *Victory*.**
<https://www.nmrn.org.uk/visit-us/hms-victory>
*Used for:* the present-day status and custodian of HMS *Victory*, the only vessel in this
dataset for which a modern custodian is recorded.

**Royal Navy — The Battle of Trafalgar 1805.**
<https://www.royalnavy.mod.uk/news-and-latest-activity/features/trafalgar-day/battle-of-trafalgar>
*Used for:* 27 British ships of the line out of 33 British warships present; 33 Combined
Fleet ships of the line, comprising 18 French and 15 Spanish.

**OpenStreetMap contributors** — coastline and place data for southern Cádiz province,
retrieved 27 July 2026 through the Overpass API.
<https://www.openstreetmap.org/copyright> · <https://overpass-api.de/>
*Used for:* coastline geometry; the positions of Cádiz, Cabo Trafalgar, Conil de la
Frontera, Barbate, Vejer de la Frontera, Chiclana de la Frontera, San Fernando,
El Puerto de Santa María, Rota, Chipiona, Sanlúcar de Barrameda, Zahara de los Atunes and
Tarifa.
*Licence:* Open Database License (ODbL) 1.0 —
<https://opendatacommons.org/licenses/odbl/1-0/>

---

## Tier 2 — recognised scholarly monographs

**Adkin, Mark. *The Trafalgar Companion: A Guide to History's Most Famous Sea Battle and the
Life of Admiral Lord Nelson*.** London: Aurum Press, 2005. ISBN 978-1-84513-182-1.
*Used for:* ship complements and casualty figures, including alternative values where they
differ from *Broadside*; fleet order and division assignments; approximate times at which
individual ships struck their colours.

**Goodwin, Peter. *The Ships of Trafalgar: The British, French and Spanish Fleets, October
1805*.** London: Conway Maritime Press, 2005. ISBN 978-1-84486-015-9.
*Used for:* ship dimensions, rates, decks and construction details; the fate of individual
vessels after the battle; the basis of the rating-by-gun-count rule.

**Winfield, Rif. *British Warships in the Age of Sail*.** Seaforth Publishing.
*Used for:* ship-specific British armament establishments and dated ordnance fits,
including the carronade complements that the official rating excluded before 1817.

**Winfield, Rif, and Roberts, Stephen S. *French Warships in the Age of Sail*.** Seaforth
Publishing.
*Used for:* ship-specific and class-standard French armament fits, including obusiers and
carronades.

**Tredrea, John; García-Torralba Pérez, Enrique; Blasco Felip, Manuel; and Winfield, Rif.
*Spanish Warships in the Age of Sail*.** Seaforth Publishing.
*Used for:* Spanish armament fits and ratings, including obuses, carronadas, pedreros and
esmeriles.

**Clayton, Tim, and Craig, Phil. *Trafalgar: The Men, the Battle, the Storm*.** London:
Hodder & Stoughton, 2004. ISBN 978-0-340-83028-4.
*Used for:* the narrative sequence of the melee; the fire and explosion of the French
*Achille*; the gale of 22–29 October and the loss of the prizes.

**González-Aller Hierro, José Ignacio (ed.). *La Campaña de Trafalgar: Corpus
Documental*.** Ministerio de Defensa, Madrid. *(Tier 1: a documentary corpus.)*
*Used for:* contemporary Spanish ordnance returns for 1805, including battle-day and
near-battle-day armament for several vessels.

**James, William. *The Naval History of Great Britain*.** London, 1822–1824.
<https://www.e-rara.ch/download/pdf/22838061.pdf> *(Tier 1: near-contemporary.)*
*Used for:* reports of guns actually mounted at Trafalgar, which for several ships exceed
their official rates — James expressly recorded this — and the battle-day armament of
*San Ildefonso*.

---

## Tier 3 — encyclopaedic summaries, used as a structured starting point and cross-check

**English Wikipedia — "Battle of Trafalgar order of battle".**
<https://en.wikipedia.org/wiki/Battle_of_Trafalgar_order_of_battle>
Licence: CC BY-SA 4.0 — <https://creativecommons.org/licenses/by-sa/4.0/>
*Used for:* the initial structured list of participating vessels; gun counts, complements
and casualty figures; post-battle outcome strings for Combined Fleet vessels.
*Not used for:* Collingwood's rank, the wind direction, event timings, or anything about
vessel positions.

The exact page id, revision id and retrieval date used for the build are recorded in
`data/processed/wikipedia-import.json` and displayed in the app's Credits screen, together
with a permanent link to that revision. Content was obtained through the supported
MediaWiki Action API with a descriptive User-Agent; no rendered HTML was scraped.

**English Wikipedia — "Battle of Trafalgar".**
<https://en.wikipedia.org/wiki/Battle_of_Trafalgar> · CC BY-SA 4.0
*Used for:* cross-checking chronology and casualty totals.

**English Wikipedia — individual vessel articles** (73 of them, one per participating
vessel). CC BY-SA 4.0.
*Used for:* launch year, ship class and place of construction from the `Infobox ship`
fields, and a one-sentence factual summary of each vessel's later history. Each ship record
in the app carries that article's title, page id, revision id, retrieval date and licence.

**Three Decks — Warships in the Age of Sail.** <https://threedecks.org/>, retrieved
27 July 2026.
*Used as:* a **searchable index into the specialist armament literature above**, not as the
ultimate source. Its records identify the underlying printed works and, in some cases,
archival references, and it is those works that are cited. Where a Three Decks entry is
internally inconsistent — for example a *Formidable* record producing a total of 94 — it is
rejected and the printed source's value is used instead.

**Wikidata** — entities for the same 73 vessels.
<https://www.wikidata.org/> · CC0 1.0 —
<https://creativecommons.org/publicdomain/zero/1.0/>
*Used for:* stable vessel identifiers, and launch dates and vessel classes where the
Wikipedia infobox is silent.

---

## Media, artwork, fonts and sound

The chart artwork and sound remain original; twelve historical ship depictions are bundled
from Wikimedia Commons.

- **All artwork is original.** The vessel silhouettes are parametric vector shapes generated
  by `src/render/shipArt.ts` from each vessel's own recorded rate, gun count and number of
  decks. The ensigns are original vector renderings of the published 1801 British, 1794
  French and 1785 Spanish naval ensign specifications. The chart decoration, icons and
  launch mark are original vector work.
- **Twelve Wikimedia Commons ship depictions are bundled locally.** The pinned file titles,
  subject notes and accuracy qualifications are in `data/curated/ship-images.json`; the raw
  API evidence and normalized rights records are in `data/raw/wikimedia/ship-images*.json`.
  Every current file is marked public domain. The Credits screen lists each work, artist,
  date, qualification, source page and retrieval date.
- **No webfont is downloaded or bundled.** The interface uses the system serif
  (Georgia / Iowan Old Style / Times) and system sans-serif stacks already present on the
  device, so there is no font licence to satisfy and nothing to fetch at runtime.
- **All sound is synthesised at runtime** by the Web Audio API from original code in
  `src/audio/engine.ts` — sea and wind as filtered deterministic noise, rigging as damped
  resonances, gunfire as a noise burst through a low-pass sweep. No recorded sample from any
  source is bundled or used, and nothing whatsoever is taken from *Age of Empires* or any
  other commercial game.

---

## Technical sources and platform documentation

Consulted for platform behaviour; no code or asset was copied from any of them.

- Apple — *Add a website to the Home Screen on iPhone*, iPhone User Guide.
  <https://support.apple.com/guide/iphone/iph42ab2f3a7/ios>
- Apple — *Open a website as a web app on iPhone*, iPhone User Guide.
  <https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios>
- MDN Web Docs — Service Worker API, Geolocation API, DeviceOrientationEvent, Screen Wake
  Lock API, Storage API, Web Audio API, Pointer Events.
  <https://developer.mozilla.org/>
- W3C — Web Content Accessibility Guidelines (WCAG) 2.2.
  <https://www.w3.org/TR/WCAG22/>
- MediaWiki — Action API and attribution guidance.
  <https://www.mediawiki.org/wiki/API:Main_page> ·
  <https://www.mediawiki.org/wiki/Attribution_API>
- Wikimedia Commons — `imageinfo` API metadata and public-domain ship-image files, retrieved
  29 July 2026.
  <https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia>

---

## Software dependencies

Bundled at build time and served locally. No CDN, no runtime third-party request.

| Package | Licence | Role |
| --- | --- | --- |
| pixi.js | MIT | WebGL renderer for the chart |
| react, react-dom | MIT | Interface |
| vite, @vitejs/plugin-react | MIT | Build system |
| typescript | Apache-2.0 | Type checking |
| vitest, @testing-library/* | MIT | Unit and integration tests |
| @playwright/test | Apache-2.0 | End-to-end tests |
| ajv, ajv-formats | MIT | JSON Schema validation at build time |
| axe-core | MPL-2.0 | Automated accessibility checks (development only) |
| eslint, typescript-eslint and plugins | MIT | Linting |

Full details and obligations are in [`LICENSES.md`](LICENSES.md).
