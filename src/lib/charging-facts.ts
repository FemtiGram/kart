import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nb } from "@/lib/nb";

export { nb };

/**
 * The numbers in the /lading intro, description and FAQ, counted at build
 * time from public/data/stations.json (NOBIL, re-fetched by prebuild) so the
 * text always matches the map. Server-only: import from page.tsx, never from
 * client components.
 */

interface Station {
  operator: string | null;
  county: string | null;
  numPoints?: number;
  maxKw?: number | null;
  open24h?: boolean;
  parkingFee?: boolean;
  availability?: string;
  connectors?: { type: string; count?: number }[];
}

export interface ChargingFacts {
  stations: number;
  points: number;
  /** Open to everyone (NOBIL availability "Public"). */
  publicStations: number;
  fast50: number;
  fast150: number;
  open24hShare: number;
  freeParkingShare: number;
  /** Largest counties by station count, descending. */
  counties: { name: string; n: number }[];
  /** Largest operators by station count, descending; `slowShare` = share below 50 kW. */
  operators: { name: string; n: number; slowShare: number }[];
  operatorCount: number;
  tesla: number;
  connectors: { type2: number; ccs: number; chademo: number; tesla: number };
}

const countBy = <T,>(items: T[], key: (x: T) => string | null | undefined) => {
  const m = new Map<string, T[]>();
  for (const x of items) {
    const k = key(x);
    if (!k) continue;
    const list = m.get(k);
    if (list) list.push(x);
    else m.set(k, [x]);
  }
  return [...m].sort((a, b) => b[1].length - a[1].length);
};

let cache: ChargingFacts | null = null;

export function getChargingFacts(): ChargingFacts {
  if (cache) return cache;
  const all = JSON.parse(readFileSync(join(process.cwd(), "public/data/stations.json"), "utf8")) as Station[];

  const connectorTotal = (type: string) =>
    all.reduce((s, x) => s + (x.connectors ?? []).filter((c) => c.type === type).reduce((t, c) => t + (c.count ?? 0), 0), 0);
  const share = (pred: (x: Station) => boolean) => (all.length ? all.filter(pred).length / all.length : 0);
  // "Kople AS" and "Kople" are one operator; only used for the total count.
  const normOperator = (s: string | null) => (s ?? "").toLowerCase().replace(/[.,]/g, "").replace(/\s+(as|asa|ab|sa)$/, "").trim();

  cache = {
    stations: all.length,
    points: all.reduce((s, x) => s + (x.numPoints ?? 0), 0),
    publicStations: all.filter((x) => x.availability === "Public").length,
    fast50: all.filter((x) => (x.maxKw ?? 0) >= 50).length,
    fast150: all.filter((x) => (x.maxKw ?? 0) >= 150).length,
    open24hShare: share((x) => x.open24h === true),
    freeParkingShare: share((x) => x.parkingFee === false),
    counties: countBy(all, (x) => x.county).slice(0, 3).map(([name, l]) => ({ name, n: l.length })),
    operators: countBy(all, (x) => x.operator)
      .slice(0, 4)
      .map(([name, l]) => ({ name, n: l.length, slowShare: l.filter((x) => (x.maxKw ?? 0) < 50).length / l.length })),
    operatorCount: countBy(all, (x) => normOperator(x.operator)).length,
    tesla: all.filter((x) => x.operator === "Tesla").length,
    connectors: {
      type2: connectorTotal("Type 2"),
      ccs: connectorTotal("CCS/Combo"),
      chademo: connectorTotal("CHAdeMO"),
      tesla: connectorTotal("Tesla Connector Model"),
    },
  };
  return cache;
}

/** 484 → "480", 5176 → "5 100": rounded down, for "over …". */
export const floorNb = (n: number) => nb(n < 1000 ? Math.floor(n / 10) * 10 : Math.floor(n / 100) * 100);

/** 0.966 → "97 %". */
export const pctNb = (share: number) => `${Math.round(share * 100)} %`;
