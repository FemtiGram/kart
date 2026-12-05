import { describe, expect, it } from "vitest";
import { finnKommune, flereTreffTekst, ingenTreffTekst, kommuneFakta, kommuneFaktaTekst } from "./kommune-fakta";
import { getAllKommuner, getProfileByKnr } from "./kommune-profiles";
import { kommuneSlug } from "./kommune-slug";

// Runs against the committed public/data/kommune-profiles.json, so the
// assertions stick to things a data refresh won't change (knr, names, fylke).

function knr(sok: string) {
  const r = finnKommune(sok);
  return r.type === "treff" ? r.profil.knr : r.type === "flere" ? r.kandidater.map((p) => p.knr) : null;
}

describe("finnKommune", () => {
  it.each([
    ["Oslo", "0301"],
    ["oslo", "0301"],
    ["  Oslo kommune ", "0301"],
    ["Tromsø", "5501"],
    ["tromso", "5501"],
    ["Bærum", "3201"],
    ["baerum", "3201"],
  ])("finds %j by name", (sok, forventet) => {
    expect(knr(sok)).toBe(forventet);
  });

  it.each([
    ["0301", "0301"],
    ["301", "0301"],
    ["5612", "5612"],
  ])("finds %j by kommunenummer", (sok, forventet) => {
    expect(knr(sok)).toBe(forventet);
  });

  it.each(["kautokeino", "Kautokeino", "Guovdageaidnu", "guovdageaidnu - kautokeino", "kautok"])(
    "finds Guovdageaidnu - Kautokeino from %j",
    (sok) => {
      const r = finnKommune(sok);
      expect(r.type).toBe("treff");
      if (r.type === "treff") expect(r.profil.name).toBe("Guovdageaidnu - Kautokeino");
    },
  );

  it("matches every part of a three-language name", () => {
    expect(knr("Omasvuotna")).toBe(knr("Storfjord"));
    expect(knr("Kaivuono")).toBe(knr("Kåfjord"));
  });

  it.each([
    ["Herøy", ["1515", "1818"]],
    ["heroy", ["1515", "1818"]],
    ["Våler", ["3114", "3419"]],
  ])("does not guess between kommuner named %j", (sok, forventet) => {
    const r = finnKommune(sok);
    expect(r.type).toBe("flere");
    if (r.type !== "flere") return;
    expect(r.kandidater.map((p) => p.knr).sort()).toEqual(forventet);
    const tekst = flereTreffTekst(sok, r.kandidater);
    for (const p of r.kandidater) {
      expect(tekst).toContain(p.knr);
      expect(tekst).toContain(p.fylke!);
    }
  });

  it.each([
    ["Herøy i Nordland", "1818"],
    ["Herøy (Møre og Romsdal)", "1515"],
    ["Våler, Østfold", "3114"],
    ["valer i innlandet fylke", "3419"],
  ])("picks the right one when the fylke is named: %j", (sok, forventet) => {
    expect(knr(sok)).toBe(forventet);
  });

  it("lists every match for a partial name instead of picking one", () => {
    expect(knr("Aurdal")).toEqual(expect.arrayContaining([knr("Nord-Aurdal"), knr("Sør-Aurdal")]));
  });

  it.each(["Geilo", "Sandvika", "Atlantis", "9999", "", "   ", "xy"])("finds nothing for %j", (sok) => {
    expect(finnKommune(sok).type).toBe("ingen");
  });

  it("explains a miss in Norwegian", () => {
    expect(ingenTreffTekst("Geilo")).toContain("Fant ingen kommune som heter «Geilo»");
  });
});

describe("kommuneFakta", () => {
  it("builds Oslo's facts from its profile", () => {
    const p = getProfileByKnr("0301")!;
    const f = kommuneFakta(p);
    expect(f).toMatchObject({
      kommunenummer: "0301",
      navn: "Oslo",
      fylke: "Oslo",
      innbyggere: p.population,
      innbyggereRangering: 1,
      antallKommuner: 357,
      medianinntekt: p.income,
      lenke: "https://www.datakart.no/kommune/0301-oslo",
    });
    expect(f.innbyggereAar).toBeGreaterThanOrEqual(2026);
    expect(f.enebolig?.krPerM2).toBe(p.bolig["01"].price);
    expect(f.enebolig?.aar).toBe(p.bolig["01"].trend.at(-1)?.year);
    expect(f.sammendrag).toHaveLength(3);
    expect(f.stortingsvalg?.aar).toBeGreaterThanOrEqual(2025);
    expect(f.kommunestyrevalg?.aar).toBeGreaterThanOrEqual(2023);
  });

  it("writes the answer in Norwegian with nb-NO numbers", () => {
    const p = getProfileByKnr("0301")!;
    const tekst = kommuneFaktaTekst(kommuneFakta(p));
    const innbyggere = new Intl.NumberFormat("nb-NO").format(p.population!);
    expect(tekst).toContain(`Innbyggere: ${innbyggere} per 1. januar`);
    expect(tekst).toContain("Norges største kommune");
    expect(tekst).toContain("Hele stedsprofilen: https://www.datakart.no/kommune/0301-oslo");
    expect(tekst).not.toMatch(/\d,\d{3}/); // no en-US thousands separators
  });

  it("says when a kommune has no property tax on homes", () => {
    const utenSkatt = getAllKommuner().find((p) => p.cost.eiendomsskatt?.has === false)!;
    const f = kommuneFakta(utenSkatt);
    expect(f.eiendomsskatt?.har).toBe(false);
    expect(kommuneFaktaTekst(f)).toContain("ingen eiendomsskatt på boliger");
  });

  it("never names the 'Andre' bucket as the largest party", () => {
    // Stortingsvalg 2025 in Kautokeino: "Andre" (small parties together) 22 %, Rødt 20 %.
    const st = kommuneFakta(getProfileByKnr("5612")!).stortingsvalg!;
    expect(st.parti).toBe("Rødt");
    expect(st.andreProsent).toBeGreaterThan(st.prosent);
    expect(kommuneFaktaTekst(kommuneFakta(getProfileByKnr("5612")!))).toContain(
      "mindre partier og lister fikk til sammen",
    );
  });

  it("builds facts for every kommune without throwing", () => {
    for (const p of getAllKommuner()) {
      const f = kommuneFakta(p);
      expect(f.lenke).toBe(`https://www.datakart.no/kommune/${p.slug}`);
      expect(f.stortingsvalg?.parti).not.toBe("Andre");
      expect(f.kommunestyrevalg?.parti).not.toBe("Andre");
      expect(kommuneFaktaTekst(f).length).toBeLessThan(2000);
    }
  });
});

describe("kommuneSlug", () => {
  it("matches the slugs the build script wrote for all 357 kommuner", () => {
    const alle = getAllKommuner();
    expect(alle).toHaveLength(357);
    for (const p of alle) expect(kommuneSlug(p.knr, p.name)).toBe(p.slug);
  });
});
