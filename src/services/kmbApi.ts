import { MOCK_FAV_ROUTES } from '../mocks/kmbMock'
import type { EtaItem, RouteStopItem, RouteVariant, StopName } from '../types/kmb'

const BASE = 'https://data.etabus.gov.hk'
const ROUTE_CACHE_KEY = 'kmb_all_routes_v1'
const ROUTE_CACHE_TTL_MS = 12 * 60 * 60 * 1000 // 12 小時
const DAILY_CUTOFF_HOUR = 5
const DAILY_CUTOFF_MINUTE = 5

interface CacheEntry<T> {
  savedAt: number
  data: T
}

function hasPassedDailyCutoff(
  savedAt: number,
  now: number,
  hour = DAILY_CUTOFF_HOUR,
  minute = DAILY_CUTOFF_MINUTE,
): boolean {
  const cutoff = new Date(savedAt)
  cutoff.setHours(hour, minute, 0, 0)

  // 若 savedAt 已過當日 cutoff，分界點應為下一個 cutoff
  if (cutoff.getTime() <= savedAt) {
    cutoff.setDate(cutoff.getDate() + 1)
  }

  return now >= cutoff.getTime()
}

function readCache<T>(key: string, ttlMs: number): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CacheEntry<T>
    const now = Date.now()

    if (now - parsed.savedAt > ttlMs) return null
    if (hasPassedDailyCutoff(parsed.savedAt, now)) return null

    return parsed.data
  } catch {
    return null
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    const entry: CacheEntry<T> = { savedAt: Date.now(), data }
    localStorage.setItem(key, JSON.stringify(entry))
  } catch {
    // 儲存空間爆或 private mode 時靜靜略過
  }
}

async function getJson<T>(
  path: string,
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<T> {
  const controller = new AbortController()
  const timeoutMs = options?.timeoutMs ?? 8000
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)

  // 若外部 signal 觸發，同步 abort 內部 controller
  const onExternalAbort = () => controller.abort()
  options?.signal?.addEventListener('abort', onExternalAbort, { once: true })

  try {
    const res = await fetch(`${BASE}${path}`, { signal: controller.signal })
    if (!res.ok) throw new Error(`KMB API 錯誤 (${res.status})`)
    const json = await res.json()
    return json.data as T
  } finally {
    window.clearTimeout(timer)
    options?.signal?.removeEventListener('abort', onExternalAbort)
  }
}

export async function fetchAllRoutesCached(signal?: AbortSignal): Promise<RouteVariant[]> {
  const cached = readCache<RouteVariant[]>(ROUTE_CACHE_KEY, ROUTE_CACHE_TTL_MS)
  if (cached && Array.isArray(cached) && cached.length > 0) {
    return cached
  }

  try {
    const rows = await getJson<RouteVariant[]>('/v1/transport/kmb/route', { signal })
    if (Array.isArray(rows) && rows.length > 0) {
      writeCache(ROUTE_CACHE_KEY, rows)
      return rows
    }
    return MOCK_FAV_ROUTES
  } catch {
    // 遇到 403 / 斷線 / timeout 時，先用 mock 頂住唔畀 Landing 死白／報錯
    return MOCK_FAV_ROUTES
  }
}

export async function fetchStopNamesDedup(
  stopIds: string[],
  signal?: AbortSignal,
): Promise<Record<string, string>> {
  const uniqueIds = Array.from(new Set(stopIds))
  const entries = await Promise.all(
    uniqueIds.map(async (id) => {
      try {
        const s = await getJson<StopName>(`/v1/transport/kmb/stop/${id}`, { signal })
        return [id, s.name_tc || id] as const
      } catch {
        return [id, id] as const
      }
    }),
  )
  return Object.fromEntries(entries)
}

export function fetchRouteStops(
  route: string,
  bound: 'O' | 'I',
  serviceType: string,
  signal?: AbortSignal,
): Promise<RouteStopItem[]> {
  const dir = bound === 'O' ? 'outbound' : 'inbound'
  return getJson<RouteStopItem[]>(
    `/v1/transport/kmb/route-stop/${route}/${dir}/${serviceType}`,
    { signal },
  )
}

export async function fetchRouteDest(
  route: string,
  bound: 'O' | 'I',
  serviceType: string,
  signal?: AbortSignal,
): Promise<string> {
  const dir = bound === 'O' ? 'outbound' : 'inbound'
  const data = await getJson<RouteVariant | RouteVariant[]>(
    `/v1/transport/kmb/route/${route}/${dir}/${serviceType}`,
    { signal },
  )
  if (Array.isArray(data)) {
    return data[0]?.dest_tc ?? ''
  }
  return data?.dest_tc ?? ''
}

export function fetchEta(
  stopId: string,
  route: string,
  serviceType: string,
  signal?: AbortSignal,
): Promise<EtaItem[]> {
  return getJson<EtaItem[]>(
    `/v1/transport/kmb/eta/${stopId}/${route}/${serviceType}`,
    { signal },
  )
}
