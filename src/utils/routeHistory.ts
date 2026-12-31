import { FAV_ROUTES } from '../config/routes'
import type { RouteVariant } from '../types/kmb'

const USAGE_COUNTS_KEY = 'kmb_usage_counts'
const RECENT_ROUTES_KEY = 'kmb_recent_routes'
const DEFAULT_SEED_COUNT = 2
const MAX_RECENT_ITEMS = 5

export type RouteKey = string

export function makeRouteKey(
  route: string,
  bound: RouteVariant['bound'],
  serviceType: string
): RouteKey {
  return `${route}-${bound}-${serviceType}`
}

export function isCircularRoute(route: RouteVariant): boolean {
  const dest = route.dest_tc?.trim()
  const orig = route.orig_tc?.trim()
  return Boolean(dest?.includes('循環') || (orig && dest && orig === dest))
}

function normalizeRouteVariants(all: RouteVariant[]): RouteVariant[] {
  if (!Array.isArray(all)) return []

  const routesWithType1 = new Set(
    all
      .filter((route) => route.service_type === '1')
      .map((route) => route.route)
  )
  const seen = new Set<string>()

  return all
    .filter((route) =>
      routesWithType1.has(route.route) ? route.service_type === '1' : true
    )
    .filter((route) => {
      const key = isCircularRoute(route)
        ? `${route.route}-${route.service_type}`
        : makeRouteKey(route.route, route.bound, route.service_type)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

function readUsageCounts(): Record<RouteKey, number> | null {
  try {
    const raw = localStorage.getItem(USAGE_COUNTS_KEY)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }

    const counts: Record<RouteKey, number> = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        counts[key] = value
      }
    }
    return Object.keys(counts).length > 0 ? counts : null
  } catch {
    return null
  }
}

function writeUsageCounts(counts: Record<RouteKey, number>): void {
  try {
    localStorage.setItem(USAGE_COUNTS_KEY, JSON.stringify(counts))
  } catch {
    // Storage can be unavailable or full; route browsing should still work.
  }
}

export function ensureInitialUsageCounts(
  all: RouteVariant[]
): Record<RouteKey, number> {
  const existing = readUsageCounts()
  if (existing !== null) return existing

  const favSet = new Set<string>(FAV_ROUTES)
  const normalized = normalizeRouteVariants(all).filter((route) =>
    favSet.has(route.route)
  )

  normalized.sort(
    (a, b) =>
      FAV_ROUTES.indexOf(a.route as (typeof FAV_ROUTES)[number]) -
        FAV_ROUTES.indexOf(b.route as (typeof FAV_ROUTES)[number]) ||
      a.bound.localeCompare(b.bound)
  )

  const counts: Record<RouteKey, number> = {}
  for (const route of normalized) {
    counts[makeRouteKey(route.route, route.bound, route.service_type)] =
      DEFAULT_SEED_COUNT
  }

  if (Object.keys(counts).length > 0) {
    writeUsageCounts(counts)
  }
  return counts
}

export function recordRouteVisit(
  route: string,
  bound: RouteVariant['bound'],
  serviceType: string,
  allRoutesForInit?: RouteVariant[]
): void {
  const key = makeRouteKey(route, bound, serviceType)
  const existing = readUsageCounts()

  if (existing !== null) {
    existing[key] = (existing[key] ?? 0) + 1
    writeUsageCounts(existing)
  } else if (allRoutesForInit !== undefined) {
    const counts = ensureInitialUsageCounts(allRoutesForInit)
    if (Object.keys(counts).length > 0) {
      counts[key] = (counts[key] ?? 0) + 1
      writeUsageCounts(counts)
    }
  }

  try {
    const raw = localStorage.getItem(RECENT_ROUTES_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    const previous = Array.isArray(parsed)
      ? parsed.filter((item): item is RouteKey => typeof item === 'string')
      : []
    const recent = [key, ...previous.filter((item) => item !== key)].slice(
      0,
      MAX_RECENT_ITEMS
    )
    localStorage.setItem(RECENT_ROUTES_KEY, JSON.stringify(recent))
  } catch {
    // Storage can be unavailable or full; route browsing should still work.
  }
}

export function getLandingRoutes(
  all: RouteVariant[],
  limit = 8
): RouteVariant[] {
  const counts = ensureInitialUsageCounts(all)
  const variants = new Map<RouteKey, RouteVariant>()
  for (const route of normalizeRouteVariants(all)) {
    variants.set(
      makeRouteKey(route.route, route.bound, route.service_type),
      route
    )
  }

  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .sort(([, countA], [, countB]) => countB - countA)
    .map(([key]) => variants.get(key))
    .filter((route): route is RouteVariant => route !== undefined)
    .slice(0, limit)
}

export function getRecentRoutes(all: RouteVariant[]): RouteVariant[] {
  if (!Array.isArray(all) || all.length === 0) return []

  try {
    const raw = localStorage.getItem(RECENT_ROUTES_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []

    const variants = new Map<RouteKey, RouteVariant>()
    for (const route of all) {
      variants.set(
        makeRouteKey(route.route, route.bound, route.service_type),
        route
      )
    }

    return parsed
      .filter((key): key is RouteKey => typeof key === 'string')
      .map((key) => variants.get(key))
      .filter((route): route is RouteVariant => route !== undefined)
      .slice(0, MAX_RECENT_ITEMS)
  } catch {
    return []
  }
}
