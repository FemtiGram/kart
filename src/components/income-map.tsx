"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { MapContainer, GeoJSON, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type L from "leaflet";
import type { GeoJsonObject, Feature } from "geojson";
import type { Layer } from "leaflet";
import Link from "next/link";
import {
  Info,
  Map as MapIcon,
  ChevronUp,
  ExternalLink,
  ArrowLeftRight,
  ArrowRight,
  SlidersHorizontal,
  Check,
  Briefcase,
  Home,
  CalendarDays,
} from "lucide-react";
import { kommuneSlug } from "@/lib/kommune-slug";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { MapSearchBar, type MapSearchBarHandle } from "@/components/map-search";
import { FlyTo, DataDisclaimer, MapError, interpolateColor, MAP_HEIGHT, TILE_URL_GRAATONE, KV_ATTRIBUTION, useMapCore, useCompare } from "@/lib/map-utils";
import { FYLKER } from "@/lib/fylker";
import { CompactCard } from "@/components/compact-card";
import { InfoModal } from "@/components/info-modal";
import { MapLoading } from "@/components/map-loading";
import { useHashSelection } from "@/lib/use-hash-selection";
import { formatKr, formatPct, yoyPct, type InntektData, type InntektField } from "@/lib/inntekt";

import type { Suggestion } from "@/lib/map-utils";
import { KV_BLUE } from "@/lib/brand-colors";

interface SelectedKommune {
  kommunenummer: string;
  kommunenavn: string;
  address?: string;
}

// ─── Metrics ────────────────────────────────────────────────

type MetricKey = "lonn" | "husholdning" | "maned";
type Basis = "bor" | "jobb";

const METRIC_ORDER: MetricKey[] = ["lonn", "husholdning", "maned"];

const METRICS: Record<MetricKey, { label: string; short: string; unit: string; hint: string; icon: typeof Briefcase }> = {
  lonn: {
    label: "Lønn per person",
    short: "Lønn per person",
    unit: "kr",
    hint: "Median lønnsinntekt før skatt i året",
    icon: Briefcase,
  },
  husholdning: {
    label: "Inntekt etter skatt per husholdning",
    short: "Husholdning etter skatt",
    unit: "kr",
    hint: "Median inntekt etter skatt for hele husholdningen",
    icon: Home,
  },
  maned: {
    label: "Månedslønn",
    short: "Månedslønn",
    unit: "kr/mnd",
    hint: "Median månedslønn, omregnet til heltid — der folk bor eller jobber",
    icon: CalendarDays,
  },
};

const BASIS_LABEL: Record<Basis, string> = { bor: "Bor her", jobb: "Jobber her" };

function fieldFor(metric: MetricKey, basis: Basis): InntektField {
  if (metric === "maned") return basis === "bor" ? "manedBor" : "manedJobb";
  return metric;
}

function valuesFor(data: InntektData | null, field: InntektField): Record<string, number> {
  const out: Record<string, number> = {};
  if (!data) return out;
  for (const [knr, k] of Object.entries(data.kommuner)) {
    const v = k[field];
    if (v != null && v > 0) out[knr] = v;
  }
  return out;
}

interface Scale {
  /** Every value on the scale, ascending. */
  sorted: number[];
  min: number;
  max: number;
  median: number;
}

// Colours follow percentile rank, not a linear min–max (same idea as
// /bolig): a handful of outliers (Bærum, Gamvik) would otherwise squeeze
// most kommuner into one shade of orange. Both månedslønn views share one
// scale built from bor + jobber pooled, so flipping between them shows the
// real difference instead of two maps that are each stretched on their own.
function scaleFor(data: InntektData | null, metric: MetricKey, basis: Basis): Scale {
  const fields: InntektField[] = metric === "maned" ? ["manedBor", "manedJobb"] : [fieldFor(metric, basis)];
  const sorted = fields.flatMap((f) => Object.values(valuesFor(data, f))).sort((a, b) => a - b);
  if (sorted.length === 0) return { sorted, min: 0, max: 1, median: 0 };
  return { sorted, min: sorted[0], max: sorted[sorted.length - 1], median: sorted[Math.floor(sorted.length / 2)] };
}

/** Percentile rank of `v` on the scale, 0 (lowest) to 1 (highest); ties share the midpoint. */
function tOf(v: number, scale: Scale): number {
  const s = scale.sorted;
  const n = s.length;
  if (n <= 1) return 1;
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (s[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  let last = lo;
  while (last + 1 < n && s[last + 1] === v) last++;
  return Math.max(0, Math.min(1, (lo + last) / 2 / (n - 1)));
}

function yearFor(data: InntektData | null, metric: MetricKey): number | null {
  if (!data) return null;
  if (metric === "lonn") return data.lonn.year;
  if (metric === "husholdning") return data.husholdning.year;
  return data.manedslonn.year;
}

function tableFor(data: InntektData | null, metric: MetricKey): string {
  if (!data) return "";
  if (metric === "lonn") return data.lonn.table;
  if (metric === "husholdning") return data.husholdning.table;
  return data.manedslonn.table;
}

function colorFor(v: number | undefined, scale: Scale): string {
  if (v == null || v === 0) return "var(--kv-muted-fill)";
  return interpolateColor(tOf(v, scale));
}

/** 595500 → "595 500" — the unit goes in its own span next to it. */
const nb = (n: number) => new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 0 }).format(Math.round(n));

function computeStats(values: Record<string, number>, kommunenummer: string) {
  const sorted = Object.entries(values).sort(([, a], [, b]) => b - a);
  const rank = sorted.findIndex(([k]) => k === kommunenummer) + 1;
  const total = sorted.length;
  const medianValue = sorted[Math.floor(total / 2)]?.[1] ?? 0;
  const value = values[kommunenummer] ?? 0;
  const vsMedian = medianValue > 0 ? ((value - medianValue) / medianValue) * 100 : 0;
  return { rank, total, medianValue, vsMedian };
}

function getFylke(kommunenummer: string): string | null {
  const prefix = kommunenummer.slice(0, 2);
  return FYLKER.find((f) => f.fylkesnummer === prefix)?.fylkesnavn ?? null;
}

const SSB_TABLE_URL = (table: string) => `https://www.ssb.no/statbank/table/${table}`;

// ─── Component ──────────────────────────────────────────────

export function IncomeMap() {
  const [geoData, setGeoData] = useState<GeoJsonObject | null>(null);
  const [data, setData] = useState<InntektData | null>(null);
  const { loading, setLoading, error, setError } = useMapCore();
  const [counting, setCounting] = useState(false);
  const [loadedCount, setLoadedCount] = useState(0);

  const [metric, setMetric] = useState<MetricKey>("lonn");
  const [basis, setBasis] = useState<Basis>("bor");
  const [selected, setSelected] = useState<SelectedKommune | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lon: number; zoom?: number } | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [showBase, setShowBase] = useState(false);
  const [showInfoSheet, setShowInfoSheet] = useState(false);
  const [showFilter, setShowFilter] = useState(false);

  const field = fieldFor(metric, basis);
  const values = useMemo(() => valuesFor(data, field), [data, field]);
  const scale = useMemo(() => scaleFor(data, metric, basis), [data, metric, basis]);

  // Leaflet handlers are created once per polygon, so they read refs.
  const valuesRef = useRef<Record<string, number>>({});
  const scaleRef = useRef<Scale>({ sorted: [], min: 0, max: 1, median: 0 });
  const geoFeaturesRef = useRef<Array<{ properties: { kommunenummer: string; navn: string } }>>([]);
  const layerRefs = useRef<Map<string, L.Path>>(new Map());
  const selectedKommuneRef = useRef<string | null>(null);
  const searchBarRef = useRef<MapSearchBarHandle>(null);

  // Comparison state machine
  const getSelectedId = useCallback((s: SelectedKommune) => s.kommunenummer, []);
  const hasValue = useCallback((knr: string) => valuesRef.current[knr] > 0, []);
  const {
    compareMode, compareQuery, setCompareQuery, compareHighlight, setCompareHighlight,
    compareTarget, showCompare, compareResults,
    activateCompare, selectTarget, cancelCompare, resetCompare, closeCompareSheet,
    handleCompareClick,
  } = useCompare<SelectedKommune>(selected, getSelectedId, useCallback(() => geoFeaturesRef.current ?? [], []), hasValue);

  // No setState before the first await: the mount effect below may call it.
  const fetchData = useCallback(async () => {
    try {
      const [geo, inntekt] = await Promise.all([
        fetch("/api/kommuner").then((r) => r.json()),
        fetch("/data/inntekt.json").then((r) => {
          if (!r.ok) throw new Error(`inntekt.json: ${r.status}`);
          return r.json() as Promise<InntektData>;
        }),
      ]);
      geoFeaturesRef.current = (geo.features ?? []).map((f: { properties: { kommunenummer: string; kommunenavn: string } }) => ({
        properties: { kommunenummer: f.properties.kommunenummer, navn: f.properties.kommunenavn },
      }));
      setGeoData(geo);
      setData(inntekt);
      setLoadedCount(Object.values(inntekt.kommuner).filter((k) => k.lonn != null).length);
      setCounting(true);
      setLoading(false);
      setTimeout(() => setCounting(false), 800);
    } catch {
      setError(true);
      setLoading(false);
    }
  }, [setError, setLoading]);

  // fetchData only sets state after its fetches resolve; the rule can't see past the await.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void fetchData(); }, [fetchData]);

  const retry = useCallback(() => {
    setError(false);
    setLoading(true);
    void fetchData();
  }, [fetchData, setError, setLoading]);

  // One place decides how a polygon looks, including the selection outline.
  // Stable (reads refs only) so react-leaflet never re-applies it on a
  // parent render and wipes the selection highlight.
  const styleFor = useCallback((nr: string | undefined) => {
    const v = nr ? valuesRef.current[nr] : undefined;
    const isSelected = nr != null && nr === selectedKommuneRef.current;
    return {
      fillColor: colorFor(v, scaleRef.current),
      weight: isSelected ? 2.5 : 0.5,
      color: isSelected ? KV_BLUE : "white",
      fillOpacity: isSelected ? 1 : v ? 0.85 : 0.3,
    };
  }, []);
  const geoStyle = useCallback((feature?: Feature) => styleFor(feature?.properties?.kommunenummer), [styleFor]);

  // Recolour every polygon when the data or the metric changes.
  useEffect(() => {
    valuesRef.current = values;
    scaleRef.current = scale;
    for (const [nr, layer] of layerRefs.current) layer.setStyle(styleFor(nr));
    if (selectedKommuneRef.current) layerRefs.current.get(selectedKommuneRef.current)?.bringToFront();
  }, [values, scale, styleFor, geoData]);

  const highlightKommune = useCallback((kommunenummer: string) => {
    const prev = selectedKommuneRef.current;
    selectedKommuneRef.current = kommunenummer;
    if (prev && prev !== kommunenummer) layerRefs.current.get(prev)?.setStyle(styleFor(prev));
    const layer = layerRefs.current.get(kommunenummer);
    if (layer) {
      layer.setStyle(styleFor(kommunenummer));
      layer.bringToFront();
    }
  }, [styleFor]);

  const centerOf = useCallback((nr: string) => {
    const layer = layerRefs.current.get(nr) as L.Polygon | undefined;
    const center = layer?.getBounds().getCenter();
    return center ? { lat: center.lat, lon: center.lng } : null;
  }, []);

  // Deep linking: sync selected kommune ↔ URL hash (#kommune-<nr>)
  const restoreKommune = useCallback((nr: string) => {
    const match = geoFeaturesRef.current.find((f) => f.properties.kommunenummer === nr);
    if (!match) return;
    highlightKommune(nr);
    setSelected({ kommunenummer: nr, kommunenavn: match.properties.navn });
    const center = centerOf(nr);
    if (center) setFlyTarget(center);
    setShowInfoSheet(true);
  }, [highlightKommune, centerOf]);
  useHashSelection({
    prefix: "kommune",
    selectedId: selected?.kommunenummer ?? null,
    onRestore: restoreKommune,
    readyToRestore: !loading && geoData != null,
  });

  const clearSelection = useCallback(() => {
    const prev = selectedKommuneRef.current;
    selectedKommuneRef.current = null;
    if (prev) layerRefs.current.get(prev)?.setStyle(styleFor(prev));
    setSelected(null);
    resetCompare();
    searchBarRef.current?.setQuery("");
  }, [resetCompare, styleFor]);

  const handleSearchSelect = useCallback((s: Suggestion) => {
    if (s.type === "fylke") {
      searchBarRef.current?.setQuery(s.fylkesnavn);
      setFlyTarget({ lat: s.lat, lon: s.lon, zoom: s.zoom });
      return;
    }
    if (s.type === "kommune") {
      searchBarRef.current?.setQuery(s.kommunenavn);
      highlightKommune(s.kommunenummer);
      setSelected({ kommunenummer: s.kommunenummer, kommunenavn: s.kommunenavn });
      const center = centerOf(s.kommunenummer);
      if (center) setFlyTarget(center);
    } else if (s.type === "adresse") {
      const addr = s.addr;
      const nr = addr.kommunenummer ?? "";
      searchBarRef.current?.setQuery(addr.kommunenavn);
      if (nr) highlightKommune(nr);
      setSelected({ kommunenummer: nr, kommunenavn: addr.kommunenavn });
      setFlyTarget(addr.representasjonspunkt);
    }
  }, [highlightKommune, centerOf]);

  const onEachFeature = (feature: Feature, layer: Layer) => {
    const nr = feature.properties?.kommunenummer;
    const navn = feature.properties?.kommunenavn ?? "";
    if (nr) layerRefs.current.set(nr, layer as L.Path);

    layer.on({
      mouseover(e) {
        const l = e.target as L.Path;
        if (nr !== selectedKommuneRef.current) {
          l.setStyle({ weight: 1.5, color: KV_BLUE, fillOpacity: 1 });
          l.bringToFront();
        }
      },
      mouseout(e) {
        if (nr !== selectedKommuneRef.current) (e.target as L.Path).setStyle(styleFor(nr));
      },
      click() {
        if (handleCompareClick(nr, () => ({ kommunenummer: nr, kommunenavn: navn }))) return;
        highlightKommune(nr);
        setSelected({ kommunenummer: nr, kommunenavn: navn });
      },
    });
  };

  const m = METRICS[metric];
  const year = yearFor(data, metric);
  const metricTitle = metric === "maned" ? `${m.short} · ${BASIS_LABEL[basis].toLowerCase()}` : m.short;
  const yearText = year ? `${year}${metric === "lonn" && data?.lonn.preliminary ? " (foreløpig)" : ""}` : "";
  const selectedValue = selected ? values[selected.kommunenummer] : undefined;
  const selectedEntry = selected ? data?.kommuner[selected.kommunenummer] : undefined;

  return (
    <div className="flex flex-col" style={{ height: MAP_HEIGHT }}>
      {/* Search bar + metric sheet + data freshness strip */}
      <div className="relative z-[1000] px-4 py-4 md:px-8 shrink-0 bg-background border-b">
        <div className="max-w-xl mx-auto relative flex flex-col gap-2">
          <MapSearchBar
            ref={searchBarRef}
            kommuneList={() => geoFeaturesRef.current.map((f) => ({ kommunenummer: f.properties.kommunenummer, kommunenavn: f.properties.navn }))}
            onSelect={handleSearchSelect}
            placeholder="Søk etter kommune, fylke eller adresse..."
          >
            <Sheet
              open={showFilter}
              onOpenChange={(open) => {
                setShowFilter(open);
                if (open) setShowInfoSheet(false);
              }}
            >
              <SheetTrigger
                render={
                  <Button
                    variant="secondary"
                    size="icon"
                    className="relative shadow-lg shrink-0 h-11 w-11 rounded-xl"
                    aria-label="Velg hva kartet viser"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                  </Button>
                }
              />
              <SheetContent side="bottom" className="rounded-t-2xl max-h-[70svh] overflow-y-auto">
                <div className="mx-auto w-full max-w-md px-2">
                  <SheetHeader>
                    <SheetTitle className="text-left">Velg hva kartet viser</SheetTitle>
                  </SheetHeader>
                  <div className="flex flex-col gap-4 py-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-foreground/70 mb-2">
                        Fargelegg kommunene etter
                      </p>
                      <div className="rounded-xl border overflow-hidden">
                        {METRIC_ORDER.map((key) => {
                          const cfg = METRICS[key];
                          const Icon = cfg.icon;
                          const active = metric === key;
                          const y = yearFor(data, key);
                          return (
                            <button
                              key={key}
                              onClick={() => setMetric(key)}
                              aria-pressed={active}
                              className={`flex items-center gap-3 w-full px-4 py-3 text-sm transition-colors border-b last:border-0 text-left ${active ? "bg-background" : "bg-muted/40 text-muted-foreground"}`}
                            >
                              <div className={`h-5 w-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${active ? "border-primary bg-primary" : "border-muted-foreground/30 bg-background"}`}>
                                {active && <Check className="h-3 w-3 text-primary-foreground" />}
                              </div>
                              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                              <span className="flex-1 min-w-0">
                                <span className="block font-medium">
                                  {cfg.label}{y ? ` (${y})` : ""}
                                </span>
                                <span className="block text-xs text-muted-foreground">{cfg.hint}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <Button className="w-full" onClick={() => setShowFilter(false)}>
                      Ferdig
                    </Button>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </MapSearchBar>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-foreground/70">
              {loading
                ? "Henter inntektsdata..."
                : `${loadedCount} kommuner · ${metricTitle} · ${yearText} · SSB ${tableFor(data, metric)}`}
            </p>
            <button
              onClick={() => setShowInfo(true)}
              className="inline-flex items-center gap-1 text-xs px-3 py-1 rounded-full border bg-muted text-foreground/70 hover:text-foreground transition-colors shrink-0"
            >
              <Info className="h-3 w-3" />
              Om data
            </button>
          </div>
        </div>
      </div>

      {/* Map */}
      <div className="relative grow">
        <MapLoading
          visible={loading || counting}
          loading={loading}
          counting={counting}
          count={loadedCount}
          countLabel="kommuner lastet"
          loadingMessage="Henter inntektsdata..."
        />
        {error && <MapError message="Kunne ikke laste data." onRetry={retry} />}

        {!loading && !error && geoData && (
          <MapContainer
            center={[65, 14]}
            zoom={5}
            style={{ height: "100%", width: "100%" }}
            zoomControl={true}
          >
            {showBase && (
              <TileLayer
                url={TILE_URL_GRAATONE}
                attribution={KV_ATTRIBUTION}
              />
            )}
            {flyTarget && <FlyTo lat={flyTarget.lat} lon={flyTarget.lon} zoom={flyTarget.zoom} />}
            <GeoJSON
              data={geoData}
              style={geoStyle}
              onEachFeature={onEachFeature}
            />
          </MapContainer>
        )}

        {/* Compact info card */}
        <CompactCard visible={!!selected && !showInfoSheet && !showCompare} onClose={clearSelection}>
          {selected && (<>
            <CompactCard.Header
              title={selected.kommunenavn}
              metric={selectedValue != null ? nb(selectedValue) : "–"}
              metricUnit={selectedValue != null ? m.unit : undefined}
            />
            <CompactCard.Context>
              <CompactCard.ContextLeft>
                <CompactCard.ContextText>{getFylke(selected.kommunenummer)}</CompactCard.ContextText>
              </CompactCard.ContextLeft>
              <CompactCard.ContextRight>
                {selectedValue != null && (() => {
                  const { vsMedian } = computeStats(values, selected.kommunenummer);
                  return (
                    <span className="text-xs font-semibold shrink-0" style={{ color: vsMedian >= 0 ? "var(--kv-positive-dark)" : "var(--kv-negative-dark)" }}>
                      {formatPct(vsMedian)} vs. medianen
                    </span>
                  );
                })()}
              </CompactCard.ContextRight>
            </CompactCard.Context>
            {compareMode ? (
              <CompactCard.Custom>
                <p className="text-[10px] text-muted-foreground mb-1.5">Velg en kommune å sammenligne med, eller klikk på kartet.</p>
                <div className="relative">
                  <input
                    autoFocus={typeof window !== "undefined" && window.innerWidth >= 640}
                    value={compareQuery}
                    onChange={(e) => { setCompareQuery(e.target.value); setCompareHighlight(-1); }}
                    onKeyDown={(e) => {
                      if (compareResults.length === 0) return;
                      if (e.key === "ArrowDown") { e.preventDefault(); setCompareHighlight((i) => Math.min(i + 1, compareResults.length - 1)); }
                      else if (e.key === "ArrowUp") { e.preventDefault(); setCompareHighlight((i) => Math.max(i - 1, 0)); }
                      else if (e.key === "Enter" && compareHighlight >= 0) {
                        e.preventDefault();
                        const k = compareResults[compareHighlight];
                        selectTarget({ kommunenummer: k.properties.kommunenummer, kommunenavn: k.properties.navn });
                      }
                      else if (e.key === "Escape") { cancelCompare(); }
                    }}
                    placeholder="Sammenlign med..."
                    aria-label="Sammenlign med kommune"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    enterKeyHint="search"
                    className="w-full bg-muted border rounded-xl px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring placeholder:text-muted-foreground text-[16px] sm:text-sm"
                  />
                  {compareResults.length > 0 && (
                    <ul className="absolute top-full mt-1 left-0 right-0 bg-background rounded-xl shadow-xl border overflow-hidden z-50">
                      {compareResults.map((k, i) => (
                        <li key={k.properties.kommunenummer}>
                          <button
                            onMouseDown={() => {
                              selectTarget({ kommunenummer: k.properties.kommunenummer, kommunenavn: k.properties.navn });
                            }}
                            className={`w-full text-left px-3 py-2.5 text-sm transition-colors border-b last:border-0 ${compareHighlight === i ? "bg-muted" : "hover:bg-muted"}`}
                          >
                            <p className="font-medium">{k.properties.navn}</p>
                            <p className="text-[10px] text-muted-foreground">{getFylke(k.properties.kommunenummer)}</p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <button
                  onClick={cancelCompare}
                  className="mt-2 text-xs text-foreground/70 hover:text-foreground transition-colors"
                >
                  Avbryt
                </button>
              </CompactCard.Custom>
            ) : (
              <CompactCard.Actions>
                <CompactCard.Action primary onClick={() => setShowInfoSheet(true)} icon={<ChevronUp className="h-3.5 w-3.5" />}>Vis mer</CompactCard.Action>
                {selectedValue != null && (
                  <CompactCard.Action onClick={activateCompare} icon={<ArrowLeftRight className="h-3.5 w-3.5" />}>Sammenlign</CompactCard.Action>
                )}
              </CompactCard.Actions>
            )}
          </>)}
        </CompactCard>

        {/* Info detail sheet */}
        <Sheet open={showInfoSheet && !!selected} onOpenChange={(open) => { setShowInfoSheet(open); if (!open && !selected) clearSelection(); }}>
          <SheetContent side="bottom" className="rounded-t-2xl max-h-[85svh] overflow-y-auto">
            {selected && data && (
              <div className="mx-auto w-full max-w-md px-4 pb-6">
                <SheetHeader>
                  <SheetTitle className="text-left sr-only">{selected.kommunenavn}</SheetTitle>
                </SheetHeader>

                {/* Layer 1 — Identity */}
                <p className="font-bold text-lg leading-snug">{selected.kommunenavn}</p>
                {selected.address && (
                  <p className="text-sm text-muted-foreground">{selected.address}</p>
                )}

                {/* Layer 2 — The metric on the map */}
                <div className="mt-4 pt-4 border-t">
                  {selectedValue != null ? (
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-extrabold" style={{ color: "var(--kv-blue)" }}>{nb(selectedValue)}</span>
                      <span className="text-sm font-medium text-muted-foreground">{m.unit}</span>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Ingen data</p>
                  )}
                  <p className="text-xs text-foreground/70 mt-1">{metricTitle} · {yearText}</p>
                </div>

                {/* Layer 3 — Rank on the current metric */}
                {selectedValue != null && (() => {
                  const { rank, total, vsMedian } = computeStats(values, selected.kommunenummer);
                  const pct = tOf(selectedValue, scale) * 100;
                  return (
                    <div className="mt-4 pt-4 border-t">
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: interpolateColor(pct / 100) }} />
                      </div>
                      <div className="flex justify-between mt-0.5">
                        <span className="text-[10px] text-muted-foreground">Lavest {formatKr(scale.min)}</span>
                        <span className="text-[10px] text-muted-foreground">Høyest {formatKr(scale.max)}</span>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="text-xs text-foreground/70">#{rank} av {total} kommuner</span>
                        <span className="text-xs font-semibold" style={{ color: vsMedian >= 0 ? "var(--kv-positive-dark)" : "var(--kv-negative-dark)" }}>
                          {formatPct(vsMedian)} vs. medianen
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* Layer 4 — Every income figure for the kommune */}
                {selectedEntry && (
                  <div className="mt-4 pt-4 border-t">
                    <p className="text-xs font-semibold text-foreground/70 mb-3">Alle inntektstall for {selected.kommunenavn}</p>
                    <dl className="divide-y rounded-xl border">
                      {selectedEntry.lonn != null && (() => {
                        const change = yoyPct(selectedEntry.lonn, selectedEntry.lonnPrev, selectedEntry.lonnPersoner);
                        return (
                          <div className="px-3 py-2.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <dt className="text-sm">Lønn per person {data.lonn.year}</dt>
                              <dd className="text-sm font-bold tabular-nums whitespace-nowrap">{formatKr(selectedEntry.lonn)}</dd>
                            </div>
                            <div className="mt-0.5 flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                              <span>
                                {selectedEntry.lonnKvinner != null && selectedEntry.lonnMenn != null
                                  ? `Kvinner ${formatKr(selectedEntry.lonnKvinner)} · menn ${formatKr(selectedEntry.lonnMenn)}`
                                  : "Foreløpige tall"}
                              </span>
                              {change != null && data.lonn.prevYear && (
                                <span className="shrink-0 font-semibold" style={{ color: change >= 0 ? "var(--kv-positive-dark)" : "var(--kv-negative-dark)" }}>
                                  {formatPct(change)} fra {data.lonn.prevYear}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                      {selectedEntry.husholdning != null && (
                        <div className="px-3 py-2.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <dt className="text-sm">Husholdning etter skatt {data.husholdning.year}</dt>
                            <dd className="text-sm font-bold tabular-nums whitespace-nowrap">{formatKr(selectedEntry.husholdning)}</dd>
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">Alle i husholdningen samlet, etter skatt</p>
                        </div>
                      )}
                      {(selectedEntry.manedBor != null || selectedEntry.manedJobb != null) && (
                        <div className="px-3 py-2.5">
                          <dt className="text-sm">Månedslønn {data.manedslonn.year} (heltid)</dt>
                          <dd className="mt-1 grid grid-cols-2 gap-2">
                            <div>
                              <p className="text-sm font-bold tabular-nums">{selectedEntry.manedBor != null ? formatKr(selectedEntry.manedBor) : "–"}</p>
                              <p className="text-xs text-muted-foreground">Folk som bor her</p>
                            </div>
                            <div>
                              <p className="text-sm font-bold tabular-nums">{selectedEntry.manedJobb != null ? formatKr(selectedEntry.manedJobb) : "–"}</p>
                              <p className="text-xs text-muted-foreground">Jobber i kommunen</p>
                            </div>
                          </dd>
                          {selectedEntry.manedBor != null && selectedEntry.manedJobb != null && (() => {
                            const diff = selectedEntry.manedBor - selectedEntry.manedJobb;
                            const pct = (Math.abs(diff) / selectedEntry.manedJobb) * 100;
                            return (
                              <p className="mt-2 text-xs leading-relaxed text-foreground/80">
                                {pct < 2
                                  ? `Folk som bor i ${selected.kommunenavn} tjener omtrent det samme som jobbene i kommunen betaler.`
                                  : diff > 0
                                    ? `Folk som bor i ${selected.kommunenavn} tjener ${formatKr(diff)} mer i måneden enn jobbene i kommunen betaler.`
                                    : `Jobbene i ${selected.kommunenavn} betaler ${formatKr(-diff)} mer i måneden enn det folk som bor her tjener.`}
                              </p>
                            );
                          })()}
                        </div>
                      )}
                    </dl>
                  </div>
                )}

                {/* Full profile link */}
                <div className="mt-4 pt-4 border-t">
                  <Link
                    href={`/kommune/${kommuneSlug(selected.kommunenummer, selected.kommunenavn)}`}
                    className="flex items-center justify-between rounded-xl border bg-muted/40 hover:bg-muted px-4 py-3 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold" style={{ color: "var(--kv-blue)" }}>
                        Se full stedsprofil
                      </p>
                      <p className="text-xs text-foreground/70 mt-0.5">
                        Boligpriser, energi, natur og mer
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-foreground/70 shrink-0" />
                  </Link>
                </div>

                {/* Layer 5 — Source */}
                <div className="mt-4 pt-4 border-t">
                  <p className="text-xs text-foreground/70 text-center">
                    Kilde: SSB tabell{" "}
                    <a href={SSB_TABLE_URL(data.lonn.table)} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">{data.lonn.table}</a>,{" "}
                    <a href={SSB_TABLE_URL(data.husholdning.table)} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">{data.husholdning.table}</a> og{" "}
                    <a href={SSB_TABLE_URL(data.manedslonn.table)} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">{data.manedslonn.table}</a>
                  </p>
                  <DataDisclaimer />
                </div>
              </div>
            )}
          </SheetContent>
        </Sheet>

        {/* Comparison sheet */}
        <Sheet open={showCompare && !!selected && !!compareTarget} onOpenChange={(open) => { if (!open) closeCompareSheet(); }}>
          <SheetContent side="bottom" className="rounded-t-2xl max-h-[85svh] overflow-y-auto">
            {selected && compareTarget && (() => {
              const a = selected;
              const b = compareTarget;
              const statsA = computeStats(values, a.kommunenummer);
              const statsB = computeStats(values, b.kommunenummer);
              const valueA = values[a.kommunenummer];
              const valueB = values[b.kommunenummer];
              const diff = valueA && valueB ? valueA - valueB : null;
              const pctA = valueA ? tOf(valueA, scale) * 100 : 0;
              const pctB = valueB ? tOf(valueB, scale) * 100 : 0;
              const verb = metric === "husholdning" ? "har" : "tjener";
              const per = metric === "maned" ? " i måneden" : " i året";

              return (
                <div className="mx-auto w-full max-w-lg px-4 pb-6">
                  <SheetHeader>
                    <SheetTitle className="text-left sr-only">Sammenligning</SheetTitle>
                  </SheetHeader>

                  <div className="flex items-center gap-1.5 mb-3">
                    <ArrowLeftRight className="h-4 w-4" style={{ color: "var(--kv-blue)" }} />
                    <p className="text-xs font-semibold text-foreground/70">Sammenligning · {metricTitle} {yearText}</p>
                  </div>

                  {/* Header: two kommune names */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="font-bold text-base leading-snug">{a.kommunenavn}</p>
                      <p className="text-xs text-foreground/70">{getFylke(a.kommunenummer)}</p>
                    </div>
                    <div>
                      <p className="font-bold text-base leading-snug">{b.kommunenavn}</p>
                      <p className="text-xs text-foreground/70">{getFylke(b.kommunenummer)}</p>
                    </div>
                  </div>

                  {/* Hero: value side by side */}
                  <div className="mt-4 pt-4 border-t">
                    <div className="grid grid-cols-2 gap-4">
                      {[valueA, valueB].map((v, i) => (
                        <div key={i}>
                          <span className="text-2xl font-extrabold tabular-nums" style={{ color: "var(--kv-blue)" }}>
                            {v ? nb(v) : "–"}
                          </span>
                          <p className="text-[10px] text-muted-foreground">{m.unit} · {m.short.toLowerCase()}</p>
                        </div>
                      ))}
                    </div>
                    {diff != null && (
                      <div className="mt-2">
                        <span
                          className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold"
                          style={diff === 0
                            ? { background: "var(--muted)", color: "var(--muted-foreground)" }
                            : diff > 0
                              ? { background: "var(--kv-positive-light)", color: "var(--kv-positive-dark)" }
                              : { background: "var(--kv-warning-light)", color: "var(--kv-warning-dark)" }}
                        >
                          {a.kommunenavn} {verb} {diff > 0 ? `${formatKr(diff)} mer${per}` : diff < 0 ? `${formatKr(Math.abs(diff))} mindre${per}` : "like mye"}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Percentile bars */}
                  <div className="mt-4 pt-4 border-t">
                    <p className="text-xs font-semibold text-foreground/70 mb-3">Plassering blant alle kommuner</p>
                    <div className="space-y-3">
                      {[
                        { name: a.kommunenavn, stats: statsA, pct: pctA },
                        { name: b.kommunenavn, stats: statsB, pct: pctB },
                      ].map((item) => (
                        <div key={item.name}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-medium">{item.name}</span>
                            <span className="text-xs text-foreground/70">#{item.stats.rank} av {item.stats.total}</span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ width: `${item.pct}%`, background: interpolateColor(item.pct / 100) }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* vs median comparison */}
                  <div className="mt-4 pt-4 border-t">
                    <p className="text-xs font-semibold text-foreground/70 mb-2">Sammenlignet med mediankommunen</p>
                    <div className="grid grid-cols-2 gap-4">
                      {[
                        { name: a.kommunenavn, stats: statsA },
                        { name: b.kommunenavn, stats: statsB },
                      ].map((item) => (
                        <div key={item.name}>
                          <p className="text-xs font-medium mb-0.5">{item.name}</p>
                          <span className="text-sm font-bold" style={{ color: item.stats.vsMedian >= 0 ? "var(--kv-positive-dark)" : "var(--kv-negative-dark)" }}>
                            {formatPct(item.stats.vsMedian)}
                          </span>
                          <p className="text-[10px] text-muted-foreground">vs. medianen ({formatKr(item.stats.medianValue)})</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Source */}
                  <div className="mt-4 pt-4 border-t">
                    <p className="text-xs text-foreground/70 text-center">
                      Kilde:{" "}
                      <a href={SSB_TABLE_URL(tableFor(data, metric))} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
                        SSB tabell {tableFor(data, metric)}
                      </a>
                      , {yearText}
                    </p>
                    <DataDisclaimer />
                  </div>
                </div>
              );
            })()}
          </SheetContent>
        </Sheet>

        {/* Legend + bor/jobber toggle + base layer toggle */}
        {!loading && Object.keys(values).length > 0 && (
          <div className="absolute top-3 right-3 z-[999] flex flex-col gap-2 items-end">
            <div
              className="hidden sm:block bg-card rounded-xl shadow-md px-3 py-2.5"
              style={{ border: "1px solid var(--kv-muted-fill)" }}
            >
              <p className="text-xs font-semibold text-foreground/70 mb-1.5">{metricTitle}</p>
              <div
                className="h-3 w-28 rounded-sm"
                style={{ background: "linear-gradient(to right, var(--kv-negative), #facc15, var(--kv-positive))" }}
              />
              <div className="flex justify-between gap-2 mt-0.5 w-28">
                <span className="text-[10px] text-muted-foreground">{nb(scale.min)}</span>
                <span className="text-[10px] text-muted-foreground">{nb(scale.max)}</span>
              </div>
              <p className="mt-0.5 text-[10px] text-muted-foreground">Midten: {nb(scale.median)} {m.unit}</p>
            </div>
            {metric === "maned" && (
              <div role="group" aria-label="Månedslønn for" className="flex rounded-lg border bg-card shadow-md p-0.5">
                {(["bor", "jobb"] as const).map((b) => (
                  <button
                    key={b}
                    onClick={() => setBasis(b)}
                    aria-pressed={basis === b}
                    className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors ${basis === b ? "text-white" : "text-muted-foreground hover:bg-muted"}`}
                    style={basis === b ? { background: "var(--kv-blue)" } : {}}
                  >
                    {BASIS_LABEL[b]}
                  </button>
                ))}
              </div>
            )}
            <button
              onClick={() => setShowBase((b) => !b)}
              aria-pressed={showBase}
              className={`flex items-center gap-1.5 rounded-lg border bg-card shadow-md px-3 py-1.5 text-xs font-semibold transition-colors ${showBase ? "text-white" : "text-muted-foreground hover:bg-muted"}`}
              style={showBase ? { background: "var(--kv-blue)" } : {}}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Bakgrunnskart
            </button>
          </div>
        )}
      </div>

      {/* Info modal */}
      <InfoModal open={showInfo} onClose={() => setShowInfo(false)} title="Om inntektskartet">
        <p>
          Kartet kan vise tre ulike tall. Velg mellom dem med knappen ved siden av søkefeltet.
        </p>
        <p>
          <span className="font-medium text-foreground">Lønn per person</span> er median lønnsinntekt før skatt i løpet av året for innbyggere over 17 år som hadde lønn. Sykepenger, foreldrepenger, dagpenger og AAP regnes med. Tallene for {data?.lonn.year ?? "siste år"} er foreløpige og kommer fra skattemeldingene.
        </p>
        <p>
          <span className="font-medium text-foreground">Husholdning etter skatt</span> er median samlet inntekt etter skatt for alle som bor sammen. Kommuner med mange som bor alene, som Oslo, havner derfor lavere her enn på lønn per person.
        </p>
        <p>
          <span className="font-medium text-foreground">Månedslønn</span> er median månedslønn omregnet til heltid. «Bor her» viser lønnen til dem som bor i kommunen, «Jobber her» lønnen i jobbene som ligger i kommunen. Er tallene ulike, er det ofte fordi mange pendler inn til eller ut av kommunen.
        </p>
        <p>
          <span className="font-medium text-foreground">Median</span> er den midterste verdien: halvparten tjener mer, halvparten mindre. Rangering og prosent sammenlignes med mediankommunen.
        </p>
        <div className="flex flex-col gap-1 mt-1">
          {data && (["lonn", "husholdning", "manedslonn"] as const).map((k) => (
            <a
              key={k}
              href={SSB_TABLE_URL(data[k].table)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-foreground/70 hover:text-foreground transition-colors"
            >
              <ExternalLink className="h-3 w-3" />
              SSB tabell {data[k].table}
            </a>
          ))}
        </div>
      </InfoModal>
    </div>
  );
}
