// Shared elevation lookup (Kartverket høyde-API) for the server: the answer
// rendered into the HTML of /map?lat=&lon= (served by /map/punkt, see the
// rewrite in next.config.ts) and the MCP tool at /api/mcp. The map component
// itself still calls Kartverket straight from the browser; formatDatakilde is
// shared with it so the source reads the same everywhere.
import { isWithinNorway } from "@/lib/parse-coordinates";

const HOYDE_API = "https://ws.geonorge.no/hoydedata/v1/punkt";
const ADRESSE_API = "https://ws.geonorge.no/adresser/v1/sok";
const SITE = "https://www.datakart.no";

/** Terrain never changes between deploys, so one lookup per point and month is plenty. */
const REVALIDATE_SECONDS = 60 * 60 * 24 * 30;

export interface Punkt {
  lat: number;
  lon: number;
}

export interface Hoyde {
  /** Metres above sea level as Kartverket returns it, or null when the model has no value (e.g. at sea). */
  moh: number | null;
  datakilde: string | null;
}

export interface Adressetreff extends Punkt {
  /** "Kirkegata 1, STAVANGER" — same label as the map's search results. */
  tekst: string;
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || v.trim() === "") return null;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Turns lat/lon from a query string or tool input into a point inside Norway
 * (mainland + Svalbard, same box as the map's coordinate search), rounded to
 * the 5 decimals the share links use. Anything else — missing, repeated
 * (`?lat=1&lat=2` arrives as an array), non-numeric or outside Norway — is null.
 */
export function parsePunkt(lat: unknown, lon: unknown): Punkt | null {
  const la = toNumber(lat);
  const lo = toNumber(lon);
  if (la == null || lo == null || !isWithinNorway(la, lo)) return null;
  return { lat: Number(la.toFixed(5)), lon: Number(lo.toFixed(5)) };
}

/** "58.97000, 5.73310" — the coordinate format the map shows. */
export function formatKoordinater({ lat, lon }: Punkt): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

/** Turns the høyde-API's `datakilde` code (e.g. "dtm1_33_…") into a readable label. Unknown formats are shown as-is. */
export function formatDatakilde(code: string): string {
  const m = code.match(/^dtm(\d+)/i);
  return m ? `Kartverkets terrengmodell, ${m[1]} m oppløsning` : code;
}

/** Path + query that opens the elevation map on a point, in the same format as the map's "Del" link. */
export function punktSti({ lat, lon }: Punkt, z = 14): string {
  return `/map?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&z=${z}`;
}

/** Absolute version of punktSti, for answers that leave the site (MCP tool results). */
export function punktLenke(punkt: Punkt, z = 14): string {
  return `${SITE}${punktSti(punkt, z)}`;
}

/**
 * Height above sea level at a point. Throws on timeout, network errors and
 * HTTP errors so callers can tell "Kartverket is down" (throw) apart from
 * "Kartverket has no height here" (moh: null).
 */
export async function hentHoyde({ lat, lon }: Punkt, timeoutMs = 4000): Promise<Hoyde> {
  const res = await fetch(`${HOYDE_API}?koordsys=4326&nord=${lat}&ost=${lon}`, {
    next: { revalidate: REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Kartverket høyde-API svarte ${res.status}`);
  const data = (await res.json()) as { punkter?: Array<{ z?: number | null; datakilde?: string }> };
  const p = data.punkter?.[0];
  return {
    moh: typeof p?.z === "number" && Number.isFinite(p.z) ? p.z : null,
    datakilde: p?.datakilde || null,
  };
}

/** First Geonorge address hit for a free-text query, or null when nothing in Norway matches. Throws like hentHoyde. */
export async function finnAdresse(sok: string, timeoutMs = 4000): Promise<Adressetreff | null> {
  const q = sok.trim();
  if (q.length < 2 || q.length > 200) return null;
  const res = await fetch(`${ADRESSE_API}?sok=${encodeURIComponent(q)}&treffPerSide=1&utkoordsys=4326`, {
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Geonorge adresse-API svarte ${res.status}`);
  const data = (await res.json()) as {
    adresser?: Array<{ adressetekst?: string; poststed?: string; representasjonspunkt?: { lat: number; lon: number } }>;
  };
  const hit = data.adresser?.[0];
  const punkt = hit?.representasjonspunkt && parsePunkt(hit.representasjonspunkt.lat, hit.representasjonspunkt.lon);
  if (!hit || !punkt) return null;
  return { ...punkt, tekst: [hit.adressetekst, hit.poststed].filter(Boolean).join(", ") };
}
