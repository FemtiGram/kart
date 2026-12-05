import type { Metadata } from "next";
import Link from "next/link";
import { IncomeMapLoader } from "@/components/income-map-loader";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { getInntektFacts, type InntektFacts, type InntektRow } from "@/lib/inntekt-facts";
import { formatKr, formatPct } from "@/lib/inntekt";

// Search Console: /lonn ranks ~5–10 for "median inntekt norge" / "medianinntekt"
// and spikes the day Skatteetaten publishes the tax lists (2 Dec 2026). The map
// is client-rendered, so everything a search engine should read lives below it
// and is computed from public/data/inntekt.json — no hand-typed figures.

export function generateMetadata(): Metadata {
  const { data, kommuner } = getInntektFacts();
  const lonn = data.national.lonn;
  return {
    title: `Inntektskart ${data.lonn.year}: lønn og inntekt per kommune`,
    description: `${lonn != null ? `Median lønn i Norge var ${formatKr(lonn)} i ${data.lonn.year} (SSB, foreløpige tall). ` : ""}Se lønn per person, inntekt etter skatt per husholdning og månedslønn der folk bor og jobber, for alle ${kommuner} kommuner.`,
    alternates: { canonical: "/lonn" },
  };
}

/** 4.83 → "4,8" — for prose, where the sign is in the words. */
const pctWords = (v: number) => Math.abs(v).toLocaleString("nb-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const names = (rows: InntektRow[]) =>
  rows.length <= 1 ? rows.map((r) => r.name).join("") : `${rows.slice(0, -1).map((r) => r.name).join(", ")} og ${rows[rows.length - 1].name}`;

function buildFaqs(f: InntektFacts) {
  const { data } = f;
  const n = data.national;
  const ly = data.lonn.year;
  const hy = data.husholdning.year;
  const faqs: { q: string; a: string }[] = [];

  if (n.lonn != null) {
    faqs.push({
      q: "Hva er medianlønnen i Norge?",
      a: `Median lønnsinntekt i ${ly} var ${formatKr(n.lonn)} før skatt for innbyggere over 17 år som hadde lønn, ifølge foreløpige tall fra SSB.${f.lonnChange != null && data.lonn.prevYear ? ` Det er ${pctWords(f.lonnChange)} prosent ${f.lonnChange >= 0 ? "mer" : "mindre"} enn i ${data.lonn.prevYear}.` : ""}${n.lonnMenn != null && n.lonnKvinner != null ? ` For menn var medianen ${formatKr(n.lonnMenn)}, for kvinner ${formatKr(n.lonnKvinner)}.` : ""}`,
    });
  }
  faqs.push({
    q: "Hvorfor finner jeg ulike tall for medianlønn?",
    a: `Fordi det finnes flere mål. Lønn per person er det folk faktisk fikk utbetalt i løpet av året, også de som jobbet deltid eller bare deler av året. SSBs lønnsstatistikk oppgir i stedet månedslønn omregnet til heltid, som blir høyere fordi deltid regnes om til full stilling. Inntekt etter skatt per husholdning${n.husholdning != null ? ` (${formatKr(n.husholdning)} i ${hy})` : ""} slår sammen alle som bor sammen og trekker fra skatten.`,
  });
  if (f.top.length >= 3 && f.bottom.length >= 3) {
    const top3 = f.top.slice(0, 3);
    const bottom3 = f.bottom.slice(0, 3);
    faqs.push({
      q: "Hvilke kommuner har høyest inntekt?",
      a: `Målt i lønn per person ligger ${names(top3)} høyest i ${ly}, med median lønn på ${top3.map((r) => formatKr(r.lonn as number)).join(", ")}. Lavest er ${names(bottom3)}. Målt i inntekt etter skatt per husholdning (${hy}) ligger ${names(f.topHusholdning)} på topp.`,
    });
  }
  if (f.oslo?.lonnRank != null && f.oslo.husholdningRank != null) {
    faqs.push({
      q: "Hvorfor er rekkefølgen ulik for lønn og husholdningsinntekt?",
      a: `Husholdningsinntekt slår sammen inntekten til alle som bor sammen. Oslo er nummer ${f.oslo.lonnRank} av ${f.kommuner} kommuner på lønn per person, men nummer ${f.oslo.husholdningRank} på inntekt etter skatt per husholdning. I Oslo bor mange alene, og én inntekt per husholdning trekker medianen ned.`,
    });
  }
  faqs.push(
    {
      q: "Kan jeg se hva naboen tjener?",
      a: "Ikke på Datakart. Kartet viser bare SSBs tall for hele kommuner. Inntekt, formue og skatt for enkeltpersoner står i skattelistene til Skatteetaten. Der må du logge inn, og den du søker opp, kan se at du har søkt.",
    },
    {
      q: "Hva betyr median?",
      a: "Median er den midterste verdien når alle sorteres etter inntekt: halvparten tjener mer, halvparten mindre. Medianen brukes i stedet for gjennomsnittet fordi den ikke dras opp av noen få svært høye inntekter.",
    },
    {
      q: "Hva betyr fargene på kartet?",
      a: "Fargen viser hvor kommunen ligger i rekken av alle kommuner: rødt er de laveste, gult midt på treet og grønt de høyeste. Når kartet viser månedslønn, bruker «Bor her» og «Jobber her» samme skala, slik at du ser den faktiske forskjellen når du bytter mellom dem.",
    },
    {
      q: "Når kommer nye tall?",
      a: "Lønn per person kommer vanligvis tidlig i desember, som foreløpige tall fra skattemeldingene. Inntekt per husholdning kommer i januar og månedslønn etter bosted og arbeidssted i februar. Kartet bruker alltid det nyeste året SSB har publisert.",
    },
    {
      q: "Hvor kommer dataene fra?",
      a: `Fra SSB (Statistisk sentralbyrå): tabell ${data.lonn.table} (lønn per person, ${ly}), ${data.husholdning.table} (inntekt etter skatt per husholdning, ${hy}) og ${data.manedslonn.table} (månedslønn etter bosted og arbeidssted, ${data.manedslonn.year}). Kommunegrenser er fra Kartverket.`,
    },
  );
  return faqs;
}

function StatCard({ value, label, context }: { value: string; label: string; context?: string }) {
  return (
    <div className="rounded-2xl border bg-card px-5 py-4">
      <p className="text-2xl font-extrabold tabular-nums leading-none whitespace-nowrap" style={{ color: "var(--kv-blue)" }}>
        {value}
      </p>
      <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-foreground/70">{label}</p>
      {context && <p className="mt-1 text-xs text-muted-foreground">{context}</p>}
    </div>
  );
}

function RankList({ title, rows }: { title: string; rows: InntektRow[] }) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-foreground/80 mb-2">{title}</h4>
      <ol className="divide-y rounded-2xl border bg-card">
        {rows.map((r) => (
          <li key={r.knr} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="min-w-0 truncate">
              <span className="inline-block w-8 tabular-nums text-muted-foreground">{r.lonnRank}.</span>
              <Link href={`/kommune/${r.slug}`} className="font-medium hover:underline">
                {r.name}
              </Link>
            </span>
            <span className="tabular-nums font-semibold whitespace-nowrap">{r.lonn != null ? formatKr(r.lonn) : "–"}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const h2Class = "text-2xl font-extrabold tracking-tight";
const h3Class = "mt-10 text-lg font-bold tracking-tight";

export default function LonnPage() {
  const f = getInntektFacts();
  const { data } = f;
  const n = data.national;
  const ly = data.lonn.year;
  const hy = data.husholdning.year;
  const my = data.manedslonn.year;
  const faqs = buildFaqs(f);
  const gap = (r: InntektRow) => (r.manedBor ?? 0) - (r.manedJobb ?? 0);
  const firstBor = f.borOverJobb[0];
  const firstJobb = f.jobbOverBor[0];

  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((q) => ({
      "@type": "Question",
      name: q.q,
      acceptedAnswer: { "@type": "Answer", text: q.a },
    })),
  };
  const datasetLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: `Lønn og inntekt per kommune ${ly}`,
    description: `Median lønnsinntekt per person (${ly}), median inntekt etter skatt per husholdning (${hy}) og median månedslønn etter bosted og arbeidssted (${my}) for ${f.kommuner} norske kommuner.`,
    url: "https://www.datakart.no/lonn",
    creator: { "@type": "Organization", name: "Statistisk sentralbyrå (SSB)", url: "https://www.ssb.no" },
    isBasedOn: [data.lonn.table, data.husholdning.table, data.manedslonn.table].map((t) => `https://www.ssb.no/statbank/table/${t}`),
    temporalCoverage: `${Math.min(ly, hy, my)}/${Math.max(ly, hy, my)}`,
    spatialCoverage: { "@type": "Place", name: "Norge" },
  };

  return (
    <>
      <h1 className="sr-only">Inntektskart {ly}: lønn og inntekt per kommune</h1>
      <IncomeMapLoader />

      <section className="bg-background border-t">
        <div className="container mx-auto px-6 md:px-16 pt-8 pb-4 max-w-3xl">
          <h2 className={h2Class} style={{ color: "var(--kv-blue)" }}>
            Hva tjener folk i Norge?
          </h2>
          {n.lonn != null && (
            <p className="mt-4 text-base leading-relaxed text-foreground/80">
              Halvparten av alle over 17 år som hadde lønn i {ly}, tjente mer enn{" "}
              <strong className="font-semibold text-foreground">{formatKr(n.lonn)}</strong> før skatt, ifølge foreløpige tall fra SSB.
              {f.lonnChange != null && data.lonn.prevYear && (
                <> Det er {pctWords(f.lonnChange)} prosent {f.lonnChange >= 0 ? "mer" : "mindre"} enn i {data.lonn.prevYear}.</>
              )}
              {n.lonnMenn != null && n.lonnKvinner != null && (
                <> For menn var medianen {formatKr(n.lonnMenn)}, for kvinner {formatKr(n.lonnKvinner)}.</>
              )}
              {n.husholdning != null && (
                <> En vanlig husholdning hadde {formatKr(n.husholdning)} etter skatt i {hy}.</>
              )}
            </p>
          )}

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {n.lonn != null && (
              <StatCard
                value={formatKr(n.lonn)}
                label={`Median lønn ${ly}`}
                context={f.lonnChange != null && data.lonn.prevYear ? `${formatPct(f.lonnChange)} fra ${data.lonn.prevYear}` : undefined}
              />
            )}
            {n.husholdning != null && (
              <StatCard
                value={formatKr(n.husholdning)}
                label={`Husholdning etter skatt ${hy}`}
                context={f.husholdningChange != null && data.husholdning.prevYear ? `${formatPct(f.husholdningChange)} fra ${data.husholdning.prevYear}` : undefined}
              />
            )}
            {f.kjonnGap != null && n.lonnKvinner != null && n.lonnMenn != null && (
              <StatCard
                value={formatPct(-f.kjonnGap, 0)}
                label="Kvinners lønn mot menns"
                context={`${formatKr(n.lonnKvinner)} mot ${formatKr(n.lonnMenn)}`}
              />
            )}
          </div>

          <h3 className={h3Class} style={{ color: "var(--kv-blue)" }}>
            Høyest og lavest lønn i {ly}
          </h3>
          <p className="mt-2 text-sm text-foreground/70">
            Median lønnsinntekt per person før skatt, innbyggere over 17 år med lønn.
          </p>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <RankList title="Høyest" rows={f.top} />
            <RankList title="Lavest" rows={f.bottom} />
          </div>

          <h3 className={h3Class} style={{ color: "var(--kv-blue)" }}>
            Lønn og inntekt i de største kommunene
          </h3>
          <div className="mt-4 overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b">
                  <th scope="col" className="pl-3 pr-1 sm:px-4 py-2.5 font-semibold">Kommune</th>
                  <th scope="col" className="px-2 sm:px-3 py-2.5 font-semibold text-right">Lønn {ly}</th>
                  <th scope="col" className="px-2 sm:px-3 py-2.5 font-semibold text-right">Husholdning {hy}</th>
                  <th scope="col" className="hidden sm:table-cell px-4 py-2.5 font-semibold text-right">Månedslønn {my}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {f.largest.map((r) => (
                  <tr key={r.knr}>
                    <th scope="row" className="pl-3 pr-1 sm:px-4 py-2.5 text-left font-medium">
                      <Link href={`/kommune/${r.slug}`} className="hover:underline">{r.name}</Link>
                    </th>
                    <td className="px-2 sm:px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{r.lonn != null ? formatKr(r.lonn) : "–"}</td>
                    <td className="px-2 sm:px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{r.husholdning != null ? formatKr(r.husholdning) : "–"}</td>
                    <td className="hidden sm:table-cell px-4 py-2.5 text-right tabular-nums whitespace-nowrap">{r.manedBor != null ? formatKr(r.manedBor) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Lønn: median lønnsinntekt per person før skatt. Husholdning: median inntekt etter skatt per husholdning.
            <span className="hidden sm:inline"> Månedslønn: median for dem som bor i kommunen, omregnet til heltid.</span>
          </p>

          {firstBor && firstJobb && (
            <>
              <h3 className={h3Class} style={{ color: "var(--kv-blue)" }}>
                Der folk bor, og der de jobber
              </h3>
              <p className="mt-2 text-base leading-relaxed text-foreground/80">
                Månedslønnen til dem som bor i en kommune, er ikke det samme som lønnen i jobbene som ligger der.
                Størst forskjell den ene veien er det i kommuner som {names(f.borOverJobb)}: der tjener innbyggerne mer enn jobbene i kommunen betaler
                ({firstBor.name}: {formatKr(firstBor.manedBor as number)} mot {formatKr(firstBor.manedJobb as number)} i måneden, {formatKr(gap(firstBor))} mer).
                Motsatt er det i {names(f.jobbOverBor)}, der jobbene betaler mer enn det innbyggerne tjener
                ({firstJobb.name}: {formatKr(firstJobb.manedJobb as number)} mot {formatKr(firstJobb.manedBor as number)}).
                Velg «Månedslønn» i kartet og bytt mellom «Bor her» og «Jobber her» for å se hele landet.
              </p>
            </>
          )}
        </div>
      </section>

      <section className="bg-background">
        <div className="container mx-auto px-6 md:px-16 pt-8 pb-12 md:pb-16 max-w-3xl">
          <h2 className={`${h2Class} mb-6`} style={{ color: "var(--kv-blue)" }}>
            Ofte stilte spørsmål om lønn og inntekt
          </h2>
          <Accordion>
            {faqs.map((q, i) => (
              <AccordionItem key={i} value={`faq-${i}`}>
                <AccordionTrigger>{q.q}</AccordionTrigger>
                <AccordionContent>
                  <p className="text-foreground/80 leading-relaxed">{q.a}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
          <p className="text-xs text-foreground/70 mt-8">
            Data fra <a href="https://www.ssb.no" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">SSB</a> (Statistisk sentralbyrå), tabell{" "}
            {[data.lonn.table, data.husholdning.table, data.manedslonn.table].map((t, i, all) => (
              <span key={t}>
                <a href={`https://www.ssb.no/statbank/table/${t}`} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">{t}</a>
                {i < all.length - 2 ? ", " : i === all.length - 2 ? " og " : ""}
              </span>
            ))}
            . Kommunegrenser fra <a href="https://www.kartverket.no" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">Kartverket</a>.
          </p>
        </div>
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(datasetLd) }} />
    </>
  );
}
