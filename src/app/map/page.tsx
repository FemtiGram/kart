import { ElevationPage, elevationMetadata } from "@/components/elevation-page";

// Static. Links to a point (?lat=&lon=) are rewritten to /map/punkt in
// next.config.ts, which renders the same page plus the point's height.
export const metadata = elevationMetadata;

export default function MapPage() {
  return <ElevationPage />;
}
