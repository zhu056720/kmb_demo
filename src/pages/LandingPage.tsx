import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { FAV_ROUTES } from '../config/routes'
import { fetchAllRoutesCached, fetchAllStopMapCached } from '../services/kmbApi'
import type { RouteVariant } from '../types/kmb'
import styles from './LandingPage.module.css'

type RoutePastelStyle = CSSProperties & {
  '--card-bg': string
  '--card-ink': string
  '--card-shadow': string
}

function getRoutePastelStyle(route: RouteVariant): RoutePastelStyle {
  const seed = `${route.route}-${route.bound}-${route.dest_tc}`
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash)
  }
  const hue = Math.round(Math.abs(hash * 137.5)) % 360
  return {
    '--card-bg': `hsl(${hue}, 82%, 90%)`,
    '--card-ink': `hsl(${hue}, 48%, 30%)`,
    '--card-shadow': `hsla(${hue}, 60%, 60%, 0.22)`,
  }
}

function isCircularRoute(r: RouteVariant): boolean {
  const dest = r.dest_tc?.trim()
  const orig = r.orig_tc?.trim()

  if (dest?.includes('循環')) {
    return true
  }
  if (orig && dest && orig === dest) {
    return true
  }
  return false
}


function selectFavoriteRoutes(all: RouteVariant[]): RouteVariant[] {
  if (!Array.isArray(all)) return []
  const favSet = new Set<string>(FAV_ROUTES)
  const seen = new Set<string>()

  // 1. 先找出哪些收藏路線擁有 service_type === '1'
  const routesWithType1 = new Set(
    all
      .filter((r) => favSet.has(r.route) && String(r.service_type) === '1')
      .map((r) => r.route)
  )

  return all
    .filter((r) => favSet.has(r.route))
    // 2. 若該路線有正線('1')則只留'1'；若該路線本身無'1'(如純繁忙時間線)，則保留原本班次
    .filter((r) =>
      routesWithType1.has(r.route) ? String(r.service_type) === '1' : true
    )
    .filter((r) => {
      // 3. 循環線忽略 bound 差異，確保只出現一張卡；雙向線則保留 O 與 I
      const key = isCircularRoute(r)
        ? `${r.route}-${r.service_type}`
        : `${r.route}-${r.bound}-${r.service_type}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort(
      (a, b) =>
        FAV_ROUTES.indexOf(a.route as (typeof FAV_ROUTES)[number]) -
          FAV_ROUTES.indexOf(b.route as (typeof FAV_ROUTES)[number]) ||
        a.bound.localeCompare(b.bound)
    )
}



export default function LandingPage() {
  const [routes, setRoutes] = useState<RouteVariant[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')

    fetchAllRoutesCached(controller.signal)
      .then((all) => {
        if (controller.signal.aborted) return
        setRoutes(selectFavoriteRoutes(all))
        setStatus('ready')
        void fetchAllStopMapCached() // 背景偷步預載全港站名
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStatus('error')
        }
      })

    return () => {
      controller.abort()
    }
  }, [])

  return (
    <>
      <header className="site-header">
        <div className="container">
          <span className="brand">
            <span className="brand-dot" />
            巴士到站時間
          </span>
        </div>
      </header>

      <main>
        <section className={`${styles.hero} container`}>
          <h1>常用九巴路線</h1>
          <p>揀一條線睇沿途車站，攤開每個站即時到站時間。</p>
        </section>

        <section className={`${styles.listSection} container`}>
          {status === 'loading' && <p className="state">載入路線中…</p>}

          {status === 'error' && (
            <p className="state state-error">
              攞唔到路線資料，請稍後再試。
            </p>
          )}

          {status === 'ready' && (
            <>
              <h2 className={styles.listHeading}>路線 ({routes.length})</h2>
              <ul className={styles.postList}>
                {routes.map((r) => (
                  <li
                    key={`${r.route}-${r.bound}-${r.service_type}`}
                    className={styles.postCard}
                    style={getRoutePastelStyle(r)}
                  >
                    <Link
                      to={`/route/${r.route}/${r.bound}/${r.service_type}`}
                      className={styles.postCardLink}
                      aria-label={`${r.route} 往 ${r.dest_tc}`}
                    >
                      <div className={styles.postCardTop}>
                        <span className={styles.routeNum}>{r.route}</span>
                        <span className={styles.arrow} aria-hidden="true">
                          →
                        </span>
                      </div>
                      <h3>往 {r.dest_tc}</h3>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </main>
    </>
  )
}