import test from 'node:test';
import assert from 'node:assert/strict';
import { AppError, position, resolveLocationMeta } from '../src/lib/domain.ts';
import {
  buildScopedQuery,
  clearGeocodingCache,
  inferTimeZone,
  normalizeJapaneseQuery,
  parseAmapResults,
  parseNominatimResults,
  parsePhotonResults,
  reverseGeocodePoint,
  searchAddressCandidates,
  searchLocationCandidates,
  selectProvider,
} from '../src/lib/geocoding.ts';
import type { TravelLocation } from '../src/lib/types.ts';

const tokyo: TravelLocation = {
  id: 'jp-tokyo',
  country: '日本',
  city: '东京',
  district: null,
  parentId: null,
  timeZone: 'Asia/Tokyo',
  latitude: '35.6762',
  longitude: '139.6503',
};

const qingpu: TravelLocation = {
  id: 'cn-shanghai-qingpu',
  country: '中国',
  city: '上海',
  district: '青浦',
  parentId: 'cn-shanghai',
  timeZone: 'Asia/Shanghai',
  latitude: '31.1506',
  longitude: '121.1242',
};

test('resolveLocationMeta distinguishes MAP_SELECTED, ADDRESS_CONFIRMED, LOCATION_FALLBACK, and MANUAL', () => {
  const fallbackPoint = position(null, null, tokyo);
  assert.deepEqual(resolveLocationMeta(fallbackPoint, 'MAP_SELECTED', 'GCJ02'), {
    latitude: '35.6762',
    longitude: '139.6503',
    locationSource: 'LOCATION_FALLBACK',
    locationPrecision: 'APPROXIMATE',
    coordinateSystem: 'WGS84',
  });

  const exactPoint = position('35.658581', '139.745433', tokyo);
  assert.deepEqual(resolveLocationMeta(exactPoint, 'MAP_SELECTED', 'WGS84'), {
    latitude: '35.658581',
    longitude: '139.745433',
    locationSource: 'MAP_SELECTED',
    locationPrecision: 'EXACT',
    coordinateSystem: 'WGS84',
  });

  assert.deepEqual(resolveLocationMeta(exactPoint, 'ADDRESS_CONFIRMED', 'GCJ02'), {
    latitude: '35.658581',
    longitude: '139.745433',
    locationSource: 'ADDRESS_CONFIRMED',
    locationPrecision: 'EXACT',
    coordinateSystem: 'GCJ02',
  });

  assert.deepEqual(resolveLocationMeta(exactPoint, 'MANUAL', undefined), {
    latitude: '35.658581',
    longitude: '139.745433',
    locationSource: 'MANUAL',
    locationPrecision: 'APPROXIMATE',
    coordinateSystem: 'UNVERIFIED',
  });

  assert.throws(() => resolveLocationMeta(exactPoint, 'INVALID_SOURCE', 'WGS84'));
  assert.throws(() => resolveLocationMeta(exactPoint, 'MAP_SELECTED', 'BD09'));
});

test('selectProvider defaults to key-free NOMINATIM and switches to AMAP for China when AMAP_WEB_KEY is configured', () => {
  assert.equal(selectProvider(qingpu, {}), 'NOMINATIM');
  assert.equal(selectProvider(tokyo, { AMAP_WEB_KEY: 'test-key' }), 'NOMINATIM');
  assert.equal(selectProvider(qingpu, { AMAP_WEB_KEY: 'test-key' }), 'AMAP');
  assert.equal(selectProvider(qingpu, { AMAP_WEB_KEY: 'test-key', GEOCODING_PROVIDER: 'nominatim' }), 'NOMINATIM');
});

test('buildScopedQuery prepends location context unless already present', () => {
  assert.equal(buildScopedQuery('浅草寺', tokyo), '日本 东京 浅草寺');
  assert.equal(buildScopedQuery('东京浅草寺', tokyo), '东京浅草寺');
  assert.equal(buildScopedQuery('朱家角古镇', qingpu), '中国 上海 青浦 朱家角古镇');
  assert.equal(normalizeJapaneseQuery('一兰拉面'), '一蘭');
  assert.equal(normalizeJapaneseQuery('东京塔'), '東京タワー');
  assert.equal(normalizeJapaneseQuery('银座'), '銀座');
});

test('parseNominatimResults and parseAmapResults normalize coordinates and coordinateSystem', () => {
  const nom = parseNominatimResults([
    { place_id: 101, name: '浅草寺', display_name: '浅草寺, 台东区, 东京都, 日本', lat: '35.7147651', lon: '139.7966553' },
  ]);
  assert.equal(nom.length, 1);
  assert.equal(nom[0].coordinateSystem, 'WGS84');
  assert.equal(nom[0].latitude, '35.714765');
  assert.equal(nom[0].longitude, '139.796655');

  const amap = parseAmapResults({
    status: '1',
    pois: [{ id: 'B001', name: '朱家角古镇', pname: '上海市', cityname: '上海市', adname: '青浦区', address: '课植园路555号', location: '121.053200,31.109500' }],
  });
  assert.equal(amap.length, 1);
  assert.equal(amap[0].coordinateSystem, 'GCJ02');
  assert.equal(amap[0].latitude, '31.1095');
  assert.equal(amap[0].longitude, '121.0532');

  const photon = parsePhotonResults({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [139.7969122, 35.7163063] },
        properties: { osm_id: 999, name: '浅草寺', country: '日本', city: '東京都', district: '台東区' },
      },
    ],
  });
  assert.equal(photon.length, 1);
  assert.equal(photon[0].coordinateSystem, 'WGS84');
  assert.equal(photon[0].latitude, '35.716306');
  assert.equal(photon[0].longitude, '139.796912');
});

test('searchAddressCandidates supports candidates, zero-result fallback, and 503 failure distinction', async () => {
  clearGeocodingCache();
  let calls = 0;
  const mockFetch: typeof fetch = async () => {
    calls++;
    return new Response(
      JSON.stringify([
        { place_id: 1, name: '东京塔', display_name: '东京塔, 港区, 东京', lat: '35.658581', lon: '139.745433' },
      ]),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const hit1 = await searchAddressCandidates('东京塔', tokyo, { fetchImpl: mockFetch, env: {}, minIntervalMs: 0 });
  const hit2 = await searchAddressCandidates('东京塔', tokyo, { fetchImpl: mockFetch, env: {}, minIntervalMs: 0 });
  assert.equal(calls, 1, 'identical query should hit cache');
  assert.equal(hit1.candidates.length, 1);
  assert.equal(hit2.candidates[0].name, '东京塔');
  assert.equal(hit1.fallbackLocation?.latitude, '35.6762');

  const emptyFetch: typeof fetch = async () =>
    new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const emptyRes = await searchAddressCandidates('不存在的测试地址XYZ', qingpu, {
    fetchImpl: emptyFetch,
    env: {},
    minIntervalMs: 0,
  });
  assert.equal(emptyRes.candidates.length, 0);
  assert.equal(emptyRes.fallbackLocation?.id, 'cn-shanghai-qingpu');

  const failFetch: typeof fetch = async () => new Response('Rate limited', { status: 429 });
  await assert.rejects(
    () => searchAddressCandidates('报错测试地址', tokyo, { fetchImpl: failFetch, env: {}, minIntervalMs: 0 }),
    (err: unknown) => err instanceof AppError && err.status === 503 && err.code === 'GEOCODING_UNAVAILABLE'
  );
});

test('reverseGeocodePoint resolves clicked coordinates to place name and address', async () => {
  clearGeocodingCache();
  const mockReverseFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [139.7135, 35.7318] },
            properties: {
              osm_id: 236667138,
              name: '明治通り',
              locality: '東池袋一丁目',
              district: '豊島区',
              city: '東京都',
              country: '日本',
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  const rev = await reverseGeocodePoint('35.7318', '139.7135', tokyo, {
    fetchImpl: mockReverseFetch,
    env: {},
    minIntervalMs: 0,
  });
  assert.equal(rev.name, '明治通り');
  assert.ok(rev.displayAddress.includes('東池袋一丁目'));
  assert.equal(rev.latitude, '35.7318');
  assert.equal(rev.longitude, '139.7135');
});

test('searchLocationCandidates returns map-confirmed administrative candidates with inferred timeZone', async () => {
  clearGeocodingCache();
  assert.equal(inferTimeZone('日本', 139.5), 'Asia/Tokyo');
  assert.equal(inferTimeZone('中国', 104.06), 'Asia/Shanghai');
  assert.equal(inferTimeZone('法国', 2.35), 'Europe/Paris');

  const mockLocFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [139.5467, 35.3192] },
            properties: {
              osm_id: 556677,
              name: '鎌倉市',
              state: '神奈川県',
              country: '日本',
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  const candidates = await searchLocationCandidates(
    { country: '日本', city: '镰仓' },
    { fetchImpl: mockLocFetch, env: {}, minIntervalMs: 0 }
  );
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].country, '日本');
  assert.equal(candidates[0].city, '镰仓');
  assert.equal(candidates[0].district, null);
  assert.equal(candidates[0].timeZone, 'Asia/Tokyo');
  assert.equal(candidates[0].latitude, '35.3192');
  assert.equal(candidates[0].longitude, '139.5467');
  assert.equal(candidates[0].providerPlaceId, 'NOMINATIM:556677');
});
