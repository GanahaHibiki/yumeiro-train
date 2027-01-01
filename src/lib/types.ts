export interface TravelLocation { id: string; country: string; city: string; district: string | null; parentId: string | null; timeZone: string; latitude: string; longitude: string; provider?: 'NOMINATIM' | 'AMAP' | 'BUILTIN'; providerPlaceId?: string }
export interface LocationCandidate { providerPlaceId: string; country: string; city: string; district: string | null; displayName: string; latitude: string; longitude: string; timeZone: string; provider: 'NOMINATIM' | 'AMAP' }
export interface Cost { label: string; amount: string; currency: string }
export interface ImageAsset { id: string; caption: string }
export type LocationSource = 'MAP_SELECTED' | 'ADDRESS_CONFIRMED' | 'LOCATION_FALLBACK' | 'MANUAL';
export type LocationPrecision = 'EXACT' | 'APPROXIMATE';
export type CoordinateSystem = 'WGS84' | 'GCJ02' | 'UNVERIFIED';
export interface GeocodingCandidate { id: string; name: string; displayAddress: string; latitude: string; longitude: string; coordinateSystem: CoordinateSystem; provider: 'NOMINATIM' | 'AMAP' }
export interface GeocodingSearchResult { query: string; provider: 'NOMINATIM' | 'AMAP'; candidates: GeocodingCandidate[]; fallbackLocation?: { id: string; latitude: string; longitude: string; coordinateSystem: CoordinateSystem } }
export interface Destination { locationSource?: LocationSource; locationPrecision?: LocationPrecision; coordinateSystem?: CoordinateSystem; id: string; locationId: string; name: string; category: string; address: string; latitude: string | null; longitude: string | null; timeZone: string; openingHours: string; productDetails: string; costs: Cost[]; isVisited: boolean; isArchived: boolean; version: number; images: ImageAsset[] }
export interface PlanItem { id: string; destinationId: string; scheduledDate: string | null; startTime: string | null; endTime: string | null; endDate: string | null; timeZone: string; stayMinutes: number | null }
export interface TransitLeg { id: string; fromItemId: string; toItemId: string; durationMinutes: number; transportMode: string; costAmount: string | null; costCurrency: string | null }
export interface TripPlan { id: string; name: string; locationIds: string[]; startDate: string | null; endDate: string | null; timeZone: string; status: 'INCOMPLETE' | 'COMPLETED'; notes: string; version: number; updatedAt: string; items: PlanItem[]; legs: TransitLeg[] }
export const CATEGORIES = ['美食', '景点', '活动', '购物', '其他'];
