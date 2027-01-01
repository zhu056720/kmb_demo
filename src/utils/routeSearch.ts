import type { RouteVariant } from '../types/kmb'

export interface NextInputAvailability {
  validDigits: Set<string>
  validLetters: string[]
}

export function filterRoutesByQuery(
  all: RouteVariant[],
  query: string
): RouteVariant[] {
  const normalizedQuery = query.trim().toUpperCase()
  if (!normalizedQuery || !Array.isArray(all)) return []

  return all
    .filter((route) => route.route.toUpperCase().startsWith(normalizedQuery))
    .sort((a, b) => {
      const routeA = a.route.toUpperCase()
      const routeB = b.route.toUpperCase()
      const exactMatchA = routeA === normalizedQuery ? 0 : 1
      const exactMatchB = routeB === normalizedQuery ? 0 : 1

      return (
        exactMatchA - exactMatchB ||
        routeA.length - routeB.length ||
        routeA.localeCompare(routeB) ||
        a.bound.localeCompare(b.bound)
      )
    })
}

export function getAvailableNextInputs(
  all: RouteVariant[],
  query: string
): NextInputAvailability {
  const normalizedQuery = query.trim().toUpperCase()
  const validDigits = new Set<string>()
  const letters = new Set<string>()

  if (!Array.isArray(all)) {
    return { validDigits, validLetters: [] }
  }

  for (const route of all) {
    const routeNumber = route.route.toUpperCase()
    if (!routeNumber.startsWith(normalizedQuery)) continue

    const nextCharacter = routeNumber[normalizedQuery.length]
    if (nextCharacter >= '0' && nextCharacter <= '9') {
      validDigits.add(nextCharacter)
    } else if (nextCharacter >= 'A' && nextCharacter <= 'Z') {
      letters.add(nextCharacter)
    }
  }

  return {
    validDigits,
    validLetters: [...letters].sort(),
  }
}
