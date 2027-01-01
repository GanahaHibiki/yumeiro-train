"use client";

import { useState, type FormEvent } from "react";
import {
  CATEGORIES,
  type CoordinateSystem,
  type Cost,
  type Destination,
  type GeocodingCandidate,
  type LocationCandidate,
  type LocationSource,
  type TravelLocation,
} from "../lib/types";
import { MapPicker, locationSourceBadge, type MapInitialDraft, type PickedPointDetails } from "./map-view";
import { api, amountPattern, CurrencyInput, Field, FormFeedback, useSubmission } from "./ui";

export function locationName(location?: TravelLocation) {
  return location ? [location.country, location.city, location.district].filter(Boolean).join(" · ") : "未知旅行地点";
}

export function CustomLocationCreator({
  onCreated,
}: {
  onCreated: (location: TravelLocation) => void;
}) {
  const [open, setOpen] = useState(false);
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [searching, setSearching] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [locError, setLocError] = useState("");
  const [candidates, setCandidates] = useState<LocationCandidate[] | null>(null);

  async function searchCandidates() {
    if (!country.trim() || !city.trim()) {
      setLocError("请先输入国家与城市名称（地区可选），再查询地图候选。");
      return;
    }
    setSearching(true);
    setLocError("");
    try {
      const params = new URLSearchParams({
        country: country.trim(),
        city: city.trim(),
      });
      if (district.trim()) params.set("district", district.trim());
      const list = await api<LocationCandidate[]>(`/locations/search?${params.toString()}`);
      setCandidates(list);
    } catch (e) {
      setLocError(e instanceof Error ? e.message : "查询地图行政区失败，请稍后重试。");
    } finally {
      setSearching(false);
    }
  }

  async function confirmCandidate(candidate: LocationCandidate) {
    setSavingId(candidate.providerPlaceId);
    setLocError("");
    try {
      const created = await api<TravelLocation>("/locations", "POST", {
        country: country.trim() || candidate.country,
        city: city.trim() || candidate.city,
        district: district.trim() ? district.trim() : candidate.district,
        latitude: candidate.latitude,
        longitude: candidate.longitude,
        timeZone: candidate.timeZone,
        provider: candidate.provider,
        providerPlaceId: candidate.providerPlaceId,
      });
      onCreated(created);
      setCandidates(null);
      setCountry("");
      setCity("");
      setDistrict("");
      setOpen(false);
    } catch (e) {
      setLocError(e instanceof Error ? e.message : "保存旅行地点失败，请重试。");
    } finally {
      setSavingId(null);
    }
  }

  if (!open) {
    return (
      <div className="custom-loc-trigger">
        <button type="button" className="secondary" onClick={() => setOpen(true)}>
          ＋ 自行输入新国家 / 城市（地区）
        </button>
        <small className="muted">列表中没有想去的城市？点击输入并确认地图候选。</small>
      </div>
    );
  }

  return (
    <div className="custom-loc-box panel">
      <div className="section-heading">
        <h4>自行输入旅行地点（需查询并确认地图行政区候选）</h4>
        <button
          type="button"
          className="icon-button"
          aria-label="收起自定义地点输入"
          onClick={() => {
            setOpen(false);
            setCandidates(null);
            setLocError("");
          }}
        >
          ×
        </button>
      </div>
      <div className="custom-loc-inputs">
        <Field label="国家 *">
          <input
            value={country}
            onChange={e => {
              setCountry(e.target.value);
              setCandidates(null);
            }}
            placeholder="如：日本 / 中国 / 法国"
          />
        </Field>
        <Field label="城市 *">
          <input
            value={city}
            onChange={e => {
              setCity(e.target.value);
              setCandidates(null);
            }}
            placeholder="如：镰仓 / 成都 / 尼斯"
          />
        </Field>
        <Field label="地区（可选）">
          <input
            value={district}
            onChange={e => {
              setDistrict(e.target.value);
              setCandidates(null);
            }}
            placeholder="如：青浦 / 台东区"
          />
        </Field>
        <button
          type="button"
          className="primary"
          disabled={searching || Boolean(savingId)}
          onClick={() => void searchCandidates()}
        >
          {searching ? "查询中…" : "🔍 查询地图行政区候选"}
        </button>
      </div>

      {locError && (
        <p className="error" role="alert">
          {locError}
        </p>
      )}

      {candidates && (
        <div className="custom-loc-candidates">
          {candidates.length === 0 ? (
            <p className="notice">
              未在地图中检索到与「{[country, city, district].filter(Boolean).join(" · ")}」匹配的行政区，请检查拼写后重试。
            </p>
          ) : (
            <>
              <p className="muted">请从下方地图检索结果中确认对应的行政区代表位置：</p>
              <ul className="candidate-list">
                {candidates.map(cand => {
                  const previewLabel = [country.trim() || cand.country, city.trim() || cand.city, district.trim() || cand.district]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li key={cand.providerPlaceId} className="candidate-item">
                      <div>
                        <strong>{previewLabel}</strong>
                        <p className="muted">地图匹配实体：{cand.displayName}</p>
                        <small className="muted">
                          代表坐标：{cand.latitude}, {cand.longitude} · 时区：{cand.timeZone}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="primary"
                        disabled={Boolean(savingId)}
                        onClick={() => void confirmCandidate(cand)}
                      >
                        {savingId === cand.providerPlaceId ? "保存中…" : "✓ 确认并选用此地点"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function DestinationForm({
  destination,
  initialCoordinates,
  locations,
  onLocationCreated,
  saved,
}: {
  destination?: Destination;
  initialCoordinates?: MapInitialDraft;
  locations: TravelLocation[];
  onLocationCreated?: (location: TravelLocation) => void;
  saved: (destination: Destination) => void;
}) {
  const initialLocId = destination?.locationId || initialCoordinates?.locationId || locations[0]?.id || "";
  const initialLoc = locations.find(l => l.id === initialLocId);
  const initialSource: LocationSource = destination
    ? destination.locationSource || "MANUAL"
    : initialCoordinates?.locationSource
      ? initialCoordinates.locationSource
      : initialCoordinates?.latitude
        ? "MAP_SELECTED"
        : "LOCATION_FALLBACK";
  const initialCoordSys: CoordinateSystem = destination
    ? destination.coordinateSystem || "UNVERIFIED"
    : initialCoordinates?.coordinateSystem || "WGS84";

  const [draft, setDraft] = useState({
    locationId: initialLocId,
    name: destination?.name || initialCoordinates?.name || "",
    category: destination?.category || "美食",
    address: destination?.address || initialCoordinates?.address || "",
    latitude:
      destination?.locationSource === "LOCATION_FALLBACK"
        ? ""
        : destination?.latitude || initialCoordinates?.latitude || "",
    longitude:
      destination?.locationSource === "LOCATION_FALLBACK"
        ? ""
        : destination?.longitude || initialCoordinates?.longitude || "",
    locationSource: initialSource,
    coordinateSystem: initialCoordSys,
    timeZone: destination?.timeZone || initialLoc?.timeZone || "Asia/Shanghai",
    openingHours: destination?.openingHours || "",
    productDetails: destination?.productDetails || "",
    isVisited: destination?.isVisited || false,
    isArchived: destination?.isArchived || false,
  });
  const [costs, setCosts] = useState<Cost[]>(destination?.costs.map(cost => ({ ...cost })) || []);
  const [externalSearch, setExternalSearch] = useState<{ query: string; nonce: number } | null>(null);
  const [geoHint, setGeoHint] = useState("");
  const { busy, error, setError, submit } = useSubmission();

  const currentLocation = locations.find(l => l.id === draft.locationId);

  function change(key: keyof typeof draft, value: string | boolean) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  function changeManualCoordinate(key: "latitude" | "longitude", value: string) {
    setDraft(current => {
      const nextLat = key === "latitude" ? value : current.latitude;
      const nextLng = key === "longitude" ? value : current.longitude;
      const hasCoords = Boolean(nextLat.trim() || nextLng.trim());
      return {
        ...current,
        [key]: value,
        locationSource: hasCoords ? "MANUAL" : "LOCATION_FALLBACK",
        coordinateSystem: hasCoords ? "UNVERIFIED" : "WGS84",
      };
    });
  }

  function handleMapPick(details: PickedPointDetails) {
    setGeoHint("");
    setDraft(current => ({
      ...current,
      name: details.name && !details.name.startsWith("地图选点") ? details.name : current.name,
      address: details.address || current.address,
      latitude: details.latitude,
      longitude: details.longitude,
      locationSource: "MAP_SELECTED",
      coordinateSystem: details.coordinateSystem || "WGS84",
    }));
  }

  function triggerAddressSearchOnMap() {
    const q = draft.address.trim() || draft.name.trim();
    if (!q) {
      setGeoHint("请先输入目的地名称或具体地址再点击查询。");
      return;
    }
    setGeoHint("");
    setExternalSearch({ query: q, nonce: Date.now() });
  }

  function applyCandidate(candidate: GeocodingCandidate, useDisplayAddress: boolean) {
    setGeoHint("");
    setDraft(current => ({
      ...current,
      name: useDisplayAddress || !current.name.trim() ? candidate.name : current.name,
      address: useDisplayAddress || !current.address.trim() ? candidate.displayAddress : current.address,
      latitude: candidate.latitude,
      longitude: candidate.longitude,
      locationSource: "ADDRESS_CONFIRMED",
      coordinateSystem: candidate.coordinateSystem,
    }));
  }

  function handleZeroResultFallback() {
    setDraft(current => ({
      ...current,
      latitude: "",
      longitude: "",
      locationSource: "LOCATION_FALLBACK",
      coordinateSystem: "WGS84",
    }));
  }

  function costChange(index: number, key: keyof Cost, value: string) {
    setCosts(current => current.map((cost, i) => (i === index ? { ...cost, [key]: value } : cost)));
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if ((!draft.latitude || !draft.longitude) && (draft.latitude || draft.longitude)) {
      setError("纬度和经度必须成对填写。");
      return;
    }
    if (!draft.address.trim() && !draft.latitude) {
      setError("请填写具体地址，或在右侧地图选点 / 填写经纬度。");
      return;
    }
    void submit(async () => {
      const hasCoords = Boolean(draft.latitude.trim() && draft.longitude.trim());
      const body = {
        ...draft,
        latitude: hasCoords ? draft.latitude.trim() : null,
        longitude: hasCoords ? draft.longitude.trim() : null,
        locationSource: hasCoords ? draft.locationSource : "LOCATION_FALLBACK",
        coordinateSystem: hasCoords ? draft.coordinateSystem : "WGS84",
        costs,
        ...(destination ? { expectedVersion: destination.version } : {}),
      };
      saved(await api<Destination>(destination ? `/destinations/${destination.id}` : "/destinations", destination ? "PATCH" : "POST", body));
    });
  }

  const effectiveSource: LocationSource = draft.latitude.trim() && draft.longitude.trim() ? draft.locationSource : "LOCATION_FALLBACK";
  const effectivePrecision = effectiveSource === "MAP_SELECTED" || effectiveSource === "ADDRESS_CONFIRMED" ? "EXACT" : "APPROXIMATE";
  const statusBadge = locationSourceBadge(effectiveSource, effectivePrecision, draft.coordinateSystem);

  return (
    <form onSubmit={save} className="destination-workbench">
      <div className="workbench-form-col">
        <div className="form-grid">
          <Field label="目的地名称 *">
            <input
              required
              value={draft.name}
              onChange={e => change("name", e.target.value)}
              placeholder="一家想去的小店，或一处风景"
            />
          </Field>
          <Field label="类型 *">
            <select value={draft.category} onChange={e => change("category", e.target.value)}>
              {CATEGORIES.map(category => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </Field>
        </div>

        <div className="form-grid">
          <Field label="国家 + 城市（地区） *">
            <select
              required
              value={draft.locationId}
              onChange={e => {
                const location = locations.find(l => l.id === e.target.value);
                setDraft(current => ({
                  ...current,
                  locationId: e.target.value,
                  timeZone: location?.timeZone || current.timeZone,
                }));
              }}
            >
              <option value="" disabled>
                请选择地点
              </option>
              {locations.map(l => (
                <option value={l.id} key={l.id}>
                  {locationName(l)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="目的地时区">
            <input
              required
              value={draft.timeZone}
              onChange={e => change("timeZone", e.target.value)}
              placeholder="Asia/Shanghai"
            />
          </Field>
        </div>

        <CustomLocationCreator
          onCreated={newLoc => {
            onLocationCreated?.(newLoc);
            setDraft(current => ({
              ...current,
              locationId: newLoc.id,
              timeZone: newLoc.timeZone || current.timeZone,
            }));
          }}
        />

        <Field label="具体地址" hint="输入地址或店名后可在右侧地图定位确认，若无结果自动回退至城市中心坐标。">
          <div className="address-search-row">
            <input
              value={draft.address}
              onChange={e => change("address", e.target.value)}
              placeholder="输入街道、门牌号或地标名称…"
            />
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={triggerAddressSearchOnMap}
            >
              🔍 查询地图坐标
            </button>
          </div>
        </Field>
        {geoHint && <p className="notice">{geoHint}</p>}

        <div className="form-grid">
          <Field label="营业时间">
            <textarea
              rows={2}
              value={draft.openingHours}
              onChange={e => change("openingHours", e.target.value)}
              placeholder="每日 10:00–18:00，周一定休"
            />
          </Field>
          <Field label="目标商品 / 详情">
            <textarea
              rows={2}
              value={draft.productDetails}
              onChange={e => change("productDetails", e.target.value)}
              placeholder="想买什么、有什么值得留意…"
            />
          </Field>
        </div>

        <div className="workbench-costs">
          <div className="section-heading">
            <h3>
              预计费用 <small className="muted">（原币种保存，不跨币种加总）</small>
            </h3>
            <button
              type="button"
              className="secondary"
              onClick={() => setCosts(current => [...current, { label: "", amount: "", currency: "CNY" }])}
            >
              ＋ 添加费用
            </button>
          </div>
          {costs.map((cost, index) => (
            <div className="cost-row" key={index}>
              <Field label="项目">
                <input required value={cost.label} onChange={e => costChange(index, "label", e.target.value)} />
              </Field>
              <Field label="金额">
                <input
                  required
                  inputMode="decimal"
                  pattern={amountPattern}
                  value={cost.amount}
                  onChange={e => costChange(index, "amount", e.target.value)}
                  placeholder="0.00"
                />
              </Field>
              <Field label="币种">
                <CurrencyInput value={cost.currency} onChange={value => costChange(index, "currency", value)} />
              </Field>
              <button
                type="button"
                className="icon-button"
                aria-label={`移除费用${index + 1}`}
                onClick={() => setCosts(current => current.filter((_, i) => i !== index))}
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <div className="workbench-submit-bar">
          <div className="actions" style={{ margin: 0 }}>
            <label className="check">
              <input
                type="checkbox"
                checked={draft.isVisited}
                onChange={e => change("isVisited", e.target.checked)}
              />
              已打卡
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={draft.isArchived}
                onChange={e => change("isArchived", e.target.checked)}
              />
              已归档
            </label>
          </div>
          <div className="workbench-submit-actions">
            <FormFeedback busy={busy} error={error} />
          </div>
        </div>
      </div>

      <div className="workbench-map-col">
        <MapPicker
          latitude={draft.latitude}
          longitude={draft.longitude}
          locationId={draft.locationId}
          defaultQuery={draft.address || draft.name}
          externalSearchTrigger={externalSearch}
          fallbackCenter={{
            latitude: currentLocation?.latitude || "31.2304",
            longitude: currentLocation?.longitude || "121.4737",
          }}
          onPick={handleMapPick}
          onPickCandidate={(cand, adopt) => applyCandidate(cand, adopt)}
          onZeroResultFallback={handleZeroResultFallback}
        />

        <div className="workbench-coord-bar">
          <div className="badges" style={{ margin: 0 }}>
            <span className={`badge ${statusBadge.isExact ? "" : "archive"}`}>定位状态：{statusBadge.label}</span>
            {draft.latitude.trim() && (
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  setDraft(current => ({
                    ...current,
                    latitude: "",
                    longitude: "",
                    locationSource: "LOCATION_FALLBACK",
                    coordinateSystem: "WGS84",
                  }))
                }
              >
                清除坐标并改用城市中心回退
              </button>
            )}
          </div>
          <div className="form-grid">
            <Field label="纬度（可选）">
              <input
                inputMode="decimal"
                type="number"
                step="any"
                min="-90"
                max="90"
                value={draft.latitude}
                onChange={e => changeManualCoordinate("latitude", e.target.value)}
                placeholder={currentLocation ? `回退 ${currentLocation.latitude}` : ""}
              />
            </Field>
            <Field label="经度（可选）">
              <input
                inputMode="decimal"
                type="number"
                step="any"
                min="-180"
                max="180"
                value={draft.longitude}
                onChange={e => changeManualCoordinate("longitude", e.target.value)}
                placeholder={currentLocation ? `回退 ${currentLocation.longitude}` : ""}
              />
            </Field>
          </div>
        </div>
      </div>
    </form>
  );
}
