// const BASE = 'https://data.etabus.gov.hk'

// export interface RouteVariant {
//   route: string
//   bound: 'O' | 'I'
//   service_type: string
//   dest_tc: string
// }

// export interface RouteStopItem {
//   seq: number
//   stop: string
// }

// export interface StopName {
//   stop: string
//   name_tc: string
// }

// export interface EtaItem {
//   eta_seq: number
//   eta: string | null
//   rmk_tc: string
//   dest_tc: string
// }

// async function getJson<T>(path: string): Promise<T> {
//   const res = await fetch(`${BASE}${path}`)
//   if (!res.ok) throw new Error(`KMB API 回應錯誤 (${res.status})`)
//   const body = await res.json()
//   return body.data as T
// }

// const FAV_ROUTES = ['31', '235', '31M', '36B', '35A']

// export async function fetchFavoriteRoutes(): Promise<RouteVariant[]> {
//   const all = await getJson<RouteVariant[]>('/v1/transport/kmb/route')
//   if (!Array.isArray(all)) return []
//   const seen = new Set<string>()
//   return all
//     .filter((r) => FAV_ROUTES.includes(r.route))
//     .filter((r) => {
//       const key = `${r.route}-${r.bound}-${r.service_type}`
//       if (seen.has(key)) return false
//       seen.add(key)
//       return true
//     })
//     .sort(
//       (a, b) =>
//         FAV_ROUTES.indexOf(a.route) - FAV_ROUTES.indexOf(b.route) ||
//         a.bound.localeCompare(b.bound),
//     )
// }

// export function fetchRouteStops(
//   route: string,
//   bound: 'O' | 'I',
//   serviceType: string,
// ): Promise<RouteStopItem[]> {
//   return getJson<RouteStopItem[]>(
//     `/v1/transport/kmb/route-stop/${route}/${bound === 'O' ? 'outbound' : 'inbound'}/${serviceType}`,
//   )
// }

// export async function fetchStopNames(stopIds: string[]): Promise<Record<string, string>> {
//   const entries = await Promise.all(
//     stopIds.map(async (id) => {
//       try {
//         const s = await getJson<StopName>(`/v1/transport/kmb/stop/${id}`)
//         return [id, s.name_tc] as const
//       } catch {
//         return [id, id] as const
//       }
//     }),
//   )
//   return Object.fromEntries(entries)
// }

// export function fetchEta(
//   stopId: string,
//   route: string,
//   serviceType: string,
// ): Promise<EtaItem[]> {
//   return getJson<EtaItem[]>(
//     `/v1/transport/kmb/eta/${stopId}/${route}/${serviceType}`,
//   )
// }

// export function minutesUntil(eta: string): number | null {
//   const target = new Date(eta).getTime()
//   if (Number.isNaN(target)) return null
//   return Math.floor((target - Date.now()) / 60000)
// }
