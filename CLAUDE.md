@AGENTS.md

# Datakart — Project Guide for Claude

## What is this?
A portfolio project showcasing Norwegian open geodata on interactive maps. Built to impress during job interviews. Deployed on Vercel (free tier, 10s serverless timeout). Functions run in Stockholm (`"regions": ["arn1"]` in vercel.json) because nearly every upstream (Kartverket, Geonorge, SSB, NVE, MET.no) and nearly every user is in Norway — the default US East region made each upstream call cross the Atlantic twice.

## Tech Stack
- **Framework:** Next.js 16.2.1 (Turbopack) — see AGENTS.md for version caveats
- **React:** 19.2.4
- **Maps:** Leaflet 1.9.4 + react-leaflet 5.0.0 + react-leaflet-cluster
- **Styling:** Tailwind CSS 4 + shadcn/ui (base-ui)
- **Charts:** Recharts (via shadcn/ui chart components)
- **Animation:** motion.dev (~3KB) — scroll/hover animations on landing page (src/components/motion.tsx). Entrance `<FadeIn>` is CSS-only (`.fade-up` in globals.css) so above-the-fold content is visible from first paint — never ship `opacity:0` in SSR HTML for hero content
- **Tiles:** Kartverket WMTS (topo + topograatone + sjokartraster) + OpenTopoMap (terreng)
- **Icons:** lucide-react
- **Font:** Nunito Sans, **self-hosted** via `next/font/local` (`src/assets/fonts/`, latin + latin-ext split by unicode-range, one @font-face per weight 300/400/600/700/800 like the old Google setup so `font-medium` still renders as 400, metric-matched fallback in globals.css). Both files are declared as family `"Nunito Sans"` and `--font-sans` names it directly — **never chain `var(--font-…)` variables in `--font-sans`/`--font-heading`**: `html { @apply font-sans }` means one undefined variable drops the whole site to Times New Roman whenever HTML and CSS come from different builds (tab open across a deploy, stale dev cache). Never switch back to `next/font/google` — Turbopack intermittently fails the whole build when Google returns extensionless font URLs. `src/app/fonts/` is git-ignored (local experiments)

## Project Structure

```
src/app/
  page.tsx              — Landing page: photo hero (Lofoten banner, "Datakart" as H1, kommune search), then stacked section headings (eyebrow above one bold sentence, left-aligned with the cards), "Mest populært" image cards (Høydekart first, then Boligpriser, Stedsprofil, Valgkart — build-time art + one real fact each; no Energikart, the Energi theme card already leads there) and the three category cards (build-time art too, one texture each: schools/barnehager dots / charging-capacity hexagons / verne + hytter). Every number on the data cards comes from `src/lib/home-facts.ts` — never type a count into them (the two counts in "Om prosjektet" are still hand-typed and due for their own pass). A gradient/promise-headline hero was tried in Oct 2026 and reverted: a dark hero needs the whole page to follow, and the off-white sections below didn't
  not-found.tsx         — 404 page (Norwegian)
  lading/page.tsx       — Charging stations map («Ladekart Norge»). Intro + FAQ below the map; every number in them (and the description) is counted from stations.json at build time via charging-facts.ts — never type a count
  hytter/page.tsx       — Tourist cabins map
  lonn/page.tsx         — "Inntektskart": income choropleth with three datasets (lønn per person / husholdning etter skatt / månedslønn bor vs. jobber). Below the map a server-rendered "Hva tjener folk i Norge?" block (national figures, top/bottom 10, the 10 largest kommuner, bor-vs-jobber examples), Dataset + FAQPage JSON-LD. Every figure and year comes from inntekt.json via src/lib/inntekt-facts.ts. Traffic spikes the day Skatteetaten publishes the tax lists (early December)
  vern/page.tsx         — Protected areas choropleth
  bolig/page.tsx        — Housing prices bubble map
  map/page.tsx          — "Høyde over havet" elevation + weather map (top traffic page). Static; the content lives in components/elevation-page.tsx: crawlable intro, "Norges høyeste fjell" section (Galdhøpiggen + Glittertind only — heights verified) and FAQ (FAQPage JSON-LD) below the map
  map/punkt/page.tsx    — Dynamic twin of /map for links to a point: next.config.ts rewrites /map?lat=&lon= here (browser keeps the /map URL). Fetches the point's height on the server (2.5s cap, React cache shared with generateMetadata) and renders it as text + in title/description/og:url, so crawlers, AI assistants and link previews see the number. Kartverket down → page renders without the answer. Canonical stays /map
  energi/page.tsx       — Category landing for Energi (hub for /energikart, /magasin, /lading)
  natur/page.tsx        — Category landing for Natur (hub for /map, /hytter, /vern)
  samfunn/page.tsx      — Category landing for Samfunn (hub for Stedsprofil, /bolig, /lonn, /helse, /skoler, /kostnader, /valg, /prisvekst)
  energikart/page.tsx   — Energy (wind + hydro) map with the build-out "Tidslinje" (see energy-timeline.tsx). Renamed from /energi in May 2026; conditional 301 in next.config.ts preserves Stedsprofil deep links (?lat=&lon=&z=)
  magasin/page.tsx      — Reservoir monitor map («Fyllingsgrad i vannmagasinene nå»). ISR (`revalidate = 3600`): server-renders NVE's latest week below the map — national fill level, change since last week, NVE's median for the week, table per prisområde NO1–NO5. Reservoir count + volume read from reservoirs.json (traced into the ISR function). NVE down → a sentence without the number, never a failed build
  prisvekst/page.tsx    — Inflation dashboard (KPI, categories, trends)
  vindkraft/page.tsx    — Wind power plants map (unlisted deep link, not in nav/sitemap; `robots: noindex` with a self-canonical)
  kommune/page.tsx      — Kommuner index (searchable list grouped by fylke, keyboard nav)
  kommune/[slug]/page.tsx — Stedsprofil (dashboard per kommune, SSG at build time)
  kommune/[slug]/opengraph-image.tsx — Dynamic OG image per kommune
  skoler/page.tsx       — Schools and kindergartens map (NSR + NBR from UDIR)
  helse/page.tsx        — Fastlege choropleth (SSB 12005) with optional OSM overlay for sykehus/legevakt
  kostnader/page.tsx    — Cost-of-living choropleth: kommunale gebyrer (SSB 12842) + eiendomsskatt (SSB 14674) with Sammenlign feature
  kostnader/opengraph-image.tsx — Dynamic OG image for /kostnader
  valg/page.tsx         — Election results choropleth: stortingsvalg + kommunestyrevalg per kommune (Valgdirektoratet) — type/year selectors, comparison sheet, "Tidslinje" 1945–2025, FAQ. Below the map a server-rendered table of all 21 Stortingsvalg (from valg-historikk.ts) so the timeline's facts are crawlable
  eiendom/page.tsx      — Tomtegrenser map: click (zoom-gated ≥12, crosshair cursor) or address search → parcel polygon from matrikkelen with gnr/bnr, accuracy class, and geodesic area (m² + mål)
  personvern/page.tsx   — Privacy policy page. Has a "KI-assistenter (MCP-server)" section and an English MCP summary — it is the privacy URL in the Connectors Directory listing, so update it when the MCP server starts receiving or forwarding anything new
  ki/page.tsx           — "Datakart i Claude og ChatGPT": user-facing docs for the MCP server (connect in Claude / Claude Code / ChatGPT, the tools, example questions, limits, privacy, visible FAQ mirrored in FAQPage JSON-LD, English summary). Documentation URL of the Connectors Directory listing — add every new tool here
  api/
    bolig/route.ts      — SSB housing price data (table 06035)
    kommuner/route.ts   — GeoJSON kommune boundaries (static file)
    protected-areas/    — SSB verne data
    weather/route.ts    — MET.no proxy (30min cache). Optional `altitude` (whole metres) → MET corrects temperature for real terrain height; lat/lon rounded to 4 decimals
    wind-power/route.ts — NVE wind power proxy (1h cache)
    energy/route.ts     — NVE wind + hydro proxy (1h cache)
    reservoirs/route.ts — National fill level for the map's corner (NVE latest week via reservoir-fill.ts, 1h fetch cache). Polygons are static (reservoirs.json)
    charging-status/route.ts — Enova real-time WebSocket token (requires ENOVA_RT_API_KEY)
    hydro-station/route.ts — NVE HydAPI live river data (requires API key)
    inflation/route.ts  — SSB KPI + KPI-JAE + Norges Bank rate + Eurostat HICP
    sok/route.ts        — Geonorge adresser proxy (free-text + punktsok), 1h edge cache + SWR
    eiendom/route.ts    — Kartverket åpent eiendoms-API proxy (parcel polygons at a point), 1h edge cache + SWR
    mcp/route.ts        — Public read-only MCP server (mcp-handler 2, stateless Streamable HTTP, no auth) at https://www.datakart.no/api/mcp. Two tools: `hoyde_over_havet` (lat/lon or a Norwegian address → moh., source, link to /map) and `kommune_profil` (kommune name — Sami/Kven too — or kommunenummer → Stedsprofil key facts + link; ambiguous names like Herøy/Våler return the candidates, never a guess; reads kommune-profiles.json, which nft traces into the function). Tool descriptions in English (read by models), answers in Norwegian, errors as `isError` results. Named in the /map FAQ so people can add it to Claude/ChatGPT as a connector. Details and curl tests: docs/mcp.md

src/components/
  navbar.tsx            — Shared nav with grouped dropdowns (Energi/Natur/Samfunn) + mobile sheet
  *-map.tsx             — Map components (one per page)
  *-map-loader.tsx      — Dynamic import wrappers (ssr: false), all include MapLoading skeleton except kommune-mini-map-loader.tsx (plain `animate-pulse` div, 320px, for the inline Stedsprofil map)
  energy-detail-sheets.tsx — Extracted detail sheets for energy plant, oil/gas, and havvind
  energy-timeline.tsx   — /energikart "Tidslinje": hydro/wind/oil-gas appear by first year in operation (1900→today). Imperative `TimelineEngine` (one rAF loop, wall-clock pop-in) drawing on a custom `DotCanvas` layer that repaints every dot per frame — Leaflet's per-marker canvas left slivers on scrub-back. Canvas scales with zoomanim (not hidden). Click a dot → popup → "Åpne i kartet" selects the plant (turns on small plants if <10 MW). Wind year = NVE `forsteidriftdato`
  timeline-panel.tsx    — Shared timeline chrome (/energikart + /valg): floating panel, play/pause, big year, framing around the panel (quarter-step zoom for the opening flight only, scrolls to top on mobile because the page hides its header and Chrome's scroll anchoring would push the map up)
  energy-map-helpers.tsx — Shared energy map helpers, icon factories, and re-exports shared TILE_LAYERS/TileLayerKey
  health-detail-sheet.tsx — Extracted detail sheet + sub-components for /helse
  health-map-helpers.ts — Shared types, constants, and helpers for /helse
  kostnader-detail-sheets.tsx — Extracted detail + comparison sheets for /kostnader
  kostnader-map-helpers.ts — Shared types, constants, and helpers for /kostnader
  inflation-dashboard.tsx — Prisvekst dashboard (Recharts charts, target badges, category breakdown)
  kommune-index.tsx     — Client component for /kommune index search + list (keyboard nav, Sami-aware)
  kommune-mini-map.tsx  — Interactive Leaflet map for Stedsprofil "Plassering" section (polygon + 6 layer pills)
  kommune-mini-map-loader.tsx — Dynamic wrapper for kommune-mini-map (ssr: false); inline pulse-div placeholder, not MapLoading
  kommune-weather.tsx   — Client weather card for Stedsprofil (fetches /api/weather)
  schools-map.tsx       — /skoler map: schools + kindergartens with independent cluster toggles
  schools-map-loader.tsx — Dynamic wrapper for schools-map (ssr: false)
  health-map.tsx        — /helse map: fastlege choropleth (3 metric segmented control) + optional OSM marker overlay with click-to-details compact card. Detail sheet in health-detail-sheet.tsx
  health-map-loader.tsx — Dynamic wrapper for health-map (ssr: false)
  kostnader-map.tsx     — /kostnader map: cost-of-living choropleth (2 metric segmented control: gebyrer total + eiendomsskatt 120 m²). "Ingen eiendomsskatt" rendered as positive light-green fill. Detail + comparison sheets in kostnader-detail-sheets.tsx
  kostnader-map-loader.tsx — Dynamic wrapper for kostnader-map (ssr: false)
  home-kommune-search.tsx — Client component on landing hero: diacritic-aware autocomplete over all 357 kommuner, keyboard nav, routes directly to /kommune/[slug]. Data loaded at build time via server-component prop passing
  minimal-card.tsx      — Single shared card style for the home (categories + Mest populært strip) AND the category landing pages. Icon inline with the title, description full width. `compact` = tighter padding/type; `image` (StaticImageData) adds a picture strip + arrow — 16:10 on compact cards; full-size cards crop to 2:1 while they sit one per row (below md) so three stacked theme cards don't become a wall of pictures on phones. Hover = 2px lift + press, focus ring
  category-hero.tsx     — Reusable hero for /energi, /natur, /samfunn — back-to-home link + eyebrow + big title + ~80-word editorial intro
  valg-map.tsx          — /valg map: party-colored choropleth, type/year selectors (st 2025/2021, ko 2023/2019), white-halo hover, compare sheet. Winners go through `storstParti()` on load (never the "Andre" summary row); colourless lists share one "Andre lister" legend row — see docs/maps/valg.md
  valg-timeline.tsx     — /valg "Tidslinje": Stortingsvalg 1945–2025 from historikk.json, winner fill with opacity by winning share, CSS cross-fade (`.valg-timeline` in globals.css). Owns the kommune colours via the page's `geoStyle` (react-leaflet re-applies `style` on every parent render, so the styler must live there, not in direct setStyle calls). Hover/tap → kommune's top 3 in the panel
  eiendom-map.tsx       — /eiendom map: address search or zoom-gated map click → matrikkel parcel polygon + compact card/detail sheet. Area via src/lib/geodesic-area.ts (turf-style spherical, no projection). Owner data NOT in open API — links to Kartverket's Se eiendom
  eiendom-map-loader.tsx — Dynamic wrapper for eiendom-map (ssr: false)
  elevation-page.tsx    — Server component shared by /map and /map/punkt: metadata, intro, peaks, FAQ (+ JSON-LD), and the "Høyde for punktet i lenken" answer card when given a point
  valg-map-loader.tsx   — Dynamic wrapper for valg-map (ssr: false)
  footer.tsx            — Shared footer with three-column layout (brand / Utforsk grouped by theme / Ressurser)
  bar-sparkline.tsx     — Shared year-by-year bar chart used in detail sheets (bolig trend + compare, helse kapasitet, energi oil/gas production). Hover/touch-drag/arrow keys show a clamped tooltip with the exact value; supports null years ("Ingen data"), a shared `max` for side-by-side charts, and a `baseline` for narrow-band series
  map-icons.tsx         — Shared L.divIcon factories: chargingIcon, cabinIcon, reservoirIcon, schoolIcon, kindergartenIcon, healthIcon + re-exports of energyIcon from energy-map-helpers
  ui/                   — shadcn/ui primitives (includes chart.tsx for Recharts wrappers)

src/lib/
  fylker.ts             — Hardcoded 15 counties with coords + zoom, isInNorway(), OSLO default
  map-utils.tsx         — Shared map infrastructure: TILE_LAYERS + KV_ATTRIBUTION (tile URL constants), useMapCore (loading/error/tile state), useGeolocation (navigator + fallback), useCompare<T> (Sammenlign state machine), FlyTo, interpolateColor, DataDisclaimer, shared types (Suggestion, Address, KommuneEntry, TileLayerKey), useDebounceRef, useSearchAbort
  use-hash-selection.ts — URL hash deep linking hook for selection state (#kommune-<id>, #station-<id>, etc.)
  safe-fly.ts           — safeFlyTo / safeFlyToBounds: crash-proof wrappers around Leaflet's flyTo/flyToBounds (see "Shared map hooks")
  use-initial-position.ts — Reads ?lat=&lon=&z= on mount and fires a callback (deep linking from Stedsprofil to maps)
  kommune-profiles.ts   — Reads public/data/kommune-profiles.json, exports getProfileBySlug / getAllKommuner / getTotals. Module-level cache is **mtime-invalidated** — re-stats the file on each load and reloads when the JSON's mtime changes, so rebuilding profiles via `build-kommune-profiles.mjs` in a running dev server is picked up automatically.
  kommune-slug.ts       — Pure function that mirrors the build-time slugify logic (knr-name) for client-side URL construction, plus `normalizeKommuneNavn()` (lowercase + Norwegian/Sami diacritics) shared by the /kommune search, the landing-page search and the MCP lookup
  kommune-fakta.ts      — Server-only. `finnKommune()` (knr / exact name or any part of a bilingual name / name + fylke / substring; returns all candidates for shared names) and the Stedsprofil facts + Norwegian text for the MCP tool `kommune_profil`
  storst-parti.ts       — `storstParti()`: largest real party in a kommune's election result, skipping the "Andre" group (and returning it when it's larger). Used by Stedsprofil Politikk + JSON-LD and the MCP tool
  nb.ts                 — `nb()` nb-NO thousands formatter, re-exported by home-facts.ts; import it from here in server code that shouldn't pull in home-facts' st-2025.json
  health-summary.ts     — Shared `synthesizeHealth()` helper used on /helse and Stedsprofil — turns 3 fastlege metrics into a plain-Norwegian one-line sentence with good/mixed/bad/neutral tone
  utm.ts                — UTM zone 33N → WGS84 conversion (for NVE ArcGIS data)
  hoyde.ts              — Server-side Kartverket høyde-API + Geonorge address lookup for /map/punkt and /api/mcp (`hentHoyde` throws on outage, returns `moh: null` for "no data"; 30-day fetch cache), plus `parsePunkt` / `punktSti` / `formatDatakilde` shared with the map
  parse-coordinates.ts  — Parses pasted coordinates (decimal, decimal comma, Apple Maps °N/°E, Google DMS, Garmin decimal minutes) + isWithinNorway(); used by /map search
  party-colors.ts       — Norwegian party colors (saturated fills + WCAG-AA-compliant text variants) + `partyShort()` display names, incl. historical NKP / FELLES for the 1945– timeline; used by /valg and Stedsprofil Politikk section
  utils.ts              — cn() helper
  inntekt.ts            — Client-safe types for inntekt.json + `yoyPct` / `formatKr` / `formatPct`
  inntekt-facts.ts      — Server-only. Reads inntekt.json (mtime-cached) and joins kommune-profiles for names/slugs: national figures, top/bottom 10 by wage, largest kommuner, bor-vs-jobber extremes, Oslo ranks — feeds /lonn's server section, metadata, FAQ and OG image
  mcp.ts                — `MCP_URL`, the public MCP endpoint, shared by the /map FAQ, /ki and /personvern
  reservoir-fill.ts     — NVE magasinstatistikk: `fetchLatestFill()` (HentOffentligDataSisteUke, ~2.5 KB, national + NO1–NO5, + weekly median from HentOffentligDataMinMaxMedian). Throws on upstream failure; shared by /magasin and /api/reservoirs. Never use the ~5 MB HentOffentligData history endpoint (over Next's 2 MB fetch cache)
  charging-facts.ts     — Server-only. /lading counts from stations.json (stations, points, ≥50/≥150 kW, top fylker/operators, connector totals, parking and 24h shares)
  home-facts.ts         — Server-only. Landing-page numbers derived from kommune-profiles.json + valg/st-2025.json (kommuner, enebolig price extremes for the latest SSB year, population extremes, top-3 winning parties); re-exports `nb()` from nb.ts
  valg-historikk.ts     — Server-only. Per-election summary of historikk.json (largest party nationally, top 3 by kommuner won, kommune count) for the crawlable table on /valg

scripts/
  fetch-stations.mjs    — Build-time: fetches ALL charging stations → public/data/stations.json. Decodes the HTML entities NOBIL sends (`&amp;`, `&#039;`) and trims operator/owner names (trailing parenthesis dropped, "X Kommune" → "X kommune": Oslo is "Oslo Kommune (BYM – Bymiljøetaten / Oslo Municipality)" in NOBIL), since the map card and the /lading FAQ show them
  fetch-cabins.mjs      — Build-time: fetches ALL cabins → public/data/cabins.json
  fetch-production.mjs  — Build-time: fetches yearly oil/gas production from Sodir → public/data/production.json
  fetch-reservoirs.mjs  — Build-time: fetches reservoir polygons from NVE → public/data/reservoirs.json
  fetch-kommuner.mjs    — Build-time: fetches kommune boundaries GeoJSON → public/data/kommuner.geojson
  fetch-finn-locations.mjs — Build-time: scrapes Finn.no realestate page, extracts hierarchical location codes, matches each kommune → public/data/finn-locations.json
  fetch-schools.mjs     — Build-time: lists active schools (NSR) and barnehager (NBR) from UDIR, fetches per-orgnr detail for coordinates and stats in a 20-wide pool → public/data/schools.json
  fetch-health.mjs      — Build-time: Overpass query (scoped to Norway via `area["ISO3166-1"="NO"]`) for `amenity=hospital` and `amenity=clinic`, classifies into sykehus / legevakt / privatklinikker → public/data/health.json
  fetch-valg.mjs        — Build-time: fetches Stortingsvalg 2025/2021 + Kommunestyrevalg 2023/2019 from valgresultat.no (Valgdirektoratet). Remaps pre-2024 kommunenummer to current geometry via fylke-prefix table + name normalization (Sami/Kven secondary names, "Aurskog-Høland" whitespace, "Nes, Buskerud"→Nesbyen rename) → public/data/valg/{type}-{year}.json + index.json manifest
  fetch-inntekt.mjs     — Build-time: SSB 06944 (household income after tax, median), 14780 (preliminary wage income per person, residents 17+ with wages, + men/women) and 12852 (median monthly wage by where people live vs work), newest year via `filter: "top"` → public/data/inntekt.json. Per-kommune previous year only for wages: 06944 keys older years by that year's kommunenummer. Must run before build-kommune-profiles, which reads the file
  fetch-valg-historikk.mjs — Manual (NOT in prebuild — history doesn't change; rerun after an election or kommune reform): SSB 08092 votes per historical kommune 1945–2025 + Klass 131 change history → shares per party group on today's 357 kommuner → public/data/valg/historikk.json. Matches each region by code AND name at election date (SSB reuses codes, `0701u`), split kommuner → main successor, later-split kommuner inherit the parent's shares. Lineages: Bondepartiet→Sp, ALP→FrP, SF/SV-forbund→SV, RV→Rødt; joint lists → FELLES. Checks per election: all mapped, kommune sum = national, all 357 present
  build-kommune-profiles.mjs — Build-time: composes SSB population/income/bolig/vern/fastlege (12005) + kommunale gebyrer (12842) + eiendomsskatt (14674) + eierstatus (14891) + boligtyper (06265) + utdanningsnivå (09429) + nasjonale prøver (12255) + NVE plants + UDIR schools/barnehager + valg results (latest st + ko) + static files via point-in-polygon and kommunenummer grouping into one profile per kommune → public/data/kommune-profiles.json + public/data/fastlege.json + public/data/kostnader.json. Also calls `generateSnapshot()` from `generate-snapshot.mjs` for each profile so the 3-sentence narrative is baked into the output JSON.
  build-thumbs.mjs      — `npm run thumbs`. Draws the landing-page card pictures as SVG, rasterised with sharp → src/assets/thumbs/*.webp (committed). Mest populært: Sør-Norge in one shared 16:10 frame (`hoydekart` = terrain lines — Unknown Pleasures-style ridgelines raised by real elevation from scripts/data/terrain.png, Bergen coast to the Swedish border, ^1.5 so the lowlands stay flat; plus valg choropleth, bolig bubbles, stedsprofil population tints). Theme cards, one texture each so they don't read as more copies of those maps: `samfunn` = every school (brand blue, sized by pupils) and barnehage around Oslofjorden, `energi` = every NOBIL charger in Sør-Norge binned into 14px hexagons tinted by installed capacity (max kW × charge points, log scale, hydro cyan — hexes so it isn't a second dot map next to Samfunn), `natur` = verne share + turisthytter around Jotunheimen (cabins point-in-polygon filtered — cabins.json's Overpass bbox reaches into Sweden/Finland). Zoomed frames draw full-res kommuner.geojson. No network, no tiles; rerun after a data refresh. Imports partyFill from src/lib/party-colors.ts (Node type-stripping)
  fetch-terrain.mjs     — One-off, NOT in prebuild (terrain doesn't change). Downloads Mapzen Terrain Tiles (AWS Open Data, terrarium z8; Norway's data is Kartverket's DTM) for Sør-Norge, resamples to a ~1 km lat/lon grid → scripts/data/terrain.png (8-bit grey, 1 level = 10 m, sea clamped to 0) + terrain.json (bounds/size/scale). Committed; only build-thumbs reads it. Credited on /kilder
  analytics-report.mjs  — Monthly Markdown report (GA4 + Search Console, month vs previous month, opportunities, and before/after for each SEO change in the `TRACKED` list — add new SEO changes there with their date). No numbers in the file; everything read live
  render-report-html.mjs — Data JSON + Claude's findings JSON (+ optional idea JSON) → one offline HTML page in plain Norwegian (stat tiles, 6-month column chart, bar lists, "Nesten der" cards, "Neste idé for Datakart" with catalogue links and the searches behind it, before/after dumbbells, apex-share meter, "Vis tallene" tables). Single brand-blue series; before/after = #9fb4ca/#24374c light, #3d5570/#a8c5e4 dark (validated). Escapes all Google strings
  monthly-report.sh     — Runs analytics-report.mjs (Markdown + JSON), pipes the Markdown into `claude -p --tools "" --strict-mcp-config` twice (English findings for the .md, plain-Norwegian JSON for the page), runs the search-demand → Claude topics → catalogues → Claude idea chain (optional: the report is made without it on any failure), renders the HTML, saves everything in ~/Documents/Datakart-rapporter/, opens the page, notifies. Scheduled by the Claude desktop app task «Datakart månedsrapport» (09:00 on the 4th, ~/.claude/scheduled-tasks/datakart-monthly-report): runs the script, opens the page, summarises it in an app session and diagnoses failures from the log. No email (owner's choice, Dec 2026). `--install` = launchd alternative at 09:00 on the 4th–10th (label no.datakart.monthly-report, log ~/Library/Logs/datakart-monthly-report.log; finished months are skipped, so a failed run retries the next day) — never both. Claude auth: the CLI login expires (it did by Dec 2026) — a `claude setup-token` token in Keychain service `datakart-report-claude` is exported as CLAUDE_CODE_OAUTH_TOKEN (only if it starts with sk-ant-oat; anything else falls back to the normal login). Test runs: DATAKART_REPORT_DIR=<dir> DATAKART_REPORT_QUIET=1. Reports must never be committed (public repo)
  search-demand.mjs     — Monthly search demand → open data → next idea, for the report. `signals`: Search Console searches that at least doubled + searches where Datakart only shows on page 2+ (position > 10), Google autocomplete for ~20 data-question SEEDS (unofficial endpoint, no volumes) and suggestions new since last month's .demand.json, plus the site's pages (title + meta description) read from src/app — without descriptions Claude claimed pages lacked things they have. `datasets`: Claude's topics looked up in SSB PxWebApi v2 table search, Geonorge kartkatalog (open datasets) and data.norge.no (open data); SSB/data.norge results must contain the keyword stem in the title (they match on variable values too). `idea`: keeps only dataset URLs a catalogue returned, titles from the catalogue, never from the model. `prompt topics|idea` prints the two Claude prompts (they live next to the parsers)
  lib/report-format.mjs — nb-NO formatting + page names (Høydekart, Kommune: Bodø) for the report page
  lib/google-api.mjs    — Shared GA4 / Search Console access (service-account JWT, no deps) for the two analytics scripts
  analytics.mjs         — Manual, read-only GA4 + Search Console reports (overview / pages / sources / hosts / queries / gsc-pages / query-pages <path>). Service-account JWT signed with node:crypto, no deps. Key at ~/.config/datakart/ga-service-account.json (outside repo); GOOGLE_SERVICE_ACCOUNT_KEY / GA_PROPERTY_ID=531544346 / GSC_SITE=sc-domain:datakart.no in .env.local. Use it to check what search traffic actually lands on before SEO work
  generate-snapshot.mjs — Pure (no fetches) helper imported by build-kommune-profiles.mjs. Takes a profile + rank totals and returns a `string[]` of 3 sentences: rule-based notability scoring picks the top 3 distinct themes from ~13 candidates (bolig / gebyr / income / vern / hytter / sykehus / fastlege / skoler / nasjonale prøver / demografi-eier / demografi-boliger / demografi-utdanning / geografisk filler). Templates are deliberately factual — never LLM-generated.

public/data/
  stations.json         — Pre-built charging station data (committed to repo)
  cabins.json           — Pre-built cabin data (committed to repo)
  production.json       — Pre-built Sodir yearly field production data (committed to repo)
  reservoirs.json       — Pre-built NVE reservoir polygons (committed to repo)
  kommuner.geojson      — Pre-built kommune boundary GeoJSON (committed to repo)
  finn-locations.json   — Pre-built kommune → Finn.no location code map (committed to repo)
  schools.json          — Pre-built NSR + NBR data (schools and barnehager with coordinates)
  health.json           — Pre-built OSM health data (sykehus + legevakt + privatklinikker, optional overlay on /helse)
  fastlege.json         — Pre-built SSB 12005 fastlege data — all 357 kommuner, 18 metrics latest year + trend for 3 primary. Consumed by /helse choropleth
  inntekt.json          — Pre-built income data (fetch-inntekt.mjs) — all 357 kommuner: husholdning, lonn (+ prev year, menn, kvinner, persons), manedBor, manedJobb, plus national figures and year/table per dataset. Consumed by /lonn (map + server section) and Stedsprofil via kommune-profiles.json
  kostnader.json        — Pre-built cost-of-living data — all 357 kommuner, gebyrerTotal (SSB 12842) + eiendomsskatt120m2 / Promille (SSB 14674) + full gebyr breakdown per kommune. Consumed by /kostnader choropleth
  valg/                 — Per-(type, year) election results from Valgdirektoratet:
    index.json          — manifest listing available elections
    st-2025.json        — Stortingsvalg 2025 (357 kommuner)
    st-2021.json        — Stortingsvalg 2021 (356, Haram missing — was inside Ålesund)
    ko-2023.json        — Kommunestyrevalg 2023 (357)
    ko-2019.json        — Kommunestyrevalg 2019 (356)
    historikk.json      — Stortingsvalg 1945–2025 on today's kommuner (shares per party group), for the /valg timeline. 2021/2025 match valgresultat.no within ±0.05 pp
  kommune-profiles.json — Pre-built per-kommune profile data for Stedsprofil (committed to repo)
```

## Map Architecture Patterns

### Four data loading patterns:
1. **Build-time static** (charging, cabins, production, reservoirs, kommuner, income, fastlege, kostnader) — Data fetched at build time, saved as static JSON/GeoJSON, loaded on mount
2. **Preload on mount** (vern, bolig) — API call loads ALL data, renders everything client-side
3. **Per-request** (elevation, weather) — Fetch on user interaction
4. **Real-time WebSocket** (charging status) — API route fetches temporary WSS URL from Enova, client connects and receives live updates. Status stored in ref (not state) to avoid re-rendering all markers. Auto-reconnects every 30s (JWT expires ~60s).

### Build-time data pipeline:
- `scripts/fetch-stations.mjs`, `scripts/fetch-cabins.mjs`, `scripts/fetch-production.mjs`, `scripts/fetch-reservoirs.mjs`, `scripts/fetch-kommuner.mjs`, `scripts/fetch-finn-locations.mjs`, `scripts/fetch-schools.mjs`, `scripts/fetch-health.mjs`, `scripts/fetch-valg.mjs`, `scripts/fetch-inntekt.mjs`, and `scripts/build-kommune-profiles.mjs` run as `prebuild` hook
- Overpass scripts try 3 mirrors with retry; if all fail, keeps existing data
- Frontend has client-side Overpass fallback if static file is empty
- Production script fetches yearly CSV from Sodir FactPages (~205 KB, 130 fields)
- **Vercel's 10s timeout prevents runtime Overpass calls for large bbox queries**
- **To seed data locally:** `node scripts/fetch-stations.mjs && node scripts/fetch-cabins.mjs && node scripts/fetch-production.mjs && node scripts/fetch-reservoirs.mjs && node scripts/fetch-kommuner.mjs && node scripts/fetch-finn-locations.mjs && node scripts/fetch-schools.mjs && node scripts/fetch-health.mjs && node scripts/fetch-valg.mjs && node scripts/fetch-inntekt.mjs && node scripts/build-kommune-profiles.mjs`

### Each map component has:
- Search bar (Fylke → Kommune → Adresse, limits: 3/5/2)
- Tile layer toggle (Kart/Gråtone) — top-right
- Compact info card + expandable detail sheet (see card pattern below)
- Info modal — explaining data sources
- Error handling — floating pill, bottom on mobile (bottom-20), top on desktop (sm:top-3)
- "Min posisjon" button with isInNorway() check — falls back to OSLO/Jotunheimen if outside Norway
- **Exception:** Elevation map searches addresses + pasted coordinates only (needs a specific point, 6 results), with its own search bar rather than MapSearchBar
- **Exception:** Choropleth maps use "Bakgrunnskart" toggle instead of Kart/Gråtone
- **Exception:** Choropleth maps have no "Min posisjon" button

### Info card pattern (standard for all maps):
All maps use a **compact floating card + expandable bottom Sheet** pattern:

**Compact card** (floating, bottom-center) — horizontal Z-pattern layout:
- Row 1 left: Name (`text-xl font-extrabold`, brand blue) + supporting stat (e.g. "312 salg", "4 punkt")
- Row 1 right: Key metric (`text-xl font-extrabold`, brand blue) + unit (e.g. "kr/m²", "kW", "moh.")
- Row 2 left: Context (fylke, operator, type · year) in `text-xs text-muted-foreground`
- Row 2 right: Badge or secondary stat (yoy change, "Idriftsatt 1987", type badge) in `text-xs`
- Row 2 spacing: `mt-1` (4px) from row 1
- X button: absolute top-right, `p-2.5` for WCAG touch target (36px)
- Action row: buttons with `flex-1` for equal width, `mt-3` spacing
- Name and metric share the same font size for visual balance

**Detail sheet** (bottom Sheet, opened by "Vis mer"):
- Header follows same Z-pattern as compact card (name+stat left, metric right)
- Remaining sections: details, charts, rankings, source attribution

**Interaction rules:**
- Filter sheet and info sheet auto-close each other
- Closing the detail sheet returns to the compact card
- Closing the compact card deselects the item
- Choropleth maps use `clearSelection()` which also resets polygon styling

**Mobile optimizations:**
- Legends (kr/m², inntekt, vern) hidden on mobile (`hidden sm:block`) to save map space
- Badges use `text-xs` (12px) minimum — no `text-[10px]` on compact cards
- Cabin badges use sentence case ("Ubetjent hytte") not uppercase

### Search architecture:
- **Component:** `MapSearchBar` (`src/components/map-search.tsx`) is a self-contained `forwardRef` component. All search state (query, suggestions, dropdown, debounce, abort, composition, spinner grace) lives inside the component so **keystrokes never re-render the parent map**. Parents pass `kommuneList` (a getter), `extraSuggestions` (optional), `onSelect`, and `placeholder`, and receive a ref exposing `setQuery()` / `focus()` for imperative control.
- **Address proxy:** All address lookups go through `/api/sok?q=...&n=...` (or `?lat=...&lon=...&radius=...&n=1` for reverse geocode). The route forwards to `ws.geonorge.no/adresser/v1/` with a 1h Vercel edge cache + 24h stale-while-revalidate. Popular queries ("oslo", "bergen") return from the CDN in ~20ms instead of 100–800ms direct.
- **Debounce:** 150ms after last keystroke. Below the ~200ms perception threshold, so typing feels instant. Cached CDN responses make this cheap.
- **IME composition:** `onCompositionStart` / `onCompositionEnd` (via `isComposingRef`) skip the debounced search during IME input so Japanese/Chinese typing doesn't fire mid-composition searches.
- **Spinner grace:** 200ms grace before the loading spinner shows. Cached responses arrive in 20–50ms so the spinner never flashes for repeat queries (no flicker).
- **useDeferredValue:** The suggestions list uses `useDeferredValue` to let React deprioritize dropdown renders under concurrent mode — keeps input at 60fps even under render pressure.
- **Abort controller:** Each new search aborts the previous in-flight address fetch (`useSearchAbort` from map-utils).
- **Suggestion sources:** Fylke (local filter on hardcoded list), Kommune (local filter on a `kommuneList` getter, which reads the parent's ref), Adresse (proxied Geonorge), plus `extraSuggestions` for per-map additions (oil/gas facilities on energy map, reservoir names on magasin map).
- **Kommune data:** Marker maps load from `geonorge.no/kommuneinfo/v1/kommuner`; choropleth maps use GeoJSON properties they already have.
- **Kommune center:** Marker maps resolve via `geonorge.no/stedsnavn` API; choropleth maps use GeoJSON layer bounds.
- **Dropdown:** `onMouseDown` for selection (fires before `onBlur`), 150ms blur delay, keyboard nav (↑↓ Enter Escape), `Anchor` icon for `anlegg` results and `MapPin` for everything else.
- **Input attributes:** `autoComplete="off"`, `autoCorrect="off"`, `autoCapitalize="off"`, `spellCheck={false}`, `enterKeyHint="search"`, `text-[16px] sm:text-sm` to prevent iOS zoom. `autoFocus` gated to desktop (`window.innerWidth >= 640`).
- **Icon caching:** All icon functions (`chargingIcon`, `cabinIcon`, `energyIcon`, `bubbleIcon`) cache `L.divIcon` instances by args to avoid recreating 15,000 icons per re-render.

### Markers (charging, cabin, energy maps):
- `L.divIcon` with inline SVG icons inside circles, cached by args to avoid re-creation
- `react-leaflet-cluster` for marker clustering at low zoom levels
- Cluster colors: green (#15803d) charging, amber (#b45309) cabins, blue (#0369a1) energy
- Cluster sizes scale by count: 36px (<100), 44px (100-499), 52px (500+)
- 2.5px border, rgba(0,0,0,0.15) default, #24374c when selected
- **Inverted on gråtone:** colored background + white icon (better visibility)
- **Normal on kart:** white background + colored icon
- Charging: green ⚡ bolt (28px)
- Cabins: colored house icon — filled for fjellhytte, outline for ubetjent (26-30px)
- Energy: blue wind icon or cyan water droplet, sized by capacity (26-32px)

### Bubble map (bolig):
- Blue → Orange → Red color scale based on **percentile** rank (not linear min/max)
- Bubble size encodes transaction volume: 10px (<50 sales) → 28px (500+)
- `react-leaflet-cluster` with price-colored cluster icons
- Filters: dwelling type (Enebolig/Småhus/Blokk) + year selector (2015–2024)
- MarkerClusterGroup uses `key={type+year}` to force re-cluster on filter change
- Kommune centers computed as centroids from GeoJSON polygon geometry
- Detail sheet: all types comparison, bar chart trend, national/fylke rankings
- **Comparison feature:** "Sammenlign" button on compact card opens inline search or accepts map click for second kommune. Two-column comparison sheet shows kr/m² diff, all types table, side-by-side trends, and rankings

### Choropleth maps (income, vern):
- Red → Yellow → Green 3-stop diverging color scale
- Red = low/bad, green = high/good
- Optional "Bakgrunnskart" toggle (gråtone base layer)
- Skeleton shimmer loading on initial data fetch
- **Income map (/lonn):** loads `/data/inntekt.json`; metric sheet (SlidersHorizontal button, same pattern as /kostnader) switches between Lønn per person (default, SSB 14780), Husholdning etter skatt (06944) and Månedslønn (12852). Månedslønn adds an on-map "Bor her / Jobber her" toggle; both share one colour scale so the flip shows real differences. Polygon style comes from one stable `styleFor` (refs only, includes the selection outline) so react-leaflet never re-applies a stale style on parent renders. Detail sheet lists all figures for the kommune incl. the bor-vs-jobber sentence; the yearly wage change is hidden below 500 wage earners (`yoyPct` in src/lib/inntekt.ts)
- **Income comparison:** "Sammenlign" button on compact card opens inline search or accepts map click for second kommune. Two-column comparison sheet shows income diff, percentile bars, and vs-median stats (same pattern as bolig comparison). Uses the shared `useCompare<T>` hook from `map-utils.tsx` which manages comparison state, refs for GeoJSON click handlers, and inline search filtering.

### Helsetilbud map (helse):
- **Kommune choropleth** built from SSB 12005 (`fastlege.json`). Segmented-control metric selector at the top — same visual pattern as /bolig's boligtype toggle. Three primary metrics:
  - `KOSreservekapasi0000` — "Ledig kapasitet" — SSB's `reservekapasitet` index is centered on 100 (100 = kapasitet matches listelengde). Diverging color scale **clamped to [85, 115]** via a custom `colorFor()` — below 100 red (overbooket), above 100 green (ledig plass). Displayed everywhere as signed percent: the raw 105 renders as `+5 %`, raw 98 as `−2 %`.
  - `KOSandelpasiente0000` — "Uten fastlege" — linear scale, `invertColor: true` so 0 % = green.
  - `KOSgjsnlisteleng0000` — "Pasienter per lege" — linear scale, `invertColor: true` so shorter lists = green.
- **Plain-language synthesis** via `synthesizeHealth()` in `src/lib/health-summary.ts`. Input: the 3 primary metric values. Output: `{ tone: "good"|"mixed"|"bad"|"neutral", sentence }`. Used identically on /helse detail sheet AND Stedsprofil Helsetilbud — same wording in both places.
- **Optional OSM overlay** toggled via the map legend's "OSM-markører" button. When active, sykehus + legevakt markers from `health.json` render on top of the choropleth. Clicking a marker **steals the compact card slot** from any active kommune selection and shows an OSM compact card (type, operator, OSM timestamp, Ring + Se i OSM actions). Toggling the overlay off clears any pending OSM selection. Privatklinikker are in the data file but not in the overlay.
- **Detail sheet** on "Vis mer" uses `initialFocus={detailSheetTopRef}` on the base-ui Dialog Popup — this is critical because base-ui's default focus trap focuses the first tabbable link which is near the bottom, scrolling the hero off-screen. Structural fix, not a scroll-reset race.
- **Trend bar chart** uses the shared `BarSparkline` (same as the bolig detail sheet). Raw SSB values are rebased via `baseline={min}` per series so the year-to-year shape is visible within the narrow 85–120 band. Latest-year bar at full opacity, others at 0.3.
- **18-metric stat table** in the detail sheet — each row shows the SSB label, a one-line plain-Norwegian description from `METRIC_DESCRIPTION` (in `health-map-helpers.ts`), and the formatted value. Primary metric rows get a muted background tint.

### Kostnader map (kostnader):
- **Kommune choropleth** built from `kostnader.json` (SSB 12842 + 14674). Two-metric segmented control via a bottom sheet (same pattern as /helse):
  - `gebyrerTotal` — sum of vann + avløp + avfall + feiing årsgebyr in kr/year. Every kommune has this.
  - `eiendomsskatt120m2` — SSB's standardized annual bill for a 120 m² enebolig. ~250/357 kommuner have this number; the rest either have the tax but not the standardized calc (fall back to promille in the detail sheet) or don't levy it on homes at all.
- **"Ingen eiendomsskatt" as a positive fill**: kommuner with `hasEiendomsskatt === false` render in `--kv-positive-light` with full opacity — distinct from "no data" (muted gray) — because "no property tax" is good news for the reader, not missing data. Dedicated legend swatch explains this on the eiendomsskatt metric view.
- **Sammenlign (comparison) sheet** uses the shared `useCompare<T>` hook from `map-utils.tsx` for the full comparison state machine (same as bolig/lonn). The combined-total diff (`gebyrerTotal + eiendomsskatt120m2`) is the hero of the compare sheet — answers "how much more or less would you pay per year in X vs Y?" Kommuner without eiendomsskatt contribute 0 to the combined total (correct behavior — they save you that money).
- **Detail sheet** shows 2 primary stat cards + the four-fee breakdown (Vann/Avløp/Avfall/Feiing) as a mini stat list. Eiendomsskatt card has three render states: "Ingen" (positive-dark text on card), kr/år for a 120 m² house, or promille-only fallback with an italic "Kun promille rapportert" note.
- **Year mismatch is intentional**: gebyrer uses the latest year with ≥150 kommuner populated (typically current year's preliminary SSB release); eiendomsskatt uses the latest year where `KOSskattenebolig0000` has coverage (stopped publishing after 2024). Both years are surfaced in the header strip and detail-sheet footer so the reader can see which data vintage they're looking at.

### Inflation dashboard (prisvekst):
- **Not a map** — standalone dashboard page at `/prisvekst`
- Hero stat cards: KPI, KPI-JAE, Styringsrente with contextual target badges ("Over målet", "Nær målet") relative to Norges Bank's 2% target
- Category breakdown: 12 KPI categories with expandable detail rows
- Trend chart: Recharts `AreaChart` with gradient fill, 2.5% reference line, KPI/KPI-JAE/Rente toggle
- Yearly chart: Recharts `BarChart` with color-coded bars (green/amber/red by threshold)
- Nordic comparison: horizontal bars for NO/SE/DK/FI/EU (Eurostat HICP)
- FAQ section with JSON-LD FAQPage schema

### Elevation map specifics (/map):
- **Camera:** map clicks keep the current zoom and only `panInside` so the point clears the compact card; searches, geolocation and pasted coordinates fly to zoom 16; deep links fly to their `z`
- **Shareable URL:** the selection is mirrored to `?lat=&lon=&z=` with `history.replaceState` (no back-button spam) and cleared when the card closes. Written on selection changes only, never on zoom — Next's router treats `replaceState` as a navigation and would drop a pending `<Link>` click. "Del" uses the Web Share API (live zoom from a ref), falling back to clipboard. Deep links are only honoured if present when the map mounts (`landedWithParams`, read from `useSearchParams` — **not** `window.location`, which still holds the previous page's URL during a client-side `<Link>` navigation) — otherwise the map's own URL writes would re-trigger `useInitialPosition`
- **Empty-state CTA:** with nothing selected, a bottom card's primary button "Hvor høyt over havet er jeg?" runs the same `useGeolocation` lookup as the small button by the search field (browser permission prompt; deny → Oslo + toast). Both send GA event `min_posisjon` with `source: cta | searchbar`. Matches the top Search Console query for /map
- **Weather waits for elevation** and passes it as `altitude` to `/api/weather`; elevation renders first. All responses are guarded by a selection sequence ref so stale results can't overwrite a newer selection
- **Server-rendered answer for links to a point:** `/map?lat=&lon=` is rewritten (next.config.ts, `beforeFiles`, needs both params) to `/map/punkt`, which puts the height into the HTML — the map itself is `ssr: false`, so without this a shared link showed crawlers only "Laster kart...". Bare `/map` stays static. The browser URL stays `/map`, so `useSearchParams` and the nav's active state behave as before

### Energy map specifics:
- **Sjøkart overlay:** Optional Kartverket nautical chart layer (sjokartraster), toggled in tile switcher, off by default
- **Oil/gas search:** Facilities searchable by name and field name (Sodir data)
- **Oil/gas detail sections:** "Anleggsdetaljer" (type, felt, funksjoner, status) and "Produksjon" sections, each with toggleable info icon explaining the metrics
- **Production data:** Yearly oil/gas production per field joined by `fieldName`, shown as sparkline + totals in detail sheet
- **Pipeline hit areas:** Invisible 16px-wide polyline underneath visible line for easier clicking
- **URL deep linking:** Selection synced to URL hash (`#kraft-{id}`, `#anlegg-{id}`, `#havvind-{id}`). Shared links auto-select + expand detail sheet
- **Formatted labels:** Sodir kind/functions translated to Norwegian with title-casing
- **Animated loading counter:** All maps show a count-up animation after data loads (AnimatedCount component)

### Shared components:
- **DataDisclaimer:** Shared disclaimer component in map-utils.tsx, shown after every Kilde attribution in all detail sheets
- **MapError:** Shared error toast with retry button, used across all maps
- **Navigation:** Grouped dropdown nav (Energi/Natur/Samfunn) with matching landing page structure

### Shared map hooks (src/lib/map-utils.tsx):
- **TILE_LAYERS / TILE_URL_KART / TILE_URL_GRAATONE / KV_ATTRIBUTION** — Single source of truth for Kartverket tile URLs and attribution. All 12 maps import from here instead of defining local copies. Elevation map composes its custom `terreng` layer from the shared kart URL.
- **useMapCore(defaultTile?)** — Returns `{ loading, setLoading, error, setError, tileLayer, setTileLayer }`. Used by 11/12 maps (elevation is the exception — it has granular per-action loading). Choropleths destructure only `loading`/`error` and manage `showBase` locally.
- **useGeolocation(onSuccess, onError?)** — Returns `{ locating, locateError, locate }`. Handles navigator.geolocation with auto-dismiss error toast (4s). Used by 6 marker maps. Each caller provides its own success/error callbacks for map-specific zoom and fallback (OSLO vs Jotunheimen vs handleMapClick).
- **FlyTo** — `<FlyTo lat lon zoom _t />` inside a MapContainer flies the camera whenever its props change. Built on `safeFlyTo` from `src/lib/safe-fly.ts`. **Never call `map.flyTo` / `map.flyToBounds` directly** — use `safeFlyTo` / `safeFlyToBounds`. Leaflet's fly curve divides by the container size, so flying a 0×0 map (page loaded in a hidden webview, e.g. the Claude desktop browser pane, which reports a 0×0 viewport) throws `Invalid LatLng object: (NaN, NaN)` and crashes the page. The helpers re-read the size (`invalidateSize`) and jump with `setView` / `fitBounds` when the map has no area.
- **useCompare<T>(selected, getId, getFeatures, hasData)** — Full comparison state machine for "Sammenlign" feature. Returns compare state, refs for GeoJSON closures, filtered search results, and action functions (activateCompare, selectTarget, cancelCompare, resetCompare, closeCompareSheet, handleCompareClick). Used by bolig, income, and kostnader maps. Generic over T so each map uses its own selected-kommune type.

## Stedsprofil (kommune pages)

Not a map — a portrait of a place. One pre-rendered dashboard per kommune at `/kommune/[slug]`, all 357 generated via `generateStaticParams`. Sits alongside the maps as a cross-cutting "what is this place?" view.

### Data pipeline
- `scripts/build-kommune-profiles.mjs` runs in `prebuild`. Fetches SSB population (07459, newest year via `filter: "top"` — stored as `totals.populationYear`; it was hard-coded to 2024 until Oct 2026), housing prices (06035), protected areas (08936), fastlege (12005), kommunale gebyrer (12842), eiendomsskatt (14674), eierstatus (14891), boligtyper (06265), utdanningsnivå (09429), nasjonale prøver (12255), and NVE hydro + operational wind. Reads the pre-built static files (`inntekt.json` for income/wages, `cabins.json`, `reservoirs.json`, `schools.json`, `health.json`, `kommuner.geojson`, `finn-locations.json`) for the join.
- **Point-in-polygon** (inline ray-casting + bbox pre-filter, no turf dependency) assigns cabins, reservoirs, plants, and OSM health markers to kommuner. Charging stations, schools, and kindergartens skip PIP — NOBIL and UDIR both provide `kommunenummer` / `municipalityId` directly.
- Output: `public/data/kommune-profiles.json` (~3.9 MB after fastlege + demografi added) and `public/data/fastlege.json` (~340 KB, flat 357-kommuner × 18-metric table consumed by the /helse choropleth). Imported at build time by `src/lib/kommune-profiles.ts`; only the current kommune's subset (~5–10 KB) is inlined into each pre-rendered HTML page.
- **Rankings** (pop, income, lonn, bolig, boligEnebolig, verne, energy, reservekapasitet, andelUtenLege, listelengde, gebyrTotal, grunnskolepoeng) are computed once at build time and stored per profile, not at runtime. `boligEnebolig` uses the 01→02→03 priority so the enebolig price shown in the snapshot stays consistent with its rank label.
- Simplified kommune outline (~40 points) is stored per profile for the Plassering mini-map, so no client-side GeoJSON fetch is needed.
- **Snapshot** is generated at build time via `scripts/generate-snapshot.mjs`. Rule-based notability scoring picks the 3 most distinctive facts per kommune from ~12 candidate templates across themes `economy / boforhold / utdanning / services / health / nature / energy / geography`. Baked into `profile.snapshot: string[]` so it's pre-rendered HTML with zero runtime cost. Never LLM — templates only, deliberately factual voice.
- `src/lib/kommune-profiles.ts` caches the JSON in a module-level variable **with mtime invalidation** — it re-stats the file on each `load()` call and reloads when the mtime changes. Rebuilding profiles no longer requires a dev-server restart.

### Page sections (top to bottom)
1. **Hero** — kommune name (H1, 4xl/5xl), metadata row (fylke · knr · km²), a plain answer sentence ("X har N innbyggere per 1. januar YYYY og er Norges R. største kommune"), 2 stat cards (Innbyggere YYYY, Median lønn YYYY — falls back to household income for old profile files), followed by an **Automatisk sammendrag** card: Sparkles icon + 3-sentence narrative generated at build time from `profile.snapshot`, plus a "kan inneholde feil" disclaimer. Deliberately not LLM — rule-based templates.
2. **Utforsk muligheter i <kommune>** — two Finn.no external-link cards (boliger + ledige jobber) with kommune-level location filter. Jobs use a separate URL format `/job/search?location=2.20001.<fylke>.<kommune>` derived from the boliger code at render time.
3. **Plassering** — interactive Leaflet map with kommune polygon highlighted, 6 toggleable layer pills below the map (Skoler, Barnehager, Kraftverk, Lading, Hytter, Magasiner). Default empty. Real `L.divIcon` markers with hover tooltips. **Defaults to Gråtone tile** with a Kart/Gråtone toggle top-right, blue polygon (`#2563eb` stroke + 18% fill) so the kommune pops against the muted basemap. `scrollWheelZoom={false}` so page scrolling isn't hijacked.
4. **Inntekt og lønn** — 3 stat cards: Lønn per person (rank + `YoyBadge` vs previous year, hidden under 500 wage earners), Husholdning etter skatt (rank), Månedslønn for residents with "Jobbene her" as context. Below: median vs. the whole country, women vs. men, and one bor-vs-jobber sentence. Every year label comes from `totals.inntektYears`. Deep-links to `/lonn#kommune-<knr>`. Sources: SSB 14780 + 06944 + 12852 via inntekt.json. Also feeds the "Hva tjener folk i X?" question in Fakta + JSON-LD
5. **Boligmarked** — 3 dwelling-type cards (Enebolig/Småhus/Blokk) with kr/m², `YoyBadge` showing `±X % fra <prevYear>` (same format as the /bolig chip), and sales count with the latest SSB year. Deep-links to `/bolig#kommune-<knr>`.
6. **Hva koster det å bo her?** — Eiendomsskatt card (kr for a standardized 120 m² enebolig, with "Ingen" pill when a kommune has not introduced property tax on homes) + `GebyrCard` (dedicated card that replaces the truncating generic Stat — 2×2 grid showing Vann/Avløp/Avfall/Feiing with `kr` suffix so no fee gets cut off). Sources: SSB 12842 + 14674.
7. **Demografi** — three stacked-bar cards (Eierforhold / Boligtyper / Utdanningsnivå) with blue-gradient segments and a legend showing each category's exact percent. Not derived — reads straight from `profile.demografi` (SSB 14891 + 06265 + 09429). Mirrors the raw data the snapshot generator samples from, so the reader can see the full distribution, not just the surfaced outlier.
8. **Skoler og barnehager** — 3 stat cards (Grunnskoler, Videregående, Barnehager) with totalStudents/totalChildren context. **Nasjonale prøver** sub-section (when data exists): 3 cards showing Grunnskolepoeng (with rank), Lesing %, Regning % for 8. trinn, plus an explanatory paragraph. ~337/357 kommuner have data; suppressed for small cohorts. Største skoler list with top 5. Deep-links to `/skoler?lat=&lon=&z=12`.
9. **Helsetilbud** — Plain-language synthesis line (from `synthesizeHealth()`) + 3 stat cards (Ledig kapasitet, Uten fastlege, Pasienter per lege) with ranks, plus an "Utvikling siden 2018" delta. Deep-links to `/helse#kommune-<knr>`. Source: SSB 12005.
10. **Politikk** — two cards (Stortingsvalg / Kommunestyrevalg): largest party + %, top 3 parties with bars, frammøte. The headline comes from `storstParti()` (src/lib/storst-parti.ts), never Valgdirektoratet's "Andre" row (small parties + lists together, which beats every real party in ~30 kommuner); when that row is larger, a note explains it. Hidden when the kommune has no election data. Deep-links to `/valg#kommune-<knr>`. Source: Valgdirektoratet.
11. **Natur og verneområder** — verne % (km² + rank) + DNT/fjellhytter count. Deep-links to `/vern#kommune-<knr>`.
12. **Energi** — installert MW, kraftverk count by type, magasiner, top 5 plants list. Deep-links to `/energikart?lat=&lon=&z=10`.
13. **Infrastruktur** — charging stations (total + ≥50 kW), cabins. Deep-links to `/lading?lat=&lon=&z=11`.
14. **Vær akkurat nå** — client-fetched MET.no for the kommune centroid. Deep-links to `/map?lat=&lon=&z=12`.
15. **Lignende kommuner** — 3 compact cards showing kommuner with the closest combined (population rank, income rank) distance using Manhattan on rank-space. Uses `findSimilar()` helper inline in `kommune/[slug]/page.tsx`. Each card links to that kommune's Stedsprofil — discovery feature for users to jump to comparable places.
16. **Fakta om <kommune>** — visible Q&A (hvor mange bor i / hva tjener folk i / hvilket fylke / hvor stor) mirrored word for word in FAQPage JSON-LD. Same `kommuneFacts()` helper feeds the title ("Hvor mange bor i X? N innbyggere", or "X: N innbyggere" when over 50 chars), description and hero sentence — Search Console showed 100 000+ impressions / 90 days for "<kommune> innbyggere" at ~0 % CTR with the bare-name title

### Card pattern (different from the maps!)
Stedsprofil cards are **vertically stacked** (value on top, label caption, context row). Intentionally distinct from the horizontal Z-pattern used on map compact cards:
- **Row 1:** big value (`text-2xl font-extrabold`, brand blue, `leading-none whitespace-nowrap`)
- **Row 2:** label (`text-xs font-semibold uppercase`, muted)
- **Row 3 (optional):** context left + badge/rank right (`text-xs text-muted-foreground`)

The big number reads first so the eye lands on the data, not the label. `whitespace-nowrap` prevents truncation on long prices like "102 899 kr/m²" in Oslo.

### Deep linking (both directions)
- **Into Stedsprofil:** map detail sheets in bolig/lonn/vern have a "Se full stedsprofil" card linking to `/kommune/<knr>-<slug>`.
- **Out of Stedsprofil:** each section's "Se fullt kart →" uses either:
  - `#kommune-<knr>` (for bolig/vern) — restores the kommune selection via `useHashSelection`
  - `?lat=<lat>&lon=<lon>&z=<z>` (for energi/lading/map) — flies the map to the centroid via the new `useInitialPosition` hook in `src/lib/use-initial-position.ts`

### Index page `/kommune`
- Searchable flat list (when query present) or grouped-by-fylke list (default)
- Client-side search via `src/components/kommune-index.tsx`
- Search matches `name` (full), `knr`, and `fylke`, normalized for Norwegian + Sami diacritics (so "kautokeino" finds "Guovdageaidnu - Kautokeino")
- Keyboard nav: ↑↓ Home End Enter Escape; first match auto-highlighted
- `role="listbox"` + `aria-activedescendant` for screen readers

### Bolig detail sheet — Finn.no integration
- `public/data/finn-locations.json` maps each `kommunenummer` → Finn's hierarchical location code (e.g. `1.20012.20194` for Eigersund, `0.20061` for Oslo as a special 2-level code)
- Generated at build time by `scripts/fetch-finn-locations.mjs` — scrapes the embedded JSON from Finn's realestate search page, disambiguates colliding names (e.g. the two "Herøy" / two "Våler") using the learned SSB-fylke → Finn-fylke prefix mapping
- Covers 356/357 kommuner (Drammen missing from Finn's taxonomy, falls back to `?q=` text search)
- Bolig detail sheet surfaces a "Boliger til salgs" card next to "Se full stedsprofil", linking to `finn.no/realestate/homes/search.html?q=<name>&location=<code>`

### WCAG & accessibility:

**Contrast rules:**
- No `/60`, `/50`, or `/40` opacity modifiers on text elements — use `text-muted-foreground` instead
- No `/70` on `text-[10px]` — at the project's minimum font size, use `text-muted-foreground` for full contrast
- Metric numbers use `#0e7490` (cyan-700, 4.6:1) not `#0891b2` (cyan-600, 2.1:1)
- Badges use `text-foreground` on `bg-muted`, not `text-muted-foreground`
- Minimum text size: `text-[10px]` (no `text-[9px]` anywhere)

**Screen reader support:**
- All icon-only buttons MUST have `aria-label` (e.g. `aria-label="Min posisjon"`, `aria-label="Lukk"`)
- All map pages have `<h1 className="sr-only">Page Title</h1>` for heading hierarchy
- `MapSearchBar` implements full ARIA combobox pattern (`role="combobox"`, `aria-expanded`, `aria-activedescendant`, listbox + options)
- Sheet close button sr-only text is "Lukk" (Norwegian), not "Close"

**Focus & keyboard:**
- All search inputs with `outline-none` MUST also have `focus-visible:ring-2 focus-visible:ring-ring`
- Icon-only buttons minimum touch target: `p-2` (32px) — prefer `p-2.5` (36px)

## SEO & AI Discoverability

Every new page MUST be rigged for Google Search and AI search (ChatGPT, Perplexity, Google AI Overviews). This is a hard requirement — not optional polish.

### Checklist for every new page:
1. **`export const metadata`** — unique `title` (uses layout template `%s — Datakart`) and `description` (specific, keyword-rich, Norwegian). Description should answer "what does this page show?" in one sentence.
2. **`alternates.canonical`** in metadata — required to avoid Google's "Duplicate without user-selected canonical" warning. Every page sets its own canonical path; the root layout defaults to `/`. Kommune pages set canonical dynamically via `generateMetadata`.
3. **`opengraph-image.tsx`** — dynamic OG image (Next.js ImageResponse). Shows page title + key stat on branded background. Required for social sharing and rich previews. For dynamic routes like `/kommune/[slug]`, the OG image is also generated dynamically per slug.
4. **`sitemap.ts`** — add the route with appropriate `priority` and `changeFrequency`. Dynamic routes should enumerate all slugs (`/kommune/[slug]` adds all 357 kommune URLs).
5. **JSON-LD** — the root layout has WebSite schema. Add page-specific schema (e.g., `Dataset`, `Map`, `Place`) if the page has structured data that search engines can index. Kommune pages emit `@type: Place` with `geo`, `containedInPlace`, and `additionalProperty` per stat.
6. **Semantic HTML** — use proper heading hierarchy (h1 → h2 → h3). Screen readers and crawlers use this.
7. **Norwegian language** — all user-facing text in Norwegian (bokmål). `<html lang="no">` is set in layout. Descriptions, labels, and error messages should be Norwegian.

### What exists today:
- `src/app/layout.tsx` — global metadata (title template, description, metadataBase, canonical default, openGraph, twitter card), JSON-LD WebSite schema
- **Absolute URLs use `https://www.datakart.no`** (metadataBase, sitemap, robots, JSON-LD) — the apex 307s to www, so apex URLs point canonicals and the sitemap at a redirect
- `src/app/sitemap.ts` — all pages with priority/frequency + 357 kommune URLs pulled from `getAllKommuner()`
- `src/app/robots.ts` — allows all crawlers, points to sitemap
- `src/app/*/opengraph-image.tsx` — dynamic OG images per page (including root landing page and per-slug for kommune pages)
- Canonical URLs site-wide via `alternates.canonical` (resolves against `metadataBase`)
- Google Analytics (G-T8XDP59WNK, property 531544346) — dedicated property for datakart.no. The tag only renders when `VERCEL_ENV === "production"` (layout.tsx), so localhost and Vercel previews don't pollute the data
- Google Search Console — site verified, sitemap submitted
- **MCP server** at `/api/mcp` (see api/ above) — lets Claude, ChatGPT and other assistants call the elevation lookup and the kommune facts directly instead of only finding the pages. User docs at /ki. In Anthropic's Connectors Directory (claude.ai/directory/manage → MCP connector) the listing uses /ki as documentation URL and /personvern as privacy policy URL
- **FAQ accordions need `hiddenUntilFound`** on `<Accordion>` — Base UI renders closed panels empty otherwise, so the answers were only in the JSON-LD, not the HTML. /map has it; the other FAQ pages (valg, vern, lonn, …) don't yet

### AI search optimization:
- **Structured data matters** — AI systems extract facts from JSON-LD and meta descriptions. Make descriptions factual and specific ("Gjennomsnittlig kvadratmeterpris for 264 kommuner") not vague ("Utforsk boligdata").
- **Content in HTML** — map data rendered client-side is invisible to crawlers. The page `description` and any static text (info modals, about sections) IS crawlable — make it count.
- **Answer the query** — think about what someone would search for ("boligpriser norge kart", "kvadratmeterpris oslo") and make sure the description and title contain those terms naturally.
- **Attribution page** — `/kilder` lists all data sources with links. This builds trust signals for both users and AI systems.

## Design References
- **UX Laws** — https://uxlaws.com — Consult when making UX/design decisions. Key principles to keep in mind: Fitts's Law (touch targets), Hick's Law (limit choices), Miller's Law (chunk info), Jakob's Law (familiar patterns), aesthetic-usability effect.

## Design Tokens (CSS Variables)

### Brand colors (one primary blue — use everywhere)
- `--kv-blue: #24374c` — THE brand color. Headers, icons, metric numbers, selected states, buttons
- `--kv-blue-dark: #0f1923` — dark variant (OG image backgrounds)
- `--kv-blue-light: #eae8e3` — warm off-white (page backgrounds)

### Semantic colors (use these, NOT hardcoded Tailwind colors)

Three-tier convention: `-light` for the background tint, base for icons/borders/solid fills against white, and `-dark` for text on the matching `-light` background (the base tokens only reach ~3:1 on their own tint — use `-dark` for anything small).

- `--kv-positive: #16a34a` — good/up/available (green)
- `--kv-positive-light: #f0fdf4` — positive badge background
- `--kv-positive-dark: #166534` — positive text on positive-light bg (≥6.8:1 AA)
- `--kv-negative: #dc2626` — bad/down/error (red)
- `--kv-negative-light: #fef2f2` — negative badge background
- `--kv-negative-dark: #991b1b` — negative text on negative-light bg (≥7.6:1 AA)
- `--kv-warning: #d97706` — caution/moderate (amber)
- `--kv-warning-light: #fffbeb` — warning badge background
- `--kv-warning-dark: #92400e` — warning text on warning-light bg (≥6.8:1 AA)
- `--kv-info: #2563eb` — informational (blue, e.g. "heads up" banners)
- `--kv-info-light: #eff6ff` — info badge background
- `--kv-info-dark: #1e40af` — info text on info-light bg (≥8.0:1 AA)
- `--kv-metric: #24374c` — hero numbers (same as brand blue)
- `--kv-muted-fill: #e3ddd4` — empty/no-data fills on maps

### Rules
- **DO NOT** use hardcoded hex for positive/negative — use `var(--kv-positive)` and `var(--kv-negative)`
- **DO NOT** mix multiple greens/reds — one green (#16a34a), one red (#dc2626)
- **DO NOT** use `#003da5` — this was the old brand blue, replaced by `#24374c`
- **Tailwind semantic classes OK** for backgrounds: `bg-green-50`, `bg-red-50` (these are light tints, not brand colors)
- **Metric numbers** always use `style={{ color: "var(--kv-blue)" }}` or `var(--kv-metric)`
- **Brand blue in JS** (Leaflet `setStyle`/`pathOptions`, `L.divIcon` HTML): import `KV_BLUE` from `src/lib/brand-colors.ts` — never a `"#24374c"` literal. CSS variables don't work there; in JSX use `var(--kv-blue)`

### Component patterns
- Card style: `bg-card rounded-2xl shadow-sm border px-4 py-4` (hover: `shadow-md`)
- Modal style: `bg-background rounded-2xl shadow-xl border w-full max-w-sm p-5`
- Floating pill: `bg-background/90 backdrop-blur-sm border rounded-full px-4 py-2 shadow-lg`
- Section heading on landing-style pages: stacked and left-aligned with the cards below — eyebrow (`text-xs font-bold uppercase tracking-widest text-muted-foreground`), then one real sentence as the h2 (`mt-2 text-2xl md:text-3xl font-bold tracking-tight text-balance max-w-2xl`, brand blue). Not a two-column grid: with the eyebrow in its own column the sentence floated away from the content it introduced
- Primary CTA button: `text-white rounded-xl` with `style={{ background: "var(--kv-blue)" }}`
- Secondary button: `border bg-muted/50 hover:bg-muted rounded-xl`

## Data Sources
| Data | Source | Cache |
|------|--------|-------|
| Charging stations | NOBIL / Enova (datadump API) | Build-time static JSON (requires NOBIL_API_KEY) |
| Charging status | NOBIL Real-time (Enova WebSocket) | Live via WebSocket (requires ENOVA_RT_API_KEY) |
| Cabins | OpenStreetMap (Overpass) | Build-time static JSON + client fallback |
| Wind + hydro power | NVE ArcGIS (Vindkraft2 layers 0/1/2/4/8, Vannkraft1 layer 0) | 1h server cache via API route |
| Oil/gas facilities | Sodir FactMaps (layer 307 + pipelines 311) | 1h server cache via API route |
| Oil/gas production | Sodir FactPages (yearly field production CSV) | Build-time static JSON |
| Reservoirs | NVE ArcGIS (Vannkraft1 layer 6 — Magasin) | 1h server cache via API route |
| River observations | NVE HydAPI (discharge, water level, percentiles) | Per-request (requires NVE_API_KEY) |
| Housing prices | SSB tabell 06035 (Selveierboliger) | 24h server cache via API route |
| Population (Stedsprofil) | SSB tabell 07459 | Build-time static JSON |
| Household income | SSB 06944 (median inntekt etter skatt per husholdning; = InntektStruk13) | Build-time static JSON (inntekt.json) |
| Wages per person | SSB 14780 (foreløpig personinntekt lønn, bosatte 17+ med lønn, + kjønn) — out early December | Build-time static JSON (inntekt.json) |
| Monthly wage, bor vs. jobber | SSB 12852 (kommunefordelt månedslønn etter bosted og arbeidssted) — out early February | Build-time static JSON (inntekt.json) |
| Protected areas | SSB tabell 08936 | Loaded once on mount |
| Schools | Utdanningsdirektoratet NSR (`data-nsr.udir.no/v3`) — list + per-orgnr detail calls for coords | Build-time static JSON |
| Kindergartens | Utdanningsdirektoratet NBR (`data-nbr.udir.no/v3`) — same shape as NSR | Build-time static JSON |
| Fastlege data | SSB tabell 12005 (Fastlegelister og fastlegekonsultasjoner) — 18 metrics per kommune 2015–2025 | Build-time static JSON |
| Kommunale gebyrer | SSB tabell 12842 (vann, avløp, avfall, feiing) — årsgebyr ekskl. mva. per kommune | Build-time static JSON |
| Eiendomsskatt | SSB tabell 14674 (KOSTRA-data) — has-skatt flag + standardized 120 m² bill + promille per kommune | Build-time static JSON |
| Sykehus + legevakt | OpenStreetMap (Overpass, `amenity=hospital`/`clinic`, classified via name + tags, scoped to Norway via `area["ISO3166-1"="NO"]`) | Build-time static JSON |
| Eierstatus (boforhold) | SSB tabell 14891 (erstattet 11084 sept. 2026) — % selveier / andelseier / leier per kommune | Build-time static JSON |
| Boligtyper | SSB tabell 06265 — antall boliger per bygningstype (enebolig/småhus/blokk/...) per kommune, konvertert til prosent på byggetidspunktet | Build-time static JSON |
| Utdanningsnivå | SSB tabell 09429 — % grunnskole / vgs / fagskole / UH kort / UH lang per kommune | Build-time static JSON |
| Nasjonale prøver | SSB tabell 12255 (KOSTRA) — lesing %, regning % (mestringsnivå 3–5, 8. trinn) + grunnskolepoeng per kommune | Build-time static JSON |
| Election results | Valgdirektoratet (valgresultat.no) — Stortingsvalg 2025/2021, Kommunestyrevalg 2023/2019. Pre-2024 kommunenummer remapped to current geometry | Build-time static JSON |
| Election history | SSB tabell 08092 (Stortingsvalg, godkjente stemmer per parti per kommune 1945–2025) + SSB Klass 131 (kommune changes) | Static JSON, regenerated manually |
| Finn.no location codes | Scraped from `finn.no/realestate/homes/search.html` (embedded JSON) | Build-time static JSON |
| Weather | MET.no locationforecast (altitude-corrected on /map) | 30min server cache |
| Elevation | Kartverket høyde-API | Per-request from the browser; server lookups (/map/punkt, /api/mcp) cached 30 days |
| Terrain grid (Høydekart card art only) | Mapzen Terrain Tiles on AWS Open Data (Norway © Kartverket) | One-off fetch, committed as scripts/data/terrain.png |
| Kommune boundaries | GitHub (robhop/fylker-og-kommuner) | Build-time static GeoJSON |
| Address search | Geonorge adresser API (via `/api/sok` proxy) | 1h edge cache + 24h SWR |
| Tomtegrenser (matrikkelen) | Kartverket åpent eiendoms-API `ws.geonorge.no/eiendom/v1` (via `/api/eiendom` proxy) | 1h edge cache + 24h SWR |
| Kommune list | Geonorge kommuneinfo API | Loaded once on mount |
| Inflation (KPI) | SSB tabell 03013 + 05327 | Loaded once on mount |
| Policy rate | Norges Bank API | Loaded once on mount |
| Nordic HICP | Eurostat | Loaded once on mount |
| Fylker | Hardcoded in fylker.ts | Static (15 counties) |

## Working Efficiently
- **Use Edit, not Write** for changes to existing files — much cheaper
- **Don't re-read files** that were recently read in the same session
- **Batch related changes** into one commit instead of commit-per-line
- **Decide approach first**, then implement — avoid build-try-revert cycles
- **Keep map components consistent** — refer to the patterns above before making changes
- **Verification budget — scale checks to the change.** Copy, layout, card and CSS changes are verified inline: eslint + `tsc --noEmit` + vitest + one Playwright pass (screenshot or measurement across 320/360/390/1440px), no subagents. Multi-agent review workflows are reserved for data-pipeline, API-route and map-logic changes, and even then a few reviewers, never a skeptic panel per finding (an Oct 2026 review of a hero revert spent 36 agents to find one 320px overflow). Never re-verify what a deterministic check already proved, e.g. a byte-identical diff
- **API route upstream failures** go through `upstreamError(err, source)` from `src/lib/upstream.ts`: timeout → 504, network/parse error → 502, always a JSON body (never Next's unhandled 500). Every upstream fetch has an `AbortSignal.timeout` below the route budget (interactive routes 4–5s, SSB 8s), and the body read sits inside the same try — a body cut off mid-stream throws there, not at fetch()
- **Build-time fetch scripts must never fail the build on an upstream outage** and never overwrite good data with empty/partial data: keep the existing file and exit 0 (exit 1 only when nothing exists yet). Sanity-check counts before writing (fetch-valg ≥ 340 kommuner, fetch-finn ≥ 95% matched, profiles need wind + hydro plants), and write multi-file outputs together at the end
- **Vercel serverless timeout: 10s by default, but raisable** — `export const maxDuration = 30` per route (Hobby allows up to 60s). `/api/energy` uses this. Still: keep per-upstream `AbortSignal.timeout` well below the route budget so one slow source can't eat it (Aug 2026 Sodir outage truncated responses mid-stream), and fetch multi-source routes with `Promise.allSettled`, never `Promise.all`

## Model Selection (Opus vs Sonnet)
- **Use Opus** for: architecture decisions, multi-file refactors, complex bug diagnosis, new feature design, code review
- **Use Sonnet** for: simple edits (copy changes, renaming, import fixes), file creation from a template, repetitive changes across files, formatting/linting fixes, adding tests for existing code
- Slower is fine — prefer correctness over speed. Use Opus when judgment matters.
