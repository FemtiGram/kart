import type { Metadata } from "next";
import Link from "next/link";
import { MCP_URL } from "@/lib/mcp";

// User-facing docs for the public MCP server (src/app/api/mcp/route.ts).
// Also the documentation URL in Anthropic's Connectors Directory listing, so
// keep the tool list, the privacy paragraph and the English summary in step
// with the server and with /personvern.

export const metadata: Metadata = {
  title: "Datakart i Claude og ChatGPT (MCP-server)",
  description:
    "Bruk Datakart i Claude, ChatGPT og andre KI-assistenter. Den åpne MCP-serveren slår opp høyde over havet for adresser og punkter i Norge og henter fakta om alle 357 kommuner. Gratis og uten innlogging.",
  alternates: { canonical: "/ki" },
};

const SUPPORT_URL = "https://github.com/FemtiGram/kart/issues";

const tools = [
  {
    name: "hoyde_over_havet",
    title: "Høyde over havet",
    answers:
      "Hvor mange meter over havet et punkt i Norge ligger, fra Kartverkets terrengmodell. Gi en norsk adresse eller koordinater. Svaret har med en lenke som åpner punktet i høydekartet, med terreng og vær.",
    sources: "Kartverket (høydedata), Geonorge (adressesøk)",
    page: { label: "Høydekart", href: "/map" },
  },
  {
    name: "kommune_profil",
    title: "Fakta om en kommune",
    answers:
      "Folketall og plass etter størrelse, areal, medianinntekt, boligpris for enebolig, kommunale gebyrer, eiendomsskatt, fastlegedekning og største parti ved siste stortings- og kommunestyrevalg, for alle 357 kommuner. Gi navnet eller kommunenummeret. Samiske og kvenske navn fungerer også.",
    sources: "SSB, Valgdirektoratet og de andre kildene bak Stedsprofil",
    page: { label: "Stedsprofil", href: "/kommune" },
  },
];

const examples = [
  "Hvor høyt over havet ligger Strandkaien 2 i Stavanger?",
  "Hvor mange meter over havet er 61.6363, 8.3125?",
  "Hvor mange bor i Tromsø, og hva koster en enebolig der per kvadratmeter?",
  "Sammenlign kommunale gebyrer og eiendomsskatt i Bærum og Asker.",
  "Hvilket parti var størst i Kautokeino ved stortingsvalget 2025?",
];

const faqs = [
  {
    q: "Koster det noe å bruke Datakart i en KI-assistent?",
    a: "Nei. MCP-serveren er gratis og krever ingen konto eller innlogging. Du trenger bare en assistent som støtter MCP-servere eller egendefinerte connectorer.",
  },
  {
    q: "Kan assistenten endre noe via Datakart?",
    a: "Nei. Begge verktøyene leser bare offentlige data. De skriver ingenting, verken hos Datakart eller hos deg.",
  },
  {
    q: "Hva sender assistenten til Datakart?",
    a: "Bare det verktøyet trenger: koordinater, en adresse eller et kommunenavn. Datakart får ikke samtalen din eller vet hvem du er. Se personvernerklæringen for detaljer.",
  },
  {
    q: "Hvorfor er svarene på norsk?",
    a: "Datakart er en norsk tjeneste med norske data. Assistenten kan oversette svaret hvis du skriver på et annet språk.",
  },
  {
    q: "Hvor melder jeg fra om feil?",
    a: `Opprett en sak på GitHub: ${SUPPORT_URL}.`,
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

const linkClass = "underline hover:text-foreground";

function Code({ children }: { children: string }) {
  return (
    <pre className="mt-3 rounded-xl border bg-muted px-4 py-3 text-xs sm:text-sm font-mono whitespace-pre-wrap break-all">
      <code>{children}</code>
    </pre>
  );
}

export default function KiPage() {
  return (
    <div className="min-h-[calc(100svh-57px)] bg-background">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="container mx-auto px-6 md:px-16 py-12 md:py-16 max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">KI-assistenter</p>
        <h1 className="mt-2 text-headline" style={{ color: "var(--kv-blue)" }}>
          Datakart i Claude og ChatGPT
        </h1>
        <p className="mt-4 text-foreground/80 leading-relaxed">
          Datakart har en åpen MCP-server. Når du legger den til i Claude, ChatGPT eller en annen
          KI-assistent, kan assistenten slå opp høyde over havet og fakta om kommuner direkte i
          Datakarts data, i stedet for å gjette eller lete på nettet. Svarene har lenker tilbake til
          kartet, så du kan se stedet selv. Serveren er gratis, krever ingen innlogging og kan bare
          lese.
        </p>
        <p className="mt-6 text-sm font-semibold">Adressen til serveren</p>
        <Code>{MCP_URL}</Code>

        <section className="mt-12">
          <h2 className="text-title" style={{ color: "var(--kv-blue)" }}>
            Slik kobler du den til
          </h2>

          <h3 className="mt-6 text-subtitle">Claude</h3>
          <p className="mt-2 text-foreground/80 leading-relaxed">
            På claude.ai eller i Claude-appen: åpne <strong>Settings → Connectors</strong>, velg{" "}
            <strong>Add custom connector</strong>, gi den navnet Datakart og lim inn adressen over.
            Slå den på i samtalen der du vil bruke den.
          </p>

          <h3 className="mt-6 text-subtitle">Claude Code</h3>
          <p className="mt-2 text-foreground/80 leading-relaxed">Kjør denne kommandoen i terminalen:</p>
          <Code>{`claude mcp add --transport http datakart ${MCP_URL}`}</Code>

          <h3 className="mt-6 text-subtitle">ChatGPT og andre assistenter</h3>
          <p className="mt-2 text-foreground/80 leading-relaxed">
            Legg til adressen som en egendefinert connector eller MCP-server i assistentens
            innstillinger. Serveren bruker Streamable HTTP og trenger ingen nøkkel eller OAuth.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="text-title" style={{ color: "var(--kv-blue)" }}>
            Verktøy
          </h2>
          <div className="mt-6 flex flex-col gap-4">
            {tools.map((tool) => (
              <div key={tool.name} className="rounded-2xl border bg-card p-5 shadow-sm">
                <h3 className="font-bold text-base">{tool.title}</h3>
                <p className="mt-1 font-mono text-xs text-muted-foreground">{tool.name}</p>
                <p className="mt-3 text-sm text-foreground/80 leading-relaxed">{tool.answers}</p>
                <div className="mt-3 pt-3 border-t flex flex-col gap-1 text-sm">
                  <p>
                    <span className="text-muted-foreground">Kilder: </span>
                    {tool.sources}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Samme data som: </span>
                    <Link href={tool.page.href} className={linkClass}>
                      {tool.page.label}
                    </Link>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-12">
          <h2 className="text-title" style={{ color: "var(--kv-blue)" }}>
            Eksempler på spørsmål
          </h2>
          <ul className="mt-3 space-y-1 text-foreground/80 list-disc pl-6">
            {examples.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </section>

        <section className="mt-12">
          <h2 className="text-title" style={{ color: "var(--kv-blue)" }}>
            Begrensninger
          </h2>
          <ul className="mt-3 space-y-1 text-foreground/80 list-disc pl-6">
            <li>Bare Norge. Punkter i sjøen eller utenfor høydemodellen får ingen høyde.</li>
            <li>Høyden gjelder bakken i punktet, ikke en etasje eller et tak.</li>
            <li>Adresser må finnes i Kartverkets adresseregister. Skriv gjerne stedet etter et komma.</li>
            <li>Kommunefakta er fra siste årgang hos SSB og Valgdirektoratet, ikke sanntid.</li>
            <li>Navn som flere kommuner deler, som Herøy og Våler, gir en liste å velge fra.</li>
          </ul>
        </section>

        <section className="mt-12">
          <h2 className="text-title" style={{ color: "var(--kv-blue)" }}>
            Personvern
          </h2>
          <p className="mt-2 text-foreground/80 leading-relaxed">
            Assistenten sender bare det verktøyet trenger: koordinater, en adresse eller et
            kommunenavn. Datakart får ikke samtalen din og vet ikke hvem du er. Koordinater og
            adresser sendes videre til Kartverket og Geonorge for å finne høyden. Ingenting av dette
            lagres hos Datakart. Les hele{" "}
            <Link href="/personvern" className={linkClass}>
              personvernerklæringen
            </Link>
            .
          </p>
        </section>

        <section className="mt-12">
          <h2 className="text-title" style={{ color: "var(--kv-blue)" }}>
            Spørsmål og svar
          </h2>
          <dl className="mt-4 flex flex-col gap-5">
            {faqs.map((f) => (
              <div key={f.q}>
                <dt className="font-semibold">{f.q}</dt>
                <dd className="mt-1 text-foreground/80 leading-relaxed break-words">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-12 pt-8 border-t" lang="en">
          <h2 className="text-title" style={{ color: "var(--kv-blue)" }}>
            In English
          </h2>
          <p className="mt-2 text-foreground/80 leading-relaxed">
            Datakart is a free site with maps of Norwegian open public data. Its public, read-only MCP
            server at <span className="font-mono text-sm">{MCP_URL}</span> needs no account or API
            key. It has two tools: <span className="font-mono text-sm">hoyde_over_havet</span> gives
            the height above sea level of a Norwegian address or coordinate from Kartverket&apos;s
            terrain model, and <span className="font-mono text-sm">kommune_profil</span> gives
            population, income, housing prices, municipal fees, property tax, GP coverage and election
            results for any of Norway&apos;s 357 municipalities. Answers are in Norwegian and link back
            to the map. The server receives only the tool arguments (coordinates, an address or a
            municipality name), forwards coordinates and addresses to Kartverket and Geonorge, and
            stores nothing. Report problems on{" "}
            <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
              GitHub
            </a>
            .
          </p>
        </section>

        <p className="mt-12 pt-6 border-t text-sm text-muted-foreground">
          Feil eller forslag?{" "}
          <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
            Meld fra på GitHub
          </a>
          . Koden til serveren er{" "}
          <a
            href="https://github.com/FemtiGram/kart/blob/master/src/app/api/mcp/route.ts"
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            åpen
          </a>
          .
        </p>
      </div>
    </div>
  );
}
