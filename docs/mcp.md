# MCP server

`/api/mcp` is a public, read-only [MCP](https://modelcontextprotocol.io) server (`mcp-handler` 2, Streamable HTTP, stateless, no auth) so AI assistants can call Datakart directly instead of only finding its pages. Users add `https://www.datakart.no/api/mcp` as a connector in claude.ai or ChatGPT, or run this in Claude Code:

```bash
claude mcp add --transport http datakart https://www.datakart.no/api/mcp
```

User-facing docs are on [/ki](https://www.datakart.no/ki) (`src/app/ki/page.tsx`), which is also the documentation URL in the Anthropic Connectors Directory listing; /personvern has the MCP privacy section. **Add every new tool to /ki, and update /personvern if a tool receives or forwards anything new.** The /map FAQ names the URL and links to /ki. Code: [src/app/api/mcp/route.ts](../src/app/api/mcp/route.ts).

| Tool | Answers | Data at request time |
|------|---------|----------------------|
| [`hoyde_over_havet`](#hoyde_over_havet) | Height above sea level for an address or coordinate | Kartverket høyde-API + Geonorge adresser (live, cached 30 days / 1 hour) |
| [`kommune_profil`](#kommune_profil) | Key facts about one of the 357 kommuner | None: reads `public/data/kommune-profiles.json`, built in `prebuild` |

## Rules for every tool

- **Tool and field descriptions are in English** (models read them); **answers are in Norwegian** like the rest of the site.
- **Descriptions and the server `instructions` describe; they don't instruct.** Write "It answers questions like …", not "Use it for …", and no "call it again" / "ask the user": the directory's policy checkbox says descriptions contain no instructions about model behavior. Actionable error *results* ("oppgi kommunenummeret") are fine and required.
- **Every example value in a description must be real.** Models copy examples as they are: an example address that Geonorge can't find made the model's first call fail (Dec 2026).
- Each tool has an `outputSchema` and returns `structuredContent` plus a Norwegian text the model can quote, ending in a link back to the page on datakart.no.
- `title` both on the tool and in `annotations.title` (the directory portal reads the annotation), plus `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`. `openWorldHint` is true only when the tool calls an outside service.
- **Errors are tool results with `isError: true` and a Norwegian message, never protocol errors or thrown exceptions**, so the model can read them and try again. The SDK skips `outputSchema` validation for error results, so they carry text only.

---

## hoyde_over_havet

Shares its lookup with `/map/punkt` through [src/lib/hoyde.ts](../src/lib/hoyde.ts). Map-side details are in [maps/hoyde.md](maps/hoyde.md).

- **Input:** `lat` + `lon` (WGS84 decimal degrees), or `adresse`. Coordinates win when both are given.
- **Address lookup:** `finnAdresse()` takes the first hit from Geonorge's `adresser/v1/sok`. A town after a comma narrows the search ("Strandkaien 2, Stavanger").
- **Output:** a Norwegian sentence, plus `structuredContent` with `moh`, `lat`, `lon`, `adresse`, `kilde` and `kart` (a `/map?lat=&lon=&z=14` link, which `/map/punkt` renders with the height in the HTML).
- **Errors:** missing input, a point outside Norway's bounding box, an address Geonorge can't find, or Kartverket/Geonorge not answering within 4 seconds. A point at sea isn't an error: `moh` is `null`.

## kommune_profil

The Stedsprofil page (`/kommune/<slug>`) as one tool call. Search Console shows 100 000+ impressions per 90 days for "<kommune> innbyggere", so this is the question assistants get most. Lookup and formatting live in [src/lib/kommune-fakta.ts](../src/lib/kommune-fakta.ts).

**Input:** `kommune`, a name or a kommunenummer. `finnKommune()` tries, in order:

1. **3–4 digits:** kommunenummer in the 2024 division (`"301"` = `"0301"`).
2. **Exact name**, accents optional through `normalizeKommuneNavn()` (shared with the /kommune and landing-page searches and the slug). Every part of a Sami or Kven name counts: `kautokeino`, `Guovdageaidnu` and `Guovdageaidnu - Kautokeino` all find 5612, `Omasvuotna` finds Storfjord. The word "kommune" is ignored.
3. **Name plus fylke:** `Herøy i Nordland`, `Herøy (Møre og Romsdal)`, `Våler, Østfold`.
4. **Part of a name**, at least 3 letters, the same substring rule as the /kommune search (`kautok`).

It never guesses. Herøy (1515, 1818), Våler (3114, 3419) or a partial name with several matches (`Aurdal`) return `isError: true` with each candidate's name, fylke and kommunenummer, and tell the model to ask the user if the conversation doesn't settle it, then call again with the number. Places that aren't kommuner (Geilo, Sandvika) get "Fant ingen kommune …" with a hint to use the kommune they lie in.

**Output** (`structuredContent`; nullable where SSB has no figure):

| Field | Content |
|-------|---------|
| `kommunenummer`, `navn`, `fylke`, `arealKm2` | Identity. `navn` keeps both names of bilingual kommuner |
| `innbyggere`, `innbyggereAar`, `innbyggereRangering`, `antallKommuner` | SSB 07459 per 1 January, rank by population (1 = largest) of 357 |
| `medianinntekt` | Median household income after tax (SSB 06944, the table formerly queried as InntektStruk13) |
| `enebolig` | `krPerM2`, `aar`, `salg`: the latest year SSB 06035 has for this kommune (not always the national latest year). Null in ~70 kommuner with too few sales |
| `gebyrer` | Vann + avløp + avfall + feiing per year (SSB 12842) |
| `eiendomsskatt` | `har`, `krPerAar120m2`, `promille`, `aar` (SSB 14674). `har: false` = no property tax on homes |
| `fastlege` | `ledigKapasitetProsent` (SSB's index − 100, as on /helse), `utenFastlegeProsent`, `aar` (SSB 12005) |
| `stortingsvalg`, `kommunestyrevalg` | `aar`, `parti`, `prosent`, `andreProsent` (see below) |
| `sammendrag` | The three snapshot sentences from `scripts/generate-snapshot.mjs` (rules, no LLM) |
| `lenke` | `https://www.datakart.no/kommune/<slug>` |

**"Andre" is not a party.** Valgdirektoratet reports small parties and local lists together as "Andre". In Alta and Kautokeino (Stortingsvalg 2025) and 28 kommuner (Kommunestyrevalg 2023) that group is larger than any party. The tool names the largest real party and puts the group's total in `andreProsent` ("mindre partier og lister fikk til sammen 22,2 %"). The rule lives in `storstParti()` in [src/lib/storst-parti.ts](../src/lib/storst-parti.ts), which the Stedsprofil Politikk cards and their JSON-LD use too.

**No outlines, markers or school lists:** the answer stays around 1 KB of text.

**Data and cold start.** `kommune-profiles.ts` reads the JSON with `readFileSync(join(process.cwd(), "public", "data", …))`. `public/` is served from the CDN, but Next's file tracing (`@vercel/nft`) follows that call and copies the file into the `/api/mcp` function (`.next/server/app/api/mcp/route.js.nft.json` lists it), so no `outputFileTracingIncludes` is needed. Keep the path a literal `join(process.cwd(), …)`: a computed path would break the trace, and the tool would fail only in production. The ~4.7 MB file is read and parsed once per function instance (~20 ms locally) and cached in module scope; `nb()` comes from `src/lib/nb.ts`, not `home-facts.ts`, so the 360 KB election file isn't traced into the function too.

---

## Testing

`src/app/api/mcp/route.test.ts` calls the handler with JSON-RPC (tools/list, `kommune_profil` for Oslo, 0301, kautokeino, Herøy and an unknown name). `src/lib/kommune-fakta.test.ts` covers the lookup against the real data, and checks that `kommuneSlug()` still matches the slug the build script wrote for all 357 kommuner.

Against a deployment:

```bash
curl -sS -X POST https://www.datakart.no/api/mcp \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

```bash
curl -sS -X POST https://www.datakart.no/api/mcp \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"hoyde_over_havet","arguments":{"adresse":"Strandkaien 2, Stavanger"}}}'
```

```bash
curl -sS -X POST https://www.datakart.no/api/mcp \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"kommune_profil","arguments":{"kommune":"kautokeino"}}}'
```
