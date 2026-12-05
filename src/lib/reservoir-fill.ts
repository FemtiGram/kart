// NVE's weekly reservoir statistics (magasinstatistikk), shared by the
// /magasin page (server-rendered sentence + table, so Google sees the fill
// level) and /api/reservoirs (the number in the map's corner).
//
// HentOffentligDataSisteUke is the latest published week only (~2.5 KB, all
// areas). The full-history endpoint the route used before is ~5 MB, too big
// for Next's fetch cache. The weekly min/max/median table is ~100 KB and only
// changes once a year.

const BASE = "https://biapi.nve.no/magasinstatistikk/api/Magasinstatistikk";

interface NveWeekRow {
  dato_Id: string;
  omrType: string;
  omrnr: number;
  iso_aar: number;
  iso_uke: number;
  fyllingsgrad: number;
  kapasitet_TWh: number;
  fylling_TWh: number;
  endring_fyllingsgrad: number;
}

interface NveMedianRow {
  omrType: string;
  omrnr: number;
  iso_uke: number;
  medianFyllingsGrad: number;
}

export interface FillArea {
  /** 0 = hele landet, 1–5 = prisområde NO1–NO5. */
  omrnr: number;
  name: string;
  /** Share 0–1. */
  fyllingsgrad: number;
  /** Change since the week before, share (−0.032 = −3,2 prosentpoeng). */
  endring: number;
  kapasitetTWh: number;
  fyllingTWh: number;
  /** NVE's median for the same week, share 0–1. Null if unavailable. */
  median: number | null;
}

export interface FillWeek {
  year: number;
  week: number;
  national: FillArea;
  /** Prisområde NO1–NO5, in order. */
  elspot: FillArea[];
}

// NVE's own names for the elspot areas (HentOmråder).
const ELSPOT_NAMES: Record<number, string> = {
  1: "NO1 Sørøst-Norge",
  2: "NO2 Sørvest-Norge",
  3: "NO3 Midt-Norge",
  4: "NO4 Nord-Norge",
  5: "NO5 Vest-Norge",
};

async function getJson<T>(path: string, revalidate: number, timeoutMs: number): Promise<T> {
  const res = await fetch(`${BASE}/${path}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
    next: { revalidate },
  });
  if (!res.ok) throw new Error(`NVE ${path}: ${res.status}`);
  return (await res.json()) as T;
}

/**
 * The latest published week. Throws on an upstream failure (callers decide:
 * the route answers 502/504, the page renders without the number). The
 * median is optional: skipped with `withMedian = false`, and null if only
 * that request fails.
 */
export async function fetchLatestFill(timeoutMs = 5000, withMedian = true): Promise<FillWeek | null> {
  const [weekRes, medianRes] = await Promise.allSettled([
    getJson<NveWeekRow[]>("HentOffentligDataSisteUke", 3600, timeoutMs),
    withMedian ? getJson<NveMedianRow[]>("HentOffentligDataMinMaxMedian", 86400, timeoutMs) : Promise.resolve([] as NveMedianRow[]),
  ]);
  if (weekRes.status === "rejected") throw weekRes.reason;
  const rows = Array.isArray(weekRes.value) ? weekRes.value : [];
  const nat = rows.find((r) => r.omrType === "NO" && r.omrnr === 0);
  if (!nat || typeof nat.fyllingsgrad !== "number") return null;

  const medians = medianRes.status === "fulfilled" && Array.isArray(medianRes.value) ? medianRes.value : [];
  const medianFor = (omrType: string, omrnr: number) =>
    medians.find((m) => m.omrType === omrType && m.omrnr === omrnr && m.iso_uke === nat.iso_uke)?.medianFyllingsGrad ?? null;

  const area = (r: NveWeekRow, name: string): FillArea => ({
    omrnr: r.omrnr,
    name,
    fyllingsgrad: r.fyllingsgrad,
    endring: r.endring_fyllingsgrad,
    kapasitetTWh: r.kapasitet_TWh,
    fyllingTWh: r.fylling_TWh,
    median: medianFor(r.omrType, r.omrnr),
  });

  const elspot = rows
    .filter((r) => r.omrType === "EL" && ELSPOT_NAMES[r.omrnr] && r.iso_uke === nat.iso_uke && typeof r.fyllingsgrad === "number")
    .sort((a, b) => a.omrnr - b.omrnr)
    .map((r) => area(r, ELSPOT_NAMES[r.omrnr]));

  return {
    year: nat.iso_aar,
    week: nat.iso_uke,
    national: area(nat, "Hele landet"),
    elspot,
  };
}

/** 0.6278 → "62,8 %". */
export const fmtPct = (share: number) => `${(share * 100).toFixed(1).replace(".", ",")} %`;

/** −0.0318 → "3,2 prosentpoeng" (absolute value; the sentence says up or down). */
export const fmtPp = (share: number) => `${Math.abs(share * 100).toFixed(1).replace(".", ",")} prosentpoeng`;
