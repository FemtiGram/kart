/**
 * The largest party in a kommune's election result. Valgdirektoratet reports
 * the small parties and local lists together as one row, kode "Andre", and in
 * some kommuner that row beats every real party (Stortingsvalg 2025: Alta and
 * Kautokeino; Kommunestyrevalg 2023: 28 kommuner, Hamar among them). A group of
 * lists didn't win anything, so this returns the largest real party, plus the
 * group's row when it is larger, for a "small parties together: X %" note.
 * Used by Stedsprofil and the MCP tool kommune_profil.
 */

export interface PartiResultat {
  kode: string;
  navn: string;
  prosent: number;
}

export const ANDRE_KODE = "Andre";

export function storstParti<T extends PartiResultat>(partier: readonly T[]): { parti: T; andre: T | null } | null {
  let parti: T | null = null;
  let andre: T | null = null;
  for (const p of partier) {
    if (p.kode === ANDRE_KODE) andre = p;
    else if (!parti || p.prosent > parti.prosent) parti = p;
  }
  if (!parti) return null;
  return { parti, andre: andre && andre.prosent > parti.prosent ? andre : null };
}
