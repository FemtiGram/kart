import { describe, expect, it } from "vitest";
import { getAllKommuner, getProfileByKnr } from "./kommune-profiles";
import { storstParti } from "./storst-parti";

const p = (kode: string, prosent: number) => ({ kode, navn: kode, prosent });

describe("storstParti", () => {
  it("returns the largest party when it beats the 'Andre' group", () => {
    expect(storstParti([p("A", 30), p("H", 20), p("Andre", 5)])).toEqual({ parti: p("A", 30), andre: null });
  });

  it("skips the 'Andre' group and returns it beside the largest real party", () => {
    expect(storstParti([p("Andre", 58), p("JL", 23), p("A", 19)])).toEqual({ parti: p("JL", 23), andre: p("Andre", 58) });
  });

  it("doesn't rely on the input order", () => {
    expect(storstParti([p("H", 12), p("Andre", 40), p("SP", 25)])?.parti.kode).toBe("SP");
  });

  it("returns null when only the group is there", () => {
    expect(storstParti([p("Andre", 100)])).toBeNull();
    expect(storstParti([])).toBeNull();
  });

  it("names a real party in every kommune's latest elections", () => {
    for (const k of getAllKommuner()) {
      for (const valg of [k.politikk?.stortingsvalg, k.politikk?.kommunestyrevalg]) {
        if (!valg) continue;
        expect(storstParti(valg.partier)?.parti.kode, `${k.name} ${valg.år}`).not.toBe("Andre");
      }
    }
  });

  it("gives Hamar's kommunestyrevalg 2023 to a party, not to 'Andre'", () => {
    const ko = getProfileByKnr("3403")!.politikk!.kommunestyrevalg!;
    expect(ko.vinner.kode).toBe("Andre"); // what valgresultat.no's data says
    const storst = storstParti(ko.partier)!;
    expect(storst.parti.kode).not.toBe("Andre");
    expect(storst.andre?.prosent).toBe(ko.vinner.prosent);
  });
});
