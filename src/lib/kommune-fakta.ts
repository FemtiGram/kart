import { nb } from "@/lib/nb";
import { getAllKommuner, getProfileByKnr, getTotals, type KommuneProfile } from "@/lib/kommune-profiles";
import { normalizeKommuneNavn } from "@/lib/kommune-slug";

/**
 * Kommune lookup + key facts for the MCP tool `kommune_profil`. Server-only
 * (reads kommune-profiles.json through kommune-profiles.ts). Same data and the
 * same numbers as the Stedsprofil page at /kommune/<slug>.
 */

export const SITE = "https://www.datakart.no";

// ─── Lookup ──────────────────────────────────────────────────

export type KommuneSok =
  | { type: "treff"; profil: KommuneProfile }
  | { type: "flere"; kandidater: KommuneProfile[] }
  | { type: "ingen" };

/** Normalised query: diacritics stripped like the /kommune search, the word "kommune" and stray punctuation dropped. */
function rens(s: string): string {
  return normalizeKommuneNavn(s.normalize("NFC"))
    .replace(/\bkommune\b/g, " ")
    .replace(/[«»"'.]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Every name a kommune goes by, normalised: the full name and each part of a
 * bilingual one ("Guovdageaidnu - Kautokeino" → both, "Storfjord - Omasvuotna -
 * Omasvuono" → all three).
 */
function navnevarianter(p: KommuneProfile): string[] {
  const full = rens(p.name);
  return [full, ...p.name.split(/\s+-\s+/).map(rens)];
}

/** "herøy i nordland", "herøy, nordland", "herøy (nordland)", "herøy nordland fylke" */
function matcherMedFylke(sok: string, p: KommuneProfile): boolean {
  if (!p.fylke) return false;
  const fylke = rens(p.fylke);
  return navnevarianter(p).some((v) => {
    if (!sok.startsWith(v + " ") && !sok.startsWith(v + ",") && !sok.startsWith(v + "(")) return false;
    const rest = sok
      .slice(v.length)
      .replace(/[(),]/g, " ")
      .trim()
      .replace(/^i\s+/, "")
      .replace(/\s+fylke$/, "")
      .trim();
    return rest === fylke;
  });
}

function sortert(list: KommuneProfile[]): KommuneProfile[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name, "nb") || a.knr.localeCompare(b.knr));
}

/**
 * Find a kommune by kommunenummer ("0301", "301") or name. Names match
 * diacritic-insensitively on the full name or any part of a Sami/Kven
 * bilingual name ("kautokeino", "Guovdageaidnu"). A name shared by two
 * kommuner (Herøy, Våler) is never guessed: it returns both, unless the query
 * names the fylke too ("Herøy i Nordland"). Falls back to the substring match
 * the /kommune search uses, for partial names.
 */
export function finnKommune(sok: string): KommuneSok {
  const raw = sok.normalize("NFC").trim();
  if (!raw) return { type: "ingen" };

  if (/^\d{3,4}$/.test(raw)) {
    const profil = getProfileByKnr(raw.padStart(4, "0"));
    return profil ? { type: "treff", profil } : { type: "ingen" };
  }

  const q = rens(raw);
  if (!q) return { type: "ingen" };
  const alle = getAllKommuner();

  const eksakt = alle.filter((p) => navnevarianter(p).includes(q));
  if (eksakt.length === 1) return { type: "treff", profil: eksakt[0] };
  if (eksakt.length > 1) return { type: "flere", kandidater: sortert(eksakt) };

  const medFylke = alle.filter((p) => matcherMedFylke(q, p));
  if (medFylke.length === 1) return { type: "treff", profil: medFylke[0] };
  if (medFylke.length > 1) return { type: "flere", kandidater: sortert(medFylke) };

  // Partial name, same rule as the /kommune search box. Short fragments
  // ("os", "bø") would match half the country, so they must be exact.
  if (q.length < 3) return { type: "ingen" };
  const delvis = alle.filter((p) => rens(p.name).includes(q));
  if (delvis.length === 1) return { type: "treff", profil: delvis[0] };
  if (delvis.length > 1) return { type: "flere", kandidater: sortert(delvis) };
  return { type: "ingen" };
}

// ─── Facts ───────────────────────────────────────────────────

export interface ValgVinner {
  aar: number;
  parti: string;
  prosent: number;
  /** Smaller parties + lists that Valgdirektoratet reports together as "Andre", only when they add up to more than `parti`. */
  andreProsent: number | null;
}

export interface KommuneFakta {
  kommunenummer: string;
  navn: string;
  fylke: string | null;
  arealKm2: number;
  innbyggere: number | null;
  innbyggereAar: number | null;
  innbyggereRangering: number | null;
  antallKommuner: number;
  medianinntekt: number | null;
  enebolig: { krPerM2: number; aar: string; salg: number | null } | null;
  gebyrer: { krPerAar: number; aar: string } | null;
  eiendomsskatt: { har: boolean; krPerAar120m2: number | null; promille: number | null; aar: string } | null;
  fastlege: { ledigKapasitetProsent: number | null; utenFastlegeProsent: number | null; aar: string } | null;
  stortingsvalg: ValgVinner | null;
  kommunestyrevalg: ValgVinner | null;
  sammendrag: string[];
  lenke: string;
}

const en = (n: number) => Math.round(n * 10) / 10;

/**
 * Largest party in the kommune. Valgdirektoratet lumps the small parties and
 * local lists together as "Andre", and in some kommuner that bucket beats every
 * real party (Kautokeino, Alta; 28 kommunestyrevalg in 2023). A bucket is not a
 * winner, so name the largest real party and give the bucket's total beside it.
 */
function vinner(valg: NonNullable<KommuneProfile["politikk"]>["stortingsvalg"]): ValgVinner | null {
  if (!valg) return null;
  const sortert = [...valg.partier].sort((a, b) => b.prosent - a.prosent);
  const storst = sortert.find((p) => p.kode !== "Andre");
  if (!storst) return null;
  const andre = sortert.find((p) => p.kode === "Andre");
  return {
    aar: valg.år,
    parti: storst.navn,
    prosent: en(storst.prosent),
    andreProsent: andre && andre.prosent > storst.prosent ? en(andre.prosent) : null,
  };
}

export function kommuneFakta(p: KommuneProfile): KommuneFakta {
  const totals = getTotals();
  const enebolig = p.bolig?.["01"];
  const eneboligAar = enebolig?.trend?.[enebolig.trend.length - 1]?.year;
  const { eiendomsskatt, gebyrer } = p.cost;
  const kapasitet = p.health.latest.KOSreservekapasi0000;
  const utenLege = p.health.latest.KOSandelpasiente0000;

  return {
    kommunenummer: p.knr,
    navn: p.name,
    fylke: p.fylke,
    arealKm2: Math.round(p.area),
    innbyggere: p.population,
    innbyggereAar: totals.populationYear ?? null,
    innbyggereRangering: p.ranks.population,
    antallKommuner: totals.kommuner,
    medianinntekt: p.income,
    enebolig:
      enebolig && enebolig.price > 0 && eneboligAar
        ? { krPerM2: Math.round(enebolig.price), aar: eneboligAar, salg: enebolig.count }
        : null,
    gebyrer: gebyrer?.total != null ? { krPerAar: Math.round(gebyrer.total), aar: gebyrer.year } : null,
    eiendomsskatt: eiendomsskatt
      ? {
          har: eiendomsskatt.has,
          krPerAar120m2: eiendomsskatt.annualFor120m2,
          promille: eiendomsskatt.promille,
          aar: eiendomsskatt.year,
        }
      : null,
    fastlege:
      kapasitet != null || utenLege != null
        ? {
            // SSB's index is centred on 100; shown as ±% like on /helse and Stedsprofil.
            ledigKapasitetProsent: kapasitet != null ? Math.round(kapasitet - 100) : null,
            utenFastlegeProsent: utenLege != null ? en(utenLege) : null,
            aar: p.health.year,
          }
        : null,
    stortingsvalg: vinner(p.politikk?.stortingsvalg ?? null),
    kommunestyrevalg: vinner(p.politikk?.kommunestyrevalg ?? null),
    sammendrag: p.snapshot ?? [],
    lenke: `${SITE}/kommune/${p.slug}`,
  };
}

// ─── Norwegian text answer ───────────────────────────────────

const desimal = (n: number) => n.toLocaleString("nb-NO", { maximumFractionDigits: 1 });
const medFortegn = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");

export function kommuneFaktaTekst(f: KommuneFakta): string {
  const linjer: string[] = [];
  linjer.push(`${f.navn} kommune${f.fylke ? `, ${f.fylke} fylke` : ""} (kommunenummer ${f.kommunenummer})`);

  if (f.innbyggere != null) {
    const per = f.innbyggereAar ? ` per 1. januar ${f.innbyggereAar}` : "";
    const rang =
      f.innbyggereRangering == null
        ? ""
        : f.innbyggereRangering === 1
          ? ", Norges største kommune"
          : `, nr. ${f.innbyggereRangering} av ${f.antallKommuner} kommuner etter folketall`;
    linjer.push(`Innbyggere: ${nb(f.innbyggere)}${per}${rang}`);
  }
  if (f.arealKm2 > 0) linjer.push(`Areal: ${nb(f.arealKm2)} km²`);
  if (f.medianinntekt != null) linjer.push(`Medianinntekt etter skatt per husholdning: ${nb(f.medianinntekt)} kr`);
  if (f.enebolig) {
    const salg = f.enebolig.salg != null ? `, ${nb(f.enebolig.salg)} salg` : "";
    linjer.push(`Enebolig: ${nb(f.enebolig.krPerM2)} kr/m² (${f.enebolig.aar}${salg})`);
  }
  if (f.gebyrer) {
    linjer.push(`Kommunale gebyrer for vann, avløp, avfall og feiing: ${nb(f.gebyrer.krPerAar)} kr i året (${f.gebyrer.aar})`);
  }
  if (f.eiendomsskatt) {
    const e = f.eiendomsskatt;
    const tekst = !e.har
      ? "ingen eiendomsskatt på boliger"
      : e.krPerAar120m2 != null
        ? `${nb(e.krPerAar120m2)} kr i året for en enebolig på 120 m²`
        : e.promille != null
          ? `${desimal(e.promille)} promille (SSB har ikke beregnet beløpet for en enebolig på 120 m²)`
          : "kommunen har eiendomsskatt, men SSB har ikke tall for boliger";
    linjer.push(`Eiendomsskatt: ${tekst} (${e.aar})`);
  }
  if (f.fastlege) {
    const deler: string[] = [];
    if (f.fastlege.ledigKapasitetProsent != null) {
      deler.push(`${medFortegn(f.fastlege.ledigKapasitetProsent)} % ledig kapasitet på listene`);
    }
    if (f.fastlege.utenFastlegeProsent != null) {
      deler.push(`${desimal(f.fastlege.utenFastlegeProsent)} % av innbyggerne står på en liste uten fast lege`);
    }
    linjer.push(`Fastlege: ${deler.join(", ")} (${f.fastlege.aar})`);
  }
  for (const [valg, v] of [
    ["Stortingsvalget", f.stortingsvalg],
    ["Kommunestyrevalget", f.kommunestyrevalg],
  ] as const) {
    if (!v) continue;
    const andre = v.andreProsent != null ? ` (mindre partier og lister fikk til sammen ${desimal(v.andreProsent)} %)` : "";
    linjer.push(`${valg} ${v.aar}: ${v.parti} størst med ${desimal(v.prosent)} %${andre}`);
  }

  const avsnitt = [linjer.join("\n")];
  if (f.sammendrag.length) avsnitt.push(`Sammendrag: ${f.sammendrag.join(" ")}`);
  avsnitt.push(`Kilder: SSB og Valgdirektoratet. Hele stedsprofilen: ${f.lenke}`);
  return avsnitt.join("\n\n");
}

/** Text for a name several kommuner share: never guess, let the model (or the user) pick. */
export function flereTreffTekst(sok: string, kandidater: KommuneProfile[]): string {
  const vis = kandidater.slice(0, 10);
  const liste = vis.map((p) => `- ${p.name}${p.fylke ? ` i ${p.fylke}` : ""} (kommunenummer ${p.knr})`).join("\n");
  const flere = kandidater.length > vis.length ? `\n… og ${kandidater.length - vis.length} til. Bruk et mer presist navn.` : "";
  return (
    `Flere kommuner passer «${sok.trim()}»:\n${liste}${flere}\n\n` +
    "Spør brukeren hvilken som menes hvis det ikke går fram av samtalen, og kall verktøyet igjen med kommunenummeret."
  );
}

export function ingenTreffTekst(sok: string): string {
  return (
    `Fant ingen kommune som heter «${sok.trim()}». Sjekk stavemåten, eller oppgi kommunenummeret (fire sifre, ` +
    "inndelingen fra 1. januar 2024). Tettsteder og bydeler som Geilo eller Sandvika er ikke kommuner: " +
    "bruk kommunen de ligger i (Hol, Bærum)."
  );
}
