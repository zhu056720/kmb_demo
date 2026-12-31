import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { useSearch } from '../context/SearchContext'
import { fetchAllRoutesCached } from '../services/kmbApi'
import type { RouteVariant } from '../types/kmb'
import { getRecentRoutes } from '../utils/routeHistory'
import {
  filterRoutesByQuery,
  getAvailableNextInputs,
} from '../utils/routeSearch'

const NUMPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const

type RoutePastelStyle = CSSProperties & {
  '--card-bg': string
  '--card-ink': string
}

function getRoutePastelStyle(route: RouteVariant): RoutePastelStyle {
  const seed = `${route.route}-${route.bound}-${route.dest_tc}`
  let hash = 0
  for (let index = 0; index < seed.length; index++) {
    hash = seed.charCodeAt(index) + ((hash << 5) - hash)
  }
  const hue = Math.round(Math.abs(hash * 137.5)) % 360
  return {
    '--card-bg': `hsl(${hue}, 82%, 90%)`,
    '--card-ink': `hsl(${hue}, 48%, 30%)`,
  }
}

export default function RouteSearchModal() {
  const {
    isOpen,
    searchQuery,
    appendChar,
    backspace,
    clearSearch,
    closeSearch,
    selectRouteAndClose,
  } = useSearch()

  const [allRoutes, setAllRoutes] = useState<RouteVariant[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    'idle'
  )

  useEffect(() => {
    if (!isOpen) return

    const controller = new AbortController()
    setStatus('loading')
    fetchAllRoutesCached(controller.signal)
      .then((routes) => {
        if (controller.signal.aborted) return
        setAllRoutes(routes)
        setStatus('ready')
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error')
      })

    return () => controller.abort()
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeSearch()
      } else if (event.key === 'Backspace') {
        event.preventDefault()
        backspace()
      } else if (/^[0-9a-zA-Z]$/.test(event.key)) {
        event.preventDefault()
        appendChar(event.key.toUpperCase())
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, closeSearch, backspace, appendChar])

  const isSearching = searchQuery.trim().length > 0

  const displayRoutes = useMemo(() => {
    if (status !== 'ready') return []
    return isSearching
      ? filterRoutesByQuery(allRoutes, searchQuery)
      : getRecentRoutes(allRoutes)
  }, [allRoutes, searchQuery, isSearching, status])

  const { validDigits, validLetters } = useMemo(() => {
    if (status !== 'ready') {
      return { validDigits: new Set<string>(), validLetters: [] as string[] }
    }
    return getAvailableNextInputs(allRoutes, searchQuery)
  }, [allRoutes, searchQuery, status])

  if (!isOpen) return null

  return (
    <div
      className="search-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="搜尋九巴路線"
    >
      <div className="search-sheet">
        <header className="search-top-bar">
          <div className="search-query-display" aria-live="polite">
            <span className="search-icon" aria-hidden="true">
              🔍
            </span>
            {searchQuery ? (
              <span className="search-query-text">{searchQuery}</span>
            ) : (
              <span className="search-placeholder">輸入路線號碼…</span>
            )}
            {searchQuery && (
              <button
                type="button"
                className="search-inline-clear"
                onClick={clearSearch}
                aria-label="清除搜尋字元"
              >
                ✕
              </button>
            )}
          </div>
          <button
            type="button"
            className="search-cancel"
            onClick={closeSearch}
          >
            取消
          </button>
        </header>

        <div className="search-result-scroll">
          {status === 'loading' && (
            <p className="state">載入路線資料中…</p>
          )}
          {status === 'error' && (
            <p className="state state-error">攞唔到路線資料，請稍後再試。</p>
          )}

          {status === 'ready' && (
            <>
              <div className="search-section-header">
                {isSearching
                  ? `搜尋結果 (${displayRoutes.length})`
                  : displayRoutes.length > 0
                    ? '最近查閱'
                    : ''}
              </div>

              {isSearching && displayRoutes.length === 0 && (
                <p className="state">搵唔到「{searchQuery}」相關路線。</p>
              )}

              {displayRoutes.length > 0 && (
                <ul className="search-result-list">
                  {displayRoutes.map((route) => (
                    <li
                      key={`${route.route}-${route.bound}-${route.service_type}`}
                      className="search-result-card"
                      style={getRoutePastelStyle(route)}
                    >
                      <Link
                        to={`/route/${route.route}/${route.bound}/${route.service_type}`}
                        className="search-result-link"
                        onClick={selectRouteAndClose}
                      >
                        <span className="search-route-badge">
                          {route.route}
                        </span>
                        <span className="search-destination">
                          往 {route.dest_tc}
                          {route.service_type !== '1' && (
                            <span className="search-special-tag">特別班</span>
                          )}
                        </span>
                        <span className="search-arrow" aria-hidden="true">
                          →
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="search-keyboard-dock">
          <div className="search-numpad" role="group" aria-label="數字鍵盤">
            {NUMPAD_DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                className="search-key"
                disabled={!validDigits.has(digit)}
                onClick={() => appendChar(digit)}
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              className="search-key search-function-key"
              disabled={!searchQuery}
              onClick={clearSearch}
            >
              重設
            </button>
            <button
              type="button"
              className="search-key"
              disabled={!validDigits.has('0')}
              onClick={() => appendChar('0')}
            >
              0
            </button>
            <button
              type="button"
              className="search-key search-function-key"
              disabled={!searchQuery}
              onClick={backspace}
              aria-label="退格刪除"
            >
              ⌫
            </button>
          </div>

          <div
            className="search-letter-column"
            role="group"
            aria-label="可用路線字母"
          >
            {validLetters.map((letter) => (
              <button
                key={letter}
                type="button"
                className="search-key search-letter-key"
                onClick={() => appendChar(letter)}
              >
                {letter}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
