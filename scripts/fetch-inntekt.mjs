// Fetches income and wage figures per kommune from SSB and writes
// public/data/inntekt.json — the data behind /lonn and the "Inntekt og lønn"
// section on Stedsprofil (build-kommune-profiles.mjs reads this file).
//
//   06944  Household income after tax, median (= the old InntektStruk13 alias).
//          Newest year per kommune; the year before only nationally, because
//          SSB keys older years by the kommunenummer of that year (the 2024
//          Viken/Vestfold-Telemark renumbering left 115 kommuner without a
//          comparable 2023 figure). Published mid January.
//   14780  Wage income ("personinntekt lønn") per person, median, for
//          residents 17+ who had any. Preliminary figures, published early
//          December, the same week Skatteetaten publishes the tax lists.
//          Newest year + the one before, plus men / women.
//   12852  Median monthly wage (full-time equivalent) by where people LIVE
//          and where they WORK. Published early February.
//
// Every year is picked with `filter: "top"` so a new SSB release shows up on
// the next build without a code change.
//
// On an upstream failure or a partial answer the existing file is kept and
// the script exits 0 (exit 1 only when there is no file yet), so an SSB
// outage never fails the Vercel build or replaces good data.
//
// Run with: node scripts/fetch-inntekt.mjs

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const GEOJSON_PATH = join(ROOT, "public", "data", "kommuner.geojson");
const OUT_PATH = join(ROOT, "public", "data", "inntekt.json");
const SSB = "https://data.ssb.no/api/v0/no/table";
// All three tables cover every kommune; far fewer means SSB answered with
// partial data, which must not replace a good file.
const MIN_KOMMUNER = 340;

async function ssb(table, query) {
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(`${SSB}/${table}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, response: { format: "json-stat2" } }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`SSB ${table}: HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt === 1) await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw lastErr;
}

const item = (code, values) => ({ code, selection: { filter: "item", values } });
const top = (n) => ({ code: "Tid", selection: { filter: "top", values: [String(n)] } });
const allRegions = { code: "Region", selection: { filter: "all", values: ["*"] } };

/** json-stat2 → flat rows: { <dimId>: <category code>, value }. */
function decode(data) {
  const ids = data.id;
  const sizes = data.size;
  const codes = ids.map((id) => {
    const index = data.dimension[id].category.index;
    return Object.keys(index).sort((a, b) => index[a] - index[b]);
  });
  const rows = [];
  for (let i = 0; i < data.value.length; i++) {
    let rest = i;
    const row = { value: data.value[i] };
    for (let d = ids.length - 1; d >= 0; d--) {
      row[ids[d]] = codes[d][rest % sizes[d]];
      rest = Math.floor(rest / sizes[d]);
    }
    rows.push(row);
  }
  return rows;
}

function years(data) {
  const index = data.dimension.Tid.category.index;
  return Object.keys(index)
    .sort((a, b) => index[a] - index[b])
    .map(Number);
}

const round = (v) => (v == null ? null : Math.round(v));

async function main() {
  console.log("Fetching income data (SSB 06944, 14780, 12852)...");

  const geo = JSON.parse(readFileSync(GEOJSON_PATH, "utf8"));
  const knrs = new Set(geo.features.map((f) => f.properties.kommunenummer));

  const [husholdRaw, lonnRaw, lonnKjonnRaw, manedRaw] = await Promise.all([
    ssb("06944", [
      allRegions,
      item("HusholdType", ["0000"]),
      item("ContentsCode", ["InntSkatt"]),
      top(2),
    ]),
    ssb("14780", [
      allRegions,
      item("Inntekter225", ["11"]), // Personinntekt lønn
      item("Kjonn", ["0"]),
      item("Populasjon", ["04"]), // Bosatte personer 17 år og eldre med beløp
      item("ContentsCode", ["Median", "AntPersoner"]),
      top(2),
    ]),
    ssb("14780", [
      allRegions,
      item("Inntekter225", ["11"]),
      item("Kjonn", ["1", "2"]),
      item("Populasjon", ["04"]),
      item("ContentsCode", ["Median"]),
      top(1),
    ]),
    ssb("12852", [
      allRegions,
      item("MaaleMetode", ["01"]), // Median
      item("ArbBostedRegion", ["1", "2"]), // 1 = arbeider i regionen, 2 = bor i regionen
      item("Kjonn", ["0"]),
      item("Alder", ["Ialt"]),
      item("AvtaltVanlig", ["0"]), // heltid + deltid (deltid regnet om til heltid)
      item("ContentsCode", ["Manedslonn"]),
      top(1),
    ]),
  ]);

  const [hPrevYear, hYear] = years(husholdRaw);
  const [lPrevYear, lYear] = years(lonnRaw);
  const [mYear] = years(manedRaw);

  const kommuner = {};
  const entry = (knr) =>
    (kommuner[knr] ??= {
      husholdning: null,
      lonn: null,
      lonnPrev: null,
      lonnMenn: null,
      lonnKvinner: null,
      lonnPersoner: null,
      manedBor: null,
      manedJobb: null,
    });

  const national = { husholdning: null, husholdningPrev: null, lonn: null, lonnPrev: null, lonnMenn: null, lonnKvinner: null, lonnPersoner: null };

  for (const r of decode(husholdRaw)) {
    if (r.value == null) continue;
    const key = Number(r.Tid) === hYear ? "husholdning" : "husholdningPrev";
    if (r.Region === "0") national[key] = r.value;
    else if (key === "husholdning" && knrs.has(r.Region)) entry(r.Region)[key] = r.value;
  }

  for (const r of decode(lonnRaw)) {
    if (r.value == null) continue;
    const latest = Number(r.Tid) === lYear;
    const key = r.ContentsCode === "AntPersoner" ? (latest ? "lonnPersoner" : null) : latest ? "lonn" : "lonnPrev";
    if (!key) continue;
    if (r.Region === "0") national[key] = r.value;
    else if (knrs.has(r.Region)) entry(r.Region)[key] = r.value;
  }

  for (const r of decode(lonnKjonnRaw)) {
    if (r.value == null) continue;
    const key = r.Kjonn === "1" ? "lonnMenn" : "lonnKvinner";
    if (r.Region === "0") national[key] = r.value;
    else if (knrs.has(r.Region)) entry(r.Region)[key] = r.value;
  }

  for (const r of decode(manedRaw)) {
    if (r.value == null || !knrs.has(r.Region)) continue;
    entry(r.Region)[r.ArbBostedRegion === "2" ? "manedBor" : "manedJobb"] = round(r.value);
  }

  const count = (key) => Object.values(kommuner).filter((k) => k[key] != null).length;
  const counts = {
    husholdning: count("husholdning"),
    lonn: count("lonn"),
    manedBor: count("manedBor"),
    manedJobb: count("manedJobb"),
  };
  console.log(
    `  06944 husholdning ${hYear}: ${counts.husholdning} kommuner · 14780 lønn ${lYear}: ${counts.lonn} · 12852 månedslønn ${mYear}: ${counts.manedBor} bor / ${counts.manedJobb} jobber`,
  );
  for (const [key, n] of Object.entries(counts)) {
    if (n < MIN_KOMMUNER) throw new Error(`${key}: only ${n} kommuner (expected ≥ ${MIN_KOMMUNER})`);
  }
  if (national.husholdning == null || national.lonn == null) {
    throw new Error("missing national figures (Region 0)");
  }

  const out = {
    generatedAt: new Date().toISOString(),
    husholdning: { table: "06944", year: hYear, prevYear: hPrevYear ?? null },
    lonn: { table: "14780", year: lYear, prevYear: lPrevYear ?? null, preliminary: true },
    manedslonn: { table: "12852", year: mYear },
    national,
    kommuner: Object.fromEntries(Object.entries(kommuner).sort(([a], [b]) => a.localeCompare(b))),
  };
  writeFileSync(OUT_PATH, JSON.stringify(out));
  console.log(`  ✓ Wrote ${OUT_PATH} (${Object.keys(kommuner).length} kommuner)`);
}

main().catch((err) => {
  console.error(`  ✗ Income fetch failed: ${err.message}`);
  if (existsSync(OUT_PATH)) {
    console.log("  → Keeping existing inntekt.json");
    process.exit(0);
  }
  process.exit(1);
});
