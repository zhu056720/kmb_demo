import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  fetchEta,
  fetchRouteDest,
  //fetchRouteEta,
  fetchRouteStops,
  fetchStopNamesDedup,
} from '../services/kmbApi'
import type { EtaItem, RouteStopItem, StopEta } from '../types/kmb'
import styles from './RoutePage.module.css'

const POLL_MS = 15_000
const STALE_MS = 30_000
const MAX_ETA = 3

interface StopEtaEntry {
  items: StopEta[]
  fetchedAt: number
}

interface RouteEtaItem extends EtaItem {
  stop?: string
}

function formatErr(err: unknown): string {
  if (err instanceof DOMException) {
    return `${err.name}: ${err.message}`
  }
  if (err instanceof Error) {
    return `${err.name}: ${err.message}`
  }
  try {
    return JSON.stringify(err)
  } catch {
    return String(err)
  }
}

function minutesUntil(eta: string): number | null {
  const target = new Date(eta).getTime()
  if (Number.isNaN(target)) return null
  return Math.floor((target - Date.now()) / 60000)
}

function toStopEta(items: EtaItem[], bound: 'O' | 'I'): StopEta[] {
  return items
    .filter((e) => Boolean(e.eta) && (e.dir ? e.dir === bound : true))
    .sort((a, b) => a.eta_seq - b.eta_seq)
    .slice(0, MAX_ETA)
    .map((e) => ({
      seq: e.eta_seq,
      minutes: minutesUntil(e.eta as string),
      rmk: e.rmk_tc,
      dest: e.dest_tc,
    }))
}

function groupRouteEtaByStop(
  items: RouteEtaItem[],
  bound: 'O' | 'I',
  fetchedAt: number,
): Map<string, StopEtaEntry> {
  const byStop = new Map<string, RouteEtaItem[]>()

  for (const e of items) {
    if (!e.stop || !e.eta) continue
    if (e.dir && e.dir !== bound) continue
    const list = byStop.get(e.stop) ?? []
    list.push(e)
    byStop.set(e.stop, list)
  }

  const map = new Map<string, StopEtaEntry>()
  for (const [stopId, list] of byStop.entries()) {
    map.set(stopId, {
      items: toStopEta(list, bound),
      fetchedAt,
    })
  }
  return map
}

function formatEta(s: StopEta): string {
  if (s.minutes === null) return '—'
  if (s.minutes <= 0) return '即將到站'
  return `${s.minutes} 分鐘`
}

export default function RoutePage() {
  const { route, bound, serviceType } = useParams<{
    route: string
    bound: 'O' | 'I'
    serviceType: string
  }>()

  const [dest, setDest] = useState('')
  const [stops, setStops] = useState<RouteStopItem[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorDetail, setErrorDetail] = useState<string>('')
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null)
  const [etas, setEtas] = useState<StopEta[] | null>(null)
  const [isStale, setIsStale] = useState(false)
  const [etaError, setEtaError] = useState(false)

  const timerRef = useRef<number | null>(null)
  const etaAbortRef = useRef<AbortController | null>(null)
    const etaMapRef = useRef<Map<string, StopEtaEntry>>(new Map())

  const validBound: 'O' | 'I' | null =
    bound === 'O' || bound === 'I' ? bound : null

  useEffect(() => {
    const controller = new AbortController()
    etaMapRef.current.clear()
    setDest('')
    setStops([])
    setNames({})
    setStatus('loading')
    setErrorDetail('')
    setExpandedSeq(null)
    setEtas(null)
    setIsStale(false)
    setEtaError(false)

    if (!route || !validBound || !serviceType) {
      setErrorDetail(
        `參數無效: route=${String(route)}, bound=${String(bound)}, serviceType=${String(serviceType)}`,
      )
      setStatus('error')
      return () => controller.abort()
    }

    async function load() {
      try {
        const [rows, destText] = await Promise.all([
          fetchRouteStops(route!, validBound!, serviceType!, controller.signal),
          fetchRouteDest(route!, validBound!, serviceType!, controller.signal).catch(
            () => '',
          ),
        ])
        if (controller.signal.aborted) return

        if (destText) setDest(destText)
        const ordered = rows
          .map((s) => ({ ...s, seq: Number(s.seq) }))
          .sort((a, b) => a.seq - b.seq)
        setStops(ordered)
        setStatus('ready')
/*
        // 入頁預載一次全線 ETA 寫入單一 Map（失敗不影響車站列表）
        fetchRouteEta(route!, serviceType!, controller.signal)
          .then((routeEtaItems) => {
            if (controller.signal.aborted) return
            const now = Date.now()
            etaMapRef.current = groupRouteEtaByStop(
              routeEtaItems as RouteEtaItem[],
              validBound!,
              now,
            )
          })
          .catch(() => {
            // 靜默略過，開站時單站 fetch 仍會處理
          })
*/
        const idList = ordered.map((s) => s.stop)
        const nameMap = await fetchStopNamesDedup(
          idList,
          controller.signal,
          (partial) => {
            if (!controller.signal.aborted) {
              setNames(partial)
            }
          },
        )
        if (!controller.signal.aborted) {
          setNames(nameMap)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          const dir = validBound === 'O' ? 'outbound' : 'inbound'
          const url = `https://data.etabus.gov.hk/v1/transport/kmb/route-stop/${route}/${dir}/${serviceType}`
          setErrorDetail(
            [
              `原因: ${formatErr(err)}`,
              `URL: ${url}`,
              `Online: ${String(navigator.onLine)}`,
              `UA: ${navigator.userAgent}`,
            ].join('\n'),
          )
          setStatus('error')
        }
      }
    }

    load()
    return () => {
      controller.abort()
    }
  }, [route, bound, validBound, serviceType])

  const expandedStop = useMemo(
    () => stops.find((s) => s.seq === expandedSeq) ?? null,
    [stops, expandedSeq],
  )

  const activeStopId = expandedStop?.stop ?? null

  const pollEta = useCallback(async () => {
    if (!activeStopId || !route || !validBound || !serviceType) return

    etaAbortRef.current?.abort()
    const controller = new AbortController()
    etaAbortRef.current = controller

    try {
      const items = await fetchEta(
        activeStopId,
        route,
        serviceType,
        controller.signal,
      )
      if (controller.signal.aborted) return

      const now = Date.now()
      const nextEtas = toStopEta(items, validBound)
      etaMapRef.current.set(activeStopId, {
        items: nextEtas,
        fetchedAt: now,
      })
      setEtas(nextEtas)
      setIsStale(false)
      setEtaError(false)
    } catch {
      if (!controller.signal.aborted) {
        setEtaError(true)
      }
    }
  }, [activeStopId, route, validBound, serviceType])

  useEffect(() => {
    if (!activeStopId) {
      etaAbortRef.current?.abort()
      return
    }

    pollEta()
    timerRef.current = window.setInterval(() => {
      pollEta()
    }, POLL_MS)

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current)
        timerRef.current = null
      }
      etaAbortRef.current?.abort()
    }
  }, [activeStopId, pollEta])

  function toggle(seq: number) {
    etaAbortRef.current?.abort()
    setEtaError(false)

    const nextSeq = expandedSeq === seq ? null : seq
    setExpandedSeq(nextSeq)

    if (nextSeq === null) {
      setEtas(null)
      setIsStale(false)
      return
    }

    const targetStop = stops.find((s) => s.seq === nextSeq)
    if (!targetStop) {
      setEtas(null)
      setIsStale(false)
      return
    }

    const cached = etaMapRef.current.get(targetStop.stop)
    if (!cached) {
      setEtas(null)
      setIsStale(false)
      return
    }

    setEtas(cached.items)
    setIsStale(Date.now() - cached.fetchedAt > STALE_MS)
  }

  return (
    <>
      <header className="site-header">
        <div className="container">
          <Link to="/" className="brand">
            <span className="brand-dot" />
            巴士到站時間
          </Link>
        </div>
      </header>

      <main>
        <section className={`${styles.detailHero} container`}>
          <Link to="/" className={styles.backLink}>
            ← 全部路線
          </Link>
          <h1>
            {route}{' '}
            <span className={styles.dirLabel}>往 {dest || '…'}</span>
          </h1>
        </section>

        <section className={`${styles.listSection} container`}>
          {status === 'loading' && <p className="state">載入車站中…</p>}

          {status === 'error' && (
            <div>
              <p className="state state-error">攞唔到車站資料，請稍後再試。</p>
              {errorDetail && (
                <pre
                  style={{
                    marginTop: '12px',
                    padding: '12px',
                    borderRadius: '8px',
                    background: 'rgba(0,0,0,0.75)',
                    color: '#ffb4b4',
                    fontSize: '12px',
                    lineHeight: 1.5,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                  }}
                >
                  {errorDetail}
                </pre>
              )}
            </div>
          )}

          {status === 'ready' && (
            <ul className={styles.stopList}>
              {stops.map((s) => {
                const open = expandedSeq === s.seq
                return (
                  <li
                    key={s.seq}
                    className={`${styles.stopRow} ${open ? styles.stopRowOpen : ''}`}
                  >
                    <button
                      type="button"
                      className={styles.stopBtn}
                      onClick={() => toggle(s.seq)}
                      aria-expanded={open}
                    >
                      <span className={styles.stopSeq}>{s.seq}</span>
                      <span className={styles.stopName}>
                        {names[s.stop] ?? '載入站名中…'}
                      </span>
                      <span className={styles.chev} aria-hidden="true">
                        {open ? '▲' : '▼'}
                      </span>
                    </button>

                    {open && (
                      <div className={styles.etaPanel}>
                        {etaError && (
                          <p className={`state state-error ${styles.etaLine}`}>
                            攞唔到到站資料。
                          </p>
                        )}
                        {!etaError && etas === null && (
                          <p className={`state ${styles.etaLine}`}>載入到站時間…</p>
                        )}
                        {!etaError && etas && etas.length === 0 && (
                          <p className={`state ${styles.etaLine}`}>暫時冇班次資料。</p>
                        )}
                        {!etaError && etas && etas.length > 0 && (
                          <>
                            {isStale && (
                              <p className={styles.etaNote}>
                                未必係最新時間，更新中…
                              </p>
                            )}
                            <ul className={styles.etaList}>
                              {etas.map((e) => (
                                <li key={e.seq} className={styles.etaItem}>
                                  <span className={styles.etaMin}>
                                    {formatEta(e)}
                                  </span>
                                  {e.dest && (
                                    <span className={styles.etaDest}>
                                      往 {e.dest}
                                    </span>
                                  )}
                                  {e.rmk && (
                                    <span className={styles.etaRemark}>{e.rmk}</span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                        <p className={styles.etaNote}>每 15 秒自動更新</p>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </main>
    </>
  )
}
