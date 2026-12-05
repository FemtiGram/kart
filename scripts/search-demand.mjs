// Search demand for the monthly report: what people look for on Google
// around Datakart's themes, which open Norwegian datasets could answer it,
// and (once Claude has read both) one checked idea for the next iteration.
// Run by scripts/monthly-report.sh, in three steps with Claude in between:
//
//   node scripts/search-demand.mjs signals --month 2026-11 [--dir <report dir>]  → signals JSON
//   node scripts/search-demand.mjs datasets <claude-topics.txt> <signals.json>   → demand JSON
//   node scripts/search-demand.mjs idea <claude-idea.txt> <demand.json>          → idea JSON
//   node scripts/search-demand.mjs prompt <topics|idea>                          → the prompt for that Claude step
//
// The prompts live here, next to the code that parses their replies.
//
// Signals (monthly, so this shows slow shifts in demand, not news spikes):
//  - Search Console: searches that at least doubled vs the month before, and
//    searches where Google shows Datakart only on page 2 or further down —
//    demand Google already links to the site that no page answers well.
//  - Google autocomplete for SEEDS (unofficial endpoint, no volumes: it shows
//    what people type, not how many), and which suggestions are new since last
//    month's <month>.demand.json in --dir.
// Datasets: SSB statbank (PxWebApi v2 table search), Geonorge kartkatalog
// (open datasets) and data.norge.no (open data).
//
// The idea step keeps only dataset links that a catalogue actually returned,
// so the report never shows a link Claude made up. Output stays local (the
// repo is public).

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gsc, monthRange, prevMonth, lastMonth, pagePath, ConfigError } from "./lib/google-api.mjs";

const UA = "monthly-report-script/1.0";

// Phrases people put in front of a data question. Autocomplete finishes them
// with what is most often typed in Norway.
const SEEDS = [
  "kart over ", "kart over norge ", "kart som viser ", "interaktivt kart ", "kart med ",
  "statistikk over ", "hvor mange ", "hvilken kommune ",
  "kommune med ", "nærmeste ", "hvor er ", "hvor høyt ",
  "hvor mye koster ", "gjennomsnittlig ", "ssb ", "åpne data ",
  "boligpriser ", "strømpris ", "valgresultat ", "høyde over havet ",
];

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { "User-Agent": UA, ...init.headers }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

/** The first {...} in a model reply, parsed; null if there is none. */
function parseReply(path) {
  const s = readFileSync(path, "utf8");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

/** Model text, trimmed; cut at a word boundary with "…" if it runs long. */
function str(v, max = 400) {
  if (typeof v !== "string") return "";
  const s = v.trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max * 0.6 ? cut.lastIndexOf(" ") : cut.length).replace(/[\s,;:–-]+$/, "")}…`;
}

// ─── signals ─────────────────────────────────────────────────────────────

/**
 * Datakart's pages with title and meta description, read from the source so
 * the list never goes stale (Claude needs the descriptions: from titles alone
 * it claimed /magasin had no fill level).
 */
function sitePages() {
  const dir = join(process.cwd(), "src/app");
  const pages = readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => /(^|\/)page\.tsx$/.test(f) && f !== "page.tsx" && !f.includes("["))
    .sort()
    .map((f) => {
      const route = `/${f.replace(/\/?page\.tsx$/, "")}`;
      const src = readFileSync(join(dir, f), "utf8");
      const title = src.match(/\btitle:\s*"([^"]+)"/)?.[1] ?? src.match(/const TITLE\s*=\s*"([^"]+)"/)?.[1] ?? route;
      const description = src.match(/\bdescription:\s*"([^"]+)"/)?.[1] ?? src.match(/const DESCRIPTION\s*=\s*"([^"]+)"/)?.[1] ?? "";
      return { path: route, title, description };
    });
  pages.push({ path: "/kommune/<kommune>", title: "Stedsprofil, én side per kommune", description: "Folketall (siste år), inntekt, boligpriser, gebyrer og eiendomsskatt, demografi, skoler og nasjonale prøver, fastlege, valgresultat, natur og verneområder, energi, ladestasjoner, vær og lignende kommuner." });
  return pages;
}

async function autocomplete() {
  const out = {};
  let failed = 0;
  for (const seed of SEEDS) {
    try {
      const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=no&gl=no&ie=utf-8&oe=utf-8&q=${encodeURIComponent(seed)}`;
      const [, list] = await getJson(url);
      out[seed.trim()] = (list ?? []).filter((s) => typeof s === "string" && s.trim() !== seed.trim());
    } catch (err) {
      failed++;
      console.error(`autocomplete «${seed.trim()}»: ${err.message}`);
    }
    await sleep(400);
  }
  return failed === SEEDS.length ? null : out;
}

async function signals() {
  const month = opt("month") ?? lastMonth();
  const cur = monthRange(month), prev = monthRange(prevMonth(month));

  const [qCur, qPrev, qp] = await Promise.all([
    gsc({ dimensions: ["query"], rowLimit: 5000 }, cur),
    gsc({ dimensions: ["query"], rowLimit: 5000 }, prev),
    gsc({ dimensions: ["query", "page"], rowLimit: 5000 }, cur),
  ]);

  const prevImpr = new Map(qPrev.map((r) => [r.key, r.impressions]));
  const rising = qCur
    .map((r) => ({ query: r.key, impressions: r.impressions, prev: prevImpr.get(r.key) ?? 0, clicks: r.clicks, position: Math.round(r.position * 10) / 10 }))
    .filter((r) => r.impressions >= 20 && r.impressions >= 2 * r.prev)
    .sort((a, b) => b.impressions - b.prev - (a.impressions - a.prev))
    .slice(0, 25);

  // Per search: total impressions and the best-placed page (apex/www folded).
  const bySearch = new Map();
  for (const r of qp) {
    const [query, url] = r.keys;
    const page = pagePath(url).split("?")[0];
    const e = bySearch.get(query);
    if (!e) bySearch.set(query, { query, page, impressions: r.impressions, clicks: r.clicks, position: r.position });
    else {
      e.impressions += r.impressions;
      e.clicks += r.clicks;
      if (r.position < e.position) Object.assign(e, { position: r.position, page });
    }
  }
  const farDown = [...bySearch.values()]
    .filter((r) => r.position > 10 && r.impressions >= 10)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 25)
    .map((r) => ({ ...r, position: Math.round(r.position) }));

  const suggestions = await autocomplete();
  let newSuggestions = null;
  const dir = opt("dir");
  const prevFile = dir && join(dir, `${prevMonth(month)}.demand.json`);
  if (suggestions && prevFile && existsSync(prevFile)) {
    try {
      const before = new Set(Object.values(JSON.parse(readFileSync(prevFile, "utf8")).signals?.autocomplete ?? {}).flat());
      if (before.size) newSuggestions = [...new Set(Object.values(suggestions).flat())].filter((s) => !before.has(s));
    } catch { /* last month's file unreadable: treat as the first month */ }
  }

  process.stdout.write(JSON.stringify({ month, pages: sitePages(), rising, farDown, autocomplete: suggestions, newSuggestions }, null, 2));
}

// ─── datasets ────────────────────────────────────────────────────────────

// SSB and data.norge.no also match on variable values and descriptions, which
// brings in noise ("magasin" → internet-shopping tables). Keep results whose
// title contains the keyword stem ("kraftpris" matches "Kraftpriser").
const titleHas = (title, q) => title.toLowerCase().includes(q.toLowerCase().slice(0, Math.max(5, q.length - 2)));

async function ssb(q) {
  const j = await getJson(`https://data.ssb.no/api/pxwebapi/v2/tables?query=${encodeURIComponent(q)}&lang=no&pageSize=10`);
  return (j.tables ?? []).filter((t) => titleHas(t.label, q)).map((t) => ({
    source: "SSB", title: t.label, url: `https://www.ssb.no/statbank/table/${t.id}`, publisher: "Statistisk sentralbyrå",
    updated: t.updated?.slice(0, 10), period: `${t.firstPeriod}–${t.lastPeriod}`,
    perKommune: (t.variableNames ?? []).some((v) => /region/i.test(v)),
  }));
}

async function geonorge(q) {
  const j = await getJson(`https://kartkatalog.geonorge.no/api/search?text=${encodeURIComponent(q)}&limit=10`);
  return (j.Results ?? [])
    .filter((r) => r.Type === "dataset" && r.IsOpenData && r.ShowDetailsUrl)
    .map((r) => ({ source: "Geonorge", title: r.Title, url: r.ShowDetailsUrl, publisher: r.Organization, updated: r.Date?.slice(0, 10) }));
}

async function dataNorge(q) {
  const j = await getJson("https://search.api.fellesdatakatalog.digdir.no/search/datasets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: q, filters: { openData: { value: true } }, pagination: { size: 10, page: 0 } }),
  });
  return (j.hits ?? [])
    .map((h) => ({
      source: "data.norge.no", title: h.title?.nb ?? h.title?.no ?? h.title?.nn ?? h.title?.en, url: `https://data.norge.no/datasets/${h.id}`,
      publisher: h.organization?.prefLabel?.nb ?? h.organization?.name, updated: h.metadata?.modified?.slice(0, 10),
    }))
    .filter((d) => d.title && titleHas(d.title, q));
}

async function datasets() {
  const [topicsPath, signalsPath] = args.slice(1);
  const reply = parseReply(topicsPath);
  if (!Array.isArray(reply?.temaer) || reply.temaer.length === 0) throw new Error("no topics in Claude's reply");
  const sig = JSON.parse(readFileSync(signalsPath, "utf8"));

  const topics = [];
  for (const t of reply.temaer.slice(0, 6)) {
    const keywords = (Array.isArray(t.nokkelord) ? t.nokkelord : []).map((k) => str(k, 40)).filter(Boolean).slice(0, 2);
    if (!str(t.tema) || keywords.length === 0) continue;
    const found = { SSB: [], Geonorge: [], "data.norge.no": [] };
    const errors = [];
    for (const k of keywords) {
      const results = await Promise.allSettled([ssb(k), geonorge(k), dataNorge(k)]);
      for (const r of results) {
        if (r.status === "rejected") { errors.push(r.reason.message); continue; }
        for (const d of r.value) if (!found[d.source].some((x) => x.url === d.url)) found[d.source].push(d);
      }
    }
    // data.norge.no also harvests Geonorge: drop titles already listed there.
    const geoTitles = new Set(found.Geonorge.map((d) => d.title.toLowerCase()));
    found["data.norge.no"] = found["data.norge.no"].filter((d) => !geoTitles.has(d.title.toLowerCase()));
    topics.push({
      tema: str(t.tema, 80),
      mangler: str(t.mangler, 300),
      sok: (Array.isArray(t.sok) ? t.sok : []).map((s) => str(s, 100)).filter(Boolean).slice(0, 4),
      nokkelord: keywords,
      datasets: Object.values(found).flatMap((list) => list.slice(0, 3)),
      ...(errors.length ? { errors: [...new Set(errors)] } : {}),
    });
  }
  if (topics.length === 0) throw new Error("Claude's topics had no usable keywords");
  process.stdout.write(JSON.stringify({ month: sig.month, signals: sig, topics }, null, 2));
}

// ─── idea ────────────────────────────────────────────────────────────────

function idea() {
  const [ideaPath, demandPath] = args.slice(1);
  const reply = parseReply(ideaPath);
  const demand = JSON.parse(readFileSync(demandPath, "utf8"));
  const f = reply?.forslag;
  if (!str(f?.tittel) || !str(f?.hvorfor)) throw new Error("no idea in Claude's reply");

  // Links only from what the catalogues returned; titles and sources from the
  // catalogue too, never from the model.
  const known = new Map(demand.topics.flatMap((t) => t.datasets).map((d) => [d.url, d]));
  const data = (Array.isArray(f.data) ? f.data : [])
    .map((x) => known.get(typeof x === "string" ? x : x?.url))
    .filter(Boolean)
    .filter((d, i, all) => all.indexOf(d) === i)
    .slice(0, 4);

  const s = demand.signals;
  process.stdout.write(JSON.stringify({
    month: demand.month,
    forslag: { tittel: str(f.tittel, 120), hvorfor: str(f.hvorfor, 900), forsteSteg: str(f.forsteSteg, 500), data },
    andreIdeer: (Array.isArray(reply.andreIdeer) ? reply.andreIdeer : [])
      .map((x) => ({ tittel: str(x?.tittel, 120), hvorfor: str(x?.hvorfor, 500) }))
      .filter((x) => x.tittel)
      .slice(0, 3),
    // The evidence, for "Vis søkene" on the page.
    rising: s.rising.slice(0, 10),
    farDown: s.farDown.slice(0, 10),
    newSuggestions: s.newSuggestions?.slice(0, 15) ?? null,
    topics: demand.topics.map((t) => ({ tema: t.tema, mangler: t.mangler ?? "", sok: t.sok, datasets: t.datasets.length })),
  }, null, 2));
}

// ─── prompts ─────────────────────────────────────────────────────────────

const PROMPTS = {
  // stdin: signals JSON. Reply parsed by `datasets`.
  topics: `You help the owner of datakart.no (free interactive maps of open Norwegian public data, built by one developer) decide what to build next. The JSON on stdin holds this month's Google search signals from Norway:
- pages: what Datakart already has, with each page's description. Read the descriptions before saying a page lacks something.
- rising: searches where Google showed Datakart at least twice as often as the month before (impressions = times shown)
- farDown: searches where Google shows Datakart only on page 2 or lower (position > 10): demand the site does not answer well
- autocomplete: Google's suggestions for common data-question phrases (what people type, no volumes)
- newSuggestions: suggestions that are new since last month (null in the first month)

Pick the 5 topics with the clearest demand that open Norwegian data could answer with a map or a per-kommune view. A topic may be new to Datakart, or an existing page that the searches show falls short (then say what is missing). Skip navigation searches for foreign places ("kart over spania"), people, brands, sport and one-off trivia.

Reply with ONLY valid JSON, no code block:
{"temaer": [{"tema": "short name in Norwegian, at most 6 words", "mangler": "one sentence in Norwegian: what Datakart lacks for this today, or that it is new", "sok": ["2–4 searches copied exactly from the input that show the demand"], "nokkelord": ["1–2 specific single Norwegian words for searching data catalogues (SSB, Geonorge), e.g. flomsone, solinnstråling, ladepunkt; avoid broad words like kommune or kart"]}]}`,

  // stdin: demand JSON (signals + topics with datasets). Reply parsed by `idea`.
  idea: `Du hjelper eieren av datakart.no (gratis interaktive kart med åpne norske data, laget av én utvikler) å velge neste ting å bygge eller forbedre. JSON på stdin har:
- signals: Googles søk fra Norge denne måneden. rising = søk der Datakart ble vist minst dobbelt så ofte som måneden før. farDown = søk der Datakart bare vises på side 2 eller lenger ned. autocomplete = Googles autoforslag (hva folk skriver, uten antall). pages = sidene Datakart har i dag.
- topics: temaer med åpne datasett funnet i SSB, Geonorge og data.norge.no.

Foreslå ÉN konkret iterasjon: en ny side, et nytt kartlag eller en forbedring av en side som finnes, som svarer på søk folk faktisk gjør og som bruker minst ett av datasettene i topics.

Svar KUN med gyldig JSON, uten kodeblokk:
{"forslag": {"tittel": "kort og konkret", "hvorfor": "2 setninger: hvilke søk viser at folk vil ha dette (siter søkene og tallene), og hvorfor det passer Datakart", "data": ["URL-er kopiert nøyaktig fra topics, 1–3 stk"], "forsteSteg": "én konkret første oppgave, f.eks. hvilken tabell som skal hentes og hvilken side den hører hjemme på"},
 "andreIdeer": [{"tittel": "kort", "hvorfor": "1 setning med søkene som viser etterspørselen"}]}

Regler: nøyaktig 2 andre ideer. «hvorfor» i forslaget under 70 ord. Ingen URL-er i teksten (de hører hjemme i «data»). Les sidebeskrivelsene i signals.pages før du sier at en side mangler noe. Enkel, hverdagslig norsk bokmål uten fagord: «ganger vist i Google» (ikke impressions), «plass i Google» (ikke posisjon). Bruk bare søk, tall og datasett som står i input, og finn aldri på årsaker. Er signalet svakt (få visninger, eller bare autoforslag), si at det er en idé å teste, ikke en sikker vinner. Foretrekk ideer som bygger på det Datakart allerede har (kommunekartene, kommunesidene, kartene som finnes) fremfor helt nye prosjekter.`,
};

function prompt() {
  if (!PROMPTS[args[1]]) throw new Error(`unknown prompt «${args[1]}» (topics | idea)`);
  process.stdout.write(PROMPTS[args[1]]);
}

// ─── main ────────────────────────────────────────────────────────────────

const commands = { signals, datasets, idea, prompt };
if (!commands[args[0]]) {
  console.error("Usage: node scripts/search-demand.mjs <signals --month YYYY-MM [--dir DIR] | datasets <topics.txt> <signals.json> | idea <idea.txt> <demand.json> | prompt <topics|idea>>");
  process.exit(2);
}
try {
  await commands[args[0]]();
} catch (err) {
  console.error(err instanceof ConfigError ? err.message : `search-demand ${args[0]} failed: ${err.message}`);
  process.exit(1);
}
