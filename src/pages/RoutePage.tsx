import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  fetchEta,
  fetchRouteDest,
  fetchRouteStops,
  fetchStopNamesDedup,
} from '../services/kmbApi'
import type { EtaItem, RouteStopItem, StopEta } from '../types/kmb'
import styles from './RoutePage.module.css'
import { BgSettingWidget } from '../components/BgSettingWidget'
import { useSplitBackground } from '../hooks/useSplitBackground'


const POLL_MS = 15_000
const MAX_ETA = 3

function minutesUntil(eta: string): number | null {
  const target = new Date(eta).getTime()
  if (Number.isNaN(target)) return null
  return Math.floor((target - Date.now()) / 60000)
}

function toStopEta(items: EtaItem[]): StopEta[] {
  return items
    .filter((e) => Boolean(e.eta))
    .sort((a, b) => a.eta_seq - b.eta_seq)
    .slice(0, MAX_ETA)
    .map((e) => ({
      seq: e.eta_seq,
      minutes: minutesUntil(e.eta as string),
      rmk: e.rmk_tc,
      dest: e.dest_tc,
    }))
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
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null)
  const [etas, setEtas] = useState<StopEta[] | null>(null)
  const [etaError, setEtaError] = useState(false)

  const stopListRef = useRef<HTMLUListElement>(null)
  useSplitBackground(stopListRef, [status, stops.length])

  const timerRef = useRef<number | null>(null)
  const etaAbortRef = useRef<AbortController | null>(null)

  const validBound: 'O' | 'I' | null =
    bound === 'O' || bound === 'I' ? bound : null

  useEffect(() => {
    const controller = new AbortController()
    setDest('')
    setStops([])
    setNames({})
    setStatus('loading')
    setExpandedSeq(null)
    setEtas(null)
    setEtaError(false)

    if (!route || !validBound || !serviceType) {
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
        const ordered = [...rows].sort((a, b) => a.seq - b.seq)
        setStops(ordered)
        setStatus('ready')

        const idList = ordered.map((s) => s.stop)
        const nameMap = await fetchStopNamesDedup(idList, controller.signal)
        if (!controller.signal.aborted) {
          setNames(nameMap)
        }
      } catch {
        if (!controller.signal.aborted) {
          setStatus('error')
        }
      }
    }

    load()
    return () => {
      controller.abort()
    }
  }, [route, validBound, serviceType])

  const expandedStop = useMemo(
    () => stops.find((s) => s.seq === expandedSeq) ?? null,
    [stops, expandedSeq],
  )

  const activeStopId = expandedStop?.stop ?? null

  const pollEta = useCallback(async () => {
    if (!activeStopId || !route || !serviceType) return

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
      setEtas(toStopEta(items))
      setEtaError(false)
    } catch {
      if (!controller.signal.aborted) {
        setEtaError(true)
      }
    }
  }, [activeStopId, route, serviceType])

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
    setExpandedSeq((cur) => (cur === seq ? null : seq))
    setEtas(null)
    setEtaError(false)
  }

  return (
    <>
      <header className="site-header">
        <div className="container">
          <Link to="/" className="brand">
            <span className="brand-dot" />
            巴士到站時間
          </Link>
          <BgSettingWidget />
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
            <p className="state state-error">攞唔到車站資料，請稍後再試。</p>
          )}

          {status === 'ready' && (
            <ul ref={stopListRef} className={styles.stopList}>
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
                          <ul className={styles.etaList}>
                            {etas.map((e) => (
                              <li
                                key={`${e.seq}-${e.minutes ?? 'none'}`}
                                className={styles.etaItem}
                              >
                                <span className={styles.etaMin}>{formatEta(e)}</span>
                                {e.dest && (
                                  <span className={styles.etaDest}>往 {e.dest}</span>
                                )}
                                {e.rmk && (
                                  <span className={styles.etaRemark}>{e.rmk}</span>
                                )}
                              </li>
                            ))}
                          </ul>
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