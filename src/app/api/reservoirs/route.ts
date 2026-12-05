// Slim API route — only the live national fill level for the map's corner.
// Reservoir geometry is static (public/data/reservoirs.json). The NVE
// request lives in src/lib/reservoir-fill.ts (latest week only, ~2.5 KB,
// 1 h fetch cache), shared with the server-rendered /magasin text.

import { fetchLatestFill } from "@/lib/reservoir-fill";
import { upstreamError } from "@/lib/upstream";

export async function GET() {
  try {
    const fill = await fetchLatestFill(5000, false);
    if (!fill) return Response.json({ nationalFill: null });
    const n = fill.national;
    return Response.json({
      nationalFill: {
        fyllingsgrad: n.fyllingsgrad,
        kapasitet_TWh: n.kapasitetTWh,
        fylling_TWh: n.fyllingTWh,
        iso_uke: fill.week,
        endring: n.endring,
      },
    });
  } catch (err) {
    return upstreamError(err, "NVE magasinstatistikk");
  }
}
