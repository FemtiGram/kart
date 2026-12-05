import { afterEach, describe, expect, it, vi } from "vitest";
import { finnAdresse, formatDatakilde, formatKoordinater, hentHoyde, parsePunkt, punktLenke, punktSti } from "./hoyde";

function mockFetch(body: unknown, status = 200) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parsePunkt", () => {
  it("accepts query-string values and rounds to the share links' 5 decimals", () => {
    expect(parsePunkt("58.970012345", "5.733149")).toEqual({ lat: 58.97001, lon: 5.73315 });
  });

  it("accepts numbers (MCP tool input)", () => {
    expect(parsePunkt(61.6364, 8.3125)).toEqual({ lat: 61.6364, lon: 8.3125 });
  });

  it.each([
    [undefined, "5.73"],
    ["58.97", undefined],
    ["", "5.73"],
    ["abc", "5.73"],
    [["58.97", "59"], "5.73"], // ?lat=…&lat=… arrives as an array
    ["55.67", "12.56"], // København
    [40.7, -74.0], // New York
    [Number.NaN, 5],
  ])("rejects %j, %j", (lat, lon) => {
    expect(parsePunkt(lat, lon)).toBeNull();
  });
});

describe("formatting", () => {
  it("formats coordinates like the map", () => {
    expect(formatKoordinater({ lat: 58.97, lon: 5.7331 })).toBe("58.97000, 5.73310");
  });

  it("builds share links in the map's ?lat=&lon=&z= format", () => {
    expect(punktSti({ lat: 61.6364, lon: 8.3125 })).toBe("/map?lat=61.63640&lon=8.31250&z=14");
    expect(punktLenke({ lat: 61.6364, lon: 8.3125 }, 12)).toBe("https://www.datakart.no/map?lat=61.63640&lon=8.31250&z=12");
  });

  it("turns datakilde codes into readable labels", () => {
    expect(formatDatakilde("dtm1_33_120_109")).toBe("Kartverkets terrengmodell, 1 m oppløsning");
    expect(formatDatakilde("DTM10")).toBe("Kartverkets terrengmodell, 10 m oppløsning");
    expect(formatDatakilde("noe annet")).toBe("noe annet");
  });
});

describe("hentHoyde", () => {
  it("returns the height and source from Kartverket", async () => {
    const fetch = mockFetch({ punkter: [{ z: 23.4, datakilde: "dtm1_33_120_109", terrengtype: "Bebygd" }] });
    await expect(hentHoyde({ lat: 58.97, lon: 5.7331 })).resolves.toEqual({ moh: 23.4, datakilde: "dtm1_33_120_109" });
    expect(fetch).toHaveBeenCalledWith(
      "https://ws.geonorge.no/hoydedata/v1/punkt?koordsys=4326&nord=58.97&ost=5.7331",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("returns moh: null when Kartverket has no value", async () => {
    mockFetch({ punkter: [{ z: null, datakilde: "" }] });
    await expect(hentHoyde({ lat: 58.97, lon: 5.0 })).resolves.toEqual({ moh: null, datakilde: null });
  });

  it("throws on HTTP errors so callers can tell 'down' from 'no data'", async () => {
    mockFetch({ error: "nope" }, 503);
    await expect(hentHoyde({ lat: 58.97, lon: 5.7331 })).rejects.toThrow("503");
  });
});

describe("finnAdresse", () => {
  it("returns the first hit with the map's label format", async () => {
    mockFetch({
      adresser: [{ adressetekst: "Kirkegata 1", poststed: "STAVANGER", representasjonspunkt: { lat: 58.9699, lon: 5.73311 } }],
    });
    await expect(finnAdresse("Kirkegata 1, Stavanger")).resolves.toEqual({
      lat: 58.9699,
      lon: 5.73311,
      tekst: "Kirkegata 1, STAVANGER",
    });
  });

  it("returns null when nothing matches", async () => {
    mockFetch({ adresser: [] });
    await expect(finnAdresse("Finnes ikke 999")).resolves.toBeNull();
  });

  it("skips the request for queries the API would reject", async () => {
    const fetch = mockFetch({ adresser: [] });
    await expect(finnAdresse(" a ")).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
