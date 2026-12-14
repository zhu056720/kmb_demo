import { useEffect, type RefObject } from 'react'
import { getBgTheme, subscribeBgTheme } from '../services/bgThemeStorage'

export function useSplitBackground(
  listRef: RefObject<HTMLElement | null>,
  deps: unknown[] = [],
) {
  useEffect(() => {
    const listEl = listRef.current
    if (!listEl) return

    let naturalWidth = 0
    let naturalHeight = 0
    let currentUrl: string | null = null
    let destroyed = false

    const applyStyles = () => {
      if (destroyed || !listEl) return
      const cfg = getBgTheme()
      const items = Array.from(listEl.children) as HTMLElement[]

      // 清除背景狀態
      if (!cfg.dataUrl || !naturalWidth || !naturalHeight || items.length === 0) {
        items.forEach((li) => {
          li.style.backgroundImage = ''
          li.style.backgroundSize = ''
          li.style.backgroundPosition = ''
          li.removeAttribute('data-has-split-bg')
        })
        return
      }

      const listWidth = listEl.offsetWidth
      const listHeight = listEl.offsetHeight
      if (listWidth === 0 || listHeight === 0) return

      // Cover 等比例計算
      const imgRatio = naturalWidth / naturalHeight
      const listRatio = listWidth / listHeight

      let renderWidth: number
      let renderHeight: number
      let offsetX: number
      let offsetY: number

      if (imgRatio > listRatio) {
        renderHeight = listHeight
        renderWidth = listHeight * imgRatio
        offsetX = (listWidth - renderWidth) / 2
        offsetY = 0
      } else {
        renderWidth = listWidth
        renderHeight = listWidth / imgRatio
        offsetX = 0
        offsetY = (listHeight - renderHeight) / 2
      }

      items.forEach((li) => {
        li.setAttribute('data-has-split-bg', 'true')
        li.style.setProperty('--split-overlay-alpha', String(cfg.overlayAlpha))
        li.style.backgroundImage = `url("${cfg.dataUrl}")`
        li.style.backgroundRepeat = 'no-repeat'
        li.style.backgroundSize = `${renderWidth}px ${renderHeight}px`
        // 同時扣減 offsetLeft 同 offsetTop，單欄或 2 欄網格都精準對齊！
        li.style.backgroundPosition = `${offsetX - li.offsetLeft}px ${offsetY - li.offsetTop}px`
      })
    }

    const loadAndApply = () => {
      const cfg = getBgTheme()
      if (!cfg.dataUrl) {
        currentUrl = null
        naturalWidth = 0
        naturalHeight = 0
        applyStyles()
        return
      }

      if (cfg.dataUrl === currentUrl && naturalWidth > 0) {
        applyStyles()
        return
      }

      currentUrl = cfg.dataUrl
      const img = new Image()
      img.onload = () => {
        if (destroyed) return
        naturalWidth = img.naturalWidth
        naturalHeight = img.naturalHeight
        applyStyles()
      }
      img.src = cfg.dataUrl
    }

    loadAndApply()

    const observer = new ResizeObserver(() => applyStyles())
    observer.observe(listEl)

    const unsubscribe = subscribeBgTheme(() => loadAndApply())

    return () => {
      destroyed = true
      observer.disconnect()
      unsubscribe()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listRef, ...deps])
}
