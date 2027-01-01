"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { Map as MapGL, Marker, NavigationControl, type MapLayerMouseEvent, type MapRef, type StyleSpecification } from "@vis.gl/react-maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  CATEGORIES,
  type CoordinateSystem,
  type Destination,
  type GeocodingCandidate,
  type GeocodingSearchResult,
  type LocationPrecision,
  type LocationSource,
  type TravelLocation,
} from "../lib/types";
import { api } from "./ui";

const MAPLIBRE_WORKER_URL = "/maplibre-gl-worker.js";
maplibregl.setWorkerUrl(MAPLIBRE_WORKER_URL);

export const categoryIcons: Record<string, string> = {
  美食: "🍜",
  景点: "🌿",
  活动: "🎟",
  购物: "🛍",
  其他: "✦",
};

const DEFAULT_MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

const GLOBAL_RASTER_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    arcgis: {
      type: "raster",
      tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"],
      tileSize: 256,
      attribution: "© Esri, HERE, Garmin, OpenStreetMap contributors",
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: "arcgis-raster",
      type: "raster",
      source: "arcgis",
      minzoom: 0,
      maxzoom: 22,
    },
  ],
};

const CN_FAST_RASTER_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    amap: {
      type: "raster",
      tiles: [
        "https://webrd01.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
        "https://webrd02.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
        "https://webrd03.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
        "https://webrd04.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
      ],
      tileSize: 256,
      attribution: "© 高德地图 AutoNavi (GCJ-02)",
      maxzoom: 18,
    },
  },
  layers: [
    {
      id: "amap-raster",
      type: "raster",
      source: "amap",
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

export type BasemapMode = "vector" | "global_raster" | "cn_fast";

let cachedVectorReachable: boolean | null = null;

function useBasemapStyle() {
  const [mode, setMode] = useState<BasemapMode>(() =>
    cachedVectorReachable === false ? "global_raster" : "vector"
  );
  const [autoFallbackNotice, setAutoFallbackNotice] = useState(false);

  useEffect(() => {
    if (mode !== "vector" || cachedVectorReachable !== null) return;
    let active = true;
    const styleUrl = process.env.NEXT_PUBLIC_MAP_STYLE_URL?.trim() || DEFAULT_MAP_STYLE;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    fetch(styleUrl, { signal: ctrl.signal })
      .then(res => {
        if (!res.ok) throw new Error("style unreachable");
        cachedVectorReachable = true;
      })
      .catch(() => {
        cachedVectorReachable = false;
        if (active) {
          setMode("global_raster");
          setAutoFallbackNotice(true);
        }
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [mode]);

  const mapStyle: string | StyleSpecification = useMemo(() => {
    if (mode === "global_raster") return GLOBAL_RASTER_STYLE;
    if (mode === "cn_fast") return CN_FAST_RASTER_STYLE;
    return process.env.NEXT_PUBLIC_MAP_STYLE_URL?.trim() || DEFAULT_MAP_STYLE;
  }, [mode]);

  function handleStyleError() {
    if (mode === "vector") {
      cachedVectorReachable = false;
      setMode("global_raster");
      setAutoFallbackNotice(true);
    }
  }

  return { mode, setMode, mapStyle, autoFallbackNotice, handleStyleError };
}

export function locationLabel(location?: TravelLocation): string {
  return location ? [location.country, location.city, location.district].filter(Boolean).join(" · ") : "未知旅行地点";
}

export function locationSourceBadge(
  source?: LocationSource,
  precision?: LocationPrecision,
  coordinateSystem?: CoordinateSystem
): { label: string; isExact: boolean; detail: string } {
  const sys = coordinateSystem && coordinateSystem !== "UNVERIFIED" ? ` (${coordinateSystem})` : "";
  if (source === "MAP_SELECTED") {
    return { label: `地图选点 · 精确定位${sys}`, isExact: true, detail: "通过地图直接选点记录" };
  }
  if (source === "ADDRESS_CONFIRMED") {
    return { label: `地址确认 · 精确定位${sys}`, isExact: true, detail: "通过地址检索并经用户确认" };
  }
  if (source === "LOCATION_FALLBACK") {
    return { label: `城市中心回退 · 非精确定位${sys}`, isExact: false, detail: "未检索到具体坐标或仅填地址，回退至旅行地点中心坐标" };
  }
  return {
    label: `${precision === "EXACT" ? "精确定位" : "手动坐标 · 非精确定位"}${sys}`,
    isExact: precision === "EXACT",
    detail: "手动录入经纬度坐标",
  };
}

function extractClickedVectorPoiName(map: MapRef | null, point: { x: number; y: number }): string | null {
  if (!map) return null;
  try {
    const bbox: [[number, number], [number, number]] = [
      [point.x - 12, point.y - 12],
      [point.x + 12, point.y + 12],
    ];
    const features = map.queryRenderedFeatures(bbox);
    for (const f of features) {
      const p = f.properties;
      if (!p) continue;
      const name = p["name:zh"] || p["name:zh-Hans"] || p.name || p["name:ja"] || p.name_int || p["name:en"];
      if (typeof name === "string" && name.trim().length > 0) {
        return name.trim();
      }
    }
  } catch {
    // Ignore when vector layers are still loading
  }
  return null;
}

async function resolveClickedPointInfo(
  lat: string,
  lon: string,
  locationId: string | undefined,
  vectorPoiName: string | null
): Promise<GeocodingCandidate> {
  const params = new URLSearchParams({ lat, lon });
  if (locationId) params.set("locationId", locationId);
  try {
    const rev = await api<GeocodingCandidate>(`/geocoding/reverse?${params.toString()}`);
    const finalName = vectorPoiName || rev.name;
    const finalAddress =
      vectorPoiName && !rev.displayAddress.includes(vectorPoiName)
        ? `${rev.displayAddress} ${vectorPoiName}`.trim()
        : rev.displayAddress;
    return {
      ...rev,
      name: finalName,
      displayAddress: finalAddress,
      latitude: lat,
      longitude: lon,
    };
  } catch {
    const fallbackLabel = vectorPoiName || `地图选点 (${lat}, ${lon})`;
    return {
      id: `point-${lat},${lon}`,
      name: fallbackLabel,
      displayAddress: fallbackLabel,
      latitude: lat,
      longitude: lon,
      coordinateSystem: "WGS84",
      provider: "NOMINATIM",
    };
  }
}

interface PositionedDestination {
  destination: Destination;
  lat: number;
  lng: number;
}

export function computeDisplayPositions(destinations: Destination[]): PositionedDestination[] {
  const valid: { destination: Destination; rawLat: number; rawLng: number }[] = [];
  for (const d of destinations) {
    const lat = Number(d.latitude);
    const lng = Number(d.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      valid.push({ destination: d, rawLat: lat, rawLng: lng });
    }
  }
  const groups = new Map<string, typeof valid>();
  for (const item of valid) {
    const key = `${item.rawLat.toFixed(4)}:${item.rawLng.toFixed(4)}`;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  const result: PositionedDestination[] = [];
  for (const list of groups.values()) {
    if (list.length === 1) {
      result.push({ destination: list[0].destination, lat: list[0].rawLat, lng: list[0].rawLng });
    } else {
      const radius = 0.00045;
      list.forEach((item, index) => {
        const angle = (2 * Math.PI * index) / list.length;
        result.push({
          destination: item.destination,
          lat: Math.max(-89.999, Math.min(89.999, item.rawLat + radius * Math.sin(angle))),
          lng: item.rawLng + radius * Math.cos(angle),
        });
      });
    }
  }
  return result;
}

export interface MapInitialDraft {
  latitude: string;
  longitude: string;
  locationId?: string;
  name?: string;
  address?: string;
  locationSource?: LocationSource;
  coordinateSystem?: CoordinateSystem;
}

export interface PickedPointDetails {
  latitude: string;
  longitude: string;
  name?: string;
  address?: string;
  coordinateSystem?: CoordinateSystem;
}

export function MapPicker({
  latitude,
  longitude,
  locationId,
  defaultQuery,
  externalSearchTrigger,
  fallbackCenter,
  onPick,
  onPickCandidate,
  onZeroResultFallback,
}: {
  latitude: string;
  longitude: string;
  locationId?: string;
  defaultQuery?: string;
  externalSearchTrigger?: { query: string; nonce: number } | null;
  fallbackCenter: { latitude: string; longitude: string };
  onPick: (details: PickedPointDetails) => void;
  onPickCandidate?: (candidate: GeocodingCandidate, adoptNameAndAddress: boolean) => void;
  onZeroResultFallback?: () => void;
}) {
  const mapRef = useRef<MapRef>(null);
  const [searchQuery, setSearchQuery] = useState(defaultQuery || "");
  const [searching, setSearching] = useState(false);
  const [resolvingClick, setResolvingClick] = useState(false);
  const [pickedSummary, setPickedSummary] = useState<string>("");
  const [searchError, setSearchError] = useState("");
  const [candidates, setCandidates] = useState<GeocodingCandidate[] | null>(null);
  const [showOverlayList, setShowOverlayList] = useState(false);
  const { mode: basemapMode, setMode: setBasemapMode, mapStyle, handleStyleError } = useBasemapStyle();

  const parsedLat = Number(latitude);
  const parsedLng = Number(longitude);
  const hasPin = latitude.trim() !== "" && longitude.trim() !== "" && Number.isFinite(parsedLat) && Number.isFinite(parsedLng);
  const centerLat = hasPin ? parsedLat : Number(fallbackCenter.latitude) || 31.2304;
  const centerLng = hasPin ? parsedLng : Number(fallbackCenter.longitude) || 121.4737;

  useEffect(() => {
    if (mapRef.current && Number.isFinite(centerLat) && Number.isFinite(centerLng)) {
      mapRef.current.flyTo({ center: [centerLng, centerLat], zoom: hasPin ? 15 : 11, duration: 500 });
    }
  }, [centerLat, centerLng, hasPin]);

  async function executeSearch(rawQuery: string) {
    const q = rawQuery.trim();
    if (!q) {
      setSearchError("请输入店名、景点或地址后再搜索。");
      return;
    }
    setSearchQuery(q);
    setSearching(true);
    setSearchError("");
    try {
      const params = new URLSearchParams({ q });
      if (locationId) params.set("locationId", locationId);
      const res = await api<GeocodingSearchResult>(`/geocoding/search?${params.toString()}`);
      setCandidates(res.candidates);
      setShowOverlayList(true);
      if (res.candidates[0] && mapRef.current) {
        const first = res.candidates[0];
        mapRef.current.flyTo({
          center: [Number(first.longitude), Number(first.latitude)],
          zoom: 15,
          duration: 600,
        });
      } else if (res.candidates.length === 0) {
        onZeroResultFallback?.();
      }
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : "地图搜索失败，请稍后重试。");
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    if (externalSearchTrigger && externalSearchTrigger.nonce > 0) {
      void executeSearch(externalSearchTrigger.query);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSearchTrigger?.nonce]);

  async function handleMapClick(event: MapLayerMouseEvent) {
    const lat = event.lngLat.lat.toFixed(6).replace(/\.?0+$/, "");
    const lng = event.lngLat.lng.toFixed(6).replace(/\.?0+$/, "");
    const vectorPoiName = extractClickedVectorPoiName(mapRef.current, event.point);

    // Clicking on the map collapses the floating candidate drawer so the map is unobstructed
    setShowOverlayList(false);
    onPick({
      latitude: lat,
      longitude: lng,
      name: vectorPoiName || undefined,
    });
    setResolvingClick(true);
    setPickedSummary(vectorPoiName ? `正在解析「${vectorPoiName}」周边详细地址…` : `正在解析点击位置（${lat}, ${lng}）的地址信息…`);

    const resolved = await resolveClickedPointInfo(lat, lng, locationId, vectorPoiName);
    setResolvingClick(false);
    setPickedSummary(`已更换选点：${resolved.name}（${resolved.displayAddress}）`);
    setSearchQuery(resolved.name);
    onPick({
      latitude: lat,
      longitude: lng,
      name: resolved.name,
      address: resolved.displayAddress,
      coordinateSystem: resolved.coordinateSystem,
    });
  }

  function chooseCandidate(c: GeocodingCandidate, adoptAddress: boolean) {
    if (mapRef.current) {
      mapRef.current.flyTo({ center: [Number(c.longitude), Number(c.latitude)], zoom: 16, duration: 500 });
    }
    setPickedSummary(`已选用搜索候选：${c.name}（${c.displayAddress}）`);
    setShowOverlayList(false);
    if (onPickCandidate) onPickCandidate(c, adoptAddress);
    else onPick({ latitude: c.latitude, longitude: c.longitude, name: c.name, address: c.displayAddress, coordinateSystem: c.coordinateSystem });
  }

  return (
    <div className="map-picker-wrapper">
      <div className="map-picker-search">
        <input
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter") {
              e.preventDefault();
              void executeSearch(searchQuery);
            }
          }}
          placeholder="在地图上搜索店名、景点或地址（如：一兰、浅草寺、外滩）…"
          aria-label="在地图选点器中搜索店名或地址"
        />
        <button type="button" className="secondary" disabled={searching} onClick={() => void executeSearch(searchQuery)}>
          {searching ? "搜索中…" : "🔍 搜店名定位"}
        </button>
        {candidates && candidates.length > 0 && (
          <button
            type="button"
            className="secondary"
            onClick={() => setShowOverlayList(current => !current)}
          >
            {showOverlayList ? "收起候选" : `候选 (${candidates.length})`}
          </button>
        )}
      </div>

      {searchError && <p className="error">{searchError}</p>}

      <div className="map-picker-canvas">
        {candidates && showOverlayList && (
          <div className="picker-floating-candidates" onClick={e => e.stopPropagation()}>
            <div className="picker-floating-head">
              <span>
                {candidates.length === 0
                  ? "未搜到匹配的地图坐标（保存时自动回退至城市中心代表坐标）"
                  : `找到 ${candidates.length} 个候选（点击选用后自动收起，或直接点击地图选点）`}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label="收起候选浮层"
                onClick={() => setShowOverlayList(false)}
              >
                ×
              </button>
            </div>
            {candidates.length > 0 && (
              <ul className="picker-floating-list">
                {candidates.map((c, idx) => (
                  <li key={c.id} className="picker-floating-item">
                    <div className="picker-floating-text">
                      <strong>
                        {idx + 1}. {c.name}
                      </strong>
                      <small className="muted">
                        {c.displayAddress} ({c.latitude}, {c.longitude})
                      </small>
                    </div>
                    <div className="picker-floating-actions">
                      <button type="button" className="primary" onClick={() => chooseCandidate(c, false)}>
                        确认选用坐标
                      </button>
                      <button type="button" className="secondary" onClick={() => chooseCandidate(c, true)}>
                        选用并替换地址
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <MapGL
          ref={mapRef}
          mapLib={maplibregl}
          workerUrl={MAPLIBRE_WORKER_URL}
          initialViewState={{ longitude: centerLng, latitude: centerLat, zoom: hasPin ? 14 : 11 }}
          mapStyle={mapStyle}
          onLoad={e => e.target.resize()}
          onError={handleStyleError}
          onClick={e => void handleMapClick(e)}
          style={{ width: "100%", height: "100%" }}
        >
          <NavigationControl position="top-right" showCompass={false} />
          <div className="basemap-switcher" onClick={e => e.stopPropagation()}>
            <select
              aria-label="切换底图源"
              value={basemapMode}
              onChange={e => setBasemapMode(e.target.value as BasemapMode)}
            >
              <option value="vector">底图：全球矢量 (OpenFreeMap)</option>
              <option value="global_raster">底图：全球直连栅格 (免代理通用)</option>
              <option value="cn_fast">底图：中国大陆极速 (高德 GCJ-02)</option>
            </select>
          </div>
          {candidates?.map((c, idx) => {
            const cLat = Number(c.latitude);
            const cLng = Number(c.longitude);
            if (!Number.isFinite(cLat) || !Number.isFinite(cLng)) return null;
            return (
              <Marker key={`cand-${c.id}`} longitude={cLng} latitude={cLat} anchor="bottom">
                <button
                  type="button"
                  className="map-candidate-pin"
                  title={`点击选用：${c.name}`}
                  onClick={event => {
                    event.stopPropagation();
                    chooseCandidate(c, true);
                  }}
                >
                  <span>{idx + 1}</span>
                </button>
              </Marker>
            );
          })}
          {hasPin && (
            <Marker longitude={parsedLng} latitude={parsedLat} anchor="bottom">
              <div className="map-selected-pin" title="当前选定位置">
                <span>⌖</span>
              </div>
            </Marker>
          )}
        </MapGL>
      </div>
      <p className="muted map-picker-hint">
        {resolvingClick
          ? pickedSummary
          : pickedSummary
            ? `${pickedSummary} · 在地图上直接点击其他地点即可更换选点信息。`
            : `可直接点击地图任意地点更换选点（自动反查更新店名/地址与坐标）。${hasPin ? `当前选点：${latitude}, ${longitude}` : "尚未选点，点击地图放置图钉。"}`}
      </p>
    </div>
  );
}

export function MapOverview({
  destinations,
  locations,
  selectedLocationId,
  categoryFilter,
  visitedFilter,
  onLocationFilterChange,
  onCategoryFilterChange,
  onVisitedFilterChange,
  onOpenNewDestination,
  busy,
  onSelectDestination,
  onAddToPlan,
  onToggleDestination,
  onCreateAtPoint,
}: {
  destinations: Destination[];
  locations: TravelLocation[];
  selectedLocationId: string;
  categoryFilter?: string;
  visitedFilter?: string;
  onLocationFilterChange?: (value: string) => void;
  onCategoryFilterChange?: (value: string) => void;
  onVisitedFilterChange?: (value: string) => void;
  onOpenNewDestination?: () => void;
  busy: boolean;
  onSelectDestination: (id: string) => void;
  onAddToPlan: (destination: Destination) => void;
  onToggleDestination: (destination: Destination, field: "isArchived" | "isVisited") => void;
  onCreateAtPoint: (draft: MapInitialDraft) => void;
}) {
  const mapRef = useRef<MapRef>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pickingNew, setPickingNew] = useState(false);
  const [tileWarning, setTileWarning] = useState(false);

  const [mapQuery, setMapQuery] = useState("");
  const [searchingMap, setSearchingMap] = useState(false);
  const [mapSearchError, setMapSearchError] = useState("");
  const [searchResult, setSearchResult] = useState<GeocodingSearchResult | null>(null);
  const [activeCandidateId, setActiveCandidateId] = useState<string | null>(null);
  const [customClickedPoint, setCustomClickedPoint] = useState<(GeocodingCandidate & { resolving?: boolean }) | null>(null);
  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const { mode: basemapMode, setMode: setBasemapMode, mapStyle, autoFallbackNotice, handleStyleError } = useBasemapStyle();

  const positioned = useMemo(() => computeDisplayPositions(destinations), [destinations]);
  const activeDestination = useMemo(
    () => destinations.find(d => d.id === activeId && !d.isArchived) ?? null,
    [destinations, activeId]
  );

  const viewCenter = useMemo(() => {
    if (selectedLocationId) {
      const loc = locations.find(l => l.id === selectedLocationId);
      if (loc) {
        return { lat: Number(loc.latitude) || 35.6762, lng: Number(loc.longitude) || 139.6503, zoom: loc.district ? 12 : 10 };
      }
    }
    if (positioned.length > 0) {
      return { lat: positioned[0].lat, lng: positioned[0].lng, zoom: 11 };
    }
    return { lat: 31.2304, lng: 121.4737, zoom: 4 };
  }, [selectedLocationId, locations, positioned]);

  useEffect(() => {
    if (mapRef.current) {
      mapRef.current.flyTo({ center: [viewCenter.lng, viewCenter.lat], zoom: viewCenter.zoom, duration: 600 });
    }
  }, [viewCenter.lat, viewCenter.lng, viewCenter.zoom]);

  useEffect(() => {
    if (activeDestination && popoverRef.current) {
      popoverRef.current.focus();
    }
  }, [activeDestination]);

  async function handleMapSearch(event?: React.FormEvent) {
    event?.preventDefault();
    const q = mapQuery.trim();
    if (!q) {
      setMapSearchError("请输入想要搜索的店名、景点或具体地址。");
      return;
    }
    setSearchingMap(true);
    setMapSearchError("");
    setActiveId(null);
    setCustomClickedPoint(null);
    setDrawerCollapsed(false);
    try {
      const params = new URLSearchParams({ q });
      if (selectedLocationId) params.set("locationId", selectedLocationId);
      const res = await api<GeocodingSearchResult>(`/geocoding/search?${params.toString()}`);
      setSearchResult(res);
      if (res.candidates.length > 0) {
        const first = res.candidates[0];
        setActiveCandidateId(first.id);
        if (mapRef.current) {
          mapRef.current.flyTo({
            center: [Number(first.longitude), Number(first.latitude)],
            zoom: 15,
            duration: 700,
          });
        }
      } else {
        setActiveCandidateId(null);
      }
    } catch (e) {
      setMapSearchError(e instanceof Error ? e.message : "地图检索失败，请稍后重试。");
    } finally {
      setSearchingMap(false);
    }
  }

  function focusCandidate(candidate: GeocodingCandidate) {
    setActiveId(null);
    setCustomClickedPoint(null);
    setActiveCandidateId(candidate.id);
    setDrawerCollapsed(false);
    if (mapRef.current) {
      mapRef.current.flyTo({
        center: [Number(candidate.longitude), Number(candidate.latitude)],
        zoom: 16,
        duration: 500,
      });
    }
  }

  async function handleCanvasClick(event: MapLayerMouseEvent) {
    if (activeId) {
      setActiveId(null);
      return;
    }
    const latitude = event.lngLat.lat.toFixed(6).replace(/\.?0+$/, "");
    const longitude = event.lngLat.lng.toFixed(6).replace(/\.?0+$/, "");
    const vectorPoiName = extractClickedVectorPoiName(mapRef.current, event.point);

    setActiveCandidateId(null);
    setDrawerCollapsed(false);
    setCustomClickedPoint({
      id: `custom-${latitude},${longitude}`,
      name: vectorPoiName || "正在解析点击地点…",
      displayAddress: `${latitude}, ${longitude}`,
      latitude,
      longitude,
      coordinateSystem: "WGS84",
      provider: "NOMINATIM",
      resolving: true,
    });

    const resolved = await resolveClickedPointInfo(latitude, longitude, selectedLocationId || undefined, vectorPoiName);
    setCustomClickedPoint({ ...resolved, resolving: false });
  }

  const hasDrawerContent = Boolean(searchResult || customClickedPoint);

  return (
    <div className="map-viewport-shell">
      <div className="map-toolbar">
        {onLocationFilterChange && (
          <div className="map-inline-filters">
            <select
              aria-label="旅行地点"
              value={selectedLocationId}
              onChange={e => onLocationFilterChange(e.target.value)}
            >
              <option value="">全部地点</option>
              {locations.map(l => (
                <option key={l.id} value={l.id}>
                  {locationLabel(l)}
                </option>
              ))}
            </select>
            {onCategoryFilterChange && (
              <select
                aria-label="类型"
                value={categoryFilter || ""}
                onChange={e => onCategoryFilterChange(e.target.value)}
              >
                <option value="">全部类型</option>
                {CATEGORIES.map(c => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
            {onVisitedFilterChange && (
              <select
                aria-label="打卡状态"
                value={visitedFilter || ""}
                onChange={e => onVisitedFilterChange(e.target.value)}
              >
                <option value="">全部状态</option>
                <option value="unvisited">未打卡</option>
                <option value="visited">已打卡</option>
              </select>
            )}
          </div>
        )}

        <form className="map-search-bar" onSubmit={e => void handleMapSearch(e)}>
          <input
            value={mapQuery}
            onChange={e => setMapQuery(e.target.value)}
            placeholder="在地图上搜索店名、景点或地址选点（如：一兰、浅草寺、外滩）…"
            aria-label="在地图上搜索店名或地址"
          />
          <button type="submit" className="primary" disabled={searchingMap}>
            {searchingMap ? "搜索中…" : "🔍 搜索店名 / 地址"}
          </button>
          {hasDrawerContent && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setSearchResult(null);
                setActiveCandidateId(null);
                setCustomClickedPoint(null);
                setMapSearchError("");
              }}
            >
              清除选点
            </button>
          )}
        </form>

        <div className="map-toolbar-actions">
          <span className="badge">{positioned.length} 个点位</span>
          {onOpenNewDestination && (
            <button type="button" className="primary" onClick={onOpenNewDestination}>
              ＋ 新建目的地
            </button>
          )}
        </div>
      </div>

      {mapSearchError && (
        <p className="error" role="alert" style={{ margin: 0 }}>
          {mapSearchError}
        </p>
      )}

      {tileWarning && (
        <p className="notice" style={{ margin: 0 }}>
          {autoFallbackNotice
            ? "当前网络直连海外矢量底图超时，已自动切换为免代理直连栅格底图（也可在地图左下角切换“国内极速栅格”）。"
            : "底图瓦片加载较慢，你可在地图左下角切换为“全球直连栅格”或“国内极速栅格”。"}
        </p>
      )}

      <div className={`map-stage map-stage-full ${pickingNew || searchResult || customClickedPoint ? "picking-cursor" : ""}`}>
        {hasDrawerContent && (
          <aside
            className={`map-floating-drawer map-search-results panel ${drawerCollapsed ? "collapsed" : ""}`}
            aria-label="地图搜索与点击选点"
            onClick={e => e.stopPropagation()}
          >
            <div className="section-heading">
              <h4>
                {searchResult
                  ? `搜索「${searchResult.query}」(${searchResult.candidates.length})`
                  : "地图点击选点"}
              </h4>
              <div className="drawer-head-actions">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setDrawerCollapsed(c => !c)}
                >
                  {drawerCollapsed ? "展开" : "收起"}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => {
                    setSearchResult(null);
                    setActiveCandidateId(null);
                    setCustomClickedPoint(null);
                  }}
                  aria-label="关闭选点面板"
                >
                  ×
                </button>
              </div>
            </div>

            {!drawerCollapsed && (
              <>
                <p className="muted drawer-subhint">
                  可直接点击右侧地图任意其他位置，实时更换选点名称、地址与坐标。
                </p>

                {customClickedPoint && (
                  <div className="custom-picked-banner">
                    <div className="custom-picked-info">
                      <span className="badge">⌖ 当前地图点击选点</span>
                      <strong>{customClickedPoint.name}</strong>
                      <p className="muted">
                        {customClickedPoint.resolving ? "正在反查该位置的详细地址…" : customClickedPoint.displayAddress}
                      </p>
                      <small className="muted">
                        坐标：{customClickedPoint.latitude}, {customClickedPoint.longitude} ({customClickedPoint.coordinateSystem})
                      </small>
                    </div>
                    <button
                      type="button"
                      className="primary"
                      disabled={customClickedPoint.resolving}
                      onClick={() =>
                        onCreateAtPoint({
                          latitude: customClickedPoint.latitude,
                          longitude: customClickedPoint.longitude,
                          locationId: selectedLocationId || undefined,
                          name: customClickedPoint.name.startsWith("地图选点") ? "" : customClickedPoint.name,
                          address: customClickedPoint.displayAddress,
                          locationSource: "MAP_SELECTED",
                          coordinateSystem: customClickedPoint.coordinateSystem,
                        })
                      }
                    >
                      ＋ 以此点击位置新建目的地
                    </button>
                  </div>
                )}

                {searchResult && searchResult.candidates.length === 0 ? (
                  <div className="actions">
                    <p className="notice" style={{ margin: 0 }}>
                      未在当前范围搜到「{searchResult.query}」的具体坐标。你可直接点击地图任意位置取点，或以所选城市中心坐标新建。
                    </p>
                    <button
                      type="button"
                      className="primary"
                      onClick={() =>
                        onCreateAtPoint({
                          latitude: "",
                          longitude: "",
                          locationId: selectedLocationId || undefined,
                          name: searchResult.query,
                          address: searchResult.query,
                          locationSource: "LOCATION_FALLBACK",
                          coordinateSystem: "WGS84",
                        })
                      }
                    >
                      ＋ 使用城市代表坐标新建「{searchResult.query}」
                    </button>
                  </div>
                ) : searchResult ? (
                  <div className="map-candidate-strip">
                    {searchResult.candidates.map((cand, index) => {
                      const isSelected = !customClickedPoint && activeCandidateId === cand.id;
                      return (
                        <div
                          key={cand.id}
                          className={`map-candidate-card ${isSelected ? "selected" : ""}`}
                          onClick={() => focusCandidate(cand)}
                        >
                          <div className="map-candidate-head">
                            <span className="candidate-index">{index + 1}</span>
                            <strong>{cand.name}</strong>
                          </div>
                          <p className="muted">{cand.displayAddress}</p>
                          <small className="muted">
                            {cand.latitude}, {cand.longitude} ({cand.coordinateSystem})
                          </small>
                          <button
                            type="button"
                            className="primary"
                            onClick={event => {
                              event.stopPropagation();
                              onCreateAtPoint({
                                latitude: cand.latitude,
                                longitude: cand.longitude,
                                locationId: selectedLocationId || undefined,
                                name: cand.name,
                                address: cand.displayAddress,
                                locationSource: "ADDRESS_CONFIRMED",
                                coordinateSystem: cand.coordinateSystem,
                              });
                            }}
                          >
                            ＋ 选定此位置新建目的地
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </>
            )}
          </aside>
        )}

        <MapGL
          ref={mapRef}
          mapLib={maplibregl}
          workerUrl={MAPLIBRE_WORKER_URL}
          initialViewState={{ longitude: viewCenter.lng, latitude: viewCenter.lat, zoom: viewCenter.zoom }}
          mapStyle={mapStyle}
          onLoad={e => e.target.resize()}
          onClick={e => void handleCanvasClick(e)}
          onError={() => {
            handleStyleError();
            setTileWarning(true);
          }}
          style={{ width: "100%", height: "100%" }}
        >
          <NavigationControl position="top-right" />
          <div className="basemap-switcher" onClick={e => e.stopPropagation()}>
            <select
              aria-label="切换底图源"
              value={basemapMode}
              onChange={e => {
                setTileWarning(false);
                setBasemapMode(e.target.value as BasemapMode);
              }}
            >
              <option value="vector">底图：全球矢量 (OpenFreeMap)</option>
              <option value="global_raster">底图：全球直连栅格 (免代理通用)</option>
              <option value="cn_fast">底图：中国大陆极速 (高德 GCJ-02)</option>
            </select>
          </div>
          {searchResult?.candidates.map((cand, index) => {
            const cLat = Number(cand.latitude);
            const cLng = Number(cand.longitude);
            if (!Number.isFinite(cLat) || !Number.isFinite(cLng)) return null;
            const isSelected = !customClickedPoint && activeCandidateId === cand.id;
            return (
              <Marker key={`search-cand-${cand.id}`} longitude={cLng} latitude={cLat} anchor="bottom">
                <button
                  type="button"
                  className={`map-candidate-pin ${isSelected ? "selected" : ""}`}
                  title={`候选 ${index + 1}：${cand.name}`}
                  onClick={event => {
                    event.stopPropagation();
                    focusCandidate(cand);
                  }}
                >
                  <span>{index + 1}</span>
                  <small>{cand.name}</small>
                </button>
              </Marker>
            );
          })}
          {customClickedPoint && (
            <Marker
              longitude={Number(customClickedPoint.longitude)}
              latitude={Number(customClickedPoint.latitude)}
              anchor="bottom"
            >
              <div className="map-selected-pin" title={`当前点击选点：${customClickedPoint.name}`}>
                <span>⌖</span>
              </div>
            </Marker>
          )}
          {positioned.map(({ destination: d, lat, lng }) => {
            const selected = activeDestination?.id === d.id;
            const approximate = d.locationPrecision !== "EXACT";
            return (
              <Marker key={d.id} longitude={lng} latitude={lat} anchor="bottom">
                <button
                  type="button"
                  className={`map-pin-bubble ${selected ? "selected" : ""} ${d.isVisited ? "visited" : ""}`}
                  aria-label={`查看目的地：${d.name}`}
                  onClick={event => {
                    event.stopPropagation();
                    setPickingNew(false);
                    setActiveId(d.id);
                  }}
                >
                  <span className="pin-thumb">
                    {d.images[0] ? (
                      <img
                        src={`/api/v1/destinations/${d.id}/images/${d.images[0].id}`}
                        alt={d.images[0].caption || d.name}
                        loading="lazy"
                      />
                    ) : (
                      <span aria-hidden="true">{categoryIcons[d.category] || "✦"}</span>
                    )}
                    {d.isVisited && <span className="pin-visited-dot" title="已打卡">✓</span>}
                    {approximate && <span className="pin-approx-dot" title="非精确定位（近似坐标）">~</span>}
                  </span>
                  <span className="pin-title">{d.name}</span>
                </button>
              </Marker>
            );
          })}
        </MapGL>

        {activeDestination && (() => {
          const loc = locations.find(l => l.id === activeDestination.locationId);
          const meta = locationSourceBadge(
            activeDestination.locationSource,
            activeDestination.locationPrecision,
            activeDestination.coordinateSystem
          );
          return (
            <aside
              ref={popoverRef}
              tabIndex={-1}
              role="dialog"
              aria-label={`${activeDestination.name} 基本信息`}
              className="map-popover panel"
              onClick={event => event.stopPropagation()}
              onKeyDown={event => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setActiveId(null);
                }
              }}
              onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setActiveId(null);
                }
              }}
            >
              <header className="section-heading">
                <div>
                  <span className="eyebrow">
                    #4 {activeDestination.category} · #2 {locationLabel(loc)}
                  </span>
                  <h3>#3 {activeDestination.name}</h3>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="关闭浮层"
                  onClick={() => setActiveId(null)}
                >
                  ×
                </button>
              </header>

              {activeDestination.images[0] && (
                <div className="popover-cover">
                  <img
                    src={`/api/v1/destinations/${activeDestination.id}/images/${activeDestination.images[0].id}`}
                    alt={activeDestination.images[0].caption || activeDestination.name}
                  />
                </div>
              )}

              <div className="badges">
                <span className="badge">{activeDestination.isVisited ? "✓ 已打卡" : "未打卡"}</span>
                <span className={`badge ${meta.isExact ? "" : "archive"}`}>{meta.label}</span>
              </div>

              <dl className="popover-fields">
                <div>
                  <dt>#1 地点坐标 / 具体地址</dt>
                  <dd>
                    {activeDestination.address || "未填写文字地址"}
                    <br />
                    <small className="muted">
                      坐标：{activeDestination.latitude ?? "—"}, {activeDestination.longitude ?? "—"}（{meta.detail}）
                    </small>
                  </dd>
                </div>
                <div>
                  <dt>#2 国家 + 城市（地区）</dt>
                  <dd>{locationLabel(loc)}</dd>
                </div>
                <div>
                  <dt>#5 营业时间</dt>
                  <dd className="pre-wrap">{activeDestination.openingHours || "尚未记录营业时间"}</dd>
                </div>
              </dl>

              <div className="actions popover-actions">
                <button
                  type="button"
                  className="primary"
                  onClick={() => onSelectDestination(activeDestination.id)}
                >
                  查看详情 →
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => onAddToPlan(activeDestination)}
                >
                  ＋ 加入计划
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => onToggleDestination(activeDestination, "isVisited")}
                >
                  {activeDestination.isVisited ? "撤销打卡" : "✓ 已打卡"}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    onToggleDestination(activeDestination, "isArchived");
                    setActiveId(null);
                  }}
                >
                  归档
                </button>
              </div>
            </aside>
          );
        })()}
      </div>
    </div>
  );
}
