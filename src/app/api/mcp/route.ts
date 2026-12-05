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

/**
 * Public, read-only MCP server (Streamable HTTP, stateless) so AI assistants
 * can use the elevation map: add https://www.datakart.no/api/mcp as a
 * connector / MCP server. No auth, no state, nothing written. Tool
 * descriptions are in English because they are read by models; the answers
 * are in Norwegian like the rest of the site.
 */

function feil(tekst: string) {
  return { content: [{ type: "text" as const, text: tekst }], isError: true };
}

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "hoyde_over_havet",
      {
        title: "Høyde over havet i Norge",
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
  },
  {
    serverInfo: { name: "datakart", version: "1.0.0" },
    instructions:
      "Datakart (datakart.no) shows Norwegian open public data on maps. Use hoyde_over_havet for the height above sea level " +
      "of an address or coordinate in Norway. The result includes a link to the point on the elevation map; share it when " +
      "the user would want to see the place, the terrain or the weather.",
  },
);

export { handler as GET, handler as POST };
