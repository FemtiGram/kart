# Inntektskart

Choropleth map of income per municipality in Norway, with three datasets:

| Dataset | SSB table | What it measures | Released |
|---------|-----------|------------------|----------|
| **Lønn per person** (default) | 14780 | Median wage income (personinntekt lønn) for residents aged 17+ who had wages. Preliminary figures, plus men / women and the previous year | Early December |
| **Husholdning etter skatt** | 06944 (= InntektStruk13) | Median after-tax income per household, all household types | Mid January |
| **Månedslønn** | 12852 | Median monthly wage (full-time equivalent) for people who **live** in the kommune vs. jobs **located** in it | Early February |

Route: `/lonn`

---

## Data pipeline

All income data is fetched at build time. There is no API route; `/api/income` was removed in Dec 2026.

```
prebuild
  → scripts/fetch-inntekt.mjs     (SSB 06944 + 14780 + 12852, newest year via filter "top")
  → public/data/inntekt.json      (357 kommuner + national figures + year/table per dataset)
  → scripts/build-kommune-profiles.mjs reads it for Stedsprofil (income, lonn, manedslonn, ranks.lonn)
```

- Queries are POSTed to the SSB PxWebApi v0 with JSON-stat2. Regions are filtered to the kommunenummer in `kommuner.geojson`, and region `0` is read as the national figure (14780 and 06944 only; 12852 has no national total).
- 14780 uses `Inntekter225=11` (personinntekt lønn), `Populasjon=04` (bosatte 17+ med beløp) and `ContentsCode` Median + AntPersoner. The person count lets the UI hide the year-on-year change below 500 wage earners, where it is mostly noise.
- 12852 uses `MaaleMetode=01` (median), `ArbBostedRegion` 1 = arbeidssted, 2 = bosted.
- The household previous year is kept **nationally only**: 06944 keys older years by that year's kommunenummer, so the 2024 kommune reform left ~115 kommuner without a match.
- Like the other fetch scripts, an upstream failure keeps the existing file and exits 0 (exit 1 only when no file exists yet). The script refuses to write fewer than 340 kommuner.

The client loads `/data/inntekt.json` and `/api/kommuner` (GeoJSON boundaries) in parallel on mount.

---

## Map features

### Colour scale

Red → yellow → green via `interpolateColor()` from `src/lib/map-utils.tsx`, driven by **percentile rank**, not linear min/max (as on /bolig). A linear scale left the månedslønn map almost all orange because a few high-wage kommuner stretched the range. For månedslønn, the bor and jobber values are pooled into one scale, so flipping the toggle shows real differences instead of re-normalising. No-data kommuner use `--kv-muted-fill`.

### Styling

One stable `styleFor(knr)` function, reading only refs (values, scale, selected kommune), returns the fill and the selection outline. react-leaflet re-applies `style` whenever its identity changes, so a stable function keeps a parent re-render from wiping the selection highlight. Changing the dataset or basis restyles all layers through the same function.

### Controls

- **Dataset sheet**: SlidersHorizontal button next to the search field (same pattern as /kostnader and /helse).
- **Bor her / Jobber her**: segmented toggle top-right, shown only for Månedslønn.
- **Legend** (hidden on mobile): min, max and the median ("Midten").
- **Bakgrunnskart** toggle instead of Kart/Gråtone. No "Min posisjon" button (choropleth).

### Card pattern

- **Compact card**: kommune name + fylke, the current dataset's value and unit, and "±x % vs. medianen".
- **Detail sheet**: the current value with a percentile bar and rank. Below it, "Alle inntektstall for X": wages (women / men, change from last year), household after tax, and månedslønn bor vs. jobber with a plain sentence on the gap. Also a Stedsprofil link and SSB statbank links.
- **Sammenlign**: the shared `useCompare<T>` hook, generalised to the current dataset.

Selection is deep-linkable via `#kommune-<knr>` (`useHashSelection`).

### Search

3-tier search (Fylke 3, Kommune 5, Adresse 2) through `MapSearchBar`. Kommune selection flies to the GeoJSON layer bounds.

---

## Server-rendered content

Below the map, `src/app/lonn/page.tsx` renders "Hva tjener folk i Norge?" from `src/lib/inntekt-facts.ts`:

- national figures with change from last year, and the women/men gap
- top and bottom 10 kommuner by wage, linking to Stedsprofil
- the 10 largest kommuner (wage, household, månedslønn)
- bor vs. jobber examples
- an FAQ (also emitted as FAQPage JSON-LD) and Dataset JSON-LD

Every number and year comes from `inntekt.json`; nothing is typed in by hand. The OG image (`opengraph-image.tsx`) uses the same facts.

---

## Known limitations

- 14780 is **preliminary** and may be revised when SSB publishes final figures.
- The three datasets cover different populations and years, so they don't add up: wages are per person before tax, household income is after tax for everyone in the household, and månedslønn is full-time-equivalent monthly pay.
- Data only changes on a rebuild. When SSB publishes (December, January, February), redeploy to pick up the new year.
- Traffic spikes on the day Skatteetaten publishes the tax lists (early December). The page does **not** show person-level tax data.
