import { describe, expect, it } from "vitest";
import { POST } from "./route";

// Drives the real MCP handler with JSON-RPC, the way Claude / ChatGPT call it.
// Only kommune_profil here: it reads static data, so no fetch mocking needed.

async function rpc(method: string, params: unknown) {
  const res = await POST(
    new Request("https://www.datakart.no/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  expect(res.status).toBe(200);
  const body = await res.text();
  // Streamable HTTP may answer as an SSE stream: take the JSON from the data line.
  const json = body.trimStart().startsWith("{") ? body : body.split("\n").find((l) => l.startsWith("data: "))!.slice(6);
  return JSON.parse(json);
}

const call = (kommune: string) => rpc("tools/call", { name: "kommune_profil", arguments: { kommune } });

describe("/api/mcp kommune_profil", () => {
  it("is listed next to hoyde_over_havet, read-only, with an output schema", async () => {
    const { result } = await rpc("tools/list", {});
    const navn = result.tools.map((t: { name: string }) => t.name);
    expect(navn).toEqual(expect.arrayContaining(["hoyde_over_havet", "kommune_profil"]));
    const tool = result.tools.find((t: { name: string }) => t.name === "kommune_profil");
    expect(tool.annotations.readOnlyHint).toBe(true);
    expect(tool.inputSchema.required).toEqual(["kommune"]);
    expect(tool.outputSchema.properties.lenke).toBeDefined();
  });

  it.each([
    ["Oslo", "0301", "https://www.datakart.no/kommune/0301-oslo"],
    ["0301", "0301", "https://www.datakart.no/kommune/0301-oslo"],
    ["kautokeino", "5612", "https://www.datakart.no/kommune/5612-guovdageaidnu"],
  ])("answers %j", async (kommune, knr, lenke) => {
    const { result } = await call(kommune);
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ kommunenummer: knr, lenke });
    expect(result.content[0].text).toContain(lenke);
  });

  it("lists both Herøy with fylke and kommunenummer instead of guessing", async () => {
    const { result } = await call("Herøy");
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    const tekst: string = result.content[0].text;
    expect(tekst).toContain("Herøy i Møre og Romsdal (kommunenummer 1515)");
    expect(tekst).toContain("Herøy i Nordland (kommunenummer 1818)");
  });

  it("returns a Norwegian error for an unknown name", async () => {
    const { result } = await call("Atlantis");
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Fant ingen kommune");
  });
});
