import { MOCK_FAV_ROUTES } from '../mocks/kmbMock'
import type { EtaItem, RouteStopItem, RouteVariant, StopName } from '../types/kmb'

// const BASE = 'https://data.etabus.gov.hk'
const BASE = '/api/kmb'
const ROUTE_CACHE_KEY = 'kmb_all_routes_v1'
const ROUTE_CACHE_TTL_MS = 12 * 60 * 60 * 1000 // 12 小時
const STOP_MAP_CACHE_KEY = 'kmb_all_stop_map_v1'
const STOP_MAP_CACHE_TTL_MS = 12 * 60 * 60 * 1000 // 12 小時
const DAILY_CUTOFF_HOUR = 5
const DAILY_CUTOFF_MINUTE = 5

interface CacheEntry<T> {
  savedAt: number
  data: T
}

// 模組層級快取與進行中請求（防止 Landing 同 RoutePage 重複發射）
let memoryStopMap: Record<string, string> | null = null
let memoryStopSavedAt: number | null = null
let inFlightStopMap: Promise<Record<string, string>> | null = null

// 新增：記錄伺服器與裝置的時間差（毫秒），預設為 0
let serverClockOffsetMs = 0

// 新增：提供給外部使用的「校準後現在時間」
export function getServerNow(): number {
  return Date.now() + serverClockOffsetMs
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

function isCacheExpired(savedAt: number, now: number, ttlMs: number): boolean {
  return now - savedAt > ttlMs || hasPassedDailyCutoff(savedAt, now)
}

function readCacheEntry<T>(key: string, ttlMs: number): CacheEntry<T> | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CacheEntry<T>
    if (typeof parsed.savedAt !== 'number') return null

    const now = Date.now()
    if (isCacheExpired(parsed.savedAt, now, ttlMs)) return null

    return parsed
  } catch {
    return null
  }
}

function readCache<T>(key: string, ttlMs: number): T | null {
  return readCacheEntry<T>(key, ttlMs)?.data ?? null
}

function writeCache<T>(key: string, data: T, savedAt = Date.now()): number {
  try {
    const entry: CacheEntry<T> = { savedAt, data }
    localStorage.setItem(key, JSON.stringify(entry))
  } catch {
    // 儲存空間爆或 private mode 時靜靜略過
  }
  return savedAt
}

function slimRouteVariant(r: RouteVariant): RouteVariant {
  return {
    route: r.route,
    bound: r.bound,
    service_type: r.service_type,
    orig_tc: r.orig_tc,
    dest_tc: r.dest_tc,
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
  
    // 新增：利用 API 回傳的伺服器時間校準時鐘誤差
    if (typeof json.generated_timestamp === 'string') {
      const serverTime = new Date(json.generated_timestamp).getTime()
      if (!Number.isNaN(serverTime)) {
        serverClockOffsetMs = serverTime - Date.now()
      }
    }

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
      const slimmed = rows.map(slimRouteVariant)
      writeCache(ROUTE_CACHE_KEY, slimmed)
      return slimmed
    }
    return MOCK_FAV_ROUTES
  } catch {
    // 遇到 403 / 斷線 / timeout 時，先用 mock 頂住唔畀 Landing 死白／報錯
    return MOCK_FAV_ROUTES
  }
}

export async function fetchAllStopMapCached(): Promise<Record<string, string>> {
  const now = Date.now()

  // 1. 先查記憶體（0ms 最快；過 TTL 或過 05:05 即清走）
  if (memoryStopMap && memoryStopSavedAt !== null) {
    if (!isCacheExpired(memoryStopSavedAt, now, STOP_MAP_CACHE_TTL_MS)) {
      return memoryStopMap
    }
    memoryStopMap = null
    memoryStopSavedAt = null
  }

  // 2. 再查 localStorage（過咗 05:05 會自動失效）
  const cachedEntry = readCacheEntry<Record<string, string>>(
    STOP_MAP_CACHE_KEY,
    STOP_MAP_CACHE_TTL_MS,
  )
  if (cachedEntry && Object.keys(cachedEntry.data).length > 0) {
    memoryStopMap = cachedEntry.data
    memoryStopSavedAt = cachedEntry.savedAt
    return cachedEntry.data
  }

  // 3. 若背景已經偷步下載緊，直接共用同一個 Promise（唔會重複 fetch）
  if (inFlightStopMap) return inFlightStopMap

  // 4. 發起唯一一次全港車站請求（唔綁頁面 AbortSignal，避免切換頁面時中斷）
  inFlightStopMap = (async () => {
    try {
      // 加長 timeout 到 25 秒，確保大檔案下載得完
      const rows = await getJson<StopName[]>('/v1/transport/kmb/stop', { timeoutMs: 25000 })
      const map: Record<string, string> = {}
      if (Array.isArray(rows)) {
        for (const s of rows) {
          if (s.stop && s.name_tc) {
            map[s.stop] = s.name_tc
          }
        }
      }
      if (Object.keys(map).length > 0) {
        const savedAt = writeCache(STOP_MAP_CACHE_KEY, map)
        memoryStopMap = map
        memoryStopSavedAt = savedAt
      }
      return map
    } catch {
      return {}
    } finally {
      inFlightStopMap = null
    }
  })()

  return inFlightStopMap
}

export async function fetchStopNamesDedup(
  stopIds: string[],
  signal?: AbortSignal,
  onBatch?: (partial: Record<string, string>) => void,
): Promise<Record<string, string>> {
  const now = Date.now()

  // 1. 快路徑：只同步讀記憶體 / localStorage，絕唔 await 全港大檔下載
  let localMap: Record<string, string> | null = null

  if (
    memoryStopMap &&
    memoryStopSavedAt !== null &&
    !isCacheExpired(memoryStopSavedAt, now, STOP_MAP_CACHE_TTL_MS)
  ) {
    localMap = memoryStopMap
  } else {
    const cachedEntry = readCacheEntry<Record<string, string>>(
      STOP_MAP_CACHE_KEY,
      STOP_MAP_CACHE_TTL_MS,
    )
    if (cachedEntry && Object.keys(cachedEntry.data).length > 0) {
      memoryStopMap = cachedEntry.data
      memoryStopSavedAt = cachedEntry.savedAt
      localMap = cachedEntry.data
    }
  }

  if (localMap && Object.keys(localMap).length > 0) {
    const result: Record<string, string> = {}
    for (const id of stopIds) {
      result[id] = localMap[id] ?? id
    }
    onBatch?.(result)
    return result
  }

  // 2. 慢路徑：背景繼續偷步拉全港大檔，前景分批（每批 6 個）直查單站 API
  void fetchAllStopMapCached()

  const uniqueIds = Array.from(new Set(stopIds))
  const result: Record<string, string> = {}
  const BATCH_SIZE = 6

  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    if (signal?.aborted) break

    const chunk = uniqueIds.slice(i, i + BATCH_SIZE)
    const entries = await Promise.all(
      chunk.map(async (id) => {
        try {
          const s = await getJson<StopName>(`/v1/transport/kmb/stop/${id}`, { signal })
          return [id, s.name_tc || id] as const
        } catch {
          return [id, id] as const
        }
      }),
    )

    for (const [id, name] of entries) {
      result[id] = name
    }

    if (!signal?.aborted) {
      onBatch?.({ ...result })
    }
  }

  return result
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

// export async function fetchRouteDest(
//   route: string,
//   bound: 'O' | 'I',
//   serviceType: string,
//   signal?: AbortSignal,
// ): Promise<string> {
//   const dir = bound === 'O' ? 'outbound' : 'inbound'
//   const data = await getJson<RouteVariant | RouteVariant[]>(
//     `/v1/transport/kmb/route/${route}/${dir}/${serviceType}`,
//     { signal },
//   )
//   if (Array.isArray(data)) {
//     return data[0]?.dest_tc ?? ''
//   }
//   return data?.dest_tc ?? ''
// }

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

export function fetchRouteEta(
  route: string,
  serviceType: string,
  signal?: AbortSignal,
): Promise<EtaItem[]> {
  return getJson<EtaItem[]>(
    `/v1/transport/kmb/route-eta/${route}/${serviceType}`,
    { signal },
  )
}
