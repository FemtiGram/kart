import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { getAllKommuner } from "@/lib/kommune-profiles";
import type { InntektData } from "@/lib/inntekt";

/**
 * Figures for the server-rendered part of /lonn (and its metadata + OG
 * image), straight from public/data/inntekt.json so every number on the
 * page follows the newest SSB year without anyone editing copy.
 * Server-only: import from server components, never from client components.
 */

let cached: InntektData | null = null;
let cachedMtimeMs = 0;

export function loadInntekt(): InntektData {
  const path = join(process.cwd(), "public", "data", "inntekt.json");
  const mtimeMs = statSync(path).mtimeMs;
  if (cached && cachedMtimeMs === mtimeMs) return cached;
  cached = JSON.parse(readFileSync(path, "utf8")) as InntektData;
  cachedMtimeMs = mtimeMs;
  return cached;
}

export interface InntektRow {
  knr: string;
  name: string;
  slug: string;
  fylke: string | null;
  population: number | null;
  lonn: number | null;
  husholdning: number | null;
  manedBor: number | null;
  manedJobb: number | null;
  lonnRank: number | null;
  husholdningRank: number | null;
}

export interface InntektFacts {
  data: InntektData;
  kommuner: number;
  /** Change in the national median wage from the year before, percent. */
  lonnChange: number | null;
  husholdningChange: number | null;
  /** How much lower women's median wage is than men's, percent. */
  kjonnGap: number | null;
  top: InntektRow[];
  bottom: InntektRow[];
  topHusholdning: InntektRow[];
  largest: InntektRow[];
  /** Kommuner whose residents out-earn the jobs located there the most, and the reverse. */
  borOverJobb: InntektRow[];
  jobbOverBor: InntektRow[];
  oslo: InntektRow | null;
}

const pct = (a: number | null, b: number | null) => (a != null && b != null && b > 0 ? ((a - b) / b) * 100 : null);

function rankMap(rows: InntektRow[], key: "lonn" | "husholdning") {
  const sorted = rows.filter((r) => r[key] != null).sort((a, b) => (b[key] as number) - (a[key] as number));
  return new Map(sorted.map((r, i) => [r.knr, i + 1]));
}

export function getInntektFacts(): InntektFacts {
  const data = loadInntekt();
  const base: InntektRow[] = getAllKommuner().map((p) => {
    const k = data.kommuner[p.knr];
    return {
      knr: p.knr,
      name: p.name,
      slug: p.slug,
      fylke: p.fylke,
      population: p.population,
      lonn: k?.lonn ?? null,
      husholdning: k?.husholdning ?? null,
      manedBor: k?.manedBor ?? null,
      manedJobb: k?.manedJobb ?? null,
      lonnRank: null,
      husholdningRank: null,
    };
  });
  const lonnRanks = rankMap(base, "lonn");
  const husholdningRanks = rankMap(base, "husholdning");
  const rows = base.map((r) => ({
    ...r,
    lonnRank: lonnRanks.get(r.knr) ?? null,
    husholdningRank: husholdningRanks.get(r.knr) ?? null,
  }));

  const withLonn = rows.filter((r) => r.lonn != null).sort((a, b) => (b.lonn as number) - (a.lonn as number));
  const withHusholdning = rows
    .filter((r) => r.husholdning != null)
    .sort((a, b) => (b.husholdning as number) - (a.husholdning as number));
  const gap = (r: InntektRow) => (r.manedBor as number) - (r.manedJobb as number);
  const withBoth = rows.filter((r) => r.manedBor != null && r.manedJobb != null);
  const n = data.national;

  return {
    data,
    kommuner: withLonn.length,
    lonnChange: pct(n.lonn, n.lonnPrev),
    husholdningChange: pct(n.husholdning, n.husholdningPrev),
    kjonnGap: n.lonnMenn && n.lonnKvinner ? ((n.lonnMenn - n.lonnKvinner) / n.lonnMenn) * 100 : null,
    top: withLonn.slice(0, 10),
    bottom: withLonn.slice(-10).reverse(),
    topHusholdning: withHusholdning.slice(0, 3),
    largest: rows
      .filter((r) => r.population != null)
      .sort((a, b) => (b.population as number) - (a.population as number))
      .slice(0, 10),
    borOverJobb: [...withBoth].sort((a, b) => gap(b) - gap(a)).slice(0, 3),
    jobbOverBor: [...withBoth].sort((a, b) => gap(a) - gap(b)).slice(0, 3),
    oslo: rows.find((r) => r.knr === "0301") ?? null,
  };
}
