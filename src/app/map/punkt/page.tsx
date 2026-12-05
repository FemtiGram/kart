import { cache } from "react";
import type { Metadata } from "next";
import { ElevationPage, elevationMetadata } from "@/components/elevation-page";
import { formatKoordinater, hentHoyde, parsePunkt, punktSti, type Hoyde } from "@/lib/hoyde";

// Serves /map?lat=&lon= (rewrite in next.config.ts; the browser keeps the
// /map URL). Same page as /map, plus the linked point's height in the HTML,
// in the title and in the link preview — what a crawler, an AI assistant or
// a chat app sees when someone shares a point. Canonical stays /map so every
// shared point doesn't become its own search result.

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * One Kartverket lookup per request, shared by generateMetadata and the page.
 * A slow or failing Kartverket must never break the page: on any error the
 * answer is left out and the map in the browser fetches the height as usual.
 * Kept short because the visitor waits for this before the page starts.
 */
const hoydeForSide = cache(async (lat: number, lon: number): Promise<Hoyde | null> => {
  try {
    return await hentHoyde({ lat, lon }, 2500);
  } catch (err) {
    console.warn("[/map/punkt] Kartverket høyde-API utilgjengelig:", err);
    return null;
  }
});

function zoomFra(z: string | string[] | undefined): number {
  const n = typeof z === "string" ? Number(z) : NaN;
  return Number.isInteger(n) && n >= 3 && n <= 18 ? n : 14;
}

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const params = await searchParams;
  const punkt = parsePunkt(params.lat, params.lon);
  const hoyde = punkt ? await hoydeForSide(punkt.lat, punkt.lon) : null;
  if (!punkt || hoyde?.moh == null) return elevationMetadata;

  const koordinater = formatKoordinater(punkt);
  const moh = hoyde.moh.toFixed(1);
  const title = `${moh} moh. – høyde over havet ved ${koordinater}`;
  const description = `Punktet ${koordinater} ligger ${moh} meter over havet ifølge Kartverkets høydemodell. Se punktet i høydekartet, med været akkurat nå fra MET.no.`;
  return {
    ...elevationMetadata,
    title,
    description,
    openGraph: {
      ...elevationMetadata.openGraph,
      title,
      description,
      url: punktSti(punkt, zoomFra(params.z)),
    },
  };
}

export default async function MapPunktPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const punkt = parsePunkt(params.lat, params.lon);
  const hoyde = punkt ? await hoydeForSide(punkt.lat, punkt.lon) : null;
  return <ElevationPage punkt={punkt} hoyde={hoyde} />;
}
