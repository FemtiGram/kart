import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import {
  finnAdresse,
  formatDatakilde,
  formatKoordinater,
  hentHoyde,
  parsePunkt,
  punktLenke,
  type Punkt,
} from "@/lib/hoyde";
import { finnKommune, flereTreffTekst, ingenTreffTekst, kommuneFakta, kommuneFaktaTekst } from "@/lib/kommune-fakta";

/**
 * Public, read-only MCP server (Streamable HTTP, stateless) so AI assistants
 * can use Datakart: add https://www.datakart.no/api/mcp as a connector / MCP
 * server. Two tools: hoyde_over_havet (elevation map, live Kartverket lookup)
 * and kommune_profil (Stedsprofil facts, static build-time data). No auth, no
 * state, nothing written. Tool descriptions are in English because they are
 * read by models; the answers are in Norwegian like the rest of the site.
 */

function feil(tekst: string) {
  return { content: [{ type: "text" as const, text: tekst }], isError: true };
}

// Each title goes both on the tool and in annotations.title: the MCP spec
// moved it to the top level, but Anthropic's directory portal reads it from
// the annotations.
const HOYDE_TITLE = "Høyde over havet i Norge";
const KOMMUNE_TITLE = "Fakta om en norsk kommune";

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "hoyde_over_havet",
      {
        title: HOYDE_TITLE,
        description:
          "Height above sea level (metres, Norwegian 'moh.') for a point in Norway, from the terrain model of Kartverket, " +
          "the Norwegian Mapping Authority. Give either lat and lon (WGS84 decimal degrees) or a Norwegian street address. " +
          "Returns the height, the data source and a link that opens the point on datakart.no's elevation map, which also " +
          "shows the terrain and the current weather there. Use it for questions like 'how high above sea level is <address>', " +
          "'hvor høyt over havet ligger …' or the height of a coordinate in Norway.",
        inputSchema: z.object({
          lat: z.number().optional().describe("Latitude, WGS84 decimal degrees, e.g. 58.9700. Use together with lon."),
          lon: z.number().optional().describe("Longitude, WGS84 decimal degrees, e.g. 5.7331. Use together with lat."),
          adresse: z
            .string()
            .optional()
            .describe("Norwegian street address, e.g. 'Strandkaien 2, Stavanger'. Used when lat/lon are not given."),
        }),
        outputSchema: z.object({
          moh: z.number().nullable().describe("Metres above sea level, null when Kartverket has no value (e.g. at sea)"),
          lat: z.number(),
          lon: z.number(),
          adresse: z.string().nullable().describe("The address that was matched, when the lookup was by address"),
          kilde: z.string().nullable().describe("Data source for the height"),
          kart: z.string().describe("Link to the point on datakart.no's elevation map"),
        }),
        annotations: {
          title: HOYDE_TITLE,
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async ({ lat, lon, adresse }) => {
        let punkt: Punkt | null = null;
        let adressetekst: string | null = null;

        try {
          if (lat != null || lon != null) {
            punkt = parsePunkt(lat, lon);
            if (!punkt) {
              return feil(
                lat == null || lon == null
                  ? "Oppgi både lat og lon, eller en adresse."
                  : `Punktet ${lat}, ${lon} ligger utenfor Norge. Høydekartet dekker bare Norge.`,
              );
            }
          } else if (adresse?.trim()) {
            const treff = await finnAdresse(adresse);
            if (!treff) return feil(`Fant ingen norsk adresse som passer «${adresse.trim()}».`);
            punkt = { lat: treff.lat, lon: treff.lon };
            adressetekst = treff.tekst;
          } else {
            return feil("Oppgi lat og lon, eller en adresse.");
          }

          const hoyde = await hentHoyde(punkt);
          const kart = punktLenke(punkt);
          const kilde = hoyde.datakilde ? formatDatakilde(hoyde.datakilde) : null;
          const sted = adressetekst ? `${adressetekst} (${formatKoordinater(punkt)})` : formatKoordinater(punkt);
          const tekst =
            hoyde.moh != null
              ? `${sted} ligger ${hoyde.moh.toFixed(1)} meter over havet (moh.).${kilde ? ` Kilde: ${kilde}.` : ""} Se punktet i høydekartet: ${kart}`
              : `Kartverket har ingen høydedata for ${sted}. Punktet kan ligge i sjøen eller utenfor høydemodellen. Kart: ${kart}`;

          return {
            content: [{ type: "text" as const, text: tekst }],
            structuredContent: { moh: hoyde.moh, lat: punkt.lat, lon: punkt.lon, adresse: adressetekst, kilde, kart },
          };
        } catch (err) {
          console.warn("[/api/mcp] hoyde_over_havet: upstream feilet:", err);
          return feil("Kartverket eller Geonorge svarte ikke. Prøv igjen om litt.");
        }
      },
    );

    const valgVinner = z
      .object({
        aar: z.number().describe("Election year"),
        parti: z.string().describe("Largest party or list in the kommune (never the 'Andre' group)"),
        prosent: z.number().describe("Its share of the votes, percent"),
        andreProsent: z
          .number()
          .nullable()
          .describe(
            "Combined share of the smaller parties and lists that the official results group as 'Andre'; " +
              "set only when that group is larger than the largest party",
          ),
      })
      .nullable();

    server.registerTool(
      "kommune_profil",
      {
        title: KOMMUNE_TITLE,
        description:
          "Key facts about one of Norway's 357 municipalities (kommuner), from the Stedsprofil pages on datakart.no: " +
          "population (SSB, 1 January, with national rank), area, county (fylke), median household income after tax, " +
          "detached-house price per m², municipal fees and property tax, GP (fastlege) capacity, the largest party in the " +
          "latest parliamentary and municipal elections, a three-sentence summary, and a link to the full profile. " +
          "Give a kommune name (Norwegian, Sami or Kven names all work, accents optional) or its 4-digit kommunenummer. " +
          "Use it for questions like 'hvor mange bor i <kommune>', '<kommune> innbyggere', 'hvilket fylke ligger …' " +
          "or what a place is like. Towns and villages that are not kommuner (Geilo, Sandvika) are not found; use the " +
          "kommune they lie in. Two kommuner are named Herøy and two Våler: then the tool lists both with their fylke " +
          "and kommunenummer instead of guessing, so call it again with the number.",
        inputSchema: z.object({
          kommune: z
            .string()
            .describe(
              "Kommune name or kommunenummer, e.g. 'Tromsø', 'kautokeino', 'Guovdageaidnu', 'Herøy i Nordland' or '0301'.",
            ),
        }),
        outputSchema: z.object({
          kommunenummer: z.string().describe("4-digit kommunenummer (2024 division)"),
          navn: z.string().describe("Official name; Sami/Kven kommuner have both names, e.g. 'Guovdageaidnu - Kautokeino'"),
          fylke: z.string().nullable().describe("County (fylke)"),
          arealKm2: z.number().describe("Area in km²"),
          innbyggere: z.number().nullable().describe("Population per 1 January of innbyggereAar (SSB)"),
          innbyggereAar: z.number().nullable(),
          innbyggereRangering: z.number().nullable().describe("Rank by population, 1 = largest"),
          antallKommuner: z.number().describe("Number of kommuner ranked (357)"),
          medianinntekt: z.number().nullable().describe("Median household income after tax, NOK per year (SSB)"),
          enebolig: z
            .object({
              krPerM2: z.number().describe("Average price per m² for detached houses sold, NOK (SSB)"),
              aar: z.string().describe("Year of the price; the latest year SSB has for this kommune"),
              salg: z.number().nullable().describe("Number of sales behind the price"),
            })
            .nullable()
            .describe("Null when SSB has too few sales to publish a price"),
          gebyrer: z
            .object({
              krPerAar: z.number().describe("Water, sewage, waste and chimney-sweeping fees, NOK per year excl. VAT (SSB)"),
              aar: z.string(),
            })
            .nullable(),
          eiendomsskatt: z
            .object({
              har: z.boolean().describe("False when the kommune has no property tax on homes"),
              krPerAar120m2: z.number().nullable().describe("Tax for a standard 120 m² detached house, NOK per year (SSB)"),
              promille: z.number().nullable().describe("Tax rate in per mille"),
              aar: z.string(),
            })
            .nullable(),
          fastlege: z
            .object({
              ledigKapasitetProsent: z
                .number()
                .nullable()
                .describe("Spare GP list capacity in percent: positive = room for new patients, negative = lists over capacity"),
              utenFastlegeProsent: z.number().nullable().describe("Percent of residents on a list that has no permanent GP"),
              aar: z.string(),
            })
            .nullable(),
          stortingsvalg: valgVinner.describe("Largest party in the kommune at the latest parliamentary election"),
          kommunestyrevalg: valgVinner.describe("Largest party or list at the latest municipal election"),
          sammendrag: z.array(z.string()).describe("Three factual sentences on what stands out, generated from the data (no AI)"),
          lenke: z.string().describe("Link to the full Stedsprofil page on datakart.no"),
        }),
        annotations: {
          title: KOMMUNE_TITLE,
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async ({ kommune }) => {
        if (!kommune?.trim()) return feil("Oppgi et kommunenavn eller et kommunenummer.");
        try {
          const sok = finnKommune(kommune);
          if (sok.type === "ingen") return feil(ingenTreffTekst(kommune));
          if (sok.type === "flere") return feil(flereTreffTekst(kommune, sok.kandidater));
          const fakta = kommuneFakta(sok.profil);
          return {
            content: [{ type: "text" as const, text: kommuneFaktaTekst(fakta) }],
            structuredContent: { ...fakta },
          };
        } catch (err) {
          console.error("[/api/mcp] kommune_profil feilet:", err);
          return feil("Kommunedataene kunne ikke leses akkurat nå. Prøv igjen om litt.");
        }
      },
    );
  },
  {
    serverInfo: { name: "datakart", version: "1.1.0" },
    instructions:
      "Datakart (datakart.no) shows Norwegian open public data on maps. Use hoyde_over_havet for the height above sea level " +
      "of an address or coordinate in Norway; the result links to the point on the elevation map, share it when the user " +
      "would want to see the place, the terrain or the weather. Use kommune_profil for facts about a Norwegian kommune " +
      "(population, county, income, house prices, fees, GPs, elections); the result links to the kommune's full profile " +
      "page. If kommune_profil lists several kommuner with the same name, do not pick one yourself unless the conversation " +
      "makes it clear: ask the user, then call again with the kommunenummer.",
  },
);

export { handler as GET, handler as POST };
