/**
 * Lowercase and strip Norwegian + Sami diacritics, so "kautokeino" matches
 * "Guovdageaidnu - Kautokeino" and "tromso" matches "Tromsø". Shared by the
 * kommune searches (/kommune index, landing page, MCP tool) and the slug.
 */
export function normalizeKommuneNavn(s: string): string {
  return s
    .toLowerCase()
    .replaceAll("æ", "ae")
    .replaceAll("ø", "o")
    .replaceAll("å", "a")
    .replaceAll("á", "a")
    .replaceAll("č", "c")
    .replaceAll("ŋ", "ng")
    .replaceAll("š", "s")
    .replaceAll("ŧ", "t")
    .replaceAll("ž", "z");
}

/**
 * Compute a kommune profile slug from knr + name.
 * Must match the logic in scripts/build-kommune-profiles.mjs so that
 * client-side URL construction matches the pre-rendered static params.
 */
export function kommuneSlug(knr: string, name: string): string {
  const displayName = name.split(/\s+-\s+/)[0].trim() || name;
  const slug = normalizeKommuneNavn(displayName)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${knr}-${slug}`;
}
