/**
 * Shape of public/data/inntekt.json (written by scripts/fetch-inntekt.mjs)
 * plus small pure helpers shared by the /lonn map (client) and the
 * server-rendered figures below it. No Node imports here — the client
 * bundle imports this file.
 */

export interface InntektKommune {
  /** SSB 06944: median household income after tax, kr per year. */
  husholdning: number | null;
  /** SSB 14780: median wage income ("personinntekt lønn"), residents 17+ with wages, kr per year. */
  lonn: number | null;
  lonnPrev: number | null;
  lonnMenn: number | null;
  lonnKvinner: number | null;
  /** Number of residents 17+ with wage income — the base of the lonn median. */
  lonnPersoner: number | null;
  /** SSB 12852: median monthly wage (full-time equivalent) for people who live here. */
  manedBor: number | null;
  /** SSB 12852: median monthly wage for jobs located here. */
  manedJobb: number | null;
}

export interface InntektData {
  generatedAt: string;
  husholdning: { table: string; year: number; prevYear: number | null };
  lonn: { table: string; year: number; prevYear: number | null; preliminary: boolean };
  manedslonn: { table: string; year: number };
  national: {
    husholdning: number | null;
    husholdningPrev: number | null;
    lonn: number | null;
    lonnPrev: number | null;
    lonnMenn: number | null;
    lonnKvinner: number | null;
    lonnPersoner: number | null;
  };
  kommuner: Record<string, InntektKommune>;
}

/** The value fields the map can colour by. */
export type InntektField = "lonn" | "husholdning" | "manedBor" | "manedJobb";

/**
 * Year-on-year change in percent. Null when either value is missing, or
 * when fewer than `minPersons` people are behind the median — in the
 * smallest kommuner (Utsira, ~150 wage earners) a few people changing jobs
 * moves the median by 20 %, which reads as news but is noise.
 */
export function yoyPct(latest: number | null, prev: number | null, persons?: number | null, minPersons = 500): number | null {
  if (latest == null || prev == null || prev <= 0) return null;
  if (persons != null && persons < minPersons) return null;
  return ((latest - prev) / prev) * 100;
}

/** 595500 → "595 500 kr" (no-break spaces, nb-NO). */
export function formatKr(value: number): string {
  return `${new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 0 }).format(Math.round(value))} kr`;
}

/** 4.83 → "+4,8 %", −1.2 → "−1,2 %". */
export function formatPct(value: number, digits = 1): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toLocaleString("nb-NO", { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`;
}
