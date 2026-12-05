# Datakart

Interactive maps built entirely on free, open Norwegian geodata. No paid APIs, no authentication required — just public data from Kartverket, SSB, NVE, MET.no, and OpenStreetMap.

Live at: [datakart.no](https://datakart.no)

---

## Features

| Feature | Route | Description | Docs |
|-----|-------|-------------|------|
| Stedsprofil | `/kommune/[slug]` | One dashboard per kommune (357 pages) combining population, income, housing, schools, energy, natur, charging, weather, and an interactive locator map with 6 toggleable layers | |
| Boligpriser | `/bolig` | Housing prices (kr/m²) per municipality — bubble map with kommune comparison and Finn.no deep-links | |
| Skoler og barnehager | `/skoler` | All 3 100+ skoler and 5 500+ barnehager in Norge with student/child counts, type and ownership. Data from Utdanningsdirektoratet (NSR + NBR) | |
| Helsetilbud | `/helse` | Kommune choropleth of fastlege data — ledig kapasitet, andel uten fastlege, gjennomsnittlig listelengde. SSB tabell 12005. Optional OSM overlay for sykehus and legevakt | |
| Energikart | `/energikart` | Wind, hydro, offshore wind, oil and gas — plus an animated timeline of the build-out from 1900 to today | [docs/maps/energi.md](docs/maps/energi.md) |
| Magasinkart | `/magasin` | Regulated water reservoirs with live fill levels | [docs/maps/magasin.md](docs/maps/magasin.md) |
| Ladestasjoner | `/lading` | All EV charging stations in Norway | [docs/maps/lading.md](docs/maps/lading.md) |
| Turisthytter | `/hytter` | Mountain huts and wilderness cabins | [docs/maps/hytter.md](docs/maps/hytter.md) |
| Høydekart | `/map` | Click anywhere for elevation (m.o.h.) and live weather | [docs/maps/hoyde.md](docs/maps/hoyde.md) |
| Inntektskart | `/lonn` | Choropleth: wages per person, household income after tax, and monthly wage where people live vs. work, with kommune comparison | [docs/maps/inntekt.md](docs/maps/inntekt.md) |
| Verneområder | `/vern` | Choropleth: protected nature area per municipality (km²) | [docs/maps/vern.md](docs/maps/vern.md) |
| Kostnader | `/kostnader` | Choropleth of what it costs to live in each municipality: kommunale årsgebyr (water, sewage, waste, chimney) and eiendomsskatt (property tax) with Sammenlign comparison feature. SSB tables 12842 + 14674 | |
| Valgkart | `/valg` | Stortingsvalg 2025/2021 and Kommunestyrevalg 2023/2019 per kommune — vinnerparti choropleth, stemmefordeling, frammøte and endring from previous election. Compare two kommuner side by side. Animated timeline of all 21 Stortingsvalg 1945–2025 on today's kommuner. Data from Valgdirektoratet and SSB | [docs/maps/valg.md](docs/maps/valg.md) |
| Prisvekst | `/prisvekst` | Inflation dashboard: KPI, categories, trends, Nordic comparison | |

The home and three category landing pages (`/energi`, `/natur`, `/samfunn`) are tiered hubs that introduce each theme and link out to the maps above. `/energi` previously hosted the energy MAP — that moved to `/energikart` in May 2026; a conditional 301 in `next.config.ts` preserves Stedsprofil deep-links.

---

## MCP server for AI assistants

Datakart runs a public, read-only [MCP](https://modelcontextprotocol.io) server at `https://www.datakart.no/api/mcp`, so Claude, ChatGPT and other assistants can look up heights and kommune facts directly instead of only finding the pages. It uses Streamable HTTP, keeps no state and needs no login.

| Tool | Input | Returns |
|------|-------|---------|
| `hoyde_over_havet` | `lat` + `lon` (WGS84), or `adresse` (a Norwegian street address) | Metres above sea level from Kartverket's terrain model, the matched address, the data source and a link to the point on `/map` |
| `kommune_profil` | `kommune`: a name (Sami and Kven names too, accents optional) or a kommunenummer | Population with year and rank, fylke, area, median income, enebolig kr/m², municipal fees, property tax, fastlege capacity, the largest party in the latest elections, the three-sentence summary and a link to the Stedsprofil. Names two kommuner share (Herøy, Våler) return both instead of a guess |

User-facing setup instructions, examples and the privacy summary are on [datakart.no/ki](https://www.datakart.no/ki) (Norwegian, with an English summary); that page is also the documentation URL for the Anthropic Connectors Directory listing. Add it as a custom connector in claude.ai (Settings → Connectors) or ChatGPT, or in Claude Code:

```bash
claude mcp add --transport http datakart https://www.datakart.no/api/mcp
```

The code is in [src/app/api/mcp/route.ts](src/app/api/mcp/route.ts). `hoyde_over_havet` shares its lookup in [src/lib/hoyde.ts](src/lib/hoyde.ts) with `/map/punkt`; `kommune_profil` reads the same build-time `kommune-profiles.json` as the Stedsprofil pages, through [src/lib/kommune-fakta.ts](src/lib/kommune-fakta.ts). Tool descriptions are in English because models read them; the answers are in Norwegian like the rest of the site. See [docs/mcp.md](docs/mcp.md) for inputs, outputs, errors and curl tests.

---

## Tech Stack

- **Next.js 16** (Turbopack) + **React 19** + **TypeScript**
- **Leaflet 1.9** + **react-leaflet 5** + **react-leaflet-cluster** — interactive maps with clustering
- **Recharts** (via shadcn/ui chart components) — charts
- **Motion** (motion.dev) — subtle page animations
- **Tailwind CSS 4** + **shadcn/ui** (Base UI) — styling
- **Lucide React** — icons
- **Vercel** — hosting (free tier, 10-second serverless timeout, functions in Stockholm `arn1`)

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NOBIL_API_KEY` | Required | API key from [NOBIL](https://nobil.no) — charging station data for the build-time fetch script |
| `ENOVA_RT_API_KEY` | Optional | API key from [data.enova.no](https://data.enova.no) (NOBIL Real-time product) — enables live charging station availability |
| `NVE_API_KEY` | Optional | API key from [NVE HydAPI](https://hydapi.nve.no/Users) — enables live river discharge and water level data on hydro plant and reservoir cards |
Set in Vercel under Project Settings → Environment Variables, or locally in `.env.local`.

---

## Running Locally

```bash
npm install

# Seed the pre-built static data files
node scripts/fetch-stations.mjs
node scripts/fetch-cabins.mjs
node scripts/fetch-production.mjs
node scripts/fetch-reservoirs.mjs
node scripts/fetch-kommuner.mjs
node scripts/fetch-finn-locations.mjs
node scripts/fetch-schools.mjs
node scripts/fetch-health.mjs
node scripts/fetch-valg.mjs
node scripts/build-kommune-profiles.mjs

npm run dev
```

`scripts/fetch-valg-historikk.mjs` (Stortingsvalg 1945–2025 for the /valg timeline) is not part of the seed or `prebuild`: historical results don't change, and its output is committed. Rerun it after a new Stortingsvalg or a kommune reform.

Open [http://localhost:3000](http://localhost:3000).

The seed scripts are also run automatically as a `prebuild` hook when deploying. If Overpass is unreachable, the existing files in `public/data/` are kept.

### Analytics reports

`scripts/analytics.mjs` prints read-only Google Analytics 4 and Search Console reports (`overview`, `pages`, `sources`, `hosts`, `queries`, `gsc-pages`, `query-pages /valg`). It authenticates with a service account whose JSON key lives outside the repo; set `GOOGLE_SERVICE_ACCOUNT_KEY`, `GA_PROPERTY_ID` and `GSC_SITE` in `.env.local`. The GA tag only loads when `VERCEL_ENV === "production"`, so localhost and preview visits are not counted.

**Monthly report.** `scripts/monthly-report.sh` builds a Markdown report for the previous month (`scripts/analytics-report.mjs`: traffic vs the month before, channels, devices, top pages and searches, biggest movers, opportunities, and before/after for the SEO changes listed in `TRACKED`), then has headless Claude Code write plain-language findings in Norwegian. Claude runs with no tools and no MCP servers, so it only reads the numbers it is given. It also looks at what people search for on Google (`scripts/search-demand.mjs`: rising Search Console searches, searches where Datakart only shows on page 2+, and Google autocomplete), has Claude pick the topics with the clearest demand, looks them up in the open-data catalogues of SSB, Geonorge and data.norge.no, and has Claude suggest one next iteration that uses a dataset it found. Only links the catalogues returned are shown. `scripts/render-report-html.mjs` turns it all into a visual, offline HTML page with key numbers, simple charts, «Gode nyheter», «Dette bør du gjøre» and «Neste idé for Datakart», which opens in the browser. Reports are saved to `~/Documents/Datakart-rapporter/YYYY-MM.html`, next to the technical `.md` version and the JSON inputs. They stay local and are never committed, because the repo is public. It runs as a scheduled task in the Claude desktop app (09:00 on the 4th; Search Console needs about 3 days to finalise a month): the task runs the script, opens the page and posts a short summary as a session in the app, and reads the log if a run fails. Tasks run while the app is open, and a missed one runs on the next launch. Without the app, `scripts/monthly-report.sh --install` schedules it with launchd instead (09:00 on the 4th–10th; later days only retry a run that failed) and `--uninstall` removes it. Use one or the other, not both. The `claude` CLI's login can expire: for a login that lasts, store a `claude setup-token` token with `security add-generic-password -s datakart-report-claude -a claude -w`.

---

## Data Sources

| Data | Source | Refresh |
|------|--------|---------|
| Charging stations | NOBIL / Enova (datadump API) | Build-time static JSON |
| Charging status | NOBIL Real-time (Enova WebSocket) | Live via WebSocket |
| Tourist cabins | OpenStreetMap (Overpass API) | Build-time static JSON |
| Wind and hydro power | NVE ArcGIS (Vindkraft2, Vannkraft1) | 1-hour server cache |
| Reservoirs | NVE ArcGIS (Vannkraft1 layer 6) | 1-hour server cache |
| Offshore wind zones | NVE ArcGIS (Havvind2023) | 1-hour server cache |
| Oil and gas facilities | Sodir FactMaps (WGS84 MapServer) | 1-hour server cache |
| River observations | NVE HydAPI | Per-request |
| Housing prices | SSB table 06035 (Selveierboliger) | 24-hour server cache |
| Population | SSB table 07459 | Build-time static JSON |
| Income | SSB tables 14780 (wages per person), 06944 (household after tax), 12852 (monthly wage, bosted vs. arbeidssted) | Build-time static JSON |
| Schools | Utdanningsdirektoratet NSR (`data-nsr.udir.no`) | Build-time static JSON |
| Kindergartens | Utdanningsdirektoratet NBR (`data-nbr.udir.no`) | Build-time static JSON |
| Fastlege data | SSB table 12005 (Fastlegelister og fastlegekonsultasjoner) | Build-time static JSON |
| Kommunale gebyrer | SSB table 12842 (vann, avløp, avfall, feiing) | Build-time static JSON |
| Eiendomsskatt | SSB table 14674 (Eiendomsskatt per kommune) | Build-time static JSON |
| Eierstatus (boforhold) | SSB table 14891 (selveier, andelseier, leier per kommune) | Build-time static JSON |
| Boligtyper | SSB table 06265 (enebolig, småhus, blokk, ...) | Build-time static JSON |
| Utdanningsnivå | SSB table 09429 (grunnskole / vgs / høyere utdanning) | Build-time static JSON |
| Sykehus and legevakt | OpenStreetMap (Overpass, `amenity=hospital`/`clinic` scoped to Norway) | Build-time static JSON |
| Election results | Valgdirektoratet (valgresultat.no) — Stortingsvalg 2025/2021, Kommunestyrevalg 2023/2019 | Build-time static JSON |
| Election history | SSB table 08092 (Stortingsvalg per kommune 1945–2025) + SSB Klass 131 (kommune changes) | Static JSON, regenerated manually |
| Finn.no location codes | Scraped from `finn.no/realestate/homes/search.html` | Build-time static JSON |
| Inflation (KPI) | SSB tables 03013 + 05327 | Loaded once on mount |
| Policy rate | Norges Bank API | Loaded once on mount |
| Nordic inflation | Eurostat HICP | Loaded once on mount |
| Protected areas | SSB table 08936 | 24-hour server cache |
| Weather | MET.no locationforecast | 30-minute server cache |
| Elevation | Kartverket høyde-API | Per-request |
| Municipality boundaries | GitHub (robhop/fylker-og-kommuner) | Build-time static GeoJSON |
| Address search | Geonorge adresser API (via `/api/sok` proxy) | 1-hour edge cache + 24-hour stale-while-revalidate |

Map tiles: [Kartverket WMTS](https://cache.kartverket.no) (topo, topograatone) and [OpenTopoMap](https://opentopomap.org).

---

## Developer and AI Guide

See [CLAUDE.md](CLAUDE.md) for architecture decisions, code patterns, component conventions, and instructions for working with this codebase.
