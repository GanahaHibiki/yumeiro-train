import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { db, transaction } from './db';
import { AppError, requiredText, text, timeZone, date, costs, checkDates, checkVersion, minutes, money, itemFields, sameSet, checkLegConfirmation, sortPlans, position, resolveLocationMeta } from './domain';
import type { Destination, TravelLocation, TripPlan, PlanItem } from './types';
import { CATEGORIES } from './types';
export async function locations(): Promise<TravelLocation[]> { return (await db().query('SELECT data FROM locations ORDER BY id')).rows.map(r => r.data); }
async function location(id: unknown, c: PoolClient | ReturnType<typeof db>) { const result = await c.query('SELECT data FROM locations WHERE id=$1', [requiredText(id)]); if (!result.rows[0]) throw new AppError('请选择或先输入确认一个旅行地点'); return result.rows[0].data as TravelLocation; }
export async function saveLocation(b: Record<string, unknown>): Promise<TravelLocation> {
  const country = requiredText(b.country, 60);
  const city = requiredText(b.city, 60);
  const district = b.district === null || b.district === undefined || b.district === '' ? null : requiredText(b.district, 60);
  const providerPlaceId = requiredText(b.providerPlaceId, 120);
  const provider = b.provider === 'AMAP' ? 'AMAP' : 'NOMINATIM';
  if (b.latitude === null || b.latitude === undefined || b.latitude === '' || b.longitude === null || b.longitude === undefined || b.longitude === '') {
    throw new AppError('请先查询地图并确认选择一个具体的行政区候选');
  }
  const coords = position(b.latitude, b.longitude, { latitude: '0', longitude: '0' });
  const tz = timeZone(b.timeZone ?? 'Asia/Shanghai');

  return transaction(async c => {
    await c.query('SELECT pg_advisory_xact_lock(472642)');
    const all: TravelLocation[] = (await c.query('SELECT data FROM locations')).rows.map(r => r.data);
    const norm = (s: string | null) => (s ?? '').trim().toLowerCase();
    const existing = all.find(
      l => norm(l.country) === norm(country) && norm(l.city) === norm(city) && norm(l.district) === norm(district)
    );
    const parentCity = district
      ? all.find(l => norm(l.country) === norm(country) && norm(l.city) === norm(city) && !l.district)
      : undefined;

    const record: TravelLocation = {
      id: existing?.id ?? `loc-${randomUUID().slice(0, 12)}`,
      country,
      city,
      district,
      parentId: district ? (parentCity?.id ?? existing?.parentId ?? null) : null,
      timeZone: tz,
      latitude: coords.latitude,
      longitude: coords.longitude,
      provider,
      providerPlaceId,
    };

    await c.query(
      'INSERT INTO locations(id, data) VALUES($1, $2::jsonb) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
      [record.id, JSON.stringify(record)]
    );

    if (!district) {
      const orphans = all.filter(
        l => l.district && !l.parentId && norm(l.country) === norm(country) && norm(l.city) === norm(city)
      );
      for (const orphan of orphans) {
        const updated = { ...orphan, parentId: record.id };
        await c.query('UPDATE locations SET data = $1::jsonb WHERE id = $2', [JSON.stringify(updated), orphan.id]);
      }
    }
    return record;
  });
}
export async function destination(owner: string, id: string, c: PoolClient | ReturnType<typeof db> = db(), lock = false): Promise<Destination> { const r = await c.query(`SELECT id,data,version FROM destinations WHERE id::text=$1 AND owner_id=$2${lock ? ' FOR UPDATE' : ''}`, [id, owner]); if (!r.rows[0]) throw new AppError('目的地不存在', 404, 'NOT_FOUND'); const images = (await c.query('SELECT id,caption FROM images WHERE destination_id=$1 ORDER BY created_at,id', [id])).rows; return { ...r.rows[0].data, id: r.rows[0].id, version: r.rows[0].version, images }; }
export async function destinations(owner: string): Promise<Destination[]> { const rows = (await db().query('SELECT id FROM destinations WHERE owner_id=$1 ORDER BY updated_at DESC,id', [owner])).rows; return Promise.all(rows.map(r => destination(owner, r.id))); }
function boolean(value: unknown) { if (typeof value !== 'boolean') throw new AppError('状态须为布尔值'); return value; }
export async function locationById(id: unknown): Promise<TravelLocation> { return location(id, db()); }
async function destinationFields(b: Record<string, unknown>, c: PoolClient, old?: Destination) { const value = { ...old, ...b }; const loc = await location(value.locationId, c); const name = requiredText(value.name); const category = requiredText(value.category, 20); if (!CATEGORIES.includes(category)) throw new AppError('无效分类'); const address = text(value.address, 1000); const preserveFallback = old?.locationSource === 'LOCATION_FALLBACK' && !('latitude' in b); const inputLatitude = preserveFallback ? null : value.latitude; const inputLongitude = preserveFallback ? null : value.longitude; if (!address && (inputLatitude === null || inputLatitude === undefined || inputLatitude === '')) throw new AppError('请输入地址或坐标'); const rawPoint = position(inputLatitude, inputLongitude, loc); const requestedSource = 'latitude' in b ? b.locationSource : value.locationSource; const requestedCoordSystem = 'latitude' in b ? b.coordinateSystem : value.coordinateSystem; const pointMeta = resolveLocationMeta(rawPoint, requestedSource, requestedCoordSystem);
  return { locationId: loc.id, name, category, address, ...pointMeta, timeZone: timeZone(value.timeZone ?? loc.timeZone), openingHours: text(value.openingHours, 10000), productDetails: text(value.productDetails, 10000), costs: costs(value.costs ?? []), isVisited: boolean(value.isVisited ?? false), isArchived: boolean(value.isArchived ?? false) };
}
export async function saveDestination(owner: string, b: Record<string, unknown>, id?: string) { return transaction(async c => { await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [owner]); const old = id ? await destination(owner, id, c, true) : undefined; if (old) checkVersion(old.version, b.expectedVersion); const data = await destinationFields(b, c, old); if (old && data.locationId !== old.locationId) { const references = (await c.query('SELECT data FROM plans WHERE owner_id=$1', [owner])).rows; if (references.some(r => (r.data.items as PlanItem[]).some(i => i.destinationId === old.id) && !(r.data.locationIds as string[]).includes(data.locationId))) throw new AppError('请先将新地点加入所有引用该目的地的计划，再修改目的地地点'); } if (id) await c.query('UPDATE destinations SET data=$1::jsonb,version=version+1,updated_at=now() WHERE id=$2 AND owner_id=$3', [JSON.stringify(data), id, owner]); else { id = randomUUID(); await c.query('INSERT INTO destinations(id,owner_id,data) VALUES($1,$2,$3::jsonb)', [id, owner, JSON.stringify(data)]); } return destination(owner, id, c); }); }
export async function plan(owner: string, id: string, c: PoolClient | ReturnType<typeof db> = db(), lock = false): Promise<TripPlan> { const result = await c.query(`SELECT id,data,version,updated_at FROM plans WHERE id::text=$1 AND owner_id=$2${lock ? ' FOR UPDATE' : ''}`, [id, owner]); if (!result.rows[0]) throw new AppError('计划不存在', 404, 'NOT_FOUND'); const r = result.rows[0]; return { ...r.data, id: r.id, version: r.version, updatedAt: r.updated_at.toISOString() }; }
export async function plans(owner: string) { const ids = (await db().query('SELECT id FROM plans WHERE owner_id=$1', [owner])).rows; return sortPlans(await Promise.all(ids.map(r => plan(owner, r.id)))); }
async function planFields(b: Record<string, unknown>, c: PoolClient, old?: TripPlan) { const v = { ...old, ...b }; if (!Array.isArray(v.locationIds) || v.locationIds.length < 1 || v.locationIds.length > 100 || !v.locationIds.every(id => typeof id === 'string') || new Set(v.locationIds).size !== v.locationIds.length) throw new AppError('请选择至少一个不重复的旅行地点'); for (const id of v.locationIds) await location(id, c); const startDate = date(v.startDate), endDate = date(v.endDate); checkDates(startDate, endDate); const status = v.status ?? 'INCOMPLETE'; if (status !== 'INCOMPLETE' && status !== 'COMPLETED') throw new AppError('无效计划状态'); const result = { name: text(v.name, 200), locationIds: v.locationIds as string[], startDate, endDate, timeZone: timeZone(v.timeZone ?? 'Asia/Shanghai'), status, notes: text(v.notes, 10000), items: old?.items ?? [], legs: old?.legs ?? [] };
  for (const item of result.items) { const d = await destination(old ? (await c.query('SELECT owner_id FROM plans WHERE id=$1', [old.id])).rows[0].owner_id : '', item.destinationId, c); if (!result.locationIds.includes(d.locationId)) throw new AppError('计划地点必须包含已有目的地的地点'); }
  return result;
}
export async function savePlan(owner: string, b: Record<string, unknown>, id?: string) { return transaction(async c => { await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [owner]); const old = id ? await plan(owner, id, c, true) : undefined; if (old) checkVersion(old.version, b.expectedVersion); const data = await planFields(b, c, old); if (id) await c.query('UPDATE plans SET data=$1::jsonb,version=version+1,updated_at=now() WHERE id=$2 AND owner_id=$3', [JSON.stringify(data), id, owner]); else { id = randomUUID(); await c.query('INSERT INTO plans(id,owner_id,data) VALUES($1,$2,$3::jsonb)', [id, owner, JSON.stringify(data)]); } return plan(owner, id, c); }); }
export async function changePlan(owner: string, id: string, b: Record<string, unknown>, operation: string, resource?: string, to?: string) { return transaction(async c => { await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [owner]); const p = await plan(owner, id, c, true); checkVersion(p.version, b.expectedVersion); if (operation === 'add') { if (p.items.length >= 500) throw new AppError('每计划最多 500 条目'); const d = await destination(owner, requiredText(b.destinationId), c); if (d.isArchived) throw new AppError('请先取消归档再添加'); if (!p.locationIds.includes(d.locationId)) throw new AppError('请先明确确认并扩展计划地点'); p.items.push({ id: randomUUID(), destinationId: d.id, scheduledDate: null, startTime: null, endTime: null, endDate: null, timeZone: d.timeZone, stayMinutes: null }); }
  else if (operation === 'item') { const index = p.items.findIndex(i => i.id === resource); if (index < 0) throw new AppError('计划条目不存在', 404); p.items[index] = itemFields(b, p.items[index]); }
  else if (operation === 'remove') { if (!p.items.some(i => i.id === resource)) throw new AppError('计划条目不存在', 404); const items = p.items.filter(i => i.id !== resource); p.legs = checkLegConfirmation(items, p.legs, b.confirmedAffectedLegIds ?? []); p.items = items; }
  else if (operation === 'order') { if (!Array.isArray(b.itemIds) || !b.itemIds.every(v => typeof v === 'string') || !sameSet(p.items.map(i => i.id), b.itemIds)) throw new AppError('排序必须包含全部且不重复的条目 ID'); const index = new Map(p.items.map(i => [i.id, i])); const items = (b.itemIds as string[]).map(i => index.get(i)!); p.legs = checkLegConfirmation(items, p.legs, b.confirmedAffectedLegIds ?? []); p.items = items; }
  else if (operation === 'leg') { const index = p.items.findIndex(i => i.id === resource); if (index < 0 || p.items[index + 1]?.id !== to) throw new AppError('行程两端必须是同一计划的当前相邻条目'); const cost = b.costAmount === null || b.costAmount === '' || b.costAmount === undefined ? null : money(b.costAmount, b.costCurrency); if (!cost && b.costCurrency) throw new AppError('金额和币种须成对填写'); const old = p.legs.find(l => l.fromItemId === resource && l.toItemId === to); const leg = { id: old?.id ?? randomUUID(), fromItemId: resource!, toItemId: to!, durationMinutes: minutes(b.durationMinutes)!, transportMode: text(b.transportMode, 100), costAmount: cost?.amount ?? null, costCurrency: cost?.currency ?? null }; p.legs = p.legs.filter(l => l.id !== old?.id); p.legs.push(leg); }
  else throw new AppError('操作不存在', 404);
  const { id: _, version: _version, updatedAt: _updated, ...data } = p;
  await c.query('UPDATE plans SET data=$1::jsonb,version=version+1,updated_at=now() WHERE id=$2 AND owner_id=$3', [JSON.stringify(data), id, owner]); return plan(owner, id, c);
}); }
