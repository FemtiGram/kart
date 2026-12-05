import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import ReservoirMap from "@/components/reservoir-map-loader";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { fetchLatestFill, fmtPct, fmtPp, type FillWeek } from "@/lib/reservoir-fill";
import { nb } from "@/lib/nb";

// The fill level below the map is rendered on the server from NVE's latest
// week, so Google and AI assistants read the number (the map only renders in
// the browser). NVE publishes on Wednesdays; re-render at most hourly.
export const revalidate = 3600;

// Counted from the map's own data (NVE, fetched by prebuild), so the text
// matches the map's header. The old FAQ said "over 500" and "26 000 Mm³"
// while the map showed 1 254 magasiner and 62 491 Mm³.
function reservoirFacts(): { count: number; volumeMm3: number } | null {
  try {
    const { reservoirs } = JSON.parse(readFileSync(join(process.cwd(), "public", "data", "reservoirs.json"), "utf8")) as {
      reservoirs: { volumeMm3: number | null }[];
    };
    if (!reservoirs?.length) return null;
    return { count: reservoirs.length, volumeMm3: reservoirs.reduce((s, r) => s + (r.volumeMm3 ?? 0), 0) };
  } catch {
    return null;
  }
}
const facts = reservoirFacts();

// Search Console, Nov 2026: "fyllingsgrad vannmagasin" and "vannmagasin
// fyllingsgrad" showed the page around position 10 with almost no clicks,
// under the old title "Magasinkart — Datakart" (doubled by the layout template).
const TITLE = "Fyllingsgrad i vannmagasinene nå";
const DESCRIPTION =
  `Hvor fulle er vannmagasinene nå? Ukentlig fyllingsgrad fra NVE for hele landet og hvert prisområde (NO1–NO5), sammenlignet med det normale for uka, og kart over ${facts ? `${nb(facts.count)} vannmagasiner` : "Norges vannmagasiner"}.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/magasin" },
  openGraph: { title: `${TITLE} — Datakart`, description: DESCRIPTION, type: "website", url: "/magasin", locale: "nb_NO", siteName: "Datakart" },
};

async function latestFill(): Promise<FillWeek | null> {
  try {
    return await fetchLatestFill(5000);
  } catch (err) {
    // NVE down: render the page without the number rather than failing the
    // build or the revalidation; the next revalidation tries again.
    console.warn("[magasin] NVE fill level unavailable:", err);
    return null;
  }
}

const twh = (v: number) => `${v.toFixed(1).replace(".", ",")} TWh`;

function FillSection({ fill }: { fill: FillWeek | null }) {
  if (!fill) {
    return (
      <p className="text-foreground/80 leading-relaxed">
        Fyllingsgraden for hele landet vises øverst i kartet. NVE publiserer nye tall hver uke, for hele landet og for
        hvert prisområde.
      </p>
    );
  }
  const n = fill.national;
  const change =
    Math.abs(n.endring) < 0.0005
      ? "Det er omtrent som uka før."
      : `Det er ${fmtPp(n.endring)} ${n.endring < 0 ? "lavere" : "høyere"} enn uka før.`;
  // From the rounded figures, so the gap matches the two numbers the reader
  // sees (62,8 % vs 77,0 % → 14,2, not 14,3 from the raw values).
  const r1 = (share: number) => Math.round(share * 1000) / 1000;
  const diff = n.median != null ? r1(n.fyllingsgrad) - r1(n.median) : null;
  const normal =
    n.median == null || diff == null
      ? null
      : Math.abs(diff) < 0.0005
        ? `Normalt for uke ${fill.week} er ${fmtPct(n.median)} (NVEs median), så magasinene ligger på det normale.`
        : `Normalt for uke ${fill.week} er ${fmtPct(n.median)} (NVEs median), så magasinene er ${fmtPp(diff)} ${diff < 0 ? "under" : "over"} det normale.`;
  return (
    <>
      <p className="text-foreground/80 leading-relaxed">
        Fyllingsgraden i de norske vannmagasinene var <strong className="font-bold text-foreground">{fmtPct(n.fyllingsgrad)}</strong> i
        uke {fill.week} {fill.year}, ifølge NVE. {change} {normal}
      </p>
      <p className="text-foreground/80 leading-relaxed mt-3">
        Magasinene rommet da {twh(n.fyllingTWh)} av en samlet kapasitet på {twh(n.kapasitetTWh)}. NVE publiserer nye tall
        hver uke.
      </p>
      {fill.elspot.length > 0 && (
        <>
          <h3 className="mt-8 text-lg font-bold tracking-tight" style={{ color: "var(--kv-blue)" }}>
            Fyllingsgrad per prisområde
          </h3>
          <div className="mt-3 overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-[13px] sm:text-sm">
              <caption className="sr-only">Fyllingsgrad i vannmagasinene per prisområde, uke {fill.week} {fill.year}, og NVEs median for samme uke</caption>
              <thead>
                <tr className="border-b text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className="px-2.5 sm:px-4 py-2.5">Prisområde</th>
                  <th scope="col" className="px-2.5 sm:px-4 py-2.5 text-right whitespace-nowrap">Uke {fill.week}</th>
                  <th scope="col" className="px-2.5 sm:px-4 py-2.5 text-right whitespace-nowrap">Normalt</th>
                </tr>
              </thead>
              <tbody>
                {[...fill.elspot, n].map((a) => (
                  <tr key={a.omrnr} className="border-b last:border-0">
                    <th scope="row" className="px-2.5 sm:px-4 py-2 text-left font-semibold" style={{ color: "var(--kv-blue)" }}>{a.name}</th>
                    <td className="px-2.5 sm:px-4 py-2 text-right tabular-nums font-semibold whitespace-nowrap">{fmtPct(a.fyllingsgrad)}</td>
                    <td className="px-2.5 sm:px-4 py-2 text-right tabular-nums text-foreground/80 whitespace-nowrap">{a.median != null ? fmtPct(a.median) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Kilde: NVE magasinstatistikk. «Normalt» er NVEs median for samme uke.
          </p>
        </>
      )}
    </>
  );
}

const faqs = [
  {
    q: "Hvor mange vannmagasiner finnes i Norge?",
    a: `${facts ? `NVE har registrert ${nb(facts.count)} vannmagasiner i Norge, med en samlet kapasitet på ${nb(facts.volumeMm3)} millioner kubikkmeter (Mm³).` : "NVE har registrert over tusen vannmagasiner i Norge."} Disse magasinene er grunnlaget for Norges vannkraftproduksjon, som dekker ca. 90 % av landets strømbehov.`,
  },
  {
    q: "Hva betyr fyllingsgrad?",
    a: "Fyllingsgrad viser hvor fullt et magasin er i prosent av total kapasitet. Nasjonal fyllingsgrad vises øverst på kartet og oppdateres ukentlig av NVE. Fyllingsgraden varierer naturlig gjennom året — lavest om våren før snøsmeltingen og høyest om høsten.",
  },
  {
    q: "Hva er HRV og LRV?",
    a: "HRV (Høyeste Regulerte Vannstand) og LRV (Laveste Regulerte Vannstand) er de lovlige grensene for hvor mye vannstanden i et magasin kan variere. Forskjellen mellom HRV og LRV kalles reguleringsområdet og bestemmer hvor mye energi magasinet kan lagre.",
  },
  {
    q: "Hvorfor er noen magasiner større enn andre på kartet?",
    a: "Magasinene vises som polygoner (flater) basert på deres faktiske geografiske utstrekning. Store magasiner som Blåsjø (Rogaland) og Mjøsa-regulanten er tydelig synlige, mens små magasiner krever innzooming.",
  },
  {
    q: "Hvordan påvirker magasinene strømprisene?",
    a: "Når fyllingsgraden er høy har Norge mye billig vannkraft tilgjengelig, som holder prisene nede. Lav fyllingsgrad — spesielt om vinteren — kan føre til høyere strømpriser fordi det er mindre vann tilgjengelig for kraftproduksjon.",
  },
  {
    q: "Hvor kommer dataene fra?",
    a: "Magasindata (polygoner, kapasitet, HRV/LRV) kommer fra NVE ArcGIS. Nasjonal fyllingsgrad hentes fra NVE BIapi og oppdateres ukentlig.",
  },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

export default async function MagasinPage() {
  const fill = await latestFill();
  return (
    <>
      <h1 className="sr-only">Fyllingsgrad i vannmagasinene og kart over Norges vannmagasiner</h1>
      <ReservoirMap />
      <section className="bg-background border-t">
        <div className="container mx-auto px-6 md:px-16 pt-5 pb-12 md:pb-16 max-w-3xl">
          <h2 className="text-2xl font-extrabold tracking-tight mb-3" style={{ color: "var(--kv-blue)" }}>
            Fyllingsgrad i vannmagasinene nå
          </h2>
          <FillSection fill={fill} />

          <h2 className="text-2xl font-extrabold tracking-tight mt-10 mb-6" style={{ color: "var(--kv-blue)" }}>
            Ofte stilte spørsmål om vannmagasiner
          </h2>
          {/* hiddenUntilFound keeps closed answers in the HTML (as on /map). */}
          <Accordion hiddenUntilFound>
            {faqs.map((f, i) => (
              <AccordionItem key={i} value={`faq-${i}`}>
                <AccordionTrigger>{f.q}</AccordionTrigger>
                <AccordionContent>
                  <p className="text-foreground/80 leading-relaxed">{f.a}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
          <p className="text-xs text-foreground/70 mt-8">
            Data fra <a href="https://www.nve.no" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">NVE</a>. Magasindata oppdateres med 1 times mellomlagring, fyllingsgrad ukentlig.
          </p>
        </div>
      </section>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
