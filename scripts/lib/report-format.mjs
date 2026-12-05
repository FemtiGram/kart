// Norwegian formatting and page names (Høydekart, Kommune: Bodø) for the
// monthly report page (render-report-html.mjs).

import { readFileSync } from "node:fs";
import { join } from "node:path";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const nb = (v) => Math.round(v).toLocaleString("nb-NO");
export const pct1 = (v) => `${(v * 100).toFixed(1).replace(".", ",")} %`;
export const monthNb = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("nb-NO", { month: "long", year: "numeric", timeZone: "UTC" });
export const monthShort = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("nb-NO", { month: "short", timeZone: "UTC" }).replace(".", "");

const PAGE_NAMES = {
  "/": "Forsiden", "/map": "Høydekart", "/valg": "Valgkart", "/eiendom": "Tomtegrenser", "/magasin": "Magasinkart",
  "/energikart": "Energikart", "/energi": "Energi (temaside)", "/natur": "Natur (temaside)", "/samfunn": "Samfunn (temaside)",
  "/bolig": "Boligpriser", "/bolig/utvikling": "Boligprisutvikling", "/kommune": "Alle kommuner", "/skoler": "Skoler og barnehager", "/vern": "Verneområder",
  "/prisvekst": "Prisvekst", "/helse": "Helsetilbud", "/lonn": "Inntektskart", "/lading": "Ladestasjoner",
  "/hytter": "Turisthytter", "/kostnader": "Kostnader", "/kilder": "Kilder", "/personvern": "Personvern",
};
// Proper kommune names (Bodø, not "bodo") from the profiles file, by slug.
let kommuneNames;
function kommuneName(slug) {
  if (!kommuneNames) {
    try {
      const p = JSON.parse(readFileSync(join(process.cwd(), "public/data/kommune-profiles.json"), "utf8"));
      kommuneNames = new Map(Object.values(p.profiles).map((k) => [k.slug, k.name]));
    } catch {
      kommuneNames = new Map();
    }
  }
  return kommuneNames.get(slug);
}

/** "/map" → "Høydekart", "/kommune/1804-bodo" → "Kommune: Bodø". */
export function pageName(path) {
  const clean = path.split("?")[0];
  if (PAGE_NAMES[clean]) return PAGE_NAMES[clean];
  const m = clean.match(/^\/kommune\/(\d{4}-.+)$/);
  if (m) return `Kommune: ${kommuneName(m[1]) ?? m[1].replace(/^\d{4}-/, "")}`;
  return clean;
}
