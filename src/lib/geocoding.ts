import { AppError, requiredText } from './domain.ts';
import type { GeocodingCandidate, GeocodingSearchResult, LocationCandidate, TravelLocation } from './types.ts';

type FetchLike = typeof fetch;

interface CacheEntry {
  expiresAt: number;
  result: GeocodingSearchResult;
}

const cache = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 500;
const CACHE_TTL_MS = 15 * 60 * 1000;
let nextNominatimSlot = 0;

function formatCoord(value: unknown, maxAbs: number): string | null {
  const num = Number(value);
  if (!Number.isFinite(num) || Math.abs(num) > maxAbs) return null;
  return num.toFixed(6).replace(/\.?0+$/, '');
}

const JP_PHRASE_MAP: ReadonlyArray<readonly [string, string]> = [
  ['东京塔', '東京タワー'],
  ['东京铁塔', '東京タワー'],
  ['晴空塔', '東京スカイツリー'],
  ['天空树', '東京スカイツリー'],
  ['一兰拉面', '一蘭'],
  ['一兰', '一蘭'],
  ['银座', '銀座'],
  ['涩谷', '渋谷'],
  ['涉谷', '渋谷'],
  ['筑地', '築地'],
  ['秋叶原', '秋葉原'],
  ['镰仓', '鎌倉'],
  ['横滨', '横浜'],
  ['神户', '神戸'],
  ['福冈', '福岡'],
  ['冲绳', '沖縄'],
  ['轻井泽', '軽井沢'],
  ['岚山', '嵐山'],
  ['心斋桥', '心斎橋'],
  ['道顿崛', '道頓堀'],
  ['道顿堀', '道頓堀'],
  ['难波', '難波'],
  ['函馆', '函館'],
  ['伏见稻荷', '伏見稲荷'],
  ['东京站', '東京駅'],
  ['京都站', '京都駅'],
  ['新宿站', '新宿駅'],
  ['涩谷站', '渋谷駅'],
  ['梅田站', '梅田駅'],
  ['拉面', 'ラーメン'],
  ['烤肉', '焼肉'],
];

const JP_CHAR_MAP: ReadonlyArray<readonly [string, string]> = [
  ['东', '東'],
  ['兰', '蘭'],
  ['银', '銀'],
  ['涩', '渋'],
  ['筑', '築'],
  ['叶', '葉'],
  ['岚', '嵐'],
  ['斋', '斎'],
  ['难', '難'],
  ['馆', '館'],
  ['驿', '駅'],
  ['泽', '沢'],
  ['樱', '桜'],
  ['鸟', '鳥'],
  ['关', '関'],
  ['稻', '稲'],
  ['见', '見'],
  ['桥', '橋'],
  ['门', '門'],
  ['浅', '浅'],
];

export function normalizeJapaneseQuery(rawQuery: string): string {
  let out = rawQuery.trim();
  for (const [cn, jp] of JP_PHRASE_MAP) {
    out = out.replaceAll(cn, jp);
  }
  for (const [cn, jp] of JP_CHAR_MAP) {
    out = out.replaceAll(cn, jp);
  }
  return out;
}

export function buildScopedQuery(rawQuery: string, location?: TravelLocation): string {
  const q = requiredText(rawQuery, 300);
  if (!location) return q;
  if (q.includes(location.city) || (location.district && q.includes(location.district))) {
    return q;
  }
  const prefix = [location.country, location.city, location.district].filter(Boolean).join(' ');
  return `${prefix} ${q}`;
}

export function selectProvider(location?: TravelLocation, env: Record<string, string | undefined> = process.env): 'NOMINATIM' | 'AMAP' {
  const amapKey = env.AMAP_WEB_KEY?.trim();
  if (!amapKey) return 'NOMINATIM';
  const forced = env.GEOCODING_PROVIDER?.trim().toLowerCase();
  if (forced === 'nominatim') return 'NOMINATIM';
  if (forced === 'amap') return 'AMAP';
  return location?.country === '中国' ? 'AMAP' : 'NOMINATIM';
}

export function parsePhotonResults(payload: unknown): GeocodingCandidate[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError('地址检索响应格式无效，请稍后重试', 503, 'GEOCODING_UNAVAILABLE');
  }
  const rec = payload as Record<string, unknown>;
  if (!Array.isArray(rec.features)) {
    throw new AppError('地址检索响应格式无效，请稍后重试', 503, 'GEOCODING_UNAVAILABLE');
  }
  const results: GeocodingCandidate[] = [];
  for (const item of rec.features.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const feat = item as Record<string, unknown>;
    const geom = feat.geometry as Record<string, unknown> | undefined;
    const props = (feat.properties as Record<string, unknown> | undefined) ?? {};
    const coords = Array.isArray(geom?.coordinates) ? geom.coordinates : [];
    const lon = formatCoord(coords[0], 180);
    const lat = formatCoord(coords[1], 90);
    if (!lat || !lon) continue;
    const rawName = typeof props.name === 'string' && props.name.trim() ? props.name.trim() : '';
    const parts = [props.country, props.state, props.city, props.district, props.locality, props.street, props.housenumber, rawName]
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .map(p => p.trim());
    const display = Array.from(new Set(parts)).join(' ') || rawName || `${lat}, ${lon}`;
    const fallbackName = [props.locality, props.street, props.district, props.city].find(
      (p): p is string => typeof p === 'string' && p.trim().length > 0
    );
    const id = String(props.osm_id ?? `${lat},${lon}`);
    results.push({
      id,
      name: rawName || fallbackName?.trim() || display,
      displayAddress: display,
      latitude: lat,
      longitude: lon,
      coordinateSystem: 'WGS84',
      provider: 'NOMINATIM',
    });
  }
  return results;
}

export function parseNominatimResults(payload: unknown): GeocodingCandidate[] {
  if (payload && typeof payload === 'object' && !Array.isArray(payload) && 'features' in payload) {
    return parsePhotonResults(payload);
  }
  if (!Array.isArray(payload)) {
    throw new AppError('地址检索响应格式无效，请稍后重试', 503, 'GEOCODING_UNAVAILABLE');
  }
  const results: GeocodingCandidate[] = [];
  for (const item of payload.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const lat = formatCoord(rec.lat, 90);
    const lon = formatCoord(rec.lon, 180);
    const display = typeof rec.display_name === 'string' ? rec.display_name.trim() : '';
    if (!lat || !lon || !display) continue;
    const rawName = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : display.split(',')[0].trim();
    const id = String(rec.place_id ?? `${lat},${lon}`);
    results.push({
      id,
      name: rawName || display,
      displayAddress: display,
      latitude: lat,
      longitude: lon,
      coordinateSystem: 'WGS84',
      provider: 'NOMINATIM',
    });
  }
  return results;
}

export function parseAmapResults(payload: unknown): GeocodingCandidate[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError('高德地址检索响应格式无效，请稍后重试', 503, 'GEOCODING_UNAVAILABLE');
  }
  const rec = payload as Record<string, unknown>;
  if (rec.status !== '1') {
    throw new AppError('高德地址检索服务返回错误，请检查配置或稍后重试', 503, 'GEOCODING_UNAVAILABLE');
  }
  if (!Array.isArray(rec.pois)) return [];
  const results: GeocodingCandidate[] = [];
  for (const item of rec.pois.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const poi = item as Record<string, unknown>;
    const locStr = typeof poi.location === 'string' ? poi.location : '';
    const [rawLon, rawLat] = locStr.split(',');
    const lat = formatCoord(rawLat, 90);
    const lon = formatCoord(rawLon, 180);
    const name = typeof poi.name === 'string' ? poi.name.trim() : '';
    if (!lat || !lon || !name) continue;
    const parts = [poi.pname, poi.cityname, poi.adname, poi.address, name]
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .map(p => p.trim());
    const displayAddress = Array.from(new Set(parts)).join(' ');
    results.push({
      id: String(poi.id ?? `${lat},${lon}`),
      name,
      displayAddress: displayAddress || name,
      latitude: lat,
      longitude: lon,
      coordinateSystem: 'GCJ02',
      provider: 'AMAP',
    });
  }
  return results;
}

async function waitNominatimRateLimit(minIntervalMs: number): Promise<void> {
  if (minIntervalMs <= 0) return;
  const now = Date.now();
  const waitMs = Math.max(0, nextNominatimSlot - now);
  nextNominatimSlot = Math.max(now, nextNominatimSlot) + minIntervalMs;
  if (waitMs > 0) {
    await new Promise(resolve => setTimeout(resolve, waitMs));
  }
}

export function clearGeocodingCache(): void {
  cache.clear();
  nextNominatimSlot = 0;
}

function buildPhotonUrl(q: string, location?: TravelLocation, useBbox = true): string {
  const photon = new URL('https://photon.komoot.io/api/');
  photon.searchParams.set('q', q);
  photon.searchParams.set('limit', '8');
  if (location?.latitude && location?.longitude) {
    const lat = Number(location.latitude);
    const lon = Number(location.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      photon.searchParams.set('lat', location.latitude);
      photon.searchParams.set('lon', location.longitude);
      if (useBbox) {
        const span = location.district ? 0.55 : 0.95;
        photon.searchParams.set('bbox', [lon - span, lat - span, lon + span, lat + span].map(n => n.toFixed(4)).join(','));
      }
    }
  }
  return photon.toString();
}

export async function searchAddressCandidates(
  rawQuery: string,
  location?: TravelLocation,
  options?: {
    fetchImpl?: FetchLike;
    env?: Record<string, string | undefined>;
    minIntervalMs?: number;
  }
): Promise<GeocodingSearchResult> {
  const query = requiredText(rawQuery, 300);
  const env = options?.env ?? process.env;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const minIntervalMs = options?.minIntervalMs ?? 1100;
  const provider = selectProvider(location, env);
  const cacheKey = `${provider}:${location?.id ?? ''}:${query.toLowerCase()}`;
  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return hit.result;
  }

  const fallbackLocation = location
    ? {
        id: location.id,
        latitude: location.latitude,
        longitude: location.longitude,
        coordinateSystem: 'WGS84' as const,
      }
    : undefined;

  let candidates: GeocodingCandidate[];
  try {
    if (provider === 'AMAP') {
      const amapKey = env.AMAP_WEB_KEY!.trim();
      const baseUrl = env.AMAP_SEARCH_URL?.trim() || 'https://restapi.amap.com/v3/place/text';
      const url = new URL(baseUrl);
      url.searchParams.set('key', amapKey);
      url.searchParams.set('keywords', query);
      if (location?.district || location?.city) {
        url.searchParams.set('city', location.district || location.city);
      }
      url.searchParams.set('offset', '8');
      url.searchParams.set('page', '1');
      const res = await fetchImpl(url.toString(), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        throw new AppError('高德地址检索服务暂不可用，请稍后重试', 503, 'GEOCODING_UNAVAILABLE');
      }
      candidates = parseAmapResults(await res.json());
    } else {
      await waitNominatimRateLimit(minIntervalMs);
      const scopedQuery = buildScopedQuery(query, location);
      const userAgent = env.GEOCODING_USER_AGENT?.trim() || 'YumeiroTrain/0.1 (Personal Travel Planner; LAN self-hosted)';
      const customUrl = env.NOMINATIM_URL?.trim();
      const endpoints: string[] = [];
      if (customUrl) {
        const u = new URL(customUrl);
        u.searchParams.set('q', scopedQuery);
        u.searchParams.set('format', 'jsonv2');
        u.searchParams.set('limit', '8');
        endpoints.push(u.toString());
      } else {
        const jpVariant = !location || location.country === '日本' ? normalizeJapaneseQuery(query) : query;
        endpoints.push(buildPhotonUrl(query, location, true));
        if (jpVariant !== query) {
          endpoints.push(buildPhotonUrl(jpVariant, location, true));
        }
        if (location) {
          endpoints.push(buildPhotonUrl(scopedQuery, location, false));
        }
        const nom = new URL('https://nominatim.openstreetmap.org/search');
        nom.searchParams.set('q', scopedQuery);
        nom.searchParams.set('format', 'jsonv2');
        nom.searchParams.set('limit', '8');
        nom.searchParams.set('addressdetails', '1');
        endpoints.push(nom.toString());
      }

      let lastErr: unknown = null;
      let resolved: GeocodingCandidate[] | null = null;
      for (const endpoint of endpoints) {
        try {
          const res = await fetchImpl(endpoint, {
            headers: {
              Accept: 'application/json',
              'Accept-Language': 'zh-CN,zh;q=0.9,ja;q=0.8,en;q=0.7',
              'User-Agent': userAgent,
            },
            signal: AbortSignal.timeout(6000),
          });
          if (!res.ok) {
            throw new AppError('地址检索服务暂不可用或请求受限，请稍后重试', 503, 'GEOCODING_UNAVAILABLE');
          }
          const parsed = parseNominatimResults(await res.json());
          resolved = parsed;
          if (parsed.length > 0 || options?.fetchImpl) {
            break;
          }
        } catch (err) {
          lastErr = err;
        }
      }
      if (!resolved) {
        throw lastErr ?? new AppError('地址检索服务暂不可用，请稍后重试', 503, 'GEOCODING_UNAVAILABLE');
      }
      candidates = resolved;
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('地址检索服务连接失败或超时，请稍后重试，或直接在地图选点 / 使用地点代表坐标回退保存', 503, 'GEOCODING_UNAVAILABLE');
  }

  const result: GeocodingSearchResult = {
    query,
    provider,
    candidates,
    fallbackLocation,
  };

  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, result });
  return result;
}

export async function reverseGeocodePoint(
  rawLat: unknown,
  rawLon: unknown,
  location?: TravelLocation,
  options?: {
    fetchImpl?: FetchLike;
    env?: Record<string, string | undefined>;
    minIntervalMs?: number;
  }
): Promise<GeocodingCandidate> {
  const lat = formatCoord(rawLat, 90);
  const lon = formatCoord(rawLon, 180);
  if (!lat || !lon) {
    throw new AppError('无效经纬度', 422, 'VALIDATION');
  }
  const env = options?.env ?? process.env;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const minIntervalMs = options?.minIntervalMs ?? 500;
  const provider = selectProvider(location, env);
  const cacheKey = `REV:${provider}:${lat}:${lon}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now() && hit.result.candidates[0]) {
    return hit.result.candidates[0];
  }

  let candidate: GeocodingCandidate | null = null;
  try {
    if (provider === 'AMAP') {
      const amapKey = env.AMAP_WEB_KEY!.trim();
      const url = new URL(env.AMAP_REGEO_URL?.trim() || 'https://restapi.amap.com/v3/geocode/regeo');
      url.searchParams.set('key', amapKey);
      url.searchParams.set('location', `${lon},${lat}`);
      url.searchParams.set('extensions', 'base');
      const res = await fetchImpl(url.toString(), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const data = (await res.json()) as Record<string, unknown>;
        const regeo = data?.regeocode as Record<string, unknown> | undefined;
        const formatted = typeof regeo?.formatted_address === 'string' ? regeo.formatted_address.trim() : '';
        if (formatted) {
          candidate = {
            id: `regeo-${lat},${lon}`,
            name: formatted,
            displayAddress: formatted,
            latitude: lat,
            longitude: lon,
            coordinateSystem: 'GCJ02',
            provider: 'AMAP',
          };
        }
      }
    } else {
      await waitNominatimRateLimit(minIntervalMs);
      const userAgent = env.GEOCODING_USER_AGENT?.trim() || 'YumeiroTrain/0.1 (Personal Travel Planner; LAN self-hosted)';
      const photonUrl = `https://photon.komoot.io/reverse?lon=${encodeURIComponent(lon)}&lat=${encodeURIComponent(lat)}&limit=1`;
      const nomUrl = `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&format=jsonv2`;
      for (const endpoint of [photonUrl, nomUrl]) {
        try {
          const res = await fetchImpl(endpoint, {
            headers: {
              Accept: 'application/json',
              'Accept-Language': 'zh-CN,zh;q=0.9,ja;q=0.8,en;q=0.7',
              'User-Agent': userAgent,
            },
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok) continue;
          const payload = (await res.json()) as Record<string, unknown>;
          if (Array.isArray(payload?.features)) {
            const parsed = parsePhotonResults(payload);
            if (parsed[0]) {
              candidate = { ...parsed[0], latitude: lat, longitude: lon };
              break;
            }
          } else if (typeof payload?.display_name === 'string' && payload.display_name.trim()) {
            const display = payload.display_name.trim();
            const rawName = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : display.split(',')[0].trim();
            candidate = {
              id: String(payload.place_id ?? `${lat},${lon}`),
              name: rawName || display,
              displayAddress: display,
              latitude: lat,
              longitude: lon,
              coordinateSystem: 'WGS84',
              provider: 'NOMINATIM',
            };
            break;
          }
        } catch {
          // Try next endpoint or fall back to coordinate label
        }
      }
    }
  } catch {
    // Graceful fallback to coordinate label below
  }

  const finalCandidate: GeocodingCandidate = candidate ?? {
    id: `point-${lat},${lon}`,
    name: `地图选点 (${lat}, ${lon})`,
    displayAddress: `${lat}, ${lon}`,
    latitude: lat,
    longitude: lon,
    coordinateSystem: provider === 'AMAP' ? 'GCJ02' : 'WGS84',
    provider,
  };

  cache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    result: { query: `${lat},${lon}`, provider, candidates: [finalCandidate] },
  });
  return finalCandidate;
}

export function inferTimeZone(country: string, lon: number): string {
  const c = country.trim().toLowerCase();
  if (c.includes('日本') || c.includes('japan')) return 'Asia/Tokyo';
  if (c.includes('中国') || c.includes('china')) return 'Asia/Shanghai';
  if (c.includes('韩国') || c.includes('korea')) return 'Asia/Seoul';
  if (c.includes('新加坡') || c.includes('singapore')) return 'Asia/Singapore';
  if (c.includes('泰国') || c.includes('thailand')) return 'Asia/Bangkok';
  if (c.includes('英国') || c.includes('united kingdom') || c.includes('uk')) return 'Europe/London';
  if (c.includes('法国') || c.includes('france')) return 'Europe/Paris';
  if (c.includes('德国') || c.includes('germany')) return 'Europe/Berlin';
  if (c.includes('意大利') || c.includes('italy')) return 'Europe/Rome';
  if (c.includes('瑞士') || c.includes('switzerland')) return 'Europe/Zurich';
  if (c.includes('西班牙') || c.includes('spain')) return 'Europe/Madrid';
  if (c.includes('澳大利亚') || c.includes('australia')) return 'Australia/Sydney';
  if (c.includes('美国') || c.includes('united states') || c.includes('usa')) {
    if (lon < -112) return 'America/Los_Angeles';
    if (lon < -87) return 'America/Chicago';
    return 'America/New_York';
  }
  return 'Asia/Shanghai';
}

export async function searchLocationCandidates(
  input: { country?: string; city?: string; district?: string; q?: string },
  options?: {
    fetchImpl?: FetchLike;
    env?: Record<string, string | undefined>;
    minIntervalMs?: number;
  }
): Promise<LocationCandidate[]> {
  const countryInput = input.country?.trim() ?? '';
  const cityInput = input.city?.trim() ?? '';
  const districtInput = input.district?.trim() ?? '';
  const combined = [countryInput, cityInput, districtInput].filter(Boolean).join(' ') || (input.q?.trim() ?? '');
  const query = requiredText(combined, 200);

  const syntheticLocation: TravelLocation | undefined = countryInput
    ? {
        id: 'search',
        country: countryInput,
        city: cityInput || countryInput,
        district: districtInput || null,
        parentId: null,
        timeZone: inferTimeZone(countryInput, 120),
        latitude: '',
        longitude: '',
      }
    : undefined;

  const searchRes = await searchAddressCandidates(query, syntheticLocation, options);
  const seen = new Set<string>();
  const list: LocationCandidate[] = [];

  for (const cand of searchRes.candidates) {
    const country = countryInput || cand.displayAddress.split(/\s+/)[0] || '未知国家';
    const city = cityInput || cand.name;
    const district = districtInput ? districtInput : null;
    const dedupeKey = `${country}:${city}:${district ?? ''}:${cand.latitude.slice(0, 5)}:${cand.longitude.slice(0, 5)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    list.push({
      providerPlaceId: `${cand.provider}:${cand.id}`,
      country,
      city,
      district,
      displayName: cand.displayAddress,
      latitude: cand.latitude,
      longitude: cand.longitude,
      timeZone: inferTimeZone(country, Number(cand.longitude) || 120),
      provider: cand.provider,
    });
  }
  return list;
}
