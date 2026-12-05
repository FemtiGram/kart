import type { Metadata } from "next";
import { ChargingMapLoader } from "@/components/charging-map-loader";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { getChargingFacts, nb, floorNb, pctNb } from "@/lib/charging-facts";

// Search Console, Nov 2026: shown a lot for "ladekart", "ladekart norge",
// "ladestasjoner i norge" and "ladestasjon kart norge", but on page 2–3 with
// almost no clicks; the page never said "ladekart". Every number below is
// counted from stations.json at build time.
const f = getChargingFacts();

const TITLE = "Ladekart Norge: alle ladestasjoner for elbil";
const DESCRIPTION = `Ladekart for hele Norge: alle ${nb(f.stations)} ladestasjoner for elbil fra NOBIL på ett kart. Finn hurtiglading nær deg og se ladeeffekt, kontakttyper, operatør og parkering.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/lading" },
  openGraph: { title: `${TITLE} — Datakart`, description: DESCRIPTION, type: "website", url: "/lading", locale: "nb_NO", siteName: "Datakart" },
};

/** ["a", "b", "c"] → "a, b og c". */
const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} og ${items[items.length - 1]}`);

const [topCounty, ...nextCounties] = f.counties;
const [topOperator, ...nextOperators] = f.operators;
const teslaInTop = f.operators.some((o) => o.name === "Tesla");

const faqs = [
  {
    q: "Hvor mange ladestasjoner finnes i Norge?",
    a: `NOBIL har registrert ${nb(f.stations)} ladestasjoner for elbil i Norge, med til sammen ${nb(f.points)} ladepunkter. ${nb(f.publicStations)} av stasjonene er åpne for alle, resten er for besøkende, ansatte eller beboere.${topCounty ? ` ${topCounty.name} har flest med ${nb(topCounty.n)} stasjoner${nextCounties.length ? `, etterfulgt av ${list(nextCounties.map((c) => `${c.name} (${nb(c.n)})`))}` : ""}.` : ""} ${pctNb(f.open24hShare)} av stasjonene er åpne hele døgnet.`,
  },
  {
    q: "Hvor finner jeg ladestasjoner i nærheten?",
    a: "Trykk på posisjonsknappen ved søkefeltet i ladekartet, så viser kartet ladestasjonene rundt deg. Klikk på en stasjon for å se adresse, ladeeffekt og kontakttyper. Vil du ikke dele posisjonen, kan du søke opp en adresse, et sted eller en kommune i stedet.",
  },
  {
    q: "Hva er forskjellen på hurtiglading og normallading?",
    a: `Normallading (AC) bruker Type 2-kontakt og leverer typisk 7–22 kW — en full lading tar 4–8 timer. Hurtiglading (DC) bruker CCS eller CHAdeMO og leverer 50–350 kW, som gir 10–80 % på 20–40 minutter. I Norge har ${nb(f.fast50)} stasjoner hurtiglading (50 kW eller mer), og ${nb(f.fast150)} har ultrahurtiglading på 150 kW eller mer.`,
  },
  {
    q: "Hvilke kontakttyper er vanligst i Norge?",
    a: `Type 2 er den klart vanligste med ${nb(f.connectors.type2)} kontakter — dette er standarden for normallading i Europa. CCS/Combo (hurtiglading) har ${nb(f.connectors.ccs)} kontakter og er standarden for nye elbiler. CHAdeMO (${nb(f.connectors.chademo)} kontakter) brukes hovedsakelig av eldre Nissan Leaf og Mitsubishi. Tesla har i tillegg ${nb(f.connectors.tesla)} egne kontakter.`,
  },
  {
    q: "Hvem drifter ladestasjoner i Norge?",
    a: `${topOperator ? `${topOperator.name} er største operatør med ${nb(topOperator.n)} stasjoner${topOperator.slowShare >= 0.9 ? " (nesten bare normallading)" : ""}${nextOperators.length ? `, fulgt av ${list(nextOperators.map((o) => `${o.name} (${nb(o.n)})`))}` : ""}.` : ""}${!teslaInTop && f.tesla > 0 ? ` Tesla har ${nb(f.tesla)} egne Supercharger-stasjoner.` : ""} Til sammen står over ${floorNb(f.operatorCount)} ulike operatører oppført, de fleste med bare noen få stasjoner.`,
  },
  {
    q: "Koster det å parkere ved ladestasjoner?",
    a: `${pctNb(f.freeParkingShare)} av ladestasjonene i Norge har gratis parkering. Parkeringsavgift forekommer hovedsakelig i parkeringshus og kjøpesentre i byene. Selve ladingen har vanligvis en kostnad per kWh som varierer mellom operatørene.`,
  },
  {
    q: "Hvor kommer dataene fra?",
    a: "Alle ladestasjondata kommer fra NOBIL, Norges offisielle database for ladeinfrastruktur. NOBIL eies av Enova og oppdateres fortløpende av operatørene. Dataene inkluderer plassering, kontakttyper, ladefart, operatør og tilgjengelighet.",
  },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((x) => ({
    "@type": "Question",
    name: x.q,
    acceptedAnswer: { "@type": "Answer", text: x.a },
  })),
};

export default function LadingPage() {
  return (
    <>
      <h1 className="sr-only">Ladekart: ladestasjoner for elbil i Norge</h1>
      <ChargingMapLoader />
      <section className="bg-background border-t">
        <div className="container mx-auto px-6 md:px-16 pt-5 pb-12 md:pb-16 max-w-3xl">
          <h2 className="text-2xl font-extrabold tracking-tight mb-3" style={{ color: "var(--kv-blue)" }}>
            Ladekart for hele Norge
          </h2>
          <p className="text-foreground/80 leading-relaxed">
            Ladekartet viser alle {nb(f.stations)} ladestasjonene for elbil i Norge som er registrert i NOBIL, med til
            sammen {nb(f.points)} ladepunkter. {nb(f.fast50)} av stasjonene har hurtiglading på 50 kW eller mer.
          </p>
          <p className="text-foreground/80 leading-relaxed mt-3">
            Trykk på posisjonsknappen for å se ladestasjonene nær deg, eller søk opp en adresse, et sted eller en kommune.
            Klikk på en stasjon for å se kontakttyper, ladeeffekt i kW, operatør og om parkeringen er gratis. Med filteret
            viser du bare stasjonene med kontakten bilen din bruker.
          </p>

          <h2 className="text-2xl font-extrabold tracking-tight mt-10 mb-6" style={{ color: "var(--kv-blue)" }}>
            Ofte stilte spørsmål om ladestasjoner
          </h2>
          {/* hiddenUntilFound keeps closed answers in the HTML (as on /map). */}
          <Accordion hiddenUntilFound>
            {faqs.map((x, i) => (
              <AccordionItem key={i} value={`faq-${i}`}>
                <AccordionTrigger>{x.q}</AccordionTrigger>
                <AccordionContent>
                  <p className="text-foreground/80 leading-relaxed">{x.a}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
          <p className="text-xs text-foreground/70 mt-8">
            Data fra <a href="https://nobil.no" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">NOBIL</a> / Enova. Tallene oppdateres ved hver utrulling av nettsiden.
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
