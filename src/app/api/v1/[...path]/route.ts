import { NextResponse } from 'next/server';
import { AppError, requiredText, passwordText } from '@/lib/domain';
import { checkOrigin, currentUser, login, logout, sessionCookie } from '@/lib/auth';
import { db } from '@/lib/db';
import { databaseFailure } from '@/lib/database-errors';
import * as service from '@/lib/service';
import { readImage, upload } from '@/lib/images';
import { MAX_MULTIPART_BYTES } from '@/lib/image-utils';
import { reverseGeocodePoint, searchAddressCandidates, searchLocationCandidates } from '@/lib/geocoding';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
async function boundedBody(request: Request, limit: number) { if (Number(request.headers.get('content-length') ?? 0) > limit) throw new AppError('请求体过大', 413, 'TOO_LARGE'); const reader = request.body?.getReader(); if (!reader) return Buffer.alloc(0); const chunks: Uint8Array[] = []; let size = 0; while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > limit) { await reader.cancel(); throw new AppError('请求体过大', 413, 'TOO_LARGE'); } chunks.push(part.value); } return Buffer.concat(chunks); }
async function jsonBody(request: Request) { if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('需要 JSON 请求', 415); try { const body = JSON.parse((await boundedBody(request, 65536)).toString('utf8')); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(); return body as Record<string, unknown>; } catch (error) { if (error instanceof AppError) throw error; throw new AppError('无效 JSON'); } }
async function handle(request: Request, context: { params: Promise<{ path: string[] }> }) { try { const { path: p } = await context.params; const method = request.method; const route = p.join('/'); const respond = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
  if (route === 'health' && method === 'GET') { await db().query('SELECT 1'); return respond({ status: 'ok' }); }
  if (method !== 'GET') checkOrigin(request);
  if (route === 'auth/login' && method === 'POST') { const b = await jsonBody(request); const result = await login(requiredText(b.username, 64), passwordText(b.password)); const response = respond({ username: result.username }); response.headers.set('Set-Cookie', sessionCookie(result.token)); return response; }
  if (route === 'auth/logout' && method === 'POST') { await logout(request); const response = respond({ ok: true }); response.headers.set('Set-Cookie', sessionCookie('', true)); return response; }
  const user = await currentUser(request);
  if (route === 'me' && method === 'GET') return respond({ username: user.username });
  if (route === 'locations' && method === 'GET') return respond(await service.locations());
  if (route === 'locations/search' && method === 'GET') {
    const url = new URL(request.url);
    return respond(
      await searchLocationCandidates({
        country: url.searchParams.get('country') ?? undefined,
        city: url.searchParams.get('city') ?? undefined,
        district: url.searchParams.get('district') ?? undefined,
        q: url.searchParams.get('q') ?? undefined,
      })
    );
  }
  if (route === 'locations' && method === 'POST') return respond(await service.saveLocation(await jsonBody(request)), 201);
  if (route === 'geocoding/search' && method === 'GET') {
    const url = new URL(request.url);
    const q = url.searchParams.get('q') ?? url.searchParams.get('query') ?? '';
    const locationId = url.searchParams.get('locationId');
    const loc = locationId ? await service.locationById(locationId) : undefined;
    return respond(await searchAddressCandidates(q, loc));
  }
  if (route === 'geocoding/reverse' && method === 'GET') {
    const url = new URL(request.url);
    const lat = url.searchParams.get('lat') ?? url.searchParams.get('latitude');
    const lon = url.searchParams.get('lon') ?? url.searchParams.get('longitude');
    const locationId = url.searchParams.get('locationId');
    const loc = locationId ? await service.locationById(locationId) : undefined;
    return respond(await reverseGeocodePoint(lat, lon, loc));
  }
  if (p[0] === 'destinations') {
    if (p.length === 1 && method === 'GET') return respond(await service.destinations(user.id));
    if (p.length === 1 && method === 'POST') return respond(await service.saveDestination(user.id, await jsonBody(request)), 201);
    if (p.length === 2 && method === 'GET') return respond(await service.destination(user.id, p[1]));
    if (p.length === 2 && method === 'PATCH') return respond(await service.saveDestination(user.id, await jsonBody(request), p[1]));
    if (p[2] === 'images' && p.length === 3 && method === 'POST') { if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) throw new AppError('需要 multipart 图片上传', 415); await service.destination(user.id, p[1]); const bytes = await boundedBody(request, MAX_MULTIPART_BYTES); let form: FormData; try { form = await new Response(new Uint8Array(bytes), { headers: { 'Content-Type': request.headers.get('content-type')! } }).formData(); } catch { throw new AppError('无效图片上传'); } return respond(await upload(user.id, p[1], form), 201); }
    if (p[2] === 'images' && p.length === 4 && method === 'GET') return new Response(new Uint8Array(await readImage(user.id, p[1], p[3])), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (p[0] === 'plans') {
    if (p.length === 1 && method === 'GET') return respond(await service.plans(user.id));
    if (p.length === 1 && method === 'POST') return respond(await service.savePlan(user.id, await jsonBody(request)), 201);
    if (p.length === 2 && method === 'GET') return respond(await service.plan(user.id, p[1]));
    if (p.length === 2 && method === 'PATCH') return respond(await service.savePlan(user.id, await jsonBody(request), p[1]));
    if (p[2] === 'items' && p.length === 3 && method === 'POST') return respond(await service.changePlan(user.id, p[1], await jsonBody(request), 'add'), 201);
    if (p[2] === 'items' && p.length === 4 && (method === 'PATCH' || method === 'DELETE')) return respond(await service.changePlan(user.id, p[1], await jsonBody(request), method === 'PATCH' ? 'item' : 'remove', p[3]));
    if (p[2] === 'item-order' && p.length === 3 && method === 'PUT') return respond(await service.changePlan(user.id, p[1], await jsonBody(request), 'order'));
    if (p[2] === 'legs' && p.length === 5 && method === 'PUT') return respond(await service.changePlan(user.id, p[1], await jsonBody(request), 'leg', p[3], p[4]));
  }
  throw new AppError('接口不存在', 404, 'NOT_FOUND');
} catch (error) { const safeError = error instanceof AppError ? error : databaseFailure(error); return NextResponse.json({ code: safeError?.code ?? 'SERVICE_UNAVAILABLE', message: safeError?.message ?? '服务暂不可用，请检查数据库/存储配置后重试' }, { status: safeError?.status ?? 503, headers: { 'Cache-Control': 'no-store' } }); } }
export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
